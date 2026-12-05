import { create } from "zustand";
import type { Point3 } from "../../../lib/geogen/inspection/sections";
import type { CameraPose } from "../scene/camera-state";
import type { WalkSettings } from "../../../lib/akg/interaction/walk";
import type { PresentationScene } from "./editable-project";
import { useInspection } from "./inspection-store";
import { restoreDisplay } from "./local-preferences";
import { usePresentation, type DisplaySettings } from "./presentation-store";
import { useViewerStore, type ViewerStoreState } from "./viewer-store";

interface WalkSession {
  prior: CameraPose;
  slot: number;
  settings: WalkSettings;
  entry: Point3 | null;
  placing: boolean;
}

type ViewerVisibility = Pick<ViewerStoreState, "filters" | "hiddenIds" | "hiddenGroupKeys" | "isolatedIds" | "beforeIsolation" | "selectedIds" | "hoveredId">;
interface Playback {
  slot: number;
  poses: (CameraPose | null)[];
  display: DisplaySettings;
  visibility: ViewerVisibility;
  maximized: number | null;
  scene: PresentationScene;
  clean: boolean;
}

export const useToolkit = create<{ walk: WalkSession | null; playback: Playback | null }>(() => ({ walk: null, playback: null }));

export function endWalk(restore = true) {
  const session = useToolkit.getState().walk;
  if (!session) return;
  useToolkit.setState({ walk: null });
  if (restore) usePresentation.getState().access?.applySlot(session.slot, session.prior);
  if (useInspection.getState().tool === "walk") useInspection.getState().setTool("selection");
}

export function applyScene(scene: PresentationScene, clean: boolean) {
  const view = usePresentation.getState();
  const inspection = useInspection.getState();
  endWalk();
  const camera = view.access?.pose(view.active);
  if (!view.access || !camera || !inspection.doc) return null;
  inspection.setTool("presentation");
  const viewer = useViewerStore.getState();
  const previous = useToolkit.getState().playback;
  const playback: Playback = previous ? { ...previous, scene, clean } : {
    slot: view.active, poses: Array.from({ length: 4 }, (_, slot) => view.access?.pose(slot) ?? null), display: view.display, maximized: view.maximized,
    visibility: { filters: viewer.filters, hiddenIds: viewer.hiddenIds, hiddenGroupKeys: viewer.hiddenGroupKeys,
      isolatedIds: viewer.isolatedIds, beforeIsolation: viewer.beforeIsolation, selectedIds: viewer.selectedIds, hoveredId: viewer.hoveredId },
    scene, clean,
  };
  useToolkit.setState({ playback });
  const { filters, hiddenIds, isolatedIds, hiddenGroupKeys } = scene.state.visibility;
  useViewerStore.setState({ filters, hiddenIds, isolatedIds, hiddenGroupKeys: hiddenGroupKeys ?? [],
    beforeIsolation: null, selectedIds: [], hoveredId: null });
  usePresentation.setState({ display: restoreDisplay(scene.state.display), maximized: clean ? playback.slot : playback.maximized });
  if (scene.transition === "smooth") view.access.transition(scene.state.pose);
  else view.access.applySlot(playback.slot, scene.state.pose);
  return playback;
}

export function endPlayback() {
  const playback = useToolkit.getState().playback;
  if (!playback) return;
  useToolkit.setState({ playback: null });
  useViewerStore.setState(playback.visibility);
  usePresentation.setState({ display: playback.display, maximized: playback.maximized });
  const access = usePresentation.getState().access;
  playback.poses.forEach((pose, slot) => { if (pose) access?.applySlot(slot, pose); });
  if (useInspection.getState().tool === "presentation") useInspection.getState().setTool("selection");
}
