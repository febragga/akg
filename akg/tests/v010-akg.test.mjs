import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { defaultImportLimits, detectModelFormat, ImportRegistry } from "../src/lib/akg/import.ts";
import { indexGeometryLinks, scopedId, sourceFrameToModel } from "../src/lib/akg/model.ts";
import { createFrameMonitor, initialProfile } from "../src/lib/akg/performance.ts";
import { modelImportRegistry } from "../src/lib/geogen/importers/akg-gltf.ts";

// Three's FileLoader reports streaming progress with a browser-only event.
if (!globalThis.ProgressEvent) {
  globalThis.ProgressEvent = class extends Event {
    constructor(type, fields) {
      super(type);
      Object.assign(this, fields);
    }
  };
}

const assetRoot = new URL("../public/demos/", import.meta.url);
async function bytes(file) {
  const buffer = await readFile(new URL(file, assetRoot));
  return Uint8Array.from(buffer).buffer;
}
const bufferFor = (text) => new TextEncoder().encode(text).buffer;
const scope = { projectId: "p", modelId: "m", revisionId: "r" };

function splitGlb(bytes) {
  const jsonLength = new DataView(bytes).getUint32(12, true);
  const document = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 20, jsonLength)));
  return { document, binary: new Uint8Array(bytes, 28 + jsonLength) };
}
function standaloneGltf(source) {
  const { document, binary } = splitGlb(source);
  document.buffers[0].uri = `data:application/octet-stream;base64,${Buffer.from(binary).toString("base64")}`;
  return document;
}

test("registro detecta conteúdo, relata fases e preserva pacote GeoGen", async () => {
  const phases = [];
  const input = { name: "renamed.gltf", bytes: await bytes("contrato-exemplo.glb"),
    manifest: await bytes("contrato-exemplo.manifest.json") };
  assert.equal(detectModelFormat(input), "glb");
  const result = await modelImportRegistry.open(input, { scope, onProgress: ({ phase }) => phases.push(phase) });
  try {
    assert.deepEqual(phases, ["validation", "parsing", "normalization", "complete"]);
    assert.deepEqual(result.data.scope, scope);
    assert.equal(result.sceneGraph.diagnostics.sha256Verified, true);
    assert.equal(result.capabilities.objectMetadata, "available");
    assert.equal(result.capabilities.bimClassification, "unavailable");
    assert.ok(result.data.entities.some(({ sourceIds }) => sourceIds.some(({ scheme }) => scheme === "geogenElementId")));
    assert.ok(result.data.links.length);
    assert.ok(result.data.resources.length <= result.data.geometry.length);
    assert.ok(result.complexity.triangles > 0);
    assert.equal(result.data.materials.length, result.complexity.materials);
    assert.ok(result.data.geometry.every((geometry) => geometry.materialIds.every((id) =>
      result.data.materials.some((material) => material.id === id))));
    assert.ok(result.data.bounds.max.every((coord, axis) => coord >= result.data.bounds.min[axis]));
    assert.ok(result.complexity.estimatedGeometryBytes > 0);
    for (const phase of phases.slice(0, -1)) assert.ok(result.timings[phase] >= 0);
  } finally {
    result.dispose();
    result.dispose();
  }
});

test("glTF autocontido usa o mesmo caminho e bloqueia recursos externos e dados acima do limite", async () => {
  const document = standaloneGltf(await bytes("estrutura.glb"));
  const input = () => ({ name: "estrutura.gltf", bytes: bufferFor(JSON.stringify(document)) });
  const result = await modelImportRegistry.open(input());
  try {
    assert.equal(result.data.source.format, "gltf");
    assert.equal(result.data.source.units, "m");
    assert.equal(result.capabilities.semanticEntities, "derived");
    assert.equal(result.capabilities.objectMetadata, "unavailable");
    assert.equal(result.capabilities.assembly, "unavailable");
  } finally {
    result.dispose();
  }
  assert.equal(defaultImportLimits.sourceBytes, 200 * 1024 ** 2);
  assert.equal(defaultImportLimits.declaredBufferBytes, 320 * 1024 ** 2);
  await assert.rejects(modelImportRegistry.open(input(), { limits: { ...defaultImportLimits, accessorElements: 1 } }),
    { code: "RESOURCE_LIMIT" });
  const png = Buffer.alloc(24);
  png.writeUInt32BE(0x89504e47, 0);
  png.writeUInt32BE(0x49484452, 12);
  png.writeUInt32BE(16384, 16);
  png.writeUInt32BE(16384, 20);
  document.images = [{ uri: "data:image/png;base64," + png.toString("base64") }];
  await assert.rejects(modelImportRegistry.open(input()), { code: "RESOURCE_LIMIT" });
  document.images = [];
  document.buffers[0].uri = "https://example.invalid/model.bin";
  await assert.rejects(modelImportRegistry.open(input()), /conter todos os buffers/);
  await assert.rejects(modelImportRegistry.open({ name: "bad.gltf", bytes: bufferFor("{") }), /glTF 2.0 válido/);
  await assert.rejects(modelImportRegistry.open({ name: "bad.skp", bytes: bufferFor("invalid model") }),
    /cabeçalho SketchUp inválido/);
});

