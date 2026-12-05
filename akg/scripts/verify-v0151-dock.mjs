import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";
import createRhino from "rhino3dm";
import { createIfcFixture, ifcBytes } from "./ifc-fixture.mjs";
import { createRhinoFixture } from "./rhino-fixture.mjs";
import { createSketchUpFixture } from "./sketchup-fixture.mjs";

const akgDir = fileURLToPath(new URL("../", import.meta.url));
const evidenceDir = join(akgDir, "..", "docs", "v0151", "evidence", "dock");
const port = process.env.AKG_V0151_DOCK_PORT ?? "3518";
const origin = "http://127.0.0.1:" + port;

const positions = new Float32Array([
  -3, -2, -1.6, 3, -2, -1.6, 3, 2, -1.6, -3, 2, -1.6,
  -3, -2, 1.6, 3, -2, 1.6, 3, 2, 1.6, -3, 2, 1.6,
]);
const indices = new Uint16Array([
  0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4,
  3, 7, 6, 3, 6, 2, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5,
]);
const bin = Buffer.concat([Buffer.from(positions.buffer), Buffer.from(indices.buffer)]);
const glbGenericFixture = {
  name: "pavilhao-generico.gltf",
  mimeType: "model/gltf+json",
  buffer: Buffer.from(
    JSON.stringify({
      asset: { version: "2.0" },
      buffers: [{ byteLength: bin.length, uri: "data:application/octet-stream;base64," + bin.toString("base64") }],
      bufferViews: [
        { buffer: 0, byteLength: positions.byteLength },
        { buffer: 0, byteOffset: positions.byteLength, byteLength: indices.byteLength },
      ],
      accessors: [
        { bufferView: 0, componentType: 5126, count: 8, type: "VEC3", min: [-3, -2, -1.6], max: [3, 2, 1.6] },
        { bufferView: 1, componentType: 5123, count: indices.length, type: "SCALAR" },
      ],
      meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
      nodes: [{ name: "Bloco genérico", mesh: 0 }],
      scenes: [{ nodes: [0] }],
      scene: 0,
    })
  ),
};

async function waitForServer(url) {
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(url)).ok) return;
    } catch { /* wait */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("Server did not start at " + url);
}

function rectIntersection(a, b) {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.width, b.x + b.width);
  const y2 = Math.min(a.y + a.height, b.y + b.height);
  const w = Math.max(0, x2 - x1);
  const h = Math.max(0, y2 - y1);
  return { w, h, area: w * h };
}

