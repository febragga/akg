# AKG V0.15.1 — Architectural Toolkit UI/UX Integration Report

- **Versão / Branch:** V0.15.1 UX Integration · `feat/v0.15.1-architectural-toolkit-ux` (derivada de `feat/v0.15.1-architectural-toolkit` @ `8e382c5`)
- **Identidade preservada:** **AKG — Architecture, Knowledge & Geometry** · *The generalist toolkit for architecture.* · *One project. Every format. Any device.* · Símbolo oficial **Seção Triádica** (wordmark reservada ao desenvolvedor).
- **Sistema visual:** Geist / Geist Mono, paleta mineral XYZ, temas Claro / Escuro / Blueprint (`light-dark()`), primitivos `@base-ui/react` + CSS puro.

---

## 1. Auditoria inicial do protótipo funcional (Codex V0.15.1)

A inspeção das 5 capturas de referência geradas pelo Codex ([`docs/v0151/evidence/01-markup.png`](docs/v0151/evidence/01-markup.png) a [`05-tablet-walk.png`](docs/v0151/evidence/05-tablet-walk.png)) e do código real revelou que a engenharia da V0.15.1 estava sólida e testada, porém a camada visual operava como protótipo funcional com cinco problemas críticos de ergonomia CAD/BIM:

1. **Markup intrusivo e overlays empilhados (`01-markup.png`):** Um painel flutuante grande (`370 × 480 px`) ocupava o canto superior esquerdo da viewport com formulários genéricos sem hierarquia. Além disso, todos os markups exibiam simultaneamente rótulos pretos opacos (`#122638`) na viewport, empilhando caixas sobre a geometria 3D.
2. **Barra de Precisão sobrecarregada e com recorte (`02-precisao.png`):** Ao abrir a aba `Precisão`, um drawer alto (~330 px) combinava snaps, modos de medição, configurações e a lista completa de medições com formulários de renomeação, cobrindo quase metade da viewport, enquanto a faixa horizontal cortava o seletor `Unidade` na borda direita.
3. **Walk sem HUD dedicado (`03-walk.png`, `05-tablet-walk.png`):** No desktop, os painéis laterais (`Estrutura` e `Propriedades`) permaneciam abertos, comprimindo a navegação em primeira pessoa; um card pesado no canto inferior direito mostrava seis botões textuais de direção (`Avançar`, `Recuar`, `Esquerda`, `Direita`, `Subir`, `Descer`) mesmo com teclado/mouse. No tablet, os botões ficavam empilhados à direita sem pad direcional tátil ergonômico.
4. **Presentation Editor e Player genéricos (`04-apresentar.png`):** O editor flutuava à esquerda como formulário longo e a reprodução limpa posicionava um bloco cru no canto inferior direito, ainda exibindo os rótulos escuros de todas as anotações sobre o modelo.
5. **Alvos reduzidos no Navigation Cube e contraste de fixture:** Os botões utilitários do Navigation Cube mediam `21 × 22 px` (abaixo do mínimo WCAG 2.5.8 de `24 × 24 px`) e a fixture sintética branca sem textura (`pavilhao-assimetrico.gltf`) tinha separação figura-fundo discreta no tema claro.

---

## 2. Referências de interação e diretrizes aplicadas

- **Markup & revisão:** Autodesk Construction Cloud Viewer, BIMcollab Zoom, Figma e Bluebeam Revu — pinos numerados compactos na cena, título expandido apenas na anotação selecionada, diferenciação visual + textual de status (`Aberto` / `Em revisão` / `Resolvido`) e lista/edição no inspetor lateral direito.
- **Walk & exploração espacial:** Enscape, Twinmotion, iRhino 3D e Shapr3D — recolhimento automático dos painéis laterais no desktop, retícula central discreta, legenda de teclado no rodapé (sem botões direcionais textuais em desktop), e pad direcional tátil translúcido no canto inferior esquerdo em dispositivos touch deixando a viewport livre para *drag-to-look*.
- **Presentation:** SketchUp Scenes e Twinmotion Presenter — viewport dominante, storyboard horizontal inferior com cartões numerados honestos (sem miniaturas fabricadas), inspetor de cena na lateral direita e player centralizado com auto-ocultação suave por inatividade.
- **Modern Web Guidance (`content-first-noise-reduction`, `form-factor-adaptation`):** Manter barras persistentes compactas, mover preferências secundárias para popovers sob demanda, aplicar alvos mínimos de `24 × 24 px` (desktop) e `≥ 40 px` (coarse pointer), e usar container queries para adaptação sem overflow horizontal.

