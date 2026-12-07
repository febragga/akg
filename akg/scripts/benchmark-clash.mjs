import assert from "node:assert/strict";
import { BoxGeometry, Matrix4 } from "three";
import { buildClashIndex, runClash } from "../src/lib/akg/clash/engine.ts";
import { clashPresets, identityMatrix } from "../src/lib/akg/clash/contracts.ts";
import { SpatialQuery } from "../src/lib/akg/interaction/spatial-query.ts";

const geometry = new BoxGeometry(1, 1, 1);
geometry.computeBoundingBox();
const mesh = { id: "shared-cube", positions: Float32Array.from(geometry.getAttribute("position").array),
  indices: Uint32Array.from(geometry.index.array) };
const scope = { projectId: "bench", modelId: "synth", revisionId: "1" };
const frames = [{ scope, space: "bench-metres", modelToFrame: identityMatrix, metersPerUnit: 1 }];
const rule = { analyses: ["hard", "surface", "clearance", "contact"], tolerances: clashPresets.standard };
const stats = (rows, key) => {
  const sorted = rows.map((row) => row[key]).sort((a, b) => a - b);
  return { p50: +sorted[Math.floor(sorted.length * .5)].toFixed(2), p95: +sorted[Math.ceil(sorted.length * .95) - 1].toFixed(2) };
};
const size = Number(process.env.AKG_CLASH_LARGE ?? 50000);
const cases = [[100, "clearance"], [1000, "clearance"], [10000, "clearance"], [100, "dense"], [size, "sparse"]];
const rows = [];
for (const [count, scenario] of cases) {
  const test = (i) => new Matrix4().makeTranslation(scenario === "dense" ? i * 0.0006 : scenario === "sparse" ? i * 3
    : Math.floor(i / 2) * 4 + (i % 2) * 1.01, 0, 0);
  const occurrences = Array.from({ length: count }, (_, i) => ({ element: {
    id: String(i).padStart(8, "0"), component: String(i), scope, name: "Cube " + i, format: "glb",
  }, parts: [{ mesh: 0, transform: test(i).toArray() }] }));
  const input = { meshes: [mesh], frames, occurrences };
  const oldSources = occurrences.map(({ element, parts }) => ({ id: element.id, geometry, matrix: new Matrix4().fromArray(parts[0].transform) }));
  const samples = [];
  let memory, last;
  for (let i = -1; i < 7; i++) {
    if (i === 0) globalThis.gc?.();
    const before = process.memoryUsage().heapUsed;
    const legacy = await SpatialQuery.build(oldSources, { synchronous: true });
    const aabbStart = performance.now();
    let aabbCandidates = 0;
    for (const { id, matrix } of oldSources) {
      const bounds = geometry.boundingBox.clone().applyMatrix4(matrix).expandByScalar(rule.tolerances.clearanceM);
      for (const source of legacy.nearby(bounds)) if (source.id > id) aabbCandidates++;
    }
    const aabbMs = performance.now() - aabbStart;
    const index = await buildClashIndex(input);
    const report = await runClash(index, { a: null, b: null, rule });
    const reused = await runClash(index, { a: null, b: null, rule }, { reusedIndex: true });
    const x = report.stats;
    assert.equal(reused.pairs.length, report.pairs.length);
    assert.equal(report.pairs.length, scenario === "dense" ? count * (count - 1) / 2 : scenario === "sparse" ? 0 : count / 2);
    if (i >= 0) samples.push({ index: x.indexMs, broad: x.broadMs, narrow: x.narrowMs, total: x.indexMs + x.broadMs + x.narrowMs,
      reused: reused.stats.broadMs + reused.stats.narrowMs, aabbIndex: legacy.stats.buildMs, aabbMs, aabbCandidates });
    memory = { before, active: process.memoryUsage().heapUsed };
    last = report;
  }
  rows.push({ count, scenario, state: last.state, potential: last.stats.potentialPairs, candidates: last.stats.candidates,
    tested: last.stats.tested, triangleTests: last.stats.triangleTests, results: last.pairs.length, memory,
    triangles: last.stats.triangles, indexBytes: last.stats.indexBytes,
    milliseconds: Object.fromEntries(["index","broad","narrow","total","reused","aabbIndex","aabbMs"].map((key) => [key, stats(samples, key)])),
    aabbCandidates: samples.at(-1).aabbCandidates });
}
console.log(JSON.stringify({ node: process.version, rows }, null, 2));
