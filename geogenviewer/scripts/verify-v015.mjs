import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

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
    });
    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(origin + "/viewer/");
    const picker = page.locator('input[type="file"][accept*=".skp"]').first();
    await picker.setInputFiles(["contrato-exemplo.glb", "contrato-exemplo.manifest.json"].map((name) => join(directory, "public/demos", name)));
    const canvas = page.locator(".gg-viewport canvas").first();
    await canvas.waitFor();
    await page.getByRole("combobox", { name: "Workspace", exact: true }).waitFor();
    const inspect = page.getByRole("button", { name: "Inspeção espacial" });
    await inspect.click();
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
      await inspect.click();
      await page.getByRole("button", { name: "Medição de precisão" }).click();
      await page.keyboard.press("Escape");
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
      await inspect.click();
      assert.match(await page.getByText(/Ponto a ponto · .* mm · Geometria representada/).first().innerText(), /ΔXYZ/);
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
    await page.getByRole("button", { name: "Inspeção espacial" }).click();
    await page.getByRole("button", { name: "Selecionar nesta vista" }).click();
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
