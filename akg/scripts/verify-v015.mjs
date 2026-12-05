import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import createRhino from "rhino3dm";

const directory = fileURLToPath(new URL("../", import.meta.url));
const out = join(directory, "test-results", "v015");
const port = process.env.GEOGEN_V015_PORT ?? "3490";
const origin = process.env.GEOGEN_V015_ORIGIN ?? "http://127.0.0.1:" + port;
const server = process.env.GEOGEN_V015_ORIGIN ? null : spawn(process.execPath,
  [join(directory, "node_modules/next/dist/bin/next"), "start", "-H", "127.0.0.1", "-p", port],
  { cwd: directory, stdio: "inherit" });

let browser;
const errors = [];
const timing = [];
const evidence = [];

function precisionFixture() {
  const positions = new Float32Array([-1,-1,-1, 1,-1,-1, 1,1,-1, -1,1,-1, -1,-1,1, 1,-1,1, 1,1,1, -1,1,1]);
  const indices = new Uint16Array([0,2,1,0,3,2, 4,5,6,4,6,7, 0,1,5,0,5,4, 3,7,6,3,6,2, 0,4,7,0,7,3, 1,2,6,1,6,5]);
  const bin = Buffer.concat([Buffer.from(positions.buffer), Buffer.from(indices.buffer)]);
  const gltf = {
    asset: { version: "2.0" },
    buffers: [{ byteLength: bin.length, uri: "data:application/octet-stream;base64," + bin.toString("base64") }],
    bufferViews: [{ buffer: 0, byteLength: positions.byteLength }, { buffer: 0, byteOffset: positions.byteLength, byteLength: indices.byteLength }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 8, type: "VEC3", min: [-1,-1,-1], max: [1,1,1] },
      { bufferView: 1, componentType: 5123, count: indices.length, type: "SCALAR" }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
    nodes: [{ name: "Cubo de precisão", mesh: 0 }], scenes: [{ nodes: [0] }], scene: 0,
  };
  return { name: "precisao.gltf", mimeType: "model/gltf+json", buffer: Buffer.from(JSON.stringify(gltf)) };
}

async function circleFixture() {
  const rhino = await createRhino();
  const doc = new rhino.File3dm();
  const release = Object.getPrototypeOf(Object.getPrototypeOf(doc)).delete;
  const items = [doc.settings(), doc.objects(), new rhino.ObjectAttributes(), new rhino.Circle(2000)];
  const [settings, objects, attributes, circle] = items;
  const curve = rhino.ArcCurve.createFromCircle(circle);
  try {
    settings.modelUnitSystem = rhino.UnitSystem.Millimeters;
    objects.addCurve(curve, attributes);
    objects.addLine([3000, -500, 0], [5000, 500, 0], attributes);
    objects.addLine([3000, 500, 0], [5000, -500, 0], attributes);
    return { name: "centro.3dm", mimeType: "application/octet-stream", buffer: Buffer.from(doc.toByteArray()) };
  } finally {
    for (const item of [curve, ...items.reverse(), doc]) release.call(item);
  }
}

