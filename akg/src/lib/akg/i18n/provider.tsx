"use client";

import { useCallback, useEffect, useMemo, type ReactNode } from "react";
import { LOCALE_STORAGE_KEY, type SupportedLocale } from "./config.ts";
import { translate, type TranslationVars } from "./engine.ts";
import {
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
import { localizeIfcClass, TECHNICAL_GLOSSARY, type GlossaryKey } from "./glossary.ts";
import { getMessages, type LocaleMessages } from "./locales/index.ts";
import { syncDocumentLocale, useLocaleStore } from "./store.ts";

/**
 * Hydrates persisted or browser-detected locale after initial SSR mount
 * (preventing hydration mismatch warnings) and keeps `<html lang>`,
 * document metadata, and cross-tab `localStorage` changes synchronized.
 */
export function I18nProvider({ children }: { children: ReactNode }) {
  const locale = useLocaleStore((s) => s.locale);
  const hydrateLocale = useLocaleStore((s) => s.hydrateLocale);
  const syncFromStorage = useLocaleStore((s) => s.syncFromStorage);

  useEffect(() => {
    hydrateLocale();
  }, [hydrateLocale]);

  useEffect(() => {
    syncDocumentLocale(locale);
  }, [locale]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onStorage = (event: StorageEvent) => {
      if (event.key === LOCALE_STORAGE_KEY) {
        syncFromStorage(event.newValue);
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [syncFromStorage]);

  return <>{children}</>;
}

/** Subscribes a React component to the active locale without re-rendering WebGL canvas state. */
export function useLocale(): SupportedLocale {
  return useLocaleStore((s) => s.locale);
}

/** Returns the active locale, setter, translator, typed messages, formatters, and glossary helpers. */
export function useI18n() {
  const locale = useLocaleStore((s) => s.locale);
  const setLocale = useLocaleStore((s) => s.setLocale);
  const messages: LocaleMessages = useMemo(() => getMessages(locale), [locale]);

  const t = useCallback(
    (key: string, vars?: TranslationVars) => translate(locale, key, vars),
    [locale]
  );

  const format = useMemo(
    () => ({
      number: (value: number, options?: Intl.NumberFormatOptions) =>
        formatLocalizedNumber(value, locale, options),
      integer: (value: number) => formatLocalizedInteger(value, locale),
      decimal: (value: number, maxFractionDigits = 2, minFractionDigits = 0) =>
        formatLocalizedDecimal(value, locale, maxFractionDigits, minFractionDigits),
      percent: (ratio: number, maxFractionDigits = 1) =>
        formatLocalizedPercent(ratio, locale, maxFractionDigits),
      currency: (value: number, currency: string) =>
        formatLocalizedCurrency(value, currency, locale),
      date: (date: Date | number | string, options?: Intl.DateTimeFormatOptions) =>
        formatLocalizedDate(date, locale, options),
      time: (date: Date | number | string, options?: Intl.DateTimeFormatOptions) =>
        formatLocalizedTime(date, locale, options),
      dateTime: (date: Date | number | string) => formatLocalizedDateTime(date, locale),
      bytes: (bytes: number) => formatLocalizedBytes(bytes, locale),
      quantity: (value: number, unit: string, maxFractionDigits = 3) =>
        formatLocalizedQuantity(value, unit, locale, maxFractionDigits),
      compare: (a: string, b: string) => compareLocalizedStrings(a, b, locale),
    }),
    [locale]
  );

  const glossary = useCallback(
    (term: GlossaryKey) => TECHNICAL_GLOSSARY[term][locale],
    [locale]
  );

  const ifcLabel = useCallback(
    (ifcClass: string, includeCanonical = true) =>
      localizeIfcClass(ifcClass, locale, includeCanonical),
    [locale]
  );

  return {
    locale,
    setLocale,
    t,
    messages,
    format,
    glossary,
    ifcLabel,
  };
}
