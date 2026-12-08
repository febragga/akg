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

function createBoxMesh(rhinoInstance, dx, dy, dz, uvMode = "none") {
  // 8 shared vertices of a box [0..dx] x [0..dy] x [0..dz]
  const mesh = new rhinoInstance.Mesh();
  const verts = mesh.vertices();
  const corners = [
    [0, 0, 0], [dx, 0, 0], [dx, dy, 0], [0, dy, 0],
    [0, 0, dz], [dx, 0, dz], [dx, dy, dz], [0, dy, dz],
  ];
  for (const [x, y, z] of corners) verts.add(x, y, z);
  const faces = mesh.faces();
  faces.addQuadFace(0, 1, 5, 4); // front (-Y)
  faces.addQuadFace(2, 3, 7, 6); // back (+Y)
  faces.addQuadFace(1, 2, 6, 5); // right (+X)
  faces.addQuadFace(3, 0, 4, 7); // left (-X)
  faces.addQuadFace(4, 5, 6, 7); // top (+Z)
  faces.addQuadFace(3, 2, 1, 0); // bottom (-Z)
  if (uvMode === "stretched") {
    const tc = mesh.textureCoordinates();
    // Distorted [0,1]x[0,1] UVs stretched across a shared-vertex box
    const uvs = [[0, 0], [1, 0], [1, 0], [0, 0], [0, 1], [1, 1], [1, 1], [0, 1]];
    for (const [u, v] of uvs) tc.add(u, v);
  } else if (uvMode === "degenerate-1d") {
    const tc = mesh.textureCoordinates();
    for (let i = 0; i < 8; i++) tc.add(i / 7, 0.5);
  }
  return mesh;
}

function triangleUvStretches(meshObj) {
  const pos = meshObj.geometry.getAttribute("position");
  const uv = meshObj.geometry.getAttribute("uv");
  const idx = meshObj.geometry.getIndex();
  const triCount = idx ? idx.count / 3 : pos.count / 3;
  const stretches = [];
  for (let t = 0; t < triCount; t++) {
    const ia = idx ? idx.getX(t * 3) : t * 3;
    const ib = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
    const ic = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
    const p = (i) => [pos.getX(i), pos.getY(i), pos.getZ(i)];
    const a = p(ia), b = p(ib), c = p(ic);
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const du1 = uv.getX(ib) - uv.getX(ia), dv1 = uv.getY(ib) - uv.getY(ia);
    const du2 = uv.getX(ic) - uv.getX(ia), dv2 = uv.getY(ic) - uv.getY(ia);
    const det = du1 * dv2 - du2 * dv1;
    assert.ok(Math.abs(det) > 1e-6, `triangle ${t} has degenerate UV det=${det}`);
    const tu = [0, 1, 2].map((k) => (dv2 * e1[k] - dv1 * e2[k]) / det);
    const tv = [0, 1, 2].map((k) => (-du2 * e1[k] + du1 * e2[k]) / det);
    const lu = Math.hypot(...tu), lv = Math.hypot(...tv);
    stretches.push({ lu, lv, stretch: Math.max(lu, lv) / Math.min(lu, lv) });
  }
  return stretches;
}

