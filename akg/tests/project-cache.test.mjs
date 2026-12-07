import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { BackSide, BoxGeometry, Group, Mesh, MeshStandardMaterial, Raycaster, Vector3 } from "three";
import * as webIfc from "web-ifc";
import { createIfcFixture, ifcBytes } from "../scripts/ifc-fixture.mjs";
import { extractIfc } from "../src/lib/geogen/importers/ifc/extract.ts";
import { buildIfcScene } from "../src/lib/geogen/importers/ifc/scene.ts";
import { extractRhino } from "../src/lib/geogen/importers/rhino/extract.ts";
import { buildRhinoScene } from "../src/lib/geogen/importers/rhino/scene.ts";
import createRhino from "rhino3dm";
import { createRhinoFixture } from "../scripts/rhino-fixture.mjs";
import { modelImportRegistry } from "../src/lib/geogen/importers/akg-gltf.ts";
import { defaultImportLimits } from "../src/lib/akg/import.ts";
import { extractSkp } from "../src/lib/geogen/importers/sketchup/extract.ts";
import { buildSkpScene } from "../src/lib/geogen/importers/sketchup/scene.ts";
import { createSketchUpFixture } from "../scripts/sketchup-fixture.mjs";
import { createIfcKnowledge } from "../src/lib/akg/ifc-knowledge.ts";
import { prepareProject, restoreProject } from "../src/lib/geogen/projects/representation.ts";
import { rememberProjectSource } from "../src/lib/geogen/projects/source.ts";
import { projectIdentity, projectKey, safeJson, sha256, verifyProjectManifest } from "../src/lib/geogen/projects/resources.ts";
import { exportProjectPackage, openProjectPackage } from "../src/lib/geogen/projects/portable.ts";
import { InstancedBatchManager } from "../src/features/viewer/scene/instancing.ts";

const bytes = (input) => Uint8Array.from(input).buffer;
const demo = (name) => readFile(new URL("../public/demos/" + name, import.meta.url));
const read = (prepared) => async (hash) => prepared.blobs.get(hash);

function fingerprint(project) {
  const objects = [];
  project.model.scene.traverse((node) => {
    if (!node.geometry) return;
    const position = node.geometry.getAttribute("position");
    objects.push({
      owner: project.resolveComponentId(node), mat: (Array.isArray(node.material) ? node.material : [node.material]).map((item) => [item.name, item.type, item.side, item.opacity]),
      matrix: node.matrixWorld.toArray(), type: node.type, count: position.count,
      indices: node.geometry.index?.count, first: [position.getX(0), position.getY(0), position.getZ(0)],
      boundary: Boolean(node.userData.skpBoundary),
    });
  });
  return objects;
}

test("Processed GeoGen retains rest geometry, material, sidecar identity and assembly through an independent portable reader", async () => {
  const source = await demo("contrato-exemplo.glb");
  const sidecar = bytes(await demo("contrato-exemplo.manifest.json"));
  const original = await modelImportRegistry.open({ name: "contrato-exemplo.glb", bytes: bytes(source), manifest: sidecar });
  try {
    original.projectSidecarHash = await sha256(sidecar);
    rememberProjectSource(original);
    original.model.scene.updateMatrixWorld(true);
    const rest = fingerprint(original);
    const originalData = JSON.parse(JSON.stringify(original.data));
    const object = original.objectByComponentId.values().next().value;
    object.position.x += 20;
    object.visible = false;
    const prepared = await prepareProject(original, "full");
    assert.equal(prepared.manifest.identity.sidecar, original.projectSidecarHash);
    assert.ok(prepared.manifest.storedBytes > 0);
    const pack = await exportProjectPackage(prepared.manifest, read(prepared));
    const opened = await openProjectPackage(pack);
    const restored = await restoreProject(opened.manifest, opened.read);
    try {
      assert.deepEqual(fingerprint(restored), rest);
      assert.deepEqual(JSON.parse(JSON.stringify(restored.data)), originalData);
      assert.deepEqual(restored.manifest.assembly, original.manifest.assembly);
      assert.equal(restored.objectByComponentId.size, original.objectByComponentId.size);
      assert.deepEqual(restored.model.bounds, original.model.bounds);
      assert.deepEqual(restored.capabilities, original.capabilities);
    } finally { restored.dispose(); }
    await assert.rejects(openProjectPackage(pack.slice(0, pack.size - 1)), /corrompido/);
    const interrupted = new AbortController();
    interrupted.abort();
    await assert.rejects(restoreProject(opened.manifest, opened.read, { signal: interrupted.signal }), { name: "AbortError" });
    await assert.rejects(restoreProject(prepared.manifest, async () => new Blob(["bad"])), /corrompido/);
  } finally { original.dispose(); }
});

