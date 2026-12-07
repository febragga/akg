import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";
import createRhino from "rhino3dm";
import { createIfcFixture } from "./ifc-fixture.mjs";
import { createRhinoFixture } from "./rhino-fixture.mjs";

const app = fileURLToPath(new URL("../", import.meta.url));
const output = join(app, "test-results", "v012");
const port = process.env.GEOGEN_V012_PORT ?? "3420";
const origin = process.env.GEOGEN_V012_ORIGIN ?? "http://127.0.0.1:" + port;
const server = process.env.GEOGEN_V012_ORIGIN ? null : spawn(process.execPath,
  [join(app, "node_modules/next/dist/bin/next"), "start", "-H", "127.0.0.1", "-p", port], { cwd: app, stdio: "inherit" });
const fixture = { name: "teste-openbim.ifc", mimeType: "application/octet-stream", buffer: Buffer.from(createIfcFixture({ details: true })) };
const older = { ...fixture, name: "teste-ifc2x3.ifc", buffer: Buffer.from(createIfcFixture({ schema: "IFC2X3", unit: "mm" })) };
const rows = [], external = new Set(), failed = [];
let browser;

async function modelName(page, name) {
  await page.locator(".gg-topbar__title").filter({ hasText: name }).waitFor({ timeout: 20000 });
}

async function diagnostic(page) {
  await page.locator(".gg-v05-tools button").filter({ hasText: "Exibição" }).click();
  await page.getByRole("checkbox", { name: "Diagnóstico", exact: true }).check();
  await page.getByText("Compatibilidade IFC", { exact: true }).click();
  await page.getByRole("button", { name: "Exportar diagnóstico IFC" }).waitFor();
}

