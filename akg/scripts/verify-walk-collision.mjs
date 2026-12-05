import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";
import { walkFixtureGlb } from "./walk-fixture.mjs";
import createRhino from "rhino3dm";
import { createRhinoFixture } from "./rhino-fixture.mjs";
import { createIfcFixture } from "./ifc-fixture.mjs";
import { createSketchUpFixture } from "./sketchup-fixture.mjs";

const directory = fileURLToPath(new URL("../", import.meta.url));
const output = join(directory, "test-results", "walk-collision");
const local = process.env.AKG_WALK_ORIGIN;
const port = process.env.AKG_WALK_PORT ?? "3519";
const origin = local ?? "http://127.0.0.1:" + port;
const server = local ? null : spawn(process.execPath, [join(directory, "node_modules/next/dist/bin/next"),
  "start", "-H", "127.0.0.1", "-p", port], { cwd: directory, stdio: "inherit" });

const model = { name: "walk-lab.glb", mimeType: "model/gltf-binary", buffer: walkFixtureGlb() };
const errors = [];
const rejections = [];
const report = { desktop: {}, tablet: {}, formats: [], audits: [] };
let browser;
let currentPage;

async function openPage(touch) {
  const context = await browser.newContext({ viewport: touch ? { width: 1024, height: 768 } : { width: 1440, height: 900 },
    hasTouch: touch, isMobile: touch, colorScheme: touch ? "dark" : "light" });
  await context.addInitScript(() => {
    window.addEventListener("geogen-camera-frame", ({ detail }) => { window.walkCamera = detail; });
    window.addEventListener("akg-walk-collision", ({ detail }) => { window.walkContact = detail; });
  });
  const page = await context.newPage();
  currentPage = page;
  page.setDefaultTimeout(12000);
  page.on("pageerror", (error) => errors.push(error.stack ?? error.message));
  page.on("response", (response) => {
    if (response.status() >= 400) rejections.push([response.status(), response.url()]);
  });
  await page.goto(origin + "/viewer/?walkDebug");
  return { page, context };
}

async function load(page, file) {
  await page.locator('input[type=file][accept*=".skp"]').first().setInputFiles(file);
  await page.getByRole("heading", { name: file.name, exact: true }).first().waitFor();
  await page.getByRole("button", { name: "Walk livre", exact: true }).waitFor();
  await page.waitForFunction(() => Boolean(window.walkCamera?.camera));
}

async function top(page) {
  await page.getByRole("button", { name: "Vistas", exact: true }).click();
  await page.getByRole("combobox", { name: "Orientação" }).selectOption("top");
  await page.waitForFunction(() => window.walkCamera.pose.projection === "orthographic");
  await page.keyboard.press("Escape");
}

async function start(page) {
  await page.getByRole("button", { name: "Walk livre", exact: true }).click();
  const hud = page.locator(".akg-walk-hud");
  await hud.waitFor();
  await hud.getByText("Posição e ajustes", { exact: true }).click();
  await hud.getByRole("button", { name: /Usar escala arquitetônica/ }).click();
  await hud.getByText("Posição e ajustes", { exact: true }).click();
  await hud.getByRole("group", { name: "Modo de navegação · HUD" }).getByRole("button", { name: "No piso", exact: true }).click();
  await page.getByRole("region", { name: "Walk no piso" }).waitFor();
  return hud;
}

async function screenFor(page, point) {
  return page.evaluate((point) => {
    const { camera, region } = window.walkCamera;
    const rect = document.querySelector(".gg-viewport canvas").getBoundingClientRect();
    const transform = (mat, vector) => [0, 1, 2, 3].map((i) => mat[i] * vector[0] + mat[i + 4] * vector[1] + mat[i + 8] * vector[2] + mat[i + 12] * vector[3]);
    const [x, y, , w] = transform(camera.projectionMatrix.elements, transform(camera.matrixWorldInverse.elements, [...point, 1]));
    return { x: rect.left + region.x + (1 + x / w) * region.width / 2,
      y: rect.top + region.y + (1 - y / w) * region.height / 2 };
  }, point);
}