async function inspectBottomDock(page, label, { expectSameRow = false, expectVisibleStatus = true } = {}) {
  const metrics = await page.evaluate(() => {
    const pick = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const style = getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") return null;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return null;
      return {
        x: r.x,
        y: r.y,
        width: r.width,
        height: r.height,
        right: r.right,
        bottom: r.bottom,
        text: el.textContent?.trim() ?? "",
      };
    };
    const dock = document.querySelector(".akg-bottom-dock");
    const precScroll = document.querySelector(".akg-precision-inline__scroll");
    const mainBar = document.querySelector(".gg-toolbar");
    return {
      scrollW: document.documentElement.scrollWidth,
      innerW: window.innerWidth,
      tier: dock?.getAttribute("data-tier") ?? null,
      rowLayout: dock?.getAttribute("data-row-layout") ?? null,
      precisionMode: dock?.getAttribute("data-precision-mode") ?? null,
      toolbarDensity: dock?.getAttribute("data-toolbar-density") ?? null,
      precClipped: precScroll ? precScroll.scrollWidth > precScroll.clientWidth + 2 : false,
      toolbarClipped: mainBar ? mainBar.scrollWidth > mainBar.clientWidth + 2 : false,
      viewport: pick(".gg-viewport"),
      precision: pick(".akg-precision-tray"),
      toolbar: pick(".gg-toolbar"),
      status: pick(".gg-viewport-status"),
      selectionBar: pick(".akg-selection-bar"),
      markupBar: pick(".akg-markup-bar"),
      precisionBanner: pick(".akg-precision-banner"),
      cadDock: pick(".akg-cad-dock"),
    };
  });

  assert.ok(
    metrics.scrollW <= metrics.innerW + 1,
    `[${label}] Horizontal overflow: scrollW=${metrics.scrollW} > innerW=${metrics.innerW}`
  );
  assert.ok(metrics.viewport, `[${label}] Viewport must be visible`);
  assert.ok(metrics.toolbar, `[${label}] Main Toolbar must be visible`);

  if (expectVisibleStatus) {
    assert.ok(metrics.status, `[${label}] Visible count status must be visible`);
    assert.ok(metrics.status.width >= 38 && metrics.status.height >= 32, `[${label}] Status badge too small: ${JSON.stringify(metrics.status)}`);
    assert.ok(
      metrics.status.x >= metrics.viewport.x - 1 &&
      metrics.status.right <= metrics.viewport.right + 1,
      `[${label}] Visible count clipped outside viewport: status=${JSON.stringify(metrics.status)}, vp=${JSON.stringify(metrics.viewport)}`
    );
  }

  const modules = [
    ["precision", metrics.precision],
    ["toolbar", metrics.toolbar],
    ["status", metrics.status],
    ["selectionBar", metrics.selectionBar],
    ["markupBar", metrics.markupBar],
    ["precisionBanner", metrics.precisionBanner],
    ["cadDock", metrics.cadDock],
  ].filter(([, rect]) => Boolean(rect));

  for (let i = 0; i < modules.length; i++) {
    for (let j = i + 1; j < modules.length; j++) {
      const [nameA, rectA] = modules[i];
      const [nameB, rectB] = modules[j];
      const inter = rectIntersection(rectA, rectB);
      assert.ok(
        inter.w <= 1 || inter.h <= 1,
        `[${label}] Bounding-box overlap between ${nameA} and ${nameB}: ${inter.w.toFixed(1)}x${inter.h.toFixed(1)}px | ${nameA}=${JSON.stringify(rectA)} | ${nameB}=${JSON.stringify(rectB)}`
      );
    }
  }

  if (expectSameRow && metrics.precision && metrics.toolbar) {
    assert.equal(metrics.precClipped, false, `[${label}] Precision scroll area clipped on wide single-row layout`);
    assert.equal(metrics.toolbarClipped, false, `[${label}] Main Toolbar clipped on wide single-row layout`);
    assert.ok(
      metrics.precision.right <= metrics.toolbar.x + 1,
      `[${label}] Precision must sit left of Main Toolbar on same row: prec.right=${metrics.precision.right}, tb.x=${metrics.toolbar.x}`
    );
    assert.ok(
      Math.abs(metrics.precision.y - metrics.toolbar.y) <= 2,
      `[${label}] Precision and Main Toolbar must share vertical alignment: prec.y=${metrics.precision.y}, tb.y=${metrics.toolbar.y}`
    );
    assert.ok(
      Math.abs(metrics.precision.height - metrics.toolbar.height) <= 2,
      `[${label}] Precision and Main Toolbar must share compatible height: prec.h=${metrics.precision.height}, tb.h=${metrics.toolbar.height}`
    );
    if (metrics.status) {
      assert.ok(
        metrics.toolbar.right <= metrics.status.x + 1,
        `[${label}] Visible count must sit right of Main Toolbar: tb.right=${metrics.toolbar.right}, status.x=${metrics.status.x}`
      );
      assert.ok(
        Math.abs(metrics.status.y - metrics.toolbar.y) <= 2,
        `[${label}] Visible count and Main Toolbar must share vertical alignment`
      );
      assert.ok(
        Math.abs(metrics.status.height - metrics.toolbar.height) <= 2,
        `[${label}] Visible count and Main Toolbar must share compatible height`
      );
    }
  }

  return {
    label,
    tier: metrics.tier,
    rowLayout: metrics.rowLayout,
    precisionMode: metrics.precisionMode,
    toolbarDensity: metrics.toolbarDensity,
    viewportW: Math.round(metrics.viewport.width),
    precisionRect: metrics.precision ? { x: Math.round(metrics.precision.x), y: Math.round(metrics.precision.y), w: Math.round(metrics.precision.width), h: Math.round(metrics.precision.height) } : null,
    toolbarRect: { x: Math.round(metrics.toolbar.x), y: Math.round(metrics.toolbar.y), w: Math.round(metrics.toolbar.width), h: Math.round(metrics.toolbar.height) },
    statusRect: metrics.status ? { x: Math.round(metrics.status.x), y: Math.round(metrics.status.y), w: Math.round(metrics.status.width), h: Math.round(metrics.status.height), text: metrics.status.text } : null,
  };
}

