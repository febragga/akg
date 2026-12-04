import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, firefox, webkit } from "playwright";
import AxeBuilder from "@axe-core/playwright";
import createRhino from "rhino3dm";
import { createRhinoFixture } from "./rhino-fixture.mjs";
import { createIfcFixture } from "./ifc-fixture.mjs";
import { createSketchUpFixture } from "./sketchup-fixture.mjs";

const app = fileURLToPath(new URL("../", import.meta.url));
const output = join(app, "test-results", "v013");
const port = process.env.GEOGEN_V013_PORT ?? "3470";
const origin = process.env.GEOGEN_V013_ORIGIN ?? "http://127.0.0.1:" + port;
const engine = process.env.GEOGEN_V013_ENGINE ?? "chromium";
const channel = process.env.PLAYWRIGHT_CHANNEL ?? "chrome";
const server = process.env.GEOGEN_V013_ORIGIN ? null : spawn(process.execPath,
  [join(app, "node_modules/next/dist/bin/next"), "start", "-H", "127.0.0.1", "-p", port], { cwd: app, stdio: "inherit" });
const fixture = (name, options) => ({ name, mimeType: "application/octet-stream", buffer: Buffer.from(createSketchUpFixture(options)) });
const cases = [
  ["desktop", 1440, 900, false], ["tablet-portrait", 768, 1024, true],
  ["tablet-landscape", 1024, 768, true], ["phone", 375, 812, true],
];
const external = new Set();
const results = [];
let browser;

