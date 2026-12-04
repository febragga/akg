import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";

const app = fileURLToPath(new URL("../", import.meta.url));
const output = join(app, "test-results", "v010");
const port = process.env.GEOGEN_V010_PORT ?? "3410";
const origin = process.env.GEOGEN_V010_ORIGIN ?? `http://127.0.0.1:${port}`;
const server = process.env.GEOGEN_V010_ORIGIN ? null : spawn(
  process.execPath, [join(app, "node_modules/next/dist/bin/next"), "start", "-H", "127.0.0.1", "-p", port],
  { cwd: app, stdio: "inherit" },
);

const source = await readFile(join(app, "public/demos/estrutura.glb"));
const jsonLength = source.readUInt32LE(12);
const gltf = JSON.parse(source.subarray(20, 20 + jsonLength).toString("utf8"));
gltf.buffers[0].uri = "data:application/octet-stream;base64," + source.subarray(28 + jsonLength).toString("base64");
const file = { name: "amostra-v010.gltf", mimeType: "model/gltf+json", buffer: Buffer.from(JSON.stringify(gltf)) };

let browser;
const report = { results: [], failures: [] };
try {
  await mkdir(output, { recursive: true });
  let ready = false;
  for (let retry = 0; retry < 100 && !ready; retry++) {
    ready = await fetch(origin).then((response) => response.ok).catch(() => false);
    if (!ready) await new Promise((resolve) => setTimeout(resolve, 200));
  }
  assert.ok(ready, `Site indisponível em ${origin}`);
  browser = await chromium.launch({
    channel: process.env.PLAYWRIGHT_CHANNEL ?? "chrome",
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  for (const [name, width, height, touch, colorScheme] of [
    ["desktop", 1440, 900, false, "light"],
    ["tablet-portrait", 768, 1024, true, "dark"],
    ["tablet-landscape", 1024, 768, true, "light"],
    ["phone", 375, 812, true, "dark"],
  ]) {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, colorScheme, reducedMotion: "reduce" });
    try {
      const page = await context.newPage();
      const errors = [];
      const external = new Set();
      page.on("pageerror", (error) => errors.push(error.message));
      context.on("request", (request) => {
        const url = request.url();
        if (/^https?:/.test(url) && !url.startsWith(origin + "/")) external.add(url);
      });
      await page.goto(origin + "/viewer/");
      const picker = page.locator('input[type="file"][accept*=".gltf"]').first();
      const canvas = page.locator(".gg-viewport canvas").first();
      await picker.waitFor({ state: "attached" });
      const started = performance.now();
      await picker.setInputFiles(file);
      await canvas.waitFor({ state: "visible" });
      await page.locator(".gg-v05-tools").waitFor({ state: "visible" });
      const firstCanvasMs = Math.round(performance.now() - started);
      await page.locator(".gg-v05-tools button").filter({ hasText: "Exibição" }).click();
      await page.getByRole("checkbox", { name: "Diagnóstico", exact: true }).check();
      const chosen = page.locator('select').filter({ has: page.locator('option[value="auto"]') }).first();
      await chosen.selectOption("performance");
      await page.getByText("Formato de origem", { exact: true }).waitFor();
      assert.equal(await page.locator("dt").filter({ hasText: /^Formato de origem$/ }).locator("xpath=following-sibling::dd").first().textContent(), "GLTF");
      await page.getByText("Capacidades do modelo", { exact: true }).click();
      await page.getByText("Sequência de montagem", { exact: true }).waitFor();
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.ok(overflow <= 1, `Overflow em ${name}: ${overflow}px`);
      await page.screenshot({ path: join(output, name + ".png") });
      await page.keyboard.press("Escape");
      const externalGltf = { ...gltf, buffers: [{ ...gltf.buffers[0], uri: "https://example.invalid/blocked.bin" }] };
      await picker.setInputFiles({ ...file, name: "recurso-externo.gltf", buffer: Buffer.from(JSON.stringify(externalGltf)) });
      await page.getByRole("alert").filter({ hasText: "conter todos os buffers" }).waitFor();
      assert.ok(await canvas.isVisible());
      await context.setOffline(true);
      await picker.setInputFiles({ ...file, name: "amostra-offline.gltf" });
      await page.getByText("amostra-offline.gltf", { exact: true }).first().waitFor({ state: "attached" });
      assert.deepEqual(errors, []);
      assert.deepEqual([...external], []);
      report.results.push({ name, width, height, firstCanvasMs, overflow, violations: violations.map(({ id, nodes }) => ({ id, nodes: nodes.map(({ target }) => target) })), offlineOpen: true });
    } catch (error) {
      report.failures.push({ name, message: String(error) });
      throw error;
    } finally {
      await context.close();
    }
  }
  console.log(JSON.stringify(report, null, 2));
} finally {
  await writeFile(join(output, "smoke.json"), JSON.stringify(report, null, 2) + "\n").catch(() => {});
  await browser?.close();
  server?.kill();
}
