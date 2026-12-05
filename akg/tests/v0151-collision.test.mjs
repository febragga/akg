import assert from "node:assert/strict";
import test from "node:test";
import { BoxGeometry, BufferGeometry, Float32BufferAttribute, Matrix4, Ray, Vector3 } from "three";
import { SpatialQuery } from "../src/lib/akg/interaction/spatial-query.ts";
import { overlapCapsule, sweepCapsule } from "../src/lib/akg/interaction/capsule-query.ts";
import { architecturalBody, GroundedWalk } from "../src/lib/akg/interaction/grounded-walk.ts";
import { walkArchitecture } from "../scripts/walk-fixture.mjs";

const v = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
const unitBox = new BoxGeometry();
const box = (id, x, y, z, sx, sy, sz) => ({ id, geometry: unitBox,
  matrix: new Matrix4().makeScale(sx, sy, sz).setPosition(x, y, z) });
const slab = box("piso", 0, -0.1, 0, 30, 0.2, 30);
const build = (sources) => SpatialQuery.build(sources, { synchronous: true });
const capsule = (feet) => ({ feet, ...architecturalBody });
const close = (actual, expected, tolerance = 1e-5) => assert.ok(Math.abs(actual - expected) <= tolerance, actual + " ≠ " + expected);

function simulate(controller, seconds, velocity, hz = 60) {
  for (let frame = 0; frame < seconds * hz; frame++) controller.advance(1 / hz, velocity);
  return controller.feet.clone();
}

test("colisão frontal contínua em uma parede de 2 mm em um deslocamento de 100 m", async () => {
  const index = await build([box("parede", 4, 2, 0, 0.002, 4, 5)]);
  const hit = sweepCapsule(index, capsule(v(0, 0.009, 0)), v(100));
  assert.equal(hit.id, "parede");
  close(hit.time * 100, 4 - 0.001 - 0.25 - 0.009);
  close(hit.normal.x, -1);
  assert.equal(overlapCapsule(index, capsule(v(4, 0.009, 0)))?.id, "parede");
});

test("desliza em diagonal, resolve canto interno e mantém independência de 30/60/120 Hz", async () => {
  const index = await build([slab, box("parede X", 2, 1.5, 0, 0.02, 3, 12), box("parede Z", 0, 1.5, 3, 10, 3, 0.02)]);
  const endpoints = [];
  for (const hz of [30, 60, 120]) {
    const controller = new GroundedWalk(index, architecturalBody, false);
    assert.ok(controller.spawn(v(), true));
    const first = simulate(controller, 1.5, v(1.5, 0, 1), hz);
    close(first.x, 1.731);
    close(first.z, 1.5);
    const corner = simulate(controller, 3, v(1.5, 0, 1), hz);
    close(corner.x, 1.731);
    close(corner.z, 2.731);
    assert.equal(controller.status, "blocked");
    endpoints.push(corner.toArray());
  }
  assert.deepEqual(endpoints[0], endpoints[2]);
});

test("mantém a geometria de um vão em um mesh único e bloqueia vão estreito e verga baixa", async () => {
  const parts = [
    box("piso", 0, -0.1, 0, 24, 0.2, 24),
    box("poste", -2.5, 1.5, 0, 3.8, 3, 0.04),
    box("poste", 0.5, 1.5, 0, 0.8, 3, 0.04),
    box("poste", 2.5, 1.5, 0, 2.4, 3, 0.04),
    box("verga", -0.25, 2.55, 0, 1.2, 0.9, 0.04),
    box("verga baixa", 4.5, 2.25, 0, 1.4, 1.5, 0.04),
    box("poste", 5.75, 1.5, 0, 1.1, 3, 0.04),
  ];
  const positions = [];
  for (const part of parts.slice(1)) {
    const geometry = part.geometry.toNonIndexed();
    const attr = geometry.getAttribute("position");
    for (let i = 0; i < attr.count; i++) positions.push(...v().fromBufferAttribute(attr, i).applyMatrix4(part.matrix));
    geometry.dispose();
  }
  const wall = { id: "parede com vãos", geometry: new BufferGeometry().setAttribute("position", new Float32BufferAttribute(positions, 3)),
    matrix: new Matrix4() };
  const index = await build([parts[0], wall]);
  for (const [x, passes] of [[-0.25,true],[1.1,false],[4.5,false]]) {
    const controller = new GroundedWalk(index, architecturalBody, false);
    assert.ok(controller.spawn(v(x, 0, -1.2), true));
    const end = simulate(controller, 2, v(0, 0, 1.5));
    assert.equal(end.z > 0.5, passes, "x=" + x + " z=" + end.z);
  }
});

test("subida em rampa dentro do limite e bloqueio de rampa íngreme", async () => {
  const index = await build(walkArchitecture());
  const shallow = new GroundedWalk(index, architecturalBody, false);
  assert.ok(shallow.spawn(v(3.2, 0, -6.4), true));
  const top = simulate(shallow, 4.4, v(1.5));
  assert.ok(top.x > 8 && top.y > 1.98, top.toArray().toString());
  const bottom = simulate(shallow, 4.4, v(-1.5));
  assert.ok(bottom.x < 3.8 && bottom.y < 0.1, bottom.toArray().toString());
  const steep = new GroundedWalk(index, architecturalBody, false);
  assert.ok(steep.spawn(v(3.4, 0, 5.4), true));
  const end = simulate(steep, 3, v(1.5));
  assert.ok(end.x < 4 && end.y < 0.04, end.toArray().toString());
});

