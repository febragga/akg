import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const appDir = fileURLToPath(new URL("../", import.meta.url));
const outDir = join(appDir, "public", "showcase");
const demosDir = join(appDir, "public", "demos");
await mkdir(outDir, { recursive: true });

const externalOrigin = process.env.GEOGEN_SHOWCASE_ORIGIN;
const port = process.env.GEOGEN_SHOWCASE_PORT ?? "3298";
const origin = externalOrigin ?? `http://127.0.0.1:${port}`;
let server = null;

if (!externalOrigin) {
  server = spawn(
    process.execPath,
    [join(appDir, "node_modules/next/dist/bin/next"), "start", "--hostname", "127.0.0.1", "--port", port],
    { cwd: appDir, stdio: "inherit" }
  );
}

async function waitForOrigin() {
  for (let i = 0; i < 80; i += 1) {
    if (await fetch(origin).then((r) => r.ok).catch(() => false)) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`GeoGenViewer server unavailable at ${origin}`);
}

async function normalizeTransparentPlate(page, bytes, targetWidth, targetHeight, padRatio = 0.07, trimBackground = false) {
  const rebalanced = await page.evaluate(
    async ({ raw, targetWidth, targetHeight, padRatio, trimBackground }) => {
      const blob = new Blob([new Uint8Array(raw)], { type: "image/png" });
      const bmp = await createImageBitmap(blob);
      const src = document.createElement("canvas");
      src.width = bmp.width;
      src.height = bmp.height;
      const sctx = src.getContext("2d", { willReadFrequently: true });
      sctx.drawImage(bmp, 0, 0);
      const pixels = sctx.getImageData(0, 0, bmp.width, bmp.height);
      const { data, width, height } = pixels;
      const bounds = { minX: width, minY: height, maxX: -1, maxY: -1 };
      const background = data.slice(0, 4);
      for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
          const pixel = (y * width + x) * 4;
          if (data[pixel + 3] <= 6) continue;
          if (trimBackground && [0, 1, 2].every((channel) =>
            Math.abs(data[pixel + channel] - background[channel]) <= 6)) {
            data[pixel + 3] = 0;
            continue;
          }
          bounds.minX = Math.min(bounds.minX, x);
          bounds.minY = Math.min(bounds.minY, y);
          bounds.maxX = Math.max(bounds.maxX, x);
          bounds.maxY = Math.max(bounds.maxY, y);
        }
      }
      const { minX, minY, maxX, maxY } = bounds;
      if (maxX < minX || maxY < minY) return raw;
      if (trimBackground) sctx.putImageData(pixels, 0, 0);
      const bw = maxX - minX + 1;
      const bh = maxY - minY + 1;
      const dst = document.createElement("canvas");
      dst.width = targetWidth;
      dst.height = targetHeight;
      const dctx = dst.getContext("2d");
      dctx.imageSmoothingEnabled = true;
      dctx.imageSmoothingQuality = "high";
      const availW = targetWidth * (1 - padRatio * 2);
      const availH = targetHeight * (1 - padRatio * 2);
      const scale = Math.min(availW / bw, availH / bh);
      const drawW = Math.round(bw * scale);
      const drawH = Math.round(bh * scale);
      const dx = Math.round((targetWidth - drawW) / 2);
      const dy = Math.round((targetHeight - drawH) / 2);
      dctx.drawImage(src, minX, minY, bw, bh, dx, dy, drawW, drawH);
      const outBlob = await new Promise((resolve) => dst.toBlob(resolve, "image/png"));
      const buf = await outBlob.arrayBuffer();
      return Array.from(new Uint8Array(buf));
    },
    { raw: Array.from(bytes), targetWidth, targetHeight, padRatio, trimBackground }
  );
  return Buffer.from(rebalanced);
}

async function saveDownload(page, triggerAction, fileName, plateDims = null) {
  const [download] = await Promise.all([page.waitForEvent("download"), triggerAction()]);
  let bytes = await readFile(await download.path());
  assert.deepEqual([...bytes.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], `Invalid PNG header for ${fileName}`);
  if (plateDims) {
    bytes = await normalizeTransparentPlate(page, bytes, plateDims.width, plateDims.height, plateDims.padRatio ?? 0.065);
  }
  await writeFile(join(outDir, fileName), bytes);
  console.log(`Generated ${fileName} (${(bytes.length / 1024).toFixed(1)} KB)`);
}