test("VisualARQ vaWall/vaSlab/vaColumn: fallback planar/box corrige distorções, mantém continuidade coplanar e preserva UVs válidas", async () => {
  const doc = new rhino.File3dm();
  const release = Object.getPrototypeOf(Object.getPrototypeOf(doc)).delete;
  const handles = [doc];
  const take = (handle) => { if (handle?.$$) handles.push(handle); return handle; };
  const fakePng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const origCreateImageBitmap = globalThis.createImageBitmap;
  globalThis.createImageBitmap = async () => ({ width: 512, height: 512, close() {} });
  try {
    take(doc.settings()).modelUnitSystem = rhino.UnitSystem.Meters;
    const mat = take(new rhino.Material());
    mat.name = "Revestimento Pedra";
    const matIndex = take(doc.materials()).add(mat);

    const defs = take(doc.instanceDefinitions());
    const objs = take(doc.objects());
    const mkAttrs = (name) => {
      const a = take(new rhino.ObjectAttributes());
      a.name = name;
      a.materialIndex = matIndex;
      a.materialSource = rhino.ObjectMaterialSource.MaterialFromObject;
      return a;
    };

    // 1. VisualARQ vaWall block (4m x 0.2m x 3m) with stretched NURBS-like UVs
    const wallMesh = take(createBoxMesh(rhino, 4, 0.2, 3, "stretched"));
    const wallDefIdx = defs.add("vaWall - Parede 20cm", "VisualARQ Wall", "", "", [0, 0, 0], [wallMesh], [mkAttrs("vaWall layer")]);
    const wallDef = take(defs.get(wallDefIdx));

    // Coplanar pair along X: [0..4] and [4..8], plus a 45-degree rotated wall
    const idWallA = objs.addInstanceObject(take(new rhino.InstanceReference(wallDef.id, take(rhino.Transform.identity()))), mkAttrs("vaWall A"));
    const idWallB = objs.addInstanceObject(take(new rhino.InstanceReference(wallDef.id, take(rhino.Transform.translationXYZ(4, 0, 0)))), mkAttrs("vaWall B"));
    const rot45 = take(rhino.Transform.rotation(Math.PI / 4, [0, 0, 1], [0, 0, 0]));
    const idWall45 = objs.addInstanceObject(take(new rhino.InstanceReference(wallDef.id, rot45)), mkAttrs("vaWall 45deg"));

    // 2. VisualARQ vaSlab (8m x 5m x 0.15m) with missing UVs
    const slabMesh = take(createBoxMesh(rhino, 8, 5, 0.15, "none"));
    const slabDefIdx = defs.add("vaSlab - Laje 15cm", "VisualARQ Slab", "", "", [0, 0, 0], [slabMesh], [mkAttrs("vaSlab body")]);
    const slabDef = take(defs.get(slabDefIdx));
    const idSlab = objs.addInstanceObject(take(new rhino.InstanceReference(slabDef.id, take(rhino.Transform.translationXYZ(0, 2, 0)))), mkAttrs("vaSlab 1"));

    // 3. VisualARQ vaColumn (0.3m x 0.3m x 3m) with 1D degenerate UVs
    const colMesh = take(createBoxMesh(rhino, 0.3, 0.3, 3.0, "degenerate-1d"));
    const colDefIdx = defs.add("vaColumn - Pilar 30x30", "VisualARQ Column", "", "", [0, 0, 0], [colMesh], [mkAttrs("vaColumn body")]);
    const colDef = take(defs.get(colDefIdx));
    const idCol = objs.addInstanceObject(take(new rhino.InstanceReference(colDef.id, take(rhino.Transform.translationXYZ(2, 2, 0)))), mkAttrs("vaColumn 1"));

    // 4. Conventional Rhino mesh with valid custom UVs (must NEVER be overwritten)
    const validMesh = take(new rhino.Mesh());
    const vv = take(validMesh.vertices());
    vv.add(0, 0, 0); vv.add(2, 0, 0); vv.add(2, 2, 0); vv.add(0, 2, 0);
    take(validMesh.faces()).addQuadFace(0, 1, 2, 3);
    const vtc = take(validMesh.textureCoordinates());
    vtc.add(1.5, 2.5); vtc.add(2.5, 2.5); vtc.add(2.5, 3.5); vtc.add(1.5, 3.5);
    const idValid = objs.addMesh(validMesh, mkAttrs("Painel UV valida"));

    const { document } = extractRhino(rhino, toBuffer(doc.toByteArray()), defaultImportLimits);
    assert.equal(document.definitions.find((d) => d.id === wallDef.id)?.visualArq, true);
    assert.equal(document.definitions.find((d) => d.id === slabDef.id)?.visualArq, true);
    assert.equal(document.definitions.find((d) => d.id === colDef.id)?.visualArq, true);

    document.textures = [{ name: "pedra.png", bytes: fakePng, width: 512, height: 512, mime: "image/png" }];
    document.materials[0].map = { asset: 0, wrapU: "repeat", wrapV: "repeat", repeat: [1, 1], offset: [0, 0], rotationRad: 0 };

    const scene = await buildRhinoScene(document, "visualarq.3dm", null);
    try {
      const childMeshOf = (instanceId) => {
        const childId = scene.sceneGraph.components[instanceId].childIds[0];
        return scene.objectByComponentId.get(childId).children[0];
      };

      const meshWallA = childMeshOf(idWallA);
      const meshWallB = childMeshOf(idWallB);
      const meshWall45 = childMeshOf(idWall45);
      const meshSlab = childMeshOf(idSlab);
      const meshCol = childMeshOf(idCol);
      const meshValid = scene.objectByComponentId.get(idValid).children[0];

      // Zero UV stretching on vaWall (0deg & 45deg), vaSlab, and vaColumn (all triangles ~1:1 physical meters)
      for (const [label, target] of [
        ["vaWall A", meshWallA],
        ["vaWall B", meshWallB],
        ["vaWall 45deg", meshWall45],
        ["vaSlab", meshSlab],
        ["vaColumn", meshCol],
      ]) {
        const stats = triangleUvStretches(target);
        assert.equal(stats.length, 12, `${label} should have 12 triangles`);
        for (const s of stats) {
          assert.ok(s.stretch < 1.05, `${label} had stretched UV ratio=${s.stretch}`);
          assert.ok(Math.abs(s.lu - 1) < 0.05 && Math.abs(s.lv - 1) < 0.05, `${label} lost physical meter scale: lu=${s.lu}, lv=${s.lv}`);
        }
      }

      // Coplanar continuity between vaWall A ([0..4]) and vaWall B ([4..8]) at the shared seam x=4, y=0
      const seamUv = (meshObj, localX) => {
        const pos = meshObj.geometry.getAttribute("position");
        const uv = meshObj.geometry.getAttribute("uv");
        const hits = [];
        for (let i = 0; i < pos.count; i++) {
          if (Math.abs(pos.getX(i) - localX) < 1e-4 && Math.abs(pos.getY(i)) < 1e-4 && Math.abs(pos.getZ(i)) < 1e-4) {
            hits.push([uv.getX(i), uv.getY(i)]);
          }
        }
        return hits;
      };
      const wallAEnd = seamUv(meshWallA, 4);
      const wallBStart = seamUv(meshWallB, 0);
      assert.ok(wallAEnd.some(([uA, vA]) => wallBStart.some(([uB, vB]) => Math.abs(uA - uB) < 1e-4 && Math.abs(vA - vB) < 1e-4)),
        "coplanar vaWall instances must share continuous UVs across their seam");

      // Valid custom UVs on conventional Rhino mesh must NOT be overwritten
      const validUv = Array.from(meshValid.geometry.getAttribute("uv").array);
      assert.deepEqual(validUv, [1.5, 2.5, 2.5, 2.5, 2.5, 3.5, 1.5, 3.5]);
    } finally {
      scene.dispose();
    }

    // 5. WCS-box texture in millimeters preserves physical tile scale (repeat = 0.002/mm => 500mm tile)
    const docMm = new rhino.File3dm();
    handles.push(docMm);
    take(docMm.settings()).modelUnitSystem = rhino.UnitSystem.Millimeters;
    const matMm = take(new rhino.Material());
    matMm.name = "Pedra WCS";
    const matMmIndex = take(docMm.materials()).add(matMm);
    const wallMm = take(createBoxMesh(rhino, 4000, 200, 3000, "none"));
    const attrsMm = take(new rhino.ObjectAttributes());
    attrsMm.name = "vaWall mm";
    attrsMm.materialIndex = matMmIndex;
    attrsMm.materialSource = rhino.ObjectMaterialSource.MaterialFromObject;
    const idMm = take(docMm.objects()).addMesh(wallMm, attrsMm);

    const extractedMm = extractRhino(rhino, toBuffer(docMm.toByteArray()), defaultImportLimits).document;
    extractedMm.textures = [{ name: "pedra_wcs.png", bytes: fakePng, width: 512, height: 512, mime: "image/png" }];
    extractedMm.materials[0].map = {
      asset: 0, wrapU: "repeat", wrapV: "repeat", repeat: [0.002, 0.002], offset: [0, 0], rotationRad: 0, projection: "wcs-box",
    };
    const sceneMm = await buildRhinoScene(extractedMm, "wcs-mm.3dm", null);
    try {
      const mmMesh = sceneMm.objectByComponentId.get(idMm).children[0];
      const uv = mmMesh.geometry.getAttribute("uv");
      const maxU = Math.max(...Array.from({ length: uv.count }, (_, i) => Math.abs(uv.getX(i))));
      const maxV = Math.max(...Array.from({ length: uv.count }, (_, i) => Math.abs(uv.getY(i))));
      // Native model units (mm) so uv * repeat(0.002) = 8 x 6 tiles of 500mm on a 4000mm x 3000mm wall
      assert.ok(Math.abs(maxU - 4000) < 1e-2, `expected native mm U span 4000, got ${maxU}`);
      assert.ok(Math.abs(maxV - 3000) < 1e-2, `expected native mm V span 3000, got ${maxV}`);
    } finally {
      sceneMm.dispose();
    }
  } finally {
    globalThis.createImageBitmap = origCreateImageBitmap;
    for (const handle of handles.reverse()) release.call(handle);
  }
});