try {
  await mkdir(out, { recursive: true });
  let ready = false;
  for (let tries = 0; tries < 100 && !ready; tries++) {
    try { ready = (await fetch(origin + "/viewer/")).ok; } catch { /* Wait for Next. */ }
    if (!ready) await new Promise((resolve) => setTimeout(resolve, 300));
  }
  assert.ok(ready, "Servidor indisponível");
  browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL ?? "chrome",
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  for (const touch of [false, true]) {
    const context = await browser.newContext({ viewport: touch ? { width: 1024, height: 768 } : { width: 1440, height: 900 },
      hasTouch: touch });
    await context.addInitScript(() => {
      window.queryTimings = [];
      window.addEventListener("akg-query-timing", ({ detail }) => window.queryTimings.push(detail));
      window.addEventListener("geogen-camera-frame", ({ detail }) => { window.precisionFrame = detail; });
    });
    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(origin + "/viewer/");
    const picker = page.locator('input[type="file"][accept*=".skp"]').first();
    await picker.setInputFiles(["contrato-exemplo.glb", "contrato-exemplo.manifest.json"].map((name) => join(directory, "public/demos", name)));
    const canvas = page.locator(".gg-viewport canvas").first();
    await canvas.waitFor();
    await page.getByRole("combobox", { name: "Workspace", exact: true }).waitFor();
    // Activate CAD Box Selection directly from bottom toolbar (no Spatial Inspection menu)
    await page.getByRole("button", { name: "Seleção retangular", exact: true }).click();
    const bounds = await canvas.boundingBox();
    assert.ok(bounds);
    const a = { x: bounds.x + 50, y: bounds.y + 190 };
    const b = { x: bounds.x + bounds.width - 50, y: bounds.y + bounds.height - 85 };
    if (touch) {
      await page.touchscreen.tap(a.x, a.y);
      await page.touchscreen.tap(b.x, b.y);
    } else {
      await page.mouse.move(a.x, a.y);
      await page.mouse.down();
      await page.mouse.move(b.x, b.y, { steps: 8 });
      await page.mouse.up();
    }
    await page.getByRole("button", { name: "Consultar candidatos" }).click();
    const candidates = Number((await page.locator(".gg-inspection-hint [role=status]").innerText()).split(" ").at(-1));
    assert.ok(candidates > 0, "O retângulo de teste deve conter peças do modelo");
    await page.screenshot({ path: join(out, touch ? "tablet-emulado-retangulo.png" : "desktop-retangulo.png") });
    await page.getByRole("button", { name: "Confirmar retângulo" }).click();
    assert.equal(await page.locator(".gg-cad-box").count(), 0);
    if (!touch) {
      await canvas.focus();
      await page.keyboard.press("Enter");
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press("Enter");
      await page.keyboard.press("Escape");
      assert.equal(await page.locator(".gg-cad-box").count(), 0);

      await picker.setInputFiles(precisionFixture());
      await page.getByText("precisao.gltf", { exact: true }).first().waitFor();
      const precisionTab = page.locator(".akg-precision-tab");
      await page.getByRole("button", { name: "Escolher modo de medição", exact: true }).click();
      await page.getByRole("button", { name: "Ponto a ponto", exact: true }).click();
      const activeCanvas = await canvas.boundingBox();
      assert.ok(activeCanvas);
      const center = { x: activeCanvas.x + activeCanvas.width / 2, y: activeCanvas.y + activeCanvas.height / 2 };
      for (let i = -20; i <= 20; i += 4) await page.mouse.move(center.x + i, center.y, { steps: 2 });
      const hint = page.locator(".gg-inspection-hint [role=status]");
      await page.mouse.click(center.x, center.y);
      await hint.getByText("Indique a segunda referência.").waitFor();
      await page.mouse.click(center.x + 30, center.y + 15);
      await hint.getByText(/mm$/).waitFor();
      await page.screenshot({ path: join(out, "desktop-precisao.png") });
      await precisionTab.click();
      assert.match(await page.getByText(/Ponto a ponto · .* mm · Geometria representada/).first().innerText(), /ΔXYZ/);
      await page.getByRole("checkbox", { name: "Restringir a X, Y ou Z" }).check();
      await precisionTab.click();
      await page.mouse.click(center.x, center.y);
      await hint.getByText("Indique a segunda referência.").waitFor();
      await page.mouse.move(center.x + 40, center.y + 25);
      await page.locator(".gg-inspection-overlay").getByText(/^Orto [XYZ] · Ponto construído$/).waitFor();
      await page.mouse.click(center.x + 40, center.y + 25);
      await hint.getByText(/mm$/).waitFor();
      await precisionTab.click();
      const ortho = await page.getByText(/Ponto a ponto · .* mm · Ponto construído/).first().innerText();
      const delta = ortho.split("ΔXYZ ")[1].match(/-?[\d.,]+\s+mm/g) ?? [];
      assert.equal(delta.length, 3, ortho);
      assert.equal(delta.filter((item) => /^-?0\s+mm$/.test(item)).length, 2, ortho);

      await page.keyboard.press("Escape");
      await picker.setInputFiles(await circleFixture());
      await page.getByText("centro.3dm", { exact: true }).first().waitFor();
      await page.getByRole("button", { name: "Escolher modo de medição", exact: true }).click();
      await page.getByRole("button", { name: "Ponto a ponto", exact: true }).click();
      if ((await precisionTab.getAttribute("aria-expanded")) !== "true") await precisionTab.click();
      const orthoCheckbox = page.getByRole("checkbox", { name: "Restringir a X, Y ou Z" });
      if (await orthoCheckbox.isChecked()) await orthoCheckbox.uncheck();
      await precisionTab.click();
      const locations = await page.evaluate(() => {
        const { camera, region } = window.precisionFrame;
        const canvas = document.querySelector(".gg-viewport canvas");
        const bounds = canvas.getBoundingClientRect();
        const matrix = camera.matrixWorldInverse.elements;
        const projection = camera.projectionMatrix.elements;
        const apply = (m, [x, y, z, w]) => [0, 1, 2, 3].map((i) => m[i] * x + m[i + 4] * y + m[i + 8] * z + m[i + 12] * w);
        const project = (x) => {
          const [px, py, , w] = apply(projection, apply(matrix, [x, 0, 0, 1]));
          return { x: bounds.left + region.x + (1 + px / w) * region.width / 2,
            y: bounds.top + region.y + (1 - py / w) * region.height / 2 };
        };
        return { rim: project(-2), center: project(0), intersection: project(4) };
      });
      await page.mouse.move(locations.rim.x, locations.rim.y);
      await page.locator(".gg-inspection-overlay").getByText("Centro", { exact: true }).waitFor();
      await page.mouse.move(locations.center.x, locations.center.y);
      await page.locator(".gg-inspection-overlay").getByText("Centro · Geometria de origem", { exact: true }).waitFor();
      await page.mouse.click(locations.center.x, locations.center.y);
      await hint.getByText("Indique a segunda referência.").waitFor();
      await page.mouse.click(locations.rim.x, locations.rim.y);
      await hint.getByText(/mm$/).waitFor();
      await page.mouse.move(locations.intersection.x, locations.intersection.y);
      await page.locator(".gg-inspection-overlay").getByText("Interseção 3D · Geometria representada", { exact: true }).waitFor();
    }
    timing.push(...await page.evaluate(() => window.queryTimings));
    evidence.push({ touch, candidates });
    await context.close();
  }
  const stressModel = process.env.GEOGEN_V015_SKP;
  let stress = null;
  if (stressModel) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.addInitScript(() => {
      window.queryTimings = [];
      window.addEventListener("akg-query-timing", ({ detail }) => window.queryTimings.push(detail));
      window.addEventListener("geogen-camera-frame", ({ detail }) => { window.renderedScene = detail.render.draws > 0; });
    });
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(origin + "/viewer/");
    await page.locator('input[type="file"][accept*=".skp"]').first().setInputFiles(stressModel);
    await page.getByRole("combobox", { name: "Workspace", exact: true }).waitFor({ timeout: 90_000 });
    await page.waitForFunction(() => window.renderedScene, null, { timeout: 90_000 });
    await page.getByRole("button", { name: "Seleção retangular", exact: true }).click();
    const boxCanvas = await page.locator(".gg-viewport canvas").first().boundingBox();
    assert.ok(boxCanvas);
    await page.mouse.move(boxCanvas.x + 20, boxCanvas.y + 80);
    await page.mouse.down();
    await page.mouse.move(boxCanvas.x + boxCanvas.width - 20, boxCanvas.y + boxCanvas.height - 100, { steps: 6 });
    await page.mouse.up();
    await page.getByRole("button", { name: "Confirmar retângulo" }).click();
    const selected = page.getByRole("status").filter({ hasText: /Selecionados [1-9]/ }).first();
    try {
      await selected.waitFor({ timeout: 5000 });
    } catch (error) {
      console.error(await page.getByRole("status").allTextContents(), await page.evaluate(() => window.queryTimings));
      throw error;
    }
    await page.waitForFunction(() => window.queryTimings.some((row) => row.operation === "highlight"));
    stress = { selection: await selected.innerText(), timing: await page.evaluate(() => window.queryTimings) };
    await page.close();
  }
  assert.deepEqual(errors, []);
  for (const operation of ["box-query", "pick", "snap", "measurement", "highlight"]) {
    assert.ok(timing.some((row) => row.operation === operation), "Operação ausente: " + operation);
  }
  const latencies = Object.fromEntries([...new Set(timing.map(({ operation }) => operation))].map((operation) => {
    const series = timing.filter((row) => row.operation === operation).map(({ ms }) => ms).sort((a, b) => a - b);
    return [operation, { count: series.length, medianMs: series[Math.floor(series.length / 2)], maxMs: series.at(-1) }];
  }));
  const result = { evidence, latencies, stress, errors };
  await writeFile(join(out, "report.json"), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
} finally {
  await browser?.close();
  server?.kill();
}
