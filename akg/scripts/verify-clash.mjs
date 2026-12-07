import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import { chromium } from "playwright";
import { BoxGeometry } from "three";
import { createIfcFixture } from "./ifc-fixture.mjs";

const port = process.env.AKG_CLASH_PORT ?? "3457";
const origin = process.env.AKG_CLASH_ORIGIN ?? "http://127.0.0.1:" + port;
const cwd = fileURLToPath(new URL("../", import.meta.url));
const staticExport = process.env.AKG_CLASH_STATIC === "1";
const command = staticExport ? ["scripts/serve-static-v012.mjs"] : ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", port];
const server = process.env.AKG_CLASH_ORIGIN ? null : spawn(process.execPath, command, {
  cwd, env: { ...process.env, GEOGEN_V012_STATIC_PORT: port },
});
const cube = new BoxGeometry(1, 1, 1);
const positions = Buffer.from(cube.getAttribute("position").array.buffer);
const indices = Buffer.from(cube.index.array.buffer);
const buffer = Buffer.concat([positions, indices]);
const gltf = Buffer.from(JSON.stringify({
  asset: { version: "2.0" }, scene: 0, scenes: [{ nodes: [0, 1] }],
  buffers: [{ byteLength: buffer.length, uri: "data:application/octet-stream;base64," + buffer.toString("base64") }],
  bufferViews: [{ buffer: 0, byteLength: positions.length }, { buffer: 0, byteOffset: positions.length, byteLength: indices.length }],
  accessors: [{ bufferView: 0, componentType: 5126, type: "VEC3", count: 24, min: [-.5,-.5,-.5], max: [.5,.5,.5] },
    { bufferView: 1, componentType: 5123, type: "SCALAR", count: 36 }],
  meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
  nodes: [{ name: "Bloco A", mesh: 0 }, { name: "Bloco B", mesh: 0, translation: [.6,.1,.1] }],
}));
cube.dispose();

let browser;
try {
  for (let i = 0; i < 100; i++) {
    if (await fetch(origin).then((response) => response.ok, () => false)) break;
    if (i === 99) throw new Error("Next server unavailable");
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL ?? "chrome",
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  for (const [locale, width, height, title, run, table, hard, duplicate] of [
    ["pt-BR", 1440, 900, "Colisões", "Executar análise", "Resultados de colisão", "Colisão física", "Duplicação geométrica"],
    ["en", 1024, 768, "Clashes", "Run analysis", "Clash results", "Hard clash", "Geometry duplication"],
    ["fr", 768, 1024, "Conflits", "Lancer l’analyse", "Résultats des conflits", "Conflit physique", "Duplication géométrique"],
  ]) {
    const context = await browser.newContext({ viewport: { width, height }, locale, hasTouch: width < 1440, acceptDownloads: true,
      colorScheme: locale === "fr" ? "dark" : "light" });
    const page = await context.newPage();
    page.setDefaultTimeout(13000);
    const errors = [];
    const workers = [];
    page.on("pageerror", ({ message }) => errors.push(message));
    page.on("worker", (worker) => workers.push(worker.url()));
    try {
      const response = await page.goto(origin + "/viewer/");
      if (staticExport) {
        const policy = response.headers()["content-security-policy"];
        assert.ok(policy.includes("worker-src 'self'") && !policy.includes("'unsafe-eval'"));
      }
      const file = page.locator('input[type="file"][accept*=".ifc"]').first();
      await file.setInputFiles({ name: "boxes.gltf", mimeType: "model/gltf+json", buffer: gltf });
      await page.locator(".gg-topbar__title").filter({ hasText: "boxes.gltf" }).waitFor();
      const trigger = page.getByRole("button", { name: title, exact: true });
      await trigger.click();
      const panel = page.locator("[data-clash-panel]");
      if (locale === "pt-BR") {
        let release;
        const blocker = new Promise((resolve) => { release = resolve; });
        await page.route("**/clash-2/worker.js", async (route) => { await blocker; await route.abort().catch(() => {}); });
        await panel.getByRole("button", { name: run, exact: true }).click();
        await panel.getByRole("button", { name: "Cancelar análise", exact: true }).click();
        await panel.getByText("Análise cancelada.", { exact: true }).waitFor();
        release();
        await page.unroute("**/clash-2/worker.js");
      }
      await panel.getByRole("button", { name: run, exact: true }).click();
      const results = panel.getByRole("table", { name: table });
      await results.locator("td").getByText(hard, { exact: true }).waitFor();
      await results.locator("tbody button").first().click();
      if (locale === "pt-BR") {
        await panel.getByLabel("Observação ou justificativa").fill("Coordenação verificada");
        await panel.locator(".gg-clash-inspector select").selectOption("reviewed");
        await panel.getByRole("button", { name: "Registrar no histórico" }).click();
        await results.locator("td").getByText("Revisado", { exact: true }).waitFor();
      }
      const download = page.waitForEvent("download");
      await panel.getByRole("button", { name: "JSON", exact: true }).click();
      const json = JSON.parse(await readFile(await (await download).path(), "utf8"));
      assert.equal(json.report.state, "completed");
      assert.equal(json.results[0].kind, "hard");
      assert.ok(json.results[0].evidence[0].points);
      if (locale === "pt-BR") assert.equal(json.workflow[json.results[0].id][0].status, "reviewed");
      const csv = page.waitForEvent("download");
      await panel.getByRole("button", { name: "CSV", exact: true }).click();
      assert.match(await readFile(await (await csv).path(), "utf8"), /"hard"/);
      await panel.getByRole("button", { name: run, exact: true }).click();
      await panel.getByText(/Índice reutilizado|Index reused|Index réutilisé/).waitFor();
      const axe = await new AxeBuilder({ page }).include("[data-clash-panel]").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
      assert.deepEqual(axe.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(({ target, failureSummary }) =>
        ({ target, failureSummary })) })), []);
      await page.keyboard.press("Escape");
      await file.setInputFiles({ name: "clashes.ifc", mimeType: "application/octet-stream",
        buffer: Buffer.from(createIfcFixture({ details: true, count: 2 })) });
      await page.locator(".gg-topbar__title").filter({ hasText: "clashes.ifc" }).waitFor();
      await trigger.click();
      await panel.getByRole("button", { name: run, exact: true }).waitFor();
      assert.equal(await panel.getByRole("table", { name: table }).count(), 0);
      await panel.getByRole("button", { name: run, exact: true }).click();
      await results.locator("td").getByText(duplicate, { exact: true }).waitFor();
      assert.ok(workers.some((url) => url.endsWith("/clash-2/worker.js")));
      assert.deepEqual(errors, []);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0);
      console.log(JSON.stringify({ locale, width, height, glTF: true, ifc: true, worker: true, cache: true, staticExport,
        export: true, staleResults: false, axeViolations: 0, pageErrors: 0 }));
    } finally { await context.close(); }
  }
} finally {
  await browser?.close();
  server?.kill();
}
