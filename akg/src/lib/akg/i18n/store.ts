/**
 * AKG / AKS Shared-Core Locale State Store (Zustand).
 *
 * Manages active locale, localStorage persistence (`akg:locale`),
 * browser preference resolution for new visitors, cross-tab synchronization,
 * and `<html lang>` / document metadata updates without page reloads or
 * WebGL/Three.js context resets.
 */

import { create } from "zustand";
import {
  LOCALE_CHANGE_EVENT,
  LOCALE_META,
  LOCALE_STORAGE_KEY,
  normalizeLocale,
  resolveBrowserLocale,
  SSR_LOCALE,
  type SupportedLocale,
} from "./config.ts";
import { getMessages } from "./locales/index.ts";

export interface LocaleStoreState {
  locale: SupportedLocale;
  hydrated: boolean;
  explicitlySaved: boolean;
  setLocale: (locale: SupportedLocale) => void;
  hydrateLocale: () => SupportedLocale;
  syncFromStorage: (rawValue: string | null) => void;
}

export function readStoredLocale(): SupportedLocale | null {
  if (typeof window === "undefined") return null;
  try {
    return normalizeLocale(window.localStorage.getItem(LOCALE_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function writeStoredLocale(locale: SupportedLocale): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    /* ignore storage restrictions (private browsing / blocked storage) */
  }
}

export function detectInitialClientLocale(): {
  locale: SupportedLocale;
  explicitlySaved: boolean;
} {
  const stored = readStoredLocale();
  if (stored) {
    return { locale: stored, explicitlySaved: true };
  }
  if (typeof navigator !== "undefined") {
    const candidates: string[] = [];
    if (Array.isArray(navigator.languages)) {
      candidates.push(...navigator.languages);
    }
    if (typeof navigator.language === "string" && navigator.language) {
      candidates.push(navigator.language);
    }
    return {
      locale: resolveBrowserLocale(candidates),
      explicitlySaved: false,
    };
  }
  return { locale: SSR_LOCALE, explicitlySaved: false };
}

export function syncDocumentLocale(locale: SupportedLocale): void {
  if (typeof document === "undefined") return;
  const meta = LOCALE_META[locale];
  document.documentElement.lang = meta.bcp47;
  document.documentElement.dir = meta.dir;
  document.documentElement.dataset.locale = locale;

  const pathname = typeof window !== "undefined" ? window.location.pathname : "/";
  const messages = getMessages(locale);
  const isViewer = pathname.startsWith("/viewer");
  const title = isViewer ? messages.home.seo.viewerTitle : messages.home.seo.homeTitle;
  const description = messages.home.seo.description;

  if (document.title !== title) {
    document.title = title;
  }
  const descriptionMeta = document.querySelector<HTMLMetaElement>('meta[name="description"]');
  if (descriptionMeta && descriptionMeta.content !== description) {
    descriptionMeta.content = description;
  }
}

export const useLocaleStore = create<LocaleStoreState>((set, get) => ({
  locale: SSR_LOCALE,
  hydrated: false,
  explicitlySaved: false,

  setLocale(nextLocale: SupportedLocale) {
    const normalized = normalizeLocale(nextLocale);
    if (!normalized) return;
    writeStoredLocale(normalized);
    syncDocumentLocale(normalized);
    set({ locale: normalized, hydrated: true, explicitlySaved: true });
    if (typeof window !== "undefined") {
      try {
        window.dispatchEvent(
          new CustomEvent(LOCALE_CHANGE_EVENT, { detail: { locale: normalized } })
        );
      } catch {
        /* ignore CustomEvent failures in constrained environments */
      }
    }
  },

  hydrateLocale() {
    if (get().hydrated) {
      syncDocumentLocale(get().locale);
      return get().locale;
    }
    const resolved = detectInitialClientLocale();
    syncDocumentLocale(resolved.locale);
    set({
      locale: resolved.locale,
      hydrated: true,
      explicitlySaved: resolved.explicitlySaved,
    });
    return resolved.locale;
  },

  syncFromStorage(rawValue: string | null) {
    const normalized = normalizeLocale(rawValue);
    if (!normalized) return;
    if (get().locale === normalized) return;
    syncDocumentLocale(normalized);
    set({ locale: normalized, hydrated: true, explicitlySaved: true });
  },
}));

/** Imperative getter safe for pure non-React utilities and callbacks. */
export function getLocale(): SupportedLocale {
  return useLocaleStore.getState().locale;
}

/** Imperative setter safe for non-React callers. */
export function setLocale(locale: SupportedLocale): void {
  useLocaleStore.getState().setLocale(locale);
}
