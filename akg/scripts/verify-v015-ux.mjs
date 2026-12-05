import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";
import createRhino from "rhino3dm";
import { createIfcFixture } from "./ifc-fixture.mjs";
import { createSketchUpFixture } from "./sketchup-fixture.mjs";

const appDir = fileURLToPath(new URL("../", import.meta.url));
const rootDir = fileURLToPath(new URL("../../", import.meta.url));
const outDir = process.env.AKG_UX_EVIDENCE ?? join(rootDir, "docs", "v015", "evidence", "redesign");
const port = process.env.AKG_UX_PORT ?? "3496";
const origin = process.env.AKG_UX_ORIGIN ?? `http://127.0.0.1:${port}`;
const server = process.env.AKG_UX_ORIGIN
  ? null
  : spawn(process.execPath, [join(appDir, "node_modules/next/dist/bin/next"), "start", "-H", "127.0.0.1", "-p", port], {
      cwd: appDir,
      stdio: "inherit",
    });

function buildAsymmetricSpatialFixture() {
  // Asymmetric CAD Z-up fixture exported in glTF Y-up:
  //   CAD +X -> Three +X (4.0m red-ish beam)
  //   CAD +Y -> Three -Z (3.0m green-ish arm, must point UP in Top view!)
  //   CAD +Z -> Three +Y (5.0m blue-ish vertical tower)
  //   CAD -X -> Three -X (1.0m short stub)
  //   CAD -Y -> Three +Z (1.2m front plinth)
  function boxPositions(x0, x1, y0, y1, z0, z1) {
    return new Float32Array([
      x0, y0, z0, x1, y0, z0, x1, y1, z0, x0, y1, z0,
      x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1,
    ]);
  }
  const indices = new Uint16Array([
    0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7,
    0, 1, 5, 0, 5, 4, 3, 7, 6, 3, 6, 2,
    0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5,
  ]);

  const boxes = [
    { name: "Eixo +X (Direita)", p: boxPositions(0, 4.0, 0, 0.35, -0.18, 0.18), min: [0, 0, -0.18], max: [4.0, 0.35, 0.18], color: [0.76, 0.34, 0.35, 1] },
    { name: "Eixo +Y (Norte/Posterior)", p: boxPositions(-0.18, 0.18, 0, 0.35, -3.0, 0), min: [-0.18, 0, -3.0], max: [0.18, 0.35, 0], color: [0.27, 0.52, 0.36, 1] },
    { name: "Eixo +Z (Vertical/Superior)", p: boxPositions(-0.22, 0.22, 0, 5.0, -0.22, 0.22), min: [-0.22, 0, -0.22], max: [0.22, 5.0, 0.22], color: [0.20, 0.44, 0.60, 1] },
    { name: "Marcador -X (Esquerda)", p: boxPositions(-1.0, 0, 0, 0.2, -0.12, 0.12), min: [-1.0, 0, -0.12], max: [0, 0.2, 0.12], color: [0.58, 0.46, 0.46, 1] },
    { name: "Marcador -Y (Frontal)", p: boxPositions(-0.28, 0.28, 0, 0.2, 0, 1.2), min: [-0.28, 0, 0], max: [0.28, 0.2, 1.2], color: [0.46, 0.56, 0.49, 1] },
    { name: "Marco Assimétrico (+X,+Y,+Z)", p: boxPositions(1.4, 2.2, 0.35, 1.8, -1.8, -1.0), min: [1.4, 0.35, -1.8], max: [2.2, 1.8, -1.0], color: [0.85, 0.84, 0.80, 1] },
  ];

  const buffers = [...boxes.map((b) => Buffer.from(b.p.buffer)), Buffer.from(indices.buffer)];
  const bin = Buffer.concat(buffers);
  const bufferViews = [];
  let offset = 0;
  for (const b of boxes) {
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: b.p.byteLength });
    offset += b.p.byteLength;
  }
  const indexView = bufferViews.length;
  bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: indices.byteLength });

  const accessors = boxes.map((b, i) => ({
    bufferView: i,
    componentType: 5126,
    count: 8,
    type: "VEC3",
    min: b.min,
    max: b.max,
  }));
  const indexAccessor = accessors.length;
  accessors.push({ bufferView: indexView, componentType: 5123, count: indices.length, type: "SCALAR" });

  const gltf = {
    asset: { version: "2.0" },
    buffers: [{ byteLength: bin.length, uri: "data:application/octet-stream;base64," + bin.toString("base64") }],
    bufferViews,
    accessors,
    materials: boxes.map((b) => ({
      name: b.name,
      pbrMetallicRoughness: { baseColorFactor: b.color, roughnessFactor: 0.72, metallicFactor: 0.05 },
    })),
    meshes: boxes.map((b, i) => ({
      name: b.name,
      primitives: [{ attributes: { POSITION: i }, indices: indexAccessor, material: i }],
    })),
    nodes: boxes.map((b, i) => ({ name: b.name, mesh: i })),
    scenes: [{ nodes: boxes.map((_, i) => i) }],
    scene: 0,
  };
  return { name: "fixture-espacial-assimetrica.gltf", mimeType: "model/gltf+json", buffer: Buffer.from(JSON.stringify(gltf)) };
}