async function openDisplayPopover(page) {
  const btn = page.getByRole("button", { name: "Exibição", exact: true });
  await btn.click();
  const dlg = page.getByRole("dialog", { name: "Apresentação", exact: true });
  await dlg.waitFor({ state: "visible" });
  return dlg;
}

async function openViewsPopover(page) {
  const btn = page.getByRole("button", { name: "Vistas", exact: true });
  await btn.click();
  const dlg = page.getByRole("dialog", { name: "Vistas", exact: true });
  await dlg.waitFor({ state: "visible" });
  return dlg;
}

async function setOrthoAxonometric(page) {
  const dlg = await openViewsPopover(page);
  await dlg.getByRole("combobox", { name: /Projeção/ }).selectOption("orthographic");
  await dlg.getByRole("combobox", { name: /Orientação/ }).selectOption("axonometric");
  await page.keyboard.press("Escape");
  await dlg.waitFor({ state: "hidden" });
  await page.keyboard.press("f");
  await page.waitForTimeout(350);
}

async function exportViewportPng(
  page,
  fileName,
  { mode = "shaded", edges = true, transparent = true, width = "1920", quality = "high", plateDims = null } = {}
) {
  const dlg = await openDisplayPopover(page);
  await dlg.getByRole("combobox", { name: "Exibição", exact: true }).selectOption(mode);
  const qualitySelect = dlg.getByRole("combobox", { name: "Qualidade gráfica", exact: true });
  if (await qualitySelect.count()) {
    await qualitySelect.selectOption(quality);
  }
  const axesCheck = dlg.getByRole("checkbox", { name: "Eixos mundiais", exact: true });
  if (await axesCheck.count()) {
    await axesCheck.setChecked(false);
  }
  const gridCheck = dlg.getByRole("checkbox", { name: "Grade", exact: true });
  if ((await gridCheck.count()) && mode !== "blueprint") {
    await gridCheck.setChecked(false);
  }
  const edgesCheck = dlg.getByRole("checkbox", { name: "Arestas", exact: true });
  if ((await edgesCheck.count()) && !(await edgesCheck.isDisabled())) {
    await edgesCheck.setChecked(edges);
  }
  const pngDetails = dlg.locator("details").filter({ hasText: /Exportar|PNG/i });
  if (await pngDetails.count()) {
    const isOpen = await pngDetails.first().evaluate((el) => el.open);
    if (!isOpen) await pngDetails.first().locator("summary").click();
  }
  await dlg.getByRole("combobox", { name: "Largura do PNG", exact: true }).selectOption(width);
  await dlg.getByRole("checkbox", { name: "Fundo transparente", exact: true }).setChecked(transparent);
  await page.waitForTimeout(350);
  await saveDownload(page, () => dlg.getByRole("button", { name: "Exportar PNG", exact: true }).click(), fileName, plateDims);
  await page.keyboard.press("Escape");
  await dlg.waitFor({ state: "hidden" });
}

