import { Box3, Matrix4, Vector3 } from "three";
import { buildTree, traverse, writeBounds, type SpatialTree } from "../interaction/spatial-query.ts";
import { clashFilePairId, clashPairId, clashScopeKey, type ClashDiagnostic, type ClashElement, type ClashInput, type ClashKind,
  type ClashPair, type ClashProgress, type ClashReport, type ClashRule, type ClashStats } from "./contracts.ts";
import { prepareMesh, type PreparedPart } from "./mesh.ts";
import { boxDistanceSquared, inspectParts } from "./narrow.ts";

type Prepared = { element: ClashElement; parts: PreparedPart[]; bounds: Box3 };
const maxOccurrences = 100_000;
const maxTriangles = 500_000;
const maxPairs = 150_000;
const maxTriangleTests = 1_500_000;
const rank: Record<ClashKind, number> = { hard: 7, containment: 6, duplicate: 5, surface: 4, contact: 3, clearance: 2, inconclusive: 1 };

type Options = { signal?: AbortSignal; progress?: (event: ClashProgress) => void };
export type ClashIndex = {
  origin: Vector3;
  occurrences: Prepared[];
  tree?: SpatialTree;
  diagnostics: ClashDiagnostic[];
  invalidFrame: boolean;
  partial: boolean;
  stats: Pick<ClashStats, "indexMs" | "indexBytes" | "triangles">;
};

function checkpoints(signal?: AbortSignal) {
  let start = performance.now();
  return async () => {
    signal?.throwIfAborted();
    if (performance.now() - start < 8) return;
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    signal?.throwIfAborted();
    start = performance.now();
  };
}

function affine(matrix: Matrix4) {
  const a = matrix.elements;
  return a.every(Number.isFinite) && a[3] === 0 && a[7] === 0 && a[11] === 0 && a[15] === 1 &&
    Number.isFinite(matrix.determinant()) && matrix.determinant() !== 0;
}

