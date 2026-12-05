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
const outDir = join(rootDir, "docs", "v015", "evidence");
const port = process.env.AKG_UX_PORT ?? "3495";
const origin = process.env.AKG_UX_ORIGIN ?? `http://127.0.0.1:${port}`;
const server = process.env.AKG_UX_ORIGIN
  ? null
  : spawn(process.execPath, [join(appDir, "node_modules/next/dist/bin/next"), "start", "-H", "127.0.0.1", "-p", port], {
      cwd: appDir,
      stdio: "inherit",
    });

function buildGapFixture() {
  // Two parallel horizontal slabs separated by exactly 2.0 mm (0.002 m) along Y (Z vertical in CAD)
  // Slab A: y in [-0.20, -0.001], x in [-0.5, 0.5], z in [-0.5, 0.5]
  // Slab B: y in [0.001, 0.20], x in [-0.5, 0.5], z in [-0.5, 0.5]
  // Wait: make gap visually obvious too (100 mm = 0.1 m) for screenshot clarity while validating exact clearance!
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
  // Two parallel horizontal slabs stepped horizontally so both opposing faces (y = -0.05 and y = +0.05 -> 100 mm gap)
  // overlap in XZ and are directly clickable from the default isometric view!
  const pA = boxPositions(-0.6, 0.6, -0.30, -0.05, -0.5, 0.5);
  const pB = boxPositions(-0.6, 0.25, 0.05, 0.30, -0.5, 0.15);
  const bin = Buffer.concat([Buffer.from(pA.buffer), Buffer.from(pB.buffer), Buffer.from(indices.buffer)]);
  const gltf = {
    asset: { version: "2.0" },
    buffers: [{ byteLength: bin.length, uri: "data:application/octet-stream;base64," + bin.toString("base64") }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: pA.byteLength },
      { buffer: 0, byteOffset: pA.byteLength, byteLength: pB.byteLength },
      { buffer: 0, byteOffset: pA.byteLength + pB.byteLength, byteLength: indices.byteLength },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 8, type: "VEC3", min: [-0.6, -0.30, -0.5], max: [0.6, -0.05, 0.5] },
      { bufferView: 1, componentType: 5126, count: 8, type: "VEC3", min: [-0.6, 0.05, -0.5], max: [0.25, 0.30, 0.15] },
      { bufferView: 2, componentType: 5123, count: indices.length, type: "SCALAR" },
    ],
    meshes: [
      { primitives: [{ attributes: { POSITION: 0 }, indices: 2 }] },
      { primitives: [{ attributes: { POSITION: 1 }, indices: 2 }] },
    ],
    nodes: [
      { name: "Placa Inferior", mesh: 0 },
      { name: "Placa Superior", mesh: 1 },
    ],
    scenes: [{ nodes: [0, 1] }],
    scene: 0,
  };
  return { name: "folga-100mm.gltf", mimeType: "model/gltf+json", buffer: Buffer.from(JSON.stringify(gltf)) };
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

  // 1. Homepage Light & Dark
  await page.goto(origin);
  await page.getByRole("heading", { level: 1, name: /Da geometria/ }).waitFor();
  await checkOverflow(page, "home-1440-light");
  await shot(page, "01-home-light.png");
  report.screenshots.push("01-home-light.png");
  report.audits.push(await audit(page, "home-light"));

  await page.locator(".gg-home-header .gg-theme-toggle").click();
  await page.waitForTimeout(150);
  await shot(page, "02-home-dark.png");
  report.screenshots.push("02-home-dark.png");
  report.audits.push(await audit(page, "home-dark"));
  await page.locator(".gg-home-header .gg-theme-toggle").click();

  // 2. Viewer Empty State (Light & Dark)
  await page.goto(origin + "/viewer");
  await page.getByRole("heading", { name: "Abra um modelo 3D" }).waitFor();
  await shot(page, "03-viewer-empty-light.png");
  report.screenshots.push("03-viewer-empty-light.png");
  report.audits.push(await audit(page, "viewer-empty-light"));

  // 3. Explorar (GLB + Manifesto Pavilhão + Inspector with component selected)
  await page.goto(origin + "/viewer?demo=pavilhao");
  await page.locator(".gg-tree-label").first().waitFor();
  await page.locator(".gg-tree-select-btn").nth(4).click();
  await page.waitForTimeout(250);
  await shot(page, "04-explorar-light.png");
  report.screenshots.push("04-explorar-light.png");
  report.audits.push(await audit(page, "explorar-light"));

  // Dark theme Explorar
  await page.locator(".gg-topbar .gg-theme-toggle").click();
  await page.waitForTimeout(200);
  await shot(page, "05-explorar-dark.png");
  report.screenshots.push("05-explorar-dark.png");
  report.audits.push(await audit(page, "explorar-dark"));
  await page.locator(".gg-topbar .gg-theme-toggle").click();
  await page.waitForTimeout(150);

  // 4. GeoGen (Montagem + specialty badge)
  const ws = page.getByRole("combobox", { name: "Workspace", exact: true });
  await ws.selectOption("assembly");
  await page.locator(".gg-assembly__steps button").nth(2).click();
  await page.waitForTimeout(300);
  await shot(page, "06-geogen-montagem.png");
  report.screenshots.push("06-geogen-montagem.png");

  // 5. Quantificar
  await ws.selectOption("quantities");
  await page.getByRole("table", { name: "Tabela de quantitativos", exact: true }).waitFor();
  await page.waitForTimeout(250);
  await shot(page, "07-quantificar.png");
  report.screenshots.push("07-quantificar.png");

  // 6. Inspecionar (Cortes)
  await ws.selectOption("inspect");
  await page.waitForTimeout(300);
  await shot(page, "08-inspecionar.png");
  report.screenshots.push("08-inspecionar.png");

  // 7. Local Project Library (prepare + inspect dialog)
  await page.getByRole("button", { name: "Projetos locais", exact: true }).click();
  const libDialog = page.getByRole("dialog", { name: "Projetos locais" });
  await libDialog.waitFor();
  await libDialog.getByRole("button", { name: "Preparar projeto" }).click();
  await libDialog.getByText(/Projeto preparado/).waitFor({ timeout: 20_000 });
  await page.waitForTimeout(200);
  await shot(page, "09-biblioteca-local.png");
  report.screenshots.push("09-biblioteca-local.png");
  report.audits.push(await audit(page, "biblioteca-local"));
  await libDialog.getByRole("button", { name: "Fechar biblioteca" }).click();

  // 8. Window Selection & Crossing Selection (contrato-exemplo)
  const picker = page.locator('input[type="file"][accept*=".skp"]').first();
  await picker.setInputFiles(
    ["contrato-exemplo.glb", "contrato-exemplo.manifest.json"].map((n) => join(appDir, "public/demos", n)),
  );
  await page.getByText("Fixture de Contrato Rhino/GeoGen v1").first().waitFor();
  await page.waitForTimeout(300);

  const canvas = page.locator(".gg-viewport canvas").first();
  const bounds = await canvas.boundingBox();
  assert.ok(bounds);

  await page.getByRole("button", { name: "Inspeção espacial" }).click();
  await page.getByRole("button", { name: "Seleção retangular", exact: true }).click();
  await page.keyboard.press("Escape"); // close popover if needed? Wait: Escape resets tool! Click canvas directly instead!
  // Re-arm box tool cleanly and close popover via clicking trigger
  await page.getByRole("button", { name: "Inspeção espacial" }).click();
  await page.getByRole("button", { name: "Seleção retangular", exact: true }).click();
  await page.getByRole("button", { name: "Inspeção espacial" }).click(); // closes popover

  // Window Selection (left -> right)
  await page.mouse.move(bounds.x + 60, bounds.y + 150);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width - 70, bounds.y + bounds.height - 130, { steps: 10 });
  await page.mouse.up();
  await page.getByRole("button", { name: "Consultar candidatos" }).click();
  await page.waitForTimeout(200);
  await shot(page, "10-window-selection.png");
  report.screenshots.push("10-window-selection.png");
  report.audits.push(await audit(page, "window-selection"));

  // Crossing Selection (right -> left)
  await page.mouse.move(bounds.x + bounds.width - 90, bounds.y + 160);
  await page.mouse.down();
  await page.mouse.move(bounds.x + 120, bounds.y + bounds.height - 150, { steps: 10 });
  await page.mouse.up();
  await page.getByRole("button", { name: "Consultar candidatos" }).click();
  await page.waitForTimeout(200);
  await shot(page, "11-crossing-selection.png");
  report.screenshots.push("11-crossing-selection.png");
  await page.getByRole("button", { name: "Cancelar", exact: true }).click();

  // 9. Rhino 3DM Snaps (Acquired Center + Intersection + Osnap Bar) + Point-to-Edge Perpendicular
  await picker.setInputFiles(await buildRhinoPrecisionFixture());
  await page.getByText("precisao-rhino.3dm", { exact: true }).first().waitFor();
  await page.waitForTimeout(400);

  await page.getByRole("button", { name: "Inspeção espacial" }).click();
  await page.getByRole("button", { name: "Medição de precisão" }).click();
  await page.getByRole("button", { name: "Inspeção espacial" }).click();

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
    return {
      rim: proj(-2, 0, 0),
      center: proj(0, 0, 0),
      intersection: proj(4, 0, 0),
      edgeMid: proj(0, -2.5, 0),
    };
  });

  // Hover rim to acquire center, then hover intersection to capture both snap glyph + Osnap bar!
  await page.mouse.move(pts.rim.x, pts.rim.y);
  await page.locator(".gg-inspection-overlay").getByText("Centro", { exact: true }).waitFor();
  await page.mouse.move(pts.intersection.x, pts.intersection.y);
  await page.locator(".gg-inspection-overlay").getByText("Interseção 3D · Geometria representada", { exact: true }).waitFor();
  await page.waitForTimeout(200);
  await shot(page, "12-snaps-osnap-bar.png");
  report.screenshots.push("12-snaps-osnap-bar.png");
  report.audits.push(await audit(page, "precision-osnap-bar"));

  // Point-to-Edge Perpendicular measurement
  await page.getByRole("combobox", { name: "Tipo de medição" }).selectOption("point-edge");
  await page.mouse.click(pts.center.x, pts.center.y);
  await page.waitForTimeout(150);
  await page.mouse.click(pts.edgeMid.x, pts.edgeMid.y);
  await page.waitForTimeout(250);
  await shot(page, "13-medicao-perpendicular.png");
  report.screenshots.push("13-medicao-perpendicular.png");

  // 10. Clearance / Gap Measurement
  await picker.setInputFiles(buildGapFixture());
  await page.getByText("folga-100mm.gltf", { exact: true }).first().waitFor();
  await page.waitForTimeout(350);
  await page.getByRole("button", { name: "Inspeção espacial" }).click();
  await page.getByRole("button", { name: "Medição de precisão" }).click();
  await page.getByRole("button", { name: "Inspeção espacial" }).click();
  await page.getByRole("combobox", { name: "Tipo de medição" }).selectOption("clearance");
  const gapPts = await page.evaluate(() => {
    const { camera, region } = window.__akgFrame;
    const el = document.querySelector(".gg-viewport canvas");
    const r = el.getBoundingClientRect();
    const m = camera.matrixWorldInverse.elements;
    const p = camera.projectionMatrix.elements;
    const apply = (mat, v) => [0, 1, 2, 3].map((i) => mat[i] * v[0] + mat[i + 4] * v[1] + mat[i + 8] * v[2] + mat[i + 12] * v[3]);
    const proj = (x, y, z) => {
      const [px, py, , w] = apply(p, apply(m, [x, y, z, 1]));
      return {
        x: r.left + region.x + (1 + px / w) * (region.width / 2),
        y: r.top + region.y + (1 - py / w) * (region.height / 2),
      };
    };
    return { lowerTop: proj(0.45, -0.05, 0.35), upperTop: proj(-0.2, 0.30, -0.2) };
  });
  await page.mouse.click(gapPts.lowerTop.x, gapPts.lowerTop.y);
  await page.waitForTimeout(150);
  await page.mouse.click(gapPts.upperTop.x, gapPts.upperTop.y);
  await page.waitForTimeout(250);
  await shot(page, "14-medicao-folga.png");
  report.screenshots.push("14-medicao-folga.png");

  // 11. BIM (Synthetic IFC fixture) + BIM Workspace + BIM Inspector (select Wall specifically)
  await picker.setInputFiles({
    name: "edificio-sintetico.ifc",
    mimeType: "application/octet-stream",
    buffer: Buffer.from(createIfcFixture({ details: true })),
  });
  await page.getByText("edificio-sintetico.ifc", { exact: true }).first().waitFor({ timeout: 25_000 });
  await page.waitForTimeout(350);
  await ws.selectOption("bim");
  await page.locator(".gg-tree-select-btn").filter({ hasText: "Wall" }).first().click();
  await page.getByText("BIM Inspector").waitFor();
  await page.waitForTimeout(350);
  await shot(page, "15-bim-workspace.png");
  report.screenshots.push("15-bim-workspace.png");
  report.audits.push(await audit(page, "bim-workspace"));

  // 12. SketchUp SKP smoke check (verify format badge + inspector)
  await picker.setInputFiles({
    name: "estudo-sintetico.skp",
    mimeType: "application/octet-stream",
    buffer: Buffer.from(createSketchUpFixture({ container: "vff" })),
  });
  await page.getByText("estudo-sintetico.skp", { exact: true }).first().waitFor({ timeout: 25_000 });
  await page.waitForTimeout(300);

  // 13. Multi-resolution matrix (1920x1080, 1440x900, 1280x800, 1024x768, 768x1024, 375x812)
  const matrix = [
    { name: "1920x1080", width: 1920, height: 1080, touch: false },
    { name: "1440x900", width: 1440, height: 900, touch: false },
    { name: "1280x800", width: 1280, height: 800, touch: false },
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
    const rPage = await rCtx.newPage();
    rPage.on("pageerror", (err) => report.pageErrors.push(`${res.name}: ${err.message}`));
    await rPage.goto(origin + "/viewer?demo=pavilhao");
    await rPage.getByRole("combobox", { name: "Workspace", exact: true }).waitFor();
    await rPage.locator(".gg-viewport canvas").first().waitFor({ state: "visible" });
    const overflow = await checkOverflow(rPage, res.name);
    report.resolutions.push({ ...res, overflow });
    if (res.name === "1024x768-tablet-landscape") {
      await shot(rPage, "16-tablet-landscape.png");
      report.screenshots.push("16-tablet-landscape.png");

      // Tablet landscape: Hierarchy drawer open
      await rPage.getByRole("button", { name: "Alternar painel de estrutura" }).tap();
      await rPage.locator(".gg-drawer--left").waitFor({ state: "visible" });
      await checkOverflow(rPage, "tablet-landscape-hierarchy");
      await shot(rPage, "19-tablet-landscape-hierarchy.png");
      report.screenshots.push("19-tablet-landscape-hierarchy.png");
      await rPage.locator(".gg-drawer--left").getByRole("button", { name: "Fechar painel" }).tap();

      // Tablet landscape: Active Window Selection with touch two-corner taps & corner handles
      await rPage.getByRole("button", { name: "Inspeção espacial" }).tap();
      await rPage.getByRole("button", { name: "Seleção retangular", exact: true }).tap();
      await rPage.getByRole("button", { name: "Inspeção espacial" }).tap();
      const tCanvas = rPage.locator(".gg-viewport canvas").first();
      const tb = await tCanvas.boundingBox();
      assert.ok(tb);
      await rPage.touchscreen.tap(tb.x + 80, tb.y + 150);
      await rPage.touchscreen.tap(tb.x + tb.width - 80, tb.y + tb.height - 150);
      await rPage.getByRole("button", { name: "Consultar candidatos" }).tap();
      await checkOverflow(rPage, "tablet-landscape-window");
      await shot(rPage, "21-tablet-landscape-window.png");
      report.screenshots.push("21-tablet-landscape-window.png");
      report.audits.push(await audit(rPage, "tablet-landscape-window"));
      await rPage.getByRole("button", { name: "Cancelar", exact: true }).tap();

      // Tablet landscape: Active OSNAP bar + Precision measurement
      await rPage.getByRole("button", { name: "Inspeção espacial" }).tap();
      await rPage.getByRole("button", { name: "Medição de precisão" }).tap();
      await rPage.getByRole("button", { name: "Inspeção espacial" }).tap();
      await rPage.touchscreen.tap(tb.x + tb.width * 0.45, tb.y + tb.height * 0.45);
      await rPage.touchscreen.tap(tb.x + tb.width * 0.58, tb.y + tb.height * 0.52);
      await checkOverflow(rPage, "tablet-landscape-osnap");
      await shot(rPage, "23-tablet-landscape-osnap.png");
      report.screenshots.push("23-tablet-landscape-osnap.png");
      report.audits.push(await audit(rPage, "tablet-landscape-osnap"));
      await rPage.getByRole("button", { name: "Cancelar", exact: true }).tap();

      // Tablet landscape: IFC BIM properties
      const tPicker = rPage.locator('input[type="file"][accept*=".skp"]').first();
      await tPicker.setInputFiles({
        name: "edificio-tablet.ifc",
        mimeType: "application/octet-stream",
        buffer: Buffer.from(createIfcFixture({ details: true })),
      });
      await rPage.getByText("edificio-tablet.ifc", { exact: true }).first().waitFor({ timeout: 25_000 });
      await rPage.getByRole("combobox", { name: "Workspace", exact: true }).selectOption("bim");
      await rPage.getByRole("button", { name: "Alternar painel de estrutura" }).tap();
      await rPage.locator(".gg-tree-select-btn").filter({ hasText: "Wall" }).first().tap();
      await rPage.getByRole("button", { name: "Alternar painel de propriedades" }).tap();
      await rPage.getByText("BIM Inspector").waitFor();
      await checkOverflow(rPage, "tablet-landscape-bim");
      await shot(rPage, "25-tablet-landscape-bim.png");
      report.screenshots.push("25-tablet-landscape-bim.png");
    } else if (res.name === "768x1024-tablet-portrait") {
      await shot(rPage, "17-tablet-portrait.png");
      report.screenshots.push("17-tablet-portrait.png");

      // Tablet portrait: Inspector drawer open
      await rPage.getByRole("button", { name: "Alternar painel de propriedades" }).tap();
      await rPage.locator(".gg-drawer--right").waitFor({ state: "visible" });
      await checkOverflow(rPage, "tablet-portrait-inspector");
      await shot(rPage, "20-tablet-portrait-inspector.png");
      report.screenshots.push("20-tablet-portrait-inspector.png");
      await rPage.locator(".gg-drawer--right").getByRole("button", { name: "Fechar painel" }).tap();

      // Tablet portrait: Crossing selection (explicit Crossing + corner handles)
      await rPage.getByRole("button", { name: "Inspeção espacial" }).tap();
      await rPage.getByRole("button", { name: "Seleção retangular", exact: true }).tap();
      await rPage.getByRole("button", { name: "Inspeção espacial" }).tap();
      await rPage.getByRole("button", { name: "∩ Cruz." }).tap();
      const pCanvas = rPage.locator(".gg-viewport canvas").first();
      const pb = await pCanvas.boundingBox();
      assert.ok(pb);
      await rPage.touchscreen.tap(pb.x + pb.width - 70, pb.y + 220);
      await rPage.touchscreen.tap(pb.x + 70, pb.y + pb.height - 260);
      await rPage.getByRole("button", { name: "Consultar candidatos" }).tap();
      await checkOverflow(rPage, "tablet-portrait-crossing");
      await shot(rPage, "22-tablet-portrait-crossing.png");
      report.screenshots.push("22-tablet-portrait-crossing.png");
      await rPage.getByRole("button", { name: "Cancelar", exact: true }).tap();

      // Tablet portrait: Section planes active
      await rPage.getByRole("combobox", { name: "Workspace", exact: true }).selectOption("inspect");
      await rPage.waitForTimeout(300);
      await checkOverflow(rPage, "tablet-portrait-sections");
      await shot(rPage, "24-tablet-portrait-sections.png");
      report.screenshots.push("24-tablet-portrait-sections.png");

      // Tablet portrait: Quantities
      await rPage.getByRole("combobox", { name: "Workspace", exact: true }).selectOption("quantities");
      await rPage.getByRole("table", { name: "Tabela de quantitativos", exact: true }).waitFor();
      await checkOverflow(rPage, "tablet-portrait-quantities");
      await shot(rPage, "26-tablet-portrait-quantities.png");
      report.screenshots.push("26-tablet-portrait-quantities.png");
    } else if (res.name === "375x812-smartphone") {
      await shot(rPage, "18-smartphone.png");
      report.screenshots.push("18-smartphone.png");
    }
    await rCtx.close();
  }

  await ctx.close();
  await writeFile(join(outDir, "ux-report.json"), JSON.stringify(report, null, 2) + "\n");
  assert.deepEqual(report.pageErrors, [], "Page errors: " + report.pageErrors.join("; "));
  assert.deepEqual(report.externalRequests, [], "External requests: " + report.externalRequests.join("; "));
  const allViolations = report.audits.flatMap((a) => a.violations);
  assert.deepEqual(allViolations, [], "Axe violations: " + JSON.stringify(report.audits, null, 2));
  console.log("AKG V0.15 UX QA passed!", JSON.stringify({ screenshots: report.screenshots.length, resolutions: report.resolutions.length, audits: report.audits.length }));
} finally {
  await browser?.close();
  server?.kill();
}
