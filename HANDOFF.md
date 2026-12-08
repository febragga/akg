# AKG — handoff

- **Versão** `0.15.1` no pacote · Texturas 3DM/PBR/RDK, filtragem anisotrópica, modo Materiais e small fix de UV para VisualARQ
- **Data** 08/12/2026
- **Branch** `main`
- **Responsável pelas decisões** Fernando Braga

## Small fix: mapeamento de texturas em objetos VisualARQ (`vaWall`, `vaSlab`, `vaColumn`) · 08/12/2026

- **Causa raiz:** objetos paramétricos VisualARQ são armazenados no `.3dm` como blocos (`InstanceReference` + `Brep`/`Mesh`) cujas render meshes frequentemente chegam sem UV, com faces laterais/topo degeneradas em 1D (`det = 0`), com UVs de domínio NURBS `[0, 1] × [0, 1]` severamente alongadas entre faces de proporções distintas ou dependendo de projeção `WCS` / `WCS Box` do Rhino RDK. Além disso, o fallback anterior calculava UV por vértice em espaço local (ignorando transformações de bloco/instância, cantos com vértices compartilhados e paredes oblíquas).
- **Solução (`rhino/types.ts`, `rhino/extract.ts`, `rhino/scene.ts`):**
  - Preserva UVs de `mesh.textureCoordinates()` quando `toThreejsBuffers()` não as inclui, detecta `projection-mode` RDK (`wcs` / `wcs-box`) e identifica blocos/objetos VisualARQ (`vaWall`, `vaSlab`, `vaColumn`, etc.) por nome/descrição/UserText.
  - Valida a qualidade geométrica das UVs no espaço mundo nativo (respeitando transformações de bloco/instância e avaliando todas as faces de um `Brep` em conjunto), preservando integralmente UVs válidas de objetos convencionais.
  - Quando UVs estão ausentes, degeneradas, severamente distorcidas ou em modo WCS, aplica projeção planar/box por face com base ortonormal tangente no plano da face (V alinhado ao eixo Z, escala física 1:1 em qualquer ângulo — 0°, 45°, etc. — e continuidade exata entre faces coplanares em instâncias distintas, respeitando escala física em metros ou em unidades nativas para WCS).
- **Verificação:** regressão adicionada em `tests/v011-rhino.test.mjs` cobrindo `vaWall` (coplanares e 45°), `vaSlab`, `vaColumn`, preservação de UVs válidas e escala WCS em milímetros; `typecheck`, `lint`, `test` e `build` aprovados.

## Correção de texturas 3DM, qualidade de filtragem e renomeação "Materiais" · 08/12/2026

