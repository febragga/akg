import assert from "node:assert/strict";
import { test } from "node:test";
import createRhino from "rhino3dm";
import { createRhinoFixture } from "../scripts/rhino-fixture.mjs";
import { defaultImportLimits, detectModelFormat, ImportRegistry } from "../src/lib/akg/import.ts";
import { imageDimensions } from "../src/lib/akg/image-dimensions.ts";
import { extractRhino } from "../src/lib/geogen/importers/rhino/extract.ts";
import { buildRhinoScene } from "../src/lib/geogen/importers/rhino/scene.ts";
import { validateRhinoHeader } from "../src/lib/geogen/importers/rhino/types.ts";
import { defaultHiddenIds } from "../src/lib/geogen/domain/visibility.ts";
import { captureRevision } from "../src/lib/geogen/revisions/revision.ts";

const rhino = await createRhino();
const toBuffer = (value) => value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength);

test("valida assinatura real e aplica limites na fonte e na extração", async () => {
  const fixture = await createRhinoFixture(rhino, { count: 0 });
  const bytes = toBuffer(fixture.bytes);
  assert.equal(detectModelFormat({ name: "renamed.dat", bytes }), "3dm");
  assert.throws(() => validateRhinoHeader(new Uint8Array(32).buffer), /cabeçalho inválido/);
  assert.throws(() => extractRhino(rhino, bytes, { ...defaultImportLimits, sourceBytes: 10 }), /tamanho da fonte/);
  assert.throws(() => extractRhino(rhino, bytes, { ...defaultImportLimits, accessorElements: 1 }), /limite/);
});

test("malha, metadados, camadas, aparência e representações ausentes permanecem distintas", async () => {
  const fixture = await createRhinoFixture(rhino, { count: 0 });
  const { document } = extractRhino(rhino, toBuffer(fixture.bytes), defaultImportLimits);
  const result = await buildRhinoScene(document, "fixture.3dm", "synthetic-test");
  try {
    const { components, layers } = result.sceneGraph;
    assert.equal(result.data.source.format, "3dm");
    assert.equal(result.data.source.metersPerUnit, 0.001);
    assert.equal(components[fixture.meshId].triangleCount, 2);
    assert.equal(components[fixture.meshId].meshBoundsMeters[0], 1);
    assert.equal(components[fixture.meshId].groupIds.length, 2);
    const entity = result.data.entities.find(({ sourceIds }) => sourceIds.some(({ value }) => value === fixture.meshId));
    assert.equal(result.data.relationships.filter(({ kind, targetId }) => kind === "group" && targetId === entity.id).length, 2);
    assert.equal(components[fixture.meshId].cad.userText["codigo QA"], "RQ-11");
    assert.equal(components[fixture.meshId].cad.userText["Geometria · QA geometria"], "Retângulo de referência");
    const layer = layers[components[fixture.meshId].layerId];
    assert.equal(layers[layer.parentId].name, "Arquitetura");
    assert.equal(components[fixture.brepId].representationMissing, true);
    assert.equal(result.objectByComponentId.has(fixture.brepId), false);
    assert.ok(result.data.entities.some((entity) => entity.sourceIds.some(({ value }) => value === fixture.brepId)));
    assert.equal(result.rhino.issues.find(({ guid }) => guid === fixture.brepId).reason, "no-render-mesh");
    assert.equal(result.capabilities.curves, "available");
    assert.equal(result.capabilities.geometry, "partial");
    assert.equal(result.capabilities.assembly, "unavailable");
    assert.equal(result.capabilities.cost, "unavailable");
  } finally {
    result.dispose();
    result.dispose();
  }
});