await mkdir(evidenceDir, { recursive: true });
const server = spawn(
  process.execPath,
  [join(akgDir, "node_modules/next/dist/bin/next"), "start", "-H", "127.0.0.1", "-p", port],
  { cwd: akgDir, stdio: "pipe" }
);

const report = { checks: [], formats: [], audits: [], cameraStableOnExpand: false, errors: [] };

try {
  await waitForServer(origin + "/viewer/");
  const browser = await chromium.launch({
    channel: process.env.PLAYWRIGHT_CHANNEL ?? "chrome",
    headless: true,
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });

  // 1. Primary 1440x900 Dark (GeoGen 18 vis. + Explodir) — Panels Closed & Open, Collapsed & Expanded, States, Units, Snaps, Camera Stability
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: "dark" });
    await ctx.addInitScript(() => {
      window.framesAKG = [];
      window.addEventListener("geogen-camera-frame", ({ detail }) => {
        window.framesAKG.push(detail.pose);
      });
    });
    const page = await ctx.newPage();
    page.on("pageerror", (err) => report.errors.push(err.message));
    await page.goto(origin + "/viewer/?demo=pavilhao");
    await page.getByRole("button", { name: "Walk livre", exact: true }).waitFor({ timeout: 15000 });
    await page.waitForFunction(() => window.framesAKG.length > 0);
    await page.waitForTimeout(300);

    // Close both panels first to test full 1440 wide viewport
    await page.keyboard.press("[");
    await page.keyboard.press("]");
    await page.waitForTimeout(250);

    // Collapsed on 1440 wide (Dark)
    report.checks.push(await inspectBottomDock(page, "1440x900-dark-closed-collapsed", { expectSameRow: true }));
    await page.screenshot({ path: join(evidenceDir, "02-after-collapsed-1440-dark.png") });

    // Verify camera stability + no auto-measure on Precision expand
    const poseBefore = await page.evaluate(() => window.framesAKG.at(-1));
    await page.locator(".akg-precision-tab").click();
    await page.locator("#akg-precision-drawer").waitFor({ state: "visible" });
    await page.waitForTimeout(250);
    const poseAfter = await page.evaluate(() => window.framesAKG.at(-1));
    assert.deepEqual(poseAfter.position, poseBefore.position, "Expanding Precision must not move camera");
    assert.equal(await page.locator(".akg-precision-banner").count(), 0, "Expanding Precision must not auto-start measurement");
    report.cameraStableOnExpand = true;

    // Expanded horizontally on 1440 wide (Dark)
    report.checks.push(await inspectBottomDock(page, "1440x900-dark-closed-expanded", { expectSameRow: true }));
    await page.screenshot({ path: join(evidenceDir, "03-after-expanded-1440-dark.png") });

    // Audit accessibility of expanded bottom dock
    const axeDark = await new AxeBuilder({ page })
      .include(".akg-bottom-dock")
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    report.audits.push({ label: "1440x900-dark-expanded", violations: axeDark.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) })) });

    // Test changing snap count & units without breaking layout
    await page.getByRole("button", { name: "Extremo", exact: true }).click();
    await page.getByRole("button", { name: "Face", exact: true }).click();
    await page.getByLabel("Unidade de precisão").selectOption("m");
    await page.locator(".akg-precision-tab").click(); // collapse
    await page.waitForTimeout(150);
    const tabTextChanged = await page.locator(".akg-precision-tab").innerText();
    assert.match(tabTextChanged, /OSNAP 5/, `Expected updated snap count 5, got: ${tabTextChanged}`);
    assert.match(tabTextChanged, /m/, `Expected updated unit m, got: ${tabTextChanged}`);
    // Restore
    await page.locator(".akg-precision-tab").click();
    await page.getByRole("button", { name: "Extremo", exact: true }).click();
    await page.getByRole("button", { name: "Face", exact: true }).click();
    await page.getByLabel("Unidade de precisão").selectOption("mm");
    await page.locator(".akg-precision-tab").click();

    // Test OSNAP global off/on
    await page.locator(".akg-precision-tab").click();
    await page.getByRole("button", { name: /^OSNAP/ }).click();
    await page.locator(".akg-precision-tab").click();
    assert.match(await page.locator(".akg-precision-tab").innerText(), /OSNAP off/);
    await page.locator(".akg-precision-tab").click();
    await page.getByRole("button", { name: /^OSNAP/ }).click();
    await page.locator(".akg-precision-tab").click();

    // Test with right panel open (the exact 1143px / ~1090px zone where overlap happened!)
    await page.keyboard.press("]");
    await page.waitForTimeout(250);
    report.checks.push(await inspectBottomDock(page, "1440x900-dark-right-panel-collapsed", { expectSameRow: true }));
    await page.screenshot({ path: join(evidenceDir, "05-theme-dark-1440-panel-open.png") });

    // Test with BOTH panels open at 1440x900
    await page.keyboard.press("[");
    await page.waitForTimeout(250);
    report.checks.push(await inspectBottomDock(page, "1440x900-dark-both-panels-collapsed", { expectSameRow: true }));
    await page.locator(".akg-precision-tab").click();
    await page.waitForTimeout(200);
    report.checks.push(await inspectBottomDock(page, "1440x900-dark-both-panels-expanded"));
    await page.locator(".akg-precision-tab").click();

    // Test Active Selection state (selection bar + visibility buttons)
    const canvasBox = await page.locator(".gg-viewport canvas").boundingBox();
    await page.mouse.click(canvasBox.x + canvasBox.width / 2, canvasBox.y + canvasBox.height / 2);
    await page.waitForTimeout(250);
    report.checks.push(await inspectBottomDock(page, "1440x900-active-selection"));
    await page.keyboard.press("Escape");

    // Test Active Measurement state
    await page.getByRole("button", { name: "Escolher modo de medição", exact: true }).click();
    await page.getByRole("button", { name: "Ponto a ponto", exact: true }).click();
    await page.locator(".akg-precision-tab").click();
    await page.waitForTimeout(200);
    assert.equal(await page.locator(".akg-precision-banner").count(), 1, "Active measurement banner must remain visible while Precision bar is open");
    report.checks.push(await inspectBottomDock(page, "1440x900-active-measurement"));
    await page.keyboard.press("Escape");
    await page.locator(".akg-precision-tab").click();

    // Test Active Markup state
    await page.getByRole("button", { name: "Anotações", exact: true }).click();
    await page.locator(".akg-markup-bar").waitFor({ state: "visible" });
    report.checks.push(await inspectBottomDock(page, "1440x900-active-markup-collapsed"));
    await page.locator(".akg-precision-tab").click();
    await page.waitForTimeout(200);
    report.checks.push(await inspectBottomDock(page, "1440x900-active-markup-expanded"));
    await page.locator(".akg-precision-tab").click();
    await page.getByRole("button", { name: "Sair de anotações", exact: true }).click();

    await ctx.close();
  }

  // 2. Light Theme 1440x900 (GeoGen 18 vis.) — Collapsed & Expanded + Axe
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: "light" });
    const page = await ctx.newPage();
    page.on("pageerror", (err) => report.errors.push(err.message));
    await page.goto(origin + "/viewer/?demo=pavilhao");
    await page.getByRole("button", { name: "Walk livre", exact: true }).waitFor({ timeout: 15000 });
    await page.keyboard.press("[");
    await page.keyboard.press("]");
    await page.waitForTimeout(250);

    report.checks.push(await inspectBottomDock(page, "1440x900-light-collapsed", { expectSameRow: true }));
    await page.locator(".akg-precision-tab").click();
    await page.waitForTimeout(220);
    report.checks.push(await inspectBottomDock(page, "1440x900-light-expanded", { expectSameRow: true }));
    const axeLight = await new AxeBuilder({ page })
      .include(".akg-bottom-dock")
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    report.audits.push({ label: "1440x900-light-expanded", violations: axeLight.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) })) });
    await page.screenshot({ path: join(evidenceDir, "04-theme-light-1440-expanded.png") });
    await ctx.close();
  }

  // 3. Full 7-Resolution Responsive Matrix (GeoGen 18 vis. with Explodir)
  const resolutions = [
    { name: "desktop-1920x1080", w: 1920, h: 1080, touch: false, scheme: "dark", expectSameRowCollapsed: true, expectSameRowExpanded: true, file: "03b-desktop-1920x1080-panels-expanded.png" },
    { name: "notebook-1366x768", w: 1366, h: 768, touch: false, scheme: "light", expectSameRowCollapsed: true, expectSameRowExpanded: false, file: "06-notebook-1366x768-panels-open.png" },
    { name: "notebook-1280x720", w: 1280, h: 720, touch: false, scheme: "dark", expectSameRowCollapsed: false, expectSameRowExpanded: false, file: "06b-notebook-1280x720-panels-open.png" },
    { name: "tablet-landscape-1024x768", w: 1024, h: 768, touch: true, scheme: "dark", expectSameRowCollapsed: true, expectSameRowExpanded: false, file: "07-tablet-landscape-1024x768.png" },
    { name: "tablet-portrait-768x1024", w: 768, h: 1024, touch: true, scheme: "light", expectSameRowCollapsed: false, expectSameRowExpanded: false, file: "08-narrow-viewport-768x1024.png" },
    { name: "mobile-375x812", w: 375, h: 812, touch: true, scheme: "dark", expectSameRowCollapsed: false, expectSameRowExpanded: false, file: "09-mobile-375x812.png" },
  ];

  for (const vp of resolutions) {
    const ctx = await browser.newContext({
      viewport: { width: vp.w, height: vp.h },
      hasTouch: vp.touch,
      isMobile: vp.w <= 480,
      colorScheme: vp.scheme,
    });
    const page = await ctx.newPage();
    page.on("pageerror", (err) => report.errors.push(err.message));
    await page.goto(origin + "/viewer/?demo=pavilhao");
    await page.getByRole("button", { name: "Walk livre", exact: true }).waitFor({ timeout: 15000 });
    await page.waitForTimeout(300);

    // Collapsed check
    report.checks.push(
      await inspectBottomDock(page, `${vp.name}-collapsed`, { expectSameRow: vp.expectSameRowCollapsed })
    );
    if (vp.name === "notebook-1366x768" || vp.name === "tablet-landscape-1024x768") {
      await page.screenshot({ path: join(evidenceDir, vp.file) });
    }

    // Expanded check
    if (vp.touch) await page.locator(".akg-precision-tab").tap();
    else await page.locator(".akg-precision-tab").click();
    await page.locator("#akg-precision-drawer").waitFor({ state: "visible" });
    await page.waitForTimeout(220);

    report.checks.push(
      await inspectBottomDock(page, `${vp.name}-expanded`, { expectSameRow: vp.expectSameRowExpanded })
    );
    if (vp.name !== "notebook-1366x768" && vp.name !== "tablet-landscape-1024x768") {
      await page.screenshot({ path: join(evidenceDir, vp.file) });
    }

    await ctx.close();
  }

  // 4. All 5 Model Formats Matrix (GLB generic, GeoGen, Rhino 3DM, IFC, SketchUp SKP)
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: "dark" });
    const page = await ctx.newPage();
    page.on("pageerror", (err) => report.errors.push(err.message));
    await page.goto(origin + "/viewer/");
    const picker = page.locator('input[type="file"][accept*=".skp"]').first();

    const rhino = await createRhino();
    const rhinoFixture = await createRhinoFixture(rhino, { count: 2 });
    const ifcStep = createIfcFixture({ count: 2, details: true });
    const skpBytes = createSketchUpFixture({ container: "classic", repeat: 2 });

    const formatCases = [
      { name: "glb-generic", files: glbGenericFixture },
      { name: "geogen-manifest", files: ["pavilhao-explosao.glb", "pavilhao-explosao.manifest.json"].map((f) => join(akgDir, "public/demos", f)), expectExplode: true },
      { name: "rhino-3dm", files: { name: "dock-test.3dm", mimeType: "application/octet-stream", buffer: Buffer.from(rhinoFixture.bytes) }, expectCenterSnap: true },
      { name: "ifc-bim", files: { name: "dock-test.ifc", mimeType: "application/octet-stream", buffer: Buffer.from(ifcBytes(ifcStep)) } },
      { name: "sketchup-skp", files: { name: "dock-test.skp", mimeType: "application/octet-stream", buffer: Buffer.from(skpBytes) } },
    ];

    for (const fc of formatCases) {
      await picker.setInputFiles(fc.files);
      await page.locator(".gg-viewport canvas").waitFor({ state: "visible", timeout: 20000 });
      await page.locator(".gg-toolbar").waitFor({ state: "visible", timeout: 20000 });
      await page.waitForTimeout(450);

      const explodeCount = await page.getByRole("button", { name: "Explodir", exact: true }).count();
      if (fc.expectExplode) {
        assert.ok(explodeCount > 0, `[${fc.name}] GeoGen model must expose Explodir`);
      }

      const collapsedMetrics = await inspectBottomDock(page, `format-${fc.name}-collapsed`, { expectSameRow: true });
      await page.locator(".akg-precision-tab").click();
      await page.locator("#akg-precision-drawer").waitFor({ state: "visible" });
      await page.waitForTimeout(180);
      if (fc.expectCenterSnap) {
        const centerBtn = page.getByRole("button", { name: "Centro", exact: true });
        assert.equal(await centerBtn.isDisabled(), false, "Rhino 3DM must enable Centro snap");
      }
      const expandedMetrics = await inspectBottomDock(page, `format-${fc.name}-expanded`);
      await page.locator(".akg-precision-tab").click();

      report.formats.push({ format: fc.name, explodeAvailable: explodeCount > 0, collapsed: collapsedMetrics, expanded: expandedMetrics });
    }

    await ctx.close();
  }

  await browser.close();

  assert.deepEqual(report.errors, [], `Page errors occurred: ${JSON.stringify(report.errors)}`);
  for (const audit of report.audits) {
    assert.deepEqual(audit.violations, [], `Axe violations on ${audit.label}: ${JSON.stringify(audit.violations)}`);
  }

  await writeFile(join(evidenceDir, "dock-verification-report.json"), JSON.stringify(report, null, 2));
  console.log(`VERIFIED ${report.checks.length} layout checks, ${report.formats.length} formats, ${report.audits.length} Axe audits — 0 overlaps, 0 overflows, 0 errors.`);
} finally {
  server.kill();
}
