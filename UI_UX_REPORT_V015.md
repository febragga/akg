# AKG V0.15.0 · Relatório Final de UI/UX, Marca Aprovada e QA

- **Versão:** `0.15.0` · Brand Approval & Final Visual Refinement
- **Data:** 04/12/2026
- **Branch:** `feat/v0.15-akg-product-experience`
- **Diretório da aplicação:** `akg/` (renomeado de `geogenviewer/` com aprovação do responsável; `.gitignore` atualizado para `/akg/public/_akg/`, `/akg/src/lib/geogen/validation/validators.generated.cjs` e `/akg/out/`)
- **Identidade oficial:** [AKG_BRAND_IDENTITY.md](AKG_BRAND_IDENTITY.md) · **Handoff de engenharia:** [UI_UX_HANDOFF_V015.md](UI_UX_HANDOFF_V015.md)

---

## 1. Consolidação da Marca Aprovada (Seção Triádica)

A Direção B (**Seção Triádica**) foi consolidada como símbolo oficial do AKG, preservando integralmente sua construção geométrica (três elementos a `60°` com juntas negativas uniformes de ~`3,7 u`) e mantendo a wordmark reservada ao desenvolvedor (`Geist` temporária independente do símbolo):

- **Componente centralizado:** [akg-symbol.tsx](akg/src/features/viewer/components/akg-symbol.tsx) (única fonte vetorial em React, com variantes `auto`, `light`, `dark`, `mono` e `opticalSmall` para `<= 16 px`).
- **Ativos vetoriais oficiais:** `akg/public/brand/akg-symbol.svg`, `akg-symbol-light.svg`, `akg-symbol-dark.svg`, `akg-symbol-mono.svg`, `akg-symbol-android-adaptive.svg` (zona segura `66×66 dp` em `108×108 dp`) e `akg-geogen-lockup.svg`.
- **Ativos de aplicação substituídos:** `akg/app/icon.svg`, `akg/app/favicon.ico` (`16`/`32`/`48 px`), `akg/app/apple-icon.png` (`180 px`), `akg/public/icons/icon-192.png`, `akg/public/icons/icon-512.png`, `akg/public/brand/akg-og.png` (`1200×630 px`), `akg/app/manifest.ts` e `akg/app/public-metadata.ts`.
- **Prancha de aplicação:** [00-brand-triadic-sheet.png](docs/v015/evidence/00-brand-triadic-sheet.png) — verifica legibilidade em `16`, `24`, `32`, `64`, `192` e `512 px`, claro, escuro, monocromático e Android Adaptive.
- **Ativos históricos preservados:** `akg/public/brand/proposals/`, `geogenviewer-mark.svg` e `geogenviewer-og.png` mantidos sem referência ativa em produção.

---

## 2. Refinamentos Visuais Finais Executados (Seção 07)

Sem redesenhar a linguagem já aprovada na primeira rodada da V0.15.0, foram aplicadas cinco correções cirúrgicas:

1. **07.1 Demonstração da Homepage (`01-home-light.png`):**
   - **Causa raiz:** a prancha do pavilhão usa `next/image` estático (`/showcase/hero-*.png`), não WebGL. Na captura anterior, o script `verify-v015-ux.mjs` fotografou antes da decodificação da primeira imagem eager em cold start.
   - **Solução:** adicionados `priority`, feedback discreto `Carregando prancha…` e fallback textual em [home-launchpad.tsx](akg/src/features/home/home-launchpad.tsx) + aguardo explícito de `img[loading='eager'].decode()` em [verify-v015-ux.mjs](akg/scripts/verify-v015-ux.mjs). Confirmado visualmente em [01-home-light.png](docs/v015/evidence/01-home-light.png) e [02-home-dark.png](docs/v015/evidence/02-home-dark.png).
