import { createRequire } from "node:module";
import { readFile, writeFile } from "node:fs/promises";
import { inflateSync } from "node:zlib";

const target = new URL("../../geogenviewer/test-results/v014/", import.meta.url);
const dependencies = new URL("../../geogenviewer/test-results/v012/fragments/package.json", import.meta.url);
const require = createRequire(dependencies);
const { IfcImporter, Model } = require("@thatopen/fragments");
const { ByteBuffer } = require("flatbuffers");
const source = new Uint8Array(await readFile(new URL("benchmark-ifc", target)));
const nodeBenchmark = JSON.parse(await readFile(new URL("benchmark.json", target), "utf8"));
const akg = nodeBenchmark.rows.find(({ format }) => format === "ifc");
const conversions = [], reads = [];
let serialized, counts;
for (let sample = -1; sample < 10; sample++) {
  const importer = new IfcImporter();
  importer.wasm = { path: "", absolute: false };
  importer.parseOnce = true;
  let started = performance.now();
  const bytes = await importer.process({ bytes: source, raw: false });
  const converted = performance.now() - started;
  started = performance.now();
  const raw = inflateSync(bytes, { maxOutputLength: 96 * 1024 ** 2 });
  const buffer = new ByteBuffer(raw);
  const model = Model.getRootAsModel(buffer);
  if (model.localIdsLength() < 1 || model.localIdsLength() > 500_000) throw new Error("Tabela de IDs Fragments inesperada");
  counts = { localIds: model.localIdsLength(), guids: model.guidsLength(), attributes: model.attributesLength(), relations: model.relationsLength(),
    categoryCount: model.categoriesLength(), spatial: Boolean(model.spatialStructure()) };
  const read = performance.now() - started;
  serialized = bytes.byteLength;
  if (sample >= 0) {
    conversions.push(converted);
    reads.push(read);
  }
}
const summary = (samples) => {
  const sorted = samples.toSorted((a, b) => a - b);
  return { samples: sorted.length, p50: sorted[Math.ceil(sorted.length * 0.5) - 1], p95: sorted[Math.ceil(sorted.length * 0.95) - 1] };
};
const result = { sourceBytes: source.byteLength,
  fragments: { engine: "3.6.1", bytes: serialized, conversionMs: summary(conversions), schemaReadMs: summary(reads), counts },
  akg: { bytes: akg.sizes, ms: akg.ms, metrics: akg.metrics },
  note: "The Fragments schema read includes decompression and table access. AKG cache timing includes integrity checks and Three.js scene restoration. Neither timing measures Fragments GPU setup, selection, clipping, quantification or Android." };
await writeFile(new URL("fragments.json", target), JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify({ ...result, akg: { bytes: result.akg.bytes, ms: result.akg.ms } }, null, 2));
