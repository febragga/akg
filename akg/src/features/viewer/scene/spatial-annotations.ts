import { Vector3, type Camera, type Object3D, type Plane } from "three";
import { drawableFor, drawableMatrix, makeSpatialReference, resolveSpatialReference } from "../../../lib/akg/spatial-reference";
import type { PrecisionResult, PrecisionUnit } from "../../../lib/akg/interaction/precision";
import { pointSurvives } from "../../../lib/geogen/inspection/sections";
import type { AdvancedMeasurement, Markup } from "../state/editable-project";
import { useEditable } from "../state/editable-store";
import { projectPoint, type Mark } from "./inspection-overlay";

type Objects = ReadonlyMap<string, Object3D>;

export function saveAdvanced(result: PrecisionResult, slot: number, displayUnit: PrecisionUnit, moved: boolean, objects: Objects) {
  const { project, change } = useEditable.getState();
  if (!project) return;
  const refs = result.references;
  const matrices = refs.map((ref) => {
    const drawable = drawableFor(objects, ref);
    return drawable && drawableMatrix(drawable, ref).toArray();
  });
  const anchors = result.points.flatMap((pos) => {
    const reference = makeSpatialReference(project.scope, new Vector3(...pos), objects, undefined, result.accuracy);
    return reference ? [reference] : [];
  });
  if (!matrices.every((m) => m !== undefined)) return;
  change((doc) => ({ ...doc, measurements: [...doc.measurements, {
    result, slot, displayUnit, anchors, name: "Medição " + (doc.measurements.length + 1), visible: true,
    pose: { kind: moved ? "posed" : "rest", matrices },
  }] }));
}

export function measurementAvailability(record: AdvancedMeasurement, objects: Objects, visible?: (object: Object3D) => boolean) {
  for (const [i, ref] of record.result.references.entries()) {
    const object = drawableFor(objects, ref);
    if (!object || (visible && !visible(object))) return "unavailable";
    const snapshot = record.pose.matrices[i];
    const current = drawableMatrix(object, ref).elements;
    if (!snapshot || current.some((value, j) => Math.abs(value - snapshot[j]) > 1e-7)) return "pose";
  }
  return "ready";
}

export function markupMarks(records: readonly Markup[], objects: Objects, camera: Camera, width: number, height: number,
  planes: readonly Plane[], visible: (object: Object3D) => boolean, ids: ReadonlySet<string> | null, selected: string | null,
  showAllLabels = false): Mark[] {
  const scope = useEditable.getState().project?.scope;
  if (!scope) return [];
  const marks: Mark[] = [];
  const occupied = new Set<string>();
  const indexById = new Map(records.map((item, idx) => [item.id, idx + 1]));
  const preferred = records.find((item) => item.id === selected);
  const ordered = preferred ? [preferred, ...records.filter((item) => item !== preferred)] : records;
  const cell = (coordinate?: number) => coordinate === undefined ? "" : Math.round(coordinate / 6);
  for (const item of ordered) {
    if (!(ids ? ids.has(item.id) : item.visible)) continue;
    const screen = item.anchors.map((anchor) => {
      const resolved = resolveSpatialReference(anchor, scope, objects);
      if (resolved.status !== "ready" || (resolved.drawable && !visible(resolved.drawable)) || !pointSurvives(resolved.point, planes)) return null;
      return projectPoint(resolved.point, camera, width, height);
    });
    if (!screen[0] || (screen.length > 1 && !screen[1])) continue;
    const key = [item.type, cell(screen[0].x), cell(screen[0].y), cell(screen[1]?.x), cell(screen[1]?.y)].join(":");
    if (occupied.has(key)) continue;
    occupied.add(key);
    const isSelected = item.id === selected;
    const index = indexById.get(item.id) ?? 1;
    marks.push({
      start: screen[0],
      end: screen[1] ?? undefined,
      kind: "markup",
      label: isSelected || showAllLabels ? `#${index} ${item.title}` : undefined,
      markup: {
        type: item.type,
        color: item.color,
        status: item.status,
        resolved: item.status === "resolved",
        selected: isSelected,
        index,
      },
    });
  }
  return marks;
}
