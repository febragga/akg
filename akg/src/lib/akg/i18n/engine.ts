/**
 * AKG / AKS Shared-Core Translation Engine.
 *
 * Supports:
 * - Hierarchical dot-path lookup across modular namespaces
 * - Named parameter interpolation (`{count}`, `{name}`, etc.)
 * - CLDR pluralization via `Intl.PluralRules` for plural objects (`{ zero?, one, other }`)
 * - Deterministic fallback chain: active locale -> English ("en") -> Portuguese ("pt-BR") -> key
 * - Parity & placeholder audit helper for automated CI verification
 */

import {
  FALLBACK_LOCALE,
  LOCALE_META,
  SSR_LOCALE,
  SUPPORTED_LOCALES,
  type SupportedLocale,
} from "./config.ts";
import { getMessages, MESSAGES, type LocaleMessages } from "./locales/index.ts";

export type TranslationVars = Record<string, string | number | boolean | null | undefined>;

export interface PluralTemplate {
  zero?: string;
  one: string;
  two?: string;
  few?: string;
  many?: string;
  other: string;
}

const pluralRulesCache = new Map<SupportedLocale, Intl.PluralRules>();
const warnedMissingKeys = new Set<string>();

function getPluralRules(locale: SupportedLocale): Intl.PluralRules {
  let rules = pluralRulesCache.get(locale);
  if (!rules) {
    rules = new Intl.PluralRules(LOCALE_META[locale].bcp47);
    pluralRulesCache.set(locale, rules);
  }
  return rules;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isPluralTemplate(value: unknown): value is PluralTemplate {
  return isRecord(value) && typeof value.one === "string" && typeof value.other === "string";
}

function lookupPath(root: unknown, key: string): unknown {
  const segments = key.split(".");
  let current: unknown = root;
  for (const segment of segments) {
    if (!isRecord(current) || !(segment in current)) {
      return undefined;
    }
    current = current[segment];
  }
  return current;
}

export function interpolate(template: string, vars?: TranslationVars): string {
  if (!vars) return template;
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, token: string) => {
    const value = vars[token];
    if (value === undefined || value === null) return match;
    return String(value);
  });
}

export function selectPluralForm(
  locale: SupportedLocale,
  template: PluralTemplate,
  count: number
): string {
  if (count === 0 && typeof template.zero === "string") {
    return template.zero;
  }
  const category = getPluralRules(locale).select(count);
  const candidate = template[category as keyof PluralTemplate];
  if (typeof candidate === "string") return candidate;
  return template.other;
}

function resolveRawValue(
  locale: SupportedLocale,
  key: string
): { value: string | PluralTemplate; resolvedLocale: SupportedLocale } | null {
  const chain: SupportedLocale[] = [locale];
  if (!chain.includes(FALLBACK_LOCALE)) chain.push(FALLBACK_LOCALE);
  if (!chain.includes(SSR_LOCALE)) chain.push(SSR_LOCALE);

  for (const candidateLocale of chain) {
    const raw = lookupPath(getMessages(candidateLocale), key);
    if (typeof raw === "string" || isPluralTemplate(raw)) {
      return { value: raw, resolvedLocale: candidateLocale };
    }
  }
  return null;
}

/**
 * Translates a dot-path key (e.g. `"viewer.toolbar.resetView"` or `"ifc.explorer.resultsCount"`).
 * Automatically handles plural templates when `vars.count` is numeric.
 */
export function translate(
  locale: SupportedLocale,
  key: string,
  vars?: TranslationVars
): string {
  const resolved = resolveRawValue(locale, key);
  if (!resolved) {
    if (process.env.NODE_ENV !== "production") {
      const warnId = `${locale}:${key}`;
      if (!warnedMissingKeys.has(warnId)) {
        warnedMissingKeys.add(warnId);
        console.warn(`[akg/i18n] Missing translation key "${key}" for locale "${locale}"`);
      }
    }
    return key;
  }

  if (typeof resolved.value === "string") {
    return interpolate(resolved.value, vars);
  }

  const count = typeof vars?.count === "number" ? vars.count : 0;
  const template = selectPluralForm(resolved.resolvedLocale, resolved.value, count);
  return interpolate(template, vars);
}

