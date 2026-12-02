# Auditoria UI/UX & Plano de Refatoração — GeoGenViewer V0.9.3 (`0.9.13`)

**Data:** 02/12/2026  
**Branch:** `feat/v0.9.13-architectural-interface-overhaul` (baseada em `main` `237e3c1`, V0.9.12)  
**Referência estética:** Cura Ateliê (guia de estilo editorial: trilho escuro fosco, espaçamento calmo, tipografia clara, bordas de 1px sem poluição)  
**Metodologia:** Auditoria em runtime com Playwright + `@axe-core/playwright` (`v0913-before` -> Ciclos 1, 2 e 3 -> `v0913-after`), além de diretrizes `Better Interface` e `UI/UX Pro Max`.

---

## 1. Inventário e Ferramentas de Design

| Módulo / Ferramenta | Estado | Uso na revisão |
|---|---|---|
| **Better Interface** (`jakubkrehel/skills`) | Instalado em `.agents/skills/` | Critérios de contraste WCAG, hover seguro (`@media (hover: hover)`), `overscroll-behavior: contain`, contornos em miniaturas, densidade de cards e feedback tátil. |
| **UI/UX Pro Max** | Instalado em `.agents/skills/` | Hierarquia espacial do workspace 3D, priorização de viewport, legibilidade tabular e adaptação desktop/tablet/mobile. |
| **tweakcn** | Referência arquitetônica aplicada | Estruturação em três camadas de tokens em `globals.css` (Primitivos -> Semânticos -> Componentes). |
| **Motion** (`motion@^14.14.0`) | Instalado com autorização explícita | Transições leves (`AppMotionProvider` com `<MotionConfig reducedMotion="user">`) no indicador de família de workspace, hero da Home, popover Explodir e dock de Montagem. |
| **Cue Design** (`cuedesign.space`) | Documentado com limitação | Sem acesso ao servidor MCP externo nesta sessão offline/local-first; diretrizes visuais incorporadas manualmente em `DESIGN_TOOLCHAIN.md`. |

---

## 2. Diagnóstico Inicial (`0.9.12` Baseline)

Capturado em `geogenviewer/test-results/v0913-before/` (Chrome headless + SwiftShader WebGL) antes de qualquer edição:

### Achados de Acessibilidade (Axe-Core Baseline)
1. **`landmark-unique` (moderate) em `knolling-1440`, `catalog-1440` e `compare-1440`:**  
   `<section aria-label={...}>` envolvia `<VirtualRows role="region" aria-label={...}>` com exatamente o mesmo rótulo acessível (`Diferenças` / `Peças e ocorrências`).
2. **`page-has-heading-one` (moderate) em `viewer-390x844`:**  
   Em telas `< 640px`, `.gg-topbar__model` recebia `display: none`, removendo o único `<h1>` da árvore de acessibilidade no mobile.

### Achados de UI/UX e Hierarquia Visual
1. **Home fragmentada (Impacto Alto):** Hero envolvido em container fechado, lista de projetos recentes vazia exibindo caixa completa vazia, seção de especificações com 24 badges/pílulas de capacidades redundantes.
2. **Barra superior da viewport fragmentada (Impacto Alto):** Botões `Vistas`, `Filtros`, `Exibição`, `Inspeção espacial`, `Resumo` e o badge `Perspectiva` flutuavam como seis retângulos soltos com sombras e bordas concorrentes.
3. **Árvore de Estrutura saturada (Impacto Médio):** IDs curtos truncados (`f..`, `p..`, `c..`) competiam com os rótulos legíveis do exportador e os ícones secundários mantinham peso visual uniforme em todas as linhas.
4. **Quantitativos em mini-cards aninhados (Impacto Médio):** Cinco blocos individuais com bordas criavam sensação de "cards dentro de cards" acima das tabelas de quantitativos.
5. **Painel de Montagem sem índice técnico direto (Impacto Médio):** Cabeçalho mostrava apenas o título da etapa sem marcador fracionado (`Etapa X/Y`).
6. **Persistência de painéis e status discreto (Impacto Baixo/Médio):** Painéis recolhidos/abertos no desktop não persistiam entre sessões e o viewport não possuía leitura sutil de estado visível/explosão.

---

## 3. Problemas Encontrados e Corrigidos Durante os Ciclos Visuais

- **Ciclo 1 (`color-contrast` em `.gg-tree-id`):** A opacidade `0.72` sobre `--gg-text-muted` reduziu o contraste de `.gg-tree-id` para `3.82` (escuro) e `3.33` (claro). Corrigido removendo a opacidade, usando `--gg-text-secondary` e ocultando `.gg-tree-id` via `@container (max-width: 280px)` em larguras estreitas do painel para priorizar integralmente os nomes vindos dos metadados CAD.
- **Ciclo 2 (`1366×768` e `390×844` mobile):** No desktop compacto (`1366px`), o seletor e botões de família comprimiam o título do modelo; no mobile (`390px`), os separadores verticais `|` de `.gg-v05-tools` ficavam órfãos ao quebrar de linha. Corrigido com ajuste fino de padding/gap no breakpoint `1399px` e ocultação de `.gg-v05-tools__sep` abaixo de `640px`.
- **Ciclo 3 (`verify-sprint-c.mjs` em Blueprint claro):** Quando o sistema/contexto estava em modo `light` e o modo gráfico `Blueprint` era ativado, `.gg-app` e portais herdavam `--gg-bg-rail` claro (`#f2f4f7`) sobre texto Blueprint claro (`#bdd8f2`). Corrigido declarando `--gg-bg-rail`, `--gg-border-hairline`, `--gg-brand` e `--gg-brand-ink` dentro do escopo `body:has(.gg-app[data-graphics-theme="blueprint"])` e adicionando `--gg-brand-ink: #ffffff` em `:root`.

---

## 4. Resultado Final Pós-Correção (`0.9.13`)

Na reexecução completa após a última edição:
- `lint`: 0 erros, 0 avisos
- `typecheck`: 0 erros
- `test`: **79/79** testes unitários aprovados
- `build`: **8/8** rotas estáticas compiladas
- `capture-after.mjs` (20 capturas em `1440×900`, `2560×1440`, `1920×1080`, `1366×768`, `1024×768`, `768×1024` e `390×844`): **0 erros de console/página, 0 overflow horizontal e 0 violações Axe em todas as 20 telas/resoluções**
- Todas as 9 suítes Playwright existentes (`test:ui`, `test:v05`, `test:v06`, `test:v07`, `test:v08`, `test:v09`, `test:v091`, `test:v0912`, `test:sprint-c`): **9/9 aprovadas (código de saída 0)**
