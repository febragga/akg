# GeoGenViewer — Design System (`0.9.14`)

**Conceito editorial:** *Architecture as Interface*

**Base de tokens:** Organização em três camadas inspirada no `tweakcn` (`Primitives -> Semantics -> Components`) sobre CSS custom properties com `light-dark()` e primitivos `@base-ui/react`.

---

## 1. Arquitetura de Tokens (`geogenviewer/app/globals.css`)

### 1.1 Primitivos (Layer 1)

| Token Primitivo | Valor | Uso estrutural |
|---|---|---|
| `--gg-raw-bg-dark` | `#0c0d0e` | Canvas base escuro e regiões periféricas |
| `--gg-raw-rail-dark` | `#131517` | Trilhos estruturais destacados (topbar, drawers, barra de montagem) |
| `--gg-raw-surface-dark` | `#17191a` | Painéis, dropzone e menus de contexto |
| `--gg-raw-elevated-dark` | `#202223` | Superfícies elevadas, botões selecionados em trilho e popovers |
| `--gg-raw-active-dark` | `#2a2d2f` | Estado ativo/hover sutil em escuro |
| `--gg-raw-border-dark` | `#343637` | Divisórias técnicas 1px em escuro |
| `--gg-raw-bg-light` | `#f6f5f1` | Canvas base claro |
| `--gg-raw-board-light` | `#e9e8e4` | Fundo técnico claro de viewport e superfícies sutis |
| `--gg-raw-surface-light` | `#fdfdfb` | Cartões, popovers e formulários claros |
| `--gg-raw-active-light` | `#e9e7e0` | Estado ativo/hover claro |
| `--gg-raw-border-light` | `#d9d8d3` | Divisórias técnicas 1px em claro |
| `--gg-raw-ice-primary` | `#b5daf2` | Acento azul-gelo primário (seleção e foco em tema escuro) |
| `--gg-raw-ice-interactive` | `#89c8fa` | Acento azul-gelo interativo (hover de CTA primário escuro) |
| `--gg-raw-brand-blue` | `#3b82f6` | Azul da marca (face destacada do Cubo de Navegação e drag-over) |
| `--gg-raw-steel-blue` | `#24668b` | Acento primário em tema claro (alto contraste WCAG AA) |
| `--gg-raw-steel-hover` | `#154a66` | Hover do acento primário claro |

### 1.2 Semânticos (Layer 2)

- **Superfícies:** `--gg-bg-app`, `--gg-bg-viewport`, `--gg-bg-panel`, `--gg-bg-rail`, `--gg-bg-elevated`, `--gg-bg-subtle`, `--gg-bg-active`
- **Bordas:** `--gg-border-hairline`, `--gg-border-subtle`, `--gg-border-strong`
- **Tipografia / Tinta (WCAG AA >= 4.5:1):**
  - `--gg-text-primary`: `light-dark(#242627, #f1f1ee)`
  - `--gg-text-secondary`: `light-dark(#454a4c, #b4b8b7)`
  - `--gg-text-muted`: `light-dark(#616668, #949897)`
- **Acento & Marca:** `--gg-brand`, `--gg-brand-ink` (`#ffffff` / `#061829` no Blueprint), `--gg-accent`, `--gg-accent-hover`, `--gg-accent-ink`, `--gg-accent-soft`, `--gg-accent-border`
- **Estado & Eixos CAD:** `--gg-status-success`, `--gg-status-warning`, `--gg-danger`, `--gg-danger-bg`, `--gg-danger-border`, `--gg-axis-x`, `--gg-axis-y`, `--gg-axis-z`
- **Elevação, Ritmo & Movimento:**
  - `--gg-shadow-float`, `--gg-shadow-rail`
  - `--gg-ease-out`: `cubic-bezier(0.2, 0, 0, 1)`
  - `--gg-duration-instant`: `120ms`, `--gg-duration-fast`: `150ms`, `--gg-duration-panel`: `220ms`
  - Escala de espaçamento (`--gg-space-1` = `4px` até `--gg-space-8` = `32px`), tipografia (`--gg-text-xs` = `0.6875rem` a `--gg-text-lg` = `1.125rem`) e raios (`--gg-radius-xs` = `3px` até `--gg-radius-xl` = `12px`)