test("instâncias compartilhadas, espelho, visibilidade e resolução de ocorrência", async () => {
  const fixture = await createRhinoFixture(rhino, { count: 3 });
  const { document } = extractRhino(rhino, toBuffer(fixture.bytes), defaultImportLimits);
  const material = document.materials[0];
  assert.ok(material);
  assert.equal(document.objects.filter(({ instance }) => Boolean(instance)).length, 3);
  const root = document.objects.find(({ instance }) => instance);
  root.visible = false;
  const result = await buildRhinoScene(document, "instances.3dm", null);
  try {
    const { sceneGraph, objectByComponentId } = result;
    const instances = sceneGraph.componentOrder.filter((id) => sceneGraph.components[id].blockDefinitionId);
    assert.equal(instances.length, 3);
    const ids = instances.map((id) => sceneGraph.components[id].childIds[0]);
    const meshes = ids.map((id) => objectByComponentId.get(id).children[0]);
    assert.equal(meshes[0].geometry, meshes[1].geometry);
    assert.ok(meshes[0].matrixWorld.determinant() < 0);
    assert.notEqual(result.resolveComponentId(meshes[0]), result.resolveComponentId(meshes[1]));
    assert.ok(defaultHiddenIds(sceneGraph).includes(ids[0]));
    assert.equal(captureRevision(result).occurrences.get(ids[0]).parts.length, 1);
    assert.ok(result.data.relationships.some((edge) => edge.kind === "occurrence-of"));
  } finally { result.dispose(); }
});

for (const [unit, scale] of [["Millimeters", 0.001], ["Centimeters", 0.01], ["Meters", 1], ["Inches", 0.0254], ["Feet", 0.3048]]) {
  test(`trata unidade ${unit} e preserva dimensões após rebasing`, async () => {
    const fixture = await createRhinoFixture(rhino, { count: 0, minimal: true, unit, origin: 10_000_000 });
    const data = extractRhino(rhino, toBuffer(fixture.bytes), defaultImportLimits).document;
    const result = await buildRhinoScene(data, "units.3dm", null);
    try {
      assert.equal(result.data.source.metersPerUnit, scale);
      assert.ok(Math.abs(result.sceneGraph.sceneBoundsMeters[0] - 1000 * scale) < 1e-6);
      assert.ok(Math.abs(result.sceneGraph.sceneBoundsMeters[2] - 500 * scale) < 1e-6);
      assert.deepEqual(result.data.source.origin, [10_000_000, 0, 0]);
      assert.ok(Math.abs(result.model.bounds.min.x) < 1e-6);
    } finally { result.dispose(); }
  });
}

test("registros invalidos de definição e cancelamento não são tratados como uma cena completa", async () => {
  const fixture = await createRhinoFixture(rhino, { count: 1, minimal: true });
  const data = extractRhino(rhino, toBuffer(fixture.bytes), defaultImportLimits).document;
  data.definitions = [];
  const scene = await buildRhinoScene(data, "missing.3dm", null);
  assert.equal(scene.rhino.partial, true);
  assert.ok(scene.rhino.issues.some((issue) => issue.reason === "missing-definition"));
  scene.dispose();
  const cancel = new AbortController();
  cancel.abort();
  const registry = new ImportRegistry();
  await assert.rejects(registry.open({ name: "cancel.3dm", bytes: toBuffer(fixture.bytes) }, { signal: cancel.signal }), { name: "AbortError" });
});

test("materiais PBR preservam baseColor/opacity e malhas sem UV recebem projeção box métrica", async () => {
  const doc = new rhino.File3dm();
  const release = Object.getPrototypeOf(Object.getPrototypeOf(doc)).delete;
  const handles = [doc];
  const take = (handle) => { if (handle?.$$) handles.push(handle); return handle; };
  try {
    take(doc.settings()).modelUnitSystem = rhino.UnitSystem.Meters;
    const mat = take(new rhino.Material());
    mat.name = "Pedra PBR";
    mat.toPhysicallyBased();
    const pbr = take(mat.physicallyBased());
    pbr.baseColor = { r: 0.92, g: 0.88, b: 0.8, a: 1 };
    pbr.roughness = 0.62;
    pbr.metallic = 0.1;
    pbr.opacity = 0.85;
    const matIndex = take(doc.materials()).add(mat);

    const mesh = take(new rhino.Mesh());
    const verts = take(mesh.vertices());
    verts.add(0, 0, 0);
    verts.add(4, 0, 0);
    verts.add(4, 0, 3);
    verts.add(0, 0, 3);
    take(mesh.faces()).addQuadFace(0, 1, 2, 3);

    const attrs = take(new rhino.ObjectAttributes());
    attrs.name = "Parede sem UV";
    attrs.materialIndex = matIndex;
    attrs.materialSource = rhino.ObjectMaterialSource.MaterialFromObject;
    const id = take(doc.objects()).addMesh(mesh, attrs);

    const { document } = extractRhino(rhino, toBuffer(doc.toByteArray()), defaultImportLimits);
    assert.equal(document.materials[0].hasPbr, true);
    assert.equal(document.materials[0].color, "#ebe0cc");
    assert.ok(Math.abs(document.materials[0].opacity - 0.85) < 1e-3);
    assert.ok(Math.abs(document.materials[0].roughness - 0.62) < 1e-3);
    assert.ok(Math.abs(document.materials[0].metalness - 0.1) < 1e-3);

    const scene = await buildRhinoScene(document, "pbr-box-uv.3dm", null);
    try {
      const node = scene.objectByComponentId.get(id);
      const renderedMesh = node.children[0];
      const uv = renderedMesh.geometry.getAttribute("uv");
      assert.ok(uv && uv.count === 4);
      const values = Array.from(uv.array);
      assert.ok(Math.max(...values) >= 3);
      assert.equal(renderedMesh.material.color.getHexString(), "ebe0cc");
    } finally {
      scene.dispose();
    }
  } finally {
    for (const handle of handles.reverse()) release.call(handle);
  }
});