/**
 * Resolves a structured branch (object or array) from the active locale dictionary.
 */
export function getNamespaceBranch<K extends keyof LocaleMessages>(
  locale: SupportedLocale,
  namespace: K
): LocaleMessages[K] {
  return getMessages(locale)[namespace];
}

/** Extracts all `{placeholder}` variable names from a template string. */
export function extractPlaceholders(template: string): string[] {
  const found = new Set<string>();
  const matches = template.matchAll(/\{([a-zA-Z0-9_]+)\}/g);
  for (const match of matches) {
    if (match[1]) found.add(match[1]);
  }
  return [...found].sort();
}

/** Flattens a nested dictionary into dot-path leaf strings for parity testing. */
export function flattenDictionary(
  input: unknown,
  prefix = "",
  output: Record<string, string> = {}
): Record<string, string> {
  if (typeof input === "string") {
    output[prefix] = input;
    return output;
  }
  if (Array.isArray(input)) {
    input.forEach((item, index) => {
      const nextKey = prefix ? `${prefix}[${index}]` : `[${index}]`;
      flattenDictionary(item, nextKey, output);
    });
    return output;
  }
  if (isRecord(input)) {
    for (const [key, value] of Object.entries(input)) {
      const nextKey = prefix ? `${prefix}.${key}` : key;
      flattenDictionary(value, nextKey, output);
    }
  }
  return output;
}

export interface LocaleParityReport {
  ok: boolean;
  missingKeys: Record<SupportedLocale, string[]>;
  extraKeys: Record<SupportedLocale, string[]>;
  emptyValues: Record<SupportedLocale, string[]>;
  placeholderMismatches: Array<{
    key: string;
    locale: SupportedLocale;
    expected: string[];
    actual: string[];
  }>;
  totalKeys: number;
}

/**
 * Audits 100% key parity, non-empty values, and placeholder parity across
 * all supported locales using `pt-BR` as the structural reference.
 */
export function auditLocaleParity(): LocaleParityReport {
  const reference = flattenDictionary(MESSAGES["pt-BR"]);
  const referenceKeys = Object.keys(reference).sort();
  const referenceSet = new Set(referenceKeys);

  const missingKeys: Record<SupportedLocale, string[]> = { "pt-BR": [], en: [], fr: [] };
  const extraKeys: Record<SupportedLocale, string[]> = { "pt-BR": [], en: [], fr: [] };
  const emptyValues: Record<SupportedLocale, string[]> = { "pt-BR": [], en: [], fr: [] };
  const placeholderMismatches: LocaleParityReport["placeholderMismatches"] = [];

  for (const locale of SUPPORTED_LOCALES) {
    const flat = flattenDictionary(MESSAGES[locale]);
    const keys = Object.keys(flat);
    const keySet = new Set(keys);

    for (const refKey of referenceKeys) {
      if (!keySet.has(refKey)) {
        missingKeys[locale].push(refKey);
      } else {
        const val = flat[refKey];
        if (typeof val !== "string" || val.trim().length === 0) {
          emptyValues[locale].push(refKey);
        }
        const expectedPlaceholders = extractPlaceholders(reference[refKey]);
        const actualPlaceholders = extractPlaceholders(val);
        if (expectedPlaceholders.join(",") !== actualPlaceholders.join(",")) {
          placeholderMismatches.push({
            key: refKey,
            locale,
            expected: expectedPlaceholders,
            actual: actualPlaceholders,
          });
        }
      }
    }

    for (const key of keys) {
      if (!referenceSet.has(key)) {
        extraKeys[locale].push(key);
      }
    }
  }

  const ok =
    SUPPORTED_LOCALES.every(
      (locale) =>
        missingKeys[locale].length === 0 &&
        extraKeys[locale].length === 0 &&
        emptyValues[locale].length === 0
    ) && placeholderMismatches.length === 0;

  return {
    ok,
    missingKeys,
    extraKeys,
    emptyValues,
    placeholderMismatches,
    totalKeys: referenceKeys.length,
  };
}