test("Content identity isolates source, sidecar, policy and codec versions; integrity rejects duplicate resources", async () => {
  assert.throws(() => safeJson('{"\\u005f\\u005fproto__":{"unsafe":true}}'), /corrompido/);
  const hash = await sha256(new Blob(["source"]));
  const identity = projectIdentity("glb", hash, null, "full");
  const key = await projectKey(identity);
  for (const replacement of [
    { source: "a".repeat(64) }, { sidecar: "b".repeat(64) }, { geometry: "future-policy" },
    { adapter: "future-adapter" }, { texture: "tablet" }, { coordinates: 2 }, { representation: 2 },
  ]) assert.notEqual(await projectKey({ ...identity, ...replacement }), key);
  await assert.rejects(verifyProjectManifest({ version: 9, key, identity }), /incompatível/);
  const resource = { hash, bytes: 6, kind: "metadata" };
  const duplicate = { version: 1, key, identity, name: "Modelo", sourceBytes: 6, storedBytes: 12,
    preparedAt: 1, metadata: hash, metadataEncoding: "json", resources: [resource, resource] };
  await assert.rejects(verifyProjectManifest(duplicate), /corrompido/);
});

test("Selective restoration reads geometry for one partition and preserves compatibility identities", async () => {
  const original = await modelImportRegistry.open({ name: "estrutura.glb", bytes: bytes(await demo("estrutura.glb")) });
  try {
    const prepared = await prepareProject(original, "full");
    const full = await restoreProject(prepared.manifest, read(prepared));
    const partition = full.processedProject.partitions[0];
    try {
      assert.deepEqual(fingerprint(full), fingerprint(original));
      let reads = 0;
      const section = await restoreProject(prepared.manifest, async (hash) => {
        reads++;
        return prepared.blobs.get(hash);
      }, { partition: partition.id });
      try {
        assert.deepEqual(section.sceneGraph.componentOrder, full.sceneGraph.componentOrder);
        assert.ok(section.sceneGraph.representationPartial);
        assert.equal(section.capabilities.fabrication, "unavailable");
        assert.ok(fingerprint(section).length < fingerprint(full).length);
        assert.ok(reads <= prepared.manifest.resources.length);
      } finally { section.dispose(); }
    } finally { full.dispose(); }
  } finally { original.dispose(); }
});

test("SketchUp native sides, lines and mirrored fallback retain occurrence picking", async () => {
  const fixture = bytes(createSketchUpFixture({ container: "classic", repeat: 31 }));
  const extracted = extractSkp(fixture, defaultImportLimits);
  const original = await buildSkpScene(extracted.document, "modelo.skp", await sha256(fixture));
  try {
    // The Node environment has no bitmap decoder; this test covers native buffers and identity.
    const prepared = await prepareProject(original, "full");
    const restored = await restoreProject(prepared.manifest, read(prepared));
    try {
      assert.deepEqual(fingerprint(restored), fingerprint(original));
      assert.deepEqual([...restored.skp.byComponent], [...original.skp.byComponent]);
      assert.deepEqual(restored.data.geometry, original.data.geometry);
      assert.deepEqual(restored.data.links, original.data.links);
      const host = new Mesh();
      const batch = new InstancedBatchManager(restored.model.scene, host, restored.resolveComponentId, 4);
      try {
        assert.equal(batch.active, false, "transparent authored panels should fall back");
      } finally { batch.dispose(); }
      assert.ok(fingerprint(restored).some(({ boundary }) => boundary));
    } finally { restored.dispose(); }
  } finally { original.dispose(); }
});

