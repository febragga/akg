import {
  Box3, Matrix4, Plane, Vector3, Vector4,
  type BufferGeometry, type Camera, type InstancedMesh, type Line, type Mesh, type Object3D, type Points,
} from "three";

export type Point2 = { x: number; y: number };
export type RegionRule = "window" | "crossing";
export type SelectionOperation = "replace" | "add" | "remove" | "invert" | "clear" | "all";
export type Selectable = { id: string; object: Object3D };
export type Rect = { left: number; right: number; top: number; bottom: number };

export function rectangle(start: Point2, end: Point2): Rect {
  return { left: Math.min(start.x, end.x), right: Math.max(start.x, end.x),
    top: Math.min(start.y, end.y), bottom: Math.max(start.y, end.y) };
}

export function selectionChange(current: readonly string[], context: readonly string[], operation: SelectionOperation): string[] {
  const members = new Set(context);
  if (operation === "clear") return [];
  if (operation === "replace" || operation === "all") return [...members];
  if (operation === "add") return [...new Set([...current, ...members])];
  const kept = current.filter((id) => !members.has(id));
  if (operation === "remove") return kept;
  const selected = new Set(current);
  return [...kept, ...[...members].filter((id) => !selected.has(id))];
}

const tolerance = 1e-8;

// These planes are the pullback of the clip-space inequalities. This works for both camera projections.
function clipPlanes(matrix: Matrix4, rect: Rect) {
  const { elements: e } = matrix;
  function row(axis: number, sign: number, w: number) {
    return new Plane(new Vector3(sign * e[axis] + w * e[3], sign * e[axis + 4] + w * e[7],
      sign * e[axis + 8] + w * e[11]), sign * e[axis + 12] + w * e[15]).normalize();
  }
  return {
    depth: [row(2, 1, 1), row(2, -1, 1)],
    sides: [row(0, 1, -rect.left), row(0, -1, rect.right), row(1, 1, rect.bottom), row(1, -1, -rect.top)],
  };
}

export function cameraDepthPlanes(camera: Camera) {
  const matrix = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  return clipPlanes(matrix, { left: -1, right: 1, top: -1, bottom: 1 }).depth;
}

function classify(box: Box3, planes: readonly Plane[]) {
  let contained = true;
  for (const { normal: n, constant } of planes) {
    const high = n.x * (n.x < 0 ? box.min.x : box.max.x) + n.y * (n.y < 0 ? box.min.y : box.max.y)
      + n.z * (n.z < 0 ? box.min.z : box.max.z) + constant;
    if (high < -tolerance) return -1;
    const low = n.x * (n.x < 0 ? box.max.x : box.min.x) + n.y * (n.y < 0 ? box.max.y : box.min.y)
      + n.z * (n.z < 0 ? box.max.z : box.min.z) + constant;
    if (low < -tolerance) contained = false;
  }
  return contained ? 1 : 0;
}

export function clipPrimitive(points: Vector3[], planes: readonly Plane[], epsilon = tolerance): Vector3[] {
  for (const plane of planes) {
    if (points.length === 0) break;
    if (points.length === 2) {
      const [from, to] = points;
      const a = plane.distanceToPoint(from) + epsilon;
      const b = plane.distanceToPoint(to) + epsilon;
      if (a < 0 && b < 0) return [];
      if ((a < 0) !== (b < 0)) {
        const cut = from.clone().lerp(to, a / (a - b));
        points = a < 0 ? [cut, to] : [from, cut];
      }
      continue;
    }
    const clipped: Vector3[] = [];
    for (let i = 0; i < points.length; i++) {
      const from = points[i];
      const to = points[(i + 1) % points.length];
      const a = plane.distanceToPoint(from) + epsilon;
      const b = plane.distanceToPoint(to) + epsilon;
      if (a >= 0) clipped.push(from);
      if ((a >= 0) !== (b >= 0)) clipped.push(from.clone().lerp(to, a / (a - b)));
    }
    points = clipped;
  }
  return points;
}

