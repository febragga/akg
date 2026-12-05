import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";

const akgDir = fileURLToPath(new URL("../", import.meta.url));
const evidenceDir = join(akgDir, "..", "docs", "v0151", "evidence", "ux");
const port = process.env.AKG_V0151_UX_PORT ?? "3515";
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
const fixture = {
  name: "pavilhao-assimetrico.gltf",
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
      nodes: [{ name: "Pavilhão sintético", mesh: 0 }],
      scenes: [{ nodes: [0] }],
      scene: 0,
    })
  ),
};

async function waitForServer(url) {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch { /* wait */ }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error("Server did not become ready at " + url);
}

async function loadFixture(page) {
  await page.locator('input[aria-label="Abrir GLB / Manifesto"]').setInputFiles(fixture);
  await page.locator(".gg-viewport canvas").waitFor({ state: "visible", timeout: 15000 });
  await page.waitForTimeout(450);
  const box = await page.locator(".gg-viewport canvas").boundingBox();
  assert.ok(box && box.width > 120 && box.height > 120, "Canvas should have valid dimensions");
  return [box.x + box.width / 2, box.y + box.height / 2];
}

async function checkLayout(page, label) {
  const overflow = await page.evaluate(() => ({
    scrollW: document.documentElement.scrollWidth,
    innerW: window.innerWidth,
  }));
  assert.ok(
    overflow.scrollW <= overflow.innerW + 1,
    `Horizontal overflow on ${label}: scrollWidth=${overflow.scrollW} > innerWidth=${overflow.innerW}`
  );
  const boxOf = async (sel) => {
    const loc = page.locator(sel).first();
    return (await loc.count()) > 0 && (await loc.isVisible()) ? loc.boundingBox() : null;
  };
  const intersects = (a, b) =>
    Boolean(
      a &&
      b &&
      a.x < b.x + b.width - 1 &&
      a.x + a.width > b.x + 1 &&
      a.y < b.y + b.height - 1 &&
      a.y + a.height > b.y + 1
    );
  const dock = await boxOf(".gg-toolbar");
  const precision = await boxOf(".akg-precision-tray");
  const status = await boxOf(".gg-viewport-status");
  if (dock && precision) {
    assert.ok(!intersects(precision, dock), `Precision tray overlaps bottom dock on ${label}`);
  }
  if (dock && status) {
    assert.ok(!intersects(status, dock), `Visible count overlaps bottom dock on ${label}`);
  }
  if (precision && status) {
    assert.ok(!intersects(precision, status), `Precision tray overlaps visible count on ${label}`);
  }
  const storyboard = await boxOf(".akg-storyboard");
  if (dock && storyboard) {
    assert.ok(
      storyboard.y + storyboard.height <= dock.y + 1,
      `Storyboard overlaps bottom dock on ${label}: ${storyboard.y + storyboard.height} > ${dock.y}`
    );
  }
  const markupBar = await boxOf(".akg-markup-bar");
  if (dock && markupBar) {
    assert.ok(
      markupBar.y + markupBar.height <= dock.y + 1,
      `Markup creation bar overlaps bottom dock on ${label}: ${markupBar.y + markupBar.height} > ${dock.y}`
    );
  }
}

async function auditToolkit(page, label) {
  const results = await new AxeBuilder({ page })
    .include(".akg-toolkit-panel")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  return {
    label,
    violations: results.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      targets: v.nodes.map((n) => n.target),
    })),
  };
}

await mkdir(evidenceDir, { recursive: true });
const server = spawn(
  process.execPath,
  [join(akgDir, "node_modules/next/dist/bin/next"), "start", "-H", "127.0.0.1", "-p", port],
  { cwd: akgDir, stdio: "pipe" }
);

const report = { viewports: [], cubeTargets: [], audits: [] };