---

## 2. Temas da Interface vs. Modos de Representação 3D

Os temas da UI alteram apenas a moldura, os painéis e os portais do aplicativo; os modos de representação afetam exclusivamente o renderizador Three.js e o plano de fundo da viewport:

| Eixo | Opções | Regra arquitetônica |
|---|---|---|
| **Tema da UI** | `Claro`, `Escuro`, `Blueprint` (opcional ao ativar o modo Blueprint) | Escopado via `meta[name="color-scheme"]` e `body:has(.gg-app[data-graphics-theme="blueprint"])` para cobrir portais Base UI, definindo `--gg-bg-rail`, `--gg-bg-panel`, `--gg-brand` e `--gg-brand-ink`. |
| **Representação Geométrica** | `Sombreado`, `Material`, `Mono 2.0`, `Blueprint`, `Dither`, `Clay`, `Técnico`, `Wireframe`, `Raio-X`, `Camada`, `Categoria`, `Material semântico` | Controlado por `display-profiles.ts` e `display-pipeline.ts` dentro da viewport WebGL. |

---

## 3. Tipografia, Alvos Táteis e Motion

- **Tipografia sem requisições externas:** Pilha local `"Geist"` / `"Geist Mono"` com fallback de sistema (`system-ui`, `ui-monospace`) e `font-variant-numeric: tabular-nums` em métricas, contadores, timelines e tabelas de quantitativos.
- **Alvos táteis e entrada móvel:** `--gg-target-size: 32px` em desktop fino; `44px` em `@media (pointer: coarse), (max-width: 1023px)` com campos `font-size: 16px` em telas móveis (`<= 767px`) para evitar zoom automático no iOS.
- **Hover seguro para touch:** Regras `:hover` de destaque visual são encapsuladas em `@media (hover: hover)` para evitar estado preso após toque.
- **Sistema de Motion (`motion/react` + CSS):**
  - Raiz envolvida em `<AppMotionProvider>` (`geogenviewer/src/features/viewer/components/motion-shell.tsx`) com `<MotionConfig reducedMotion="user">`.
  - Transições rápidas (`150ms–220ms`, `GG_PANEL_TRANSITION`) no popover de explosão (`ExplodePanel`) e no dock de montagem (`AssemblyPanel`). A home troca pranchas sob demanda e os botões de vista indicam a escolha por rótulo, peso e sublinhado.

---

## 4. Primitivos e Acessibilidade

- Todos os menus, popovers, diálogos e tooltips continuam baseados em `@base-ui/react` (`Tooltip`, `Popover`, `Dialog`, `Menu`), mais `vaul` para bottom-sheet móvel, `cmdk` para paleta de comandos (`Ctrl+K`) e `react-resizable-panels` para painéis redimensionáveis com persistência local em `localStorage` (`geogen:v0913:panel-prefs`).
- `overscroll-behavior: contain` aplicado em drawers, árvores, listas virtualizadas e diálogos para impedir rolagem vazada para o viewport ou página.

## 5. Escala editorial

A home compartilha a família sans do workspace. O título ocupa `clamp(3rem, 6.15vw, 7rem)` em desktop, com ajustes de composição em 900px e 760px. Identificadores de figura, medições e tempos usam a pilha monoespaçada. `--gg-home-plate` (`#132e41`) e `--gg-home-plate-ink` (`#edf4f7`) definem a prancha do pavilhão em ambos os temas. A biblioteca usa uma malha de 12 colunas com estudos de 5, 6 ou 7 colunas e uma coluna até 760px. As divisões de página usam as bordas semânticas existentes.

### Pares de contraste da V0.9.14

| Texto | Fundo | Contraste |
|---|---|---:|
| Principal `#242627` | Papel `#f6f5f1` | 13,93:1 |
| Secundário discreto `#616668` | Papel `#f6f5f1` | 5,33:1 |
| Branco `#ffffff` | Ação principal `#24668b` | 6,27:1 |
| Legenda `#edf4f7` | Prancha `#132e41` | 12,63:1 |
| Secundário discreto `#949897` | Painel escuro `#17191a` | 6,05:1 |
