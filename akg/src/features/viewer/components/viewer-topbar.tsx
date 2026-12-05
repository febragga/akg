"use client";

import { Menu } from "@base-ui/react/menu";
import Link from "next/link";
import { GEOGEN_VERSION_LABEL } from "../../../lib/geogen/version";
import { copy } from "../copy";
import { v06 } from "../v06-copy";
import { allowsWorkspace, useViewerStore, type Workspace } from "../state/viewer-store";
import { v05, workspaces } from "../v05-copy";
import {
  BrandMarkIcon,
  CommandIcon,
  CubeIcon,
  FolderOpenIcon,
  HelpIcon,
  LibraryIcon,
  ManifestIcon,
  MaximizeIcon,
  MoreIcon,
  PavilionIcon,
  SearchIcon,
  SettingsIcon,
  SidebarLeftIcon,
  SidebarRightIcon,
} from "./icons";
import { ThemeToggle } from "./theme-toggle";
import { ActionTooltip } from "./ui-tooltip";

interface ViewerTopbarProps {
  modelName?: string;
  formatLabel?: string;
  partialImport?: boolean;
  experimentalImport?: boolean;
  onProjects: () => void;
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

const WORKSPACE_FAMILIES: { id: string; label: string; specialty: "viewer" | "bim" | "geogen"; items: Workspace[] }[] = [
  { id: "viewer", label: "AKG Viewer", specialty: "viewer", items: ["explore", "inspect", "present", "quantities", "compare"] },
  { id: "bim", label: "AKG BIM", specialty: "bim", items: ["bim"] },
  { id: "geogen", label: "GeoGen · Fabricação", specialty: "geogen", items: ["explode", "assembly", "knolling", "catalog"] },
];

export function ViewerTopbar({
  modelName,
  formatLabel,
  partialImport,
  experimentalImport,
  onProjects,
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
  const sceneGraph = useViewerStore((state) => state.sceneGraph);
  const capabilities = useViewerStore((state) => state.capabilities);
  const activeFamily = WORKSPACE_FAMILIES.find((family) => family.items.includes(workspace));

  return (
    <header className="gg-topbar" data-model={Boolean(modelName)}>
      <div className="gg-topbar__identity">
        <Link
          href="/"
          className="gg-brand"
          aria-label={`${copy.title} — ${copy.backHome}`}
        >
          <BrandMarkIcon className="gg-brand__mark" aria-hidden="true" />
          <span className="gg-brand__name">{copy.title}</span>
        </Link>
        <span className="gg-topbar__divider" aria-hidden="true" />
        <div className="gg-topbar__model">
          <h1 className="gg-topbar__title" title={modelName}>{modelName ?? copy.noModel}</h1>
          {formatLabel && (
            <span className="akg-format-tag gg-mono" title={`Formato ativo: ${formatLabel}`}>
              {formatLabel}
            </span>
          )}
          {experimentalImport && <span className="gg-badge gg-badge--neutral gg-topbar__experimental" title="Importação SketchUp experimental">Experimental</span>}
          {partialImport && <span className="gg-badge gg-badge--neutral" title="Importação com limitações">{copy.rhinoPartialShort}</span>}
        </div>
      </div>

      {(modelName || workspace === "compare") && (
        <div className="akg-workspace-control">
          {activeFamily && activeFamily.specialty !== "viewer" && (
            <span
              className={`akg-specialty-tag gg-mono akg-specialty-tag--${activeFamily.specialty}`}
              aria-hidden="true"
            >
              {activeFamily.specialty === "geogen" ? "GeoGen" : "BIM"}
            </span>
          )}
          <label className="gg-workspace-picker">
            <span className="gg-workspace-picker__label" aria-hidden="true">{v05.workspace}</span>
            <select
              aria-label={v05.workspace}
              value={workspace}
              onChange={(event) => setWorkspace(event.currentTarget.value as Workspace)}
            >
              {WORKSPACE_FAMILIES.map((family) => {
                const allowed = family.items.filter((id) => allowsWorkspace(sceneGraph, id, capabilities));
                return allowed.length ? <optgroup key={family.id} label={family.label}>
                  {allowed.map((id) => <option key={id} value={id}>{workspaces[id]}</option>)}
                </optgroup> : null;
              })}
            </select>
          </label>
        </div>
      )}
      <div className="gg-topbar__actions">
        {modelName && <div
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
        </div>}

        <ActionTooltip label={copy.commandTitle} shortcut="Ctrl+K">
          <button
            type="button"
            className="gg-btn gg-btn--secondary gg-cmd-trigger gg-hide-sm"
            aria-keyshortcuts="Control+k Meta+k"
            onClick={onOpenCommand}
          >
            <SearchIcon size={13} strokeWidth={1.75} aria-hidden="true" />
            <span className="visually-hidden">{copy.commandTitle}</span>
            <span className="gg-cmd-trigger__kbd gg-mono" aria-hidden="true">
              ⌘K
            </span>
          </button>
        </ActionTooltip>

        {modelName && <button
          type="button"
          className="gg-btn gg-btn--ghost gg-topbar__open"
          aria-label={copy.replaceGlb}
          disabled={isBusy}
          onClick={onOpenFile}
        >
          <FolderOpenIcon size={15} strokeWidth={1.75} />
          <span className="gg-open-label-full">{copy.replaceGlb}</span>
          <span className="gg-open-label-short">{copy.openShort}</span>
        </button>}

        <ActionTooltip label="Projetos locais">
          <button type="button" className="gg-btn gg-btn--ghost gg-btn--icon" aria-label="Projetos locais" onClick={onProjects}>
            <LibraryIcon size={16} strokeWidth={1.75} />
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
                <Menu.Popup className="gg-popover-menu gg-topbar-menu">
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
                  <Menu.Item className="gg-menu-item" disabled={!modelName} onClick={onEnterFocusMode}>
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
                  <Menu.Separator className="gg-menu-sep" />
                  <Menu.LinkItem className="gg-menu-item" render={<Link href="/#demo-library" />}>
                    <span>{copy.demoLibrary}</span>
                  </Menu.LinkItem>
                  <Menu.LinkItem className="gg-menu-item" render={<Link href="/#changelog" />}>
                    <span>{copy.title} · {GEOGEN_VERSION_LABEL}</span>
                  </Menu.LinkItem>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </div>
      </div>
    </header>
  );
}