export async function buildClashIndex(input: ClashInput, { signal, progress }: Options = {}): Promise<ClashIndex> {
  const start = performance.now();
  const checkpoint = checkpoints(signal);
  signal?.throwIfAborted();
  const diagnostics = [...(input.diagnostics ?? [])];
  const occurrences: Prepared[] = [];
  const origin = new Vector3();
  const result: ClashIndex = {
    origin, occurrences, diagnostics, partial: Boolean(input.partial), invalidFrame: false,
    stats: { indexMs: 0, indexBytes: 0, triangles: 0 },
  };
  if (input.partial) diagnostics.push({ code: "partialModel" });
  const frames = new Map(input.frames.map((frame) => [clashScopeKey(frame.scope), frame]));
  const spaces = new Set<string>();
  const declaredCrs = new Set<string>();
  const matrices = new Map<string, Matrix4>();
  for (const { element } of input.occurrences) {
    const key = clashScopeKey(element.scope);
    if (matrices.has(key)) continue;
    const frame = frames.get(key);
    if (!frame || !frame.space) { result.invalidFrame = true; break; }
    if (!Number.isFinite(frame.metersPerUnit) || frame.metersPerUnit <= 0) {
      diagnostics.push({ code: "unconfirmedScale", element: element.id });
      result.invalidFrame = true;
      break;
    }
    const s = frame.metersPerUnit;
    const matrix = new Matrix4().fromArray(frame.modelToFrame).scale(new Vector3(s, s, s));
    if (!affine(matrix)) { result.invalidFrame = true; break; }
    matrices.set(key, matrix);
    spaces.add(frame.space);
    if (frame.crs && !frame.alignmentConfirmed) declaredCrs.add(frame.crs);
  }
  if (result.invalidFrame || spaces.size > 1 || declaredCrs.size > 1 || frames.size !== input.frames.length) {
    result.invalidFrame = true;
    diagnostics.push({ code: "incompatibleFrame" });
    return result;
  }

  const meshes = new Map<number, Awaited<ReturnType<typeof prepareMesh>>>();
  const seen = new Set<string>();
  const ordered = [...input.occurrences].sort(({ element: a }, { element: b }) => a.id < b.id ? -1 : a.id === b.id ? 0 : 1);
  let indexedTriangles = 0, nodes = 0, orderBytes = 0;
  let budgetHit = false;
  progress?.({ stage: "index", completed: 0, total: ordered.length });
  for (const [count, row] of ordered.entries()) {
    if (count >= maxOccurrences || budgetHit) { result.partial = true; diagnostics.push({ code: "budget" }); break; }
    if (count % 128 === 0) {
      progress?.({ stage: "index", completed: count, total: ordered.length });
      await checkpoint();
    }
    if (seen.has(row.element.id)) {
      result.partial = true;
      diagnostics.push({ code: "invalidGeometry", element: row.element.id, quality: "unsupported" });
      continue;
    }
    seen.add(row.element.id);
    const transform = matrices.get(clashScopeKey(row.element.scope))!;
    const bounds = new Box3(), parts: PreparedPart[] = [];
    for (const [slot, part] of row.parts.entries()) {
      const source = input.meshes[part.mesh];
      const matrix = new Matrix4().multiplyMatrices(transform, new Matrix4().fromArray(part.transform));
      if (!affine(matrix) || !source) {
        diagnostics.push({ code: "invalidGeometry", element: row.element.id, quality: "unsupported" });
        result.partial = true;
        continue;
      }
      let mesh = meshes.get(part.mesh);
      if (!mesh) {
        const count = (source.indices?.length ?? source.positions.length / 3) / 3;
        if (indexedTriangles + count > maxTriangles) { budgetHit = true; break; }
        indexedTriangles += count;
        mesh = await prepareMesh(source, checkpoint);
        meshes.set(part.mesh, mesh);
        if (mesh.tree) {
          nodes += mesh.tree.nodes;
          orderBytes += mesh.tree.order.byteLength;
        }
      }
      if (mesh.quality !== "closed") diagnostics.push({ code: "invalidGeometry", element: row.element.id, quality: mesh.quality });
      if (!mesh.tree) { result.partial = true; continue; }
      if (mesh.quality !== "closed" && mesh.quality !== "open") result.partial = true;
      if (!occurrences.length && !parts.length) mesh.tree.root.box.getCenter(origin).applyMatrix4(matrix);
      matrix.setPosition(new Vector3().setFromMatrixPosition(matrix).sub(origin));
      const worldBounds = mesh.tree.root.box.clone().applyMatrix4(matrix);
      if (![...worldBounds.min, ...worldBounds.max].every(Number.isFinite)) {
        diagnostics.push({ code: "invalidGeometry", element: row.element.id, quality: "unsupported" });
        result.partial = true;
        continue;
      }
      parts.push({ slot, mesh, matrix, inverse: matrix.clone().invert(), bounds: worldBounds });
      bounds.union(worldBounds);
    }
    if (budgetHit) {
      diagnostics.push({ code: "budget" });
      result.partial = true;
      break;
    }
    if (parts.length) occurrences.push({ element: row.element, parts, bounds });
  }
  if (occurrences.length) {
    const bounds = new Float64Array(occurrences.length * 6);
    for (const [index, entry] of occurrences.entries()) writeBounds(bounds, index * 6, entry.bounds);
    result.tree = await buildTree(bounds, checkpoint);
    nodes += result.tree.nodes;
    orderBytes += result.tree.order.byteLength;
  }
  result.stats = { indexMs: performance.now() - start, indexBytes: orderBytes + nodes * 48, triangles: indexedTriangles };
  return result;
}

export type ClashExecution = {
  a: readonly string[] | null;
  b: readonly string[] | null;
  rule: Pick<ClashRule, "analyses" | "tolerances" | "exclude">;
};

function worldBox(a: Box3, b: Box3, origin: Vector3) {
  const box = a.clone().intersect(b);
  if (box.isEmpty()) box.copy(a).union(b);
  return { min: box.min.add(origin).toArray(), max: box.max.add(origin).toArray() };
}

