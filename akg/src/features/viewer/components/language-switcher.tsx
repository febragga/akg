"use client";

import { Menu } from "@base-ui/react/menu";
import { Check, Globe } from "lucide-react";
import {
  LOCALE_META,
  SUPPORTED_LOCALES,
  type SupportedLocale,
} from "../../../lib/akg/i18n/config";
import { useI18n } from "../../../lib/akg/i18n/provider";

interface LanguageSwitcherProps {
  className?: string;
  align?: "start" | "center" | "end";
}

/**
 * Compact architectural language switcher matching the portfolio utility pattern:
 * subtle globe icon + active uppercase language code (`PT`, `EN`, `FR` — no flags),
 * placed directly beside ThemeToggle and backed by @base-ui/react Menu.
 */
export function LanguageSwitcher({
  className = "",
  align = "end",
}: LanguageSwitcherProps) {
  const { locale, setLocale, messages, t } = useI18n();
  const activeMeta = LOCALE_META[locale];
  const triggerLabel = t("common.language.activeAria", { language: activeMeta.nativeName });

  return (
    <Menu.Root>
      <Menu.Trigger
        type="button"
        className={`gg-btn gg-btn--ghost akg-lang-trigger ${className}`.trim()}
        aria-label={triggerLabel}
        title={messages.common.language.switchAria}
        data-locale={locale}
      >
        <Globe size={15} strokeWidth={1.75} aria-hidden="true" />
        <span className="akg-lang-trigger__code gg-mono" aria-hidden="true">
          {activeMeta.code}
        </span>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner sideOffset={6} align={align} className="gg-menu-pos">
          <Menu.Popup
            className="gg-popover-menu akg-lang-menu"
            aria-label={messages.common.language.switchAria}
          >
            <Menu.RadioGroup
              value={locale}
              onValueChange={(value) => {
                setLocale(value as SupportedLocale);
              }}
            >
              {SUPPORTED_LOCALES.map((itemLocale) => {
                const meta = LOCALE_META[itemLocale];
                const isSelected = itemLocale === locale;
                return (
                  <Menu.RadioItem
                    key={itemLocale}
                    value={itemLocale}
                    closeOnClick
                    className="gg-menu-item akg-lang-item"
                    data-active={isSelected ? "true" : undefined}
                    lang={meta.bcp47}
                  >
                    <span className="akg-lang-item__code gg-mono" aria-hidden="true">
                      {meta.code}
                    </span>
                    <span className="akg-lang-item__name">{meta.nativeName}</span>
                    <span className="akg-lang-item__check" aria-hidden="true">
                      {isSelected && <Check size={14} strokeWidth={2.2} />}
                    </span>
                  </Menu.RadioItem>
                );
              })}
            </Menu.RadioGroup>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
