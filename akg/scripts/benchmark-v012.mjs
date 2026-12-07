import { mkdir, readFile, writeFile } from "node:fs/promises";
import * as runtime from "web-ifc";
import { createIfcFixture, ifcBytes } from "./ifc-fixture.mjs";
import { defaultImportLimits } from "../src/lib/akg/import.ts";
import { extractIfc } from "../src/lib/geogen/importers/ifc/extract.ts";
import { buildIfcScene } from "../src/lib/geogen/importers/ifc/scene.ts";
import { createIfcKnowledge } from "../src/lib/akg/ifc-knowledge.ts";
import { aggregateIfcQuantities } from "../src/lib/geogen/importers/ifc/index.ts";

const quantile = (samples, q) => Number([...samples].sort((a, b) => a - b)[Math.floor((samples.length - 1) * q)].toFixed(2));
const stats = (samples) => ({ p50: quantile(samples, 0.5), p95: quantile(samples, 0.95) });
const production = new runtime.IfcAPI();
const initialized = performance.now();
await production.Init();
production.SetLogLevel(runtime.LogLevel.LOG_LEVEL_OFF);
const coldWasmMs = performance.now() - initialized;
const rows = [];
const measureKnowledge = process.env.AKG_KNOWLEDGE_BENCHMARK === "1";
const query = { operator: "and", clauses: [
  { operator: "equals", field: { kind: "class" }, values: ["IfcWall"] },
  { operator: "equals", field: { kind: "property", source: "effective", set: "Pset_WallCommon", path: ["IsExternal"] }, values: [true] },
] };
const output = new URL("../test-results/v012/", import.meta.url);
try {
  const cases = [[1, 25], [100, 15], [1000, 15], [10000, 10]].map(([count, samples]) =>
    ({ label: count + "-wall-occurrences", input: ifcBytes(createIfcFixture({ count, details: true })), samples }));
  if (process.env.GEOGEN_V012_CORPUS === "1") for (const name of ["2x3-architecture", "4-opening", "4-structural", "4-hvac", "43-bridge"]) {
    cases.push({ label: name, input: Uint8Array.from(await readFile(new URL("corpus/" + name + ".ifc", output))).buffer, samples: 10 });
  }
  for (const { label, input, samples } of cases) {
    const times = { parsing: [], semantics: [], geometry: [], normalization: [], total: [], properties: [], quantify: [] };
    if (measureKnowledge) Object.assign(times, { knowledgeIndex: [], knowledgeFirstQuery: [], knowledgeRepeatQuery: [] });
    let complexity, bytes, memory;
    for (let term = -2; term < samples; term++) {
      if (term === 0) globalThis.gc?.();
      const before = process.memoryUsage();
      const start = performance.now();
      const { document, timings } = extractIfc(production, runtime, input, defaultImportLimits);
      const result = await buildIfcScene(document, label + ".ifc", null, {}, timings);
      const total = performance.now() - start;
      const active = process.memoryUsage();
      const first = result.ifc.expressToCore.get(5) ?? result.data.entities[0]?.id;
      const propertyStart = performance.now();
      if (first) for (let n = 0; n < 40; n++) await result.data.readProperties(first);
      const properties = (performance.now() - propertyStart) / 40;
      const quantifyStart = performance.now();
      aggregateIfcQuantities(result.ifc.componentToExpress.values(), result.ifc.index.properties);
      const quantify = performance.now() - quantifyStart;
      if (measureKnowledge) {
        const startIndex = performance.now();
        const knowledge = createIfcKnowledge({ index: result.ifc.index, scope: result.data.scope });
        const endIndex = performance.now();
        await knowledge.executeQuery(query);
        const endFirst = performance.now();
        await knowledge.executeQuery(query);
        const endRepeated = performance.now();
        if (term >= 0) {
          times.knowledgeIndex.push(endIndex - startIndex);
          times.knowledgeFirstQuery.push(endFirst - endIndex);
          times.knowledgeRepeatQuery.push(endRepeated - endFirst);
        }
      }
      complexity = result.complexity;
      bytes = { source: input.byteLength, transfer: document.transferBytes, semanticsEstimate: document.semanticBytes };
      for (const [key, value] of Object.entries({ ...result.ifc.timings, total, properties, quantify })) {
        if (term >= 0) times[key]?.push(value);
      }
      result.dispose();
      if (term === samples - 1) {
        globalThis.gc?.();
        const after = process.memoryUsage();
        memory = { before, active, after, wasmCapacityBytes: production.wasmModule?.HEAP8?.buffer?.byteLength ?? null };
      }
    }
    rows.push({ label, samples, bytes, complexity, memory, milliseconds: Object.fromEntries(Object.entries(times).map(([key, value]) => [key, stats(value)])) });
  }
} finally { production.Dispose(); }
// A resident parser probe measures the retained runtime and a native lookup.
// It does not implement a second viewer or include main thread RPC.
const resident = new runtime.IfcAPI();
await resident.Init();
resident.SetLogLevel(runtime.LogLevel.LOG_LEVEL_OFF);
const residentInput = new TextEncoder().encode(createIfcFixture({ count: 10000, details: true }));
const residentModel = resident.OpenModel(residentInput, { COORDINATE_TO_ORIGIN: false });
let session;
try {
  const lookups = [];
  for (let i = 0; i < 80; i++) {
    const start = performance.now();
    resident.GetLine(residentModel, 24, true, false);
    if (i >= 5) lookups.push(performance.now() - start);
  }
  session = { inputBytes: residentInput.byteLength, nativePsetLookupMs: stats(lookups),
    liveMemory: process.memoryUsage(), wasmCapacityBytes: resident.wasmModule?.HEAP8?.buffer?.byteLength ?? null };
} finally {
  resident.CloseModel(residentModel);
  resident.Dispose();
}
globalThis.gc?.();
session.afterDispose = process.memoryUsage();
const report = { node: process.version, coldWasmMs, experiment: "WASM in Node with input in RAM, shared parser baseline, no GPU",
  rows, residentSessionProbe: session };
await mkdir(output, { recursive: true });
await writeFile(new URL("benchmark.json", output), JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify(report, null, 2));