---

## 3. Comparação Antes × Depois por ferramenta

| Módulo | Antes (Protótipo V0.15.1) | Depois (AKG V0.15.1 UX) | Principais ganhos |
|---|---|---|---|
| **Markup** | [01-markup.png](docs/v0151/evidence/01-markup.png) | [01-after-markup-1440-light.png](docs/v0151/evidence/ux/01-after-markup-1440-light.png) | Inspetor lateral contextual (`Propriedades \| Anotações`), barra compacta de criação acima do dock, pinos numerados (`1..N`) com pílula expandida só no item ativo. |
| **Precisão & Medições** | [02-precisao.png](docs/v0151/evidence/02-precisao.png) | [02-after-precision-1440-light.png](docs/v0151/evidence/ux/02-after-precision-1440-light.png) · [02b-measure-popover-1440-light.png](docs/v0151/evidence/ux/02b-measure-popover-1440-light.png) | Redução de ~77% na obstrução vertical (~330 px → ~76 px); `Unidade` fixada sem recorte; `Configurações` em popover compacto; registros movidos ao inspetor `Medições`; seletor direto de modos no botão `Medir`. |
| **Walk Desktop** | [03-walk.png](docs/v0151/evidence/03-walk.png) | [03-after-walk-1440-light.png](docs/v0151/evidence/ux/03-after-walk-1440-light.png) | Viewport full-bleed (recolhe e restaura painéis laterais), badge de telemetria (`H · vel · FOV`), retícula central discreta, `Posição e ajustes` em popover e legenda de teclado no rodapé. |
| **Presentation** | [04-apresentar.png](docs/v0151/evidence/04-apresentar.png) | [04a-after-presentation-editor-1440-light.png](docs/v0151/evidence/ux/04a-after-presentation-editor-1440-light.png) · [04b-after-presentation-playback-1440-light.png](docs/v0151/evidence/ux/04b-after-presentation-playback-1440-light.png) | Storyboard horizontal inferior + inspetor lateral `Cena` no editor; player centralizado no rodapé com barra de progresso, seletor de cena, alternância ao vivo de `Limpa` e fade suave por inatividade. |
| **Walk Tablet (Touch)** | [05-tablet-walk.png](docs/v0151/evidence/05-tablet-walk.png) | [05-after-tablet-walk-1024x768.png](docs/v0151/evidence/ux/05-after-tablet-walk-1024x768.png) | Pad direcional virtual (`Avançar`, `Recuar`, `Esquerda`, `Direita`) + elevação (`Subir`, `Descer`) no canto inferior esquerdo ligados ao loop contínuo real `touch.current` + `akg-walk-step`. |

---

## 4. Arquitetura das mudanças implementadas

### 4.1 Inspetor Lateral Direito Contextual (`inspector-store.ts`, `viewer-panels.tsx`, `viewer.tsx`)
- O painel direito (`RightPropertiesPanel`) e o sheet móvel (`MobileBottomSheet`) passaram a oferecer abas contextuais (`Propriedades`, `Anotações`, `Medições`, `Cena`) exibidas sob demanda conforme o estado ativo.
- O usuário pode sempre alternar de volta para `Propriedades` do elemento 3D sem encerrar Markup, Medição ou Apresentação.
- Em viewports `< 1024 px` (tablet retrato e smartphone), trocas automáticas de contexto atualizam a aba ativa sem forçar a abertura do drawer overlay com scrim sobre a viewport.

### 4.2 Markup & Overlays 3D (`markup-panel.tsx`, `spatial-annotations.ts`, `inspection-overlay.ts`, `inspection-scene.ts`)
- **Barra de criação compacta (`MarkupCreationBar`):** posicionada acima do dock inferior com tipos (`Ponto`, `Chamada`, `Seta`, `Revisão`), `Âncora livre`, botão `Posicionar` e instrução contextual curta integrada ao OSNAP.
- **Inspetor de Anotações (`MarkupPanel`):** busca, filtro por estado (`Todas`, `Aberto`, `Revisão`, `Resolvido`, `Ocultas`), lista numerada com ações rápidas (`Focar`, `Ocultar/Mostrar`), painel contextual de detalhes exibido somente quando há seleção (com 4 swatches de `24 × 24 px` correspondentes ao contrato `markupColors` do schema v1) e `EditableTransfer`.
- **Overlays na cena 3D:** anotações não selecionadas renderizam como pinos numerados compactos (`1`, `2`, `3`, …) com diferenciação de estado (anel tracejado âmbar para `Em revisão`, opacidade reduzida `0.62` + indicador verde para `Resolvido`). Apenas a anotação selecionada expande a pílula com título, pintada em camada SVG superior (`labelLayer`) com tema claro/escuro/Blueprint. Em Walk e Playback, todas ficam recolhidas para pinos numerados sem obstrução. O agrupamento de 6 px foi preservado integralmente (**33 nós SVG** no benchmark de 1.000 anotações).

