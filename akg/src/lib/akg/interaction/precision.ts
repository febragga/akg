import {
  Matrix4, Plane, Triangle, Vector3,
  type Camera, type InstancedMesh, type Intersection, type Line, type Mesh, type Points,
} from "three";
import { formatLocalizedDecimal, getLocale, getMessages } from "../i18n/index.ts";
import { cameraDepthPlanes, clipPrimitive, screenPoint, type Point2 } from "./selection.ts";
import { pointSurvives, toCad, type Point3 } from "../../geogen/inspection/sections.ts";
import {
  axisProjections, cadPrecisionFrame, intersectSegments, orthoProjection, parallelProjection,
  type PrecisionFrame, type PrecisionGuide,
} from "./precision-guides.ts";

export const snapTypes = [
  "intersection", "perpendicular", "endpoint", "vertex", "center", "midpoint", "axis-alignment", "parallel", "nearest", "face",
] as const;
export type SnapType = typeof snapTypes[number];
export type PrecisionCandidateType = SnapType | "ortho";
export const maxIntersectionSegments = 8;
export type Segment = readonly [Vector3, Vector3];
export type Surface = readonly [Vector3, Vector3, Vector3];
export type Provenance = "mesh" | "discretized-curve" | "represented-edge" | "represented-point" | "native-arc" | "recognized-arc";
export type Accuracy = "represented-geometry" | "discretized" | "approximate" | "source-geometry" | "constructed";
export type GeometryReference = {
  entityId: string; occurrenceId: string; drawablePath: readonly number[];
  instanceIndex?: number; indices: readonly number[]; provenance: Provenance;
};
export type PrecisionGeometry = {
  reference: GeometryReference; point: Vector3; vertices: readonly Vector3[];
  edges: readonly Segment[]; surface?: Surface; center?: NativeCenter;
};
export type NativeCenter = { point: Vector3; reference: GeometryReference };
export type SnapCandidate = {
  type: PrecisionCandidateType; point: Vector3; screen: Point2; distance: number;
  reference: GeometryReference; references: readonly GeometryReference[]; accuracy: Accuracy; edge?: Segment;
  guide?: PrecisionGuide;
};
export type PrecisionSettings = { enabled: boolean; types: readonly SnapType[]; pixels: number; ortho?: boolean };
export const defaultPrecision: PrecisionSettings = {
  enabled: true, types: snapTypes.filter((type) => type !== "axis-alignment" && type !== "parallel"), pixels: 12, ortho: false,
};
export type SnapContext = {
  nearby?: readonly PrecisionGeometry[];
  armedCenter?: NativeCenter;
  spatialIntersections?: boolean;
  tracking?: { first: MeasureInput; frame?: PrecisionFrame };
};

export function projectSegment(point: Vector3, [a, b]: Segment) {
  const direction = b.clone().sub(a);
  const lengthSquared = direction.lengthSq();
  if (!lengthSquared) return { point: a.clone(), perpendicular: null, parameter: null };
  const parameter = point.clone().sub(a).dot(direction) / lengthSquared;
  const foot = a.clone().addScaledVector(direction, Math.min(1, Math.max(0, parameter)));
  return { point: foot, perpendicular: parameter >= 0 && parameter <= 1 ? foot : null, parameter };
}

export function accuracyOf(reference: GeometryReference): Accuracy {
  if (reference.provenance === "native-arc") return "source-geometry";
  if (reference.provenance === "recognized-arc") return "approximate";
  return reference.provenance === "discretized-curve" ? "discretized" : "represented-geometry";
}

function combinedAccuracy(values: readonly Accuracy[]): Accuracy {
  if (values.includes("approximate")) return "approximate";
  if (values.includes("discretized")) return "discretized";
  if (values.includes("constructed")) return "constructed";
  return values.every((value) => value === "source-geometry") ? "source-geometry" : "represented-geometry";
}