2. **07.2 Contraste da Viewport (sem alterar materiais dos modelos):**
   - **Causa raiz:** `defaultLighting` (`ambient: 2.2`, `key: 2.6`, `fill: 0`, `rim: 0`) saturava faces brancas/claras contra o fundo claro `#E9E8E4`.
   - **Solução:** calibrado `defaultLighting` em [display-profiles.ts](akg/src/features/viewer/scene/display-profiles.ts) para iluminação arquitetônica de 3 pontos (`ambient: 1.35`, `key: 2.15`, `groundColor: "#586475"`, `fill: 0.42`, `rim: 0.28`) e refinado `--gg-bg-viewport` claro para `#DEDDD7` com suave nuance radial de estúdio em [globals.css](akg/app/globals.css). Os planos claros (ex.: [14-medicao-folga.png](docs/v015/evidence/14-medicao-folga.png)) agora exibem leitura tridimensional nítida sem modificar nenhum material importado.
3. **07.3 Hierarquia de Toolbars:**
   - [viewport-tools.tsx](akg/src/features/viewer/components/viewport-tools.tsx) separa a barra superior em dois clusters claros (**Cena e exibição** `Vistas · Filtros · Exibição` | **Inspeção e análise** `Inspeção espacial · Resumo`) com destaque persistente quando uma ferramenta de seleção/precisão/corte está ativa; [viewer-toolbar.tsx](akg/src/features/viewer/components/viewer-toolbar.tsx) explicita os grupos semânticos (`Navegação`, `Câmera`, `Seleção e visibilidade`, `GeoGen · Vista explodida`), preparando o espaço estrutural para futuras ferramentas (Markup, Walk, Presentation) sem controles fictícios.
4. **07.4 Barra OSNAP em três categorias:**
   - [interaction-tools.tsx](akg/src/features/viewer/components/interaction-tools.tsx) organiza a barra inferior compacta em três grupos visualmente diferenciados:
     - **Snaps geométricos:** `OSNAP` + `Extremo □`, `Médio △`, `Vértice ◇`, `Int 3D ×`, `Perp ∟`, `Centro ⊕`, `Próx ⧖`, `Face ◎`.
     - **Tracking (`GUIAS`):** `Eixos +`, `Paralela //`.
     - **Restrição direcional (`RESTR.`):** `Orto ∟`.
5. **07.5 Overlays arquitetônicos adaptativos:**
   - [inspection-overlay.ts](akg/src/features/viewer/scene/inspection-overlay.ts) passa a resolver paleta clara/escura automaticamente (`LIGHT_PALETTE` / `DARK_PALETTE`, incluindo modo Blueprint), garantindo contraste alto e halos nítidos para marcadores de snap, guias de eixo/paralela, cotas de `45°`, ângulo reto e setas opostas de folga em ambos os temas.

---

## 3. Revisão de Interação Tablet (Emulação Touch · Seção 08)

Foram exercitados e capturados estados reais em **Tablet Landscape (`1024×768`)** e **Tablet Portrait (`768×1024`)** com `hasTouch: true`:

| Estado verificado | Captura | Resultado |
|---|---|---|
| Hierarquia aberta (Landscape) | [19-tablet-landscape-hierarchy.png](docs/v015/evidence/19-tablet-landscape-hierarchy.png) | Drawer sobreposto, `0 px` overflow, viewport operável |
| Inspector aberto (Portrait) | [20-tablet-portrait-inspector.png](docs/v015/evidence/20-tablet-portrait-inspector.png) | Drawer lateral com scrim, proveniência legível, `0 px` overflow |
| Window Selection + alças táteis (Landscape) | [21-tablet-landscape-window.png](docs/v015/evidence/21-tablet-landscape-window.png) | Seleção em dois toques, selo `⊂ Janela · 17`, alças `28 px` sem sobreposição, 0 violações `axe` |
| Crossing Selection + alças táteis (Portrait) | [22-tablet-portrait-crossing.png](docs/v015/evidence/22-tablet-portrait-crossing.png) | Selo `∩ Cruzamento · 18`, dock agrupado com `.akg-cad-dock__trailing` sem botão órfão |
| Barra OSNAP + Medição (Landscape) | [23-tablet-landscape-osnap.png](docs/v015/evidence/23-tablet-landscape-osnap.png) | Medição `218,562 mm` por toque, OSNAP 3 categorias acima da toolbar sem colisão, 0 violações `axe` |
| Planos de corte (Portrait) | [24-tablet-portrait-sections.png](docs/v015/evidence/24-tablet-portrait-sections.png) | Indicador ativo em `Inspeção espacial`, viewport limpa |
| Propriedades IFC / BIM (Landscape) | [25-tablet-landscape-bim.png](docs/v015/evidence/25-tablet-landscape-bim.png) | Árvore espacial + `BIM Inspector` (`IFC4`), Psets e Qtos acessíveis |
| Quantitativos (Portrait) | [26-tablet-portrait-quantities.png](docs/v015/evidence/26-tablet-portrait-quantities.png) | Modelo + tabela empilhados verticalmente, `0 px` overflow |