async function buildRhinoPrecisionFixture() {
  const rhino = await createRhino();
  const doc = new rhino.File3dm();
  const release = Object.getPrototypeOf(Object.getPrototypeOf(doc)).delete;
  const items = [doc.settings(), doc.objects(), new rhino.ObjectAttributes(), new rhino.Circle(2000)];
  const [settings, objects, attributes, circle] = items;
  const curve = rhino.ArcCurve.createFromCircle(circle);
  try {
    settings.modelUnitSystem = rhino.UnitSystem.Millimeters;
    objects.addCurve(curve, attributes);
    objects.addLine([3000, -500, 0], [5000, 500, 0], attributes);
    objects.addLine([3000, 500, 0], [5000, -500, 0], attributes);
    objects.addLine([-2000, -2500, 0], [2000, -2500, 0], attributes);
    return { name: "precisao-rhino.3dm", mimeType: "application/octet-stream", buffer: Buffer.from(doc.toByteArray()) };
  } finally {
    for (const item of [curve, ...items.reverse(), doc]) release.call(item);
  }
}

async function waitForServer() {
  for (let i = 0; i < 100; i++) {
    if (await fetch(origin).then((r) => r.ok).catch(() => false)) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("Servidor indisponível em " + origin);
}

async function checkOverflow(page, label) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.ok(overflow <= 1, `Overflow horizontal em ${label}: ${overflow}px`);
  return overflow;
}

async function audit(page, label) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  return {
    label,
    violations: violations.map(({ id, impact, nodes }) => ({
      id,
      impact,
      count: nodes.length,
      targets: nodes.map((n) => n.target),
      summary: nodes.map((n) => n.failureSummary),
    })),
  };
}

async function shot(page, filename, fullPage = false) {
  const canvas = page.locator(".gg-viewport canvas").first();
  if (await canvas.count()) {
    await canvas.waitFor({ state: "visible" });
    await page.waitForTimeout(350);
  }
  await page.locator("img[loading='eager']").evaluateAll((images) =>
    Promise.all(images.map((image) => image.decode().catch(() => {}))),
  );
  await page.waitForTimeout(100);
  await page.screenshot({ path: join(outDir, filename), fullPage });
}

let browser;
const report = {
  resolutions: [],
  audits: [],
  spatialChecks: {},
  pageErrors: [],
  externalRequests: [],
  screenshots: [],
};

