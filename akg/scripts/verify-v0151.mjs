import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";

const directory = fileURLToPath(new URL("../", import.meta.url));
const out = join(directory, "test-results", "v0151");
const port = process.env.AKG_V0151_PORT ?? "3501";
const origin = process.env.AKG_V0151_ORIGIN ?? "http://127.0.0.1:" + port;
const server = process.env.AKG_V0151_ORIGIN ? null : spawn(process.execPath,
  [join(directory, "node_modules/next/dist/bin/next"), "start", "-H", "127.0.0.1", "-p", port],
  { cwd: directory, stdio: "inherit" });

const positions = new Float32Array([-3,-2,-1.6, 3,-2,-1.6, 3,2,-1.6, -3,2,-1.6, -3,-2,1.6, 3,-2,1.6, 3,2,1.6, -3,2,1.6]);
const indices = new Uint16Array([0,2,1,0,3,2, 4,5,6,4,6,7, 0,1,5,0,5,4, 3,7,6,3,6,2, 0,4,7,0,7,3, 1,2,6,1,6,5]);
const bin = Buffer.concat([Buffer.from(positions.buffer), Buffer.from(indices.buffer)]);
const fixture = { name: "pavilhao-assimetrico.gltf", mimeType: "model/gltf+json", buffer: Buffer.from(JSON.stringify({
  asset: { version: "2.0" },
  buffers: [{ byteLength: bin.length, uri: "data:application/octet-stream;base64," + bin.toString("base64") }],
  bufferViews: [{ buffer: 0, byteLength: positions.byteLength }, { buffer: 0, byteOffset: positions.byteLength, byteLength: indices.byteLength }],
  accessors: [{ bufferView: 0, componentType: 5126, count: 8, type: "VEC3", min: [-3,-2,-1.6], max: [3,2,1.6] },
    { bufferView: 1, componentType: 5123, count: indices.length, type: "SCALAR" }],
  meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
  nodes: [{ name: "Pavilhão sintético", mesh: 0 }], scenes: [{ nodes: [0] }], scene: 0,
})) };

