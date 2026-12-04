import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";
import createRhino from "rhino3dm";
import { createRhinoFixture } from "./rhino-fixture.mjs";

const app = fileURLToPath(new URL("../", import.meta.url));
const output = join(app, "test-results", "v011");
const port = process.env.GEOGEN_V011_PORT ?? "3412";
const origin = process.env.GEOGEN_V011_ORIGIN ?? `http://127.0.0.1:${port}`;
const server = process.env.GEOGEN_V011_ORIGIN ? null : spawn(process.execPath,
  [join(app, "node_modules/next/dist/bin/next"), "start", "-H", "127.0.0.1", "-p", port],
  { cwd: app, stdio: "inherit" });
const rhino = await createRhino();
const fixture = await createRhinoFixture(rhino);
const localModel = { name: "local-synthetic.3dm", mimeType: "model/vnd.rhino", buffer: Buffer.from(fixture.bytes) };
const external = new Set();
const rows = [];
const failed = [];
let browser;

async function fixtureName(page, expected) {
  await page.locator(".gg-topbar__title").filter({ hasText: expected }).waitFor({ timeout: 20000 });
}

try {
  await mkdir(output, { recursive: true });
  let ready = false;
  for (let i = 0; i < 100 && !ready; i++) {
    ready = await fetch(origin).then((r) => r.ok).catch(() => false);
    if (!ready) await new Promise((resolve) => setTimeout(resolve, 200));
  }
  assert.ok(ready, "Servidor indisponível");
  browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL ?? "chrome",
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  for (const [label, width, height, touch, colorScheme] of [
    ["desktop", 1440, 900, false, "light"], ["tablet-portrait", 768, 1024, true, "dark"],
    ["tablet-landscape", 1024, 768, true, "light"], ["phone", 375, 812, true, "dark"],
  ]) {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, colorScheme, reducedMotion: "reduce", acceptDownloads: true });
    const metrics = { label, width, height, workers: 0, wasm: 0, wasmMime: null, drawMs: null, warmOffline: null };
    try {
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      context.on("request", (request) => {
        const url = request.url();
        if (/^https?:/.test(url) && !url.startsWith(origin + "/")) external.add(url);
      });
      page.on("worker", () => { metrics.workers++; });
      context.on("response", (response) => {
        if (response.url().endsWith(".wasm") && response.ok()) {
          metrics.wasm++;
          metrics.wasmMime = response.headers()["content-type"];
        }
      });
      await page.addInitScript(() => document.addEventListener("geogen-camera-frame", (event) => {
        const title = document.querySelector(".gg-topbar__title")?.textContent;
        if (title === "rhino-common-v8.3dm") window.__akgNamedPose = event.detail.pose;
        if (!window.__akgDrawStart || title !== "local-synthetic.3dm") return;
        window.__akgDrawMs ??= performance.now() - window.__akgDrawStart;
        window.__akgCamera = event.detail.camera;
      }));
      await page.goto(origin + "/viewer/");
      const picker = page.locator('input[type="file"][accept*=".3dm"]').first();
      const canvas = page.locator(".gg-viewport canvas").first();
      await picker.waitFor({ state: "attached" });
      if (label === "desktop") {
        const glbPath = join(app, "public", "demos", "estrutura.glb");
        await picker.setInputFiles(glbPath);
        await fixtureName(page, "estrutura.glb");
        assert.equal(metrics.workers, 0);
        assert.equal(metrics.wasm, 0);
        let resume;
        const hold = new Promise((resolve) => { resume = resolve; });
        const routePattern = "**/rhino3dm.wasm";
        await context.route(routePattern, async (route) => { await hold; await route.abort().catch(() => {}); });
        await picker.setInputFiles(localModel);
        await page.getByRole("button", { name: "Cancelar carregamento" }).click();
        await fixtureName(page, "estrutura.glb");
        resume();
        await context.unroute(routePattern);
      }
      await page.evaluate(() => { window.__akgDrawStart = performance.now(); window.__akgDrawMs = undefined; });
      await picker.setInputFiles(localModel);
      await fixtureName(page, localModel.name);
      await canvas.waitFor({ state: "visible" });
      await page.waitForFunction(() => Number.isFinite(window.__akgDrawMs), { timeout: 20000 });
      metrics.drawMs = Math.round(await page.evaluate(() => window.__akgDrawMs));
      assert.ok(metrics.workers > 0);
      assert.ok(metrics.wasm > 0);
      assert.match(metrics.wasmMime, /application\/wasm/);
      const workspaces = await page.getByRole("combobox", { name: "Workspace" }).locator("option").allTextContents();
      assert.ok(workspaces.includes("Explorar"));
      assert.ok(!workspaces.includes("Montagem"));
      await page.locator(".gg-v05-tools button").filter({ hasText: "Exibição" }).click();
      await page.getByRole("checkbox", { name: "Diagnóstico", exact: true }).check();
      const chosen = page.locator('select').filter({ has: page.locator('option[value="auto"]') }).first();
      for (const profile of ["performance", "high", "balanced", "auto"]) await chosen.selectOption(profile);
      await page.getByText("Compatibilidade Rhino", { exact: true }).click();
      await page.getByText("Importação Rhino com limitações", { exact: true }).last().waitFor({ state: "visible" });
      await page.getByText(/Ocorrências no diagnóstico/).click();
      await page.getByRole("listitem").getByRole("button", { name: "Brep sem representação", exact: true }).click();
      const downloaded = page.waitForEvent("download");
      await page.getByRole("button", { name: "Exportar diagnóstico JSON" }).click();
      const report = JSON.parse(await readFile(await (await downloaded).path(), "utf8"));
      assert.ok(report.issues.some(({ guid, reason }) => guid === fixture.brepId && reason === "no-render-mesh"));
      assert.equal(report.source.format, "3dm");
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
      metrics.violations = violations.map(({ id, nodes }) => ({ id, nodes: nodes.map(({ target }) => target) }));
      await page.screenshot({ path: join(output, label + ".png") });
      await page.keyboard.press("Escape");
      if (label === "desktop") {
        const inspect = page.locator(".gg-v05-tools button").filter({ hasText: "Inspeção espacial" });
        await inspect.click();
        await page.getByRole("button", { name: "Cortes", exact: true }).click();
        const cut = page.getByRole("checkbox", { name: "Ativar corte Z", exact: true });
        await cut.check();
        assert.equal(await cut.isChecked(), true);
        await cut.uncheck();
        await page.getByRole("button", { name: "Medir", exact: true }).click();
        await inspect.click();
        await page.getByTestId("viewport-panel").getByText("Toque ou clique no primeiro ponto.", { exact: true }).waitFor();
        const coordinates = await page.evaluate(() => {
          const camera = window.__akgCamera;
          const canvas = document.querySelector(".gg-viewport canvas");
          const area = canvas.getBoundingClientRect();
          return [[0.15, 0, -0.19], [0.75, 0, -0.23]].map(([x, y, z]) => {
            const p = camera.position.clone().set(x, y, z).project(camera);
            return [area.left + (p.x + 1) * area.width / 2, area.top + (1 - p.y) * area.height / 2];
          });
        });
        await page.keyboard.down("Shift");
        await page.mouse.click(...coordinates[0]);
        await page.getByTestId("viewport-panel").getByText("Confirme o segundo ponto.", { exact: true }).waitFor();
        await page.mouse.click(...coordinates[1]);
        await page.keyboard.up("Shift");
        await inspect.click();
        await page.locator(".gg-inspection-record").first().waitFor();
        metrics.measurements = await page.locator(".gg-inspection-record").count();
        await page.keyboard.press("Escape");
      }
      await picker.setInputFiles({ ...localModel, name: "invalid.3dm", buffer: Buffer.alloc(64) });
      await page.getByRole("alert").filter({ hasText: "cabeçalho inválido" }).waitFor();
      await fixtureName(page, localModel.name);
      if (label === "desktop") {
        if (process.env.GEOGEN_V011_NATIVE === "1") {
          const native = "rhino-common-v8.3dm";
          await picker.setInputFiles(join(output, "rhino8", native));
          await fixtureName(page, native);
          const views = page.getByRole("button", { name: "Vistas", exact: true });
          await views.click();
          const imported = page.getByRole("combobox", { name: "Vistas importadas do Rhino" });
          await imported.selectOption("rhino-view-0");
          await page.waitForFunction(() => window.__akgNamedPose?.position?.every((v, i) => Math.abs(v - [4.3, 2.5, 3.7][i]) < 0.0001));
          await page.keyboard.press("Escape");
          const diagnostic = page.locator(".gg-v05-tools button").filter({ hasText: "Exibição" });
          await diagnostic.click();
          await page.getByRole("checkbox", { name: "Diagnóstico", exact: true }).check();
          await page.getByText("Compatibilidade Rhino", { exact: true }).click();
          await page.getByText("Importação Rhino com limitações", { exact: true }).last().waitFor({ state: "visible" });
          const download = page.waitForEvent("download");
          await page.getByRole("button", { name: "Exportar diagnóstico JSON" }).click();
          const nativeReport = JSON.parse(await readFile(await (await download).path(), "utf8"));
          assert.equal(nativeReport.complexity.textures, 1);
          assert.ok(!nativeReport.warnings.some((warning) => warning.includes("decodificada")));
          metrics.nativeRhino = { namedView: true, texture: true };
          await page.keyboard.press("Escape");
        }
        await picker.setInputFiles(join(app, "public", "demos", "estrutura.glb"));
        await fixtureName(page, "estrutura.glb");
        await picker.setInputFiles(localModel);
        await fixtureName(page, localModel.name);
        await context.setOffline(true);
        await picker.setInputFiles({ ...localModel, name: "warm-offline.3dm" });
        metrics.warmOffline = await Promise.race([
          fixtureName(page, "warm-offline.3dm").then(() => true, () => false),
          page.getByRole("alert").first().waitFor({ timeout: 12000 }).then(() => false, () => false),
        ]);
        if (!metrics.warmOffline) await fixtureName(page, localModel.name);
      }
      assert.deepEqual(errors, []);
      rows.push(metrics);
    } catch (error) {
      failed.push({ label, message: String(error) });
      throw error;
    } finally {
      await context.close();
    }
  }
  assert.deepEqual([...external], []);
  console.log(JSON.stringify({ rows, external: [...external], failed }, null, 2));
} finally {
  await writeFile(join(output, "smoke.json"), JSON.stringify({ rows, external: [...external], failed }, null, 2) + "\n").catch(() => {});
  await browser?.close();
  server?.kill();
}
