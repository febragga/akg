import assert from "node:assert/strict";
import { test } from "node:test";
import * as runtime from "web-ifc";
import { createIfcFixture, ifcBytes } from "../scripts/ifc-fixture.mjs";
import { defaultImportLimits } from "../src/lib/akg/import.ts";
import { createIfcKnowledge } from "../src/lib/akg/ifc-knowledge.ts";
import { ifcNumericValue } from "../src/lib/akg/ifc-query.ts";
import { extractIfc } from "../src/lib/geogen/importers/ifc/extract.ts";
import { indexIfc } from "../src/lib/geogen/importers/ifc/index.ts";
import { readUnit } from "../src/lib/geogen/importers/ifc/properties.ts";

const parser = new runtime.IfcAPI();
await parser.Init();
test.after(() => parser.Dispose());
const guid = (id) => String(id).padStart(22, "0");

function setup({ count = 2, duplicate = false } = {}) {
  const lines = [
    "#50=IFCPROPERTYSINGLEVALUE('Unset',$,$,$);",
    "#51=IFCPROPERTYSINGLEVALUE('Zero',$,IFCLENGTHMEASURE(0.),$);",
    "#52=IFCPROPERTYSINGLEVALUE('Empty',$,IFCLABEL(''),$);",
    "#53=IFCSYSTEM('" + guid(53) + "',$,'Supply',$,$);",
    "#54=IFCRELASSIGNSTOGROUP('" + guid(54) + "',$,$,$,(#5),$,#53);",
    "#55=IFCMATERIALLAYER(#41,100.,$,'Base',$,$,$);",
    "#56=IFCMATERIALLAYER(#41,20.,$,'Finish',$,$,$);",
    "#57=IFCMATERIALLAYERSET((#55,#56),'Layers',$);",
    "#58=IFCMATERIALLAYERSETUSAGE(#57,.AXIS2.,.POSITIVE.,0.,$);",
    "#59=IFCRELASSOCIATESMATERIAL('" + guid(59) + "',$,$,$,(#5),#58);",
    "#60=IFCRELSPACEBOUNDARY('" + guid(60) + "',$,$,$,#45,#5,$,.PHYSICAL.,.INTERNAL.);",
    "#61=IFCSTRUCTURALLOADSINGLEFORCE('Test load',10.,$,$,$,$,$);",
    "#62=IFCPROPERTYSINGLEVALUE('Density',$,IFCMASSDENSITYMEASURE(1000.),$);",
    "#63=IFCMATERIALPROPERTIES('Test properties',$,(#62),#41);",
    "#64=IFCPROPERTYSINGLEVALUE('Width',$,IFCLENGTHMEASURE(150.),$);",
    "#65=IFCPROPERTYSINGLEVALUE('List',$,IFCLABEL('alpha'),$);",
    "#66=IFCCOMPLEXPROPERTY('Nested',$,'fixture',(#65));",
  ];
  const text = createIfcFixture({ details: true, count, duplicate, unit: "mm" })
    .replace("(#23,#47)", "(#23,#47,#50,#51,#52,#64,#66)")
    .replace(/ENDSEC;\s*END-ISO-10303-21;/, lines.join("\n") + "\nENDSEC;\nEND-ISO-10303-21;");
  const { document } = extractIfc(parser, runtime, ifcBytes(text), defaultImportLimits);
  function engine(modelId) {
    return createIfcKnowledge({ index: indexIfc(document), scope: { projectId: "p", modelId, revisionId: "01" },
      geometryIds: new Set(document.parts.map(([id]) => id)), components: new Map([[5, "fixture"]]), units: document.units });
  }
  return { document, engine };
}
const field = (name, source = "effective", set = "Pset_WallCommon") => ({ kind: "property", source, set, path: [name] });
const clause = (name, value, source) => ({ field: field(name, source), operator: "equals", values: [value] });

test("isolates file-scoped IDs across models and preserves analytical records and non-visual entities", async () => {
  const { engine } = setup({ duplicate: true });
  const a = engine("a"), b = engine("b");
  assert.notEqual(a.identity(5).id, b.identity(5).id);
  assert.deepEqual(a.getByGlobalId(guid(5)), [5, 101]);
  assert.equal(a.getEntity(a.identity(5).id).expressId, 5);
  assert.equal(a.getFromComponent("fixture"), 5);
  assert.equal(a.identity(5).hasGeometry, true);
  assert.equal(a.identity(45).hasGeometry, false);
  assert.equal(a.getEntity(61).className, "IfcStructuralLoadSingleForce");
  assert.equal(a.getEntity(61).attributes.ForceX, 10);
  const entity = a.getEntity(5);
  entity.attributes.Name = "changed";
  assert.notEqual(a.getEntity(5).attributes.Name, "changed");
  assert.equal((await a.validate()).filter(({ code }) => code === "duplicateGlobalId").length, 2);
});

test("indexes spatial, system and boundary relationships in both directions including records", () => {
  const { engine } = setup();
  const a = engine("a");
  assert.deepEqual(a.getSpatialContext(5).path, [1, 2, 3, 4]);
  assert.deepEqual(a.getSpatialContext(5).systems, [53]);
  assert.deepEqual(a.getRelatedEntities(53, "IfcRelAssignsToGroup"), [5]);
  assert.deepEqual(a.getRelatedEntities(5, "IfcRelSpaceBoundary"), [45]);
  assert.equal(a.getRelationships(45, "IfcRelSpaceBoundary")[0].direction, "outgoing");
  assert.equal(a.getRelationships(5, "IfcRelSpaceBoundary")[0].direction, "incoming");
  assert.equal(a.getRelationships(60)[0].record.attributes.PhysicalOrVirtualBoundary, "PHYSICAL");
});