try {
  await mkdir(output, { recursive: true });
  let ready = false;
  for (let attempt = 0; attempt < 100 && !ready; attempt++) {
    ready = await fetch(origin).then((response) => response.ok).catch(() => false);
    if (!ready) await new Promise((resolve) => setTimeout(resolve, 150));
  }
  assert.ok(ready, "Servidor indisponível");
  browser = await { chromium, firefox, webkit }[engine].launch(engine === "chromium" ?
    { channel, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] } : {});
  for (const [label, width, height, touch] of cases) {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, reducedMotion: "reduce", acceptDownloads: true });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const requests = [], errors = [], csp = [];
    const result = { label, width, height, touch, requests, errors, csp };
    results.push(result);
    context.on("request", (request) => {
      const url = request.url();
      if (!/^https?:/.test(url)) return;
      if (!url.startsWith(origin + "/")) external.add(url);
      if (url.includes("/_akg/")) requests.push(url.slice(origin.length));
    });
    page.on("pageerror", ({ message }) => errors.push(message));
    page.on("console", (entry) => {
      if (entry.type() === "error" && /Content Security Policy|Refused to/.test(entry.text())) csp.push(entry.text());
    });
    await page.addInitScript(() => document.addEventListener("geogen-camera-frame", ({ detail }) => {
      if (document.querySelector(".gg-topbar__title")?.textContent !== window.__modelTarget) return;
      window.__modelFrame ??= performance.now() - window.__modelStart;
      window.__modelCamera = detail.camera;
    }));
    const navigation = await page.goto(origin + "/viewer/", { waitUntil: "networkidle" });
    const strict = process.env.GEOGEN_V013_CSP === "1";
    if (strict) {
      const policy = navigation.headers()["content-security-policy"];
      assert.ok(policy.includes("worker-src 'self'") && !policy.includes("'unsafe-eval'"));
    }
    const picker = page.locator('input[type="file"][accept*=".skp"]').first();
    const title = (name) => page.locator(".gg-topbar__title").filter({ hasText: name }).waitFor();
    const tools = page.locator(".gg-v05-tools");
    const workspace = page.getByRole("combobox", { name: "Workspace" });
    await picker.waitFor({ state: "attached" });
    result.initialJs = await page.evaluate(() => performance.getEntriesByType("resource")
      .filter(({ name }) => name.includes("/_next/static/chunks/") && name.endsWith(".js"))
      .reduce((sum, entry) => sum + entry.decodedBodySize, 0));
    if (label === "desktop") {
      await picker.setInputFiles(join(app, "public", "demos", "estrutura.glb"));
      await title("estrutura.glb");
      assert.deepEqual(requests, []);
      const rhino = await createRhinoFixture(await createRhino());
      await picker.setInputFiles({ name: "transição.3dm", mimeType: "application/octet-stream", buffer: Buffer.from(rhino.bytes) });
      await title("transição.3dm");
      assert.equal(page.workers().length, 0);
      await picker.setInputFiles({ name: "transição.ifc", mimeType: "application/octet-stream",
        buffer: Buffer.from(createIfcFixture({ details: true })) });
      await title("transição.ifc");
      const structure = page.getByRole("button", { name: "Alternar painel de estrutura" });
      if (await structure.getAttribute("aria-pressed") !== "true") await structure.click();
      await page.getByRole("tab", { name: "Classes", exact: true }).click();
      await page.locator(".gg-tree-label").filter({ hasText: /^IfcWall$/ }).first().click();
      const properties = page.getByRole("button", { name: "Alternar painel de propriedades" });
      if (await properties.getAttribute("aria-pressed") !== "true") await properties.click();
      await page.getByRole("heading", { name: "BIM Inspector" }).waitFor();
      assert.equal(page.workers().length, 0);
      result.priorFormats = true;
    }
    const runtimeStart = requests.length;
    const model = fixture("projeto.skp", { container: "vff" });
    await page.evaluate((name) => { window.__modelTarget = name; window.__modelStart = performance.now(); }, model.name);
    await picker.setInputFiles(model);
    await title(model.name);
    await page.waitForFunction(() => Number.isFinite(window.__modelFrame));
    result.firstFrameMs = Math.round(await page.evaluate(() => window.__modelFrame));
    await page.getByText("Experimental", { exact: true }).waitFor();
    assert.ok(requests.some((url) => url === "/_akg/skp-1.8.0/worker.js"));
    assert.ok(requests.slice(runtimeStart).every((url) => url.includes("/skp-1.8.0/")));
    assert.equal(page.workers().length, 0);
    assert.ok(!(await workspace.locator("option").allTextContents()).includes("Montagem"));
    await tools.getByRole("button", { name: "Exibição", exact: true }).click();
    await page.getByRole("checkbox", { name: "Diagnóstico", exact: true }).check();
    await page.getByText("Compatibilidade SketchUp", { exact: true }).click();
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Exportar diagnóstico SKP" }).click();
    const report = JSON.parse(await readFile(await (await download).path(), "utf8"));
    assert.equal(report.counts.faces, 4);
    assert.equal(report.counts.occurrences, 4);
    assert.equal(report.counts.holes, 1);
    assert.equal(report.source.metersPerUnit, 0.0254);
    assert.equal(report.source.sha256.length, 64);
    assert.equal(report.complexity.textures, 1);
    result.geometry = report.counts;
    result.timings = report.diagnostics.timing;
    const profile = page.locator("select").filter({ has: page.locator('option[value="auto"]') }).first();
    for (const quality of ["performance", "high", "balanced", "auto"]) await profile.selectOption(quality);
    await page.keyboard.press("Escape");

    await workspace.selectOption("quantities");
    await page.getByRole("region", { name: "Quantitativos SketchUp" }).getByText("Painel", { exact: true }).waitFor();
    await workspace.selectOption("explore");

    if (label === "desktop") {
      const structure = page.getByRole("button", { name: "Alternar painel de estrutura" });
      if (await structure.getAttribute("aria-pressed") !== "true") await structure.click();
      await page.getByRole("tab", { name: "Tags", exact: true }).click();
      await page.getByRole("button", { name: "Importada do CAD" }).click();
      const tag = page.getByRole("treeitem").filter({ has: page.locator(".gg-tree-label").getByText("Exterior", { exact: true }) }).first();
      await tag.waitFor();
      await tag.getByRole("button", { name: "Ocultar Exterior", exact: true }).click();
      await tag.getByRole("button", { name: "Mostrar Exterior", exact: true }).click();
      result.tagVisibility = true;
      await page.getByRole("tab", { name: "Componentes", exact: true }).click();
      const component = page.locator(".gg-tree-label").filter({ hasText: /^Painel 1$/ }).first();
      if (!(await component.isVisible())) {
        const modelRow = page.locator(".gg-tree-row").filter({ hasText: /^Modelo$/ }).first();
        const toggle = modelRow.getByRole("button").first();
        if (await toggle.isVisible()) await toggle.click();
      }
      await component.click();
      const properties = page.getByRole("button", { name: "Alternar painel de propriedades" });
      if (await properties.getAttribute("aria-pressed") !== "true") await properties.click();
      const inspector = page.locator('[aria-label="Propriedades SketchUp"]');
      await inspector.getByRole("heading", { name: "Painel 1" }).waitFor();
      await inspector.getByText("Materiais frontais", { exact: true }).waitFor();
      await inspector.getByRole("button", { name: "Isolar seleção" }).click();
      result.selection = true;
      await tools.getByRole("button", { name: "Vistas", exact: true }).click();
      await page.getByLabel("Cenas do SketchUp").selectOption({ label: "Planta" });
      await page.getByLabel("Nome", { exact: true }).fill("Vista de conferência");
      await page.getByRole("button", { name: "Salvar", exact: true }).click();
      await page.getByRole("option", { name: "Vista de conferência" }).waitFor({ state: "attached" });
      result.sceneAndLocalView = true;
      await page.keyboard.press("Escape");
      await workspace.selectOption("inspect");
      await tools.getByRole("button", { name: "Inspeção espacial", exact: true }).click();
      await page.getByRole("button", { name: "Cortes", exact: true }).click();
      const cut = page.getByRole("checkbox", { name: "Ativar corte Z", exact: true });
      await cut.check();
      await cut.uncheck();
      result.section = true;
      await page.getByRole("button", { name: "Medir", exact: true }).click();
      await tools.getByRole("button", { name: "Inspeção espacial", exact: true }).click();
      const viewport = page.getByTestId("viewport-panel");
      await viewport.getByText("Toque ou clique no primeiro ponto.", { exact: true }).waitFor();
      const points = await page.evaluate(() => {
        const camera = window.__modelCamera;
        const rect = document.querySelector(".gg-viewport canvas").getBoundingClientRect();
        // Sample the slab on both sides of the 40-inch opening.
        return [[0.49, 0, -0.508], [1.54, 0, -0.508]].map(([x, y, z]) => {
          const p = camera.position.clone().set(x, y, z).project(camera);
          return [rect.left + (p.x + 1) * rect.width / 2, rect.top + (1 - p.y) * rect.height / 2];
        });
      });
      await page.keyboard.down("Shift");
      await page.mouse.click(...points[0]);
      await viewport.getByText("Confirme o segundo ponto.", { exact: true }).waitFor();
      await page.mouse.click(...points[1]);
      await page.keyboard.up("Shift");
      await tools.getByRole("button", { name: "Inspeção espacial", exact: true }).click();
      const record = page.locator(".gg-inspection-record").first();
      await record.waitFor();
      result.measurement = await record.locator("summary strong").innerText();
      assert.match(result.measurement, /^1,0[4-6] m$/);
      await page.keyboard.press("Escape");
      await workspace.selectOption("explore");
      const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      result.axe = axe.violations.map(({ id, nodes }) => [id, nodes.length]);
      await page.screenshot({ path: join(output, "sketchup-" + channel + (strict ? "-static" : "") + ".png") });

      let release;
      const stalled = new Promise((resolve) => { release = resolve; });
      await context.route("**/skp-1.8.0/worker.js", async (route) => { await stalled; await route.abort().catch(() => {}); });
      await picker.setInputFiles(fixture("cancelado.skp"));
      await page.getByRole("button", { name: "Cancelar carregamento" }).click();
      await title(model.name);
      release();
      await context.unroute("**/skp-1.8.0/worker.js");
      await picker.setInputFiles({ ...model, name: "inválido.skp", buffer: Buffer.from("skp inválido") });
      await page.getByRole("alert").filter({ hasText: "cabeçalho SketchUp inválido" }).waitFor();
      await title(model.name);
      const native = join(app, "test-results", "v013", "corpus", "native-2017.skp");
      const hasNative = await access(native).then(() => true).catch(() => false);
      await picker.setInputFiles(hasNative ? native : fixture("classico.skp"));
      await title(hasNative ? "native-2017.skp" : "classico.skp");
      result.nativeClassic = hasNative;
      await picker.setInputFiles(join(app, "public", "demos", "estrutura.glb"));
      await title("estrutura.glb");
      assert.equal(page.workers().length, 0);
      await picker.setInputFiles(fixture("reaberto.skp", { container: "vff" }));
      await title("reaberto.skp");
      assert.equal(page.workers().length, 0);
      result.recovery = true;
    }
    if (!strict) {
      const resourceBytes = await page.evaluate(() => fetch("/_akg/skp-1.8.0/worker.js").then((response) => response.arrayBuffer()).then((bytes) => bytes.byteLength));
      assert.ok(resourceBytes > 0);
      await context.setOffline(true);
      await picker.setInputFiles(fixture("offline.skp", { container: "vff" }));
      const offlineTitle = page.locator(".gg-topbar__title").filter({ hasText: "offline.skp" });
      const offlineFailure = page.getByRole("alert").filter({ hasText: "O leitor SketchUp local não pôde ser iniciado." });
      await offlineTitle.or(offlineFailure).waitFor();
      result.offlineWithWarmCache = await offlineTitle.isVisible();
      if (!result.offlineWithWarmCache) await title(label === "desktop" ? "reaberto.skp" : model.name);
      await context.setOffline(false);
    }
    await context.close();
    assert.deepEqual(errors, []);
    assert.deepEqual(csp, []);
  }
  assert.deepEqual([...external], []);
} finally {
  await writeFile(join(output, "browser-" + engine + "-" + channel + (process.env.GEOGEN_V013_CSP ? "-static" : "") + ".json"),
    JSON.stringify({ results, external: [...external] }, null, 2) + "\n");
  await browser?.close();
  server?.kill();
}