function sameDrawable(a: GeometryReference, b: GeometryReference) {
  return a.entityId === b.entityId && a.occurrenceId === b.occurrenceId && a.instanceIndex === b.instanceIndex &&
    a.drawablePath.length === b.drawablePath.length && a.drawablePath.every((item, index) => item === b.drawablePath[index]);
}

function sameReference(a: GeometryReference, b: GeometryReference) {
  return sameDrawable(a, b) && a.indices.length === b.indices.length && a.indices.every((item, index) => item === b.indices[index]);
}

export function geometryOnHit(hit: Intersection, entityId: string, drawablePath: readonly number[], rhinoSource = false): PrecisionGeometry | null {
  const mesh = hit.object as Mesh;
  const line = hit.object as Line;
  const points = hit.object as Points;
  if (!mesh.isMesh && !line.isLine && !points.isPoints) return null;
  const world = hit.object.matrixWorld.clone();
  if (hit.instanceId !== undefined && (mesh as InstancedMesh).isInstancedMesh) {
    const instance = new Matrix4();
    (mesh as InstancedMesh).getMatrixAt(hit.instanceId, instance);
    world.multiply(instance);
  }
  const geometry = mesh.geometry;
  const position = geometry.getAttribute("position");
  if (!position) return null;
  const index = geometry.getIndex();
  const count = index?.count ?? position.count;
  const at = (i: number) => index ? index.getX(i) : i;
  const lineIndex = hit.index ?? -1;
  const nextLineIndex = lineIndex + 1 === count && "isLineLoop" in line ? geometry.drawRange.start : lineIndex + 1;
  const indices = mesh.isMesh && hit.face ? [hit.face.a, hit.face.b, hit.face.c]
    : line.isLine && lineIndex >= 0 && nextLineIndex < count ? [at(lineIndex), at(nextLineIndex)]
    : points.isPoints && lineIndex >= 0 ? [lineIndex] : [];
  if (!indices.length) return null;
  const vertices = indices.map((i) => (mesh.isMesh ? mesh.getVertexPosition(i, new Vector3())
    : new Vector3().fromBufferAttribute(position, i)).applyMatrix4(world));
  const provenance = mesh.isMesh ? "mesh" : points.isPoints ? "represented-point"
    : hit.object.userData.skpBoundary || (rhinoSource && hit.object.userData.akgRhinoCurveApproximate === false)
      ? "represented-edge" : "discretized-curve";
  const surface: Surface | undefined = indices.length === 3 ? [vertices[0], vertices[1], vertices[2]] : undefined;
  const edges: Segment[] = line.isLine && vertices.length === 2 ? [[vertices[0], vertices[1]]] : [];
  const reference: GeometryReference = { entityId, occurrenceId: entityId, drawablePath, indices, provenance, instanceIndex: hit.instanceId };
  const data = rhinoSource && line.isLine && hit.object.userData.akgRhinoCenter;
  const local: unknown = data?.local;
  const center: NativeCenter | undefined = Array.isArray(local) && local.length === 3 && local.every(Number.isFinite) ? {
    point: new Vector3(local[0], local[1], local[2]).applyMatrix4(world),
    reference: { ...reference, indices: [], provenance: data.recognized ? "recognized-arc" : "native-arc" },
  } : undefined;
  return { reference, point: hit.point, vertices, edges, surface, center };
}

type SnapView = { camera: Camera; width: number; height: number; cursor: Point2 };

function nearestOnScreen(edge: Segment, view: SnapView, planes: readonly Plane[]) {
  const { camera, width, height, cursor } = view;
  let retained = clipPrimitive([...edge], planes, 0);
  if (retained.length !== 2) return null;
  let start = screenPoint(retained[0], camera, width, height);
  let end = screenPoint(retained[1], camera, width, height);
  if (!start || !end) {
    retained = clipPrimitive(retained, cameraDepthPlanes(camera), -1e-12);
    if (retained.length !== 2) return null;
    start = screenPoint(retained[0], camera, width, height);
    end = screenPoint(retained[1], camera, width, height);
  }
  if (!start || !end) return null;
  const dx = end.x - start.x, dy = end.y - start.y;
  const square = dx * dx + dy * dy;
  const u = square ? Math.max(0, Math.min(1, ((cursor.x - start.x) * dx + (cursor.y - start.y) * dy) / square)) : 0;
  const t = u * start.w / (end.w * (1 - u) + u * start.w);
  return retained[0].clone().lerp(retained[1], t);
}