test("handles cyclic spatial relations and uses scope on diagnostic results", async () => {
  const { document } = setup();
  const edge = { from: 4, to: 3, expressId: 80, className: "IfcRelAggregates", kind: "composition" };
  const index = indexIfc({ ...document, edges: [...document.edges, edge], relationshipIssues: [{ expressId: 80, field: "RelatedObjects", target: 200 }] });
  const a = createIfcKnowledge({ index, scope: { projectId: "p", modelId: "a", revisionId: null } });
  assert.equal(index.inconsistentSpatial, true);
  assert.ok(index.path(5).length < 6);
  const diagnostics = await a.validate();
  assert.ok(diagnostics.some(({ code, scope }) => code === "ambiguousSpatial" && scope.modelId === "a"));
  assert.ok(diagnostics.some(({ code, expressId }) => code === "incompleteRelationship" && expressId === 80));
});

test("matches nested rules, explicit null, absence, false, zero and empty text", async () => {
  const { engine } = setup();
  const a = engine("a");
  const query = { operator: "and", clauses: [
    { operator: "equals", field: { kind: "class" }, values: ["IfcWall"] },
    { operator: "or", clauses: [clause("Width", { value: 15, unit: "cm" }), clause("Width", { value: 99, unit: "cm" })] },
    { operator: "not", clause: clause("IsExternal", false) },
    clause("Zero", { value: 0, unit: "m" }),
    clause("Empty", ""),
    { field: field("Unset"), operator: "isNull" },
    { field: field("Absent"), operator: "missing" },
  ] };
  assert.deepEqual(await a.executeQuery(query), [5]);
  assert.deepEqual(await a.executeQuery(clause("IsExternal", false, "type")), [5, 39]);
  assert.equal(a.getEffectiveProperties(5, "Pset_WallCommon", ["IsExternal"])[0].value, true);
  assert.equal(a.getPropertyVariants(5, "Pset_WallCommon", ["IsExternal"]).length, 2);
  assert.equal(a.getPropertyVariants(5, "Pset_WallCommon", ["IsExternal"])[1].provenance.kind, "ifcTypeProperty");
  assert.deepEqual(await a.executeQuery({ field: { ...field("Nested"), path: ["Nested", "List"] },
    operator: "startsWith", values: ["al"] }), [5]);
  assert.deepEqual(await a.executeQuery({ field: field("FireRating"), operator: "gte", values: [{ value: 60, unit: "min" }] }), []);
  assert.deepEqual(await a.executeQuery({ field: field("Width"), operator: "range",
    values: [{ value: 149, unit: "mm" }, { value: 0.16, unit: "m" }] }), [5]);
});

test("retains layer order, material properties, declared quantity provenance and grouped totals", async () => {
  const { engine } = setup();
  const a = engine("a");
  assert.deepEqual(a.getMaterials(5).filter(({ className }) => className === "IfcMaterialLayer")
    .map(({ attributes }) => attributes.LayerThickness), [100, 20]);
  assert.equal(a.getField(5, field("Density", "material", "Test properties"))[0].provenance.kind, "ifcMaterialProperty");
  const provenance = a.getPropertyProvenance(5, field("NetVolume", "quantity", "Qto_WallBaseQuantities"))[0];
  assert.equal(provenance.kind, "ifcQuantity");
  assert.equal(provenance.property, 36);
  assert.equal(a.aggregate([5, 5, 101], { kind: "storey" })[0].quantities.find(({ name }) => name === "NetVolume").value, 1.3);
  assert.ok((await a.listProperties()).some(({ field }) => field.source === "material"));
});

test("can cancel a query after processing begins", async () => {
  const { engine } = setup({ count: 600 });
  const controller = new AbortController();
  const pending = engine("a").executeQuery({ operator: "exists", field: { kind: "class" } }, { signal: controller.signal });
  controller.abort();
  await assert.rejects(pending, { name: "AbortError" });
});

test("converts declared affine and derived units without changing source values", () => {
  const unit = (value) => ({ value });
  const handle = (value) => ({ value, type: 5 });
  const rows = new Map([
    [1, { UnitType: unit("THERMODYNAMICTEMPERATUREUNIT"), Name: unit("KELVIN") }],
    [2, { UnitType: unit("THERMODYNAMICTEMPERATUREUNIT"), Name: unit("Fahrenheit"), ConversionFactor: handle(3), ConversionOffset: unit(-459.67) }],
    [3, { ValueComponent: unit(5 / 9), UnitComponent: handle(1) }],
    [4, { UnitType: unit("MASSUNIT"), Name: unit("GRAM"), Prefix: unit("KILO") }],
    [5, { UnitType: unit("LENGTHUNIT"), Name: unit("METRE"), Prefix: unit("CENTI") }],
    [6, { Unit: handle(4), Exponent: 1 }],
    [7, { Unit: handle(5), Exponent: -3 }],
    [8, { UnitType: unit("MASSDENSITYUNIT"), Elements: [handle(6), handle(7)] }],
  ]);
  const read = (id) => rows.get(id);
  assert.ok(Math.abs(ifcNumericValue(32, readUnit(read, 2)) - 273.15) < 1e-10);
  assert.ok(Math.abs(ifcNumericValue(1, readUnit(read, 8)) - 1e6) < 1e-8);
});