- **Extração de materiais e texturas Rhino `.3dm` (`rhino/extract.ts`, `rhino/types.ts`, `rhino/worker.ts`):**
  - Suporte completo a **PBR** (`pbr.baseColor`, `pbr.opacity`, `pbr.roughness`, `pbr.metallic`, `pbr.emissionColor`) e **RDK `RenderContent` / `RenderMaterial` / `RenderTexture`** (`toMaterial()`, árvore de filhos `RenderTexture` com wrappers aninhados respeitando `childSlotOn`, e fallback seguro de filenames no XML do `RenderMaterial` restrito aos arquivos embutidos no `.3dm`).
  - Resolução local robusta de caminhos embutidos (`file.embeddedFilePaths()` + `file.embeddedFiles()`): fallback por caminho normalizado (`\`/`/`, drive, caixa, URL-encoded) e sufixo/basename sem jamais acessar recursos externos.
  - Extração de mapas adicionais (`bumpMap`, `roughnessMap`, `metalnessMap`, `alphaMap`, `emissiveMap`) com `wrapU`/`wrapV`, `repeat`, `offset` e `rotation` (graus → radianos), deduplicação de buffers em `document.textures` e fallback `MeshType.Any` em Breps/Extrusions.
  - Suporte a imagens **BMP** e **GIF** (`image-dimensions.ts`, `rhino/extract.ts`) e orçamento de texturas ampliado para modelos de 200 MiB (`defaultImportLimits.texturePixels = 192M`, budget Rhino `128 MiB` total / `24 MiB` por imagem, priorizando mapas primários).
- **Renderização e qualidade de texturas (`rhino/scene.ts`, `sketchup/scene.ts`, `viewport.tsx`):**
  - Corrigido `RepeatWrapping` padrão (antes `ClampToEdgeWrapping` chapava superfícies com UVs fora de `[0, 1]`), aplicadas transformações UVW (`repeat`, `offset`, `rotation`), `DoubleSide` para malhas Rhino e cor neutra `#ffffff` quando há `map` de albedo (evitando multiplicação/escurecimento por `diffuseColor` de fallback).
  - Fallback automático de projeção UV box/triplanar em metros para malhas Rhino sem UVs explícitas (comum em WCS / Box Mapping / Breps).
  - Filtragem trilinear (`LinearMipmapLinearFilter` / `LinearFilter`) com mipmaps, `flipY = false` para `ImageBitmap` e **anisotropia adaptativa até 16×** (`gl.capabilities.getMaxAnisotropy()`) aplicada a todas as texturas da cena (`3dm`, `glb`, `gltf`, `skp`).
- **Renomeação `"Materiais GLB"` → `"Materiais"`:** atualizados os três idiomas (`pt-BR`: `"Materiais"`, `en`: `"Materials"`, `fr`: `"Matériaux"` em `locales/*/viewer.json`) e cabeçalhos de documentação (`documentation-panel.tsx`, `sheets.ts`).
- **Verificação:** `npm run typecheck`, `npm run lint`, `npm run test` (**181/181**, incluindo novos testes em `tests/v011-rhino.test.mjs`) e `npm run build` (com rebuild do worker Rhino) aprovados sem erros.

## Ampliação do limite de importação para 200 MiB · 08/12/2026

- **Limite por fonte (`akg/src/lib/akg/import.ts`):** `defaultImportLimits.sourceBytes` ampliado de `100 MiB` para **`200 MiB`** (`200 * 1024 ** 2`) — propagado automaticamente para `.3dm`, `.glb`, `.gltf`, `.ifc`, `.skp`, `maxGlbBytes`, `viewer.tsx`, `revision-workspace.ts` e workers de importação — e `declaredBufferBytes` ajustado proporcionalmente de `160 MiB` para **`320 MiB`** (`320 * 1024 ** 2`) para suportar malhas de renderização maiores em arquivos `.3dm` até 200 MiB.
- **Importador Rhino `.3dm` (`rhino/extract.ts`, `rhino/import.ts`):** orçamento total de texturas embutidas ampliado de `32 MiB` para **`64 MiB`** (`4 * maxTextureBytes`) e timeout do Worker Rhino aumentado para **`180 s`** (respeitando `context.timeoutMs`).
- **i18n e documentação:** textos de limites atualizados em `pt-BR`, `en` e `fr` (`home.json`), `ARCHITECTURE.md` e cobertura em `tests/v010-akg.test.mjs`.

## Clash Detection Engine 2.0 · 07/12/2026

- **Branch** `feat/clash-detection-engine`. Parte do conjunto de trabalho local da IFC Knowledge Engine e do commit `d349805`. Versão sugerida V0.15.3 após homologação da V0.15.2.
- **Núcleo** Índices de dois níveis, validação de arestas, testes de triângulos, contenção, afastamento e identidades escopadas. Um Worker reutiliza índices e é descartado ao cancelar ou trocar de modelo.
- **Operação** Ferramenta **Colisões** no visor. Configura grupos e regras, interpreta contexto IFC, apresenta resultados e evidências, acompanha estado e exporta CSV/JSON.
- **Verificação** 179 testes, lint, typecheck, builds padrão e estático e smoke em PT-BR, EN e FR passaram. A regressão específica do Grounded Walk passou em desktop/touch e em GLB, IFC, 3DM e SKP. A matriz geométrica, os benchmarks e os limites estão no [relatório técnico](docs/CLASH_DETECTION_ENGINE.md). A regressão V0.12 passou em quatro viewports com o caminho de corte e medição atualizado.
- **Limites** Tablet físico, corpus profissional, comparação entre fontes distintas na interface, matriz multidisciplinar e BCF aguardam homologação. Profundidade e volume de penetração permanecem indisponíveis.

## IFC Knowledge Engine · 07/12/2026

- **Branch**. `feat/ifc-knowledge-engine` a partir de `d349805`, que reúne a localização PT-BR, EN e FR. A versão declarada do aplicativo continua V0.15.1. A versão sugerida para a etapa é V0.15.2.
- **Núcleo**. `ifc-knowledge.ts` e `ifc-query.ts` consultam as tabelas do adaptador web-ifc existente. Entrada/saída de relações, origem do valor, estado nulo/ausente/sem suporte, índices por classe, unidades, agregação e diagnóstico usam identidade escopada.
- **Viewer**. **Estrutura → Conhecimento IFC** reúne consultas com E/OU/negação, resultados selecionáveis e isoláveis, tabela paginada com CSV/JSON, cores e diagnóstico. O Inspector navega por relações e preserva histórico e contexto, inclusive para entidades sem malha. A área e o volume triangulados ficam em campos próprios no Inspector.
- **Persistência**. novos detalhes são opcionais nas tabelas IFC processadas. A representação antiga continua legível. A reimportação da fonte recupera informações expandidas.
- **Evidência**. `npm test` passou 166 testes e `npm run test:ifc-reference` passou nos cinco modelos de certificação. Lint, tipos, build padrão e estático e smoke do novo workspace em desktop e tablet emulado passaram. O roteiro histórico `test:v012` parou no seletor antigo de Inspeção espacial, presente na base. Benchmarks da importação e da consulta constam na [documentação técnica](docs/IFC_KNOWLEDGE_ENGINE.md).
- **Limitações**. IFC4.3 experimental. A homologação física em tablet, corpus de autoria comercial, validação IDS, cobertura georreferenciada avançada e medição de FPS com arquivos grandes seguem pendentes. Os contratos de geometria, origem e relações estão disponíveis para integração futura com Clash Detection 2.0 e AKS.

## Sistema Completo de Internacionalização e Localização · PT-BR, EN, FR (Antigravity · 07/12/2026)

Implementada a infraestrutura completa de internacionalização (`i18n`) e localização (`l10n`) do AKG em **Português brasileiro (`pt-BR`)**, **Inglês (`en`)** e **Francês (`fr`)**, sem dependências externas adicionais, preparada como módulo Shared-Core reutilizável pelo futuro **AKS**:

- **Núcleo Shared-Core (`akg/src/lib/akg/i18n/`):** `config.ts` (`pt-BR`/`en`/`fr`, códigos compactos `PT`/`EN`/`FR` sem bandeiras, normalização BCP-47 e fallback `en`), `glossary.ts` (glossário técnico centralizado de arquitetura, BIM/IFC, geometria, fabricação digital e engenharia estrutural para o futuro AKS + `localizeIfcClass()` somente na camada de apresentação), `formatters.ts` (`Intl.NumberFormat` / `Intl.DateTimeFormat` em cache sem alterar precisão nem converter unidades/moedas), `engine.ts` (interpolação `{var}`, `Intl.PluralRules`, fallback `locale → en → pt-BR → key` e auditoria `auditLocaleParity()`), `store.ts` (Zustand, persistência `localStorage["akg:locale"]`, sincronização entre abas, `<html lang>` + `document.title`/`meta[name="description"]`) e `provider.tsx` (`<I18nProvider>`, `useLocale()`, `useI18n()` sem hydration mismatch).
- **30 dicionários modulares (`locales/{pt-BR,en,fr}/*.json`):** 10 namespaces (`common`, `home`, `navigation`, `viewer`, `geometry`, `ifc`, `assembly`, `clash`, `documentation`, `errors`) com 100% de paridade de chaves e placeholders, integrados aos módulos legados (`copy.ts`, `v05-copy.ts`..`v015-copy.ts`) via `createLiveLocaleProxy()` sem duplicação de strings.
- **Seletor de idioma & UI (`language-switcher.tsx`, `home-launchpad.tsx`, `viewer-topbar.tsx`, `settings-dialog.tsx`, `globals.css`, `home.css`):** controle compacto com ícone `Globe` + código `PT`/`EN`/`FR` (sem bandeiras) posicionado imediatamente à esquerda de `<ThemeToggle />` na landing page e na topbar do viewer, espelhado no menu overflow mobile e em `Configurações → Aparência` (com aviso explícito de independência em relação às unidades de medida).
- **Cobertura integral e integridade BIM:** traduzidas landing page, topbar, toolbars, painéis Estrutura/Propriedades, BIM Explorer/Inspector/Quantities (exibindo `Viga (IfcBeam)` / `Beam (IfcBeam)` / `Poutre (IfcBeam)` enquanto preserva `Ifc*`, GUIDs, Psets e CSV canônicos intactos), SketchUp, diagnósticos, Biblioteca Local, Markup, Walk (Livre e No piso com colisão), Presentation, Precision/OSNAP, Cubo de Navegação 3D (`SUP/FRT/DIR` · `TOP/FNT/RGT` · `DES/FAC/DRT`), Paleta de Comandos, Menu de Contexto, Controles e formatadores numéricos/datas.
- **Validação local (07/12/2026 em `akg/`):**
  - `npm run typecheck`: 0 erros.
  - `npm run lint`: 0 erros, 0 avisos.
  - `npm run test`: **159/159** testes aprovados (152 existentes + 7 novos em `tests/i18n.test.mjs`, validando 100% de paridade de chaves/placeholders, detecção de navegador, pluralização, glossário, integridade IFC e formatadores `Intl`).
  - `npm run build` e `GEOGEN_STATIC_EXPORT=1 npm run build`: ambos aprovados sem erros.
  - `npm run test:i18n` (`scripts/verify-i18n.mjs`): detecção automática (`en-US → en`, `fr-FR → fr`, `de-DE → en`, `pt-BR → pt-BR`), troca instantânea `PT → EN → FR` com modelo 3D carregado preservando o mesmo elemento `<canvas>` WebGL (0 reload, seleção preservada, unidade de exibição inalterada), persistência após reload, `0 px` de overflow horizontal em Francês em 7 viewports (Desktop `1440×900`, Notebook `1366×768`, Tablet `1024×768`, Mobile `375×812`), `0` violações Axe WCAG 2.2 AA em Home e Viewer FR Escuro e `0` erros de console/página.
  - Regressões Playwright: `npm run test:v0151`, `npm run test:v0151-collision` e `npm run test:v015` todas aprovadas sem erros.
- **Documentação:** criado [INTERNATIONALIZATION.md](INTERNATIONALIZATION.md) e atualizado [ROADMAP.md](ROADMAP.md).
- **Limitações conhecidas:** HTML estático pré-renderizado inicia em `pt-BR` com sincronização imediata pré-paint de `<html lang>` e hidratação client-side; avisos internos de baixo nível dos workers de importação mantêm texto técnico de origem; homologação em tablet físico permanece pendente.

**Próxima etapa:** revisão e homologação por Fernando Braga nos três idiomas (desktop, notebook e tablet físico) e autorização para merge/push da branch `feat/i18n-localization`. Push, merge e deploy permanecem pendentes de autorização.

## Alinhamento da Barra Inferior & Precision Dock Horizontal · V0.15.1 (Antigravity · 05/12/2026)

Corrigida a sobreposição entre o contador de elementos visíveis (`18 vis.`) e a extremidade direita da toolbar principal (`Explodir`) — causada por dois blocos `position: absolute` independentes (`.gg-toolbar-wrap` `z-index: 12` vs `.gg-viewport-status` `z-index: 8`) que colidiam em `39 × 28 px` em viewports reais entre `1.081` e `1.180 px` — e reorganizado o `Precision Dock` para operar horizontalmente à esquerda da `Main Toolbar`:

- **Contêiner compartilhado (`viewport-bottom-dock.tsx`, `bottom-dock-layout.ts`, `viewer-toolbar.tsx`, `viewer.tsx`, `globals.css`):** unifica faixas contextuais acima (`akg-selection-bar`, `akg-markup-bar`, `akg-storyboard`, `akg-cad-dock`/`akg-precision-banner`) e a fileira inferior `[ Precision Toolbar ] [ Main Toolbar ] [ Visible Count ]` em Flexbox com altura única (`--akg-dock-height`: `42 px` desktop / `54 px` touch), `gap: 8px`, raios/bordas coerentes e resolução adaptativa (`wide` / `medium` / `narrow` + fallback de 2 fileiras) baseada na largura real da viewport via `ResizeObserver` e capacidades do modelo.
- **Precision Toolbar horizontal (`precision-panel.tsx`):** estado recolhido mínimo com ícone `Crosshair`, texto `Precisão`, indicador de OSNAP, resumo `OSNAP N · unidade` (oculto no modo compacto) e seta horizontal `ChevronRight`; expansão lateral (`160 ms`, `ChevronLeft` para recolher) revelando OSNAP global, os 8 snaps geométricos CAD, 2 guias de rastreamento, `Orto`, `Unidade` e popover `Configurações` — sem mover câmera, iniciar medição ou duplicar listas de medições.
- **Validação local (05/12/2026 em `akg/`):** passaram `npm run typecheck`, `npm run lint`, `npm run test` (**152/152**, incluindo 3 testes novos em `tests/v0151-bottom-dock.test.mjs`), `npm run build`, `GEOGEN_STATIC_EXPORT=1 npm run build`, `node scripts/verify-v0151-dock.mjs` (**23 verificações** de interseção de bounding rects em **7 resoluções** `1920×1080`..`375×812`, **5 formatos** GLB/GeoGen/3DM/IFC/SKP, Claro/Escuro, painéis abertos/fechados, câmera estável, **0 sobreposições**, **0 violações Axe WCAG 2.2 AA**), `npm run test:v0151`, `npm run test:v015`, `node scripts/verify-v0151-ux.mjs`, `npm run test:v014` e `npm run test:v0914`. Evidências em `docs/v0151/evidence/dock/` e detalhes em [UI_UX_REPORT_V0151.md](UI_UX_REPORT_V0151.md#8-alinhamento-da-barra-inferior-e-precision-dock-horizontal-05122026).

**Próxima etapa:** homologação visual em dispositivo físico (desktop/notebook/tablet) e aprovação de Fernando Braga para merge/push da branch `fix/v0.15.1-bottom-toolbar-dock`. Push, merge e deploy permanecem pendentes de autorização.

## Advanced Spatial Navigation · V0.15.1

O HUD do Gemini oferece Livre e No piso. O índice transitório compartilha o BVH por geometria e mantém a identidade das ocorrências. A cápsula trabalha em metros do modelo, com piso, gravidade, varredura conservadora, deslizamento, degraus e recuperação. A escala é confirmada antes de preparar as colisões. Cortes visuais mantêm obstáculos, e regiões incompletas interrompem o avanço ao perder apoio residente.

Lint, tipos, 149 testes, build normal e estático passaram. O smoke Chrome, a regressão dos formatos e as métricas estão no [relatório](docs/v0151/WALK_COLLISION_TEST_REPORT.md). A [fixture](docs/v0151/fixtures/walk-lab.glb) e o [guia de Walk](docs/v0151/WALK_NAVIGATION.md) servem para homologação. Próxima etapa de verificação em tablet físico e arquivos autorizados, com atenção a escadas estreitas, vistas carregadas por região e orçamento de consulta em malhas densas.


## Integração UI/UX da V0.15.1 — Architectural Toolkit (Antigravity · 05/12/2026)

As superfícies funcionais implementadas pelo Codex na V0.15.1 (`Markup`, `Barra de Precisão + Medições Persistidas`, `Walk livre`, `Presentation Editor + Playback` e `Estado Editável`) foram integradas à identidade visual aprovada da V0.15.0 (**AKG — Architecture, Knowledge & Geometry** · **Seção Triádica** · Geist/Geist Mono · paleta mineral XYZ · temas Claro/Escuro/Blueprint) sem alterar engine geométrica, importadores, picking/snapping/medição, schemas (`akg-editable-project` v1 / JSON V1), referências espaciais, matemática do Walk, restauração de Playback ou `GeoGenExporter`:

- **Inspetor Lateral Direito Contextual (`inspector-store.ts`, `viewer-panels.tsx`, `viewer.tsx`):** `RightPropertiesPanel` e `MobileBottomSheet` passaram a suportar abas contextuais (`Propriedades | Anotações | Medições | Cena`), permitindo voltar a `Propriedades` do elemento 3D a qualquer momento. Em viewports `< 1024 px`, trocas automáticas de contexto não forçam a abertura do drawer overlay com scrim sobre a viewport.
- **Markup & Overlays 3D (`markup-panel.tsx`, `spatial-annotations.ts`, `inspection-overlay.ts`, `inspection-scene.ts`):** painel flutuante substituído por **Barra Compacta de Criação** acima do dock inferior + **Inspetor de Anotações** na lateral direita (busca, filtros, cards numerados, detalhes exibidos somente quando há seleção, swatches de `24 × 24 px`). Na cena 3D, anotações não selecionadas usam pinos numerados compactos com distinção de status (`Aberto` / `Em revisão` / `Resolvido`) e apenas o item selecionado expande pílula em camada SVG superior; Walk e Playback mantêm pinos limpos. Agrupamento de 6 px preservado (**33 nós SVG** com 1.000 markups).
- **Barra de Precisão & Medições (`precision-panel.tsx`, `measurements-inspector.tsx`, `viewer-toolbar.tsx`):** drawer de ~330 px reduzido para faixa horizontal compacta (~76 px) com snaps roláveis, `Unidade` fixada sem recorte, `Configurações` em popover `@base-ui/react/popover`, seletor direto de modos no botão `Medir` e registros persistidos no inspetor lateral `Medições` (com `ΔXYZ` formatado na unidade ativa e distinção clara entre pose original/ativa/histórica).
- **AKG Walk HUD (`walk-controls.tsx`):** painéis laterais e `.gg-axes` recolhem automaticamente durante o Walk e restauram ao sair. Desktop usa badge de telemetria (`H · vel · FOV`), retícula central discreta, `Posição e ajustes` em popover, barra compacta de salvar vista/sair e legenda de teclado no rodapé (sem botões direcionais textuais). Dispositivos touch exibem pad direcional virtual + `Subir`/`Descer` no canto inferior esquerdo conectados ao loop contínuo `touch.current` + `akg-walk-step`. Nenhum controle falso de Grounded Walk foi exibido; contrato de evolução documentado em [WALK_COLLISION_UI_HANDOFF.md](WALK_COLLISION_UI_HANDOFF.md).
- **AKG Presentation (`presentation-panel.tsx`):** editor dividido em **Storyboard horizontal inferior** (cartões numerados com projeção, duração e transição, sem miniaturas fabricadas) + **Inspetor `Cena`** na lateral direita; player centralizado na reprodução com barra de progresso, seletor de cena, alternância ao vivo de `Limpa` e fade suave após inatividade.
- **Navigation Cube & Legibilidade (`globals.css`):** botões da barra do cubo ajustados para `≥ 24 × 24 px` (WCAG 2.5.8) sem alterar orientação espacial; fundo claro da viewport refinado de `#deddd7` para `#d5d4cd` sem modificar materiais dos modelos.
- **Validação local (05/12/2026 em `akg/`):** `npm run typecheck` (0 erros), `npm run lint` (0 erros/avisos), `npm run test` (**137/137**), `npm run build`, `GEOGEN_STATIC_EXPORT=1 npm run build`, `npm run test:v0151` (**0 violações Axe WCAG 2.2 AA**, **33 nós SVG** em 1.000 markups), `npm run test:v015`, `npm run test:v014`, `npm run test:v0914` e `node scripts/verify-v0151-ux.mjs` (**7 resoluções** `1920×1080` a `375×812` nos temas Claro e Escuro, 0 overflow, 0 sobreposição de dock, 0 violações Axe em 6 auditorias). Evidências Antes × Depois e relatório completo em [UI_UX_REPORT_V0151.md](UI_UX_REPORT_V0151.md) e `docs/v0151/evidence/ux/`.

**Próxima etapa:** homologação visual por Fernando Braga (desktop, notebook e tablet físico/stylus — emulação Playwright não substitui dispositivo físico), autorização para merge/push, e implementação futura de **Walk com colisão / Grounded Walk** pelo Codex usando [WALK_COLLISION_UI_HANDOFF.md](WALK_COLLISION_UI_HANDOFF.md). Push, merge e deploy permanecem pendentes de autorização.

## Entrega V0.15.1 (Engenharia Codex)

Anotações, medições avançadas e sequências Apresentar persistem no estado editável do projeto, com importação e exportação JSON. Walk livre salva a pose em Vistas. Precisão reúne os controles em uma faixa horizontal acima dos modos de operação. A implementação parte de `akg/`, diretório de aplicação consolidado na V0.15.0. O nome interno do pacote e os contratos históricos continuam ativos.

Validação local concluída com lint, tipos, 137 testes, build normal e estático, smoke V0.15.1 e regressões V0.15, V0.14 e V0.9.14. A matriz de interface cobriu sete resoluções, incluindo tablet emulado. O [relatório técnico](docs/v0151/TECHNICAL_REPORT.md) detalha testes, evidências e limitações. O [handoff para Gemini](UI_UX_HANDOFF_V0151.md) descreve as superfícies de edição e os cenários de homologação. Os próximos trabalhos são a homologação física e as fundações de BIM e quantitativos da V0.15.2.

## Reorganização das toolbars CAD, Painel de Precisão e Auditoria Espacial (Antigravity · 05/12/2026)

Após a homologação manual da V0.15.0 em `main`, o menu genérico **Inspeção espacial** foi removido e a interação CAD + orientação espacial do viewport foi reorganizada sem alterar parsers, `ModelData`, importadores, cache, instanciamento, algoritmos de precisão/seleção ou `GeoGenExporter`:

- **Toolbar superior (`viewport-tools.tsx`):** `Vistas · Filtros · Exibição | Cortes · Captura · Resumo` com menus dedicados para **Cortes** (`section-options.tsx`, com ponto indicador de corte ativo e seletores `X/Y/Z` coloridos) e **Captura** (`technical-options.tsx`, reunindo PNG técnico, PNG limpo e documentação JSON V1).
- **Toolbar inferior CAD (`viewer-toolbar.tsx`):** `Navegação` (`Orbitar`, `Deslocar`, `Zoom ±`, `Enquadrar`, `Redefinir`) + `Seleção` (`Selecionar`, `Retangular`, `Múltipla`) + `Medir` + `GeoGen · Explodir` (por capacidade), com **barra contextual de seleção** progressiva acima da barra inferior quando há seleção ativa (`+ Adicionar`, `− Remover`, `Inverter`, `Na vista`, `Enquadrar`, `Isolar`, `Ocultar`, `Limpar`).
- **Painel de Precisão retrátil (`precision-panel.tsx`):** aba inferior esquerda estilo *Rhino Osnap* (`Precisão · OSNAP N`) que expande sem iniciar medição automaticamente e unifica a configuração de OSNAP em uma única interface (5 grupos: Medição sessão/convencional, 8 Snaps geométricos, Tracking Eixos/Paralela, Restrição Orto e Configurações/histórico com `ΔXYZ` colorido por eixo).
- **Auditoria e correção espacial (`spatial-colors.ts`, `cad-axes-helper.ts`, `nav-cube.ts`, `navigation-cube.tsx`, `viewport.tsx`):** confirmou-se que os importadores (`sourceFrameToModel`), `toCad`, `axisNormals`, `PrecisionFrame` e `camera-state` (`top` com `+X` direita, `+Y` cima, `+Z` observador) já eram consistentes; a inversão visual de Y/Z e o eixo apontando para baixo na vista superior vinham do `<axesHelper>` nativo Y-up do Three.js, substituído por `createCadAxesObject` alinhado a `axisNormals`. A paleta mineral XYZ foi centralizada entre Navigation Cube por normal CAD (`DIR/ESQ=X`, `POS/FRT=Y`, `SUP/INF=Z`), legenda `.gg-axes`, eixos na origem e overlays (`inspection-overlay.ts`).
- **Validação (05/12/2026 em `akg/`):** `npm run lint` (0 erros/avisos), `npm run typecheck` (0 erros), `npm run test` (**134/134**, incluindo 5 testes espaciais assimétricos em `tests/v015-spatial-orientation.test.mjs`), `npm run build`, `GEOGEN_STATIC_EXPORT=1 npm run build`, `node scripts/verify-v015-ux.mjs` (**18 capturas** em `docs/v015/evidence/redesign/`, **7 resoluções** `1920×1080` a `375×812` com `0 px` overflow e `0` sobreposições, **11 auditorias `axe-core`** com `0` violações), `npm run test:v015`, `npm run test:v014` e `npm run test:v0914`. Relatório detalhado e comparação Antes × Depois em [UI_UX_REPORT_V015.md](UI_UX_REPORT_V015.md#8-cad-toolbar-redesign--spatial-orientation-refinement-05122026--featv015-cad-toolbar-spatial).

**Próxima etapa:** revisão humana das 18 evidências em `docs/v015/evidence/redesign/`, autorização para merge/push na `main`, atualização dos seletores de scripts legados (`verify-v06`..`v013`) quando necessário e homologação em tablet físico/stylus na V0.16. Push, merge e deploy permanecem pendentes de autorização.

## Integração visual, aprovação da marca e refinamento final AKG V0.15.0 (Antigravity)

A identidade oficial (**Seção Triádica** — Direção B aprovada por Fernando Braga), o design system consolidado e o refinamento visual final da V0.15.0 foram integrados sobre a engine do Codex na pasta renomeada `akg/` (com `.gitignore` atualizado para ignorar `/akg/public/_akg/`, `/akg/src/lib/geogen/validation/validators.generated.cjs` e `/akg/out/`), preservando integralmente parsers, motores geométricos, caches, schemas e `GeoGenExporter`:

- **Marca oficial (Seção Triádica):** ativos definitivos consolidados em `akg/public/brand/` (`akg-symbol.svg`, `-light`, `-dark`, `-mono`, `-android-adaptive.svg`, `akg-geogen-lockup.svg`, `akg-og.png`), ícones da aplicação substituídos (`app/icon.svg`, `app/favicon.ico`, `app/apple-icon.png`, `public/icons/icon-192.png`, `icon-512.png`, `manifest.ts`, `public-metadata.ts`) e componente único centralizado em `akg/src/features/viewer/components/akg-symbol.tsx`. A wordmark permanece reservada ao desenvolvedor (`Geist` temporária independente do símbolo) e `public/brand/proposals/` fica preservado como arquivo histórico. Prancha de aplicação em `docs/v015/evidence/00-brand-triadic-sheet.png` e documento em [AKG_BRAND_IDENTITY.md](AKG_BRAND_IDENTITY.md).
- **Refinamentos visuais finais (Seção 07):** correção da captura/decodificação e fallback da prancha na homepage (`01-home-light.png`); calibração da iluminação padrão de 3 pontos (`display-profiles.ts`) e contraste de fundo da viewport (`#DEDDD7` claro) sem alterar materiais dos modelos; hierarquia de clusters na toolbar superior e grupos semânticos na toolbar inferior; barra **OSNAP** diferenciando **Snaps geométricos**, **Tracking (`GUIAS`)** e **Restrição direcional (`RESTR.` / `Orto`)**; overlays arquitetônicos adaptativos para temas claro, escuro e Blueprint (`inspection-overlay.ts`).
- **Revisão tablet (emulação touch):** validados retrato (`768×1024`) e paisagem (`1024×768`) com hierarquia, inspector, Window/Crossing + alças táteis, OSNAP + medição, planos de corte, BIM IFC e quantitativos, com ajuste de quebra limpa no dock CAD (`22-tablet-portrait-crossing.png`).
- **Verificação final (04/12/2026 em `akg/`):** passaram `npm run lint`, `npm run typecheck`, `npm run test` (129/129), `npm run build`, `GEOGEN_STATIC_EXPORT=1 npm run build`, `node scripts/verify-v015-ux.mjs` (26 capturas em `docs/v015/evidence/`, 6 resoluções 375–1920 px com `0 px` overflow, 11 auditorias `axe-core` com 0 violações, 0 erros de página e 0 requisições externas), `npm run test:v015`, `npm run test:v014` e `npm run test:v0914`. Relatório final em [UI_UX_REPORT_V015.md](UI_UX_REPORT_V015.md).

**Próxima etapa:** auditoria técnica pelo Codex, homologação do desenvolvedor (incluindo atualização do *Root Directory* da Vercel de `geogenviewer` para `akg` antes do deploy, tablet físico/stylus na V0.16 e criação autoral futura da wordmark) e preparação da V0.15.1. Push, merge e deploy permanecem pendentes de autorização.

## Migração de repositório e infraestrutura

A identidade pública e os metadados de `/` e `/viewer` usam AKG e o [domínio oficial](https://akg.fernandobragaportfolio.com.br/). O GitHub já recebe status de implantação da Vercel na `main`. Os resultados e o procedimento para dados locais estão no [registro da migração](docs/v015/REPOSITORY_MIGRATION.md).

A próxima etapa é a integração visual com Gemini pelo Antigravity, seguindo o [handoff para a V0.15](UI_UX_HANDOFF_V015.md). A publicação da migração e a validação final no painel Vercel dependem de acesso e autorização.

## Entrega AKG V0.15.0

O painel **Inspeção espacial** oferece modos de navegação, seleção retangular e medição de precisão. O retângulo consulta geometria real carregada por ocorrência, incluindo oclusos. A medição trabalha na representação disponível e registra proveniência, avisos e precisão. O registro de workspaces usa capacidades, e o GeoGen mantém seus fluxos especializados. [Identidade oficial](docs/v015/PRODUCT_IDENTITY.md)

A verificação inclui testes geométricos e de unidade, corpora existentes e smoke de desktop e toque emulado. Folgas de 0,1 / 0,2 / 0,5 / 1 / 2 mm têm referência sintética. O limite da busca em superfície é a face triangulada clicada. Medições avançadas são de sessão. [Relatório técnico](docs/v015/TECHNICAL_REPORT.md)

**Continuidade.** O Gemini pode integrar o desenho final aos contratos em [UI_UX_HANDOFF_V015.md](UI_UX_HANDOFF_V015.md). Validar caneta, tablet físico, Android e arquivos autorizados em sessão de homologação. O refinamento de precisão acrescenta interseção 3D de segmentos, centro de arcos Rhino elegíveis, alinhamento, paralela e Orto em Ponto a ponto. Visible Only, interseções analíticas de curvas gerais, persistência das medidas novas e quantitativos personalizados seguem explicitados no relatório. Mantêm-se as pendências da V0.14 de reabertura pesada, expansão de metadados, tamanho de pacotes e memória.

## Histórico AKG V0.14

Use **Projetos locais** para preparar uma representação, fechar a cena e reabri-la sem o parser original. O armazenamento por hash compartilha recursos entre variantes e preserva as vistas locais ao remover o cache. Pacote, regiões e variante Tablet estão disponíveis em caráter experimental.

O caso SKP de 10 mil ocorrências compatíveis passou de 20.001 para 5 chamadas WebGL por quadro em Chrome/SwiftShader. A reabertura pesada ainda consome mais tempo que a abertura original no ensaio Node. Testes, benchmarks, limites e estados de validação constam no [relatório V0.14](docs/v014/TECHNICAL_REPORT.md).

**Continuidade.** A V0.15 pode partir dos IDs escopados, coordenadas e estados editáveis para Markup, Walk, Presentation e BIM Toolkit. As primeiras otimizações candidatas para projetos maiores são metadados carregáveis por partes e restauração progressiva com orçamento medido. Tablet físico, Android WebView e recarga fria offline ainda carecem de homologação.

## Histórico AKG V0.13

A abertura de SKP clássico e VFF usa OpenSKP 1.8.0 em Worker local sob demanda. O renderer existente recebe geometrias de definição compartilhadas, ocorrências selecionáveis, materiais por lado e arestas nativas. A árvore mostra componentes e tags. Há inspetor, cenas importadas, quantitativos por definição e diagnóstico JSON.

A API C do SketchUp 2026 conferiu dez arquivos, incluindo furo, espelhamento e repetição. A candidata passou lint, tipos, 106 testes, regressões de GLB, Rhino e IFC, builds padrão e estático e smoke em quatro tamanhos com Chrome e Edge. As capturas, medições e relatórios brutos ficam em `geogenviewer/test-results/v013/`. [Relatório técnico e matriz de aceite](docs/v013/TECHNICAL_REPORT.md)

**Continuidade.** A V0.14 pode experimentar um cache versionado por fonte, política e recursos, com pré-processamento desktop e carregamento progressivo. Tablet físico, Android WebView, abertura offline e fidelidade de cenas, texturas complexas e comparação SKP ainda precisam de validação ou implementação. O benchmark SKP de 10.000 ocorrências mostrou compartilhamento de buffers e custo elevado de chamadas de desenho. O próximo protótipo deve medir batching que preserve seleção, lados e arestas.

## Histórico AKG V0.12

O viewer abre IFC2x3 e IFC4 localmente, com web-ifc em Worker sob demanda. Entidades, GlobalIds, estrutura espacial, tipos, Psets, Qtos, materiais e relações continuam acessíveis mesmo quando o objeto carece de geometria. O Explorer e o Inspector BIM reutilizam os painéis existentes. Quantitativos usam valores declarados e cobertura, com CSV, e a visualização temática reaproveita as cores do renderer.

IfcOpenShell 0.8.5 verificou cinco arquivos buildingSMART e 85 envelopes. A ponte IFC4.3 é experimental. Passaram 101 testes unitários, regressões Rhino e GLB, builds padrão e estático e smoke Chrome nos quatro tamanhos. A CSP de teste manteve a página e o Worker IFC sem eval de JavaScript. A exceção Rhino ficou restrita ao seu próprio Worker. [Relatório técnico V0.12](docs/v012/TECHNICAL_REPORT.md)

**Continuidade.** A V0.13 avalia importação SketchUp, reaproveitando o registro, Workers, recursos geométricos compartilhados, ocorrências, unidades e escopo de identificação. Tablet físico, Android WebView, cache offline e comparação semântica IFC avançada continuam pendentes.

## Histórico AKG V0.11

O viewer abre 3DM localmente, com Worker e WASM carregados sob demanda. O adaptador preserva GUIDs, layers, grupos, blocos, User Text e vistas nomeadas acessíveis. Breps sem malha de renderização continuam inspecionáveis. Em **Exibição → Diagnóstico → Compatibilidade Rhino**, é possível identificar objetos sem visual e exportar os detalhes em JSON. O GLB autocontido e o pacote do GeoGenExporter seguem pelo registro existente.

O gerador opcional do Rhino 8 produziu três arquivos independentes do escritor JS, nos formatos 7 e 8, em milímetros e pés. Passaram lint, tipos, 94 testes unitários, regressões GLB e smoke do build padrão e estático em quatro tamanhos. O caso RhinoCommon também validou em Chrome a aplicação de vista e a textura embutida. A simulação de rede desligada preservou a cena ativa após o novo Worker falhar. A matriz, os testes reproduzíveis e as pendências estão no [relatório técnico V0.11](docs/v011/TECHNICAL_REPORT.md).

**Continuidade.** A V0.12 pode reutilizar o registro de importadores, o Worker com buffers transferíveis, unidades, escopo de IDs, relações e capacidades. Para homologar 3DM, ainda é necessário ampliar o corpus com arquivos arquitetônicos autorizados, VisualARQ e arquivos gravados no Rhino 7, além de tablet físico e Android WebView.

## Histórico AKG V0.10

Abertura GLB/glTF autocontido e dupla GLB + manifesto passam pelo registro AKG, incluindo comparação. O adaptador conserva o pacote GeoGen e publica descritores de geometria e semântica, capacidades, proveniência, estimativas, progresso e ciclo de vida. Em **Exibição → Diagnóstico**, ver origem, fases, perfis escolhido e aplicado e cobertura do modelo. Laboratório isolado validou IFC4, Rhino 3DM e SKP clássico sintéticos em Node, com WASM no IFC e Rhino. Código Android, Service Worker e sincronização são etapas futuras.

A baseline com 79 testes foi executada antes das alterações. A candidata aprovou lint, tipos, 85 testes unitários, build web e exportação estática, 11 suítes legadas e smoke V0.10 em Chrome nos builds web e estático. No benchmark de 10 mil ocorrências, a mediana de importação aumentou de 136,07 ms para 146,01 ms. O p95 passou de 140,62 ms para 173,54 ms. A matriz, resultados, commits e limitações estão no [relatório técnico](docs/v010/TECHNICAL_REPORT.md). O [roadmap](ROADMAP.md#roadmap-akg) torna IFC obrigatório na V1.0 e dá prioridade a 3DM na V0.11.

**Continuidade.** Caracterizar 3DM de Rhino 8 com e sem render meshes, validar transformações e blocos e prototipar o Worker da V0.11. Ainda faltam Android WebView, tablet físico, arquivo autorizado da Casa Gerassi e homologação do exportador no Rhino 8. O build exportável prepara a prova de distribuição. O fluxo atual fica no navegador após carregar a aplicação.

## Histórico V0.9.14

A seção abaixo registra o handoff de 02/12/2026 da candidata editorial e da sua integração.

## Candidata editorial

A branch já continha pranchas dos modelos públicos e o script de geração. A sprint reaproveitou esse trabalho, corrigiu enquadramentos e integrou as imagens na home e em Exibição. A direção **Editorial de arquitetura** usa o pavilhão como figura principal, seis estudos de geometria e um manual com índice ancorado. Os estudos de composição e a revisão com Better Interface estão na [pesquisa de UX](UX_RESEARCH.md#7-v0914--auditoria-editorial-e-alternativas).

A topbar tem um seletor de workspace agrupado. A importação começa sem painéis laterais. A árvore dá mais espaço aos nomes dos elementos. As propriedades mostram o resumo da cena e agrupam dados técnicos numa seção expansível. Os refinamentos incluem a sequência segmentada de montagem, a grade virtualizada de catálogo, a apresentação de knolling, a leitura de quantitativos e o filtro pela legenda de comparação. A [arquitetura de interface](UI_ARCHITECTURE.md#8-v0914--home-e-superfícies-de-trabalho) lista os componentes e rotas.

## Verificação

A validação usou Chrome 159 com SwiftShader, as demonstrações sintéticas e a compilação local da candidata.

- `npm run lint` e `npm run typecheck` passaram. `npm test` aprovou 79 de 79 testes e `npm run build` gerou as páginas estáticas.
- Passaram `test:ui`, `test:v05`, `test:v06`, `test:v07`, `test:v08`, `test:v09`, `test:v091`, `test:v0912`, `test:v0914`, `test:sprint-c` e `node scripts/verify-sprint-b.mjs`.
- `test:v0914` verificou desktop, tablet e celular em seis tamanhos de 320 a 1440 px, sem overflow horizontal. [Relatório do axe e da rede](geogenviewer/test-results/v0914/report.json) registra zero violações nas quatro telas auditadas, zero erros de página e nenhuma requisição externa observada. Um GLB local com nome longo preservou o título completo a 320 px.
- `GEOGEN_V08_GPU=1 npm run test:v08` exercitou 100, 1.000 e 10.000 componentes com um contexto WebGL. Com 10.000 peças, carregamento e disposição levaram 1.006 ms, a primeira miniatura 531 ms e filtro com seleção 346 ms nesta máquina. [Evidência](geogenviewer/test-results/v08/browser.json)

O commit `d6bb1e7` reúne a aplicação, as pranchas e a automação. Capturas da V0.9.13 estão em `geogenviewer/test-results/v0913-after/`. A V0.9.14 registra imagens e relatório em `geogenviewer/test-results/v0914/`. O comando `npm run showcase` em `geogenviewer/` reproduz as imagens públicas. O [design toolchain](DESIGN_TOOLCHAIN.md#6-v0914--captura-de-geometria-e-estudos) descreve as referências e o processo de geração.

## Ajuste da barra do viewport na main

O indicador de projeção acompanha a altura de 30 px dos controles e usa raio de 4 px. Em uma única linha, o indicador tem o mesmo recuo de 4 px no topo, na base e na extremidade da barra.

Lint, typecheck, build, 79 testes unitários e `npm run test:v0914` passaram. O Chrome confirmou o alinhamento em 1440, 1024, 768, 390 e 320 px nos temas claro, escuro e Blueprint, incluindo a troca para a vista ortográfica.


## Skills de design na main

As 16 skills de `jakubkrehel/skills` foram registradas nas pastas `.agents/skills/`, `.claude/skills/` e `agent/skills/` com seus hashes em `skills-lock.json`. A revisão de origem, as diferenças no cabeçalho YAML e a licença MIT constam nos [avisos de terceiros](THIRD_PARTY_NOTICES.md).

Lint, typecheck, build e os 79 testes unitários passaram. O próximo passo de validação do produto continua na seção abaixo.

## Continuidade

Faltam a verificação em tablet físico, o ensaio com arquivo autorizado da Casa Gerassi e a homologação do GeoGenExporter no Rhino 8. O próximo passo é a revisão visual da candidata em dispositivo físico. Push, merge e deploy dependem da aprovação de Fernando Braga.