> **Escopo respeitado:** esta validação usa emulação Playwright/Chrome. Homologação em tablet físico, caneta ativa (stylus) e Android WebView permanecem planejadas para V0.16–V0.17.

---

## 4. Referências e Ferramentas Consultadas

- **Internas:** `AGENTS.md`, `HANDOFF.md`, `ARCHITECTURE.md`, `ROADMAP.md`, `DESIGN_SYSTEM.md`, `docs/DESIGN_SYSTEM.md`, `UI_ARCHITECTURE.md`, `UX_RESEARCH.md`, `DESIGN_TOOLCHAIN.md`, `docs/v015/PRODUCT_IDENTITY.md`, `docs/v015/TECHNICAL_REPORT.md`, `docs/v015/ADR.md`, `docs/v015/REPOSITORY_MIGRATION.md`.
- **Padrões de referência CAD/BIM (conceituais, sem cópia):** Rhino / iRhino 3D (OSNAP inferior e Window/Crossing), AutoCAD / Shapr3D (símbolos geométricos de snap e alças táteis), BIMcollab Zoom / Linear / Figma (inspetor editorial compacto com números tabulares).
- **Ferramentas executadas localmente:** **Modern Web Guidance** (`toolbar`, `dialog`, `dark-mode`, `accessibility`), **Better Interface / Better UI**, **UI/UX Pro Max** (consulta local) e **Playwright + `@axe-core/playwright`**.

---

## 5. Matriz Final de QA (04/12/2026)

Todos os comandos foram executados em `akg/` após o último refinamento:

| Verificação | Resultado | Detalhes |
|---|---|---|
| `npm run lint` | **Passou** | 0 erros, 0 avisos |
| `npm run typecheck` | **Passou** | 0 erros TypeScript estrito |
| `npm run test` | **Passou (129/129)** | Cobertura integral preservada (importadores, cache, seleção, precisão, display) |
| `npm run build` | **Passou** | Build Next.js 16.4.6 (Turbopack) |
| `GEOGEN_STATIC_EXPORT=1 npm run build` | **Passou** | Exportação estática limpa (`akg/out/`) |
| `node scripts/verify-v015-ux.mjs` | **Passou** | **26 capturas**, **6 resoluções** (`1920×1080` a `375×812`, `0 px` overflow), **11 auditorias `axe-core` WCAG 2.1 AA** (0 violações), 0 erros de página, 0 requisições externas |
| `npm run test:v015` | **Passou** | Desktop + toque emulado, Window/Crossing, Center, Intersection 3D, Ortho |
| `npm run test:v014` | **Passou** | GLB, 3DM, IFC, SKP, IndexedDB cache, pacote `.akg` e regiões |
| `npm run test:v0914` | **Passou** | Home, viewer, Blueprint, montagem, quantitativos, knolling, catálogo, comparação e `axe-core` |

---

## 6. Inventário de Evidências Visuais (`docs/v015/evidence/`)

