import { Vector2 } from "three";
import { useInteraction } from "../state/interaction-store";
import { useInspection } from "../state/inspection-store";
import { usePresentation } from "../state/presentation-store";
import type { Point2 } from "../../../lib/akg/interaction/selection";

type ViewAccess = {
  pick: (x: number, y: number, target: Vector2) => { slot: number } | null;
  selectionArea: (slot: number, x: number, y: number) => { point: Point2 } | null;
};

export function bindBoxInput(canvas: HTMLCanvasElement, view: () => ViewAccess | null) {
  let gesture: { id: number; x: number; y: number; extending: boolean } | null = null;
  const pointers = new Set<number>();
  const ndc = new Vector2();
  const active = () => useInspection.getState().tool === "box";
  const suppress = (event: Event) => { event.preventDefault(); event.stopImmediatePropagation(); };
  const stopCameraEvent = (event: Event) => { if (active()) suppress(event); };
  function down(event: PointerEvent) {
    if (!active()) return;
    suppress(event);
    if (event.button !== 0) return;
    pointers.add(event.pointerId);
    canvas.setPointerCapture(event.pointerId);
    const state = useInteraction.getState();
    if (pointers.size > 1) {
      gesture = null;
      state.cancel();
      return;
    }
    const access = view();
    const hit = access?.pick(event.clientX, event.clientY, ndc);
    if (!hit) return;
    const point = access?.selectionArea(hit.slot, event.clientX, event.clientY)?.point;
    if (!point) return;
    const input = event.pointerType === "touch" || event.pointerType === "pen" ? event.pointerType : "mouse";
    usePresentation.getState().setActive(hit.slot);
    const extending = state.box?.input === input && state.box.slot === hit.slot && state.box.phase === "start";
    if (!extending) state.start(hit.slot, point, input);
    gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, extending };
  }
  function move(event: PointerEvent) {
    if (!active() && !pointers.has(event.pointerId)) return;
    suppress(event);
    if (gesture?.id !== event.pointerId || Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) < 6) return;
    const state = useInteraction.getState();
    const point = state.box && view()?.selectionArea(state.box.slot, event.clientX, event.clientY)?.point;
    if (point) state.update(point);
  }
  function end(event: PointerEvent) {
    if (!pointers.delete(event.pointerId)) return;
    suppress(event);
    if (gesture?.id !== event.pointerId) return;
    const previous = gesture;
    gesture = null;
    const state = useInteraction.getState();
    const point = state.box && view()?.selectionArea(state.box.slot, event.clientX, event.clientY)?.point;
    if (event.type !== "pointerup" || !active()) { state.cancel(); return; }
    if (point && (previous.extending || state.box?.phase === "update" ||
      Math.hypot(event.clientX - previous.x, event.clientY - previous.y) >= 6)) state.previewBox(point);
  }

  function key(event: KeyboardEvent) {
    if (!active()) return;
    const state = useInteraction.getState();
    if (event.key === "Enter") {
      suppress(event);
      if (!state.box) state.start(usePresentation.getState().active, { x: 0.25, y: 0.25 }, "keyboard");
      else if (state.box.phase === "start") state.previewBox({ x: 0.75, y: 0.75 });
      else state.confirmBox();
    }
    const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (!delta || state.box?.input !== "keyboard") return;
    suppress(event);
    const step = event.shiftKey ? 0.05 : 0.01;
    const point = state.box.phase === "start" ? state.box.start : state.box.end;
    const next = { x: Math.max(0, Math.min(1, point.x + delta[0] * step)), y: Math.max(0, Math.min(1, point.y + delta[1] * step)) };
    if (state.box.phase === "start") state.start(state.box.slot, next, "keyboard");
    else state.previewBox(next);
  }

  canvas.addEventListener("pointerdown", down, true);
  canvas.addEventListener("pointermove", move, true);
  canvas.addEventListener("pointerup", end, true);
  canvas.addEventListener("pointercancel", end, true);
  canvas.addEventListener("lostpointercapture", end, true);
  canvas.addEventListener("wheel", stopCameraEvent, { capture: true, passive: false });
  canvas.addEventListener("contextmenu", stopCameraEvent, true);
  canvas.addEventListener("keydown", key, true);
  const stop = usePresentation.subscribe((state, old) => {
    const box = useInteraction.getState().box;
    if (box && (state.active !== box.slot || state.layout !== old.layout || state.maximized !== old.maximized ||
      state.poses !== old.poses || state.projections !== old.projections)) useInteraction.getState().cancel();
  });
  return () => {
    stop();
    canvas.removeEventListener("pointerdown", down, true);
    canvas.removeEventListener("pointermove", move, true);
    canvas.removeEventListener("pointerup", end, true);
    canvas.removeEventListener("pointercancel", end, true);
    canvas.removeEventListener("lostpointercapture", end, true);
    canvas.removeEventListener("wheel", stopCameraEvent, true);
    canvas.removeEventListener("contextmenu", stopCameraEvent, true);
    canvas.removeEventListener("keydown", key, true);
  };
}
