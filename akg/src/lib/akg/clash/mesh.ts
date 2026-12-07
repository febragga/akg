import { Box3, Matrix4, Ray, Triangle, Vector3 } from "three";
import { buildTree, traverse, writeBounds, type SpatialTree } from "../interaction/spatial-query.ts";
import type { ClashMesh, SolidQuality } from "./contracts.ts";

export type PreparedMesh = {
  id: string;
  positions: ClashMesh["positions"];
  valid: Uint32Array;
  vertices: number[];
  shells: number[];
  tree?: SpatialTree;
  quality: SolidQuality;
};
export type PreparedPart = {
  slot: number;
  mesh: PreparedMesh;
  matrix: Matrix4;
  inverse: Matrix4;
  bounds: Box3;
};
export type Checkpoint = () => Promise<void>;

function point(positions: ArrayLike<number>, index: number, target: Vector3) {
  return target.fromArray(positions, index * 3);
}

export function readTriangle(mesh: PreparedMesh, face: number, target: Triangle, matrix?: Matrix4) {
  const at = face * 3;
  point(mesh.positions, mesh.valid[at], target.a);
  point(mesh.positions, mesh.valid[at + 1], target.b);
  point(mesh.positions, mesh.valid[at + 2], target.c);
  if (matrix) {
    target.a.applyMatrix4(matrix);
    target.b.applyMatrix4(matrix);
    target.c.applyMatrix4(matrix);
  }
  return target;
}

export async function prepareMesh(mesh: ClashMesh, checkpoint: Checkpoint): Promise<PreparedMesh> {
  const { id, positions, indices } = mesh;
  const count = indices?.length ?? positions.length / 3;
  const prepared: PreparedMesh = { id, positions, valid: new Uint32Array(0), vertices: [], shells: [], quality: "empty" };
  if (positions.length % 3 || count % 3) return { ...prepared, quality: "degenerate" };
  if (!count) return prepared;
  const welded = new Map<string, number>();
  const families = new Map<number, number>();
  function root(index: number): number {
    let head = index;
    while (families.has(head)) head = families.get(head)!;
    while (index !== head) {
      const next = families.get(index)!;
      families.set(index, head);
      index = next;
    }
    return head;
  }
  const sides = new Map<string, { count: number; orientation: number }>();
  const faces: number[] = [];
  const seenFaces = new Set<string>();
  const face = new Triangle();
  const ab = new Vector3(), ac = new Vector3();
  const origin = new Vector3();
  let signedVolume = 0;
  let degeneracy = false;
  let duplicates = false;
  for (let i = 0; i < count; i += 3) {
    if (i % 3072 === 0) await checkpoint();
    const ids = [indices?.[i] ?? i, indices?.[i + 1] ?? i + 1, indices?.[i + 2] ?? i + 2];
    const vertices = [face.a, face.b, face.c];
    if (!ids.every((index, at) => index * 3 + 2 < positions.length && point(positions, index, vertices[at]).toArray().every(Number.isFinite))) {
      degeneracy = true;
      continue;
    }
    ab.subVectors(face.b, face.a);
    ac.subVectors(face.c, face.a);
    // A dimensionless angle test keeps small, well-shaped triangles valid.
    if (ab.cross(ac).lengthSq() <= 1e-28 * face.a.distanceToSquared(face.b) * ac.lengthSq()) {
      degeneracy = true;
      continue;
    }
    const corners = ids.map((index, at) => {
      const key = vertices[at].toArray().join(",");
      const existing = welded.get(key);
      if (existing !== undefined) return existing;
      welded.set(key, index);
      return index;
    });
    const signature = [...corners].sort((a, b) => a - b).join(":");
    if (seenFaces.has(signature)) {
      duplicates = true;
      continue;
    }
    seenFaces.add(signature);
    if (!faces.length) origin.copy(face.a);
    signedVolume += face.a.clone().sub(origin).dot(ab.crossVectors(face.b.clone().sub(origin), face.c.clone().sub(origin)));
    faces.push(...ids);
    for (let j = 0; j < 3; j++) {
      const a = corners[j], b = corners[(j + 1) % 3];
      const first = root(a), second = root(b);
      if (first !== second) families.set(first, second);
      const key = a < b ? a + ":" + b : b + ":" + a;
      const edge = sides.get(key) ?? { count: 0, orientation: 0 };
      edge.count++;
      edge.orientation += a < b ? 1 : -1;
      sides.set(key, edge);
    }
  }
  if (!faces.length) return { ...prepared, quality: "degenerate" };
  let open = false, nonManifold = duplicates, inconsistent = false;
  for (const edge of sides.values()) {
    open ||= edge.count === 1;
    nonManifold ||= edge.count > 2;
    inconsistent ||= edge.count === 2 && edge.orientation !== 0;
  }
  const quality: SolidQuality = nonManifold ? "nonManifold" : degeneracy ? "degenerate" : inconsistent ? "orientation" : open ? "open"
    : signedVolume !== 0 && Number.isFinite(signedVolume) ? "closed" : "degenerate";
  prepared.quality = quality;
  prepared.vertices = [...welded.values()];
  prepared.shells = [...new Set(prepared.vertices.map(root))];
  prepared.valid = Uint32Array.from(faces);
  const bounds = new Float64Array(faces.length * 2);
  const box = new Box3();
  for (let i = 0; i < faces.length / 3; i++) {
    if (i % 1024 === 0) await checkpoint();
    readTriangle(prepared, i, face);
    writeBounds(bounds, i * 6, box.setFromPoints([face.a, face.b, face.c]));
  }
  prepared.tree = await buildTree(bounds, checkpoint);
  return prepared;
}

