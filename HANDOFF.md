
# GeoGenViewer — handoff

- **Versão da aplicação:** `0.9.13`
- **Data:** 02/12/2026
- **Candidata:** V0.9.3 Architectural Interface Overhaul em `feat/v0.9.13-architectural-interface-overhaul`, sobre `main` (`237e3c1` / `0.9.12`).
- **Responsável pelas decisões:** Fernando Braga

## Estado

A entrega `0.9.13` realiza uma revisão profunda de UI/UX seguindo o conceito **Architectural Editorial Interface — Precision Meets Simplicity**, orientada pela referência visual do Cura Ateliê, tokens em três camadas (`tweakcn`), `Better Interface`, `UI/UX Pro Max` e `motion` (`motion@^14.14.0` autorizado pelo responsável).

Principais mudanças implementadas:
- **Design system & tokens (`globals.css`, `motion-shell.tsx`, `layout.tsx`, `DESIGN_TOOLCHAIN.md`):** Consolidação em Primitivos -> Semânticos -> Componentes com `--gg-bg-rail`, `--gg-border-hairline` e `--gg-brand-ink`, cobertura completa do escopo Blueprint para portais e sistema claro, `<AppMotionProvider>` com `<MotionConfig reducedMotion="user">`, `@media (hover: hover)` e `overscroll-behavior: contain`. [Design System](docs/DESIGN_SYSTEM.md)
- **Home Launchpad (`home-launchpad.tsx`, `home.css`):** Composição editorial aberta sobre malha técnica, remoção dos badges excessivos e compressão do estado vazio de recentes para uma linha discreta.
- **Workspace 3D (`viewer-topbar.tsx`, `viewport-tools.tsx`, `viewer.tsx`, `viewer-panels.tsx`):** Indicador animado `layoutId="gg-ws-family-pill"`, trilho unificado `.gg-v05-tools` com separadores responsivos, preservação acessível do `<h1>` em mobile (`390×844`), persistência de painéis em `localStorage`, leitor discreto `.gg-viewport-status`, priorização de nomes na árvore (`@container` ocultando IDs truncados em larguras estreitas) e propriedades tabulares.
- **Módulos funcionais (`explode-panel.tsx`, `assembly-panel.tsx`, `analytics-fields.tsx`, `analytics.css`, `documentation.css`):** Entrada suave em Explodir e Montagem, indicador técnico `Etapa X/Y`, grade capilar em Quantitativos, contorno editorial em miniaturas do Catálogo e correção de `landmark-unique` em `VirtualRows`. [Auditoria UI/UX](docs/UI_UX_AUDIT_V0.9.3.md) · [Visual Changelog](docs/VISUAL_CHANGELOG_V0.9.3.md)

## Verificação local

Executado após a última edição em `02/12/2026`:
- `npm --prefix geogenviewer run lint` -> passou (0 erros, 0 avisos)
- `npm --prefix geogenviewer run typecheck` -> passou (0 erros)
- `npm --prefix geogenviewer run test` -> **79/79** testes unitários aprovados
- `npm --prefix geogenviewer run build` -> **8/8** rotas estáticas compiladas
- Todas as 9 suítes Playwright (`test:ui`, `test:v05`, `test:v06`, `test:v07`, `test:v08`, `test:v09`, `test:v091`, `test:v0912`, `test:sprint-c`) -> **9/9 aprovadas (código de saída 0)** em Chrome + SwiftShader WebGL
- Auditoria antes/depois (`v0913-before` -> `v0913-after`) em 7 resoluções (`2560×1440`, `1920×1080`, `1440×900`, `1366×768`, `1024×768`, `768×1024`, `390×844`): **0 erros de console/página, 0 overflow horizontal, 0 violações Axe WCAG A/AA**

## Limitações documentadas

- **Cue Design:** Servidor MCP externo não autenticado/conectado nesta sessão offline; orientação mantida manualmente em `DESIGN_TOOLCHAIN.md`.
- **Hardware físico:** Verificações em tablet e smartphone ocorreram em emulação (`1024×768`, `768×1024`, `390×844`); não substituem validação em iPad/smartphone físicos nem teste com a maquete privada da Casa Gerassi e o `GeoGenExporter` no Rhino 8.

## Continuidade

Branch `feat/v0.9.13-architectural-interface-overhaul` pronta para inspeção visual e aprovação de Fernando Braga antes de qualquer merge para `main` ou push/deploy.
