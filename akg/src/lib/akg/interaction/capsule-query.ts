import { Box3, Triangle, Vector3 } from "three";
import { axisNormals } from "../../geogen/inspection/sections.ts";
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

function closestSegments(a: Vector3, b: Vector3, c: Vector3, d: Vector3, p: Vector3, q: Vector3,
  first: Vector3, second: Vector3, offset: Vector3) {
  first.subVectors(b, a);
  second.subVectors(d, c);
  offset.subVectors(a, c);
  const u = first.lengthSq();
  const v = second.lengthSq();
  const cross = first.dot(second);
  const r = first.dot(offset);
  const s = second.dot(offset);
  const determinant = u * v - cross * cross;
  let x = determinant > 1e-16 * u * v ? Math.max(0, Math.min(1, (cross * s - r * v) / determinant)) : 0;
  let y = v > 0 ? (cross * x + s) / v : 0;
  if (y < 0 || y > 1 || v === 0) {
    y = Math.max(0, Math.min(1, y));
    x = u > 0 ? Math.max(0, Math.min(1, (cross * y - r) / u)) : 0;
  }
  p.copy(a).addScaledVector(first, x);
  q.copy(c).addScaledVector(second, y);
}

function distanceQuery() {
  const p = new Vector3();
  const q = new Vector3();
  const first = new Vector3();
  const second = new Vector3();
  const offset = new Vector3();
  const onAxis = new Vector3();
  const onFace = new Vector3();
  function distance(face: Triangle, a: Vector3, b: Vector3, normal: Vector3) {
    const sideA = p.subVectors(a, face.a).dot(normal);
    const sideB = p.subVectors(b, face.a).dot(normal);
    if (sideA * sideB <= 0 && sideA !== sideB) {
      p.lerpVectors(a, b, sideA / (sideA - sideB));
      if (face.containsPoint(p)) {
        onAxis.copy(p);
        onFace.copy(p);
        return 0;
      }
    }
    face.closestPointToPoint(a, onFace);
    onAxis.copy(a);
    let closest = a.distanceToSquared(onFace);
    face.closestPointToPoint(b, q);
    const endpoint = b.distanceToSquared(q);
    if (endpoint < closest) {
      closest = endpoint;
      onAxis.copy(b);
      onFace.copy(q);
    }
    const vertices = [face.a, face.b, face.c];
    for (let i = 0; i < 3; i++) {
      closestSegments(a, b, vertices[i], vertices[(i + 1) % 3], p, q, first, second, offset);
      const edge = p.distanceToSquared(q);
      if (edge < closest) {
        closest = edge;
        onAxis.copy(p);
        onFace.copy(q);
      }
    }
    return Math.sqrt(closest);
  }
  return { distance, onAxis, onFace };
}

function queryCapsule(index: SpatialQuery, capsule: Capsule, movement: Vector3, overlap: boolean) {
  const query = distanceQuery();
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