try {
  await waitForServer(origin + "/viewer/");
  const browser = await chromium.launch({
    channel: process.env.PLAYWRIGHT_CHANNEL ?? "chrome",
    headless: true,
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });

  // 1. Desktop 1440x900 Light — Full Before/After Evidence Set + Navigation Cube Target Check
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: "light" });
    const page = await ctx.newPage();
    await page.goto(origin + "/viewer/");
    const [cx, cy] = await loadFixture(page);

    // Verify Navigation Cube toolbar buttons >= 24x24px
    const cubeButtons = await page.locator(".gg-view-cube__ctrl").evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return { label: el.getAttribute("aria-label"), w: Math.round(r.width), h: Math.round(r.height) };
      })
    );
    for (const btn of cubeButtons) {
      assert.ok(btn.w >= 24 && btn.h >= 24, `Cube button too small: ${JSON.stringify(btn)}`);
    }
    report.cubeTargets = cubeButtons;

    // A) Markup active (create 3 markups, select one)
    await page.getByRole("button", { name: "Anotações" }).click();
    const panel = page.getByRole("region", { name: "Anotações no modelo" });
    await panel.waitFor();
    for (const [type, pts] of [["point", 1], ["leader", 2], ["review", 1]]) {
      await panel.getByLabel("Tipo", { exact: true }).selectOption(type);
      await panel.getByRole("button", { name: "Posicionar anotação" }).click();
      await page.mouse.click(cx - 45 + (type === "review" ? 70 : 0), cy - (type === "leader" ? 20 : 0));
      if (pts === 2) await page.mouse.click(cx + 42, cy - 48);
      await page.waitForTimeout(180);
    }
    await panel.getByLabel("Título da anotação").fill("Revisar junta da fachada");
    await panel.getByLabel("Estado da revisão").selectOption("review");
    await panel.getByRole("button", { name: "Salvar anotação" }).click();
    await checkLayout(page, "1440x900-markup-light");
    report.audits.push(await auditToolkit(page, "1440x900-markup-light"));
    await page.screenshot({ path: join(evidenceDir, "01-after-markup-1440-light.png") });
    await panel.getByRole("button", { name: "Fechar", exact: true }).click();

    // B) Precision Bar + Measurement recorded in Contextual Right Inspector
    await page.getByRole("button", { name: "Escolher modo de medição" }).click();
    await page.getByRole("button", { name: "Ponto a ponto" }).click();
    await page.locator(".akg-precision-tab").click();
    await page.mouse.click(cx - 35, cy + 5);
    await page.mouse.click(cx + 38, cy - 14);
    await page.waitForTimeout(250);
    await checkLayout(page, "1440x900-precision-light");
    await page.screenshot({ path: join(evidenceDir, "02-after-precision-1440-light.png") });

    // C) Direct Measurement Mode Popover from Medir split button
    await page.locator(".akg-precision-tab").click();
    await page.getByRole("button", { name: "Escolher modo de medição" }).click();
    await page.getByLabel("Modos de medição rápida").waitFor();
    await page.screenshot({ path: join(evidenceDir, "02b-measure-popover-1440-light.png") });
    await page.keyboard.press("Escape");

    // D) Desktop Walk HUD (side panels auto-collapsed, no directional text buttons)
    await page.getByRole("button", { name: "Walk livre" }).click();
    await page.getByRole("region", { name: "Walk livre" }).waitFor();
    assert.equal(await page.locator(".akg-walk-dpad").count(), 0, "Desktop Walk must not show touch D-pad");
    await checkLayout(page, "1440x900-walk-light");
    report.audits.push(await auditToolkit(page, "1440x900-walk-light"));
    await page.screenshot({ path: join(evidenceDir, "03-after-walk-1440-light.png") });
    await page.getByRole("button", { name: "Restaurar vista anterior" }).click();

    // E) Presentation Editor (Storyboard + Right Scene Inspector)
    await page.getByRole("combobox", { name: "Workspace", exact: true }).selectOption("present");
    await page.getByRole("button", { name: "Criar cena da vista atual" }).click();
    await page.getByRole("button", { name: "Criar cena da vista atual" }).click();
    await checkLayout(page, "1440x900-presentation-editor-light");
    await page.screenshot({ path: join(evidenceDir, "04a-after-presentation-editor-1440-light.png") });

    // F) Presentation Clean Playback HUD
    await page.getByLabel("Apresentação limpa").check();
    await page.getByRole("button", { name: "Reproduzir apresentação" }).click();
    await page.getByRole("region", { name: "Reprodução da apresentação" }).waitFor();
    await page.getByRole("button", { name: "Pausar" }).click();
    await checkLayout(page, "1440x900-presentation-playback-light");
    report.audits.push(await auditToolkit(page, "1440x900-presentation-playback-light"));
    await page.screenshot({ path: join(evidenceDir, "04b-after-presentation-playback-1440-light.png") });
    await page.getByRole("button", { name: "Encerrar apresentação" }).click();
    report.viewports.push({ name: "1440x900 Light", status: "pass" });
    await ctx.close();
  }

  // 2. Dark Theme 1440x900 — Markup + Precision + Presentation Editor
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: "dark" });
    const page = await ctx.newPage();
    await page.goto(origin + "/viewer/");
    await loadFixture(page);
    await page.getByRole("button", { name: "Anotações" }).click();
    await page.locator(".akg-precision-tab").click();
    await checkLayout(page, "1440x900-dark-markup-precision");
    report.audits.push(await auditToolkit(page, "1440x900-dark-markup"));
    await page.screenshot({ path: join(evidenceDir, "06-dark-markup-precision-1440.png") });
    report.viewports.push({ name: "1440x900 Dark", status: "pass" });
    await ctx.close();
  }

  // 3. Matrix across remaining 6 required resolutions with active tools & open panels
  const matrix = [
    { name: "desktop-1920x1080", w: 1920, h: 1080, touch: false, scheme: "light", file: "07-desktop-1920x1080.png" },
    { name: "notebook-1366x768", w: 1366, h: 768, touch: false, scheme: "light", file: "08-notebook-1366x768.png" },
    { name: "notebook-1280x720", w: 1280, h: 720, touch: false, scheme: "dark", file: "09-notebook-1280x720-dark.png" },
    { name: "tablet-landscape-1024x768", w: 1024, h: 768, touch: true, scheme: "dark", file: "05-after-tablet-walk-1024x768.png" },
    { name: "tablet-portrait-768x1024", w: 768, h: 1024, touch: true, scheme: "light", file: "10-tablet-portrait-768x1024.png" },
    { name: "mobile-375x812", w: 375, h: 812, touch: true, scheme: "dark", file: "11-mobile-375x812.png" },
  ];

  for (const vp of matrix) {
    const ctx = await browser.newContext({
      viewport: { width: vp.w, height: vp.h },
      hasTouch: vp.touch,
      isMobile: vp.w <= 480,
      colorScheme: vp.scheme,
    });
    const page = await ctx.newPage();
    await page.goto(origin + "/viewer/");
    await loadFixture(page);

    if (vp.name === "tablet-landscape-1024x768") {
      await page.getByRole("button", { name: "Walk livre" }).click();
      await page.getByRole("region", { name: "Walk livre" }).waitFor();
      assert.equal(await page.locator(".akg-walk-dpad").count(), 1, "Tablet Walk must show virtual D-pad");
      await checkLayout(page, vp.name);
      report.audits.push(await auditToolkit(page, vp.name));
    } else if (vp.name === "mobile-375x812") {
      await page.locator(".akg-precision-tab").click();
      await checkLayout(page, vp.name);
    } else if (vp.name === "tablet-portrait-768x1024") {
      await page.getByRole("combobox", { name: "Workspace", exact: true }).selectOption("present");
      await page.getByRole("button", { name: "Criar cena da vista atual" }).click();
      await checkLayout(page, vp.name);
    } else {
      await page.getByRole("button", { name: "Anotações" }).click();
      await page.locator(".akg-precision-tab").click();
      await checkLayout(page, vp.name);
      if (vp.name === "notebook-1366x768") {
        report.audits.push(await auditToolkit(page, vp.name));
      }
    }

    await page.screenshot({ path: join(evidenceDir, vp.file) });
    report.viewports.push({ name: vp.name, width: vp.w, height: vp.h, touch: vp.touch, theme: vp.scheme, status: "pass" });
    await ctx.close();
  }

  await browser.close();

  for (const audit of report.audits) {
    assert.deepEqual(audit.violations, [], `Axe violations on ${audit.label}: ${JSON.stringify(audit.violations)}`);
  }

  await writeFile(join(evidenceDir, "ux-verification-report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} finally {
  server.kill();
}
