/**
 * Localized Formatting Utilities (Intl.NumberFormat & Intl.DateTimeFormat).
 *
 * Strictly formats visual presentation WITHOUT modifying numerical precision
 * or automatically converting measurement units or currencies.
 */

import { LOCALE_META, type SupportedLocale } from "./config.ts";

const numberFormatCache = new Map<string, Intl.NumberFormat>();
const dateFormatCache = new Map<string, Intl.DateTimeFormat>();

function getNumberFormatter(
  locale: SupportedLocale,
  options?: Intl.NumberFormatOptions
): Intl.NumberFormat {
  const bcp47 = LOCALE_META[locale].bcp47;
  const key = bcp47 + "|" + JSON.stringify(options ?? {});
  let formatter = numberFormatCache.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(bcp47, options);
    numberFormatCache.set(key, formatter);
  }
  return formatter;
}

function getDateFormatter(
  locale: SupportedLocale,
  options?: Intl.DateTimeFormatOptions
): Intl.DateTimeFormat {
  const bcp47 = LOCALE_META[locale].bcp47;
  const key = bcp47 + "|" + JSON.stringify(options ?? {});
  let formatter = dateFormatCache.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(bcp47, options);
    dateFormatCache.set(key, formatter);
  }
  return formatter;
}

export function formatLocalizedNumber(
  value: number,
  locale: SupportedLocale,
  options?: Intl.NumberFormatOptions
): string {
  if (!Number.isFinite(value)) return "—";
  const normalized = Object.is(value, -0) || Math.abs(value) < 1e-12 ? 0 : value;
  return getNumberFormatter(locale, options).format(normalized);
}

export function formatLocalizedInteger(value: number, locale: SupportedLocale): string {
  return formatLocalizedNumber(value, locale, { maximumFractionDigits: 0 });
}

export function formatLocalizedDecimal(
  value: number,
  locale: SupportedLocale,
  maxFractionDigits = 2,
  minFractionDigits = 0
): string {
  return formatLocalizedNumber(value, locale, {
    maximumFractionDigits: Math.max(0, Math.min(10, maxFractionDigits)),
    minimumFractionDigits: Math.max(0, Math.min(maxFractionDigits, minFractionDigits)),
  });
}

export function formatLocalizedPercent(
  ratio: number,
  locale: SupportedLocale,
  maxFractionDigits = 1
): string {
  if (!Number.isFinite(ratio)) return "—";
  return getNumberFormatter(locale, {
    style: "percent",
    maximumFractionDigits: Math.max(0, Math.min(4, maxFractionDigits)),
  }).format(ratio);
}

export function formatLocalizedCurrency(
  value: number,
  currency: string,
  locale: SupportedLocale
): string {
  if (!Number.isFinite(value)) return "—";
  const code = currency.trim().toUpperCase();
  if (/^[A-Z]{3}$/.test(code)) {
    try {
      return getNumberFormatter(locale, {
        style: "currency",
        currency: code,
        maximumFractionDigits: 2,
      }).format(value);
    } catch {
      /* fall back to numeric + code if runtime lacks currency code */
    }
  }
  return `${formatLocalizedDecimal(value, locale, 2, 2)} ${code || ""}`.trim();
}

export function formatLocalizedDate(
  date: Date | number | string,
  locale: SupportedLocale,
  options: Intl.DateTimeFormatOptions = { dateStyle: "short" }
): string {
  const parsed = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(parsed.getTime())) return "—";
  return getDateFormatter(locale, options).format(parsed);
}

export function formatLocalizedTime(
  date: Date | number | string,
  locale: SupportedLocale,
  options: Intl.DateTimeFormatOptions = { timeStyle: "short" }
): string {
  const parsed = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(parsed.getTime())) return "—";
  return getDateFormatter(locale, options).format(parsed);
}

export function formatLocalizedDateTime(
  date: Date | number | string,
  locale: SupportedLocale
): string {
  return formatLocalizedDate(date, locale, { dateStyle: "short", timeStyle: "short" });
}

export function formatLocalizedBytes(bytes: number, locale: SupportedLocale): string {
  if (!Number.isFinite(bytes)) return "—";
  if (bytes < 1024) return `${formatLocalizedInteger(bytes, locale)} B`;
  if (bytes < 1024 ** 2) return `${formatLocalizedDecimal(bytes / 1024, locale, 1)} KiB`;
  if (bytes < 1024 ** 3) return `${formatLocalizedDecimal(bytes / 1024 ** 2, locale, 1)} MiB`;
  return `${formatLocalizedDecimal(bytes / 1024 ** 3, locale, 2)} GiB`;
}

export function formatLocalizedQuantity(
  value: number,
  unit: string,
  locale: SupportedLocale,
  maxFractionDigits = 3
): string {
  if (!Number.isFinite(value)) return "—";
  const formatted = formatLocalizedDecimal(value, locale, maxFractionDigits);
  return unit ? `${formatted} ${unit}` : formatted;
}

export function compareLocalizedStrings(a: string, b: string, locale: SupportedLocale): number {
  return a.localeCompare(b, LOCALE_META[locale].bcp47, { sensitivity: "base", numeric: true });
}
