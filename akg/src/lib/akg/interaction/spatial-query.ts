import { Box3, Matrix4, Ray, Triangle, Vector3, type BufferGeometry } from "three";

export type CollisionSource = { id: string; geometry: BufferGeometry; matrix: Matrix4; instance?: number };
export type SpatialNode = { box: Box3; start: number; end: number; left?: SpatialNode; right?: SpatialNode };
export type SpatialTree = { root: SpatialNode; order: Uint32Array; nodes: number };
type Geometry = { tree: SpatialTree; mesh: BufferGeometry; first: number };
type Occurrence = { source: CollisionSource; geometry: Geometry; inverse: Matrix4; box: Box3 };
export interface QueryMetrics {
  broadMs: number;
  narrowMs: number;
  occurrences: number;
  triangles: number;
}

export const spatialBudget = { triangles: 500_000, occurrences: 100_000, candidates: 48_000 };
const leafSize = 8;
const axes = ["x", "y", "z"] as const;
const noYield = async () => {};

export async function buildTree(bounds: Float64Array, checkpoint: () => Promise<void>): Promise<SpatialTree> {
  const count = bounds.length / 6;
  const order = Uint32Array.from({ length: count }, (_, index) => index);
  let nodes = 0;
  let work = 0;
  async function split(start: number, end: number): Promise<SpatialNode> {
    nodes++;
    const box = new Box3();
    for (let i = start; i < end; i++) {
      const at = order[i] * 6;
      box.min.x = Math.min(box.min.x, bounds[at]);
      box.min.y = Math.min(box.min.y, bounds[at + 1]);
      box.min.z = Math.min(box.min.z, bounds[at + 2]);
      box.max.x = Math.max(box.max.x, bounds[at + 3]);
      box.max.y = Math.max(box.max.y, bounds[at + 4]);
      box.max.z = Math.max(box.max.z, bounds[at + 5]);
      if (++work % 2048 === 0) await checkpoint();
    }
    const node = { box, start, end } as SpatialNode;
    if (end - start <= leafSize) return node;
    const [x, y, z] = box.getSize(new Vector3()).toArray();
    const axis = x >= y && x >= z ? 0 : y >= z ? 1 : 2;
    const coordinate = axes[axis];
    const middle = box.min[coordinate] + box.max[coordinate];
    let low = start;
    let high = end - 1;
    while (low <= high) {
      const at = order[low] * 6 + axis;
      if (bounds[at] + bounds[at + 3] < middle) low++;
      else {
        const index = order[low];
        order[low] = order[high];
        order[high--] = index;
      }
    }
    const minimum = (end - start) / 8;
    const cut = low - start >= minimum && end - low >= minimum ? low : Math.floor((start + end) / 2);
    node.left = await split(start, cut);
    node.right = await split(cut, end);
    return node;
  }
  const root = await split(0, count);
  return { root, order, nodes };
}

export function traverse(tree: SpatialTree, box: Box3, visit: (index: number) => void) {
  function query(node: SpatialNode) {
    if (!node.box.intersectsBox(box)) return;
    if (node.left && node.right) {
      query(node.left);
      query(node.right);
    } else {
      for (let i = node.start; i < node.end; i++) visit(tree.order[i]);
    }
  }
  query(tree.root);
}

function triangleAt(geometry: BufferGeometry, offset: number, target: Triangle) {
  const position = geometry.getAttribute("position");
  const index = geometry.getIndex();
  target.a.fromBufferAttribute(position, index ? index.getX(offset) : offset);
  target.b.fromBufferAttribute(position, index ? index.getX(offset + 1) : offset + 1);
  target.c.fromBufferAttribute(position, index ? index.getX(offset + 2) : offset + 2);
  return target;
}

export function writeBounds(target: Float64Array, at: number, box: Box3) {
  target.set([box.min.x, box.min.y, box.min.z, box.max.x, box.max.y, box.max.z], at);
}

export class SpatialQuery {
  readonly bounds: Box3;
  readonly metrics: QueryMetrics = { broadMs: 0, narrowMs: 0, occurrences: 0, triangles: 0 };

  readonly stats: { geometries: number; occurrences: number; triangles: number; nodes: number; orderBytes: number; buildMs: number };
  private readonly tree: SpatialTree;
  private readonly occurrences: Occurrence[];

  private constructor(tree: SpatialTree, occurrences: Occurrence[], stats: SpatialQuery["stats"]) {
    this.tree = tree;
    this.occurrences = occurrences;
    this.stats = stats;
    this.bounds = tree.root.box;
  }

