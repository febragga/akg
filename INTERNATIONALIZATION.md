# AKG — Internationalization & Localization Architecture

- **Version:** `V0.15.1` · Internationalization & Localization (`feat/i18n-localization`)
- **Supported Locales:** `pt-BR` (Português brasileiro), `en` (English), `fr` (Français)
- **Shared-Core Scope:** Designed for AKG (*Architecture, Knowledge & Geometry*) and future reuse in **AKS** (independent structural analysis application with IFC analytical domain and PyNite solver)

---

## 1. Architecture & Technology Choice

The AKG internationalization (`i18n`) and localization (`l10n`) system is implemented as a **framework-light, zero-external-dependency Shared-Core module** under `akg/src/lib/akg/i18n/`, using only runtime primitives already present in the stack:

- **State & Live Switching:** Zustand (`useLocaleStore`) with imperative access (`getLocale()`, `setLocale()`) for pure non-React geometry/formatting utilities and reactive hooks (`useLocale()`, `useI18n()`) for UI components.
- **Formatting & Pluralization:** Native Web Platform APIs (`Intl.NumberFormat`, `Intl.DateTimeFormat`, `Intl.PluralRules`, `String.prototype.localeCompare`) with formatter instance caching.
- **UI Primitive:** `@base-ui/react/menu` (`Menu.Root`, `Menu.RadioGroup`, `Menu.RadioItem` with `closeOnClick`) + `lucide-react` (`Globe`, `Check`) — preserving `@base-ui/react` + pure CSS `light-dark()` parity without introducing `i18next`, `next-intl`, or Radix UI.
- **Static Export Compatibility:** Fully compatible with both `next build` (standard server) and `GEOGEN_STATIC_EXPORT=1 next build` (`output: "export"`), preserving existing routes (`/`, `/viewer`) without breaking links or introducing route-based WebGL reloads.

### Why zero external i18n libraries?

1. **Instant, non-destructive 3D switching:** Route-based i18n frameworks trigger navigation lifecycles that risk tearing down WebGL contexts or resetting Three.js scenes. Client-side Zustand hydration swaps 100% of UI text instantaneously while preserving the exact `<canvas>` element, camera pose, loaded GLB/3DM/IFC/SKP model, selection, filters, visibility, assembly step, and active workspace.
2. **Shared-Core portability (AKG + AKS):** `config.ts`, `glossary.ts`, `formatters.ts`, `engine.ts`, `store.ts`, and `locales/` have zero Next.js or React coupling (`provider.tsx` is isolated as the sole React adapter). Pure Node 22 ESM tests (`--experimental-strip-types`) and future AKS frontends can import the core directly.
3. **Zero bundle bloat & lockfile stability:** No redundant dependencies added to `package.json`.

---

## 2. File & Directory Structure

```text
akg/src/lib/akg/i18n/
├── config.ts                 # Supported locales (pt-BR, en, fr), PT/EN/FR codes, BCP-47/OG metadata, browser normalization
├── glossary.ts               # Centralized technical glossary (Architecture, BIM/IFC, Geometry, Fabrication, AKS Structural)
├── formatters.ts             # Cached Intl.NumberFormat / Intl.DateTimeFormat utilities (numbers, percents, currency, dates, bytes)
├── engine.ts                 # Dot-path translation engine, {var} interpolation, Intl.PluralRules, fallback chain, parity audit
├── store.ts                  # Zustand locale store, localStorage ("akg:locale"), cross-tab sync, <html lang> & metadata sync
├── provider.tsx              # "use client" <I18nProvider>, useLocale(), useI18n()
├── index.ts                  # Framework-agnostic Shared-Core barrel + createLiveLocaleProxy()
└── locales/
    ├── index.ts              # Static JSON namespace registry (import ... with { type: "json" })
    ├── pt-BR/                # 10 modular domain namespaces (reference schema)
    │   ├── common.json       # Language switcher, themes, common actions, values, provenance, settings, controls, local library
    │   ├── home.json         # Landing page hero, triad, studies, recent projects, documentation manual, SEO metadata
    │   ├── navigation.json   # Topbar, workspace families, camera, views, Walk (free & grounded), Presentation
    │   ├── viewer.json       # Empty state, loading stages, toolbar, panels, command palette, display modes, filters, summary, markup
    │   ├── geometry.json     # Exploded view, sections, measurements, precision/OSNAP bar, Rhino/SKP/import diagnostics
    │   ├── ifc.json          # BIM Explorer, BIM Inspector, BIM Quantities, IFC compatibility diagnostics
    │   ├── assembly.json     # Assembly sequence playback and step editor
    │   ├── clash.json        # Revision comparison, Walk collision feedback, future AKS structural foundation terms
    │   ├── documentation.json# Fabrication quantities, Knolling, Catalog, callouts, technical sheets
    │   └── errors.json       # Viewer, editable project, Walk, and IFC error/feedback messages
    ├── en/                   # 10 matching JSON namespaces (100% key & placeholder parity)
    └── fr/                   # 10 matching JSON namespaces (100% key & placeholder parity)
```

