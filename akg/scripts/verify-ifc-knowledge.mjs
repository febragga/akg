import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import { chromium } from "playwright";
import { createIfcFixture } from "./ifc-fixture.mjs";

const port = process.env.AKG_KNOWLEDGE_PORT ?? "3456";
const origin = "http://127.0.0.1:" + port;
const cwd = fileURLToPath(new URL("../", import.meta.url));
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", port], { cwd });
let browser;
try {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (await fetch(origin).then((response) => response.ok, () => false)) break;
    if (attempt === 99) throw new Error("Next server unavailable");
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL ?? "chrome",
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  for (const [label, width, height, touch] of [["desktop", 1440, 900, false], ["tablet", 1024, 768, true]]) {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, locale: "pt-BR", acceptDownloads: true });
    try {
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", ({ message }) => errors.push(message));
      await page.goto(origin + "/viewer/");
      const canvas = page.locator("canvas").first();
      await page.locator('input[type="file"][accept*=".ifc"]').first().setInputFiles({
        name: "knowledge-fixture.ifc",
        mimeType: "application/octet-stream",
        buffer: Buffer.from(createIfcFixture({ details: true })),
      });
      await page.locator(".gg-topbar__title").filter({ hasText: "knowledge-fixture.ifc" }).waitFor({ timeout: 30000 });
      await canvas.waitFor();
      const structure = page.getByRole("button", { name: "Alternar painel de estrutura" });
      if (await structure.getAttribute("aria-pressed") !== "true") await structure.click();
      const entry = page.getByText("Conhecimento IFC", { exact: true });
      await entry.click();
      const section = entry.locator("..");
      await section.getByText("Consulta semântica", { exact: true }).click();
      const query = section.getByText("Consulta semântica", { exact: true }).locator("..");
      await query.getByLabel("Valor", { exact: true }).fill("IfcWall");
      await query.getByRole("button", { name: "Executar consulta" }).click();
      await query.getByRole("status").filter({ hasText: /1.*(de|\/)/ }).waitFor();
      await query.getByRole("button", { name: "Salvar consulta" }).click();
      await section.getByRole("status").filter({ hasText: "Consulta salva neste navegador." }).waitFor();
      await query.getByLabel("Valor", { exact: true }).fill("IfcWindow");
      await query.getByRole("button", { name: "Recuperar consulta" }).click();
      assert.equal(await query.getByLabel("Valor", { exact: true }).inputValue(), "IfcWall");
      await query.getByRole("button", { name: "Colorir resultado" }).click();
      await section.getByText("Colorização semântica", { exact: true }).click();
      await section.getByRole("button", { name: "Resultado da consulta (1)" }).waitFor();
      await section.getByRole("button", { name: "Restaurar modo anterior" }).click();
      await section.getByText(/^Tabela BIM \(1\)$/).click();
      const table = section.getByRole("table", { name: "Tabela BIM" });
      assert.equal(await table.locator("tbody tr").count(), 1);
      const csvDownload = page.waitForEvent("download");
      await section.getByRole("button", { name: "CSV", exact: true }).click();
      const csv = await readFile(await (await csvDownload).path(), "utf8");
      assert.match(csv, /ifcExpressId/);
      assert.match(csv, /\r\n5,*.*IfcWall/);
      const jsonDownload = page.waitForEvent("download");
      await section.getByRole("button", { name: "JSON", exact: true }).click();
      const json = JSON.parse(await readFile(await (await jsonDownload).path(), "utf8"));
      assert.equal(json.rows[0].identity.expressId, 5);
      assert.equal(json.rows[0].columns[0].values[0].provenance.kind, "ifcAttribute");
      if (!touch) {
        await table.getByRole("button", { name: "#5", exact: true }).click();
        const properties = page.getByRole("button", { name: "Alternar painel de propriedades" });
        if (await properties.getAttribute("aria-pressed") !== "true") await properties.click();
        const inspector = page.locator(".gg-bim-inspector");
        await inspector.getByRole("heading", { name: "BIM Inspector" }).waitFor();
        await inspector.getByText("Contexto espacial e tipo", { exact: true }).click();
        await inspector.getByRole("button", { name: /Test wall type/ }).click();
        await inspector.getByRole("button", { name: "Voltar à entidade anterior" }).click();
        await inspector.getByRole("button", { name: "Copiar GlobalId" }).waitFor();
        await inspector.getByText("Geometria", { exact: true }).click();
        await inspector.getByRole("button", { name: "Calcular a partir da malha" }).click();
        const area = inspector.getByText("Área de superfície triangulada", { exact: true }).locator("xpath=following-sibling::dd");
        const volume = inspector.getByText("Volume da malha fechada", { exact: true }).locator("xpath=following-sibling::dd");
        assert.match(await area.innerText(), /m²$/);
        assert.match(await volume.innerText(), /1,5 m³/);
      }
      const diag = section.getByText("Diagnósticos informacionais", { exact: true });
      await diag.click();
      await section.getByRole("button", { name: "Verificar modelo" }).click();
      await section.getByText(/^Diagnósticos informacionais \(\d+\)$/).waitFor();
      const violations = await new AxeBuilder({ page }).include(".gg-bim-knowledge").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      assert.deepEqual(violations.violations.map(({ id, nodes }) => ({ id, nodes: nodes.map(({ target, failureSummary }) => ({ target, failureSummary })) })), []);
      assert.deepEqual(errors, []);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      assert.ok(overflow <= 1, "Viewport overflow " + overflow);
      console.log(JSON.stringify({ label, width, height, touch, query: true, colorLegend: true, csv: true,
        json: true, diagnostics: true, persistence: true, relationshipHistory: !touch, meshComparison: !touch, browser: browser.version(), overflow, axe: 0, pageErrors: 0 }));
    } finally {
      await context.close();
    }
  }
} finally {
  await browser?.close();
  server.kill();
}