let browser;
try {
  await waitForOrigin();
  browser = await chromium.launch({
    channel: process.env.PLAYWRIGHT_CHANNEL ?? "chrome",
    headless: true,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });

  const context = await browser.newContext({
    viewport: { width: 1680, height: 1050 },
    deviceScaleFactor: 2,
    reducedMotion: "reduce",
    colorScheme: "light",
    acceptDownloads: true,
  });

  const page = await context.newPage();
  page.setDefaultTimeout(30000);

  const hideCaptureChrome = async () => {
    await page.addStyleTag({ content: `
      nextjs-portal, .gg-v05-tools, .gg-view-cube, .gg-axes,
      .gg-toolbar-wrap, .gg-viewport-status, .gg-v07-view-labels { display: none !important; }
      .gg-viewport { background: #e9e8e4 !important; }
    ` });
  };

  // 1. Pavilhão, representações gráficas e disposição plana
  await page.goto(`${origin}/viewer?demo=pavilhao`, { waitUntil: "networkidle" });
  await page.locator(".gg-tree-label").first().waitFor();
  await page.waitForTimeout(500);
  await setOrthoAxonometric(page);

  const heroDims = { width: 1600, height: 1120, padRatio: 0.06 };
  const widePlateDims = { width: 1600, height: 1000, padRatio: 0.07 };

  // Hero 01: Assembled transparent architectural axonometric
  await exportViewportPng(page, "hero-assembled.png", {
    mode: "shaded",
    edges: true,
    transparent: true,
    width: "1920",
    plateDims: heroDims,
  });

  // Identical-framing Display Mode Thumbnails (Mono, Blueprint, Dither, Clay, Shaded, Technical)
  for (const [mode, fileName] of [
    ["mono", "mode-mono.png"],
    ["blueprint", "mode-blueprint.png"],
    ["dither", "mode-dither.png"],
    ["clayStudio", "mode-clayStudio.png"],
    ["shaded", "mode-shaded.png"],
    ["technical", "mode-technical.png"],
  ]) {
    await exportViewportPng(page, fileName, {
      mode,
      edges: mode === "shaded",
      transparent: false,
      width: "1280",
    });
  }

  // Hero 02 e Demo 01: explosão axial Z com linhas-guia
  await page.getByRole("button", { name: /^Explodir$/i }).click();
  await page.locator(".gg-explode-popover").waitFor({ state: "visible" });
  await page.getByRole("button", { name: /^Axial$/i }).click();
  await page.getByRole("button", { name: /^Z \(Vert\.\)$/i }).click();
  const slider = page.locator(".gg-explode-popover input[type='range']");
  await slider.fill("0.78");
  await slider.dispatchEvent("change");
  await page.waitForTimeout(300);
  await page.keyboard.press("Escape");
  await page.keyboard.press("f");
  const viewportBox = await page.locator(".gg-viewport").boundingBox();
  assert(viewportBox);
  await page.mouse.move(viewportBox.x + viewportBox.width / 2, viewportBox.y + viewportBox.height / 2);
  await page.mouse.wheel(0, 240);
  await page.waitForTimeout(200);
  await page.mouse.wheel(0, 240);
  await page.waitForTimeout(500);

  await exportViewportPng(page, "hero-exploded.png", {
    mode: "shaded",
    edges: true,
    transparent: true,
    width: "1920",
    plateDims: heroDims,
  });
  await exportViewportPng(page, "demo-pavilion.png", {
    mode: "shaded",
    edges: true,
    transparent: true,
    width: "1920",
    plateDims: widePlateDims,
  });

  // Hero 03: Pavilion Knolling (Organized)
  await page.getByRole("combobox", { name: "Workspace", exact: true }).selectOption("knolling");
  const knollAside = page.getByRole("complementary", { name: "Knolling", exact: true });
  await knollAside.waitFor();
  await knollAside.getByRole("button", { name: "Gerar disposição", exact: true }).click();
  await knollAside.getByRole("combobox", { name: "Câmera do knolling", exact: true }).selectOption("axonometric");
  await knollAside.getByRole("button", { name: "Enquadrar disposição", exact: true }).click();
  await page.waitForTimeout(450);
  await exportViewportPng(page, "hero-knolling.png", {
    mode: "shaded",
    edges: true,
    transparent: true,
    width: "1920",
    plateDims: heroDims,
  });

  // 2. Demo 02: Catalog & Knolling (orthogonal top-down plate of 15 real occurrences with callouts)
  await page.goto(`${origin}/viewer?demo=catalog`, { waitUntil: "networkidle" });
  const catKnoll = page.getByRole("complementary", { name: "Knolling", exact: true });
  await catKnoll.waitFor();
  await catKnoll.getByRole("combobox", { name: "Modo de disposição", exact: true }).selectOption("grid");
  await catKnoll.getByRole("button", { name: "Gerar disposição", exact: true }).click();
  await catKnoll.getByRole("combobox", { name: "Câmera do knolling", exact: true }).selectOption("top");
  await catKnoll.getByRole("button", { name: "Enquadrar disposição", exact: true }).click();
  await page.waitForTimeout(450);
  const expDetails = catKnoll.locator("details").filter({ has: page.locator("summary", { hasText: "Exportar e restaurar" }) });
  await expDetails.locator("summary", { hasText: "Exportar e restaurar" }).click();
  await expDetails.getByRole("checkbox", { name: "Fundo transparente", exact: true }).setChecked(true);
  const titleInCap = expDetails.getByRole("checkbox", { name: "Incluir identificação do projeto na imagem", exact: true });
  if (await titleInCap.count()) await titleInCap.first().setChecked(false);
  const scaleInCap = expDetails.getByRole("checkbox", { name: /Escala gráfica/i });
  if (await scaleInCap.count()) await scaleInCap.first().setChecked(false);
  await page.waitForTimeout(250);
  await saveDownload(
    page,
    () => expDetails.getByRole("button", { name: "Exportar PNG do knolling", exact: true }).click(),
    "demo-catalog.png",
    widePlateDims
  );

  // 3. Demo 03: Inspection Lab (active section plane + real 100 mm measurement + filled section cap)
  await page.goto(`${origin}/viewer?demo=inspecao`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Inspeção espacial", exact: true }).waitFor();
  await page.waitForTimeout(400);
  await setOrthoAxonometric(page);
  await page.getByRole("button", { name: "Inspeção espacial", exact: true }).click();
  const inspPop = page.getByRole("dialog", { name: "Inspeção espacial", exact: true });
  await inspPop.waitFor({ state: "visible" });
  await inspPop.getByRole("button", { name: "Captura", exact: true }).click();
  const inspInput = inspPop.locator('input[type="file"]');
  if (await inspInput.count()) {
    await inspInput.first().setInputFiles(join(demosDir, "inspection-lab.inspection.json"));
    await page.waitForTimeout(400);
  }
  await inspPop.getByRole("button", { name: "Cortes", exact: true }).click();
  const cutZ = inspPop.getByLabel("Ativar corte Z");
  if (!(await cutZ.isChecked())) await cutZ.check();
  await inspPop.getByLabel("Posição CAD numérica Z").fill("42");
  await inspPop.getByLabel("Posição CAD numérica Z").press("Enter");
  await inspPop.getByRole("combobox", { name: /Representação da seção/ }).selectOption("filled");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(400);
  await hideCaptureChrome();
  await page.waitForTimeout(200);
  const inspShot = await page.locator(".gg-viewport").screenshot({ omitBackground: true });
  const inspNormalized = await normalizeTransparentPlate(page, inspShot, widePlateDims.width, widePlateDims.height, 0.06, true);
  await writeFile(join(outDir, "demo-inspection.png"), inspNormalized);
  console.log(`Generated demo-inspection.png (${(inspNormalized.length / 1024).toFixed(1)} KB)`);

  // 4. Demo 04: Revision Comparison (real side-by-side diff of proto-01 vs proto-02)
  await page.setViewportSize({ width: 1920, height: 980 });
  await page.goto(`${origin}/viewer?demo=revisao`, { waitUntil: "networkidle" });
  const compAside = page.getByRole("complementary", { name: "Comparar", exact: true });
  await compAside.getByRole("heading", { name: "Diferenças", exact: true }).waitFor();
  await setOrthoAxonometric(page);
  await compAside.getByRole("button", { name: "Enquadrar comparação", exact: true }).click();
  await page.waitForTimeout(600);
  await hideCaptureChrome();
  await page.waitForTimeout(200);
  const vpShot = await page.locator(".gg-viewport").screenshot({ omitBackground: true });
  const revNormalized = await normalizeTransparentPlate(page, vpShot, widePlateDims.width, widePlateDims.height, 0.06, true);
  await writeFile(join(outDir, "demo-revision.png"), revNormalized);
  console.log(`Generated demo-revision.png (${(revNormalized.length / 1024).toFixed(1)} KB)`);
  await page.setViewportSize({ width: 1680, height: 1050 });

  // 5. Demo 05: CAD Contract v1.0.0 (real 100 mm cube + structural elements in crisp technical representation)
  await page.goto(`${origin}/viewer?demo=contrato`, { waitUntil: "networkidle" });
  await page.locator(".gg-tree-label").first().waitFor();
  await page.waitForTimeout(400);
  await setOrthoAxonometric(page);
  await exportViewportPng(page, "demo-contract.png", {
    mode: "technical",
    edges: true,
    transparent: true,
    width: "1920",
    plateDims: widePlateDims,
  });

  // 6. Demo 06: Basic GLB Structure (unmanifested 8-piece structure in clean axonometric)
  await page.goto(`${origin}/viewer?demo=1`, { waitUntil: "networkidle" });
  await page.locator(".gg-tree-label").first().waitFor();
  await page.waitForTimeout(400);
  await setOrthoAxonometric(page);
  await exportViewportPng(page, "demo-basic.png", {
    mode: "shaded",
    edges: true,
    transparent: true,
    width: "1920",
    plateDims: widePlateDims,
  });

  await context.close();
  console.log("All showcase plates and display-mode thumbnails generated cleanly.");
} finally {
  await browser?.close();
  server?.kill();
}
