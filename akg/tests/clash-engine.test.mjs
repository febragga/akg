import assert from "node:assert/strict";
import { test } from "node:test";
import { BoxGeometry, ExtrudeGeometry, Matrix4, Path, Shape } from "three";
import { buildClashIndex, runClash } from "../src/lib/akg/clash/engine.ts";
import { clashPairId, clashPresets, identityMatrix } from "../src/lib/akg/clash/contracts.ts";

import * as WebIfc from "web-ifc";
import { createIfcFixture, ifcBytes } from "../scripts/ifc-fixture.mjs";
import { createIfcKnowledge } from "../src/lib/akg/ifc-knowledge.ts";
import { defaultImportLimits } from "../src/lib/akg/import.ts";
import { evaluateClash, describeClashElement } from "../src/lib/akg/clash/rules.ts";
import { extractIfc } from "../src/lib/geogen/importers/ifc/extract.ts";
import { indexIfc } from "../src/lib/geogen/importers/ifc/index.ts";

const scope = { projectId: "test", modelId: "A", revisionId: "r1" };
const frame = { scope, space: "local", metersPerUnit: 1, modelToFrame: identityMatrix };
const toMesh = (geometry, id = "cube") => ({ id, positions: Float64Array.from(geometry.getAttribute("position").array),
  indices: geometry.index ? Uint32Array.from(geometry.index.array) : undefined });
const cube = toMesh(new BoxGeometry(1, 1, 1));
const occurrences = (poses, model = scope) => poses.map((pose, i) => ({
  element: { id: model.modelId + i, component: String(i), scope: model, name: "Test " + i, format: "glb" },
  parts: [{ mesh: 0, transform: (pose instanceof Matrix4 ? pose : new Matrix4().makeTranslation(...pose)).toArray() }],
}));
const rule = { analyses: ["hard", "surface", "contact", "clearance", "duplicate"], tolerances: clashPresets.standard };
async function run(poses, override = {}) {
  const input = { frames: [frame], meshes: [cube], occurrences: occurrences(poses), ...override.input };
  const index = await buildClashIndex(input);
  return runClash(index, { a: null, b: null, rule: override.rule ?? rule });
}

test("separated boxes miss; interpenetration produces a real witness", async () => {
  assert.equal((await run([[0, 0, 0], [3, 0, 0]])).stats.candidates, 0);
  const result = await run([[0, 0, 0], [.75, .25, .25]]);
  assert.equal(result.pairs[0].kind, "hard");
  assert.equal(result.pairs[0].evidence[0].method, "solidInterior");
  assert.ok(result.pairs[0].evidence[0].points);
});

test("touching boxes distinguish face, edge and vertex", async () => {
  for (const [pose, expected] of [[[1,0,0], "face"], [[1,1,0], "edge"], [[1,1,1], "vertex"]]) {
    const result = await run([[0,0,0],pose]);
    assert.equal(result.pairs[0].kind, "contact");
    assert.equal(result.pairs[0].evidence[0].contact, expected);
  }
});

test("clearance reports its real distance and accepts equality and larger gaps", async () => {
  const result = await run([[0,0,0],[1.01,0,0]]);
  assert.equal(result.pairs[0].kind, "clearance");
  assert.ok(Math.abs(result.pairs[0].evidence[0].surfaceDistanceM - .01) < 1e-10);
  assert.deepEqual((await run([[0,0,0],[1.025,0,0]])).pairs, []);
  assert.deepEqual((await run([[0,0,0],[1.030,0,0]])).pairs, []);
});

test("rotated long objects reject an overlapping envelope", async () => {
  const bar = toMesh(new BoxGeometry(4, .1, .1));
  const poses = [new Matrix4().makeRotationZ(Math.PI / 4), new Matrix4().makeRotationZ(Math.PI / 4).setPosition(0, 1, 0)];
  const result = await run(poses, { input: { meshes: [bar] } });
  assert.equal(result.stats.candidates, 1);
  assert.equal(result.stats.tested, 1);
  assert.deepEqual(result.pairs, []);
});