- **Marca:** [00-brand-triadic-sheet.png](docs/v015/evidence/00-brand-triadic-sheet.png) · [akg-og.png](akg/public/brand/akg-og.png)
- **Homepage & Empty State:** [01-home-light.png](docs/v015/evidence/01-home-light.png) · [02-home-dark.png](docs/v015/evidence/02-home-dark.png) · [03-viewer-empty-light.png](docs/v015/evidence/03-viewer-empty-light.png)
- **Viewer & Workspaces:** [04-explorar-light.png](docs/v015/evidence/04-explorar-light.png) · [05-explorar-dark.png](docs/v015/evidence/05-explorar-dark.png) · [06-geogen-montagem.png](docs/v015/evidence/06-geogen-montagem.png) · [07-quantificar.png](docs/v015/evidence/07-quantificar.png) · [08-inspecionar.png](docs/v015/evidence/08-inspecionar.png) · [09-biblioteca-local.png](docs/v015/evidence/09-biblioteca-local.png) · [15-bim-workspace.png](docs/v015/evidence/15-bim-workspace.png)
- **Seleção CAD, OSNAP & Medições:** [10-window-selection.png](docs/v015/evidence/10-window-selection.png) · [11-crossing-selection.png](docs/v015/evidence/11-crossing-selection.png) · [12-snaps-osnap-bar.png](docs/v015/evidence/12-snaps-osnap-bar.png) · [13-medicao-perpendicular.png](docs/v015/evidence/13-medicao-perpendicular.png) · [14-medicao-folga.png](docs/v015/evidence/14-medicao-folga.png)
- **Tablet & Smartphone:** [16-tablet-landscape.png](docs/v015/evidence/16-tablet-landscape.png) · [17-tablet-portrait.png](docs/v015/evidence/17-tablet-portrait.png) · [18-smartphone.png](docs/v015/evidence/18-smartphone.png) · [19-tablet-landscape-hierarchy.png](docs/v015/evidence/19-tablet-landscape-hierarchy.png) · [20-tablet-portrait-inspector.png](docs/v015/evidence/20-tablet-portrait-inspector.png) · [21-tablet-landscape-window.png](docs/v015/evidence/21-tablet-landscape-window.png) · [22-tablet-portrait-crossing.png](docs/v015/evidence/22-tablet-portrait-crossing.png) · [23-tablet-landscape-osnap.png](docs/v015/evidence/23-tablet-landscape-osnap.png) · [24-tablet-portrait-sections.png](docs/v015/evidence/24-tablet-portrait-sections.png) · [25-tablet-landscape-bim.png](docs/v015/evidence/25-tablet-landscape-bim.png) · [26-tablet-portrait-quantities.png](docs/v015/evidence/26-tablet-portrait-quantities.png)
- **Relatório JSON:** [ux-report.json](docs/v015/evidence/ux-report.json)

---

## 7. Feedback de Engenharia para a Auditoria do Codex

### Defeitos de engine
- Nenhum defeito bloqueante encontrado nos fluxos exercitados (`box-query`, `pick`, `snap`, `measurement`, `clearance`, `ortho`, `center`, `intersection`, importadores GLB/3DM/IFC/SKP e cache V0.14).

### Limitações técnicas registradas (para V0.15.1 / V0.15.2 / V0.16)
1. **Seleção *Visible Only*:** a caixa atual opera em modo *Through* (oclusos incluídos).
2. **Folga em faces coplanares compostas / oclusas:** o clique seleciona a face triangulada atingida pelo raycast, sem agregação automática de faces coplanares vizinhas.
3. **Centro de arcos:** disponível para metadados nativos/reconhecidos de Rhino 3DM; curvas discretizadas de outros formatos mantêm `Centro` desabilitado corretamente.
4. **Persistência das medições avançadas:** os resultados de `useInteraction` são de sessão; exportação unificada com a inspeção V1 segue em aberto.
5. **Lupa / offset de cursor para toque fino em precisão:** candidato para a homologação física de tablet na V0.16.
6. **Infraestrutura (renomeação `geogenviewer/` → `akg/`):** atualizar o *Root Directory* do projeto na Vercel de `geogenviewer` para `akg` e revisar referências de documentação histórica quando o merge para `main` for autorizado.
