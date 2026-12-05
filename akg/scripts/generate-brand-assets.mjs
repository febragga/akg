import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const appDir = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const rootDir = path.resolve(appDir, "..");

// Official AKG Symbol — Seção Triádica (Direction B, approved V0.15.0)
function triadicSvg({ wing, delta, opticalSmall = false, size = 64 }) {
  if (opticalSmall) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="${size}" height="${size}">
      <polygon points="7.4,2.2 1.2,13.5 5.1,13.5 7.4,9.1" fill="${wing}"/>
      <polygon points="8.6,2.2 8.6,9.1 10.9,13.5 14.8,13.5" fill="${wing}"/>
      <polygon points="8,10.2 6.1,13.5 9.9,13.5" fill="${delta}"/>
    </svg>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}">
    <polygon points="30.2,10.1 6,52 20.2,52 30.2,34.7" fill="${wing}"/>
    <polygon points="33.8,10.1 33.8,34.7 43.8,52 58,52" fill="${wing}"/>
    <polygon points="32,39.2 24.6,52 39.4,52" fill="${delta}"/>
  </svg>`;
}

function encodeIco(images) {
  const count = images.length;
  const header = Buffer.alloc(6 + count * 16);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(count, 4);

  let offset = header.length;
  for (let i = 0; i < count; i++) {
    const { size, png } = images[i];
    const dir = 6 + i * 16;
    header[dir] = size >= 256 ? 0 : size;
    header[dir + 1] = size >= 256 ? 0 : size;
    header[dir + 2] = 0;
    header[dir + 3] = 0;
    header.writeUInt16LE(1, dir + 4);
    header.writeUInt16LE(32, dir + 6);
    header.writeUInt32LE(png.length, dir + 8);
    header.writeUInt32LE(offset, dir + 12);
    offset += png.length;
  }

  return Buffer.concat([header, ...images.map((item) => item.png)]);
}

async function renderHtmlPng(page, width, height, html, omitBackground = false) {
  await page.setViewportSize({ width, height });
  await page.setContent(html, { waitUntil: "load" });
  return page.screenshot({ type: "png", omitBackground });
}

await mkdir(path.join(appDir, "app"), { recursive: true });
await mkdir(path.join(appDir, "public", "icons"), { recursive: true });
await mkdir(path.join(appDir, "public", "brand"), { recursive: true });
await mkdir(path.join(rootDir, "docs", "v015", "evidence"), { recursive: true });

const browser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_CHANNEL ?? "chrome",
  args: ["--use-gl=angle", "--use-angle=swiftshader"],
});

try {
  const page = await browser.newPage({ deviceScaleFactor: 1 });

  const iconHtml = (size, bg, wing, delta, padRatio = 0.14, opticalSmall = false) => {
    const inner = Math.round(size * (1 - padRatio * 2));
    return `<!doctype html><html><body style="margin:0;width:${size}px;height:${size}px;display:grid;place-items:center;background:${bg};">
      ${triadicSvg({ wing, delta, opticalSmall, size: inner })}
    </body></html>`;
  };

  // Multi-size favicon (transparent background, light-calibrated crisp dark ink + steel blue)
  const png16 = await renderHtmlPng(page, 16, 16, iconHtml(16, "transparent", "#242627", "#24668B", 0, true), true);
  const png32 = await renderHtmlPng(page, 32, 32, iconHtml(32, "transparent", "#242627", "#24668B", 0.04, false), true);
  const png48 = await renderHtmlPng(page, 48, 48, iconHtml(48, "transparent", "#242627", "#24668B", 0.04, false), true);
  const ico = encodeIco([
    { size: 16, png: png16 },
    { size: 32, png: png32 },
    { size: 48, png: png48 },
  ]);

  // Apple touch icon (180x180) and PWA icons (192x192, 512x512) on studio dark #0C0D0E
  const apple180 = await renderHtmlPng(page, 180, 180, iconHtml(180, "#0C0D0E", "#F1F1EE", "#B5DAF2", 0.16, false));
  const png192 = await renderHtmlPng(page, 192, 192, iconHtml(192, "#0C0D0E", "#F1F1EE", "#B5DAF2", 0.16, false));
  const png512 = await renderHtmlPng(page, 512, 512, iconHtml(512, "#0C0D0E", "#F1F1EE", "#B5DAF2", 0.16, false));

  // Official Open Graph card (1200x630) — Triadic Section + institutional Geist typography
  const ogHtml = `<!doctype html><html><head><style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      width: 1200px; height: 630px; background: #0C0D0E; color: #F1F1EE;
      font-family: "Geist", system-ui, -apple-system, "Segoe UI", sans-serif;
      display: grid; grid-template-columns: 440px 1fr; position: relative; overflow: hidden;
    }
    .grid {
      position: absolute; inset: 0;
      background-image: linear-gradient(to right, rgba(241,241,238,0.045) 1px, transparent 1px),
                        linear-gradient(to bottom, rgba(241,241,238,0.045) 1px, transparent 1px);
      background-size: 60px 60px; pointer-events: none;
    }
    .frame { position: absolute; inset: 28px; border: 1px solid rgba(241,241,238,0.14); pointer-events: none; }
    .left {
      position: relative; z-index: 1; display: grid; place-items: center;
      border-right: 1px solid rgba(241,241,238,0.12); margin: 28px 0 28px 28px;
    }
    .right {
      position: relative; z-index: 1; display: flex; flex-direction: column; justify-content: center;
      padding: 64px 72px 64px 60px; gap: 20px;
    }
    .eyebrow {
      font-family: "Geist Mono", ui-monospace, Consolas, monospace;
      font-size: 14px; letter-spacing: 0.11em; text-transform: uppercase; color: #B5DAF2;
    }
    h1 { font-size: 96px; font-weight: 650; letter-spacing: -0.055em; line-height: 0.94; color: #F1F1EE; }
    .pos { font-size: 28px; font-weight: 500; color: #E2E4E3; letter-spacing: -0.02em; }
    .motto {
      margin-top: 18px; padding-top: 18px; border-top: 1px solid rgba(241,241,238,0.14);
      font-family: "Geist Mono", ui-monospace, Consolas, monospace;
      font-size: 16px; color: #949897; display: flex; justify-content: space-between;
    }
    .formats { color: #B5DAF2; }
  </style></head><body>
    <div class="grid"></div>
    <div class="frame"></div>
    <div class="left">${triadicSvg({ wing: "#F1F1EE", delta: "#B5DAF2", size: 224 })}</div>
    <div class="right">
      <p class="eyebrow">Architecture, Knowledge &amp; Geometry</p>
      <h1>AKG</h1>
      <p class="pos">The generalist toolkit for architecture.</p>
      <div class="motto">
        <span>One project. Every format. Any device.</span>
        <span class="formats">GLB · 3DM · IFC · SKP · .akg</span>
      </div>
    </div>
  </body></html>`;
  const ogPng = await renderHtmlPng(page, 1200, 630, ogHtml);

  // Brand Application Specimen Sheet (1440x920) — scales 16/24/32/64/192/512 + light/dark/mono/Android safe zone
  const sheetHtml = `<!doctype html><html><head><style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      width: 1440px; height: 920px; background: #F6F5F1; color: #242627;
      font-family: "Geist", system-ui, -apple-system, "Segoe UI", sans-serif;
      padding: 40px 48px; display: grid; grid-template-rows: auto 1fr auto; gap: 26px;
    }
    .mono { font-family: "Geist Mono", ui-monospace, Consolas, monospace; }
    header {
      display: flex; justify-content: space-between; align-items: baseline;
      border-bottom: 1px solid #D9D8D3; padding-bottom: 16px;
    }
    header h1 { font-size: 24px; font-weight: 620; letter-spacing: -0.025em; }
    header span { font-size: 12px; color: #616668; letter-spacing: 0.06em; text-transform: uppercase; }
    .grid { display: grid; grid-template-columns: 1.35fr 1fr; gap: 24px; min-height: 0; }
    .col { display: grid; gap: 18px; align-content: start; }
    .panel {
      background: #FDFDFB; border: 1px solid #D9D8D3; border-radius: 6px; padding: 20px 22px;
      display: grid; gap: 16px;
    }
    .panel--dark { background: #0C0D0E; border-color: #343637; color: #F1F1EE; }
    .label { font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; color: #616668; }
    .panel--dark .label { color: #949897; }
    .scales { display: flex; align-items: flex-end; gap: 28px; flex-wrap: wrap; }
    .scale-item { display: grid; justify-items: center; gap: 8px; }
    .scale-item span { font-size: 11px; color: #616668; }
    .panel--dark .scale-item span { color: #949897; }
    .row-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
    .swatch-box {
      display: grid; place-items: center; padding: 24px; border-radius: 4px;
      border: 1px solid #D9D8D3; gap: 10px;
    }
    .swatch-box--dark { background: #131517; border-color: #343637; color: #F1F1EE; }
    .swatch-box--mono-light { background: #E9E8E4; color: #242627; }
    .swatch-box--mono-dark { background: #17191A; border-color: #343637; color: #F1F1EE; }
    .adaptive-wrap {
      display: flex; align-items: center; gap: 24px;
    }
    .adaptive-frame {
      position: relative; flex: none; width: 152px; height: 152px; aspect-ratio: 1; background: #0C0D0E;
      border: 1px solid #343637; display: grid; place-items: center; border-radius: 10px;
    }
    .safe-circle {
      position: absolute; width: 93px; height: 93px; border-radius: 50%;
      border: 1px dashed rgba(181,218,242,0.55); pointer-events: none;
    }
    .lockup {
      display: flex; align-items: center; gap: 14px; padding: 14px 16px;
      border: 1px solid #D9D8D3; border-radius: 4px; background: #F6F5F1;
    }
    .lockup strong { font-size: 20px; font-weight: 650; letter-spacing: -0.025em; }
    .lockup .sep { width: 1px; height: 26px; background: #D9D8D3; }
    .lockup .gg { font-size: 14px; font-weight: 600; color: #24668B; }
    .lockup .sub { font-size: 11px; color: #616668; }
    footer {
      display: flex; justify-content: space-between; font-size: 11.5px; color: #616668;
      border-top: 1px solid #D9D8D3; padding-top: 12px;
    }
  </style></head><body>
    <header>
      <h1>AKG — Seção Triádica · Prancha de Aplicação Oficial</h1>
      <span class="mono">Direção B aprovada · V0.15.0 · Wordmark reservada ao desenvolvedor</span>
    </header>
    <div class="grid">
      <div class="col">
        <div class="panel">
          <div class="label mono">Escalas de legibilidade · Tema claro (#F6F5F1 / #242627 + #24668B)</div>
          <div class="scales">
            <div class="scale-item">${triadicSvg({ wing: "#242627", delta: "#24668B", opticalSmall: true, size: 16 })}<span class="mono">16 px</span></div>
            <div class="scale-item">${triadicSvg({ wing: "#242627", delta: "#24668B", size: 24 })}<span class="mono">24 px</span></div>
            <div class="scale-item">${triadicSvg({ wing: "#242627", delta: "#24668B", size: 32 })}<span class="mono">32 px</span></div>
            <div class="scale-item">${triadicSvg({ wing: "#242627", delta: "#24668B", size: 64 })}<span class="mono">64 px</span></div>
            <div class="scale-item">${triadicSvg({ wing: "#242627", delta: "#24668B", size: 128 })}<span class="mono">192 px (escala)</span></div>
            <div class="scale-item">${triadicSvg({ wing: "#242627", delta: "#24668B", size: 176 })}<span class="mono">512 px (escala)</span></div>
          </div>
        </div>
        <div class="panel panel--dark">
          <div class="label mono">Escalas de legibilidade · Tema escuro (#0C0D0E / #F1F1EE + #B5DAF2)</div>
          <div class="scales">
            <div class="scale-item">${triadicSvg({ wing: "#F1F1EE", delta: "#B5DAF2", opticalSmall: true, size: 16 })}<span class="mono">16 px</span></div>
            <div class="scale-item">${triadicSvg({ wing: "#F1F1EE", delta: "#B5DAF2", size: 24 })}<span class="mono">24 px</span></div>
            <div class="scale-item">${triadicSvg({ wing: "#F1F1EE", delta: "#B5DAF2", size: 32 })}<span class="mono">32 px</span></div>
            <div class="scale-item">${triadicSvg({ wing: "#F1F1EE", delta: "#B5DAF2", size: 64 })}<span class="mono">64 px</span></div>
            <div class="scale-item">${triadicSvg({ wing: "#F1F1EE", delta: "#B5DAF2", size: 128 })}<span class="mono">192 px</span></div>
            <div class="scale-item">${triadicSvg({ wing: "#F1F1EE", delta: "#B5DAF2", size: 176 })}<span class="mono">512 px</span></div>
          </div>
        </div>
      </div>
      <div class="col">
        <div class="panel">
          <div class="label mono">Versões monocromáticas (currentColor)</div>
          <div class="row-2">
            <div class="swatch-box swatch-box--mono-light">
              ${triadicSvg({ wing: "#242627", delta: "#242627", size: 72 })}
              <span class="mono" style="font-size:11px;color:#454A4C;">Monocromático claro</span>
            </div>
            <div class="swatch-box swatch-box--mono-dark">
              ${triadicSvg({ wing: "#F1F1EE", delta: "#F1F1EE", size: 72 })}
              <span class="mono" style="font-size:11px;color:#B4B8B7;">Monocromático escuro</span>
            </div>
          </div>
        </div>
        <div class="panel">
          <div class="label mono">Android Adaptive Icon · Safe Zone 66 × 66 dp em 108 × 108 dp</div>
          <div class="adaptive-wrap">
            <div class="adaptive-frame">
              <div class="safe-circle"></div>
              <div style="transform:translateY(3px);">${triadicSvg({ wing: "#F1F1EE", delta: "#B5DAF2", size: 81 })}</div>
            </div>
            <div style="display:grid;gap:8px;font-size:12.5px;color:#454A4C;line-height:1.45;">
              <strong style="color:#242627;">akg-symbol-android-adaptive.svg</strong>
              <span>Envelope 108×108 dp com símbolo escalado a 54×54 dp dentro da zona segura circular de 66 dp.</span>
              <span class="mono" style="font-size:11px;color:#616668;">Três planos · 60° · Juntas ~3,7 u</span>
            </div>
          </div>
        </div>
        <div class="panel">
          <div class="label mono">Relação institucional AKG (Geist temporária) + Especialidade GeoGen</div>
          <div class="lockup">
            ${triadicSvg({ wing: "#242627", delta: "#24668B", size: 30 })}
            <div>
              <strong>AKG</strong>
              <div class="sub mono">Architecture, Knowledge &amp; Geometry</div>
            </div>
            <div class="sep"></div>
            <div>
              <div class="gg">GeoGen</div>
              <div class="sub mono">Fabricação digital</div>
            </div>
          </div>
        </div>
      </div>
    </div>
    <footer class="mono">
      <span>AKG — The generalist toolkit for architecture. · One project. Every format. Any device.</span>
      <span>Architecture (esquerda) · Geometry (direita) · Knowledge (delta central)</span>
    </footer>
  </body></html>`;
  const sheetPng = await renderHtmlPng(page, 1440, 920, sheetHtml);

  await writeFile(path.join(appDir, "app", "favicon.ico"), ico);
  await writeFile(path.join(appDir, "app", "apple-icon.png"), apple180);
  await writeFile(path.join(appDir, "public", "icons", "icon-192.png"), png192);
  await writeFile(path.join(appDir, "public", "icons", "icon-512.png"), png512);
  await writeFile(path.join(appDir, "public", "brand", "akg-og.png"), ogPng);
  await writeFile(path.join(rootDir, "docs", "v015", "evidence", "00-brand-triadic-sheet.png"), sheetPng);

  console.log("Generated official AKG Seção Triádica assets: favicon.ico, apple-icon.png, icon-192.png, icon-512.png, akg-og.png, 00-brand-triadic-sheet.png");
} finally {
  await browser.close();
}
