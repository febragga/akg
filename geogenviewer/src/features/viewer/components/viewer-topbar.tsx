"use client";

import { Menu } from "@base-ui/react/menu";
import { motion } from "motion/react";
import Link from "next/link";
import type { ViewerSceneGraph } from "../../../lib/geogen/domain/model";
import { GEOGEN_VERSION_LABEL } from "../../../lib/geogen/version";
import { copy } from "../copy";
import { v06 } from "../v06-copy";
import { useViewerStore, type Workspace } from "../state/viewer-store";
import { v05, workspaces } from "../v05-copy";
import {
  BrandMarkIcon,
  CommandIcon,
  CubeIcon,
  FolderOpenIcon,
  HelpIcon,
  ManifestIcon,
  MaximizeIcon,
  MoreIcon,
  PavilionIcon,
  SettingsIcon,
  SidebarLeftIcon,
  SidebarRightIcon,
} from "./icons";
import { GG_SPRING_SNAPPY } from "./motion-shell";
import { ThemeToggle } from "./theme-toggle";
import { ActionTooltip } from "./ui-tooltip";

interface ViewerTopbarProps {
  modelName?: string;
  revision?: string | null;
  sceneMode?: ViewerSceneGraph["mode"];
  isBusy: boolean;
  leftOpen: boolean;
  rightOpen: boolean;
  onToggleLeft: () => void;
  onToggleRight: () => void;
  onOpenFile: () => void;
  onLoadDemo: () => void;
  onLoadContractDemo: () => void;
  onLoadExplodeDemo: () => void;
  onLoadInspectionDemo: () => void;
  onOpenHelp: () => void;
  onOpenSettings?: () => void;
  onOpenCommand: () => void;
  onEnterFocusMode: () => void;
  onToggleTheme: () => void;
}

const WORKSPACE_FAMILIES: { id: string; label: string; primary: Workspace; items: Workspace[] }[] = [
  { id: "vis", label: "Visualização", primary: "explore", items: ["explore", "explode", "assembly"] },
  { id: "insp", label: "Inspeção", primary: "inspect", items: ["inspect"] },
  { id: "ana", label: "Análise", primary: "compare", items: ["compare", "quantities"] },
  { id: "doc", label: "Documentação", primary: "knolling", items: ["knolling", "catalog"] },
];

