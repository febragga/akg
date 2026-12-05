import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";

const app = fileURLToPath(new URL("../", import.meta.url));
const output = join(app, "test-results", "v0914");
const port = process.env.GEOGEN_EDITORIAL_PORT ?? "3394";
const origin = process.env.GEOGEN_EDITORIAL_ORIGIN ?? `http://127.0.0.1:${port}`;
const server = process.env.GEOGEN_EDITORIAL_ORIGIN ? null : spawn(
  process.execPath,
  [join(app, "node_modules/next/dist/bin/next"), "start", "--hostname", "127.0.0.1", "--port", port],
  { cwd: app, stdio: "inherit" },
);
let browser;

async function waitForServer() {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (await fetch(origin).then((response) => response.ok).catch(() => false)) return;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`Servidor indisponível em ${origin}`);
}

async function checkWidth(page, label) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.ok(overflow <= 1, `Overflow horizontal em ${label}: ${overflow}px`);
}

async function shot(page, name, fullPage = false) {
  const canvas = page.locator(".gg-viewport canvas").first();
  if (await canvas.count()) {
    await canvas.waitFor({ state: "visible" });
    await page.waitForTimeout(350);
  }
  await page.locator("img[loading='eager']").evaluateAll((images) =>
    Promise.all(images.map((image) => image.decode().catch(() => {}))));
  await page.screenshot({ path: join(output, name + ".png"), fullPage });
}

async function audit(page, label) {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  return {
    label,
    violations: violations.map(({ id, impact, nodes }) => ({
      id, impact, nodes: nodes.map(({ target }) => target),
    })),
  };
}

