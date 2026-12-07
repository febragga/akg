"use client";

import { useEffect, useRef, useState } from "react";
import {
  LOCALE_META,
  SUPPORTED_LOCALES,
  type SupportedLocale,
} from "../../../lib/akg/i18n/config";
import { useI18n } from "../../../lib/akg/i18n/provider";
import { product } from "../../../lib/akg/product";
import {
  GEOGEN_CONTRACT_VERSION,
  GEOGEN_VERSION_LABEL,
} from "../../../lib/geogen/version";
import { clearRecentProjects, readRecentProjects } from "../../home/recent-projects";
import { useOrganizationStore } from "../state/organization-store";
import { usePresentation } from "../state/presentation-store";
import type { PerformanceProfile } from "../../../lib/akg/performance";
import {
  useAppSettings,
  type DisplayUnitSystem,
  type ThemePreference,
  type ViewportBackground,
} from "../state/settings-store";
import { CloseIcon } from "./icons";

type SettingsTab = "appearance" | "navigation" | "performance" | "data" | "about";

const TAB_IDS: SettingsTab[] = ["appearance", "navigation", "performance", "data", "about"];

export function SettingsDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { locale, setLocale, messages, t } = useI18n();
  const s = messages.common.settings;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState<SettingsTab>("appearance");
  const [recentCount, setRecentCount] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);

  const theme = useAppSettings((st) => st.theme);
  const viewportBackground = useAppSettings((st) => st.viewportBackground);
  const showNavCube = useAppSettings((st) => st.showNavCube);
  const unitSystem = useAppSettings((st) => st.unitSystem);
  const largeModelAutoMode = useAppSettings((st) => st.largeModelAutoMode);
  const largeModelActive = useAppSettings((st) => st.largeModelActive);
  const largeModelReason = useAppSettings((st) => st.largeModelReason);
  const patchPreferences = useAppSettings((st) => st.patchPreferences);
  const resetPreferences = useAppSettings((st) => st.resetPreferences);

  const display = usePresentation((st) => st.display);
  const chosenProfile = useAppSettings((st) => st.graphicsQuality);
  const patchDisplay = usePresentation((st) => st.patchDisplay);
  const syncTarget = usePresentation((st) => st.syncTarget);
  const syncZoom = usePresentation((st) => st.syncZoom);
  const clearOrg = useOrganizationStore((st) => st.clearOrganization);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      setRecentCount(readRecentProjects().length);
      setNotice(null);
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const handleClose = () => onClose();
    dialog.addEventListener("close", handleClose);
    return () => dialog.removeEventListener("close", handleClose);
  }, [onClose]);

  const profileOptions: { id: PerformanceProfile; label: string }[] = [
    { id: "auto", label: messages.geometry.diagnostics.profiles.auto },
    { id: "performance", label: messages.geometry.diagnostics.profiles.performance },
    { id: "balanced", label: messages.geometry.diagnostics.profiles.balanced },
    { id: "high", label: messages.geometry.diagnostics.profiles.high },
  ];

  return (
    <dialog
      ref={dialogRef}
      className="gg-dialog gg-settings-dialog"
      aria-labelledby="gg-settings-title"
      onClick={(event) => {
        if (event.target === dialogRef.current) {
          dialogRef.current?.close();
        }
      }}
    >
      <div className="gg-dialog__surface">
        <div className="gg-dialog__header">
          <h1 id="gg-settings-title" className="gg-dialog__title">
            {t("common.settings.title", { product: product.publicName })}
          </h1>
          <button
            type="button"
            className="gg-btn gg-btn--ghost gg-btn--icon-sm"
            aria-label={s.closeAria}
            autoFocus
            onClick={() => dialogRef.current?.close()}
          >
            <CloseIcon />
          </button>
        </div>

        <div className="gg-settings-tabs" role="tablist" aria-label={s.tabsAria}>
          {TAB_IDS.map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              className="gg-settings-tab"
              onClick={() => setTab(id)}
            >
              {s.tabs[id]}
            </button>
          ))}
        </div>

        <div className="gg-dialog__body gg-settings-body">
          {tab === "appearance" && (
            <div className="gg-v05-fields">
              <label>
                {s.interfaceLanguage}
                <select
                  value={locale}
                  onChange={(event) => setLocale(event.currentTarget.value as SupportedLocale)}
                >
                  {SUPPORTED_LOCALES.map((itemLocale) => (
                    <option key={itemLocale} value={itemLocale} lang={LOCALE_META[itemLocale].bcp47}>
                      {LOCALE_META[itemLocale].code} · {LOCALE_META[itemLocale].nativeName}
                    </option>
                  ))}
                </select>
              </label>
              <p className="gg-v05-hint">{messages.common.language.independentHint}</p>
              <label>
                {s.interfaceTheme}
                <select
                  value={theme}
                  onChange={(event) =>
                    patchPreferences({ theme: event.currentTarget.value as ThemePreference })
                  }
                >
                  <option value="system">{messages.common.theme.system}</option>
                  <option value="light">{messages.common.theme.light}</option>
                  <option value="dark">{messages.common.theme.dark}</option>
                </select>
              </label>
              <label>
                {s.viewportBg}
                <select
                  value={viewportBackground}
                  onChange={(event) =>
                    patchPreferences({
                      viewportBackground: event.currentTarget.value as ViewportBackground,
                    })
                  }
                >
                  <option value="theme">{s.viewportBgTheme}</option>
                  <option value="white">{s.viewportBgWhite}</option>
                  <option value="dark">{s.viewportBgDark}</option>
                </select>
              </label>
              <label className="gg-settings-check">
                <input
                  type="checkbox"
                  checked={display.axes}
                  onChange={(event) => patchDisplay({ axes: event.currentTarget.checked })}
                />
                <span>{s.showAxes}</span>
              </label>
              <label className="gg-settings-check">
                <input
                  type="checkbox"
                  checked={display.grid}
                  onChange={(event) => patchDisplay({ grid: event.currentTarget.checked })}
                />
                <span>{s.showGrid}</span>
              </label>
            </div>
          )}

          {tab === "navigation" && (
            <div className="gg-v05-fields">
              <label className="gg-settings-check">
                <input
                  type="checkbox"
                  checked={showNavCube}
                  onChange={(event) =>
                    patchPreferences({ showNavCube: event.currentTarget.checked })
                  }
                />
                <span>{s.showNavCube}</span>
              </label>
              <label className="gg-settings-check">
                <input
                  type="checkbox"
                  checked={syncTarget}
                  onChange={(event) =>
                    usePresentation.setState({ syncTarget: event.currentTarget.checked })
                  }
                />
                <span>{s.syncTarget}</span>
              </label>
              <label className="gg-settings-check">
                <input
                  type="checkbox"
                  checked={syncZoom}
                  onChange={(event) =>
                    usePresentation.setState({ syncZoom: event.currentTarget.checked })
                  }
                />
                <span>{s.syncZoom}</span>
              </label>
            </div>
          )}

          {tab === "performance" && (
            <div className="gg-v05-fields">
              <label>
                {s.graphicsQuality}
                <select
                  value={chosenProfile}
                  onChange={(event) =>
                    useAppSettings.getState().patchPreferences({
                      graphicsQuality: event.currentTarget.value as PerformanceProfile,
                    })
                  }
                >
                  {profileOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="gg-settings-check">
                <input
                  type="checkbox"
                  checked={largeModelAutoMode}
                  onChange={(event) =>
                    patchPreferences({ largeModelAutoMode: event.currentTarget.checked })
                  }
                />
                <span>{s.largeModelAuto}</span>
              </label>
              <label className="gg-settings-check">
                <input
                  type="checkbox"
                  checked={display.shadows}
                  onChange={(event) => patchDisplay({ shadows: event.currentTarget.checked })}
                />
                <span>{s.realtimeShadows}</span>
              </label>
              <label className="gg-settings-check">
                <input
                  type="checkbox"
                  checked={display.edges}
                  onChange={(event) => patchDisplay({ edges: event.currentTarget.checked })}
                />
                <span>{s.solidEdges}</span>
              </label>
              {largeModelActive && largeModelReason && (
                <p className="gg-org-notice">{largeModelReason}</p>
              )}
            </div>
          )}

          {tab === "data" && (
            <div className="gg-v05-fields">
              <label>
                {s.displayUnit}
                <select
                  value={unitSystem}
                  onChange={(event) =>
                    patchPreferences({ unitSystem: event.currentTarget.value as DisplayUnitSystem })
                  }
                >
                  <option value="mm">{s.unitMm}</option>
                  <option value="cm">{s.unitCm}</option>
                  <option value="m">{s.unitM}</option>
                </select>
              </label>
              <p className="gg-v05-hint">{s.unitNote}</p>
              <div className="gg-v05-actions">
                <button
                  type="button"
                  className="gg-btn gg-btn--secondary gg-btn--xs"
                  disabled={recentCount === 0}
                  onClick={() => {
                    clearRecentProjects();
                    setRecentCount(0);
                    setNotice(s.recentsCleared);
                  }}
                >
                  {t("common.settings.clearRecents", { count: recentCount })}
                </button>
                <button
                  type="button"
                  className="gg-btn gg-btn--secondary gg-btn--xs"
                  onClick={() => {
                    clearOrg();
                    setNotice(s.organizationCleared);
                  }}
                >
                  {s.clearOrganization}
                </button>
                <button
                  type="button"
                  className="gg-btn gg-btn--ghost gg-btn--xs"
                  onClick={() => {
                    resetPreferences();
                    setNotice(s.preferencesReset);
                  }}
                >
                  {s.resetAll}
                </button>
              </div>
              {notice && (
                <p className="gg-org-notice" role="status">
                  {notice}
                </p>
              )}
            </div>
          )}

          {tab === "about" && (
            <div className="gg-v05-fields">
              <p className="gg-v05-hint">{s.aboutDescription}</p>
              <dl className="gg-kv-list">
                <div className="gg-kv-row">
                  <dt>{product.publicName}</dt>
                  <dd>
                    {product.publicName} {GEOGEN_VERSION_LABEL}
                  </dd>
                </div>
                <div className="gg-kv-row">
                  <dt>CAD JSON</dt>
                  <dd className="gg-mono">
                    {t("common.settings.aboutContract", {
                      contract: GEOGEN_CONTRACT_VERSION,
                      version: GEOGEN_VERSION_LABEL,
                    })}
                  </dd>
                </div>
                <div className="gg-kv-row">
                  <dt>{messages.home.manual.topics.privacidade}</dt>
                  <dd>{messages.viewer.empty.privacy}</dd>
                </div>
              </dl>
            </div>
          )}
        </div>
      </div>
    </dialog>
  );
}