### 4.3 Barra de Precisão & Inspetor de Medições (`precision-panel.tsx`, `measurements-inspector.tsx`, `viewer-toolbar.tsx`)
- **Faixa rápida horizontal:** separa snaps geométricos (`Extremo`, `Médio`, `Vértice`, `Próximo`, `Int. 3D`, `Perp.`, `Centro`, `Face`) e tracking/Orto em zona rolável horizontal (`flex: 1 1 auto; min-inline-size: 0`), mantendo **fixados à direita** `Unidade`, botão de `Configurações` (popover `@base-ui/react/popover` com `Casas decimais` e `Tolerância` em pixels) e botão `Medições (N)`.
- **Seletor direto de medição:** split-button com seta ao lado de `Medir` na barra inferior abre popover rápido para escolher qualquer medição de precisão ou convencional sem abrir a barra de precisão.
- **Inspetor `Medições`:** exibe nome editável, valor na unidade ativa, `ΔXYZ` formatado com unidade, badge de acurácia/proveniência, diferenciação explícita de pose (`Pose original` / `Pose modificada (ativa)` / `Pose histórica (deslocada)` / `Referência oculta`), `Ocultar`, `Localizar`, `Remover`, medições convencionais V1 e `EditableTransfer`.

### 4.4 AKG Walk HUD (`walk-controls.tsx`)
- Recolhe automaticamente os painéis laterais ao entrar no Walk e restaura o estado anterior ao sair.
- Oculta `.gg-axes` durante o Walk para eliminar colisão no canto superior direito.
- **Desktop (ponteiro fino):** badge superior esquerdo (`Walk livre · H · vel · FOV`), retícula central discreta, barra superior direita (`Posição e ajustes` em popover, `Manter posição e sair`, `Restaurar vista anterior` e faixa compacta `Nome da vista` + `Salvar vista e sair`), e legenda de teclado no rodapé.
- **Tablet / Touch (ponteiro grosso):** pad direcional virtual em cruz (`46 × 46 px` por direção) + elevação vertical (`Subir` / `Descer`) no canto inferior esquerdo, ligados diretamente ao loop contínuo real `touch.current` + `akg-walk-step`, com liberação segura em `pointerup`, `pointercancel`, `lostpointercapture` e `blur`.
- **Preparação para Grounded Walk:** nenhum controle falso de colisão/gravidade foi renderizado; os pontos de extensão e contratos estão documentados em [`WALK_COLLISION_UI_HANDOFF.md`](WALK_COLLISION_UI_HANDOFF.md).

### 4.5 AKG Presentation (`presentation-panel.tsx`)
- **Editor:** storyboard horizontal inferior (`PresentationStoryboard`) com cartões numerados (`#01`, projeção, duração, transição) + ações de criar, adicionar vista salva/importada, reordenar, `Apresentação limpa` e `Reproduzir apresentação`, sincronizado com o inspetor lateral `Cena` (`PresentationSceneInspector`).
- **Estratégia futura para miniaturas (sem fabricação):** os cartões do storyboard exibem exclusivamente metadados geométricos reais (`#01 · Persp · 5s · Corte`) sem imagens simuladas. Em uma etapa futura, miniaturas opcionais poderão ser geradas de forma assíncrona fora da thread de interação capturando `canvas.toDataURL("image/webp", 0.72)` em baixa resolução (`240 × 135`) sob demanda ao criar/atualizar cena, armazenadas em cache local transitório (fora do JSON editável para não inflar o limite de 3 MiB).
- **Reprodução (`PresentationPlaybackHud`):** player centralizado inferior com barra de progresso, contador `01 / N`, título/descrição, `Anterior`, `Reproduzir`/`Pausar`, `Próxima`, seletor rápido de cena, alternância ao vivo de `Limpa`, `Encerrar apresentação` e auto-ocultação suave após 4 s de inatividade (restaurada imediatamente por ponteiro, toque ou foco/teclado).

