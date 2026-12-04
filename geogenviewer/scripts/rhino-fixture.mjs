import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import createRhino from "rhino3dm";

export async function createRhinoFixture(rhino, { count = 3, unit = "Millimeters", origin = 0, minimal = false } = {}) {
  const doc = new rhino.File3dm();
  const release = Object.getPrototypeOf(Object.getPrototypeOf(doc)).delete;
  const handles = [doc];
  const take = (handle) => { if (handle?.$$) handles.push(handle); return handle; };
  try {
    const settings = take(doc.settings());
    settings.modelUnitSystem = rhino.UnitSystem[unit];
    settings.modelAbsoluteTolerance = 0.01;
    const layers = take(doc.layers());
    const parent = take(new rhino.Layer());
    parent.name = "Arquitetura";
    const parentIndex = layers.add(parent);
    const walls = take(new rhino.Layer());
    walls.name = "Paredes de teste";
    walls.parentLayerId = take(layers.get(parentIndex)).id;
    walls.color = { r: 205, g: 105, b: 50, a: 255 };
    const wallIndex = layers.add(walls);
    const groups = take(doc.groups());
    const groupA = take(new rhino.Group());
    groupA.name = "Grupo de vista";
    groups.add(groupA);
    const groupB = take(new rhino.Group());
    groupB.name = "Grupo cruzado";
    groups.add(groupB);
    const fileStrings = take(doc.strings());
    fileStrings.set("origem", "AKG synthetic");
    const objects = take(doc.objects());
    function attrs(name, layer = wallIndex) {
      const attribute = take(new rhino.ObjectAttributes());
      attribute.name = name;
      attribute.layerIndex = layer;
      attribute.setUserString("codigo QA", "RQ-11");
      return attribute;
    }
    const mesh = take(new rhino.Mesh());
    const vertices = take(mesh.vertices());
    vertices.useDoublePrecisionVertices = true;
    for (const [x, y, z] of [[origin, 0, 0], [origin + 1000, 0, 0], [origin + 1000, 500, 0], [origin, 500, 0]]) vertices.add(x, y, z);
    take(mesh.faces()).addQuadFace(0, 1, 2, 3);
    mesh.setUserString("QA geometria", "Retângulo de referência");
    const primary = attrs("Malha de referência");
    primary.addToGroup(take(groups.get(0)).index);
    primary.addToGroup(take(groups.get(1)).index);
    const material = take(new rhino.Material());
    material.name = "Laranja de teste";
    material.diffuseColor = { r: 210, g: 110, b: 45, a: 255 };
    material.transparency = 0.12;
    const materialIndex = take(doc.materials()).add(material);
    primary.materialIndex = materialIndex;
    primary.materialSource = rhino.ObjectMaterialSource.MaterialFromObject;
    const meshId = objects.addMesh(mesh, primary);
    let brepId, curveId;
    if (!minimal) {
      const box = take(new rhino.BoundingBox([origin + 1800, 100, 0], [origin + 2100, 450, 120]));
      const brep = take(rhino.Brep.createFromBoundingBox(box));
      brepId = objects.addBrep(brep, attrs("Brep sem representação"));
      curveId = objects.addLine([origin, 800, 0], [origin + 850, 900, 100], attrs("Linha de projeto", parentIndex));
    }
    const defs = take(doc.instanceDefinitions());
    if (count > 0 && origin === 0) {
      const component = attrs("Peça compartilhada");
      component.materialSource = rhino.ObjectMaterialSource.MaterialFromParent;
      const base = defs.add("Painel reutilizável", "", "", "", [0, 0, 0], [mesh], [component]);
      const definition = take(defs.get(base));
      const rootAttrs = attrs("Instância Rhino");
      rootAttrs.materialIndex = materialIndex;
      rootAttrs.materialSource = rhino.ObjectMaterialSource.MaterialFromObject;
      for (let i = 0; i < count; i++) {
        const transform = take(rhino.Transform.translationXYZ((i % 100) * 1200, 1700 + Math.floor(i / 100) * 700, 0));
        if (i === 0) { transform.m00 = -1; transform.m11 = 1.5; }
        const occurrence = take(new rhino.InstanceReference(definition.id, transform));
        objects.addInstanceObject(occurrence, rootAttrs);
        release.call(handles.pop());
        release.call(handles.pop());
      }
    }
    return { bytes: doc.toByteArray(), meshId, brepId, curveId };
  } finally {
    for (const handle of handles.reverse()) release.call(handle);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url).toLowerCase() === process.argv[1].toLowerCase()) {
  const rhino = await createRhino();
  const out = fileURLToPath(new URL("../test-results/v011/", import.meta.url));
  await mkdir(out, { recursive: true });
  for (const [filename, count] of [["synthetic.3dm", 3], ["rhino-1000.3dm", 1000], ["rhino-10000.3dm", 10000]]) {
    const fixture = await createRhinoFixture(rhino, { count });
    await writeFile(join(out, filename), fixture.bytes);
  }
}