const timings = {};
const errors = [];
const audits = {};
const external = [];
let browser;
try {
  await mkdir(out, { recursive: true });
  for (let tries = 0; ; tries++) {
    if (await fetch(origin + "/viewer/").then((r) => r.ok).catch(() => false)) break;
    if (tries === 100) throw new Error("Servidor indisponível.");
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL ?? "chrome",
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript(() => {
    window.framesAKG = [];
    window.addEventListener("geogen-camera-frame", ({ detail }) => {
      window.framesAKG.push({ at: performance.now(), pose: detail.pose, render: detail.render });
      if (window.framesAKG.length > 300) window.framesAKG.shift();
    });
  });
  const page = await context.newPage();
  page.setDefaultTimeout(12_000);
  page.on("pageerror", (error) => errors.push(error.stack ?? error.message));
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  page.on("request", (request) => {
    const url = request.url();
    if (url.startsWith("http") && !url.startsWith(origin + "/")) external.push(url);
  });
  const canvas = page.locator(".gg-viewport canvas").first();
  const picker = page.locator('input[type=file][accept*=".skp"]').first();
  const button = (name) => page.getByRole("button", { name, exact: true });
  const workspace = page.getByRole("combobox", { name: "Workspace", exact: true });
  const tab = page.locator(".akg-precision-tab");
  const panel = page.getByRole("region", { name: "Anotações no modelo" });
  const shot = (name) => page.screenshot({ path: join(out, name + ".png") });
  async function audit(target, name) {
    const { violations } = await new AxeBuilder({ page: target }).include(".akg-toolkit-panel")
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    audits[name] = violations.map((item) => ({ id: item.id, targets: item.nodes.map((node) => node.target) }));
  }
  const camera = () => page.evaluate(() => window.framesAKG.at(-1)?.pose);
  const markTime = () => page.evaluate(() => performance.now());
  const framesSince = (start) => page.evaluate((since) => window.framesAKG.filter((entry) => entry.at > since), start);
  function summarize(frames) {
    const intervals = frames.slice(1).map((frame, i) => frame.at - frames[i].at).sort((a, b) => a - b);
    return { frames: frames.length, medianFrameIntervalMs: intervals[Math.floor(intervals.length / 2)] ?? null,
      maxFrameIntervalMs: intervals.at(-1) ?? null, draws: frames.at(-1)?.render.draws ?? null };
  }
  const stored = () => page.evaluate(() => {
    const key = Object.keys(localStorage).find((name) => name.startsWith("akg:editable:v1:"));
    return key ? JSON.parse(localStorage.getItem(key)) : null;
  });
  async function loadFixture() {
    await picker.setInputFiles(fixture);
    await button("Walk livre").waitFor();
    await page.waitForFunction(() => window.framesAKG.length > 0);
    const bounds = await canvas.boundingBox();
    return [bounds.x + bounds.width / 2, bounds.y + bounds.height / 2];
  }

  await page.goto(origin + "/viewer/");
  let [x, y] = await loadFixture();
  await button("Anotações").click();
  for (const [type, key, count] of [["point", "point", 1], ["leader", "leader", 2], ["arrow", "arrow", 2], ["review", "review", 1]]) {
    await panel.getByLabel("Tipo", { exact: true }).selectOption(type);
    await panel.getByLabel("Âncora livre").setChecked(type === "arrow");
    await button("Posicionar anotação").click();
    assert.equal(await page.locator(".gg-viewport canvas").count(), 1);
    const start = performance.now();
    await page.mouse.click(x - 36, y);
    if (count === 2) await page.mouse.click(x + 32, y - 33);
    await page.locator('[data-markup="' + key + '"]').first().waitFor();
    timings[key + "PlacementMs"] = performance.now() - start;
  }
  await panel.getByLabel("Título da anotação").fill("Revisar fachada");
  await panel.getByLabel("Descrição").fill("<em>Texto literal</em>");
  await panel.getByLabel("Estado da revisão").selectOption("review");
  await button("Salvar anotação").click();
  await panel.getByRole("button", { name: /Revisar fachada/ }).waitFor();
  const initial = await stored();
  assert.equal(initial.markups.length, 4);
  assert.equal(initial.markups.find((m) => m.type === "arrow").anchors[0].kind, "free");
  assert.equal(initial.markups.find((m) => m.type === "review").anchors[0].kind, "geometry");
  await shot("01-markup");
  await audit(page, "markup");
  await button("Fechar").click();
  await button("Captura").click();
  const captureOverlay = page.getByLabel("Anotações no PNG");
  const downloadPng = async () => {
    const result = page.waitForEvent("download");
    await button("Baixar PNG limpo").click();
    return readFile(await (await result).path());
  };
  await captureOverlay.check();
  const annotatedPng = await downloadPng();
  await captureOverlay.uncheck();
  const cleanPng = await downloadPng();
  assert.equal(annotatedPng.subarray(1, 4).toString(), "PNG");
  assert.notDeepEqual(cleanPng, annotatedPng);
  await page.keyboard.press("Escape");

  await tab.click();
  await page.getByRole("button", { name: /^OSNAP/ }).waitFor();
  assert.equal(await page.locator(".akg-precision-banner").count(), 0);
  const dock = await page.locator(".gg-toolbar").boundingBox();
  const precision = await page.locator(".akg-precision-tray").boundingBox();
  const status = await page.locator(".gg-viewport-status").boundingBox();
  const overlaps = (a, b) => a && b && a.x < b.x + b.width - 1 && a.x + a.width > b.x + 1 && a.y < b.y + b.height - 1 && a.y + a.height > b.y + 1;
  assert.ok(!overlaps(precision, dock), "Precision dock must not overlap Main Toolbar");
  assert.ok(!overlaps(dock, status), "Main Toolbar must not overlap Visible Count");
  assert.ok(!overlaps(precision, status), "Precision dock must not overlap Visible Count");
  await tab.click();
  await page.getByRole("button", { name: "Escolher modo de medição", exact: true }).click();
  await button("Ponto a ponto").click();
  await page.mouse.click(x - 30, y + 3);
  await page.mouse.click(x + 34, y - 12);
  await page.waitForFunction(() => Object.keys(localStorage).filter((k) => k.startsWith("akg:editable:v1:"))
    .some((k) => JSON.parse(localStorage.getItem(k)).measurements.length === 1));
  await page.keyboard.press("Escape");
  await tab.click();
  await page.getByLabel("Nome da medição").fill("Vão de ensaio");
  await button("Renomear").click();
  await shot("02-precisao");
  await tab.click();

  const baselineStart = await markTime();
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 16, y + 8, { steps: 12 });
  await page.mouse.up();
  timings.orbit = summarize(await framesSince(baselineStart));
  const prior = await camera();
  await button("Walk livre").click();
  await page.getByRole("region", { name: "Walk livre" }).waitFor();
  const active = await camera();
  assert.deepEqual(active.position, prior.position);
  const walkStarted = await markTime();
  await page.keyboard.down("w");
  await page.waitForTimeout(350);
  await page.keyboard.up("w");
  assert.notDeepEqual((await camera()).position, prior.position);
  timings.walk = summarize(await framesSince(walkStarted));
  await shot("03-walk");
  await page.getByText("Posição e ajustes", { exact: true }).click();
  await button("Escolher ponto inicial").click();
  await page.mouse.click(x, y);
  await page.waitForFunction(() => !document.querySelector(".akg-walk-panel[data-picking]"));
  await button("Restaurar vista anterior").click();
  await page.waitForFunction((position) => JSON.stringify(window.framesAKG.at(-1).pose.position) === JSON.stringify(position), prior.position);
  await button("Walk livre").click();
  await page.getByLabel("Nome da vista", { exact: true }).fill("Visita sintética");
  await button("Salvar vista e sair").click();

  await workspace.selectOption("present");
  await button("Criar cena da vista atual").click();
  await page.getByLabel("Adicionar vista", { exact: true }).selectOption({ label: "Visita sintética" });
  await button("Mover antes").click();
  assert.equal((await stored()).presentation[0].title, "Visita sintética");
  await page.getByLabel("Duração (s)").fill("1");
  await page.getByLabel("Transição").selectOption("smooth");
  await button("Salvar cena").click();
  const preplay = await camera();
  await page.getByLabel("Apresentação limpa").check();
  const playStarted = await markTime();
  await button("Reproduzir apresentação").click();
  const playback = page.getByRole("region", { name: "Reprodução da apresentação" });
  await playback.waitFor();
  await button("Pausar").click();
  await page.waitForTimeout(1100);
  timings.transition = summarize(await framesSince(playStarted));
  await playback.getByRole("heading", { name: "Visita sintética" }).waitFor();
  await button("Próxima").click();
  await playback.getByRole("heading", { name: "Cena 1" }).waitFor();
  await shot("04-apresentar");
  await audit(page, "apresentar");
  await button("Encerrar apresentação").click();
  await page.waitForFunction((position) => JSON.stringify(window.framesAKG.at(-1).pose.position) === JSON.stringify(position), preplay.position);
  const json = page.waitForEvent("download");
  await button("Exportar estado JSON").click();
  const downloaded = await json;
  const backup = await readFile(await downloaded.path(), "utf8");
  assert.doesNotMatch(backup, /<svg/);
  assert.equal(JSON.parse(backup).measurements[0].name, "Vão de ensaio");

  const persistStart = performance.now();
  await page.reload();
  [x, y] = await loadFixture();
  await page.locator('[data-markup="review"]').first().waitFor();
  assert.equal((await stored()).presentation.length, 2);
  timings.reloadModelAndOverlaysMs = performance.now() - persistStart;
  await button("Projetos locais").click();
  const library = page.getByRole("dialog", { name: "Projetos locais" });
  await library.getByRole("button", { name: "Preparar projeto", exact: true }).click();
  await library.getByRole("button", { name: "Remover cache", exact: true }).first().click();
  assert.equal((await stored()).markups.length, 4);
  await page.keyboard.press("Escape");
  await button("Anotações").click();
  const importer = panel.locator('input[type=file]');
  await importer.setInputFiles({ name: "estado.json", mimeType: "application/json", buffer: Buffer.from(backup) });
  await panel.getByText("Registros importados.", { exact: true }).waitFor();
  const invalid = JSON.parse(backup);
  invalid.version = 99;
  await importer.setInputFiles({ name: "invalido.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(invalid)) });
  await panel.getByText("Formato ou versão do estado editável incompatível.", { exact: true }).waitFor();
  assert.equal((await stored()).markups.length, 4);

  const renderBench = [];
  const base = JSON.parse(backup);
  for (const count of [10, 100, 1000]) {
    const markups = Array.from({ length: count }, (_, i) => {
      const template = base.markups[2];
      return { ...template, id: "benchmark-" + i, title: "Nota " + i };
    });
    const state = JSON.stringify({ ...base, markups, measurements: [], presentation: [] });
    const before = performance.now();
    const beforeFrame = await markTime();
    await importer.setInputFiles({ name: "bench.json", mimeType: "application/json", buffer: Buffer.from(state) });
    await page.waitForFunction((id) => {
      const key = Object.keys(localStorage).find((k) => k.startsWith("akg:editable:v1:"));
      return key && JSON.parse(localStorage.getItem(key)).markups.some((m) => m.id === id);
    }, "benchmark-" + (count - 1));
    await page.waitForFunction((since) => window.framesAKG.some((frame) => frame.at > since), beforeFrame);
    const frames = await framesSince(beforeFrame);
    renderBench.push({ count, encodedBytes: Buffer.byteLength(state), importAndPaintMs: performance.now() - before,
      svgNodes: await page.locator(".gg-inspection-overlay svg *").count(),
      firstFrameMs: frames[0].at - beforeFrame, draws: frames.at(-1).render.draws,
      geometries: frames.at(-1).render.geometries, textures: frames.at(-1).render.textures,
      heapBytes: await page.evaluate(() => performance.memory?.usedJSHeapSize ?? null) });
  }
  await context.close();

  const tablet = await browser.newContext({ hasTouch: true, viewport: { width: 1024, height: 768 }, colorScheme: "dark" });
  await tablet.addInitScript(() => {
    window.addEventListener("geogen-camera-frame", ({ detail }) => { window.tabletPoseAKG = detail.pose; });
  });
  const touch = await tablet.newPage();
  touch.on("pageerror", (error) => errors.push(error.message));
  await touch.goto(origin + "/viewer/");
  await touch.locator('input[type=file][accept*=".skp"]').first().setInputFiles(fixture);
  await touch.waitForFunction(() => Boolean(window.tabletPoseAKG));
  await touch.getByRole("button", { name: "Walk livre", exact: true }).tap();
  await touch.getByRole("region", { name: "Walk livre", exact: true }).waitFor();
  const tabletStart = await touch.evaluate(() => window.tabletPoseAKG.position);
  await touch.getByRole("button", { name: "Avançar", exact: true }).tap();
  await touch.waitForFunction((before) => JSON.stringify(window.tabletPoseAKG?.position) !== JSON.stringify(before), tabletStart);
  await touch.screenshot({ path: join(out, "05-tablet-walk.png") });
  await audit(touch, "walk-tablet");
  await touch.getByRole("button", { name: "Restaurar vista anterior", exact: true }).tap();
  await touch.locator(".akg-precision-tab").tap();
  await touch.locator(".akg-precision-inline").waitFor();
  const overflow = await touch.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.equal(overflow, 0);
  await tablet.close();

  assert.deepEqual(errors, []);
  assert.deepEqual(external, []);
  const report = { timings, renderBench, errors, external, audits };
  await writeFile(join(out, "report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  assert.deepEqual(Object.values(audits).flat(), []);
} catch (error) {
  console.error(JSON.stringify({ errors, external }, null, 2));
  for (const context of browser?.contexts() ?? []) {
    for (const [i, page] of context.pages().entries()) {
      await page.screenshot({ path: join(out, "falha-" + i + ".png") }).catch(() => {});
      const text = await page.locator("body").ariaSnapshot({ timeout: 2000 }).catch(() => "");
      await writeFile(join(out, "falha-" + i + ".txt"), text);
    }
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill();
}
