import { createRequire } from "node:module";
import { readFile, writeFile } from "node:fs/promises";
import { createIfcFixture } from "../../geogenviewer/scripts/ifc-fixture.mjs";

const output = new URL("../../geogenviewer/test-results/v012/", import.meta.url);
const require = createRequire(new URL("fragments/package.json", output));
const { IfcImporter } = require("@thatopen/fragments");
const fixtures = [["1000-wall-occurrences", new TextEncoder().encode(createIfcFixture({ count: 1000, details: true }))]];
for (const name of ["2x3-architecture", "4-opening", "4-structural", "4-hvac", "43-bridge"]) {
  fixtures.push([name, new Uint8Array(await readFile(new URL("corpus/" + name + ".ifc", output)))]);
}

function quantile(samples, q) { return Number([...samples].sort((a, b) => a - b)[Math.floor((samples.length - 1) * q)].toFixed(2)); }
const result = [];
for (const [name, bytes] of fixtures) {
  try {
    const samples = [];
    let size, memory;
    for (let i = -1; i < 8; i++) {
      if (i === 0) globalThis.gc?.();
      const importer = new IfcImporter();
      importer.wasm = { path: "", absolute: false };
      importer.parseOnce = true;
      const before = process.memoryUsage();
      const start = performance.now();
      const converted = await importer.process({ bytes, raw: false });
      if (i >= 0) samples.push(performance.now() - start);
      size = converted.byteLength;
      memory = { before, after: process.memoryUsage() };
    }
    result.push({ name, inputBytes: bytes.byteLength, fragmentsBytes: size, samples: samples.length,
      p50Ms: quantile(samples, 0.5), p95Ms: quantile(samples, 0.95), memory });
  } catch (error) { result.push({ name, error: String(error) }); }
}
const report = { node: process.version, version: "3.6.1", parser: "web-ifc 0.0.81", mode: "parseOnce, compressed; converter only",
  result };
await writeFile(new URL("fragments.json", output), JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify(report, null, 2));
