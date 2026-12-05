import { Vector3 } from "three";
import { axisNormals, type CadAxis, type Point3 } from "../../geogen/inspection/sections.ts";
import type { Segment } from "./precision.ts";

export const precisionAxes = ["X", "Y", "Z"] as const;
export type PrecisionFrame = { id: string; axes: Readonly<Record<CadAxis, readonly [number, number, number]>> };
export const cadPrecisionFrame: PrecisionFrame = { id: "cad-world", axes: axisNormals };
export type PrecisionGuide = {
  kind: "axis-alignment" | "parallel" | "ortho";
  start: Point3;
  end: Point3;
  axis?: CadAxis;
  frameId?: string;
};

const coordinateMagnitude = ({ x, y, z }: Vector3) => Math.max(Math.abs(x), Math.abs(y), Math.abs(z));

/** Compares finite segments in world meters. Collinear overlaps have no unique snap point. */
export function intersectSegments([a, b]: Segment, [c, d]: Segment, toleranceM = 1e-9) {
  const u = b.clone().sub(a), v = d.clone().sub(c), offset = c.clone().sub(a);
  const lengthU = u.length(), lengthV = v.length();
  if (lengthU === 0 || lengthV === 0) return null;
  const roundoff = 4 * Number.EPSILON * Math.max(coordinateMagnitude(a), coordinateMagnitude(b),
    coordinateMagnitude(c), coordinateMagnitude(d), lengthU, lengthV);
  const tolerance = Math.max(toleranceM, roundoff);
  u.divideScalar(lengthU);
  v.divideScalar(lengthV);
  const normal = u.clone().cross(v);
  const sineSquared = normal.lengthSq();
  let s: number;
  let t: number;
  if (sineSquared > 1e-24) {
    s = offset.clone().cross(v).dot(normal) / sineSquared;
    t = offset.clone().cross(u).dot(normal) / sineSquared;
  } else {
    const start = offset.dot(u), end = d.clone().sub(a).dot(u);
    const low = Math.max(0, Math.min(start, end)), high = Math.min(lengthU, Math.max(start, end));
    if (high - low > roundoff || low - high > tolerance) return null;
    s = (low + high) / 2;
    t = a.clone().addScaledVector(u, s).sub(c).dot(v);
  }
  if (s < -tolerance || t < -tolerance || s > lengthU + tolerance || t > lengthV + tolerance) return null;
  const first = a.clone().addScaledVector(u, Math.min(lengthU, Math.max(0, s)));
  const second = c.clone().addScaledVector(v, Math.min(lengthV, Math.max(0, t)));
  const error = first.distanceTo(second);
  if (error > tolerance) return null;
  return { point: first.lerp(second, 0.5), approximate: error > roundoff };
}

export function axisProjections(origin: Vector3, target: Vector3, frame: PrecisionFrame = cadPrecisionFrame) {
  const delta = target.clone().sub(origin);
  return precisionAxes.map((axis) => {
    const direction = new Vector3(...frame.axes[axis]).normalize();
    const distance = delta.dot(direction);
    return { axis, point: origin.clone().addScaledVector(direction, distance), distance: Math.abs(distance) };
  });
}

export function orthoProjection(origin: Vector3, target: Vector3, frame: PrecisionFrame = cadPrecisionFrame) {
  return axisProjections(origin, target, frame).reduce((best, next) => next.distance > best.distance ? next : best);
}

export function parallelProjection(origin: Vector3, target: Vector3, [a, b]: Segment) {
  const direction = b.clone().sub(a);
  if (!direction.lengthSq()) return null;
  direction.normalize();
  return origin.clone().addScaledVector(direction, target.clone().sub(origin).dot(direction));
}