export async function runClash(index: ClashIndex, { a, b, rule }: ClashExecution,
  { signal, progress, reusedIndex = false }: Options & { reusedIndex?: boolean } = {}): Promise<ClashReport> {
  signal?.throwIfAborted();
  const { tolerances, analyses } = rule;
  if ([tolerances.contactM, tolerances.clearanceM, tolerances.duplicateM, tolerances.penetrationM ?? 0]
    .some((value) => !Number.isFinite(value) || value < 0) || !analyses.length) throw new RangeError("invalidClashRule");
  const pairs: ClashPair[] = [];
  const diagnostics = [...index.diagnostics];
  const stats: ClashStats = { ...index.stats, elements: 0, candidates: 0, potentialPairs: 0, tested: 0, triangleTests: 0,
    broadMs: 0, narrowMs: 0, reusedIndex };
  if (reusedIndex) stats.indexMs = 0;
  if (tolerances.penetrationM !== null) diagnostics.push({ code: "penetrationUnavailable" });
  const checkpoint = checkpoints(signal);
  const selectionA = a ? new Set(a) : null, selectionB = b ? new Set(b) : null;
  const eligible = index.occurrences.map(({ element }) => [!selectionA || selectionA.has(element.id), !selectionB || selectionB.has(element.id)]);
  let countA = 0, countB = 0, both = 0;
  for (const [a, b] of eligible) { countA += +a; countB += +b; both += +(a && b); }
  stats.elements = countA + countB - both;
  stats.potentialPairs = countA * countB - both * (both + 1) / 2;
  const tree = index.tree;
  if (!tree || !stats.potentialPairs) {
    if (!index.invalidFrame) diagnostics.push({ code: "emptySelection" });
    return { state: index.invalidFrame ? "inconclusive" : index.partial ? "partial" : "completed", pairs, diagnostics, stats };
  }

  const extent = tree.root.box.getSize(new Vector3()).length();
  const epsilon = Math.max(1e-9, extent * 1e-13, index.origin.length() * Number.EPSILON * 8);
  const radius = Math.max(tolerances.contactM, tolerances.clearanceM, tolerances.duplicateM) + epsilon;
  const excluded = new Set(rule.exclude ?? []);
  const candidates: [number, number][] = [];
  let truncated = false;
  let started = performance.now();
  progress?.({ stage: "broad", completed: 0 });
  for (const [i, first] of index.occurrences.entries()) {
    if (i % 128 === 0) await checkpoint();
    if (!eligible[i].some(Boolean)) continue;
    const search = first.bounds.clone().expandByScalar(radius);
    traverse(tree, search, (j) => {
      if (truncated || j <= i || !(eligible[i][0] && eligible[j][1] || eligible[i][1] && eligible[j][0])) return;
      const second = index.occurrences[j];
      if (boxDistanceSquared(first.bounds, second.bounds) > radius * radius) return;
      if (excluded.size && (excluded.has(clashPairId(first.element.id, second.element.id)) ||
        excluded.has(clashFilePairId(first.element, second.element) ?? ""))) return;
      if (candidates.length >= maxPairs) { truncated = true; return; }
      candidates.push([i, j]);
    });
    if (truncated) break;
  }
  stats.broadMs = performance.now() - started;
  stats.candidates = candidates.length;
  candidates.sort(([a, b], [c, d]) => a - c || b - d);
  const budget = { tests: 0, limit: maxTriangleTests };
  let confirmed = 0;
  let partial = index.partial || truncated;
  started = performance.now();
  progress?.({ stage: "narrow", completed: 0, total: candidates.length, confirmed: 0 });
  for (const [row, [i, j]] of candidates.entries()) {
    if (row % 32 === 0) {
      progress?.({ stage: "narrow", completed: row, total: candidates.length, confirmed });
      await checkpoint();
    }
    if (budget.tests >= budget.limit) { truncated = true; partial = true; break; }
    const first = index.occurrences[i], second = index.occurrences[j];
    const evidence: ClashPair["evidence"] = [];
    let partCount = 0;
    parts: for (const a of first.parts) for (const b of second.parts) {
      if (boxDistanceSquared(a.bounds, b.bounds) > radius * radius) continue;
      if (++partCount > 256 || budget.tests >= budget.limit) {
        partial = true;
        evidence.push({ partA: a.slot, partB: b.slot, meshA: a.mesh.id, meshB: b.mesh.id, qualityA: a.mesh.quality,
          qualityB: b.mesh.quality, kind: "inconclusive", method: "indeterminate", limitations: ["pairBudget"], numericalM: epsilon });
        break parts;
      }
      const found = inspectParts(a, b, tolerances, epsilon, index.origin, analyses, budget);
      if (!found) continue;
      partial ||= found.kind === "inconclusive";
      const selected = found.kind === "inconclusive" || analyses.includes(found.kind === "containment" ? "hard" : found.kind) ||
        analyses.includes("clearance") && found.surfaceDistanceM !== undefined && found.surfaceDistanceM + epsilon < tolerances.clearanceM;
      if (selected) evidence.push(found);
    }
    stats.tested++;
    if (evidence.length) {
      const kind = evidence.reduce((best, hit) => rank[hit.kind] > rank[best] ? hit.kind : best, evidence[0].kind);
      if (kind !== "inconclusive") confirmed++;
      pairs.push({ id: clashPairId(first.element.id, second.element.id), a: first.element, b: second.element,
        kind, envelope: worldBox(first.bounds, second.bounds, index.origin), evidence });
    }
  }
  stats.narrowMs = performance.now() - started;
  stats.triangleTests = budget.tests;
  if (truncated || pairs.some(({ evidence }) => evidence.some(({ limitations }) => limitations.includes("pairBudget")))) diagnostics.push({ code: "budget" });
  signal?.throwIfAborted();
  progress?.({ stage: "narrow", completed: stats.tested, total: stats.candidates, confirmed });
  return { state: partial ? "partial" : "completed", pairs, diagnostics, stats };
}