export function chooseSnap(geometry: PrecisionGeometry | null, view: SnapView,
  settings: PrecisionSettings, planes: readonly Plane[], first?: Vector3, previous?: SnapCandidate | null,
  context: SnapContext = {}): SnapCandidate | null {
  if (!geometry && !context.armedCenter && !context.nearby?.length) return null;
  const { camera, width, height, cursor } = view;
  const candidates: SnapCandidate[] = [];
  const active = (type: SnapType) => settings.enabled && settings.types.includes(type);
  function candidate(type: PrecisionCandidateType, point: Vector3, reference: GeometryReference, edge?: Segment,
    references: readonly GeometryReference[] = [reference], accuracy = combinedAccuracy(references.map(accuracyOf)),
    guide?: PrecisionGuide): SnapCandidate | null {
    if (!pointSurvives(point, planes)) return null;
    const screen = screenPoint(point, camera, width, height);
    if (!screen) return null;
    const distance = Math.hypot(cursor.x - screen.x, cursor.y - screen.y);
    return { type, point, screen, distance, edge, reference, references, accuracy, guide };
  }
  function offer(type: SnapType, point: Vector3, reference: GeometryReference, edge?: Segment,
    references?: readonly GeometryReference[], accuracy?: Accuracy, guide?: PrecisionGuide) {
    const item = candidate(type, point, reference, edge, references, accuracy, guide);
    if (item && item.distance <= settings.pixels) candidates.push(item);
  }

  const center = geometry?.center ?? context.armedCenter;
  if (center && active("center")) offer("center", center.point, center.reference);
  if (geometry && settings.enabled) for (const point of geometry.vertices) {
    const type = geometry.edges.length ? "endpoint" : "vertex";
    if (active(type)) offer(type, point, geometry.reference);
  }
  if (geometry && settings.enabled) for (const edge of geometry.edges) {
    const [a, b] = edge;
    if (active("midpoint")) offer("midpoint", a.clone().lerp(b, 0.5), geometry.reference, edge);
    const perpendicular = first && active("perpendicular") && pointSurvives(first, planes) && projectSegment(first, edge).perpendicular;
    if (perpendicular) offer("perpendicular", perpendicular, geometry.reference, edge);
  }
  if (geometry?.edges.length && active("nearest")) {
    const segments = [geometry, ...(context.nearby?.filter((item) => sameDrawable(geometry.reference, item.reference)) ?? [])];
    for (const segment of segments) for (const edge of segment.edges) {
      const point = nearestOnScreen(edge, view, planes);
      if (point) offer("nearest", point, segment.reference, edge);
    }
  }
  if (geometry?.surface && (active("face") || !settings.enabled)) offer("face", geometry.point, geometry.reference);
  if (active("intersection") && context.spatialIntersections !== false && context.nearby?.length) {
    const segments = (geometry ? [geometry, ...context.nearby] : context.nearby)
      .filter((item) => item.edges[0]).slice(0, maxIntersectionSegments).flatMap(({ reference, edges }) => {
        const retained = planes.length ? clipPrimitive([...edges[0]], planes, 0) : edges[0];
        return retained.length === 2 ? [{ reference, edge: [retained[0], retained[1]] as Segment }] : [];
      });
    for (let i = 0; i < segments.length; i++) for (let j = i + 1; j < segments.length; j++) {
      const a = segments[i], b = segments[j];
      // Preserve the ordinary endpoint snap at joins within a single polyline.
      if (sameDrawable(a.reference, b.reference) && a.reference.indices.some((index) => b.reference.indices.includes(index))) continue;
      const intersection = intersectSegments(a.edge, b.edge);
      const references = [a.reference, b.reference];
      if (intersection) offer("intersection", intersection.point, a.reference, a.edge, references,
        intersection.approximate ? "approximate" : undefined);
    }
  }

  const tracking = context.tracking;
  const origin = first && pointSurvives(first, planes) ? first : undefined;
  const frame = tracking?.frame ?? cadPrecisionFrame;
  if (geometry && tracking && origin && !settings.ortho) {
    const reference = geometry.reference;
    const references = [...inputReferences(tracking.first), reference];
    if (active("axis-alignment")) for (const { axis, point } of axisProjections(origin, geometry.point, frame)) {
      offer("axis-alignment", point, reference, undefined, references, combinedAccuracy(["constructed", ...references.map(accuracyOf)]),
        { kind: "axis-alignment", start: origin.toArray(), end: point.toArray(), frameId: frame.id, axis });
    }
    if (active("parallel")) {
      const captured = tracking.first.candidate?.edge ??
        (tracking.first.candidate?.type === "center" ? undefined : tracking.first.geometry.edges[0]);
      const hovered = geometry.edges[0] ? geometry : context.nearby?.find((item) => item.edges[0]);
      const edge = captured ?? hovered?.edges[0];
      const guideReference = captured ? tracking.first.candidate?.reference ?? tracking.first.geometry.reference : hovered?.reference;
      const point = edge && parallelProjection(origin, geometry.point, edge);
      if (point && guideReference) {
        const parallelReferences = [...references, guideReference];
        offer("parallel", point, reference, edge, parallelReferences, combinedAccuracy(["constructed", ...parallelReferences.map(accuracyOf)]),
          { kind: "parallel", start: origin.toArray(), end: point.toArray() });
      }
    }
  }

  candidates.sort((a, b) => snapTypes.indexOf(a.type as SnapType) - snapTypes.indexOf(b.type as SnapType) || a.distance - b.distance);
  const best = candidates[0];
  const stable = best && (candidates.find((item) => previous && item.type === best.type && item.type === previous.type &&
    sameReference(item.reference, previous.reference) &&
    item.point.distanceToSquared(previous.point) < 1e-16 && item.distance <= best.distance + 2) ?? best);

  if (!settings.ortho || !tracking || !first) return stable ?? null;
  const target = stable?.point ?? geometry?.point;
  const reference = stable?.reference ?? geometry?.reference;
  if (!target || !reference || !origin) return null;
  const { point, axis } = orthoProjection(origin, target, frame);
  const references = [...inputReferences(tracking.first), ...(stable?.references ?? [reference])];
  return candidate("ortho", point, reference, stable?.edge, references,
    combinedAccuracy(["constructed", stable?.accuracy ?? accuracyOf(reference), ...references.map(accuracyOf)]),
    { kind: "ortho", start: origin.toArray(), end: point.toArray(), frameId: frame.id, axis });
}