try {
  await mkdir(output, { recursive: true });
  let ready = false;
  for (let i = 0; i < 100 && !ready; i++) {
    ready = await fetch(origin).then((response) => response.ok).catch(() => false);
    if (!ready) await new Promise((resolve) => setTimeout(resolve, 150));
  }
  assert.ok(ready, "Servidor indisponível");
  browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL ?? "chrome",
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  for (const [label, width, height, touch] of [
    ["desktop", 1440, 900, false], ["tablet-portrait", 768, 1024, true],
    ["tablet-landscape", 1024, 768, true], ["phone", 375, 812, true],
  ]) {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, reducedMotion: "reduce", acceptDownloads: true });
    const result = { label, width, height, workers: 0, wasm: [], drawMs: null, violations: [] };
    try {
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", ({ message }) => errors.push(message));
      page.on("worker", () => { result.workers++; });
      context.on("request", (request) => {
        const url = request.url();
        if (/^https?:/.test(url) && !url.startsWith(origin + "/")) external.add(url);
      });
      context.on("response", (response) => {
        if (response.url().endsWith(".wasm") && response.ok()) result.wasm.push([response.url().split("/").at(-1), response.headers()["content-type"]]);
      });
      await page.addInitScript(() => document.addEventListener("geogen-camera-frame", ({ detail }) => {
        const title = document.querySelector(".gg-topbar__title")?.textContent;
        if (title !== "teste-openbim.ifc" || !window.__ifcStart) return;
        window.__ifcFrame ??= performance.now() - window.__ifcStart;
        window.__ifcCamera = detail.camera;
      }));
      const navigation = await page.goto(origin + "/viewer/", { waitUntil: "networkidle" });
      if (process.env.GEOGEN_V012_CSP === "1") {
        const policy = navigation.headers()["content-security-policy"];
        assert.ok(policy.includes("'wasm-unsafe-eval'") && !policy.includes("'unsafe-eval'"));
        result.strictScriptCsp = true;
      }
      const picker = page.locator('input[type="file"][accept*=".ifc"]').first();
      await picker.waitFor({ state: "attached" });
      if (label === "desktop") {
        result.initialJs = await page.evaluate(() => {
          const entries = performance.getEntriesByType("resource").filter(({ name }) => name.includes("/_next/static/chunks/") && name.endsWith(".js"));
          return { chunks: entries.length, decodedBytes: entries.reduce((total, entry) => total + entry.decodedBodySize, 0) };
        });
        await picker.setInputFiles(join(app, "public", "demos", "estrutura.glb"));
        await modelName(page, "estrutura.glb");
        assert.deepEqual(result.wasm, []);
        await picker.setInputFiles(["contrato-exemplo.glb", "contrato-exemplo.manifest.json"].map((file) => join(app, "public", "demos", file)));
        await modelName(page, "Fixture de Contrato Rhino/GeoGen v1");
        assert.ok((await page.getByRole("combobox", { name: "Workspace" }).locator("option").allTextContents()).includes("Montagem"));
        assert.deepEqual(result.wasm, []);
        result.geogenManifest = true;
      }
      await page.evaluate(() => { window.__ifcStart = performance.now(); });
      await picker.setInputFiles(fixture);
      await modelName(page, fixture.name);
      await page.waitForFunction(() => Number.isFinite(window.__ifcFrame), { timeout: 18000 });
      if (process.env.GEOGEN_V012_CSP === "1") {
        const workerPolicy = await page.evaluate(async () => (await fetch("/_akg/ifc-0.0.81/worker.js")).headers.get("Content-Security-Policy"));
        assert.ok(workerPolicy.includes("'wasm-unsafe-eval'") && !workerPolicy.includes("'unsafe-eval'"));
      }
      result.drawMs = Math.round(await page.evaluate(() => window.__ifcFrame));
      assert.deepEqual(result.wasm, [["web-ifc.wasm", "application/wasm"]]);
      const workspace = page.getByRole("combobox", { name: "Workspace" });
      assert.ok(!(await workspace.locator("option").allTextContents()).includes("Montagem"));
      await diagnostic(page);
      const download = page.waitForEvent("download");
      await page.getByRole("button", { name: "Exportar diagnóstico IFC" }).click();
      const report = JSON.parse(await readFile(await (await download).path(), "utf8"));
      assert.equal(report.source.schema, "IFC4");
      assert.equal(report.source.crs, "EPSG:31983");
      assert.equal(report.counts.quantitySets, 1);
      assert.equal(report.counts.rendered, 1);
      assert.ok(report.source.sha256?.length === 64);
      const profile = page.locator('select').filter({ has: page.locator('option[value="auto"]') }).first();
      for (const quality of ["performance", "high", "balanced", "auto"]) await profile.selectOption(quality);
      await page.keyboard.press("Escape");
      if (label === "desktop") {
        const structure = page.getByRole("button", { name: "Alternar painel de estrutura" });
        if (await structure.getAttribute("aria-pressed") !== "true") await structure.click();
        await page.getByRole("tab", { name: "Classes", exact: true }).click();
        await page.locator(".gg-tree-label").filter({ hasText: /^IfcWall$/ }).waitFor({ state: "visible" });
        await page.getByText("Filtros BIM", { exact: true }).click();
        await page.getByRole("combobox", { name: "Classe IFC" }).selectOption("IfcWall");
        await page.getByRole("combobox", { name: "Pavimento" }).selectOption("4");
        await page.getByLabel("Nome ou Pset.Propriedade").fill("Pset_WallCommon.IsExternal");
        await page.getByRole("combobox", { name: "Regra da propriedade" }).selectOption("equals");
        await page.getByLabel("Valor da propriedade").fill("true");
        await page.getByRole("button", { name: "Selecionar resultados" }).click();
        const properties = page.getByRole("button", { name: "Alternar painel de propriedades" });
        if (await properties.getAttribute("aria-pressed") !== "true") await properties.click();
        const inspector = page.locator(".gg-bim-inspector");
        await inspector.getByRole("heading", { name: "BIM Inspector" }).waitFor();
        await inspector.getByText("Pset_WallCommon · Ocorrência", { exact: true }).click();
        await inspector.getByText("Verdadeiro", { exact: true }).waitFor();
        await inspector.getByText(/Quantity Sets declarados/).click();
        await inspector.getByText("Qto_WallBaseQuantities · Ocorrência", { exact: true }).click();
        await inspector.locator("dt").getByText("GrossVolume", { exact: true }).waitFor();
        await page.getByText("Visualização BIM", { exact: true }).click();
        const theme = page.getByRole("combobox", { name: "Cores temáticas" });
        for (const choice of ["classe", "pavimento", "tipo", "material"]) {
          await theme.selectOption(choice);
          await page.getByRole("list", { name: "Legenda de cores BIM" }).waitFor();
        }
        await theme.selectOption("original");
        await page.getByText(/^Filtros BIM/).first().click();
        await page.getByText("Visualização BIM", { exact: true }).click();
        await page.screenshot({ path: join(output, "desktop-bim.png") });
        await workspace.selectOption("quantities");
        const quantities = page.getByRole("region", { name: "Quantitativos BIM" });
        await quantities.getByText(/NetVolume/).waitFor();
        const csv = page.waitForEvent("download");
        await quantities.getByRole("button", { name: "Exportar CSV BIM" }).click();
        const csvText = await readFile(await (await csv).path(), "utf8");
        assert.match(csvText, /"NetVolume";"1.3";"m³"/);
        await workspace.selectOption("inspect");
        const inspect = page.getByRole("group", { name: "Inspeção espacial", exact: true });
        await inspect.getByRole("button", { name: "Cortes", exact: true }).click();
        const cut = page.getByRole("checkbox", { name: "Ativar corte Z", exact: true });
        await cut.check();
        await cut.uncheck();
        await page.keyboard.press("Escape");
        await page.getByRole("button", { name: "Escolher modo de medição", exact: true }).click();
        await page.getByRole("button", { name: "Distância", exact: true }).click();
        await page.getByTestId("viewport-panel").getByText("Toque ou clique no primeiro ponto.", { exact: true }).waitFor();
        const coordinates = await page.evaluate(() => {
          const canvas = document.querySelector(".gg-viewport canvas");
          const camera = window.__ifcCamera;
          const area = canvas.getBoundingClientRect();
          return [[-0.65, 1.13, 0.1], [0.62, 1.19, 0.1]].map(([x, y, z]) => {
            const position = camera.position.clone().set(x, y, z).project(camera);
            return [area.left + (position.x + 1) * area.width / 2, area.top + (1 - position.y) * area.height / 2];
          });
        });
        await page.keyboard.down("Shift");
        await page.mouse.click(...coordinates[0]);
        await page.getByTestId("viewport-panel").getByText("Confirme o segundo ponto.", { exact: true }).waitFor({ timeout: 6000 });
        await page.mouse.click(...coordinates[1]);
        await page.keyboard.up("Shift");
        await page.keyboard.press("Escape");
        const inspectorToggle = page.getByRole("button", { name: "Alternar painel de propriedades" });
        if (await inspectorToggle.getAttribute("aria-pressed") !== "true") await inspectorToggle.click();
        await page.getByRole("tab", { name: /^Medições/ }).click();
        const measurements = page.getByRole("region", { name: "Registros de medição" });
        await measurements.getByText(/Medições convencionais/).waitFor();
        const value = await measurements.locator(".akg-measure-card__value").first().innerText();
        assert.match(value, /\d/);
        await page.keyboard.press("Escape");
        result.measurement = true;
        await workspace.selectOption("explore");

        const countIfc = result.wasm.length;
        let release;
        const wait = new Promise((resolve) => { release = resolve; });
        await context.route("**/web-ifc.wasm", async (route) => { await wait; await route.abort().catch(() => {}); });
        await picker.setInputFiles(older);
        await page.getByRole("button", { name: "Cancelar carregamento" }).click();
        await modelName(page, fixture.name);
        release();
        await context.unroute("**/web-ifc.wasm");
        await picker.setInputFiles({ ...fixture, name: "invalido.ifc", buffer: Buffer.from("ISO-10303-21;") });
        await page.getByRole("alert").filter({ hasText: "cabeçalho STEP inválido" }).waitFor();
        await modelName(page, fixture.name);
        const rhino = await createRhinoFixture(await createRhino());
        await picker.setInputFiles({ name: "troca.3dm", mimeType: "application/octet-stream", buffer: Buffer.from(rhino.bytes) });
        await modelName(page, "troca.3dm");
        assert.equal(result.wasm.filter(([name]) => name === "web-ifc.wasm").length, countIfc);
        if (process.env.GEOGEN_V012_NATIVE === "1") {
          await picker.setInputFiles(join(output, "corpus", "4-opening.ifc"));
          await modelName(page, "4-opening.ifc");
          await diagnostic(page);
          const file = page.waitForEvent("download");
          await page.getByRole("button", { name: "Exportar diagnóstico IFC" }).click();
          const publicReport = JSON.parse(await readFile(await (await file).path(), "utf8"));
          assert.equal(publicReport.counts.rendered, 2);
          assert.deepEqual(publicReport.failedProducts, []);
          result.publicIfc = true;
          await page.keyboard.press("Escape");
        }
        await picker.setInputFiles(older);
        await modelName(page, older.name);
        await diagnostic(page);
        await page.getByText("IFC2X3", { exact: true }).waitFor();
        await page.keyboard.press("Escape");
        await context.setOffline(true);
        const offline = { ...older, name: "offline.ifc" };
        await picker.setInputFiles(offline);
        result.warmOffline = await Promise.race([
          modelName(page, offline.name).then(() => true, () => false),
          page.getByRole("alert").filter({ hasText: "interpretador IFC local" }).waitFor({ timeout: 8000 }).then(() => false, () => false),
        ]);
        if (!result.warmOffline) await modelName(page, older.name);
        await context.setOffline(false);
      }
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
      const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
      result.violations = axe.violations.map(({ id, nodes }) => ({ id, nodes: nodes.map(({ target }) => target) }));
      assert.deepEqual(errors, []);
      await page.screenshot({ path: join(output, label + ".png") });
      rows.push(result);
    } catch (error) {
      failed.push({ label, message: String(error), metrics: result });
      throw error;
    } finally { await context.close(); }
  }
  assert.deepEqual([...external], []);
  console.log(JSON.stringify({ rows, external: [...external], failed }, null, 2));
} finally {
  await writeFile(join(output, "smoke.json"), JSON.stringify({ rows, external: [...external], failed }, null, 2) + "\n");
  await browser?.close();
  server?.kill();
}