test("sobe degraus consecutivos e desce do patamar dentro do limite", async () => {
  const index = await build(walkArchitecture());
  const controller = new GroundedWalk(index, architecturalBody, false);
  assert.ok(controller.spawn(v(0.2, 0, -4.9), true));
  const top = simulate(controller, 2.2, v(1.35));
  assert.ok(top.x > 2.75 && top.y > 0.79, top.toArray().toString());
  const bottom = simulate(controller, 2.5, v(-1.35));
  assert.ok(bottom.x < 0.2 && bottom.y < 0.08, bottom.toArray().toString());
});

test("bloqueia degrau excessivo e degrau sob teto baixo", async () => {
  for (const [height, roof] of [[0.31,false],[0.16,true]]) {
    const elements = [slab, box("degrau", 1.35, height / 2, 0, 1, height, 3)];
    if (roof) elements.push(box("teto", 1.5, 1.9, 0, 1.3, 0.1, 3));
    const controller = new GroundedWalk(await build(elements), architecturalBody, false);
    assert.ok(controller.spawn(v(), true));
    const end = simulate(controller, 1.4, v(1.5));
    assert.ok(end.x < 0.85 && end.y < 0.04, end.toArray().toString());
  }
});

test("queda em borda, recuperação e parada em geometria parcial", async () => {
  const index = await build([box("borda", 0, -0.1, 0, 3, 0.2, 4)]);
  const complete = new GroundedWalk(index, architecturalBody, false);
  assert.ok(complete.spawn(v(), true));
  simulate(complete, 0.95, v(2));
  assert.equal(complete.status, "falling");
  simulate(complete, 1.5, v());
  assert.equal(complete.status, "invalid");
  assert.ok(complete.recover());
  assert.equal(complete.status, "supported");
  const partial = new GroundedWalk(index, architecturalBody, true);
  assert.ok(partial.spawn(v(), true));
  simulate(partial, 1.2, v(2));
  assert.equal(partial.status, "unknown");
  assert.ok(partial.feet.y >= 0);
  assert.ok(partial.recover());
  assert.equal(partial.spawn(v(8, 0, 8), true), false);
});

test("normais coerentes em espelho, escala não uniforme e coordenadas distantes", async () => {
  const origin = 10_000_000;
  const instances = Array.from({ length: 100 }, (_, index) => box("instância " + index, origin + 4, 2,
    origin + index * 6, -0.02, 4, 3));
  const index = await build(instances);
  assert.equal(index.stats.geometries, 1);
  assert.equal(index.stats.triangles, 12);
  assert.equal(index.stats.occurrences, 100);
  const hit = sweepCapsule(index, capsule(v(origin, 0.009, origin)), v(8));
  assert.equal(hit.id, "instância 0");
  close(hit.time * 8, 4 - 0.01 - 0.259);
  close(hit.surface.x, -1);
  assert.ok(index.metrics.occurrences < 5);
  const ray = index.raycast(new Ray(v(origin, 1, origin), v(1)), 6);
  close(ray.distance, 3.99);
  close(index.closestSurface(v(origin, 1, origin), 6).distance, 3.99);
});

test("triângulo degenerado é descartado e construção cancelada não publica o índice", async () => {
  const degenerate = { id: "degenerado", matrix: new Matrix4(),
    geometry: new BufferGeometry().setAttribute("position", new Float32BufferAttribute([1,0,0, 1,0,0, 1,0,0], 3)) };
  const index = await build([degenerate]);
  assert.equal(sweepCapsule(index, capsule(v()), v(8)), null);
  const signal = AbortSignal.abort();
  await assert.rejects(SpatialQuery.build([degenerate], { signal }), { name: "AbortError" });
  await assert.rejects(build([]), /Nenhuma superfície/);
});

test("frame atrasado respeita o orçamento de oito subpassos", async () => {
  const controller = new GroundedWalk(await build([slab]), architecturalBody, false);
  assert.ok(controller.spawn(v(), true));
  controller.advance(30, v(18));
  close(controller.feet.x, 1.2);
});


test("contorna o canto externo de uma parede finita sem prender a cápsula", async () => {
  const index = await build([slab, box("parede externa", 2, 1.5, 0, 0.02, 3, 2)]);
  const walk = new GroundedWalk(index, architecturalBody, false);
  assert.ok(walk.spawn(v(0, 0, -0.75), true));
  const position = simulate(walk, 3, v(1.5, 0, 1));
  assert.ok(position.x > 3 && position.z > 2, position.toArray().toString());
});

test("aceita a superfície no limite angular de 40 graus", async () => {
  const y = Math.tan(40 * Math.PI / 180) * 4;
  const geometry = new BufferGeometry().setAttribute("position", new Float32BufferAttribute(
    [0, 0, -2, 4, y, -2, 4, y, 2, 0, 0, -2, 4, y, 2, 0, 0, 2], 3));
  const index = await build([box("piso", -4, -0.1, 0, 8, 0.2, 8), { id: "rampa 40", geometry, matrix: new Matrix4() }]);
  const walk = new GroundedWalk(index, architecturalBody, false);
  assert.ok(walk.spawn(v(-1, 0, 0), true));
  const position = simulate(walk, 2, v(1.5));
  assert.ok(position.x > 1 && position.y > 0.8, position.toArray().toString());
});