async function place(page, hud, point, touch) {
  await hud.getByText("Posição e ajustes", { exact: true }).click();
  await hud.getByRole("button", { name: "Escolher ponto inicial", exact: true }).click();
  await hud.getByText("Posição e ajustes", { exact: true }).click();
  const target = await screenFor(page, point);
  if (touch) await page.touchscreen.tap(target.x, target.y);
  else await page.mouse.click(target.x, target.y);
  await hud.getByText("Piso OK", { exact: true }).waitFor();
  await page.waitForFunction((point) => {
    const position = window.walkCamera.pose.position;
    return Math.abs(position[0] - point[0]) < 0.2 && Math.abs(position[1] - point[1] - 1.659) < 0.05 &&
      Math.abs(position[2] - point[2]) < 0.2;
  }, point);
}

async function hold(page, keys, condition) {
  for (const key of keys) await page.keyboard.down(key);
  try { await page.waitForFunction(condition); }
  finally { for (const key of keys) await page.keyboard.up(key); }
  return page.evaluate(() => ({ ...window.walkContact, frameMs: window.walkCamera.render.frameMs }));
}

try {
  await mkdir(output, { recursive: true });
  for (let attempt = 0; ; attempt++) {
    if (await fetch(origin + "/viewer/").then((response) => response.ok).catch(() => false)) break;
    if (attempt === 100) throw new Error("Servidor de teste indisponível.");
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL ?? "chrome",
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const { page, context } = await openPage(false);
  await load(page, model);
  await top(page);
  const prior = await page.evaluate(() => window.walkCamera.pose);
  const hud = await start(page);
  await place(page, hud, [0, 0, 2.2], false);
  await page.mouse.move(720, 740);
  await page.mouse.down();
  await page.mouse.move(720, 240, { steps: 10 });
  await page.mouse.up();
  await page.waitForFunction(() => Math.abs(window.walkCamera.pose.target[1] - window.walkCamera.pose.position[1]) < 0.2);
  await page.screenshot({ path: join(output, "01-grounded-desktop.png") });
  const audit = await new AxeBuilder({ page }).include(".akg-walk-hud")
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  report.audits.push(...audit.violations.map((item) => ({ id: item.id, targets: item.nodes.map((node) => node.target) })));
  const wall = await hold(page, ["w"], () => window.walkContact?.status === "blocked");
  assert.ok(wall.position[2] >= 0.27 && wall.position[2] < 0.31, JSON.stringify(wall));
  const slide = await hold(page, ["w", "a"], () => window.walkContact?.position[0] < -1.05);
  assert.ok(slide.position[2] >= 0.27 && slide.position[2] < 0.31);
  await hold(page, ["a"], () => window.walkContact?.position[0] < -1.95);
  const door = await hold(page, ["w"], () => window.walkContact?.position[2] < -0.7);
  assert.ok(Math.abs(door.position[1] - 0.009) < 1e-5);
  const cameraY = await page.evaluate(() => window.walkCamera.pose.position[1]);
  await page.keyboard.press("e");
  await page.waitForTimeout(100);
  assert.equal(await page.evaluate(() => window.walkCamera.pose.position[1]), cameraY);
  await page.screenshot({ path: join(output, "02-passage-desktop.png") });
  await hud.getByText("Posição e ajustes", { exact: true }).click();
  await hud.getByRole("button", { name: "Capturar cursor", exact: true }).click();
  await page.waitForFunction(() => Boolean(document.pointerLockElement) ||
    document.querySelector(".akg-walk-hud")?.textContent.includes("Captura do cursor indisponível"));
  const pointerLock = await page.evaluate(() => Boolean(document.pointerLockElement));
  if (pointerLock) {
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.pointerLockElement);
  }
  await hud.getByRole("button", { name: "Voltar ao ponto inicial", exact: true }).click();
  await page.waitForFunction(() => Math.abs(window.walkCamera.pose.position[2] - 2.2) < 0.1);
  await hud.getByText("Posição e ajustes", { exact: true }).click();
  await page.keyboard.down("w");
  try {
    await page.waitForFunction(() => window.walkCamera.pose.position[2] < 2.05);
    await page.evaluate(() => window.dispatchEvent(new Event("blur")));
    await page.waitForTimeout(120);
    const paused = await page.evaluate(() => window.walkCamera.pose.position);
    await page.waitForTimeout(120);
    assert.deepEqual(await page.evaluate(() => window.walkCamera.pose.position), paused);
  } finally {
    await page.keyboard.up("w");
  }
  report.desktop = { wall: wall.position, slide: slide.position, door: door.position, index: door.index, query: door.queries, sampledFrameMs: door.frameMs, pointerLock, blurReleasedInput: true };
  await hud.getByRole("textbox", { name: "Nome da vista" }).fill("Visita no piso");
  await hud.getByRole("button", { name: "Salvar vista e sair" }).click();
  await hud.waitFor({ state: "detached" });
  await page.getByRole("combobox", { name: "Workspace", exact: true }).selectOption("present");
  await page.getByLabel("Adicionar vista").selectOption({ label: "Visita no piso" });
  await page.getByRole("button", { name: /Visita no piso/ }).first().waitFor();
  await page.getByRole("combobox", { name: "Workspace", exact: true }).selectOption("explore");
  await top(page);
  const restore = await page.evaluate(() => window.walkCamera.pose.position);
  await start(page);
  await page.keyboard.press("g");
  await page.getByRole("region", { name: "Walk livre" }).waitFor();
  await hud.getByRole("button", { name: "Restaurar vista anterior" }).click();
  await page.waitForFunction((restore) => JSON.stringify(window.walkCamera.pose.position) === JSON.stringify(restore), restore);
  assert.equal(prior.projection, "orthographic");

  const formats = [
    { name: "walk-fonte.3dm", mimeType: "application/octet-stream", buffer: Buffer.from((await createRhinoFixture(await createRhino())).bytes) },
    { name: "walk-fonte.ifc", mimeType: "application/octet-stream", buffer: Buffer.from(createIfcFixture({ count: 3 })) },
    { name: "walk-fonte.skp", mimeType: "application/octet-stream", buffer: Buffer.from(createSketchUpFixture({ container: "vff" })) },
  ];
  for (const fixture of formats) {
    await load(page, fixture);
    assert.equal(await hud.count(), 0);
    await start(page);
    report.formats.push({ name: fixture.name, residentIndex: true });
  }
  await hud.getByRole("button", { name: "Restaurar vista anterior" }).click();
  await context.close();

  const tablet = await openPage(true);
  await load(tablet.page, model);
  await top(tablet.page);
  const tabletHud = await start(tablet.page);
  await place(tablet.page, tabletHud, [-2, 0, 2.2], true);
  const before = await tablet.page.evaluate(() => window.walkCamera.pose.position);
  await tabletHud.getByRole("button", { name: "Avançar", exact: true }).tap();
  await tablet.page.waitForFunction((p) => window.walkCamera.pose.position[2] < p[2] - 0.005, before);
  assert.equal(await tabletHud.getByRole("button", { name: "Subir", exact: true }).count(), 0);
  const touchCDP = await tablet.context.newCDPSession(tablet.page);
  const drag = (type, y) => touchCDP.send("Input.dispatchTouchEvent", {
    type, touchPoints: type === "touchEnd" ? [] : [{ x: 520, y }],
  });
  await drag("touchStart", 680);
  await drag("touchMove", 470);
  await drag("touchMove", 180);
  await drag("touchEnd", 180);
  await tablet.page.waitForFunction(() => Math.abs(window.walkCamera.pose.target[1] - window.walkCamera.pose.position[1]) < 0.35);
  const pad = await tabletHud.getByRole("button", { name: "Avançar", exact: true }).boundingBox();
  const continuousStart = await tablet.page.evaluate(() => window.walkCamera.pose.position[2]);
  await touchCDP.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: pad.x + pad.width / 2, y: pad.y + pad.height / 2 }] });
  try { await tablet.page.waitForFunction((z) => window.walkCamera.pose.position[2] < z - 0.2, continuousStart); }
  finally { await touchCDP.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); }
  await tablet.page.screenshot({ path: join(output, "03-grounded-tablet.png") });
  report.tablet = { before, after: await tablet.page.evaluate(() => window.walkCamera.pose.position), touchEmulated: true };
  await tablet.context.close();

  assert.deepEqual(errors, []);
  assert.deepEqual(rejections, []);
  assert.deepEqual(report.audits, []);
  console.log(JSON.stringify(report, null, 2));
} catch (error) {
  await currentPage?.screenshot({ path: join(output, "falha.png") }).catch(() => {});
  const snapshot = await currentPage?.locator("body").ariaSnapshot({ timeout: 1500 }).catch(() => "");
  if (snapshot) await writeFile(join(output, "falha.txt"), snapshot);
  throw error;
} finally {
  await writeFile(join(output, "report.json"), JSON.stringify({ ...report, errors, rejections }, null, 2) + "\n");
  await browser?.close();
  server?.kill();
}
