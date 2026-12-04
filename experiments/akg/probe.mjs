import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { indexGeometryLinks, scopedId } from "../../geogenviewer/src/lib/akg/model.ts";

const require = createRequire(new URL("../../geogenviewer/test-results/v010-poc-deps/package.json", import.meta.url));
const scope = { projectId: "lab-project", modelId: "ifc-one", revisionId: "r1" };
const entityId = (id) => scopedId(scope, "entity", String(id));
const vector = (items) => Array.from({ length: items.size() }, (_, i) => items.get(i));

async function ifc() {
  const WebIFC = require("web-ifc");
  const api = new WebIFC.IfcAPI();
  await api.Init();
  const started = performance.now();
  const input = await readFile(new URL("./fixtures/minimal.ifc", import.meta.url));
  const id = api.OpenModel(input, { COORDINATE_TO_ORIGIN: false });
  assert.ok(id >= 0);
  try {
    const read = (expressId) => api.GetLine(id, expressId);
    const ids = (type) => vector(api.GetLineIDsWithType(id, type));
    const entityTypes = [WebIFC.IFCPROJECT, WebIFC.IFCSITE, WebIFC.IFCBUILDING, WebIFC.IFCBUILDINGSTOREY, WebIFC.IFCWALL];
    const entities = entityTypes.flatMap((type) => ids(type).map((expressId) => {
      const line = read(expressId);
      return {
        id: entityId(expressId),
        className: api.GetNameFromTypeCode(type),
        name: line.Name.value,
        sourceIds: [
          { scheme: "ifcGlobalId", scope: "persistent", value: line.GlobalId.value },
          { scheme: "ifcExpressId", scope: "file", value: String(expressId) },
        ],
      };
    }));
    const edges = (type, from, to, kind) => ids(type).flatMap((expressId) => {
      const relation = read(expressId);
      return relation[to].map(({ value }) => ({
        kind, sourceClass: api.GetNameFromTypeCode(type), sourceId: entityId(relation[from].value), targetId: entityId(value),
      }));
    });
    const relationships = [
      ...edges(WebIFC.IFCRELAGGREGATES, "RelatingObject", "RelatedObjects", "spatial"),
      ...edges(WebIFC.IFCRELCONTAINEDINSPATIALSTRUCTURE, "RelatingStructure", "RelatedElements", "containment"),
    ];
    const propertySets = ids(WebIFC.IFCRELDEFINESBYPROPERTIES).map((expressId) => {
      const definition = read(read(expressId).RelatingPropertyDefinition.value);
      const quantities = Boolean(definition.Quantities);
      return {
        kind: quantities ? "quantities" : "properties",
        name: definition.Name.value,
        properties: (definition.Quantities ?? definition.HasProperties).map(({ value }) => {
          const property = read(value);
          return { name: property.Name.value, value: (property.LengthValue ?? property.NominalValue).value,
            origin: "declared", unit: quantities ? "m" : undefined };
        }),
      };
    });
    const wall = entities.find((entity) => entity.id === entityId(5));
    wall.propertySets = propertySets;
    const resources = new Map();
    const geometry = [];
    const links = [];
    api.StreamAllMeshes(id, (mesh) => {
      for (const placed of vector(mesh.geometries)) {
        const resourceId = scopedId(scope, "resource", String(placed.geometryExpressID));
        if (!resources.has(resourceId)) {
          const shape = api.GetGeometry(id, placed.geometryExpressID);
          try {
            const vertices = api.GetVertexArray(shape.GetVertexData(), shape.GetVertexDataSize()).length / 6;
            const triangles = api.GetIndexArray(shape.GetIndexData(), shape.GetIndexDataSize()).length / 3;
            resources.set(resourceId, { id: resourceId, kind: "mesh", vertices, triangles });
          } finally {
            shape.delete();
          }
        }
        const geometryId = scopedId(scope, "geometry", String(geometry.length));
        geometry.push({ id: geometryId, resourceId, purpose: "render", transform: [...placed.flatTransformation] });
        links.push({ entityId: entityId(mesh.expressID), geometryId });
      }
    });
    const units = read(ids(WebIFC.IFCSIUNIT)[0]).Name.value;
    const schema = api.GetModelSchema(id);
    assert.equal(schema, "IFC4");
    assert.equal(units, "METRE");
    assert.equal(entities.length, 5);
    assert.equal(relationships.length, 4);
    assert.equal(propertySets.length, 2);
    assert.equal(propertySets[1].properties[0].value, 3);
    assert.ok([...resources.values()].some(({ triangles }) => triangles === 12));
    const { byEntity } = indexGeometryLinks(links);
    assert.equal(byEntity.has(entityId(1)), false);
    assert.ok(byEntity.has(wall.id));
    return { schema, units, bytes: input.byteLength, entities: entities.length, relationships: relationships.length,
      propertySets, resources: [...resources.values()], links: links.length, elapsedMs: performance.now() - started };
  } finally {
    api.CloseModel(id);
    assert.equal(api.IsModelOpen(id), false);
    api.Dispose();
  }
}