test("contained solid, duplicates and shared geometry are separate cases", async () => {
  const inner = new Matrix4().makeScale(.3, .3, .3);
  const nested = await run([[0,0,0],inner]);
  assert.equal(nested.pairs[0].kind, "containment");
  assert.equal(nested.pairs[0].evidence[0].contained, "b");
  assert.equal((await run([[0,0,0],[0,0,0]])).pairs[0].kind, "duplicate");
  assert.equal((await run([[0,0,0],[4,0,0]])).pairs.length, 0);
});

test("open mesh yields a surface intersection; degenerate geometry produces a partial diagnostic", async () => {
  const objects = occurrences([[0,0,0],[0,0,0]]);
  objects[1].parts[0].mesh = 1;
  const face = { id: "open", positions: new Float64Array([-1,-1,0, 1,-1,0,0,1,0]) };
  const sheet = await run([], { input: { occurrences: objects, meshes: [cube, face] } });
  assert.equal(sheet.pairs[0].kind, "surface");
  assert.equal(sheet.pairs[0].evidence[0].qualityB, "open");
  const invalid = await run([], { input: { occurrences: objects, meshes: [cube, { id: "invalid", positions: new Float64Array(9) }] } });
  assert.equal(invalid.state, "partial");
  assert.ok(invalid.diagnostics.some(({ quality }) => quality === "degenerate"));
});

test("compound element preserves separate part evidence and one record per pair", async () => {
  const objects = occurrences([[0,0,0],[.3,0,0]]);
  objects[0].parts.push({ mesh: 0, transform: new Matrix4().makeTranslation(.6,0,0).toArray() });
  const result = await run([], { input: { occurrences: objects } });
  assert.equal(result.pairs.length, 1);
  assert.equal(result.pairs[0].evidence.length, 2);
  assert.deepEqual(result.pairs[0].evidence.map(({ partA }) => partA), [0,1]);
});

test("units, mirrors and separate model identities use explicit frames; incompatible frames are inconclusive", async () => {
  const peer = { ...scope, modelId: "B" };
  const a = occurrences([[0,0,0]]);
  const b = occurrences([new Matrix4().makeScale(-1000, 1000, 1000).setPosition(1010,0,0)], peer);
  for (const occurrence of [...a, ...b]) Object.assign(occurrence.element, { format: "ifc", expressId: 5 });
  const second = { ...frame, scope: peer, metersPerUnit: .001 };
  const actual = await run([], { input: { occurrences: [...a,...b], frames: [frame,second] } });
  assert.equal(actual.pairs[0].kind, "clearance");
  assert.equal(actual.pairs[0].id, clashPairId("A0", "B0"));
  assert.equal(actual.pairs[0].a.expressId, actual.pairs[0].b.expressId);
  const incompatible = await run([], { input: { occurrences: [...a,...b], frames: [frame,{ ...second, space: "unknown" }] } });
  assert.equal(incompatible.state, "inconclusive");
  assert.ok(incompatible.diagnostics.some(({ code }) => code === "incompatibleFrame"));
});

test("distant geometry preserves small separations and stable output under input reordering", async () => {
  const objects = occurrences([[1e9,0,0],[1e9 + 1.01,0,0]]);
  const result = await run([], { input: { occurrences: objects } });
  const repeated = await run([], { input: { occurrences: [...objects].reverse() } });
  assert.deepEqual(result.pairs, repeated.pairs);
  assert.ok(Math.abs(result.pairs[0].evidence[0].surfaceDistanceM - .01) < 1e-6);
});

test("cavity is free space; residual collision through a narrower aperture remains", async () => {
  const outer = toMesh(new BoxGeometry(4,4,4));
  const inner = toMesh(new BoxGeometry(2,2,2));
  const indices = Uint32Array.from([...outer.indices, ...inner.indices].map((index, i) =>
    i < outer.indices.length ? index : index + outer.positions.length / 3));
  const shell = { id: "hollow", positions: Float64Array.from([...outer.positions,...inner.positions]), indices };
  const target = occurrences([[0,0,0],[0,0,0]]);
  target[1].parts[0].mesh = 1;
  assert.deepEqual((await run([], { input: { occurrences: target, meshes: [shell,cube] } })).pairs, []);
  target[1].parts[0].transform = new Matrix4().makeTranslation(.8,0,0).toArray();
  assert.equal((await run([], { input: { occurrences: target, meshes: [shell,cube] } })).pairs[0].kind, "hard");
});

