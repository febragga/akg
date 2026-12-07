import { Vector3 } from "three";
import { getLocale, getMessages } from "../../../lib/akg/i18n/index.ts";
import { architecturalBody, GroundedWalk, validBody, type BodySettings, type GroundStatus } from "../../../lib/akg/interaction/grounded-walk";
import { SpatialQuery } from "../../../lib/akg/interaction/spatial-query";
import { walkPose, type WalkInput } from "../../../lib/akg/interaction/walk";
import type { ImportedScene } from "../../../lib/geogen/importers/akg-gltf";
import type { Point3 } from "../../../lib/geogen/inspection/sections";
import { useToolkit } from "../state/toolkit-session";
import { usePresentation } from "../state/presentation-store";
import type { CameraPose } from "./camera-state";
import { walkCollisionSources } from "./walk-collision-source";

type Mode = "free" | "preparing" | "grounded";
const neutral = { right: 0, forward: 0, vertical: 0 };

interface CollisionSnapshot {
  mode: Mode;
  scale: number | null;
  body: BodySettings;
  contact: GroundStatus | null;
  message: string;
}

export class WalkCollision {
  private controller: GroundedWalk | null = null;
  private request: AbortController | null = null;
  private start: Vector3 | null = null;
  private listeners = new Set<() => void>();
  private state: CollisionSnapshot = { mode: "free", scale: null, body: { ...architecturalBody }, contact: null, message: "" };

  constructor(private readonly model: ImportedScene) {}

  snapshot = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  get airborne() { return this.controller?.moving ?? false; }