export type PrecisionMeasure = "point-point" | "point-edge" | "point-surface" | "clearance" | "angle";
export type PrecisionUnit = "mm" | "cm" | "m" | "in" | "ft";
export type MeasureInput = { geometry: PrecisionGeometry; candidate: SnapCandidate | null; planes?: readonly Plane[] };

function inputReferences(input: MeasureInput) {
  return input.candidate?.references ?? [input.candidate?.reference ?? input.geometry.reference];
}
export type PrecisionResult = {
  id: string; type: PrecisionMeasure; references: GeometryReference[]; points: Point3[]; vectors: Point3[];
  value: number | null; unit: "m" | "deg"; accuracy: Accuracy; provenance: Provenance[];
  status: "valid" | "ambiguous" | "incompatible"; warnings: string[]; overlay: Point3[]; deltaXYZ?: Point3;
  guide?: PrecisionGuide;
};

const metersPerUnit: Record<PrecisionUnit, number> = { m: 1, cm: 0.01, mm: 0.001, in: 0.0254, ft: 0.3048 };
export function formatPrecision(result: PrecisionResult, unit: PrecisionUnit, decimals: number) {
  const locale = getLocale();
  if (result.value === null) return getMessages(locale).common.values.noValue;
  const suffix = result.unit === "deg" ? "°" : unit;
  const value = result.unit === "deg" ? result.value : result.value / metersPerUnit[unit];
  return formatLocalizedDecimal(value === 0 ? 0 : value, locale, Math.min(10, Math.max(0, decimals))) + " " + suffix;
}

