# AKG — Walk com Colisão / Grounded Walk · UI Handoff para o Codex

- **Destinatário:** Codex (Engenharia de Navegação & Colisão)
- **Origem:** Integração UI/UX V0.15.1 (`feat/v0.15.1-architectural-toolkit-ux`)
- **Estado atual:** A interface expõe exclusivamente **Walk livre** (`WalkControls` em `akg/src/features/viewer/components/walk-controls.tsx`). **Nenhum controle de colisão, gravidade ou Grounded Walk está visível ou simulado na UI atual.**

---

## 1. Objetivo

Definir os pontos exatos de integração, slots visuais e contratos de estado no HUD dedicado do AKG Walk para que a futura implementação de **Walk com colisão / Grounded Walk** (colisão com paredes, detecção de piso, gravidade, transposição de degraus e degradação segura em geometria incompleta) encaixe-se sem redesenhar o HUD nem quebrar os testes existentes.

---

## 2. Arquitetura atual do Walk HUD (pontos de ancoragem)

Arquivo principal: [`akg/src/features/viewer/components/walk-controls.tsx`](akg/src/features/viewer/components/walk-controls.tsx)  
Sessão: [`akg/src/features/viewer/state/toolkit-session.ts`](akg/src/features/viewer/state/toolkit-session.ts)  
Estilos: [`akg/app/globals.css`](akg/app/globals.css) (seção `AKG Walk — Dedicated Architectural HUD`)

```text
.akg-walk-hud (pointer-events: none; cobre 100% da viewport)
 ├── .akg-walk-reticle              (centro, pointer-events: none)
 ├── .akg-walk-hud__top-left        (SLOT A: modo ativo + telemetria + avisos de piso/colisão)
 │    ├── .akg-walk-badge           (ícone + título "Walk livre" + readout H / vel / FOV + chip "Parcial")
 │    ├── .akg-walk-prompt          (instrução quando session.placing === true)
 │    └── .akg-walk-notice          (avisos não bloqueantes de modelo parcial / cursor)
 ├── .akg-walk-hud__top-right       (SLOT B: configurações + salvar vista + sair)
 │    ├── .akg-walk-bar
 │    │    ├── details.akg-walk-settings > .akg-walk-settings__popover
 │    │    │    ├── .akg-walk-settings__group  (vista inicial, ponto inicial, cursor, escala 1:1)
 │    │    │    └── .akg-walk-sliders          (velocidade, altura, sensibilidade, FOV)
 │    │    ├── Manter posição e sair
 │    │    └── Restaurar vista anterior
 │    └── form.akg-walk-save-bar    (Nome da vista + Salvar vista e sair)
 ├── .akg-walk-touch                (apenas coarse pointer: D-pad + Subir/Descer)
 └── .akg-walk-hints                (apenas fine pointer: legenda de teclado)
```

---

## 3. Contratos de estado sugeridos para o Codex

Estender `WalkSession` (`toolkit-session.ts`) e `WalkSettings` (`walk.ts`) de forma aditiva (retrocompatível com o estado atual):

```ts
export type WalkNavigationMode = "free" | "grounded";

export interface WalkBodySettings {
  /** Altura do olho a partir do piso em unidades do modelo (padrão 1.65 m em 1:1). */
  eyeHeight: number;
  /** Raio horizontal do cilindro/cápsula de colisão (ex.: 0.30 m). */
  bodyRadius: number;
  /** Altura máxima de degrau transponível (ex.: 0.22 m). */
  stepHeight: number;
  /** Gravidade ativa somente no modo grounded. */
  gravityEnabled: boolean;
}

export type GroundContactStatus =
  | "supported"      // Piso detectado sob o observador
  | "airborne"       // Em queda / transição de degrau
  | "no-floor"       // Sem piso abaixo (auto-fallback recomendado para livre ou trava vertical)
  | "partial-mesh";  // Modelo parcial / malha aberta — colisão não garantida

export interface WalkCollisionTelemetry {
  mode: WalkNavigationMode;
  groundStatus: GroundContactStatus;
  /** Verdadeiro no frame em que houve bloqueio ou deslizamento em parede/obstáculo. */
  wallBlocked: boolean;
  /** Verdadeiro quando o motor degradou automaticamente para Walk livre. */
  autoFallbackReason?: "missing-floor" | "partial-geometry" | "unknown-scale" | null;
}
```