### Legacy Copy Bridge (Zero Duplication)

Existing viewer copy modules (`copy.ts`, `v05-copy.ts`, `v06-copy.ts`, `v07-copy.ts`, `v08-copy.ts`, `v0912-copy.ts`, `v015-copy.ts`) are thin live `Proxy` views created via `createLiveLocaleProxy()` backed directly by `getMessages(getLocale())`. All text lives in a single source of truth under `locales/{pt-BR,en,fr}/*.json`.

---

## 3. Supported Locales, Detection & Persistence

| Locale | Trigger Code | Native Label | BCP-47 | OpenGraph |
|---|---|---|---|---|
| `pt-BR` | `PT` | Português (Brasil) | `pt-BR` | `pt_BR` |
| `en` | `EN` | English | `en` | `en_US` |
| `fr` | `FR` | Français | `fr` | `fr_FR` |

- **Switcher UX (`LanguageSwitcher`):** Compact utility button (`Globe` icon + uppercase mono code `PT`/`EN`/`FR`, **no country flags**) placed immediately to the left of `<ThemeToggle />` in `HomeLaunchpad` and `ViewerTopbar`, mirrored in the mobile overflow menu and in `Settings → Appearance`.
- **Persistence:** Explicit user selection is saved under `localStorage["akg:locale"]` and synchronized across open tabs via `window` `storage` events.
- **Browser Auto-Detection:** First-time visitors without a saved `akg:locale` resolve `navigator.languages` / `navigator.language`:
  - `pt` / `pt-*` → `pt-BR`
  - `fr` / `fr-*` → `fr`
  - `en` / `en-*` → `en`
  - Any other browser language → **`en`** (English fallback)
- **Zero Hydration Mismatch:** SSR renders deterministically in `pt-BR`; a pre-paint `<head>` script synchronizes `<html lang>` and `data-locale` before first paint, and `<I18nProvider>` hydrates the Zustand store inside `useEffect` immediately on mount.
- **Unit Independence:** Changing the interface language alters **only** interface copy and visual number/date formatting. Model display units (`mm`, `cm`, `m`, `in`, `ft`) and fabrication currencies are never converted automatically.

---

## 4. Technical Glossary & BIM Data Integrity

`akg/src/lib/akg/i18n/glossary.ts` centralizes architectural, BIM/IFC, geometric, digital fabrication, and structural engineering terminology across `pt-BR`, `en`, and `fr`.

### Strict BIM / CAD Data Integrity Rule

Localization operates **exclusively on the presentation layer**:

- **NEVER mutated or translated:** IFC `GlobalId` / GUIDs, canonical IFC schema classes (`IfcWall`, `IfcBeam`, `IfcColumn`, `IfcSlab`, `IfcBuildingStorey`, etc.), Property Set names (`Pset_*`), Quantity Set names (`Qto_*`), file names, user-defined element/layer/group names, imported metadata, JSON export keys, or CAD/editable-project schemas.
- **Presentation Helper (`localizeIfcClass`):** Displays human-readable localized class labels alongside canonical IFC identifiers (e.g., `Viga (IfcBeam)` / `Beam (IfcBeam)` / `Poutre (IfcBeam)`), while underlying filter values, state keys, and CSV/JSON exports always preserve canonical `IfcBeam`.

### Sample Technical Glossary Entries

| Concept | `pt-BR` | `en` | `fr` |
|---|---|---|---|
| Column | Pilar | Column | Poteau |
| Beam | Viga | Beam | Poutre |
| Slab | Laje | Slab | Dalle |
| Building storey | Pavimento | Building storey | Étage / Niveau |
| Section | Corte | Section | Coupe |
| Quantity takeoff | Quantitativos | Quantity takeoff | Métré |
| Exploded view | Vista explodida | Exploded view | Vue éclatée |
| Clash detection | Detecção de colisões | Clash detection | Détection des conflits |
| Bending moment *(AKS)* | Momento fletor | Bending moment | Moment fléchissant |
| Shear force *(AKS)* | Esforço cortante | Shear force | Effort tranchant |
| Axial force *(AKS)* | Esforço normal | Axial force | Effort normal |
| Boundary conditions *(AKS)* | Condições de contorno | Boundary conditions | Conditions aux limites |

---

## 5. Key Naming Conventions

- Format: `<namespace>.<domain>.<element>` in `camelCase` (e.g., `viewer.toolbar.groupNav`, `ifc.explorer.resultsCount`, `errors.editable.wrongModel`).
- Interpolation variables use single curly braces: `{count}`, `{selected}`, `{total}`, `{format}`, `{px}`.
- Plural entries use CLDR objects (`{ zero?, one, other }`) evaluated through `Intl.PluralRules` when `vars.count` is passed to `t(key, { count })`.
- Brand identifiers (`AKG`, `Architecture, Knowledge & Geometry`, *The generalist toolkit for architecture.*, *One project. Every format. Any device.*, `GeoGen`) are preserved consistently across all languages.

---

## 6. Developer How-To Guides

### Adding a new translation key

