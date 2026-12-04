import { mkdir, writeFile } from "node:fs/promises";
import createRhino from "rhino3dm";
import { createRhinoFixture } from "./rhino-fixture.mjs";
import { extractRhino } from "../src/lib/geogen/importers/rhino/extract.ts";
import { buildRhinoScene } from "../src/lib/geogen/importers/rhino/scene.ts";
import { defaultImportLimits } from "../src/lib/akg/import.ts";

const started = performance.now();
const rhino = await createRhino();
const coldRuntimeMs = performance.now() - started;
const quantile = (samples, ratio) => Number([...samples].sort((a, b) => a - b)[Math.floor((samples.length - 1) * ratio)].toFixed(2));
const distribution = (samples) => ({ p50: quantile(samples, 0.50), p95: quantile(samples, 0.95) });
const rows = [];
for (const [count, samples] of [[3, 25], [100, 25], [1000, 15], [10000, 15]]) {
  const fixture = await createRhinoFixture(rhino, { count });
  const input = Uint8Array.from(fixture.bytes).buffer;
  const times = { parsing: [], extraction: [], normalization: [], total: [] };
  let complexity;
  for (let i = -3; i < samples; i++) {
    const start = performance.now();
    const { document, timings } = extractRhino(rhino, input, defaultImportLimits);
    const result = await buildRhinoScene(document, "benchmark.3dm", null, {}, timings);
    const elapsed = performance.now() - start;
    if (i >= 0) {
      times.parsing.push(result.rhino.timings.parsing);
      times.extraction.push(result.rhino.timings.extraction);
      times.normalization.push(result.rhino.timings.normalization);
      times.total.push(elapsed);
      complexity = result.complexity;
    }
    result.dispose();
  }
  rows.push({ count, samples, bytes: input.byteLength, complexity,
    milliseconds: Object.fromEntries(Object.entries(times).map(([phase, duration]) => [phase, distribution(duration)])) });
}
const report = { node: process.version, runtime: "Node WASM32, warm parser after initialization, without Worker or GPU", coldRuntimeMs, rows };
const out = new URL("../test-results/v011/", import.meta.url);
await mkdir(out, { recursive: true });
await writeFile(new URL("benchmark.json", out), JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify(report, null, 2));