---

## 4. Mapeamento exato de slots na UI

| Recurso futuro | Slot exato no HUD | Comportamento visual e ergonômico esperado |
|---|---|---|
| **Alternador `Livre` / `No piso`** | Dentro de `.akg-walk-badge` (controle segmentado de 2 botões) **e** repetido no topo de `.akg-walk-settings__popover` | Usar `aria-pressed` (ou `role="radiogroup"`), altura mínima `28 px` desktop / `40 px` touch. Em modelos sem escala conhecida (`!model.data.source.metersPerUnit`) ou parciais sem piso, exibir desabilitado com `title` explicativo ou exigir confirmação de escala 1:1. |
| **Indicador de contato com piso** | Pill discreta dentro de `.akg-walk-badge` ao lado da telemetria `H · vel · FOV` (somente quando `mode === "grounded"`) | Texto + cor semântica (nunca apenas cor): `Piso OK` (`--akg-prov-fabrication`), `Sem piso` (`--akg-prov-approx`), `Parcial` (`--akg-prov-approx`). |
| **Feedback de colisão / bloqueio** | Anel sutil na `.akg-walk-reticle` (`data-blocked="true"`) + aviso efêmero opcional não bloqueante em `.akg-walk-notice` | Nunca abrir modal nem bloquear input. Em `prefers-reduced-motion: reduce`, usar apenas alteração estática de opacidade/cor na borda. |
| **Controles verticais `Q`/`E` e `Subir`/`Descer`** | `.akg-walk-elev` (touch) e `.akg-walk-hints` (desktop) | Quando `mode === "grounded"` e `gravityEnabled === true`, desabilitar `Subir`/`Descer` (com `aria-disabled="true"` e tooltip `"Indisponível com gravidade ativa; alterne para Walk livre"`) ou ocultar a pílula vertical para evitar confusão. |
| **Parâmetros corporais e física** | Nova subseção `<fieldset>` dentro de `.akg-walk-settings__popover`, abaixo de `.akg-walk-sliders` | Mostrar somente quando `mode === "grounded"`: checkbox `Gravidade`, inputs numéricos `Raio do corpo`, `Altura de degrau` e reutilização de `Altura no ponto inicial` como altura do olho. |
| **Aviso de geometria incompleta / fallback automático** | `.akg-walk-notice` (`role="status"`) com botão rápido `"Voltar ao Walk livre"` | Quando `autoFallbackReason` for definido, informar de forma objetiva que o modelo não possui piso contínuo ou possui geometria parcial e que a navegação foi mantida em modo livre sem perder a câmera. |

---

## 5. Regras de acessibilidade, teclado e regressão a preservar

1. **Zero perda de contratos atuais:** manter `aria-label="Walk livre"` (ou atualizar apenas em coordenação com `verify-v0151.mjs` quando o modo `grounded` estiver ativo), manter `.akg-walk-panel`, `.akg-toolkit-panel`, `Posição e ajustes`, `Escolher ponto inicial`, `Restaurar vista anterior`, `Nome da vista` e `Salvar vista e sair`.
2. **Atalho de teclado sugerido:** `G` para alternar entre `Livre` e `No piso` (respeitando `target.matches("input, select, textarea, button")`), exibido na faixa `.akg-walk-hints` apenas quando o modo grounded estiver disponível para o modelo.
3. **Alvos táteis e WCAG 2.2 AA:** todos os novos controles devem manter mínimo `24 × 24 px` no desktop, `≥ 40 px` em `@media (pointer: coarse)`, contraste `≥ 4.5:1` nos temas claro e escuro, e `0` violações em `AxeBuilder.include(".akg-toolkit-panel")`.
4. **Honestidade técnica:** jamais apresentar a colisão como validação normativa de acessibilidade, rota de fuga ou precisão estrutural CAD; manter a linguagem clara de inspeção espacial aproximada sobre a representação carregada.
