import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";

const directory = fileURLToPath(new URL("../", import.meta.url));
const out = join(directory, "test-results", "i18n");
const port = process.env.AKG_I18N_PORT ?? "3515";
const origin = process.env.AKG_I18N_ORIGIN ?? "http://127.0.0.1:" + port;
const server = process.env.AKG_I18N_ORIGIN
  ? null
  : spawn(
      process.execPath,
      [join(directory, "node_modules/next/dist/bin/next"), "start", "-H", "127.0.0.1", "-p", port],
      { cwd: directory, stdio: "inherit" }
    );

const errors = [];
const report = {
  browserDetection: {},
  home: {},
  viewer: {},
  responsive: {},
  accessibility: {},
};

let browser;
try {
  await mkdir(out, { recursive: true });
  for (let tries = 0; ; tries++) {
    if (await fetch(origin + "/").then((r) => r.ok).catch(() => false)) break;
    if (tries === 100) throw new Error("Next.js server failed to start.");
    await new Promise((resolve) => setTimeout(resolve, 300));
  }

  browser = await chromium.launch({
    channel: process.env.PLAYWRIGHT_CHANNEL ?? "chrome",
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });

  // ---------------------------------------------------------------------------
  // 1. Browser Language Detection (new user without saved localStorage)
  // ---------------------------------------------------------------------------
  for (const [browserLocale, expectedLocale, expectedCode] of [
    ["en-US", "en", "EN"],
    ["fr-FR", "fr", "FR"],
    ["de-DE", "en", "EN"], // fallback to English
    ["pt-BR", "pt-BR", "PT"],
  ]) {
    const ctx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      locale: browserLocale,
    });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => errors.push(`[detect:${browserLocale}] ${e.message}`));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(`[detect:${browserLocale}] console.error: ${msg.text()}`);
    });
    await page.goto(origin + "/", { waitUntil: "networkidle" });
    await page.waitForFunction(
      (exp) => document.documentElement.lang === exp,
      expectedLocale,
      { timeout: 10000 }
    );
    const code = (await page.locator(".akg-lang-trigger__code").textContent())?.trim();
    assert.equal(code, expectedCode, `Expected ${expectedCode} for browser locale ${browserLocale}, got ${code}`);
    report.browserDetection[browserLocale] = { resolved: expectedLocale, code };
    await ctx.close();
  }

  // ---------------------------------------------------------------------------
  // 2. Landing Page (/) — Switcher position, live PT -> EN -> FR, persistence, screenshots & Axe
  // ---------------------------------------------------------------------------
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "pt-BR" });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => errors.push(`[home] ${e.message}`));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(`[home] console.error: ${msg.text()}`);
    });
    await page.goto(origin + "/", { waitUntil: "networkidle" });

    // Verify LanguageSwitcher sits immediately to the left of ThemeToggle (no country flags!)
    const langBox = await page.locator(".akg-lang-trigger").boundingBox();
    const themeBox = await page.locator(".gg-theme-toggle").boundingBox();
    assert.ok(langBox && themeBox, "LanguageSwitcher and ThemeToggle must be visible on Home");
    assert.ok(langBox.x < themeBox.x, "LanguageSwitcher must be positioned to the left of ThemeToggle");
    assert.ok(Math.abs(langBox.y - themeBox.y) < 12, "LanguageSwitcher and ThemeToggle must share header baseline");

    // Verify PT-BR default content
    const h1Pt = (await page.locator("#gg-hero-title").textContent())?.trim();
    assert.match(h1Pt ?? "", /Da geometria/);

    // Switch to English via LanguageSwitcher menu
    await page.locator(".akg-lang-trigger").click();
    await page.locator(".akg-lang-menu [lang='en']").click();
    await page.waitForFunction(() => document.documentElement.lang === "en");
    const h1En = (await page.locator("#gg-hero-title").textContent())?.trim();
    assert.match(h1En ?? "", /From geometry/);
    assert.equal(await page.evaluate(() => localStorage.getItem("akg:locale")), "en");
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(150);
    await page.screenshot({ path: join(out, "home-en-light.png") });

    // Switch to French via LanguageSwitcher menu
    await page.locator(".akg-lang-trigger").click();
    await page.locator(".akg-lang-menu [lang='fr']").click();
    await page.waitForFunction(() => document.documentElement.lang === "fr");
    const h1Fr = (await page.locator("#gg-hero-title").textContent())?.trim();
    assert.match(h1Fr ?? "", /De la géométrie/);
    assert.equal(await page.evaluate(() => localStorage.getItem("akg:locale")), "fr");

    // Toggle dark theme in French and capture screenshot
    await page.locator(".gg-theme-toggle").click();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(200);
    await page.screenshot({ path: join(out, "home-fr-dark.png") });

    // Verify persistence across full page reload
    await page.reload({ waitUntil: "networkidle" });
    await page.waitForFunction(() => document.documentElement.lang === "fr");
    assert.match((await page.locator("#gg-hero-title").textContent()) ?? "", /De la géométrie/);

    // Run Axe accessibility audit on Home in FR Dark
    const homeAxe = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
      .analyze();
    const seriousHome = homeAxe.violations.filter((v) => v.impact === "critical" || v.impact === "serious");
    report.accessibility.homeFrDark = { total: homeAxe.violations.length, serious: seriousHome.length };
    assert.equal(seriousHome.length, 0, "Home FR Dark Axe violations: " + JSON.stringify(seriousHome, null, 2));

    // Check responsive horizontal overflow across Desktop / Notebook / Tablet / Mobile in French (longest strings)
    for (const [label, width, height] of [
      ["desktop", 1440, 900],
      ["notebook", 1366, 768],
      ["tablet", 1024, 768],
      ["mobile", 375, 812],
    ]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(150);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      report.responsive["home-" + label] = { overflow };
      assert.ok(overflow <= 1, `Horizontal overflow on Home (${label}, FR): ${overflow}px`);
    }

    report.home = { h1Pt, h1En, h1Fr, persisted: "fr" };
    await ctx.close();
  }

  // ---------------------------------------------------------------------------
  // 3. Viewer (/viewer?demo=pavilhao) — Non-destructive live switch preserving
  //    loaded 3D model, WebGL canvas element, selection, and display unit
  // ---------------------------------------------------------------------------
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "pt-BR" });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => errors.push(`[viewer] ${e.message}`));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(`[viewer] console.error: ${msg.text()}`);
    });

    await page.goto(origin + "/viewer?demo=pavilhao", { waitUntil: "networkidle" });
    await page.locator("canvas").first().waitFor({ state: "visible", timeout: 20000 });
    await page.locator(".gg-topbar__title").waitFor({ state: "visible", timeout: 20000 });
    await page.waitForFunction(
      () => !(document.querySelector(".gg-topbar__title")?.textContent ?? "").includes("Nenhum modelo"),
      { timeout: 20000 }
    );

    // Tag the exact WebGL canvas DOM node and select a component in the tree
    const firstTreeItem = page.locator(".gg-tree-select-btn").first();
    await firstTreeItem.waitFor({ state: "visible", timeout: 10000 });
    await firstTreeItem.click();
    await page.waitForTimeout(300);

    await page.evaluate(() => {
      const canvas = document.querySelector(".gg-viewport canvas");
      if (canvas) canvas.dataset.akgInstanceToken = "live-webgl-token-1";
    });
    const navCountBefore = await page.evaluate(() => performance.getEntriesByType("navigation").length);
    const selectedTextBefore = (await page.locator(".akg-selection-bar__count").textContent())?.trim();
    assert.ok(selectedTextBefore?.includes("1"), `Expected 1 selected component before switch, got: ${selectedTextBefore}`);

    // Verify LanguageSwitcher sits immediately to the left of ThemeToggle in Viewer Topbar
    const vLangBox = await page.locator(".gg-topbar .akg-lang-trigger").boundingBox();
    const vThemeBox = await page.locator(".gg-topbar .gg-theme-toggle").boundingBox();
    assert.ok(vLangBox && vThemeBox && vLangBox.x < vThemeBox.x, "Viewer LanguageSwitcher must be left of ThemeToggle");

    // Live switch PT -> EN
    await page.locator(".gg-topbar .akg-lang-trigger").click();
    await page.locator(".akg-lang-menu [lang='en']").click();
    await page.waitForFunction(() => document.documentElement.lang === "en");
    await page.waitForTimeout(250);

    // Assert NO page reload, SAME WebGL canvas DOM element, SAME selection count, translated UI!
    const afterEn = await page.evaluate(() => ({
      token: document.querySelector(".gg-viewport canvas")?.dataset.akgInstanceToken,
      navCount: performance.getEntriesByType("navigation").length,
      selCount: document.querySelector(".akg-selection-bar__count")?.textContent?.trim(),
      toolbarAria: document.querySelector(".gg-toolbar")?.getAttribute("aria-label"),
    }));
    assert.equal(afterEn.token, "live-webgl-token-1", "WebGL canvas MUST NOT be recreated on live locale switch");
    assert.equal(afterEn.navCount, navCountBefore, "Page MUST NOT reload on live locale switch");
    assert.equal(afterEn.selCount, "Selected 1");
    assert.match(afterEn.toolbarAria ?? "", /3D CAD/);
    await page.screenshot({ path: join(out, "viewer-en-light.png") });

    // Live switch EN -> FR + toggle dark theme
    await page.locator(".gg-topbar .akg-lang-trigger").click();
    await page.locator(".akg-lang-menu [lang='fr']").click();
    await page.waitForFunction(() => document.documentElement.lang === "fr");
    await page.locator(".gg-topbar .gg-theme-toggle").click();
    await page.waitForTimeout(250);

    const afterFr = await page.evaluate(() => ({
      token: document.querySelector(".gg-viewport canvas")?.dataset.akgInstanceToken,
      selCount: document.querySelector(".akg-selection-bar__count")?.textContent?.trim(),
      precisionLabel: document.querySelector(".akg-precision-tab__label")?.textContent?.trim(),
    }));
    assert.equal(afterFr.token, "live-webgl-token-1", "WebGL canvas MUST NOT be recreated on EN->FR switch");
    assert.equal(afterFr.selCount, "Sélectionnés 1");
    assert.equal(afterFr.precisionLabel, "Précision");
    await page.screenshot({ path: join(out, "viewer-fr-dark.png") });

    // Open Settings Dialog and verify Language selector + Display Unit independence
    await page.locator(".gg-topbar__menu button").click();
    await page.locator(".gg-topbar-menu .gg-menu-item", { hasText: "Paramètres" }).click();
    await page.locator(".gg-settings-dialog[open]").waitFor({ state: "visible", timeout: 5000 });
    await page.locator(".gg-settings-dialog [role='tab']", { hasText: "Unités" }).click();
    const unitBefore = await page.locator(".gg-settings-dialog select").first().inputValue();
    await page.locator(".gg-settings-dialog [role='tab']", { hasText: "Apparence" }).click();
    await page.locator(".gg-settings-dialog select").first().selectOption("en");
    await page.waitForFunction(() => document.documentElement.lang === "en");
    await page.locator(".gg-settings-dialog [role='tab']", { hasText: "Units" }).click();
    const unitAfter = await page.locator(".gg-settings-dialog select").first().inputValue();
    assert.equal(unitAfter, unitBefore, "Changing language must NEVER alter the model display unit");
    await page.locator(".gg-settings-dialog .gg-dialog__header button").click();
    await page.locator(".gg-settings-dialog[open]").waitFor({ state: "hidden", timeout: 5000 });

    // Switch back to FR to check responsive overflow at 1366x768 and 1024x768
    await page.locator(".gg-topbar .akg-lang-trigger").click();
    await page.locator(".akg-lang-menu [lang='fr']").click();
    await page.waitForFunction(() => document.documentElement.lang === "fr");
    await page.waitForTimeout(250);

    const viewerAxe = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
      .exclude("canvas")
      .exclude(".gg-view-cube")
      .analyze();
    const seriousViewer = viewerAxe.violations.filter((v) => v.impact === "critical" || v.impact === "serious");
    report.accessibility.viewerFrDark = { total: viewerAxe.violations.length, serious: seriousViewer.length };
    assert.equal(seriousViewer.length, 0, "Viewer FR Dark Axe violations: " + JSON.stringify(seriousViewer, null, 2));

    for (const [label, width, height] of [
      ["desktop", 1440, 900],
      ["notebook", 1366, 768],
      ["tablet", 1024, 768],
    ]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(200);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      report.responsive["viewer-" + label] = { overflow };
      assert.ok(overflow <= 1, `Horizontal overflow on Viewer (${label}, FR): ${overflow}px`);
    }

    report.viewer = { afterEn, afterFr, unitIndependent: unitBefore === unitAfter };
    await ctx.close();
  }

  assert.equal(errors.length, 0, "Console / Page errors encountered:\n" + errors.join("\n"));
  await writeFile(join(out, "report.json"), JSON.stringify(report, null, 2));
  console.log("AKG i18n Playwright verification PASSED:", JSON.stringify(report, null, 2));
} finally {
  await browser?.close();
  server?.kill();
}