test("cancelamento encerra resultados atrasados e limpeza real ocorre uma única vez", async () => {
  const controller = new AbortController();
  let disposed = 0;
  const registry = new ImportRegistry();
  const importer = { formats: ["glb"], import: async () => {
    await Promise.resolve();
    controller.abort();
    return { dispose: () => { disposed++; } };
  } };
  registry.register(importer);
  assert.throws(() => registry.register(importer), /Já existe/);
  const input = { name: "file.glb", bytes: await bytes("estrutura.glb") };
  await assert.rejects(registry.open(input, { signal: controller.signal }), { name: "AbortError" });
  assert.equal(disposed, 1);
  await assert.rejects(modelImportRegistry.open(input, { signal: controller.signal }), { name: "AbortError" });

  const result = await modelImportRegistry.open(input);
  const geometry = result.model.scene.getObjectByProperty("isMesh", true).geometry;
  let geometryDisposals = 0;
  geometry.addEventListener("dispose", () => { geometryDisposals++; });
  result.dispose();
  result.dispose();
  assert.equal(geometryDisposals, 1);
  const replacement = await modelImportRegistry.open(input);
  try { assert.notEqual(result.data.scope.modelId, replacement.data.scope.modelId); } finally { replacement.dispose(); }
});

test("identidades são escopadas e o índice aceita vínculos opcionais e muitos-para-muitos", () => {
  const entity = (id) => scopedId(scope, "entity", id);
  const geometry = (id) => scopedId(scope, "geometry", id);
  const links = [
    { entityId: entity("1"), geometryId: geometry("1") },
    { entityId: entity("2"), geometryId: geometry("1") },
    { entityId: entity("2"), geometryId: geometry("2") },
  ];
  const indices = indexGeometryLinks(links);
  assert.deepEqual(indices.byEntity.get(entity("2")), [geometry("1"), geometry("2")]);
  assert.deepEqual(indices.byGeometry.get(geometry("1")), [entity("1"), entity("2")]);
  assert.equal(indices.byEntity.get(entity("project")), undefined);
  assert.notEqual(entity("1"), scopedId({ ...scope, modelId: "m2" }, "entity", "1"));
  assert.notEqual(entity("1"), scopedId({ ...scope, revisionId: "r2" }, "entity", "1"));
  assert.notEqual(entity("1"), geometry("1"));
});

test("proveniência restitui o referencial de origem com escala e eixos explícitos", () => {
  const transform = sourceFrameToModel("Z", 0.001, [1_000_000, 2_000_000, 3_000_000]);
  const [x, y, z] = [1_001_000, 2_002_000, 3_003_000];
  const mapped = [0, 1, 2].map((axis) =>
    transform[axis] * x + transform[axis + 4] * y + transform[axis + 8] * z + transform[axis + 12]);
  assert.deepEqual(mapped, [1, 3, -2]);
});

test("AUTO responde a complexidade e janelas sustentadas sem alterar o perfil manual", () => {
  const device = { logicalProcessors: 8, memoryGiB: null };
  const light = { estimatedGeometryBytes: 0, estimatedTextureGpuBytes: 0 };
  assert.equal(initialProfile("auto", light, device, false), "balanced");
  assert.equal(initialProfile("auto", light, device, true), "performance");
  assert.equal(initialProfile("high", light, device, true), "high");
  assert.equal(initialProfile("auto", { ...light, estimatedTextureGpuBytes: 256 * 1024 ** 2 }, device, false), "performance");
  const monitor = createFrameMonitor("balanced");
  let now = 0;
  function renderFrames(fps, duration) {
    let lastProfile;
    for (let time = 0; time < duration; time += 1000 / fps) {
      now += 1000 / fps;
      const result = monitor.sample(1 / fps, now, "balanced");
      if (result) lastProfile = result.quality;
    }
    return lastProfile;
  }
  assert.equal(renderFrames(20, 3000), "balanced");
  assert.equal(monitor.sample(1, now += 1000, "balanced"), null);
  assert.equal(renderFrames(20, 9000), "performance");
  assert.equal(renderFrames(60, 10000), "balanced");
});