try {
  await mkdir(output, { recursive: true });
  await waitForServer();
  browser = await chromium.launch({
    channel: process.env.PLAYWRIGHT_CHANNEL ?? "chrome",
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });

  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    colorScheme: "light",
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  const pageErrors = [];
  const audits = [];
  const external = new Set();
  context.on("request", (request) => {
    const target = request.url();
    if (/^https?:/.test(target) && !target.startsWith(origin + "/")) external.add(target);
  });
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto(origin);
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
  await page.getByRole("heading", { level: 1, name: /Da geometria/ }).waitFor();
  await page.mouse.move(0, 0);
  await page.keyboard.press("Tab");
  assert.equal(await page.locator(":focus").textContent(), "Ir ao conteúdo");
  await page.keyboard.press("Enter");
  assert.equal(await page.locator(":focus").getAttribute("id"), "conteudo");
  await page.getByRole("button", { name: "Montado", exact: true }).click();
  await page.getByAltText(/bases, pilares, vigas e cobertura montados/).waitFor();
  assert.equal(await page.getByRole("button", { name: "Montado", exact: true }).getAttribute("aria-pressed"), "true");
  await page.getByRole("button", { name: "Organizado", exact: true }).click();
  await page.getByAltText(/pavilhão dispostos lado a lado/).waitFor();
  await page.getByRole("button", { name: "Explodido", exact: true }).click();
  assert.equal(await page.locator("canvas").count(), 0);
  assert.equal(await page.locator("#demo-library li a").count(), 6);
  await page.locator("#demo-library li a").last().scrollIntoViewIfNeeded();
  const loadedImages = await page.locator("#demo-library img").evaluateAll((images) =>
    Promise.all(images.map((image) => image.decode().then(() => image.naturalWidth > 0).catch(() => false))));
  assert.ok(loadedImages.every(Boolean));
  await page.locator('a[href="#documentacao"]').click();
  await page.getByRole("link", { name: "Contrato de dados", exact: true }).click();
  assert.equal(new URL(page.url()).hash, "#contrato");
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.locator(".gg-home-header .gg-theme-toggle").focus();
  await shot(page, "home-1440-light", true);
  audits.push(await audit(page, "home-claro"));
  await page.locator(".gg-home-header .gg-theme-toggle").click();
  await shot(page, "home-1440-dark");
  audits.push(await audit(page, "home-escuro"));
  await page.locator(".gg-home-header .gg-theme-toggle").click();

  const screenSizes = [[1366, 768], [1024, 768], [768, 1024], [390, 844], [320, 780]];
  for (const [width, height] of screenSizes) {
    await page.setViewportSize({ width, height });
    await checkWidth(page, `home ${width}×${height}`);
    await shot(page, `home-${width}x${height}`, width === 390);
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(origin + "/viewer");
  await page.getByRole("heading", { name: "Abra um modelo 3D" }).waitFor();
  assert.equal(await page.locator(".gg-drawer").count(), 0);
  await shot(page, "viewer-inicial");
  audits.push(await audit(page, "viewer-inicial"));

  const file = page.locator('input[type="file"]').first();
  await file.setInputFiles({ name: "invalido.glb", mimeType: "model/gltf-binary", buffer: Buffer.from("invalid") });
  await page.getByRole("alert").waitFor();
  await shot(page, "viewer-erro");
  await page.getByRole("button", { name: "Dispensar aviso" }).click();

  await page.goto(origin + "/viewer?demo=pavilhao");
  await page.locator(".gg-tree-label").first().waitFor();
  const workspace = page.getByRole("combobox", { name: "Workspace", exact: true });
  assert.equal(await workspace.count(), 1);
  await shot(page, "viewer-explorar");
  audits.push(await audit(page, "viewer-pavilhao"));
  await page.getByRole("button", { name: "Exibição", exact: true }).click();
  const presentation = page.getByRole("dialog", { name: "Apresentação", exact: true });
  await presentation.waitFor();
  assert.equal(await presentation.locator(".gg-display-swatch").count(), 6);
  await shot(page, "viewer-exibicao");
  await presentation.getByRole("button", { name: /Blueprint/ }).click();
  await page.keyboard.press("Escape");
  await page.locator('.gg-app[data-graphics-theme="blueprint"]').waitFor();
  await shot(page, "viewer-blueprint");

  await workspace.selectOption("assembly");
  const steps = page.locator(".gg-assembly__steps button");
  assert.equal(await steps.count(), 6);
  await steps.nth(2).click();
  assert.equal(await steps.nth(2).getAttribute("aria-current"), "step");
  assert.ok(Number(await page.getByRole("slider", { name: "Tempo da montagem" }).inputValue()) > 0);
  await shot(page, "viewer-montagem");

  await workspace.selectOption("quantities");
  await page.getByRole("table", { name: "Tabela de quantitativos", exact: true }).waitFor();
  await shot(page, "viewer-quantitativos");

  await page.goto(origin + "/viewer?demo=catalog");
  await page.getByRole("complementary", { name: "Knolling", exact: true }).waitFor();
  await page.getByRole("button", { name: "Gerar disposição", exact: true }).click();
  await shot(page, "viewer-knolling");
  await page.getByRole("button", { name: "Apresentar prancha", exact: true }).click();
  await page.locator(".gg-app--focus").waitFor();
  await shot(page, "viewer-prancha");
  await page.keyboard.press("Escape");
  await page.getByRole("combobox", { name: "Workspace", exact: true }).selectOption("catalog");
  const catalog = page.getByRole("complementary", { name: "Catálogo", exact: true });
  await catalog.locator(".gg-v08-card-row .gg-v08-thumb img").first().waitFor();
  await shot(page, "viewer-catalogo");
  await catalog.locator(".gg-v08-card-row button").first().click();
  assert.equal(await catalog.locator(".gg-v08-card-row button[aria-pressed='true']").count() > 0, true);

  await page.goto(origin + "/viewer?demo=revisao");
  const comparison = page.getByRole("complementary", { name: "Comparar", exact: true });
  const added = comparison.locator(".gg-v07-legend button").filter({ hasText: /Adicionad/i });
  await added.click();
  assert.equal(await added.getAttribute("aria-pressed"), "true");
  await added.click();
  assert.equal(await added.getAttribute("aria-pressed"), "false");
  await shot(page, "viewer-comparacao");

  const touch = await browser.newContext({ hasTouch: true, isMobile: true, colorScheme: "light", reducedMotion: "reduce" });
  for (const [width, height] of screenSizes) {
    const compact = width < 1024;
    const target = compact ? await touch.newPage() : page;
    await target.setViewportSize({ width, height });
    await target.goto(origin + "/viewer?demo=pavilhao");
    await target.getByRole("combobox", { name: "Workspace", exact: true }).waitFor();
    await target.locator(".gg-viewport canvas").first().waitFor({ state: "visible" });
    await checkWidth(target, `viewer ${width}×${height}`);
    await shot(target, `viewer-${width}x${height}`);
    if (width === 390) {
      await target.getByRole("button", { name: "Alternar painel de estrutura" }).tap();
      await target.getByRole("dialog", { name: "Estrutura" }).waitFor();
      await shot(target, "viewer-390-estrutura");
    }
    if (compact) await target.close();
  }
  await touch.close();

  const report = { audits, pageErrors, externalRequests: [...external] };
  await writeFile(join(output, "report.json"), JSON.stringify(report, null, 2) + "\n");
  assert.deepEqual(pageErrors, []);
  assert.deepEqual([...external], []);
  assert.deepEqual(audits.flatMap(({ violations }) => violations), []);
  console.log(`Pranchas, interações e auditoria registradas em ${output}`);
} finally {
  await browser?.close();
  server?.kill();
}