type PrimitiveKind = "triangle" | "line" | "segments" | "loop" | "point";
function primitiveKind(object: Object3D): PrimitiveKind | null {
  const line = object as Line & { isLineSegments?: boolean; isLineLoop?: boolean };
  if ((object as Mesh).isMesh) return "triangle";
  if ((object as Points).isPoints) return "point";
  if (line.isLineSegments) return "segments";
  if (line.isLineLoop) return "loop";
  return line.isLine ? "line" : null;
}

function classifyGeometry(geometry: BufferGeometry, kind: PrimitiveKind, world: Matrix4, depth: Plane[], sides: Plane[], rule: RegionRule) {
  const position = geometry.getAttribute("position");
  if (!position) return 0;
  const index = geometry.getIndex();
  const start = geometry.drawRange.start;
  const end = Math.min(index?.count ?? position.count, start + geometry.drawRange.count);
  const size = kind === "triangle" ? 3 : kind === "point" ? 1 : 2;
  const step = kind === "line" || kind === "loop" ? 1 : size;
  if (end - start < size) return 0;
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  if (!geometry.boundingBox || geometry.boundingBox.isEmpty()) return 0;
  const bounds = new Box3().copy(geometry.boundingBox).applyMatrix4(world);
  const depthClass = classify(bounds, depth);
  if (depthClass < 0) return 0;
  const sideClass = classify(bounds, sides);
  if (depthClass === 1 && sideClass !== 0) return sideClass === 1 ? 1 : -1;
  if (rule === "crossing" && sideClass < 0) return -1;

  const cut = rule === "crossing" ? [...depth, ...sides] : depth;
  function point(i: number) {
    return new Vector3().fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(world);
  }
  let found = false;
  const limit = kind === "loop" ? end : end - size + 1;
  for (let i = start; i < limit; i += step) {
    const polygon = clipPrimitive(Array.from({ length: size }, (_, offset) => point(i + offset === end ? start : i + offset)), cut);
    if (!polygon.length) continue;
    if (rule === "crossing") return 1;
    if (polygon.some((vertex) => sides.some((plane) => plane.distanceToPoint(vertex) < -tolerance))) return -1;
    found = true;
  }
  return found ? 1 : 0;
}

/** ID is the application's occurrence/component identity. Multiple drawables of one ID count as one. */
export function queryRegion(objects: Iterable<Selectable>, camera: Camera, ndc: Rect, rule: RegionRule, sections: readonly Plane[] = []) {
  const projection = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const planes = clipPlanes(projection, ndc);
  const depth = [...planes.depth, ...sections];
  const matched = new Set<string>();
  const rejected = new Set<string>();
  const matrix = new Matrix4();
  for (const { id, object } of objects) {
    if (rejected.has(id) || (rule === "crossing" && matched.has(id))) continue;
    const kind = primitiveKind(object);
    if (!kind) continue;
    const mesh = object as InstancedMesh;
    for (let i = 0; i < (mesh.isInstancedMesh ? mesh.count : 1); i++) {
      if (mesh.isInstancedMesh) {
        mesh.getMatrixAt(i, matrix);
        if (matrix.determinant() === 0) continue;
        matrix.premultiply(object.matrixWorld);
      } else matrix.copy(object.matrixWorld);
      const result = classifyGeometry(mesh.geometry, kind, matrix, depth, planes.sides, rule);
      if (result === 1) {
        matched.add(id);
        if (rule === "crossing") break;
      } else if (result === -1 && rule === "window") {
        rejected.add(id);
        break;
      }
    }
  }
  return [...matched].filter((id) => !rejected.has(id));
}

export function screenPoint(point: Vector3, camera: Camera, width: number, height: number) {
  const projected = new Vector4(point.x, point.y, point.z, 1).applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix);
  if (projected.w <= 0 || Math.abs(projected.z) > projected.w) return null;
  return { x: (1 + projected.x / projected.w) * width / 2, y: (1 - projected.y / projected.w) * height / 2, w: projected.w };
}
