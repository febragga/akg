# Changelog Visual — GeoGenViewer V0.9.3 (`0.9.13`)

Registro das alterações visuais, ergonômicas e estruturais implementadas na branch `feat/v0.9.13-architectural-interface-overhaul`. Evidências visuais antes/depois geradas em `geogenviewer/test-results/v0913-before/` e `geogenviewer/test-results/v0913-after/`.

---

## Resumo por Área

### 1. Sistema Visual & Tokens (`globals.css`, `DESIGN_TOOLCHAIN.md`, `motion-shell.tsx`, `layout.tsx`)
- Consolidação em três camadas (`Primitives -> Semantics -> Components`), mantendo a paleta base (`#0C0D0E`, `#17191A`, `#202223`, `#343637`, `#B5DAF2`, `#89C8FA`, `#3B82F6`, `#E6EAF0`, `#1D5F82`) e adicionando `--gg-bg-rail`, `--gg-border-hairline` e `--gg-brand-ink`.
- Completude do escopo `body:has(.gg-app[data-graphics-theme="blueprint"])` com todas as variáveis de trilho e marca, eliminando vazamentos em sistema claro.
- Envolvimento da aplicação em `<AppMotionProvider>` (`MotionConfig reducedMotion="user"`) e substituição de valores hexadecimais dispersos de azul no Cubo de Navegação e menu de contexto por tokens semânticos.
- Encapsulamento de estados `:hover` em `@media (hover: hover)`, aplicação de `overscroll-behavior: contain` em painéis/tabelas/diálogos e proteção `font-size: 16px` para campos em telas móveis.

### 2. Página Inicial (`home-launchpad.tsx`, `home.css`)
- Composição editorial aberta sobre malha técnica discreta, sem caixas redundantes ao redor do hero.
- Remoção da lista de 24 badges promocionais; manutenção de 3 pilares objetivos com separação por bordas sutis.
- Estado vazio de "Projetos recentes" comprimido em faixa discreta de uma linha quando não há histórico local.
- Animação de entrada sutil com `motion/react` respeitando `prefers-reduced-motion`.

### 3. Topbar & Shell 3D (`viewer-topbar.tsx`, `viewer.tsx`, `globals.css`)
- Indicador deslizante (`layoutId="gg-ws-family-pill"`) entre as famílias (`Visualização`, `Inspeção`, `Análise`, `Documentação`).
- Preservação do `<h1>` acessível em telas móveis (`< 640px`) via padrão visualmente oculto em vez de `display: none`.
- Persistência das preferências de abertura dos painéis laterais em desktop via `useSyncExternalStore` + `localStorage` (`geogen:v0913:panel-prefs`).
- Refinamento do dropzone vazio (card fosco contínuo em repouso, foco no botão primário e demos secundários separados por linha capilar).
- Inclusão do leitor discreto `.gg-viewport-status` no canto inferior esquerdo em telas desktop largas (`>= 1180px`) para exibir itens visíveis e fator de explosão sem colidir com a toolbar inferior.

### 4. Barra de Ferramentas da Viewport & Cubo de Navegação (`viewport-tools.tsx`, `globals.css`)
- Unificação dos botões `Vistas`, `Filtros`, `Exibição`, `Inspeção espacial`, `Resumo` e do indicador de projeção em um único trilho contínuo (`.gg-v05-tools`) com separadores verticais capilares (`.gg-v05-tools__sep`, ocultos ao quebrar em `< 640px`).
- Alinhamento preciso do Cubo de Navegação (`10px` de margem) e da legenda de eixos (`X Y Z`), usando `--gg-brand` / `--gg-brand-ink` na face destacada e controles de projeção.

### 5. Estrutura, Propriedades, Explosão e Montagem (`viewer-panels.tsx`, `explode-panel.tsx`, `assembly-panel.tsx`, `globals.css`)
- Árvore de estrutura priorizando nomes legíveis dos metadados (`@container (max-width: 280px)` oculta `.gg-tree-id` truncado em painéis estreitos e mantém contraste >= 4.5:1 quando visível), indicador esquerdo de 2px na linha selecionada e ações de linha suavizadas em repouso.
- Lista de propriedades com separadores capilares sutis e alinhamento tabular.
- Entrada suave em `ExplodePanel` (com centralização segura via `inset-inline` em mobile) e adição do marcador técnico `Etapa X/Y` no `AssemblyPanel`.

### 6. Quantitativos, Comparação, Knolling & Catálogo (`analytics-fields.tsx`, `analytics.css`, `documentation.css`)
- Correção do marco acessível duplicado (`role="group"` em `VirtualRows` não-tabular), zerando violações `landmark-unique` em Comparar, Knolling e Catálogo.
- Substituição dos mini-cards em `QuantitiesSummary` por tabela capilar contínua em grade técnica.
- Contorno `1px` limpo (`outline` com `light-dark`) nas miniaturas do Catálogo e refinamento visual da folha imprimível (`.gg-v08-page`).