---

## 5. Legibilidade da viewport e alvos do Navigation Cube

- **Diagnóstico da viewport:** A baixa diferenciação percebida na fixture `pavilhao-assimetrico.gltf` decorre principalmente da própria geometria de teste (bloco sintético de 12 triângulos com material PBR branco fosco sem texturas e sem arestas ativas por padrão), não de erro de shader ou iluminação do renderer. Sem alterar materiais originais do modelo nem os modos de exibição existentes, o tom de fundo do tema claro (`--gg-bg-viewport`) foi sutilmente aprofundado de `#deddd7` para `#d5d4cd`, melhorando a leitura figura-fundo de modelos brancos de estudo volumétrico.
- **Navigation Cube (WCAG 2.5.8):** Os quatro botões da barra inferior do cubo (`Vista inicial`, `Girar 90° anti-horário`, `Girar 90° horário`, `Persp./Orto.`) foram ajustados de `21 × 22 px` para `24 × 24 px` (com projeção `35 × 24 px`), mantendo a orientação espacial CAD e as projeções das faces intactas. As facetas geométricas inclinadas (`gg-cube-point--2`/`--3`) mantêm correspondência exata com os polígonos projetados do cubo 3D (exceção geométrica essencial WCAG 2.5.8, com acesso alternativo completo via menu `Vistas` e teclado).

---

## 6. Matriz responsiva, temas e validação automatizada

### 6.1 Resoluções e temas validados (`scripts/verify-v0151-ux.mjs`)

| Viewport | Perfil | Tema | Ferramentas ativas verificadas | Overflow | Sobreposição dock | Axe WCAG 2.2 AA | Evidência |
|---|---|---|---|---|---|---|---|
| `1920 × 1080` | Desktop largo | Claro | Markup + Precisão + painéis abertos | 0 | 0 | — | [07-desktop-1920x1080.png](docs/v0151/evidence/ux/07-desktop-1920x1080.png) |
| `1440 × 900` | Desktop padrão | Claro | Markup, Precisão, Medir popover, Walk, Presentation Editor & Clean Playback | 0 | 0 | **0 violações** | [01–04b](docs/v0151/evidence/ux/01-after-markup-1440-light.png) |
| `1440 × 900` | Desktop padrão | Escuro | Markup + Precisão + painéis abertos | 0 | 0 | **0 violações** | [06-dark-markup-precision-1440.png](docs/v0151/evidence/ux/06-dark-markup-precision-1440.png) |
| `1366 × 768` | Notebook | Claro | Markup + Precisão + painéis abertos | 0 | 0 | **0 violações** | [08-notebook-1366x768.png](docs/v0151/evidence/ux/08-notebook-1366x768.png) |
| `1280 × 720` | Notebook compacto | Escuro | Markup + Precisão + painéis abertos | 0 | 0 | — | [09-notebook-1280x720-dark.png](docs/v0151/evidence/ux/09-notebook-1280x720-dark.png) |
| `1024 × 768` | Tablet paisagem (`hasTouch`) | Escuro | Walk Touch HUD (D-pad + Subir/Descer) | 0 | 0 | **0 violações** | [05-after-tablet-walk-1024x768.png](docs/v0151/evidence/ux/05-after-tablet-walk-1024x768.png) |
| `768 × 1024` | Tablet retrato (`hasTouch`) | Claro | Presentation Storyboard + viewport livre | 0 | 0 | — | [10-tablet-portrait-768x1024.png](docs/v0151/evidence/ux/10-tablet-portrait-768x1024.png) |
| `375 × 812` | Smartphone (`hasTouch`) | Escuro | Precisão expandida + targets touch | 0 | 0 | — | [11-mobile-375x812.png](docs/v0151/evidence/ux/11-mobile-375x812.png) |

### 6.2 Comandos executados e resultados reais observados

