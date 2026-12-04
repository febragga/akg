import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { modelImportRegistry } from "../src/lib/geogen/importers/akg-gltf.ts";

const baselineRoot = resolve(process.argv[2] ?? "test-results/v010/baseline/geogenviewer/src/lib");
const { importGlbBasicPackage, importGlbWithManifestPackage } = await import(
  pathToFileURL(resolve(baselineRoot, "geogen/importers/package.ts")).href
);
const bytes = async (path) => Uint8Array.from(await readFile(new URL("../public/demos/" + path, import.meta.url))).buffer;
const quantile = (samples, ratio) => Number([...samples].sort((a, b) => a - b)[Math.floor((samples.length - 1) * ratio)].toFixed(2));
const summarize = (samples) => ({ p50: quantile(samples, 0.5), p95: quantile(samples, 0.95) });

function repeatedGlb(input, occurrences) {
  const raw = Buffer.from(input);
  const length = raw.readUInt32LE(12);
  const source = JSON.parse(raw.subarray(20, 20 + length).toString("utf8"));
  const template = source.nodes.find((node) => node.mesh !== undefined);
  source.nodes = Array.from({ length: occurrences }, (_, index) => ({
    name: "Occurrence-" + index, mesh: template.mesh,
    translation: [index % 100, Math.floor(index / 100), 0],
  }));
  source.scenes = [{ nodes: source.nodes.map((_, index) => index) }];
  source.scene = 0;
  const json = Buffer.from(JSON.stringify(source));
  const padding = Buffer.alloc((4 - (json.length % 4)) % 4, 0x20);
  const body = raw.subarray(20 + length);
  const header = Buffer.from(raw.subarray(0, 20));
  header.writeUInt32LE(20 + json.length + padding.length + body.length, 8);
  header.writeUInt32LE(json.length + padding.length, 12);
  return Uint8Array.from(Buffer.concat([header, json, padding, body])).buffer;
}

const shape = await bytes("estrutura.glb");
const rows = [];
for (const { file, manifest, occurrences = 0, samples = 25 } of [
  { file: "estrutura.glb" },
  { file: "pavilhao-explosao.glb", manifest: "pavilhao-explosao.manifest.json" },
  { file: "catalog-lab/rev-01/model.glb", manifest: "catalog-lab/rev-01/manifest.json" },
  { file: "1000-occurrences.glb", occurrences: 1000, samples: 15 },
  { file: "10000-occurrences.glb", occurrences: 10000, samples: 15 },
]) {
  const source = { bytes: occurrences ? repeatedGlb(shape, occurrences) : await bytes(file),
    manifest: manifest ? await bytes(manifest) : undefined, name: file };
  const modes = {
    baseline: () => source.manifest
      ? importGlbWithManifestPackage(source.bytes, source.manifest, file) : importGlbBasicPackage(source.bytes, file),
    candidate: () => modelImportRegistry.open(source),
  };
  const times = { baseline: [], candidate: [], validation: [], parsing: [], normalization: [] };
  let complexity;
  for (let trial = -3; trial < samples; trial++) {
    for (const tag of trial % 2 ? ["candidate", "baseline"] : ["baseline", "candidate"]) {
      const started = performance.now();
      const result = await modes[tag]();
      const elapsed = performance.now() - started;
      result.dispose();
      if (trial < 0) continue;
      times[tag].push(elapsed);
      if (tag === "candidate") {
        complexity = result.complexity;
        for (const phase of ["validation", "parsing", "normalization"]) times[phase].push(result.timings[phase]);
      }
    }
  }
  rows.push({ file, samples, sourceBytes: source.bytes.byteLength, complexity,
    milliseconds: Object.fromEntries(Object.entries(times).map(([key, samples]) => [key, summarize(samples)])) });
}
console.log(JSON.stringify({ runtime: process.version, platform: process.platform, rows }, null, 2));
