/**
 * AKG / AKS Shared-Core i18n Configuration.
 *
 * Portable locale registry shared between AKG (Architecture, Knowledge & Geometry)
 * and future AKS (Structural Analysis) applications without framework coupling.
 */

export const SUPPORTED_LOCALES = ["pt-BR", "en", "fr"] as const;
export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];

/** Default fallback when browser language does not match a supported locale. */
export const FALLBACK_LOCALE: SupportedLocale = "en";

/** Initial server-rendered locale used for deterministic SSR hydration. */
export const SSR_LOCALE: SupportedLocale = "pt-BR";

/** Shared storage key persisted in localStorage across AKG/AKS tools. */
export const LOCALE_STORAGE_KEY = "akg:locale";

/** Custom window event dispatched when the active locale changes. */
export const LOCALE_CHANGE_EVENT = "akg:locale-change";

export interface LocaleMetadata {
  locale: SupportedLocale;
  /** Compact UI trigger code (PT, EN, FR — never country flags). */
  code: "PT" | "EN" | "FR";
  bcp47: string;
  ogLocale: string;
  nativeName: string;
  dir: "ltr";
}

export const LOCALE_META: Record<SupportedLocale, LocaleMetadata> = {
  "pt-BR": {
    locale: "pt-BR",
    code: "PT",
    bcp47: "pt-BR",
    ogLocale: "pt_BR",
    nativeName: "Português (Brasil)",
    dir: "ltr",
  },
  en: {
    locale: "en",
    code: "EN",
    bcp47: "en",
    ogLocale: "en_US",
    nativeName: "English",
    dir: "ltr",
  },
  fr: {
    locale: "fr",
    code: "FR",
    bcp47: "fr",
    ogLocale: "fr_FR",
    nativeName: "Français",
    dir: "ltr",
  },
};

export function isSupportedLocale(value: unknown): value is SupportedLocale {
  return typeof value === "string" && (SUPPORTED_LOCALES as readonly string[]).includes(value);
}

/**
 * Normalizes any BCP-47 language tag (e.g. "pt", "pt-PT", "en-GB", "fr-CA")
 * to a supported AKG locale, or returns null when unsupported.
 */
export function normalizeLocale(input: string | null | undefined): SupportedLocale | null {
  if (!input) return null;
  const tag = input.trim().toLowerCase().replace("_", "-");
  if (!tag) return null;
  if (tag === "pt" || tag.startsWith("pt-")) return "pt-BR";
  if (tag === "fr" || tag.startsWith("fr-")) return "fr";
  if (tag === "en" || tag.startsWith("en-")) return "en";
  return null;
}

/**
 * Resolves the best initial locale for a new user from browser language preferences,
 * falling back to English ("en") when none of the preferred tags match.
 */
export function resolveBrowserLocale(
  languages?: readonly string[] | null,
  fallback: SupportedLocale = FALLBACK_LOCALE
): SupportedLocale {
  if (languages && languages.length > 0) {
    for (const candidate of languages) {
      const matched = normalizeLocale(candidate);
      if (matched) return matched;
    }
  }
  return fallback;
}