| Comando | Resultado | Observação |
|---|---|---|
| `npm run typecheck` | **PASS** | 0 erros TypeScript estrito |
| `npm run lint` | **PASS** | 0 erros, 0 avisos ESLint / React 19 |
| `npm run test` | **PASS** | **137 / 137** testes unitários preservados |
| `npm run build` | **PASS** | Next.js 16.4.6 (Turbopack) |
| `GEOGEN_STATIC_EXPORT=1 npm run build` | **PASS** | Exportação estática validada |
| `npm run test:v0151` | **PASS** | 8/8 unitários + E2E completo, 0 erros console, 0 requisições externas, **33 nós SVG** com 1.000 markups, **0 violações Axe WCAG 2.2 AA** (`markup`, `apresentar`, `walk-tablet`) |
| `npm run test:v015` | **PASS** | Seleção retangular, OSNAP, Orto ΔXYZ e Centro 3DM preservados |
| `npm run test:v014` | **PASS** | Regressão V0.14 preservada |
| `npm run test:v0914` | **PASS** | Regressão V0.9.14 preservada |
| `node scripts/verify-v0151-ux.mjs` | **PASS** | 7 resoluções (8 cenários Claro/Escuro), botões do Navigation Cube `≥ 24 × 24 px`, 0 violações Axe em 6 auditorias |

---

## 7. Limitações conhecidas e próximos passos

- **Dispositivos físicos:** A validação tátil (`1024 × 768`, `768 × 1024`, `375 × 812`) foi executada via emulação Playwright (`hasTouch: true`) e **não substitui testes em tablet físico, Safari/iPadOS e caneta/stylus**.
- **Walk com colisão / Grounded Walk:** Não implementado nesta etapa (conforme escopo); a interface atual expõe exclusivamente **Walk livre** e documenta o contrato de evolução para o Codex em [`WALK_COLLISION_UI_HANDOFF.md`](WALK_COLLISION_UI_HANDOFF.md).
- **Miniaturas no storyboard:** Adotam cartões geométricos com metadados reais; miniaturas assíncronas opcionais ficam propostas para etapa futura sem impacto no JSON editável.

---

## 8. Alinhamento da barra inferior e Precision Dock horizontal (05/12/2026)

Durante a homologação manual da V0.15.1, identificou-se que o contador de elementos visíveis (`18 vis.`) ficava parcialmente sobreposto atrás da extremidade direita da toolbar principal (`Explodir`), enquanto o painel `Precisão` ainda ocupava uma segunda fileira acima da barra principal.

### 8.1 Causa raiz da sobreposição

- **Dois elementos `position: absolute` independentes na mesma faixa inferior de `.gg-viewport`:** `.gg-toolbar-wrap` (`left: 50%; transform: translateX(-50%); z-index: 12`) e `.gg-viewport-status` (`inset: auto 12px 14px auto; z-index: 8`) competiam pela mesma região sem qualquer contêiner de layout compartilhado.
- **Falha por capacidade do modelo + largura real da viewport:** quando um modelo GeoGen expunha `Explodir` + `Walk`, a toolbar principal atingia `1.014 px`. Em viewports reais entre `1.081 px` e `1.180 px` (acima da container query antiga de `1.080 px` que ocultava `.gg-viewport-status`, por exemplo `1390 × 900` com o painel direito aberto → viewport real `1.093 px`), a borda direita da toolbar (`x = 1.053 px`) avançava sobre `.gg-viewport-status` (`x = 1.014 px`), gerando **sobreposição medida de `39 × 28 px` (58% do contador encoberto)** com `0 px` de overflow horizontal da página.
- **Alturas desalinhadas:** os três módulos inferiores tinham alturas distintas (`36 px` em `.akg-precision-tab`, `42 px` em `.gg-toolbar`, `29 px` em `.gg-viewport-status`) e `Precisão` empilhava verticalmente acima da barra.

### 8.2 Solução arquitetural aplicada

- **Contêiner compartilhado (`akg/src/features/viewer/components/viewport-bottom-dock.tsx` + `bottom-dock-layout.ts`):** criado `ViewportBottomDock`, único contêiner inferior dentro de `.gg-viewport`, coordenando:
  - Faixa contextual acima (`.akg-bottom-dock__context`: `akg-selection-bar`, `akg-markup-bar`, `akg-storyboard`, `akg-cad-dock` / `akg-precision-banner`).
  - Fileira horizontal compartilhada `[ Precision Toolbar ]  [ Main Toolbar ]  [ Visible Count ]` em Flexbox (`gap: 8px`, `min-inline-size: 0`), com altura unificada (`--akg-dock-height: calc(var(--gg-target-size) + 10px)` → **`42 px` desktop / `54 px` touch**), bordas (`--gg-border-strong`) e raios (`--gg-radius-lg`) coerentes, preservando independência visual entre os três módulos.
  - Resolução determinística `resolveBottomDockLayout` via `ResizeObserver` sobre a largura real da viewport (descontando painéis laterais abertos/redimensionados), combinada às capacidades do modelo (`hasExplode`), ferramentas condicionais de seleção/visibilidade, estado expandido de `Precisão` e tipo de ponteiro (`pointer: coarse`).
