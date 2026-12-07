/**
 * AKG / AKS Shared-Core Internationalization & Localization System.
 */

export {
  FALLBACK_LOCALE,
  isSupportedLocale,
  LOCALE_CHANGE_EVENT,
  LOCALE_META,
  LOCALE_STORAGE_KEY,
  normalizeLocale,
  resolveBrowserLocale,
  SSR_LOCALE,
  SUPPORTED_LOCALES,
  type LocaleMetadata,
  type SupportedLocale,
} from "./config.ts";

export {
  auditLocaleParity,
  extractPlaceholders,
  flattenDictionary,
  getNamespaceBranch,
  interpolate,
  selectPluralForm,
  translate,
  type LocaleParityReport,
  type PluralTemplate,
  type TranslationVars,
} from "./engine.ts";

export {
  compareLocalizedStrings,
  formatLocalizedBytes,
  formatLocalizedCurrency,
  formatLocalizedDate,
  formatLocalizedDateTime,
  formatLocalizedDecimal,
  formatLocalizedInteger,
  formatLocalizedNumber,
  formatLocalizedPercent,
  formatLocalizedQuantity,
  formatLocalizedTime,
} from "./formatters.ts";

export {
  glossaryTerm,
  IFC_CLASS_TO_GLOSSARY,
  localizeIfcClass,
  TECHNICAL_GLOSSARY,
  type GlossaryEntry,
  type GlossaryKey,
} from "./glossary.ts";

export {
  getMessages,
  MESSAGES,
  NAMESPACES,
  type LocaleMessages,
  type NamespaceKey,
} from "./locales/index.ts";

export {
  detectInitialClientLocale,
  getLocale,
  readStoredLocale,
  setLocale,
  syncDocumentLocale,
  useLocaleStore,
  writeStoredLocale,
  type LocaleStoreState,
} from "./store.ts";

/**
 * Helper to create a live locale-backed Proxy object over a getter function.
 * Allows legacy copy modules to resolve properties dynamically from the active
 * i18n JSON namespaces without duplicating strings or breaking static imports.
 */
export function createLiveLocaleProxy<T extends object>(getter: () => T): T {
  return new Proxy({} as T, {
    get(_target, prop, receiver) {
      const current = getter();
      return Reflect.get(current, prop, receiver);
    },
    has(_target, prop) {
      return prop in getter();
    },
    ownKeys() {
      return Reflect.ownKeys(getter());
    },
    getOwnPropertyDescriptor(_target, prop) {
      const desc = Object.getOwnPropertyDescriptor(getter(), prop);
      if (!desc) return undefined;
      return { ...desc, configurable: true };
    },
  });
}