function surfaceNormal([a, b, c]: Surface) {
  const normal = b.clone().sub(a).cross(c.clone().sub(a));
  return normal.lengthSq() > 0 ? normal.normalize() : null;
}

function clearance(a: Surface, b: Surface, tolerance: number, planesA: readonly Plane[], planesB: readonly Plane[]) {
  const normal = surfaceNormal(a);
  const other = surfaceNormal(b);
  if (!normal || !other || Math.abs(normal.dot(other)) < Math.cos(Math.PI / 180)) return null;
  const plane = new Plane().setFromNormalAndCoplanarPoint(other, b[0]);
  const retainedA = clipPrimitive([...a], planesA);
  const retainedB = clipPrimitive([...b], planesB);
  if (retainedA.length < 3 || retainedB.length < 3) return null;
  const footprint = retainedB.map((point) => point.clone().addScaledVector(normal, a[0].clone().sub(point).dot(normal)));
  const sides = retainedA.flatMap((vertex, i) => {
    const edge = retainedA[(i + 1) % retainedA.length].clone().sub(vertex);
    return edge.lengthSq() ? [new Plane().setFromNormalAndCoplanarPoint(normal.clone().cross(edge).normalize(), vertex)] : [];
  });
  const overlap = clipPrimitive(footprint, sides);
  if (overlap.length < 3) return null;
  const origin = overlap[0];
  let area = 0;
  for (let i = 1; i < overlap.length - 1; i++) {
    area += overlap[i].clone().sub(origin).cross(overlap[i + 1].clone().sub(origin)).length() / 2;
  }
  if (area <= 1e-14) return null;
  const deltas = overlap.map((point) => b[0].clone().sub(point).dot(other) / normal.dot(other));
  const min = Math.min(...deltas), max = Math.max(...deltas);
  if (max - min > tolerance || (min < 0 && max > 0)) return null;
  const start = overlap.reduce((sum, point) => sum.add(point.clone().sub(origin)), new Vector3())
    .divideScalar(overlap.length).add(origin);
  const signedGap = -plane.distanceToPoint(start) / normal.dot(other);
  return { start, end: start.clone().addScaledVector(normal, signedGap), normal, value: Math.abs(signedGap) };
}