export function ViewerTopbar({
  modelName,
  revision,
  sceneMode,
  isBusy,
  leftOpen,
  rightOpen,
  onToggleLeft,
  onToggleRight,
  onOpenFile,
  onLoadDemo,
  onLoadContractDemo,
  onLoadExplodeDemo,
  onLoadInspectionDemo,
  onOpenHelp,
  onOpenSettings,
  onOpenCommand,
  onEnterFocusMode,
  onToggleTheme,
}: ViewerTopbarProps) {
  const workspace = useViewerStore((state) => state.workspace);
  const setWorkspace = useViewerStore((state) => state.setWorkspace);

  return (
    <header className="gg-topbar" data-model={Boolean(modelName)}>
      <div className="gg-topbar__identity">
        <Link
          href="/"
          className="gg-brand"
          aria-label={`${copy.title} — ${copy.backHome}`}
        >
          <BrandMarkIcon className="gg-brand__mark" />
          <span className="gg-brand__name">{copy.title}</span>
        </Link>
        <span className="gg-brand__version gg-mono" aria-hidden="true">
          {GEOGEN_VERSION_LABEL}
        </span>
        <span className="gg-topbar__divider" aria-hidden="true" />
        <div className="gg-topbar__model">
          <h1 className="gg-topbar__title">{modelName ?? copy.noModel}</h1>
          {revision && (
            <span className="gg-topbar__revision gg-mono" title={"Revisão " + revision}>
              {revision}
            </span>
          )}
          {modelName && (
            <span
              className={`gg-badge ${
                sceneMode === "manifest-full"
                  ? "gg-badge--accent"
                  : "gg-badge--neutral"
              }`}
            >
              {sceneMode === "manifest-full" ? copy.modeManifest : copy.modeBasic}
            </span>
          )}
        </div>
      </div>

      {(modelName || workspace === "compare") && (
        <div className="gg-workspace-nav">
          <nav className="gg-workspace-families" aria-label="Famílias de workspace">
            {WORKSPACE_FAMILIES.map((family) => {
              const active = family.items.includes(workspace);
              return (
                <button
                  key={family.id}
                  type="button"
                  className="gg-workspace-family-btn"
                  aria-pressed={active}
                  onClick={() => {
                    if (!active) setWorkspace(family.primary);
                  }}
                >
                  {active && (
                    <motion.span
                      layoutId="gg-ws-family-pill"
                      className="gg-workspace-family-pill"
                      transition={GG_SPRING_SNAPPY}
                      aria-hidden="true"
                    />
                  )}
                  <span className="gg-workspace-family-label">{family.label}</span>
                </button>
              );
            })}
          </nav>
          <label className="gg-workspace-picker">
            <span className="visually-hidden">{v05.workspace}</span>
            <select
              aria-label={v05.workspace}
              value={workspace}
              onChange={(event) => setWorkspace(event.currentTarget.value as Workspace)}
            >
              {WORKSPACE_FAMILIES.map((family) => (
                <optgroup key={family.id} label={family.label}>
                  {family.items.map((id) => (
                    <option key={id} value={id}>
                      {workspaces[id]}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
        </div>
      )}

      <div className="gg-topbar__actions">
        <div
          className="gg-topbar__panel-toggles"
          role="group"
          aria-label="Painéis"
        >
          <ActionTooltip label={copy.panelStructure} shortcut="[">
            <button
              type="button"
              className="gg-btn gg-btn--ghost gg-btn--icon"
              aria-pressed={leftOpen}
              aria-label={copy.panelToggleLeft}
              aria-keyshortcuts="["
              onClick={onToggleLeft}
            >
              <SidebarLeftIcon size={16} strokeWidth={1.75} />
            </button>
          </ActionTooltip>
          <ActionTooltip label={copy.panelProperties} shortcut="]">
            <button
              type="button"
              className="gg-btn gg-btn--ghost gg-btn--icon"
              aria-pressed={rightOpen}
              aria-label={copy.panelToggleRight}
              aria-keyshortcuts="]"
              onClick={onToggleRight}
            >
              <SidebarRightIcon size={16} strokeWidth={1.75} />
            </button>
          </ActionTooltip>
        </div>

        <ActionTooltip label={copy.commandTitle} shortcut="Ctrl+K">
          <button
            type="button"
            className="gg-btn gg-btn--secondary gg-cmd-trigger gg-hide-sm"
            aria-keyshortcuts="Control+k Meta+k"
            onClick={onOpenCommand}
          >
            <CommandIcon size={14} strokeWidth={1.75} />
            <span className="visually-hidden">{copy.commandTitle}</span>
            <span className="gg-cmd-trigger__kbd gg-mono" aria-hidden="true">
              ⌘K
            </span>
          </button>
        </ActionTooltip>

        <button
          type="button"
          className="gg-btn gg-btn--primary"
          disabled={isBusy}
          onClick={onOpenFile}
        >
          <FolderOpenIcon size={15} strokeWidth={1.75} />
          <span className="gg-open-label-full">
            {modelName ? copy.replaceGlb : copy.open}
          </span>
          <span className="gg-open-label-short">{copy.openShort}</span>
        </button>

        <ActionTooltip label={copy.focusModeEnter} shortcut="J">
          <button
            type="button"
            className="gg-btn gg-btn--ghost gg-btn--icon gg-hide-sm"
            aria-label={copy.focusModeEnter}
            onClick={onEnterFocusMode}
          >
            <MaximizeIcon size={16} strokeWidth={1.75} />
          </button>
        </ActionTooltip>

        {onOpenSettings && (
          <ActionTooltip label="Configurações">
            <button
              type="button"
              className="gg-btn gg-btn--ghost gg-btn--icon gg-hide-md"
              aria-label="Configurações"
              onClick={onOpenSettings}
            >
              <SettingsIcon size={16} strokeWidth={1.75} />
            </button>
          </ActionTooltip>
        )}

        <ActionTooltip label={copy.controlsTitle}>
          <button
            type="button"
            className="gg-btn gg-btn--ghost gg-btn--icon gg-hide-sm"
            aria-label={copy.controlsTitle}
            onClick={onOpenHelp}
          >
            <HelpIcon size={16} strokeWidth={1.75} />
          </button>
        </ActionTooltip>

        <ThemeToggle className="gg-hide-sm" />

        <div className="gg-topbar__menu">
          <Menu.Root>
            <Menu.Trigger
              className="gg-btn gg-btn--ghost gg-btn--icon"
              aria-label={copy.moreActions}
            >
              <MoreIcon size={16} strokeWidth={1.75} />
            </Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner sideOffset={6} align="end" className="gg-menu-pos">
                <Menu.Popup className="gg-popover-menu">
                  <Menu.Item
                    className="gg-menu-item"
                    disabled={isBusy}
                    onClick={onLoadExplodeDemo}
                  >
                    <PavilionIcon size={15} strokeWidth={1.75} />
                    <span>{copy.demoExplode}</span>
                  </Menu.Item>
                  <Menu.Item
                    className="gg-menu-item"
                    disabled={isBusy}
                    onClick={onLoadInspectionDemo}
                  >
                    <CubeIcon size={15} strokeWidth={1.75} />
                    <span>{v06.lab}</span>
                  </Menu.Item>
                  <Menu.Item
                    className="gg-menu-item"
                    disabled={isBusy}
                    onClick={onLoadContractDemo}
                  >
                    <ManifestIcon size={15} strokeWidth={1.75} />
                    <span>{copy.demoContract}</span>
                  </Menu.Item>
                  <Menu.Item
                    className="gg-menu-item"
                    disabled={isBusy}
                    onClick={onLoadDemo}
                  >
                    <CubeIcon size={15} strokeWidth={1.75} />
                    <span>{copy.demo}</span>
                  </Menu.Item>
                  <Menu.Separator className="gg-menu-sep" />
                  <Menu.Item className="gg-menu-item" onClick={onOpenCommand}>
                    <CommandIcon size={15} strokeWidth={1.75} />
                    <span className="gg-menu-item__grow">{copy.commandTitle}</span>
                    <span className="gg-tooltip__kbd">Ctrl+K</span>
                  </Menu.Item>
                  <Menu.Item className="gg-menu-item" onClick={onEnterFocusMode}>
                    <MaximizeIcon size={15} strokeWidth={1.75} />
                    <span>{copy.focusModeEnter}</span>
                  </Menu.Item>
                  {onOpenSettings && (
                    <Menu.Item className="gg-menu-item" onClick={onOpenSettings}>
                      <SettingsIcon size={15} strokeWidth={1.75} />
                      <span>Configurações</span>
                    </Menu.Item>
                  )}
                  <Menu.Item className="gg-menu-item" onClick={onOpenHelp}>
                    <HelpIcon size={15} strokeWidth={1.75} />
                    <span>{copy.controlsTitle}</span>
                  </Menu.Item>
                  <Menu.Item className="gg-menu-item" onClick={onToggleTheme}>
                    <span>{copy.themeSectionLabel}</span>
                  </Menu.Item>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </div>
      </div>
    </header>
  );
}