async function rhino() {
  const rhino = await require("rhino3dm")();
  const started = performance.now();
  const document = new rhino.File3dm();
  const openedHandles = [document];
  // Table bindings can expose delete(id) for editing. The embind base method
  // releases the JS handle without editing the document.
  const release = Object.getPrototypeOf(Object.getPrototypeOf(document)).delete;
  const track = (handle) => { if (handle?.$$) openedHandles.push(handle); return handle; };
  try {
    const settings = track(document.settings());
    settings.modelUnitSystem = rhino.UnitSystem.Millimeters;
    const layer = track(new rhino.Layer());
    layer.name = "Synthetic";
    const layerIndex = track(document.layers()).add(layer);
    const attributes = track(new rhino.ObjectAttributes());
    attributes.layerIndex = layerIndex;
    attributes.setUserString("AKG", "fixture");
    const mesh = track(new rhino.Mesh());
    const vertices = track(mesh.vertices());
    vertices.add(0, 0, 0);
    vertices.add(100, 0, 0);
    vertices.add(0, 100, 0);
    track(mesh.faces()).addTriFace(0, 1, 2);
    const objects = track(document.objects());
    const meshId = objects.addMesh(mesh, attributes);
    const box = track(new rhino.BoundingBox([0, 0, 0], [100, 100, 100]));
    const brep = track(rhino.Brep.createFromBoundingBox(box));
    const brepId = objects.addBrep(brep, attributes);
    const curveId = objects.addLine([0, 0, 0], [100, 100, 0], attributes);
    const definitions = track(document.instanceDefinitions());
    const blockIndex = definitions.add("Synthetic block", "", "", "", [0, 0, 0], [mesh], [attributes]);
    assert.ok(blockIndex >= 0);
    const bytes = document.toByteArray();
    const decoded = track(rhino.File3dm.fromByteArray(bytes));
    const decodedTable = track(decoded.objects());
    const decodedSettings = track(decoded.settings());
    const decodedObjects = Array.from({ length: decodedTable.count }, (_, i) => track(decodedTable.get(i)));
    const record = decodedObjects.map((object) => {
      const source = track(object.attributes());
      const shape = track(object.geometry());
      return { guid: source.id, userText: source.getUserString("AKG"), shape };
    });
    assert.ok(record.some(({ guid }) => guid === meshId));
    assert.ok(record.some(({ guid }) => guid === curveId));
    assert.equal(record[0].userText, "fixture");
    assert.equal(decodedSettings.modelUnitSystem.value, rhino.UnitSystem.Millimeters.value);
    assert.equal(track(track(decoded.layers()).get(layerIndex)).name, "Synthetic");
    const loadedBrep = record.find(({ guid }) => guid === brepId).shape;
    const faces = track(loadedBrep.faces());
    const renderMeshes = Array.from({ length: faces.count }, (_, i) =>
      track(track(faces.get(i)).getMesh(rhino.MeshType.Render))).filter(Boolean).length;
    assert.equal(renderMeshes, 0);
    const decodedDefinitions = track(decoded.instanceDefinitions());
    assert.equal(decodedDefinitions.count, 1);
    const definition = track(decodedDefinitions.get(blockIndex));
    assert.ok(definition.getObjectIds().length > 0);
    return { bytes: bytes.length, objects: record.length, meshId, brepId, curveId, units: "mm", renderMeshes, blocks: decodedDefinitions.count,
      elapsedMs: performance.now() - started };
  } finally {
    for (const handle of openedHandles.reverse()) release.call(handle);
  }
}

function sketchup() {
  const { create, SkpFile } = require("openskp");
  const started = performance.now();
  const model = create();
  const material = model.addMaterial("Synthetic red", [226, 55, 55]);
  const face = [[0, 0, 0], [12, 0, 0], [0, 12, 0]];
  const component = model.addComponentDefinition("Synthetic component", (definition) => definition.addFace(face, { material }));
  model.addGroup((group) => group.addFace(face, { material }), { name: "Synthetic group" });
  model.addInstance(component, { translation: [24, 0, 0] });
  model.addInstance(component, { translation: [36, 0, 0] });
  const bytes = model.toBytes();
  const file = SkpFile.fromBuffer(bytes);
  const parsed = file.parse();
  const scene = file.buildScene({ frontSideOnly: true });
  const withSeparateSides = file.buildScene();
  const countTriangles = (model) => model.surfacePrimitives.reduce((total, { indices }) => total + indices.length / 3, 0);
  assert.ok(parsed.materials.some(({ name }) => name === "Synthetic red"));
  assert.ok([...parsed.definitions.values()].some(({ name }) => name === "Synthetic component"));
  assert.ok(parsed.root.instances.some(({ isGroup }) => isGroup));
  const triangles = countTriangles(scene);
  assert.equal(triangles, 3);
  return { bytes: bytes.length, materials: parsed.materials.length, definitions: parsed.definitions.size,
    instances: parsed.root.instances.length, triangles, trianglesWithSeparateSides: countTriangles(withSeparateSides), modelVersion: parsed.version, elapsedMs: performance.now() - started };
}

const probes = { ifc, rhino, sketchup };
if (isMainThread) {
  const probeNames = process.argv.slice(2);
  for (const name of probeNames.length ? probeNames : Object.keys(probes)) {
    assert.ok(Object.hasOwn(probes, name), `POC desconhecida: ${name}`);
    const started = performance.now();
    const worker = new Worker(new URL(import.meta.url), { workerData: name });
    const result = await new Promise((resolve, reject) => {
      worker.once("message", resolve);
      worker.once("error", reject);
      worker.once("exit", (code) => { if (code !== 0) reject(new Error(`Worker saiu com código ${code}`)); });
    }).finally(() => worker.terminate());
    console.log(JSON.stringify({ name, workerMs: performance.now() - started, ...result }, null, 2));
  }
} else {
  parentPort.postMessage(await probes[workerData]());
}