export function measurePrecision(id: string, type: PrecisionMeasure, a: MeasureInput, b: MeasureInput, gapToleranceM = 0.00005): PrecisionResult {
  const pointSource = type === "point-point" || type === "point-edge" || type === "point-surface";
  const edgeReference = (input: MeasureInput) => input.candidate?.edge ? input.candidate.reference : input.geometry.reference;
  const targetReference = type === "point-edge" || type === "angle" ? edgeReference(b) : b.geometry.reference;
  const primary = [...(pointSource ? inputReferences(a) : [type === "angle" ? edgeReference(a) : a.geometry.reference]),
    ...(type === "point-point" ? inputReferences(b) : [targetReference])];
  const references = primary.filter((reference, index) => primary.findIndex((item) => sameReference(reference, item)) === index);
  const first = a.candidate?.point ?? a.geometry.point;
  const second = b.candidate?.point ?? b.geometry.point;
  const edgeA = a.candidate?.edge ?? a.geometry.edges[0];
  const edgeB = b.candidate?.edge ?? b.geometry.edges[0];
  const surfaceA = a.geometry.surface;
  const surfaceB = b.geometry.surface;
  const result: PrecisionResult = {
    id, type, references, points: [first.toArray(), second.toArray()], vectors: [],
    value: null, unit: type === "angle" ? "deg" : "m",
    accuracy: combinedAccuracy([
      (pointSource ? a.candidate?.accuracy : undefined) ?? accuracyOf(a.geometry.reference),
      (type === "point-point" ? b.candidate?.accuracy : undefined) ?? accuracyOf(b.geometry.reference),
      ...references.map(accuracyOf),
    ]),
    provenance: references.map((ref) => ref.provenance), status: "incompatible", warnings: [], overlay: [],
  };
  let target = second;
  if (type === "point-edge") {
    if (!edgeB) return { ...result, warnings: ["Escolha um segmento de linha ou curva representada."] };
    const retained = clipPrimitive([...edgeB], b.planes ?? []);
    if (retained.length < 2) return { ...result, warnings: ["O segmento está fora da área preservada pelo corte."] };
    const projection = projectSegment(first, [retained[0], retained[1]]);
    target = projection.point;
    if (!projection.perpendicular) result.warnings.push("O ponto mais próximo está no extremo do segmento.");
  }
  if (type === "point-surface") {
    if (!surfaceB || !surfaceNormal(surfaceB)) return { ...result, warnings: ["Escolha uma face de malha válida."] };
    const retained = clipPrimitive([...surfaceB], b.planes ?? []);
    if (retained.length < 3) return { ...result, warnings: ["A face está fora da área preservada pelo corte."] };
    const triangle = new Triangle();
    let nearest = Infinity;
    for (let i = 1; i < retained.length - 1; i++) {
      const candidate = triangle.set(retained[0], retained[i], retained[i + 1]).closestPointToPoint(first, new Vector3());
      const distance = candidate.distanceToSquared(first);
      if (distance < nearest) { nearest = distance; target = candidate; }
    }
    result.warnings.push("Distância à face triangulada selecionada.");
  }
  if (type === "clearance") {
    const gap = surfaceA && surfaceB && clearance(surfaceA, surfaceB, gapToleranceM, a.planes ?? [], b.planes ?? []);
    if (!gap) return { ...result, status: "ambiguous", accuracy: "approximate",
      warnings: ["Escolha faces quase paralelas com sobreposição e folga uniforme."] };
    const points = [gap.start.toArray(), gap.end.toArray()] as Point3[];
    return { ...result, status: "valid", accuracy: "approximate", value: gap.value, points, overlay: points,
      vectors: [gap.normal.toArray()], warnings: ["Folga normal entre as regiões trianguladas sobrepostas."] };
  }
  if (type === "angle") {
    const segmentAngle = edgeA && edgeB;
    const from = segmentAngle ? edgeA[1].clone().sub(edgeA[0]) : surfaceA && surfaceNormal(surfaceA);
    const to = segmentAngle ? edgeB[1].clone().sub(edgeB[0]) : surfaceB && surfaceNormal(surfaceB);
    if (!from?.lengthSq() || !to?.lengthSq()) return { ...result, warnings: ["Escolha dois segmentos ou duas faces válidas."] };
    from.normalize(); to.normalize();
    const cosine = from.dot(to);
    return { ...result, value: Math.acos(Math.max(-1, Math.min(1, segmentAngle ? cosine : Math.abs(cosine)))) * 180 / Math.PI,
      vectors: [from.toArray(), to.toArray()], status: "valid", overlay: result.points };
  }
  const delta = target.clone().sub(first);
  const points = [first.toArray(), target.toArray()] as Point3[];
  return { ...result, value: delta.length(), status: "valid", points, overlay: points,
    vectors: [delta.toArray()], ...(type === "point-point" ? { deltaXYZ: toCad(delta.toArray()), guide: b.candidate?.guide } : {}) };
}
