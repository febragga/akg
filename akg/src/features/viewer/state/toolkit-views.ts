import { Vector3 } from "three";
import type { ImportedScene } from "../../../lib/geogen/importers/akg-gltf";
import { sectionAt, setSectionAt, type Point3 } from "../../../lib/geogen/inspection/sections";
import { viewHeightAtDistance, type CameraPose } from "../scene/camera-state";
import type { SceneState } from "./editable-project";
import { useEditable } from "./editable-store";
import { useInspection } from "./inspection-store";
import { preferenceKey, readLocalList, restoreDisplay, validNamedView, writeLocalList, type NamedView } from "./local-preferences";
import { usePresentation } from "./presentation-store";
import { useViewerStore } from "./viewer-store";

function viewKey(model: ImportedScene) {
  return preferenceKey("views", model.manifest, model.sceneGraph.fileName, model.sceneGraph.fileSizeBytes, model.binarySha256 ?? null);
}

export function toolkitViews(model: ImportedScene) {
  const imported = (model.data.namedViews ?? []).map((item) => {
    const distance = Math.hypot(...item.position.map((value, i) => value - item.target[i]));
    const fov = item.verticalFovDeg && item.verticalFovDeg >= 1 && item.verticalFovDeg <= 170 ? item.verticalFovDeg : undefined;
    const pose: CameraPose = { position: [...item.position], target: [...item.target], up: [...item.up],
      projection: item.projection, height: item.height || viewHeightAtDistance(distance, fov), verticalFovDeg: fov };
    return { id: item.id, name: item.name, pose, imported: true as const };
  });
  const saved = readLocalList<NamedView>(viewKey(model), undefined, validNamedView).filter((item) => !item.documentation);
  return [...imported, ...saved.map((item) => ({ ...item, imported: false as const }))];
}

export function captureScene(pose?: CameraPose): SceneState | null {
  const view = usePresentation.getState();
  const inspection = useInspection.getState();
  const project = useEditable.getState().project;
  const camera = pose ?? view.access?.pose(view.active);
  if (!camera || !inspection.doc || !project) return null;
  const { filters, hiddenIds, hiddenGroupKeys, isolatedIds } = useViewerStore.getState();
  const settings = sectionAt(inspection.doc.sections, view.active);
  return {
    pose: camera, display: view.display, visibility: { filters, hiddenIds, hiddenGroupKeys, isolatedIds },
    sections: { shared: true, views: [settings, settings, settings, settings] },
    markupIds: project.markups.filter((m) => m.visible).map((m) => m.id),
    advancedIds: project.measurements.filter((m) => m.visible).map((m) => m.result.id),
    measurementIds: inspection.doc.measurements.filter((m) => m.visible).map((m) => m.id),
  };
}

export function sceneFromView(model: ImportedScene, view: ReturnType<typeof toolkitViews>[number]) {
  const state = captureScene(view.pose);
  if (!state) return null;
  if (!view.imported) return {
    ...state, display: restoreDisplay(view.display), visibility: view.visibility,
    sections: view.inspection?.sections ? setSectionAt(state.sections, 0, sectionAt(view.inspection.sections, view.regions?.active ?? 0)) : state.sections,
    measurementIds: view.inspection?.visibleMeasurementIds ?? state.measurementIds,
  };
  const sourceScene = model.skp?.views[Number(view.id.slice("skp-view-".length))];
  if (sourceScene?.useTags && model.skp) {
    const tags = new Set(sourceScene.hiddenTags);
    state.visibility = { filters: {}, hiddenGroupKeys: [], isolatedIds: null,
      hiddenIds: [...model.skp.byComponent].filter(([, item]) => item.authoredHidden || item.tagChain.some((tag) => tags.has(tag))).map(([id]) => id) };
  }
  return state;
}

export function saveToolkitView(model: ImportedScene, name: string) {
  const scene = captureScene();
  const key = viewKey(model);
  if (!scene || !key) return false;
  const views = readLocalList<NamedView>(key, undefined, validNamedView);
  return writeLocalList(key, [...views, { id: crypto.randomUUID(), name, pose: scene.pose, display: scene.display,
    visibility: scene.visibility, inspection: useInspection.getState().preset() } satisfies NamedView]);
}

export function frameSpatialPoints(points: readonly Point3[]) {
  const view = usePresentation.getState();
  const pose = view.access?.pose(view.active);
  if (!pose || !points.length) return;
  const center = new Vector3();
  for (const point of points) center.add(new Vector3(...point));
  center.divideScalar(points.length);
  const offset = new Vector3(...pose.position).sub(new Vector3(...pose.target));
  view.access?.transition({ ...pose, target: center.toArray(), position: center.add(offset).toArray() });
}