test("Rhino cached curves and named views survive reprojection", async () => {
  const rhino = await createRhino();
  const fixture = await createRhinoFixture(rhino);
  const file = bytes(fixture.bytes);
  const { document } = extractRhino(rhino, file, defaultImportLimits);
  const original = await buildRhinoScene(document, "rhino.3dm", await sha256(file));
  const prepared = await prepareProject(original, "full");
  const restored = await restoreProject(prepared.manifest, read(prepared));
  try {
    assert.deepEqual(fingerprint(restored), fingerprint(original));
    assert.deepEqual(restored.data.namedViews, original.data.namedViews);
    assert.deepEqual(restored.rhino, original.rhino);
  } finally { restored.dispose(); original.dispose(); }
});

test("IFC restores typed quantities, relations and lazy property lookup", async () => {
  const runtime = new webIfc.IfcAPI();
  await runtime.Init();
  try {
    const file = ifcBytes(createIfcFixture({ details: true }));
    const { document } = extractIfc(runtime, webIfc, file, defaultImportLimits);
    const original = await buildIfcScene(document, "edifício.ifc", await sha256(file));
    const prepared = await prepareProject(original, "full");
    const restored = await restoreProject(prepared.manifest, read(prepared));
    try {
      assert.deepEqual(fingerprint(restored), fingerprint(original));
      assert.deepEqual(restored.data.relationships, original.data.relationships);
      assert.deepEqual(restored.data.geometry, original.data.geometry);
      const wall = original.data.entities.find(({ className }) => className === "IfcWall");
      assert.ok(wall);
      const properties = await original.data.readProperties(wall.id);
      assert.ok(properties.some(({ kind }) => kind === "quantities"));
      assert.equal(JSON.stringify(await restored.data.readProperties(wall.id)), JSON.stringify(properties));
      const knowledge = createIfcKnowledge({ scope: restored.data.scope, index: restored.ifc.index,
        modelData: restored.data, units: restored.ifc.units });
      assert.equal(knowledge.identity(5).id, wall.id);
      assert.equal(knowledge.getGeometry(5).length, 1);
      assert.equal(knowledge.getSourceContext().units.LENGTHUNIT.siFactor, 1);
      assert.deepEqual(await knowledge.executeQuery({ field: { kind: "class" }, operator: "equals", values: ["IfcWall"] }), [5]);
    } finally { restored.dispose(); original.dispose(); }
  } finally { runtime.Dispose(); }
});

test("Batch picking maps a back-face instance to its source and excludes a mirror", () => {
  const root = new Group(), host = new Group();
  const geometry = new BoxGeometry(1, 1, 1);
  const material = new MeshStandardMaterial({ side: BackSide });
  for (let index = 0; index < 7; index++) {
    const mesh = new Mesh(geometry, material);
    mesh.userData.id = "occurrence-" + index;
    mesh.position.x = index * 2;
    if (index === 6) mesh.scale.x = -1;
    root.add(mesh);
  }
  const batch = new InstancedBatchManager(root, host, (object) => object?.userData.id ?? null, 4);
  try {
    assert.equal(batch.group.children.length, 1);
    assert.equal(batch.group.children[0].count, 6);
    const ray = new Raycaster(new Vector3(4, 0, 4), new Vector3(0, 0, -1));
    const [hit] = ray.intersectObject(batch.group.children[0]);
    assert.equal(batch.resolveHitComponentId(hit), "occurrence-2");
    assert.equal(batch.sourceIntersection(hit).object, root.children[2]);
    assert.equal(batch.isManaged(root.children[6]), false);
  } finally { batch.dispose(); geometry.dispose(); material.dispose(); }
});