- **Precision Dock horizontal (`precision-panel.tsx`, `globals.css`):**
  - **Estado recolhido:** ícone `Crosshair`, texto `Precisão`, indicador de OSNAP ativo (`on` / `measuring` / `off`), resumo `OSNAP N · unidade` (oculto automaticamente quando em modo `collapsed-compact`) e seta horizontal **`ChevronRight`** comunicando abertura lateral (sem seta vertical).
  - **Estado expandido:** revela lateralmente, na mesma altura (`42 px` desktop / `54 px` touch), o botão de recolhimento lateral (`Crosshair` + ponto + **`ChevronLeft`**), `OSNAP` global, os **8 snaps geométricos** (`Extremo`, `Ponto médio`, `Vértice`, `Próximo`, `Interseção 3D`, `Perpendicular`, `Centro`, `Face`), **2 guias de rastreamento** (`Alinhamento por eixos`, `Paralelismo`), **restrição `Orto`**, seletor de **Unidade** e popover **Configurações** (`Casas decimais`, `Tolerância` e atalho `Abrir painel de medições`), utilizando os `SnapGlyph` CAD com tooltips (`ActionTooltip`) e nomes acessíveis. Campos de edição e listas persistidas permanecem exclusivamente nos painéis laterais; os modos de medição continuam no split-button `Medir`.
  - **Transição e isolamento:** abertura lateral curta (`160 ms`, `cubic-bezier(0.2, 0, 0, 1)`, `interpolate-size: allow-keywords` como melhoria progressiva, desativada em `prefers-reduced-motion: reduce`), sem deslocar câmera, alterar modelo, iniciar medição automaticamente ou modificar snaps ativos.
  - **Banner de medição preservado:** removida a regra que ocultava `.akg-precision-banner` quando a barra de precisão estava aberta, garantindo acesso contínuo ao status da medição e ao botão `Cancelar`.

### 8.3 Adaptação responsiva em três camadas

| Camada | Condição real na viewport | Precision Toolbar | Main Toolbar | Visible Count |
|---|---|---|---|---|
| **Wide** | `1920 × 1080` (com ou sem painéis), `1440 × 900` (painéis fechados) | Recolhida completa (`OSNAP 7 · mm`) ou **expandida lateralmente na mesma linha** (ícones CAD + tooltips ou rótulos completos acima de ~`1.850 px`) | Completa (recolhida) ou adaptada em ícones com tooltips ao expandir Precisão, sem recorte | Visível e alinhado à direita (`42 px`) |
| **Medium** | `1440 × 900` / `1366 × 768` com painéis abertos, `1024 × 768` tablet paisagem | Recolhida completa ou compacta (`Precisão ● ›`) na mesma linha; ao expandir em largura insuficiente, promove fallback horizontal de 2ª fileira acima da Main Toolbar | Redução seletiva de rótulos (`.gg-hide-md`) ou ícones com tooltips (`42 px` desktop / `54 px` touch) | Visível e compacto (`18 vis.`), sem sobreposição |
| **Narrow / Tablet retrato / Mobile** | `1280 × 720` com ambos painéis abertos, `768 × 1024`, `375 × 812` | Fileira superior dedicada (`Precisão` + contador quando recolhida; faixa horizontal com rolagem localizada `overscroll-behavior-inline: contain` quando expandida) | Fileira inferior preservada e funcional com alvos touch `44 px` e rolagem horizontal suave (`scroll-snap-type: x proximity`) | Sempre legível (no topo quando recolhido ou ao lado da barra principal quando expandido) |

### 8.4 Evidências visuais Antes × Depois (`docs/v0151/evidence/dock/`)

