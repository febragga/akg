import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { stat, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { chromium } from "playwright";

const app = fileURLToPath(new URL("../", import.meta.url));
const results = join(app, "test-results", "v014");
const file = process.env.GEOGEN_V014_SKP ?? join(results, "10000-occurrences.skp");
await stat(file);
const port = process.env.GEOGEN_V014_RENDER_PORT ?? "3484";
const origin = process.env.GEOGEN_V014_RENDER_ORIGIN ?? "http://127.0.0.1:" + port;
const version = process.env.GEOGEN_V014_RENDER_LABEL ?? "candidate";
const server = process.env.GEOGEN_V014_RENDER_ORIGIN ? null : spawn(process.execPath,
  [join(app, "node_modules/next/dist/bin/next"), "start", "-H", "127.0.0.1", "-p", port], { cwd: app, stdio: "inherit" });
let browser;
const rows = [];
try {
  for (let i = 0; i < 100; i++) {
    if (await fetch(origin).then(({ ok }) => ok).catch(() => false)) break;
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL ?? "chrome",
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  const errors = [];
  page.on("pageerror", ({ message }) => errors.push(message));
  await page.addInitScript(() => {
    let count = 0;
    const methods = ["drawElements", "drawArrays", "drawElementsInstanced", "drawArraysInstanced"];
    for (const name of methods) {
      const proto = WebGL2RenderingContext.prototype;
      const wrap = proto[name];
      proto[name] = function (...args) { count++; return wrap.apply(this, args); };
    }
    window.__sample = [];
    document.addEventListener("geogen-camera-frame", ({ detail }) => {
      window.__sample.push({ now: performance.now(), calls: count, ...detail.render });
      count = 0;
      if (window.__sample.length > 400) window.__sample.shift();
    });
  });
  await page.goto(origin + "/viewer/", { waitUntil: "networkidle" });
  await page.locator('input[type="file"][accept*=".skp"]').first().setInputFiles(file);
  await page.locator(".gg-topbar__title").filter({ hasText: file.split(/[\\/]/).at(-1) }).waitFor({ timeout: 90_000 });
  await page.waitForFunction(() => window.__sample.some(({ calls }) => calls > 0), null, { timeout: 90_000 });
  const canvas = page.locator(".gg-viewport canvas").first();
  const rect = await canvas.boundingBox();
  assert.ok(rect);
  await page.evaluate(() => { window.__sample = []; });
  const y = rect.y + rect.height * 0.42;
  const x = rect.x + rect.width * 0.5;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 0; i < 12; i++) await page.mouse.move(x + i * 7, y + i * 3);
  await page.mouse.up();
  await page.waitForFunction(() => window.__sample.some(({ calls }) => calls > 0), null, { timeout: 60_000 });
  rows.push(...await page.evaluate(() => window.__sample.filter(({ calls }) => calls > 0)));
  assert.deepEqual(errors, []);
} finally {
  await writeFile(join(results, "render-" + version + ".json"), JSON.stringify({ version, width: 1440, height: 900,
    backend: "Chrome/SwiftShader", samples: rows }, null, 2) + "\n");
  await browser?.close();
  server?.kill();
}