  static async build(sources: Iterable<CollisionSource>, options: { signal?: AbortSignal; synchronous?: boolean } = {}) {
    const started = performance.now();
    let yielded = started;
    const checkpoint = options.synchronous ? noYield : async () => {
      options.signal?.throwIfAborted();
      if (performance.now() - yielded < 7) return;
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      options.signal?.throwIfAborted();
      yielded = performance.now();
    };
    const cache = new Map<BufferGeometry, Geometry | null>();
    const occurrences: Occurrence[] = [];
    const triangle = new Triangle();
    const box = new Box3();
    let triangles = 0;
    let nodes = 0;
    let orderBytes = 0;
    for (const source of sources) {
      if (occurrences.length >= spatialBudget.occurrences) throw new Error("Limite de ocorrências para colisão excedido.");
      if (source.matrix.elements.some((value) => !Number.isFinite(value)) || !source.matrix.determinant()) {
        throw new Error("Transformação de colisão incompatível.");
      }
      if (!cache.has(source.geometry)) {
        const mesh = source.geometry;
        const attr = mesh.getAttribute("position");
        const length = mesh.getIndex()?.count ?? attr?.count ?? 0;
        const first = Math.max(0, mesh.drawRange.start);
        const count = Math.floor(Math.min(length - first, mesh.drawRange.count) / 3);
        if (!attr || count <= 0) {
          cache.set(mesh, null);
          continue;
        }
        triangles += count;
        if (triangles > spatialBudget.triangles) throw new Error("Limite de triângulos únicos para colisão excedido.");
        const bounds = new Float64Array(count * 6);
        for (let i = 0; i < count; i++) {
          triangleAt(mesh, first + i * 3, triangle);
          box.setFromPoints([triangle.a, triangle.b, triangle.c]);
          if (![...box.min, ...box.max].every(Number.isFinite)) throw new Error("Triângulo de colisão incompatível.");
          writeBounds(bounds, i * 6, box);
          if (i % 2048 === 0) await checkpoint();
        }
        const tree = await buildTree(bounds, checkpoint);
        nodes += tree.nodes;
        orderBytes += tree.order.byteLength;
        cache.set(mesh, { tree, mesh, first });
      }
      const geometry = cache.get(source.geometry);
      if (geometry) occurrences.push({ source, geometry, inverse: source.matrix.clone().invert(),
        box: geometry.tree.root.box.clone().applyMatrix4(source.matrix) });
      if (occurrences.length % 128 === 0) await checkpoint();
    }
    options.signal?.throwIfAborted();
    if (!occurrences.length) throw new Error("Nenhuma superfície residente para colisão.");
    const bounds = new Float64Array(occurrences.length * 6);
    for (const [index, entry] of occurrences.entries()) {
      writeBounds(bounds, index * 6, entry.box);
      if (index % 2048 === 0) await checkpoint();
    }
    const tree = await buildTree(bounds, checkpoint);
    options.signal?.throwIfAborted();
    return new SpatialQuery(tree, occurrences, { geometries: [...cache.values()].filter(Boolean).length,
      triangles, occurrences: occurrences.length, nodes: nodes + tree.nodes, orderBytes: orderBytes + tree.order.byteLength,
      buildMs: performance.now() - started });
  }

  resetMetrics() { Object.assign(this.metrics, { broadMs: 0, narrowMs: 0, occurrences: 0, triangles: 0 }); }

  private candidateIndices(bounds: Box3) {
    const started = performance.now();
    const found: number[] = [];
    traverse(this.tree, bounds, (index) => {
      const entry = this.occurrences[index];
      if (entry.box.intersectsBox(bounds)) found.push(index);
    });
    this.metrics.broadMs += performance.now() - started;
    this.metrics.occurrences += found.length;
    return found;
  }

  nearby(bounds: Box3) {
    return this.candidateIndices(bounds).map((index) => this.occurrences[index].source);
  }

  triangles(bounds: Box3, visit: (face: Triangle, source: CollisionSource) => void) {
    const found = this.candidateIndices(bounds);
    const started = performance.now();
    const local = new Box3();
    const face = new Triangle();
    const worldBounds = new Box3();
    let count = 0;
    try {
      for (const index of found) {
        const { source, geometry, inverse } = this.occurrences[index];
        local.copy(bounds).applyMatrix4(inverse);
        traverse(geometry.tree, local, (item) => {
          if (++count > spatialBudget.candidates) throw new Error("Consulta local de colisão excedeu o orçamento.");
          triangleAt(geometry.mesh, geometry.first + item * 3, face);
          face.a.applyMatrix4(source.matrix);
          face.b.applyMatrix4(source.matrix);
          face.c.applyMatrix4(source.matrix);
          worldBounds.setFromPoints([face.a, face.b, face.c]);
          if (worldBounds.intersectsBox(bounds)) visit(face, source);
        });
      }
    } finally {
      this.metrics.narrowMs += performance.now() - started;
      this.metrics.triangles += count;
    }
  }

  closestSurface(point: Vector3, distance: number) {
    const near = new Vector3();
    let nearest = distance * distance;
    let hit: { point: Vector3; id: string; distance: number; instance?: number } | null = null;
    this.triangles(new Box3(point.clone(), point.clone()).expandByScalar(distance), (face, source) => {
      if (face.getArea() === 0) return;
      face.closestPointToPoint(point, near);
      const square = near.distanceToSquared(point);
      if (square > nearest) return;
      nearest = square;
      hit = { point: near.clone(), id: source.id, instance: source.instance, distance: Math.sqrt(square) };
    });
    return hit as { point: Vector3; id: string; distance: number; instance?: number } | null;
  }

  raycast(ray: Ray, distance: number) {
    let nearest = distance;
    let hit: { point: Vector3; normal: Vector3; id: string; distance: number; instance?: number } | null = null;
    const result = new Vector3();
    const box = new Box3().setFromPoints([ray.origin, ray.at(distance, new Vector3())]).expandByScalar(1e-7);
    this.triangles(box, (face, source) => {
      if (!ray.intersectTriangle(face.a, face.b, face.c, false, result)) return;
      const range = result.distanceTo(ray.origin);
      if (range > nearest) return;
      nearest = range;
      const normal = face.getNormal(new Vector3());
      if (normal.dot(ray.direction) > 0) normal.negate();
      hit = { point: result.clone(), normal, id: source.id, instance: source.instance, distance: range };
    });
    return hit as { point: Vector3; normal: Vector3; id: string; distance: number; instance?: number } | null;
  }
}