test("groups deduplicate symmetric pairs, preserve explicit exclusions and can cancel", async () => {
  const index = await buildClashIndex({ meshes: [cube], frames: [frame], occurrences: occurrences([[0,0,0],[.1,0,0],[.3,0,0]]) });
  const result = await runClash(index, { a: ["A0", "A1"], b: ["A1", "A0", "A2"], rule });
  assert.equal(result.stats.potentialPairs, 3);
  assert.equal(result.pairs.length, 3);
  assert.equal((await runClash(index, { a: null, b: null, rule: { ...rule, exclude: [clashPairId("A0", "A1")] } })).pairs.length, 2);
  const abort = new AbortController();
  await assert.rejects(runClash(index, { a: null, b: null, rule }, { signal: abort.signal, progress: ({ stage }) => {
    if (stage === "narrow") abort.abort();
  } }), { name: "AbortError" });
});

test("a pass through a physical aperture is clear; a wider occurrence clashes with the frame", async () => {
  const shape = new Shape();
  shape.moveTo(-2, -2); shape.lineTo(2, -2); shape.lineTo(2, 2); shape.lineTo(-2, 2); shape.closePath();
  const hole = new Path();
  hole.moveTo(-.5, -.5); hole.lineTo(-.5, .5); hole.lineTo(.5, .5); hole.lineTo(.5, -.5); hole.closePath();
  shape.holes.push(hole);
  const frame = toMesh(new ExtrudeGeometry(shape, { depth: .25, bevelEnabled: false }), "wall-with-aperture");
  const pipe = new Matrix4().makeScale(.75,.75,1).setPosition(0,0,.125);
  const targets = occurrences([[0,0,0],pipe]);
  targets[1].parts[0].mesh = 1;
  const input = { occurrences: targets, meshes: [frame, cube] };
  const pass = await run([], { input });
  assert.equal(pass.stats.candidates, 1);
  assert.deepEqual(pass.pairs, []);
  targets[1].parts[0].transform = new Matrix4().makeScale(1.2,1.2,1).setPosition(0,0,.125).toArray();
  assert.equal((await run([], { input })).pairs[0].kind, "hard");
});

test("IFC Knowledge supplies physical context, explicit connection and provenance without suppressing geometry", async () => {
  const api = new WebIfc.IfcAPI();
  await api.Init();
  const guid = (id) => String(id).padStart(22, "0");
  const additions = [
    "#90=IFCOPENINGELEMENT('" + guid(90) + "',$,'Opening',$,$,$,$,$,.OPENING.);",
    "#91=IFCRELVOIDSELEMENT('" + guid(91) + "',$,$,$,#5,#90);",
    "#92=IFCRELFILLSELEMENT('" + guid(92) + "',$,$,$,#90,#101);",
    "#93=IFCRELCONNECTSELEMENTS('" + guid(93) + "',$,$,$,$,#5,#101);",
  ];
  const fixture = createIfcFixture({ count: 2, details: true }).replace(/ENDSEC;\s*END-ISO-10303-21;/,
    additions.join("\n") + "\nENDSEC;\nEND-ISO-10303-21;");
  try {
    const { document } = extractIfc(api, WebIfc, ifcBytes(fixture), defaultImportLimits);
    const knowledge = createIfcKnowledge({ scope, index: indexIfc(document), units: document.units });
    const matches = await knowledge.executeQuery({ field: { kind: "class" }, operator: "equals", values: ["IfcWall"] });
    assert.deepEqual(matches, [5,101]);
    const objects = occurrences([[0,0,0],[.6,0,0]]);
    objects[0].element.expressId = 5;
    objects[1].element.expressId = 101;
    const actual = await run([], { input: { occurrences: objects } });
    const record = evaluateClash(actual.pairs[0], { ...rule, id: "issue", version: 1, contexts: ["opening", "connection"], severity: "high" }, knowledge);
    assert.equal(record.kind, "hard");
    assert.equal(record.evaluation.outcome, "violation");
    assert.deepEqual(record.semantics.map(({ records }) => records.map(({ expressId }) => expressId)), [[93], [92,91]]);
    assert.equal(describeClashElement(record.a, knowledge).bim.type, "Test wall type");
  } finally { api.Dispose(); }
});
