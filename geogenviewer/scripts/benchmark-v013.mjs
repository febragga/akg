import { createHash } from "node:crypto";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { deflateSync } from "node:zlib";
import { defaultImportLimits } from "../src/lib/akg/import.ts";
import { buildSkpScene } from "../src/lib/geogen/importers/sketchup/scene.ts";

const start = performance.now();
const { extractSkp } = await import("../src/lib/geogen/importers/sketchup/extract.ts");
const { createVff, buildPlainPng } = await import("openskp");
const coldModuleMs = performance.now() - start;
const target = "test-results/v013";
await mkdir(join(target, "bench"), { recursive: true });

function makeFixture(count, shared, textureCount = 0, resolution = 0, transparent = false) {
  const builder = createVff();
  const textures = Array.from({ length: textureCount }, (_, i) =>
    builder.addTextureMaterial("Material " + i, buildPlainPng(resolution, resolution, [i % 256, 100, 200, transparent ? 125 : 255]), undefined, 10, 10));
  function panel(index) {
    return builder.addComponentDefinition("Painel " + index, (definition) => {
      const width = shared ? 12 : 12 + (index + 1) * 0.001;
      definition.addFace([[0, 0, 0], [width, 0, 0], [width, 0, 18], [0, 0, 18]]);
    });
  }
  const definitions = shared ? [panel(0)] : Array.from({ length: count }, (_, index) => panel(index));
  for (let i = 0; i < count; i++) builder.addInstance(definitions[shared ? 0 : i], {
    translation: [(i % 100) * 15, Math.floor(i / 100) * 16, 0],
    material: textures.length ? textures[i % textures.length] : undefined,
  });
  return builder.toBytes();
}

function distribution(points) {
  const sorted = points.toSorted((a, b) => a - b);
  return { samples: sorted.length, p50: sorted[Math.ceil(sorted.length * 0.5) - 1], p95: sorted[Math.ceil(sorted.length * 0.95) - 1] };
}
const rows = [];
for (const [label, count, shared, textureCount, resolution, transparent] of [
  ...[10, 100, 1000, 10000].flatMap((count) => [[count + "-shared", count, true], [count + "-unique", count, false]]),
  ["100-texture-1x256", 100, true, 1, 256, false],
  ["100-texture-8x1024-alpha", 100, true, 8, 1024, true],
  ["100-texture-16x1024", 100, true, 16, 1024, false],
]) {
  const file = join(target, "bench", label + ".skp");
  await writeFile(file, makeFixture(count, shared, textureCount, resolution, transparent));
  const phases = { reading: [], hash: [], parsing: [], extraction: [], normalization: [], coreTotal: [] };
  const samples = count >= 10000 || textureCount > 1 ? 5 : 15;
  globalThis.gc?.();
  const before = process.memoryUsage();
  let metrics;
  for (let attempt = 0; attempt < samples; attempt++) {
    let now = performance.now();
    const source = await readFile(file);
    const bytes = Uint8Array.from(source).buffer;
    phases.reading.push(performance.now() - now);
    now = performance.now();
    const hash = createHash("sha256").update(source).digest("hex");
    phases.hash.push(performance.now() - now);
    const { document, timings } = extractSkp(bytes, defaultImportLimits);
    const scene = await buildSkpScene(document, label + ".skp", hash, {}, timings);
    for (const key of ["parsing", "extraction"]) phases[key].push(timings[key]);
    phases.normalization.push(scene.skp.timing.normalization);
    phases.coreTotal.push(performance.now() - now);
    if (!metrics) {
      const semantics = Buffer.from(JSON.stringify({ entities: scene.data.entities, relationships: scene.data.relationships, views: scene.data.namedViews }));
      metrics = {
        sourceBytes: source.length, extractedGeometryBytes: document.bufferBytes,
        semanticsJsonBytes: semantics.length, semanticsDeflateBytes: deflateSync(semantics).length,
        embeddedTextureBytes: document.images.reduce((total, image) => total + image.bytes.byteLength, 0),
        decodedRgbaEstimate: document.images.reduce((total, image) => total + 4 * image.width * image.height, 0),
        complexity: scene.complexity, activeMemory: process.memoryUsage(),
      };
    }
    scene.dispose();
  }
  globalThis.gc?.();
  rows.push({ label, count, shared, textureCount: textureCount ?? 0, resolution: resolution ?? 0, transparent: transparent ?? false,
    before, after: process.memoryUsage(), ...metrics, timingMs: Object.fromEntries(Object.entries(phases).map(([key, values]) => [key, distribution(values)])) });
  process.stdout.write(label + "\n");
}
await writeFile(join(target, "benchmark.json"), JSON.stringify({ node: process.version, coldModuleMs,
  notes: "Node CPU stages only. Parsing includes VFF decompression, extraction includes semantics, normalization includes scene construction. No browser, image decode, GPU or renderer first frame. Memory is Node process-wide.", rows }, null, 2) + "\n");
