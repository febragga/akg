import { Box3, Vector3 } from "three";
import { axisNormals } from "../../geogen/inspection/sections.ts";
import { segmentTriangleQuery } from "../geometry-distance.ts";
import type { SpatialQuery } from "./spatial-query.ts";

export const walkUp = new Vector3(...axisNormals.Z);
const epsilon = 1e-7;
export type Capsule = { feet: Vector3; height: number; radius: number; skin: number };
export type CapsuleContact = { time: number; distance: number; normal: Vector3; surface: Vector3; point: Vector3; id: string; instance?: number };

function bounds(capsule: Capsule, movement: Vector3) {
  const { feet, height, radius, skin } = capsule;
  const top = feet.clone().addScaledVector(walkUp, height - radius);
  const bottom = feet.clone().addScaledVector(walkUp, radius);
  return new Box3().setFromPoints([bottom, top, bottom.clone().add(movement), top.clone().add(movement)])
    .expandByScalar(radius + skin + epsilon);
}

function queryCapsule(index: SpatialQuery, capsule: Capsule, movement: Vector3, overlap: boolean) {
  const query = segmentTriangleQuery();
  const surface = new Vector3();
  const normal = new Vector3();
  const start = capsule.feet.clone().addScaledVector(walkUp, capsule.radius);
  const end = capsule.feet.clone().addScaledVector(walkUp, capsule.height - capsule.radius);
  const a = new Vector3();
  const b = new Vector3();
  let best: CapsuleContact | null = null;
  const radius = capsule.radius + capsule.skin;
  index.triangles(bounds(capsule, movement), (face, source) => {
    if (face.getNormal(surface).lengthSq() === 0) return;
    let t = 0;
    let distance = Infinity;
    for (let iteration = 0; iteration < 24; iteration++) {
      if (t > 1 || (!overlap && best && t > best.time + epsilon)) return;
      a.copy(start).addScaledVector(movement, t);
      b.copy(end).addScaledVector(movement, t);
      distance = query.distance(face, a, b, surface);
      if (distance > epsilon) normal.subVectors(query.onAxis, query.onFace).multiplyScalar(1 / distance);
      else {
        normal.copy(surface);
        const side = a.clone().lerp(b, 0.5).sub(face.a).dot(surface);
        if (side < -epsilon || (Math.abs(side) <= epsilon && surface.dot(movement) > 0)) normal.negate();
      }
      const gap = distance - radius;
      const approach = -normal.dot(movement);
      if (overlap ? gap >= -epsilon : approach <= epsilon) return;
      if (overlap || gap <= epsilon || iteration === 23) break;
      t += gap / approach;
    }
    const oriented = surface.clone();
    if (oriented.dot(normal) < 0) oriented.negate();
    const support = movement.dot(walkUp) < 0 ? oriented.dot(walkUp) : -oriented.dot(walkUp);
    const bestSupport = best ? (movement.dot(walkUp) < 0 ? 1 : -1) * best.surface.dot(walkUp) : 0;
    if (!best || (overlap ? distance < best.distance :
      t < best.time - epsilon || (t <= best.time + epsilon && support > bestSupport))) {
      best = { time: t, distance, normal: normal.clone(), surface: oriented, point: query.onFace.clone(), id: source.id, instance: source.instance };
    }
  });
  return best as CapsuleContact | null;
}

export function sweepCapsule(index: SpatialQuery, capsule: Capsule, displacement: Vector3) {
  return displacement.lengthSq() > epsilon * epsilon ? queryCapsule(index, capsule, displacement, false) : null;
}

export function overlapCapsule(index: SpatialQuery, capsule: Capsule) {
  return queryCapsule(index, capsule, new Vector3(), true);
}

export function probeGround(index: SpatialQuery, capsule: Capsule, range: number, maxSlope: number) {
  const movement = walkUp.clone().multiplyScalar(-range);
  const hit = sweepCapsule(index, capsule, movement);
  if (!hit || hit.surface.dot(walkUp) + epsilon < Math.cos(maxSlope * Math.PI / 180) || hit.normal.dot(walkUp) < 0.12) {
    return null;
  }
  return { hit, feet: capsule.feet.clone().addScaledVector(movement, hit.time) };
}
