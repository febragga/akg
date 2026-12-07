import { Triangle, Vector3 } from "three";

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

export function segmentTriangleQuery() {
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

