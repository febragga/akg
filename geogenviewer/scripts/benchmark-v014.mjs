import { readFile, mkdir, writeFile } from "node:fs/promises";
import createRhino from "rhino3dm";
import * as webIfc from "web-ifc";
import { createVff } from "openskp";
import { createRhinoFixture } from "./rhino-fixture.mjs";
import { createIfcFixture, ifcBytes } from "./ifc-fixture.mjs";
import { modelImportRegistry } from "../src/lib/geogen/importers/akg-gltf.ts";
import { defaultImportLimits } from "../src/lib/akg/import.ts";
import { extractRhino } from "../src/lib/geogen/importers/rhino/extract.ts";
import { buildRhinoScene } from "../src/lib/geogen/importers/rhino/scene.ts";
import { extractIfc } from "../src/lib/geogen/importers/ifc/extract.ts";
import { buildIfcScene } from "../src/lib/geogen/importers/ifc/scene.ts";
import { extractSkp } from "../src/lib/geogen/importers/sketchup/extract.ts";
import { buildSkpScene } from "../src/lib/geogen/importers/sketchup/scene.ts";
import { prepareProject, restoreProject } from "../src/lib/geogen/projects/representation.ts";
import { exportProjectPackage, openProjectPackage } from "../src/lib/geogen/projects/portable.ts";
import { sha256 } from "../src/lib/geogen/projects/resources.ts";

const target = new URL("../test-results/v014/", import.meta.url);
await mkdir(target, { recursive: true });
const asBytes = (value) => Uint8Array.from(value).buffer;
const now = performance.now();
const rhino = await createRhino();
const rhinoInit = performance.now() - now;
const step = performance.now();
const ifc = new webIfc.IfcAPI();
await ifc.Init();
ifc.SetLogLevel(webIfc.LogLevel.LOG_LEVEL_OFF);
const ifcInit = performance.now() - step;
const glbBytes = asBytes(await readFile(new URL("../public/demos/estrutura.glb", import.meta.url)));
const rhinoBytes = asBytes((await createRhinoFixture(rhino)).bytes);
const ifcSource = ifcBytes(createIfcFixture({ count: 1000, details: true, unit: "mm" }));
const builder = createVff();
const definition = builder.addComponentDefinition("Painel compartilhado", (owner) => {
  owner.addFace([[0, 0, 0], [12, 0, 0], [12, 0, 18], [0, 0, 18]]);
});
for (let index = 0; index < 10000; index++) {
  builder.addInstance(definition, { translation: [index % 100 * 15, Math.floor(index / 100) * 16, 0] });
}
const skpBytes = asBytes(builder.toBytes());
await writeFile(new URL("10000-occurrences.skp", target), new Uint8Array(skpBytes));

const quantile = (values, q) => values.toSorted((a, b) => a - b)[Math.max(0, Math.ceil(values.length * q) - 1)];
const describe = (values) => ({ p50: quantile(values, 0.5), p95: quantile(values, 0.95), samples: values.length });
const rows = [];
try {
  for (const [format, source, importSource] of [
    ["glb", glbBytes, async (_hash, input) => modelImportRegistry.open({ name: "estrutura.glb", bytes: input })],
    ["3dm", rhinoBytes, async (hash, input) => buildRhinoScene(extractRhino(rhino, input, defaultImportLimits).document, "referencia.3dm", hash)],
    ["ifc", ifcSource, async (hash, input) => buildIfcScene(extractIfc(ifc, webIfc, input, defaultImportLimits).document, "pavimentos.ifc", hash)],
    ["skp", skpBytes, async (hash, input) => buildSkpScene(extractSkp(input, defaultImportLimits).document, "ocorrencias.skp", hash)],
  ]) {
    const samples = { original: [], prepare: [], cache: [], package: [], selective: [] };
    const filename = new URL("benchmark-" + format, target);
    await writeFile(filename, new Uint8Array(source));
    let sizes, metrics, memory;
    for (let trial = -1; trial < 10; trial++) {
      if (trial === 0) globalThis.gc?.();
      const before = process.memoryUsage();
      let started = performance.now();
      const bytes = asBytes(await readFile(filename));
      const project = await importSource(await sha256(bytes), bytes);
      const imported = performance.now() - started;
      let cached, packed, region;
      try {
        started = performance.now();
        const processed = await prepareProject(project, "full");
        const prepared = performance.now() - started;
        const read = async (identifier) => processed.blobs.get(identifier);
        started = performance.now();
        cached = await restoreProject(processed.manifest, read);
        const reopen = performance.now() - started;
        const file = await exportProjectPackage(processed.manifest, read);
        started = performance.now();
        const { manifest, read: slice } = await openProjectPackage(file);
        packed = await restoreProject(manifest, slice);
        const portable = performance.now() - started;
        if (cached.processedProject.partitions.length > 1) {
          started = performance.now();
          region = await restoreProject(manifest, slice, { partition: cached.processedProject.partitions[0].id });
          if (trial >= 0) samples.selective.push(performance.now() - started);
        }
        if (trial >= 0) {
          samples.original.push(imported);
          samples.prepare.push(prepared);
          samples.cache.push(reopen);
          samples.package.push(portable);
        }
        if (trial === 0) {
          metrics = { original: project.complexity, cached: cached.complexity, partitions: cached.processedProject.partitions.length,
            selective: region?.complexity };
          sizes = { source: source.byteLength, processed: processed.manifest.storedBytes, package: file.size, resources: processed.manifest.resources.length };
          for (const { kind, bytes } of processed.manifest.resources) sizes[kind] = (sizes[kind] ?? 0) + bytes;
          memory = { before, active: process.memoryUsage() };
        }
      } finally {
        region?.dispose();
        packed?.dispose();
        cached?.dispose();
        project.dispose();
      }
    }
    globalThis.gc?.();
    memory.after = process.memoryUsage();
    rows.push({ format, sizes, metrics, memory,
      ms: Object.fromEntries(Object.entries(samples).filter(([, values]) => values.length).map(([label, values]) => [label, describe(values)])) });
    process.stdout.write(format + "\n");
  }
} finally { ifc.Dispose(); }
await writeFile(new URL("benchmark.json", target), JSON.stringify({ node: process.version, rhinoInit, ifcInit,
  notes: "Node only. Native readers warm. Source includes read and hash. Cache uses in-memory Blob resources, verified on each restoration. Package uses Blob slices. No GPU, IndexedDB or browser texture decoding.", rows }, null, 2) + "\n");
