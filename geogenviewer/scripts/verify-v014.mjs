import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";
import createRhino from "rhino3dm";
import { createRhinoFixture } from "./rhino-fixture.mjs";
import { createIfcFixture } from "./ifc-fixture.mjs";
import { createSketchUpFixture } from "./sketchup-fixture.mjs";

const directory = fileURLToPath(new URL("../", import.meta.url));
const target = join(directory, "test-results", "v014");
const port = process.env.GEOGEN_V014_PORT ?? "3480";
const origin = process.env.GEOGEN_V014_ORIGIN ?? "http://127.0.0.1:" + port;
const channel = process.env.PLAYWRIGHT_CHANNEL ?? "chrome";
const server = process.env.GEOGEN_V014_ORIGIN ? null : spawn(process.execPath,
  [join(directory, "node_modules/next/dist/bin/next"), "start", "-H", "127.0.0.1", "-p", port], { cwd: directory, stdio: "inherit" });
const input = (name, data) => ({ name, mimeType: "application/octet-stream", buffer: Buffer.from(data) });
const models = [
  ["glb", [join(directory, "public/demos/contrato-exemplo.glb"), join(directory, "public/demos/contrato-exemplo.manifest.json")]],
  ["3dm", input("projeto.3dm", (await createRhinoFixture(await createRhino())).bytes)],
  ["ifc", input("projeto.ifc", createIfcFixture({ details: true }))],
  ["skp", input("projeto.skp", createSketchUpFixture({ container: "vff" }))],
];
const evidence = { rows: [], platform: [], external: [], errors: [] };
const packages = [];
let browser;

function picker(page) {
  return page.locator('input[type="file"][accept*=".skp"]').first();
}
function runtimeRequests(context) {
  const requests = [];
  context.on("request", (request) => {
    const address = request.url();
    if (!/^https?:/.test(address)) return;
    if (!address.startsWith(origin + "/")) evidence.external.push(address);
    if (address.includes("/_akg/")) requests.push(address.slice(origin.length));
  });
  return requests;
}
async function initialize(page) {
  page.setDefaultTimeout(25_000);
  page.on("pageerror", ({ message }) => evidence.errors.push(message));
  await page.addInitScript(() => {
    window.__renderSamples = [];
    document.addEventListener("geogen-camera-frame", ({ detail }) => {
      const name = document.querySelector(".gg-topbar__title")?.textContent;
      if (!name) return;
      window.__renderSamples.push({ name, now: performance.now(), ...detail.render, pose: detail.pose });
      if (window.__renderSamples.length > 300) window.__renderSamples.shift();
    });
  });
  const response = await page.goto(origin + "/viewer/", { waitUntil: "networkidle" });
  if (process.env.GEOGEN_V014_CSP) assert.ok(!response.headers()["content-security-policy"].includes("'unsafe-eval'"));
  await picker(page).waitFor({ state: "attached" });
}
async function start(page) { return page.evaluate(() => performance.now()); }
async function frame(page, since, name) {
  const options = { since, name };
  await page.waitForFunction(({ since, name }) => window.__renderSamples.some((entry) =>
    entry.now >= since && entry.draws > 0 && (!name || entry.name === name)), options);
  return page.evaluate(({ since, name }) => {
    const { now, ...sample } = window.__renderSamples.find((entry) =>
      entry.now >= since && entry.draws > 0 && (!name || entry.name === name));
    return { ...sample, untilFrameMs: now - since };
  }, options);
}
async function library(page) {
  await page.getByRole("button", { name: "Projetos locais", exact: true }).click();
  const modal = page.getByRole("dialog", { name: "Projetos locais" });
  await modal.waitFor();
  return modal;
}
async function closeModel(dialog) {
  await dialog.getByRole("button", { name: "Fechar modelo atual", exact: true }).click();
  await dialog.getByRole("button", { name: "Preparar projeto", exact: true }).waitFor({ state: "detached" });
}
async function inventory(page) {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open("akg-processed-projects", 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction(["projects", "resources"], "readonly");
      const projects = tx.objectStore("projects").getAll();
      const resources = tx.objectStore("resources").getAll();
      tx.oncomplete = () => {
        db.close();
        resolve({
          projects: projects.result.map(({ key, manifest }) => ({ key, manifest })),
          shared: resources.result.filter(({ refs }) => refs > 1).length,
          uniqueBytes: resources.result.reduce((sum, { blob }) => sum + blob.size, 0),
        });
      };
    };
  }));
}