1. Add the key to the matching namespace JSON file in **all three** folders: `locales/pt-BR/`, `locales/en/`, and `locales/fr/`.
2. Keep `{placeholder}` names identical across all three locales.
3. Run `node --experimental-strip-types --test tests/i18n.test.mjs` — `auditLocaleParity()` will fail immediately if any key is missing, extra, empty, or has mismatched placeholders.

### Using translations in a React component

```tsx
"use client";
import { useI18n } from "@/src/lib/akg/i18n/provider";

export function ExamplePanel({ count, areaM2 }: { count: number; areaM2: number }) {
  const { messages, t, format, ifcLabel } = useI18n();
  return (
    <section aria-label={messages.ifc.quantities.title}>
      <p>{t("ifc.explorer.resultsCount", { selected: count, total: 100 })}</p>
      <p>{format.quantity(areaM2, "m²", 2)}</p>
      <p>{ifcLabel("IfcBeam")}</p>
    </section>
  );
}
```

### Adding a 4th locale (e.g., `es` — Español)

1. Add `"es"` to `SUPPORTED_LOCALES` and `LOCALE_META` in `akg/src/lib/akg/i18n/config.ts`, plus a normalization branch in `normalizeLocale()` and `akg/app/layout.tsx` (`themeInitScript`).
2. Add the `es` field to `GlossaryEntry` and `TECHNICAL_GLOSSARY` in `akg/src/lib/akg/i18n/glossary.ts`.
3. Create `akg/src/lib/akg/i18n/locales/es/` with all 10 JSON namespace files and register them in `locales/index.ts`.
4. Add `"es"` to `alternates.languages` and `openGraph.alternateLocale` in `akg/app/public-metadata.ts`.
5. Run `npm run test:i18n` to validate 100% key parity and browser behavior.

---

## 7. Shared-Core Reuse Strategy (AKG + Future AKS)

The i18n architecture is prepared to become a shared workspace package (e.g., `@akg/i18n` or `packages/shared-core/i18n`) once Shared Core extraction begins:

- **Shared directly by AKG & AKS:** `config.ts` (`akg:locale` storage key for seamless preference continuity across subdomains/apps), `glossary.ts` (already seeded with structural engineering terms for PyNite/analytical IFC: `analyticalModel`, `structuralAnalysis`, `boundaryConditions`, `displacement`, `bendingMoment`, `shearForce`, `axialForce`, `torsionMoment`, `loadCase`, `loadCombination`, `supportReaction`), `formatters.ts`, `engine.ts`, `store.ts`, `provider.tsx`, `common.json`, `ifc.json`, `clash.json`, and `errors.json`.
- **App-specific namespaces:** AKG retains `home.json`, `assembly.json`, `documentation.json`; AKS will add dedicated namespaces such as `structural.json` (loads, supports, sections, solver diagnostics, diagrams) while reusing the exact same translation engine, parity test harness, and `<LanguageSwitcher />`.

---

## 8. Automated Verification & Validation

- **Unit Parity & Engine Tests (`akg/tests/i18n.test.mjs`):** Validates 100% deep key parity (>600 keys across 30 JSON files), zero empty values, exact placeholder parity, `PT`/`EN`/`FR` code metadata without flags, BCP-47 browser detection + `en` fallback, `Intl.PluralRules`, imperative store switching, glossary & `localizeIfcClass` canonical preservation, and `Intl` number/percent/currency/bytes/date formatters.
- **Playwright Multi-Language E2E (`akg/scripts/verify-i18n.mjs`, `npm run test:i18n`):**
  - Verifies browser language detection for `en-US`, `fr-FR`, `de-DE` (fallback `en`), and `pt-BR`.
  - Verifies `<LanguageSwitcher />` placement immediately left of `<ThemeToggle />` on `/` and `/viewer`.
  - Verifies live `PT → EN → FR` switching with a loaded 3D model preserves the exact WebGL `<canvas>` DOM node, zero page reloads, active selection, and display unit independence.
  - Verifies persistence across `page.reload()` via `localStorage["akg:locale"]`.
  - Verifies `0 px` horizontal overflow in French across desktop (`1440×900`), notebook (`1366×768`), tablet (`1024×768`), and mobile (`375×812`).
  - Verifies `0` WCAG 2.2 AA Axe violations in French Dark mode on both `/` and `/viewer`, and `0` console/page errors.

---

## 9. Known Limitations & Future Improvements

- **Static SSR initial HTML language:** Because AKG supports static export (`output: "export"`), static HTML is pre-rendered with `pt-BR` text and switched immediately on client hydration (with `<html lang>` synchronized pre-paint). Server-side `Accept-Language` SSR negotiation can be added later if static export is dropped or edge middleware is adopted.
- **Model-originated warnings:** Low-level parser warnings emitted directly inside format workers (`3DM`, `IFC`, `SKP`, `GLB` preflight) retain their original diagnostic strings; future iterations can emit structured warning codes mapped through `errors.json` for full localization of low-level parser telemetry.
- **Physical tablet validation:** Touch ergonomics of the language menu and French string widths were verified in Playwright emulation (`1024×768`, `375×812`), not yet on physical tablet hardware.