test("textura Rhino usa RepeatWrapping, transforma UVW, não escurece com diffuseColor e suporta BMP", async () => {
  // Minimal 26-byte BMP header (16x8)
  const bmp = new Uint8Array(26);
  const view = new DataView(bmp.buffer);
  view.setUint16(0, 0x424d);
  view.setUint32(14, 40, true);
  view.setInt32(18, 16, true);
  view.setInt32(22, -8, true);
  assert.deepEqual(imageDimensions(bmp), [16, 8]);

  const fixture = await createRhinoFixture(rhino, { count: 0, minimal: true });
  const { document } = extractRhino(rhino, toBuffer(fixture.bytes), defaultImportLimits);
  const fakePng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  document.textures = [
    { name: "carvalho.png", bytes: fakePng, width: 512, height: 512, mime: "image/png" },
    { name: "carvalho_bump.png", bytes: fakePng, width: 512, height: 512, mime: "image/png" },
  ];
  document.materials[0].color = "#4a2511";
  document.materials[0].map = { asset: 0, wrapU: "repeat", wrapV: "repeat", repeat: [3, 2], offset: [-0.5, -0.25], rotationRad: -Math.PI / 2 };
  document.materials[0].bumpMap = { asset: 1, wrapU: "repeat", wrapV: "clamp", repeat: [3, 2], offset: [0, 0], rotationRad: 0 };

  let closed = 0;
  const origCreateImageBitmap = globalThis.createImageBitmap;
  globalThis.createImageBitmap = async () => ({ width: 512, height: 512, close() { closed++; } });
  try {
    const scene = await buildRhinoScene(document, "textured.3dm", null);
    try {
      const renderedMesh = scene.objectByComponentId.get(fixture.meshId).children[0];
      const mat = renderedMesh.material;
      assert.ok(mat.map);
      assert.ok(mat.bumpMap);
      // Albedo texture must not be darkened by the fallback brown diffuseColor
      assert.equal(mat.color.getHexString(), "ffffff");
      assert.equal(mat.map.wrapS, 1000); // RepeatWrapping
      assert.equal(mat.map.wrapT, 1000);
      assert.equal(mat.bumpMap.wrapT, 1001); // ClampToEdgeWrapping
      assert.deepEqual(mat.map.repeat.toArray(), [3, 2]);
      assert.deepEqual(mat.map.offset.toArray(), [-0.5, -0.25]);
      assert.ok(Math.abs(mat.map.rotation + Math.PI / 2) < 1e-6);
      assert.equal(mat.map.anisotropy, 8);
      assert.equal(mat.map.flipY, false);
      assert.equal(mat.map.colorSpace, "srgb");
      assert.equal(mat.bumpMap.colorSpace, "");
    } finally {
      scene.dispose();
    }
    assert.equal(closed, 2);
  } finally {
    globalThis.createImageBitmap = origCreateImageBitmap;
  }
});