  private update(patch: Partial<CollisionSnapshot>) {
    if (Object.entries(patch).every(([key, value]) => this.state[key as keyof CollisionSnapshot] === value)) return;
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) listener();
  }

  free = () => {
    this.request?.abort();
    this.request = null;
    this.controller = null;
    this.start = null;
    this.update({ mode: "free", contact: null, message: "" });
  };

  scale(value: number) {
    const walk = useToolkit.getState().walk;
    if (!walk || this.state.mode !== "free" || !Number.isFinite(value) || value < 0.01 || value > 2.5) return;
    const body = { ...architecturalBody, height: 1.8 * value, eyeHeight: 1.65 * value, radius: 0.25 * value,
      stepHeight: 0.2 * value, skin: Math.max(0.0001, 0.009 * value), gravity: 9.81 * value };
    this.update({ scale: value, body, message: "" });
    useToolkit.setState({ walk: { ...walk, settings: { ...walk.settings, eyeHeight: body.eyeHeight, speed: 1.5 * value } } });
  }

  prepare = async (refresh = false) => {
    const walk = useToolkit.getState().walk;
    if (!walk || !this.state.scale) return;
    this.request?.abort();
    this.controller = null;
    if (!refresh) this.start = null;
    const request = new AbortController();
    this.request = request;
    this.update({ mode: "preparing", contact: null, message: "" });
    useToolkit.setState({ walk: { ...walk, placing: false, entry: null } });
    try {
      const sources = walkCollisionSources(this.model, walk.slot);
      const index = await SpatialQuery.build(sources, { signal: request.signal });
      if (request.signal.aborted) return;
      const current = useToolkit.getState().walk;
      const camera = usePresentation.getState().access?.pose(walk.slot);
      if (current?.prior !== walk.prior || !camera) { this.free(); return; }
      const partial = Boolean(this.model.sceneGraph.representationPartial || this.model.rhino?.partial);
      this.controller = new GroundedWalk(index, this.state.body, partial);
      this.update({ mode: "grounded" });
      this.place(camera);
    } catch (error) {
      if (!request.signal.aborted) this.fail(error);
    }
  };

  resetTiming() { this.controller?.pause(); }

  setBody(patch: Partial<BodySettings>) {
    const next = { ...this.state.body, ...patch };
    if (!validBody(next)) { this.update({ message: getMessages(getLocale()).clash.walkCollision.invalidBody }); return; }
    const walk = useToolkit.getState().walk;
    const prior = this.controller;
    if (!walk || !prior) return;
    try {
      const candidate = new GroundedWalk(prior.index, next, prior.partial);
      const foot = prior.feet;
      if (foot && !candidate.spawn(foot, true)) {
        this.update({ message: getMessages(getLocale()).clash.walkCollision.capsuleNoFit });
        return;
      }
      this.controller = candidate;
      this.update({ body: next, message: "", contact: candidate.status });
      useToolkit.setState({ walk: { ...walk, settings: { ...walk.settings, eyeHeight: next.eyeHeight } } });
      this.applyEye();
    } catch (error) { this.fail(error); }
  }

  place(pose: CameraPose, floor?: Point3) {
    const controller = this.controller;
    if (!controller) return;
    try {
      if (!controller.spawn(new Vector3(...(floor ?? pose.position)), Boolean(floor))) {
        this.update({ contact: controller.status, message: getMessages(getLocale()).clash.walkCollision.insufficientSpace });
        return;
      }
      if (!this.start && controller.feet) this.start = controller.feet.clone();
      controller.pause();
      this.update({ contact: controller.status, message: "" });
      this.applyEye(pose);
    } catch (error) { this.fail(error); }
  }

  recover = () => {
    try {
      const controller = this.controller;
      if (!controller) return;
      const restored = (this.start && controller.spawn(this.start, true)) || controller.recover();
      if (restored) {
        controller.pause();
        this.update({ contact: controller.status, message: "" });
        this.applyEye();
      } else this.update({ contact: controller.status, message: getMessages(getLocale()).clash.walkCollision.chooseAnotherFloor });
    } catch (error) { this.fail(error); }
  };

  move(pose: CameraPose, input: WalkInput, seconds: number) {
    const walk = useToolkit.getState().walk;
    if (!walk) return pose;
    if (this.state.mode === "free") return walkPose(pose, walk.settings, input, seconds);
    const settings = { ...walk.settings, speed: Math.min(18, walk.settings.speed) };
    const look = walkPose(pose, settings, { ...neutral, lookX: input.lookX, lookY: input.lookY }, 0);
    const controller = this.controller;
    if (!controller || seconds <= 0) return look;
    try {
      const velocity = new Vector3(...walkPose(look, settings, { ...input, vertical: 0, lookX: 0, lookY: 0 }, 0.05).position)
        .sub(new Vector3(...look.position)).multiplyScalar(20);
      controller.advance(seconds, velocity);
      this.update({ contact: controller.status });
      if (new URLSearchParams(window.location.search).has("walkDebug")) {
        window.dispatchEvent(new CustomEvent("akg-walk-collision", { detail: {
          position: controller.feet?.toArray(), eye: controller.eye?.toArray(), status: controller.status,
          normal: controller.lastContact?.normal.toArray(), point: controller.lastContact?.point.toArray(),
          id: controller.lastContact?.id, instance: controller.lastContact?.instance, queries: { ...controller.index.metrics }, index: controller.index.stats,
          iterations: controller.iterations,
        } }));
      }
      return this.eyePose(look);
    } catch (error) {
      this.fail(error);
      return look;
    }
  }

  private fail(error: unknown) {
    this.free();
    const freeMsg = getMessages(getLocale()).clash.walkCollision.freeAvailable;
    this.update({ message: error instanceof Error ? `${error.message} ${freeMsg}` : freeMsg });
  }

  private eyePose(pose: CameraPose): CameraPose {
    const eye = this.controller?.eye;
    if (!eye) return pose;
    const offset = new Vector3(...pose.target).sub(new Vector3(...pose.position));
    return { ...pose, position: eye.toArray(), target: eye.add(offset).toArray() };
  }

  private applyEye(pose?: CameraPose) {
    const walk = useToolkit.getState().walk;
    if (!walk) return;
    const access = usePresentation.getState().access;
    const current = pose ?? access?.pose(walk.slot);
    if (current) access?.applySlot(walk.slot, this.eyePose(walkPose(current, walk.settings, neutral, 0)));
  }
}