| # | Cenário | Evidência | Verificação |
|---|---|---|---|
| 1 | Toolbar anterior + sobreposição (`39 × 28 px`) | [01-before-toolbar-overlap.png](docs/v0151/evidence/dock/01-before-toolbar-overlap.png) · [ref](docs/v0151/evidence/dock/01-before-toolbar-overlap-ref.png) | Reprodução exata de `18 vis.` atrás de `Explodir` |
| 2 | Nova organização recolhida (`1440 × 900` escuro) | [02-after-collapsed-1440-dark.png](docs/v0151/evidence/dock/02-after-collapsed-1440-dark.png) | `[203 px] + 8 px + [1014 px] + 8 px + [71 px]`, `h = 42 px` |
| 3 | Nova organização expandida horizontal (`1440 × 900` & `1920 × 1080` com painéis) | [03-after-expanded-1440-dark.png](docs/v0151/evidence/dock/03-after-expanded-1440-dark.png) · [03b-desktop-1920x1080-panels-expanded.png](docs/v0151/evidence/dock/03b-desktop-1920x1080-panels-expanded.png) | `[642 px] + 8 px + [504 px] + 8 px + [71 px]`, `0` recorte, câmera inalterada |
| 4 | Tema claro (`1440 × 900` expandido) | [04-theme-light-1440-expanded.png](docs/v0151/evidence/dock/04-theme-light-1440-expanded.png) | 0 violações Axe WCAG 2.2 AA |
| 5 | Tema escuro com painel direito aberto (`1440 × 900`) | [05-theme-dark-1440-panel-open.png](docs/v0151/evidence/dock/05-theme-dark-1440-panel-open.png) | Zona exata da antiga sobreposição (`1.143 px`), agora com `0` interseção |
| 6 | Notebook com painéis laterais abertos (`1366 × 768` & `1280 × 720`) | [06-notebook-1366x768-panels-open.png](docs/v0151/evidence/dock/06-notebook-1366x768-panels-open.png) · [06b-notebook-1280x720-panels-open.png](docs/v0151/evidence/dock/06b-notebook-1280x720-panels-open.png) | Compactação progressiva em `1366` e fallback limpo em 2 fileiras em `1280` expandido |
| 7 | Tablet em orientação paisagem (`1024 × 768`, `hasTouch`) | [07-tablet-landscape-1024x768.png](docs/v0151/evidence/dock/07-tablet-landscape-1024x768.png) | 1 fileira (`h = 54 px`, alvos touch `44 px`), `18 vis.` legível |
| 8 | Adaptação para viewport estreita (`768 × 1024` & `375 × 812`, `hasTouch`) | [08-narrow-viewport-768x1024.png](docs/v0151/evidence/dock/08-narrow-viewport-768x1024.png) · [09-mobile-375x812.png](docs/v0151/evidence/dock/09-mobile-375x812.png) | 2 fileiras com rolagem localizada, `0 px` overflow, `18 vis.` legível |

### 8.5 Matriz de validação automatizada (`scripts/verify-v0151-dock.mjs` e regressões)

- **23 verificações geométricas de bounding rectangles** (interseção par-a-par `<= 1 px`, checagem de recorte interno em fileira única e `scrollWidth <= innerWidth`) cobrindo `1920 × 1080`, `1440 × 900`, `1366 × 768`, `1280 × 720`, `1024 × 768`, `768 × 1024` e `375 × 812`, com painéis abertos/fechados, seleção ativa, medição ativa, markup ativo, alteração dinâmica de snaps (`OSNAP 7 → 5 → off → 7`) e unidades (`mm → m → mm`).
- **5 formatos validados:** GLB genérico, GeoGen (`pavilhao-explosao` com `Explodir` e `18 vis.`), Rhino `.3dm` (confirmando snap `Centro` habilitado), IFC e SketchUp `.skp` — todos com `0` sobreposições ([dock-verification-report.json](docs/v0151/evidence/dock/dock-verification-report.json)).
- **Comandos executados com sucesso (05/12/2026 em `akg/`):** `npm run typecheck`, `npm run lint`, `npm run test` (**152/152**, incluindo 3 testes novos em `tests/v0151-bottom-dock.test.mjs`), `npm run build`, `GEOGEN_STATIC_EXPORT=1 npm run build`, `node scripts/verify-v0151-dock.mjs` (**0 violações Axe WCAG 2.2 AA** nos temas Claro e Escuro), `npm run test:v0151`, `npm run test:v015`, `node scripts/verify-v0151-ux.mjs`, `npm run test:v014` e `npm run test:v0914`.