try {
  await mkdir(outDir, { recursive: true });
  await waitForServer();
  browser = await chromium.launch({
    channel: process.env.PLAYWRIGHT_CHANNEL ?? "chrome",
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });

  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    colorScheme: "light",
    reducedMotion: "reduce",
  });
  await ctx.addInitScript(() => {
    window.addEventListener("geogen-camera-frame", ({ detail }) => {
      window.__akgFrame = detail;
    });
  });
  ctx.on("request", (req) => {
    const url = req.url();
    if (/^https?:/.test(url) && !url.startsWith(origin + "/")) report.externalRequests.push(url);
  });

  const page = await ctx.newPage();
  page.on("pageerror", (err) => report.pageErrors.push(err.message));

  // 1. Viewer Overview Light (Pavilhão) — verify Spatial Inspection menu is REMOVED and Cortes/Captura/Precision exist!
  await page.goto(origin + "/viewer?demo=pavilhao");
  await page.locator(".gg-tree-label").first().waitFor();
  await page.waitForFunction(() => Boolean(window.__akgFrame?.render?.draws > 0), null, { timeout: 15_000 });
  assert.equal(await page.getByRole("button", { name: "Inspeção espacial" }).count(), 0, "Inspeção espacial deve estar removido");
  await page.getByRole("button", { name: "Cortes", exact: true }).waitFor();
  await page.getByRole("button", { name: "Captura", exact: true }).waitFor();
  await page.locator(".akg-precision-tab").waitFor();
  await page.waitForTimeout(300);
  await shot(page, "01-viewer-overview-light.png");
  report.screenshots.push("01-viewer-overview-light.png");
  report.audits.push(await audit(page, "viewer-overview-light"));

  // 2. Viewer Overview Dark
  await page.locator(".gg-topbar .gg-theme-toggle").click();
  await page.waitForTimeout(250);
  await shot(page, "02-viewer-overview-dark.png");
  report.screenshots.push("02-viewer-overview-dark.png");
  report.audits.push(await audit(page, "viewer-overview-dark"));
  await page.locator(".gg-topbar .gg-theme-toggle").click();
  await page.waitForTimeout(150);

  // 3. Bottom Interaction Toolbar with Active Selection & Contextual Selection Bar
  await page.locator(".gg-tree-select-btn").nth(4).click();
  await page.locator(".akg-selection-bar").waitFor({ state: "visible" });
  await page.waitForTimeout(200);
  const selOverlap = await page.evaluate(() => {
    const a = document.querySelector(".akg-selection-bar")?.getBoundingClientRect();
    const b = document.querySelector(".akg-precision-tab")?.getBoundingClientRect();
    return Boolean(a && b && a.right > b.left + 1 && a.left < b.right - 1 && a.bottom > b.top + 1 && a.top < b.bottom - 1);
  });
  assert.equal(selOverlap, false, "Sobreposição entre barra contextual de seleção e aba Precisão");
  await shot(page, "03-bottom-toolbar-selection.png");
  report.screenshots.push("03-bottom-toolbar-selection.png");
  report.audits.push(await audit(page, "bottom-toolbar-selection"));
  await page.locator(".akg-selection-bar").getByRole("button", { name: "Limpar" }).click();

  // 4. Precision Panel Collapsed (focused verification)
  assert.equal(await page.locator(".akg-precision-tab").getAttribute("aria-expanded"), "false");
  await shot(page, "04-precision-collapsed.png");
  report.screenshots.push("04-precision-collapsed.png");

  // 5. Precision Panel Expanded — MUST NOT auto-start a measurement!
  await page.locator(".akg-precision-tab").click();
  await page.locator("#akg-precision-drawer").waitFor({ state: "visible" });
  assert.equal(await page.locator(".akg-precision-banner").count(), 0, "Expandir Precisão não deve iniciar medição automaticamente");
  await shot(page, "05-precision-expanded.png");
  report.screenshots.push("05-precision-expanded.png");
  report.audits.push(await audit(page, "precision-expanded"));
  await page.locator(".akg-precision-tab").click();

  // 6. Dedicated Cortes Menu (with active section plane badge)
  await page.getByRole("button", { name: "Cortes", exact: true }).click();
  await page.getByRole("checkbox", { name: /Ativar corte Z/ }).check();
  await page.waitForTimeout(250);
  await shot(page, "10-menu-cortes.png");
  report.screenshots.push("10-menu-cortes.png");
  report.audits.push(await audit(page, "menu-cortes"));
  await page.getByRole("button", { name: "Restaurar todos os cortes" }).click();
  await page.getByRole("button", { name: "Cortes", exact: true }).click();

  // 7. Dedicated Captura Menu
  await page.getByRole("button", { name: "Captura", exact: true }).click();
  await page.waitForTimeout(200);
  await shot(page, "11-menu-captura.png");
  report.screenshots.push("11-menu-captura.png");
  report.audits.push(await audit(page, "menu-captura"));
  await page.getByRole("button", { name: "Captura", exact: true }).click();

  // 8. Window & Crossing Selection directly from bottom toolbar (contrato-exemplo)
  const picker = page.locator('input[type="file"][accept*=".skp"]').first();
  await picker.setInputFiles(
    ["contrato-exemplo.glb", "contrato-exemplo.manifest.json"].map((n) => join(appDir, "public/demos", n)),
  );
  await page.getByText("Fixture de Contrato Rhino/GeoGen v1").first().waitFor();
  await page.waitForTimeout(300);

  const canvas = page.locator(".gg-viewport canvas").first();
  const bounds = await canvas.boundingBox();
  assert.ok(bounds);

  await page.getByRole("button", { name: "Seleção retangular", exact: true }).click();
  await page.mouse.move(bounds.x + 60, bounds.y + 150);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width - 70, bounds.y + bounds.height - 130, { steps: 10 });
  await page.mouse.up();
  await page.getByRole("button", { name: "Consultar candidatos" }).click();
  await page.waitForTimeout(200);
  await shot(page, "08-window-selection.png");
  report.screenshots.push("08-window-selection.png");
  report.audits.push(await audit(page, "window-selection"));

  // Clear previous box draft cleanly, then drag right -> left for Crossing Selection
  await page.getByRole("button", { name: "Cancelar", exact: true }).click();
  await page.getByRole("button", { name: "Seleção retangular", exact: true }).click();
  await page.mouse.move(bounds.x + bounds.width - 140, bounds.y + 190);
  await page.mouse.down();
  await page.mouse.move(bounds.x + 120, bounds.y + bounds.height - 150, { steps: 10 });
  await page.mouse.up();
  await page.getByRole("button", { name: "Consultar candidatos" }).click();
  await page.locator('.gg-cad-box[data-rule="crossing"]').waitFor({ state: "visible" });
  await page.waitForTimeout(200);
  await shot(page, "09-crossing-selection.png");
  report.screenshots.push("09-crossing-selection.png");
  await page.getByRole("button", { name: "Cancelar", exact: true }).click();

  // 9. Rhino 3DM Active Snapping + Perpendicular Measurement via Dedicated Precision Panel
  await picker.setInputFiles(await buildRhinoPrecisionFixture());
  await page.getByText("precisao-rhino.3dm", { exact: true }).first().waitFor();
  await page.waitForTimeout(400);

  await page.locator(".akg-precision-tab").click();
  await page.getByRole("button", { name: "Ponto a ponto", exact: true }).click();

  await page.locator(".akg-precision-tab").click(); // a faixa horizontal deixa o modelo livre para o snap
  const pts = await page.evaluate(() => {
    const { camera, region } = window.__akgFrame;
    const el = document.querySelector(".gg-viewport canvas");
    const r = el.getBoundingClientRect();
    const m = camera.matrixWorldInverse.elements;
    const p = camera.projectionMatrix.elements;
    const apply = (mat, v) => [0, 1, 2, 3].map((i) => mat[i] * v[0] + mat[i + 4] * v[1] + mat[i + 8] * v[2] + mat[i + 12] * v[3]);
    const proj = (x, y, z) => {
      const [px, py, , w] = apply(p, apply(m, [x, z, -y, 1]));
      return {
        x: r.left + region.x + (1 + px / w) * (region.width / 2),
        y: r.top + region.y + (1 - py / w) * (region.height / 2),
      };
    };
    return { rim: proj(2, 0, 0), center: proj(0, 0, 0), intersection: proj(4, 0, 0), edgeMid: proj(0, -2.5, 0) };
  });

  await page.mouse.move(pts.rim.x, pts.rim.y);
  await page.locator(".gg-inspection-overlay").getByText("Centro", { exact: true }).waitFor();
  await page.mouse.move(pts.intersection.x, pts.intersection.y);
  await page.locator(".gg-inspection-overlay").getByText("Interseção 3D · Geometria representada", { exact: true }).waitFor();
  await page.waitForTimeout(200);
  await shot(page, "06-snapping-active.png");
  report.screenshots.push("06-snapping-active.png");
  report.audits.push(await audit(page, "snapping-active"));

  await page.locator(".akg-precision-tab").click();
  await page.getByRole("button", { name: "Ponto a aresta", exact: true }).click();
  await page.locator(".akg-precision-tab").click(); // collapse so perpendicular measurement is unobstructed
  await page.mouse.click(pts.center.x, pts.center.y);
  await page.waitForTimeout(150);
  await page.mouse.click(pts.edgeMid.x, pts.edgeMid.y);
  await page.waitForTimeout(250);
  await shot(page, "07-medicao-perpendicular.png");
  report.screenshots.push("07-medicao-perpendicular.png");
  await page.getByRole("button", { name: "Cancelar", exact: true }).click();

  // 10. Asymmetric Spatial Fixture: Colored Cube in Perspective + Orthographic Top View Validation!
  await picker.setInputFiles(buildAsymmetricSpatialFixture());
  await page.getByText("fixture-espacial-assimetrica.gltf", { exact: true }).first().waitFor();
  await page.waitForTimeout(350);

  // Verify cube faces have axis-bound data-axis attributes
  const cubeAxes = await page.evaluate(() => {
    const hits = [...document.querySelectorAll(".gg-cube-point--1")];
    return Object.fromEntries(hits.map((el) => [el.getAttribute("data-short"), el.getAttribute("data-axis")]));
  });
  assert.deepEqual(cubeAxes, { DIR: "X", ESQ: "X", FRT: "Y", POS: "Y", SUP: "Z", INF: "Z" });
  report.spatialChecks.cubeAxes = cubeAxes;

  await shot(page, "12-cube-colored-perspective.png");
  report.screenshots.push("12-cube-colored-perspective.png");

  // Switch to Orthographic Top view via Vistas -> Superior and numerically verify screen projection!
  await page.getByRole("button", { name: "Vistas", exact: true }).click();
  await page.getByRole("combobox", { name: "Orientação" }).selectOption("top");
  await page.getByRole("button", { name: "Vistas", exact: true }).click();
  await page.waitForTimeout(450);

  const topProjectionCheck = await page.evaluate(() => {
    const { camera, pose } = window.__akgFrame;
    const m = camera.matrixWorldInverse.elements;
    const p = camera.projectionMatrix.elements;
    const apply = (mat, v) => [0, 1, 2, 3].map((i) => mat[i] * v[0] + mat[i + 4] * v[1] + mat[i + 8] * v[2] + mat[i + 12] * v[3]);
    const ndc = (x, y, z) => {
      const [px, py, pz, w] = apply(p, apply(m, [x, y, z, 1]));
      return { x: px / w, y: py / w, z: pz / w };
    };
    const origin = ndc(0, 0, 0);
    const plusX = ndc(4, 0, 0);     // CAD +X -> Three +X
    const plusY = ndc(0, 0, -3);    // CAD +Y -> Three -Z (MUST be UP: ndc.y > origin.y!)
    const plusZ = ndc(0, 5, 0);     // CAD +Z -> Three +Y (MUST be closer: ndc.z < origin.z!)
    return { projection: pose.projection, up: pose.up, origin, plusX, plusY, plusZ };
  });
  assert.equal(topProjectionCheck.projection, "orthographic");
  assert.ok(topProjectionCheck.plusX.x > topProjectionCheck.origin.x, "Browser Top: +X must project right");
  assert.ok(topProjectionCheck.plusY.y > topProjectionCheck.origin.y, "Browser Top: +Y must project UP");
  assert.ok(topProjectionCheck.plusZ.z < topProjectionCheck.origin.z, "Browser Top: +Z must point toward viewer");
  report.spatialChecks.topOrthographic = topProjectionCheck;

  await shot(page, "13-top-ortho-axes-validated.png");
  report.screenshots.push("13-top-ortho-axes-validated.png");

  // Quick smoke verify IFC & SKP still load cleanly without errors
  await picker.setInputFiles({
    name: "edificio-sintetico.ifc",
    mimeType: "application/octet-stream",
    buffer: Buffer.from(createIfcFixture({ details: true })),
  });
  await page.getByText("edificio-sintetico.ifc", { exact: true }).first().waitFor({ timeout: 25_000 });
  await picker.setInputFiles({
    name: "estudo-sintetico.skp",
    mimeType: "application/octet-stream",
    buffer: Buffer.from(createSketchUpFixture({ container: "vff" })),
  });
  await page.getByText("estudo-sintetico.skp", { exact: true }).first().waitFor({ timeout: 25_000 });

  // 11. 7-Resolution Notebook, Tablet & Smartphone Matrix (1920, 1440, 1366, 1280, 1024, 768, 375)
  const matrix = [
    { name: "1920x1080", width: 1920, height: 1080, touch: false },
    { name: "1440x900", width: 1440, height: 900, touch: false },
    { name: "1366x768-notebook", width: 1366, height: 768, touch: false },
    { name: "1280x720-notebook", width: 1280, height: 720, touch: false },
    { name: "1024x768-tablet-landscape", width: 1024, height: 768, touch: true },
    { name: "768x1024-tablet-portrait", width: 768, height: 1024, touch: true },
    { name: "375x812-smartphone", width: 375, height: 812, touch: true },
  ];

  for (const res of matrix) {
    const rCtx = await browser.newContext({
      viewport: { width: res.width, height: res.height },
      hasTouch: res.touch,
      isMobile: res.width < 768,
      colorScheme: "light",
      reducedMotion: "reduce",
    });
    await rCtx.addInitScript(() => {
      window.addEventListener("geogen-camera-frame", ({ detail }) => {
        window.__akgFrame = detail;
      });
    });
    const rPage = await rCtx.newPage();
    rPage.on("pageerror", (err) => report.pageErrors.push(`${res.name}: ${err.message}`));
    await rPage.goto(origin + "/viewer?demo=pavilhao");
    await rPage.getByRole("combobox", { name: "Workspace", exact: true }).waitFor();
    await rPage.locator(".gg-viewport canvas").first().waitFor({ state: "visible" });
    await rPage.waitForFunction(() => Boolean(window.__akgFrame?.render?.draws > 0), null, { timeout: 15_000 });
    const overflow = await checkOverflow(rPage, res.name);

    // Check that upper tools and Navigation Cube never overlap horizontally
    const overlapCheck = await rPage.evaluate(() => {
      const tools = document.querySelector(".gg-v05-tools")?.getBoundingClientRect();
      const cube = document.querySelector(".gg-view-cube")?.getBoundingClientRect();
      const toolbar = document.querySelector(".gg-toolbar")?.getBoundingClientRect();
      const precision = document.querySelector(".akg-precision-tab")?.getBoundingClientRect();
      const overlap = (a, b) =>
        Boolean(a && b && a.right > b.left + 1 && a.left < b.right - 1 && a.bottom > b.top + 1 && a.top < b.bottom - 1);
      return {
        toolsCubeOverlap: overlap(tools, cube),
        toolbarPrecisionOverlap: overlap(toolbar, precision),
      };
    });
    assert.equal(overlapCheck.toolsCubeOverlap, false, `Sobreposição toolbar/cubo em ${res.name}`);
    assert.equal(overlapCheck.toolbarPrecisionOverlap, false, `Sobreposição barra inferior/Precisão em ${res.name}`);

    report.resolutions.push({ ...res, overflow, ...overlapCheck });

    if (res.name === "1366x768-notebook") {
      await rPage.locator(".akg-precision-tab").click();
      await rPage.locator("#akg-precision-drawer").waitFor({ state: "visible" });
      await checkOverflow(rPage, "1366x768-precision-open");
      await shot(rPage, "14-notebook-1366x768.png");
      report.screenshots.push("14-notebook-1366x768.png");
      report.audits.push(await audit(rPage, "notebook-1366x768"));
    } else if (res.name === "1280x720-notebook") {
      await shot(rPage, "15-notebook-1280x720.png");
      report.screenshots.push("15-notebook-1280x720.png");
    } else if (res.name === "1024x768-tablet-landscape") {
      await rPage.getByRole("button", { name: "Seleção retangular", exact: true }).tap();
      const tb = await rPage.locator(".gg-viewport canvas").first().boundingBox();
      assert.ok(tb);
      await rPage.touchscreen.tap(tb.x + 90, tb.y + 150);
      await rPage.touchscreen.tap(tb.x + tb.width - 90, tb.y + tb.height - 170);
      await rPage.getByRole("button", { name: "Consultar candidatos" }).tap();
      await checkOverflow(rPage, "tablet-landscape-window");
      const cadDockOverlap = await rPage.evaluate(() => {
        const a = document.querySelector(".akg-cad-dock")?.getBoundingClientRect();
        const b = document.querySelector(".akg-precision-tab")?.getBoundingClientRect();
        return Boolean(a && b && a.right > b.left + 1 && a.left < b.right - 1 && a.bottom > b.top + 1 && a.top < b.bottom - 1);
      });
      assert.equal(cadDockOverlap, false, "Sobreposição entre dock CAD e aba Precisão em tablet landscape");
      await shot(rPage, "16-tablet-landscape-1024x768.png");
      report.screenshots.push("16-tablet-landscape-1024x768.png");
      report.audits.push(await audit(rPage, "tablet-landscape-1024x768"));
    } else if (res.name === "768x1024-tablet-portrait") {
      await rPage.locator(".akg-precision-tab").tap();
      await rPage.locator("#akg-precision-drawer").waitFor({ state: "visible" });
      await checkOverflow(rPage, "tablet-portrait-precision");
      await shot(rPage, "17-tablet-portrait-768x1024.png");
      report.screenshots.push("17-tablet-portrait-768x1024.png");
      report.audits.push(await audit(rPage, "tablet-portrait-768x1024"));
    } else if (res.name === "375x812-smartphone") {
      await shot(rPage, "18-smartphone-375x812.png");
      report.screenshots.push("18-smartphone-375x812.png");
    }
    await rCtx.close();
  }

  await ctx.close();
  await writeFile(join(outDir, "ux-report.json"), JSON.stringify(report, null, 2) + "\n");
  assert.deepEqual(report.pageErrors, [], "Page errors: " + report.pageErrors.join("; "));
  assert.deepEqual(report.externalRequests, [], "External requests: " + report.externalRequests.join("; "));
  const allViolations = report.audits.flatMap((a) => a.violations);
  assert.deepEqual(allViolations, [], "Axe violations: " + JSON.stringify(report.audits, null, 2));
  console.log(
    "AKG V0.15 CAD Redesign & Spatial QA passed!",
    JSON.stringify({
      screenshots: report.screenshots.length,
      resolutions: report.resolutions.length,
      audits: report.audits.length,
    }),
  );
} finally {
  await browser?.close();
  server?.kill();
}