const directions = [new Vector3(1, .387, .217), new Vector3(-.269, 1, .467), new Vector3(.173, -.647, 1)];

export type SolidPosition = "inside" | "outside" | "boundary" | "unknown";

export function containsPoint(part: PreparedPart, world: Vector3, epsilon: number): SolidPosition {
  const tree = part.mesh.tree;
  if (!tree || part.mesh.quality !== "closed") return "unknown";
  if (!part.bounds.clone().expandByScalar(epsilon).containsPoint(world)) return "outside";
  const face = new Triangle(), near = new Vector3();
  let boundary = false;
  const pointBounds = new Box3(world.clone(), world.clone()).expandByScalar(epsilon).applyMatrix4(part.inverse);
  traverse(tree, pointBounds, (index) => {
    if (!boundary && readTriangle(part.mesh, index, face, part.matrix).closestPointToPoint(world, near).distanceToSquared(world) <= epsilon * epsilon) {
      boundary = true;
    }
  });
  if (boundary) return "boundary";

  const local = world.clone().applyMatrix4(part.inverse);
  let decision: boolean | undefined;
  for (const direction of directions) {
    const ray = new Ray(local, direction.clone().transformDirection(part.inverse));
    const hits: number[] = [];
    let edgeHit = false;
    const bary = new Vector3();
    const scan = (node: SpatialTree["root"]) => {
      if (!ray.intersectsBox(node.box)) return;
      if (node.left && node.right) { scan(node.left); scan(node.right); return; }
      for (let i = node.start; i < node.end; i++) {
        readTriangle(part.mesh, tree.order[i], face);
        if (!ray.intersectTriangle(face.a, face.b, face.c, false, near)) continue;
        face.getBarycoord(near, bary);
        if (Math.min(bary.x, bary.y, bary.z) < 1e-10) edgeHit = true;
        hits.push(near.applyMatrix4(part.matrix).distanceTo(world));
      }
    };
    scan(tree.root);
    if (edgeHit) continue;
    hits.sort((a, b) => a - b);
    let crossings = 0, last = -Infinity;
    for (const hit of hits) if (hit - last > epsilon) { crossings++; last = hit; }
    const inside = crossings % 2 === 1;
    if (decision !== undefined && decision !== inside) return "unknown";
    decision = inside;
  }
  return decision === undefined ? "unknown" : decision ? "inside" : "outside";
}

export function coincidentTriangles(a: PreparedPart, b: PreparedPart, tolerance: number) {
  if (a.mesh.valid.length !== b.mesh.valid.length || a.mesh.valid.length > 30_000) return false;
  if (a.bounds.min.distanceTo(b.bounds.min) > tolerance || a.bounds.max.distanceTo(b.bounds.max) > tolerance) return false;
  if (a.mesh === b.mesh && a.matrix.equals(b.matrix)) return true;
  const sorted = (part: PreparedPart) => {
    const face = new Triangle(), signatures: Vector3[][] = [];
    const order = (a: Vector3, b: Vector3) => a.x - b.x || a.y - b.y || a.z - b.z;
    for (let i = 0; i < part.mesh.valid.length / 3; i++) {
      readTriangle(part.mesh, i, face, part.matrix);
      signatures.push([face.a.clone(), face.b.clone(), face.c.clone()].sort(order));
    }
    return signatures.sort((a, b) => order(a[0], b[0]) || order(a[1], b[1]) || order(a[2], b[2]));
  };
  const first = sorted(a), second = sorted(b);
  return first.every((face, i) => face.every((vertex, j) => vertex.distanceToSquared(second[i][j]) <= tolerance * tolerance));
}