try {
  await mkdir(target, { recursive: true });
  let online = false;
  for (let i = 0; i < 100 && !online; i++) {
    online = await fetch(origin).then(({ ok }) => ok).catch(() => false);
    if (!online) await new Promise((resolve) => setTimeout(resolve, 150));
  }
  assert.ok(online, "Servidor indisponível");
  browser = await chromium.launch({ channel, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, reducedMotion: "reduce" });
  const requests = runtimeRequests(context);
  const page = await context.newPage();
  await initialize(page);
  evidence.initialJsBytes = await page.evaluate(() => performance.getEntriesByType("resource")
    .filter(({ name }) => name.includes("/_next/static/chunks/") && name.endsWith(".js"))
    .reduce((sum, resource) => sum + resource.decodedBodySize, 0));
  for (const [format, source] of models) {
    let started = await start(page);
    await picker(page).setInputFiles(source);
    const sourceFrame = await frame(page, started, Array.isArray(source) ? "Fixture de Contrato Rhino/GeoGen v1" : source.name);
    let dialog = await library(page);
    started = await start(page);
    await dialog.getByRole("button", { name: "Preparar projeto", exact: true }).click();
    await dialog.getByRole("status").filter({ hasText: /^Projeto preparado/ }).waitFor({ timeout: 60_000 });
    const prepareMs = await start(page) - started;
    const contents = await inventory(page);
    const artifact = contents.projects.find(({ manifest }) => manifest.identity.format === format);
    assert.ok(artifact && artifact.manifest.resources.length >= 2, format);
    const row = { format, sourceFrame, prepareMs, sourceBytes: artifact.manifest.sourceBytes, bytes: artifact.manifest.storedBytes, resources: artifact.manifest.resources };
    evidence.rows.push(row);
    const entry = dialog.locator("article").filter({ has: page.getByRole("heading", { name: artifact.manifest.name, exact: true }) }).first();
    await entry.getByRole("button", { name: "Exportar .akg", exact: true }).waitFor();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      entry.getByRole("button", { name: "Exportar .akg", exact: true }).click().then(async () => {
        const error = dialog.getByRole("alert");
        await dialog.getByRole("status").filter({ hasText: "Pacote experimental exportado." }).or(error).waitFor();
        if (await error.isVisible()) throw new Error(await error.innerText());
      }),
    ]);
    const portableFile = join(target, "prova-" + channel + "-" + format + ".akg");
    await download.saveAs(portableFile);
    packages.push({ format, file: portableFile });
    await closeModel(dialog);
    const before = requests.length;
    started = await start(page);
    await entry.getByRole("button", { name: "Reabrir", exact: true }).click();
    await dialog.waitFor({ state: "detached" });
    row.reopen = await frame(page, started);
    assert.equal(requests.length, before, format);
    assert.equal(page.workers().length, 0);
    if (format === "ifc") {
      await page.getByRole("combobox", { name: "Workspace" }).selectOption("quantities");
      await page.getByRole("region", { name: "Quantitativos BIM" }).getByText(/NetVolume/).waitFor();
      await page.getByRole("combobox", { name: "Workspace" }).selectOption("explore");
    }
    if (format === "skp") {
      await page.getByRole("button", { name: "Vistas", exact: true }).click();
      await page.getByLabel("Cenas do SketchUp").selectOption({ label: "Planta" });
      await page.getByLabel("Nome", { exact: true }).fill("Vista local do cache");
      await page.getByRole("button", { name: "Salvar", exact: true }).click();
      await page.keyboard.press("Escape");
      dialog = await library(page);
      await dialog.getByLabel("Variante de preparação").selectOption("tablet");
      await dialog.getByRole("button", { name: "Preparar projeto", exact: true }).click();
      await dialog.getByRole("status").filter({ hasText: /^Projeto preparado/ }).waitFor();
      assert.ok((await inventory(page)).shared > 0);
      await closeModel(dialog);
      if (!process.env.GEOGEN_V014_CSP) await context.setOffline(true);
      await entry.getByRole("button", { name: "Reabrir", exact: true }).click();
      await dialog.waitFor({ state: "detached" });
      assert.equal(requests.length, before);
      if (!process.env.GEOGEN_V014_CSP) await context.setOffline(false);
      await page.getByRole("button", { name: "Vistas", exact: true }).click();
      await page.getByRole("option", { name: "Vista local do cache" }).waitFor({ state: "attached" });
      await page.keyboard.press("Escape");
      dialog = await library(page);
      const metadataKey = artifact.manifest.metadata;
      const saved = await page.evaluate((hash) => new Promise((resolve, reject) => {
        const connection = indexedDB.open("akg-processed-projects", 1);
        connection.onerror = () => reject(connection.error);
        connection.onsuccess = () => {
          const db = connection.result;
          const tx = db.transaction("resources", "readwrite"), store = tx.objectStore("resources");
          const query = store.get(hash);
          query.onsuccess = () => {
            const record = query.result;
            record.blob.arrayBuffer().then((copy) => resolve({ refs: record.refs, bytes: Array.from(new Uint8Array(copy)) }), reject);
            store.put({ ...record, blob: new Blob(["corrupt fixture"]) });
          };
          tx.oncomplete = () => db.close();
          tx.onerror = () => reject(tx.error);
        };
      }), metadataKey);
      await entry.getByRole("button", { name: "Reabrir", exact: true }).click();
      await dialog.getByRole("alert").filter({ hasText: /corrompido/ }).waitFor();
      assert.ok(await page.locator(".gg-topbar__title").filter({ hasText: /^projeto\.skp$/ }).isVisible());
      await page.evaluate(({ hash, bytes, refs }) => new Promise((resolve, reject) => {
        const connection = indexedDB.open("akg-processed-projects", 1);
        connection.onerror = () => reject(connection.error);
        connection.onsuccess = () => {
          const db = connection.result;
          const tx = db.transaction("resources", "readwrite");
          tx.objectStore("resources").put({ hash, refs, blob: new Blob([Uint8Array.from(bytes)]) });
          tx.oncomplete = () => { db.close(); resolve(); };
          tx.onerror = () => reject(tx.error);
        };
      }), { hash: metadataKey, ...saved });
      row.corruptCachePreservedScene = true;
      const accessibility = await new AxeBuilder({ page }).include('[aria-labelledby="gg-project-library-title"]')
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      row.axe = accessibility.violations.map(({ id, nodes }) => [id, nodes.length]);
      await page.screenshot({ path: join(target, "biblioteca-" + channel + ".png") });
      await entry.getByRole("button", { name: "Regiões", exact: true }).click();
      const region = entry.getByRole("button", { name: /^Região/ }).first();
      await region.click();
      await dialog.waitFor({ state: "detached" });
      await page.getByRole("status").filter({ hasText: "Projeto parcial" }).waitFor();
      dialog = await library(page);
      const initial = await inventory(page);
      await entry.getByRole("button", { name: "Remover cache", exact: true }).click();
      await entry.getByRole("button", { name: "Confirmar remoção" }).click();
      await dialog.getByRole("status").filter({ hasText: "Cache removido." }).waitFor();
      const remaining = await inventory(page);
      assert.equal(remaining.projects.length, initial.projects.length - 1);
      assert.ok(remaining.uniqueBytes <= initial.uniqueBytes);
      assert.ok(remaining.projects.some(({ manifest }) => manifest.identity.format === "skp"));
      row.sharedCacheSurvived = true;
      await dialog.getByRole("button", { name: "Fechar biblioteca" }).click();
    }
  }
  await context.close();
  for (const [label, width, height] of [["tablet-portrait", 768, 1024], ["tablet-landscape", 1024, 768], ["phone", 390, 844]]) {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, reducedMotion: "reduce" });
    const requests = runtimeRequests(context);
    const page = await context.newPage();
    await initialize(page);
    const packageFile = packages.find(({ format }) => format === "skp").file;
    const dialog = await library(page);
    const started = await start(page);
    await dialog.locator('input[accept=".akg"]').setInputFiles(packageFile);
    await dialog.waitFor({ state: "detached" });
    evidence.platform.push({ label, ...await frame(page, started), parserRequests: requests });
    assert.deepEqual(requests, []);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await context.close();
  }
  assert.deepEqual(evidence.external, []);
  assert.deepEqual(evidence.errors, []);
} finally {
  const suffix = process.env.GEOGEN_V014_CSP ? "-static" : "";
  await writeFile(join(target, "browser-" + channel + suffix + ".json"), JSON.stringify(evidence, null, 2) + "\n");
  await browser?.close();
  server?.kill();
}
