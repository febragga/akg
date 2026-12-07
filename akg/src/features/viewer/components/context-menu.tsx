"use client";

import { useEffect, useRef, useState } from "react";
import { useI18n } from "../../../lib/akg/i18n/provider";
import type { ViewerSceneGraph } from "../../../lib/geogen/domain/model";
import { useOrganizationStore } from "../state/organization-store";
import { useViewerStore } from "../state/viewer-store";
import { copy } from "../copy";
import {
  ClearSelectionIcon,
  CopyIcon,
  EyeOffIcon,
  FitViewIcon,
  FolderPlusIcon,
  GroupIcon,
  IsolateIcon,
  LayersIcon,
  PlusIcon,
} from "./icons";

export interface ContextMenuState {
  x: number;
  y: number;
  targetIds: string[];
  label: string;
}

export function ViewerContextMenu(props: {
  state: ContextMenuState | null;
  sceneGraph: ViewerSceneGraph | null;
  onClose: () => void;
  onFrameIds: (ids: string[]) => void;
  onNotify?: (message: string) => void;
}) {
  if (!props.state || !props.sceneGraph) return null;
  return (
    <ViewerContextMenuBody
      key={`${props.state.x}:${props.state.y}:${props.state.targetIds.join(",")}`}
      state={props.state}
      sceneGraph={props.sceneGraph}
      onClose={props.onClose}
      onFrameIds={props.onFrameIds}
      onNotify={props.onNotify}
    />
  );
}

function ViewerContextMenuBody({
  state,
  onClose,
  onFrameIds,
  onNotify,
}: {
  state: ContextMenuState;
  sceneGraph: ViewerSceneGraph;
  onClose: () => void;
  onFrameIds: (ids: string[]) => void;
  onNotify?: (message: string) => void;
}) {
  const { messages } = useI18n();
  const menuRef = useRef<HTMLDivElement>(null);
  const [creatingLayer, setCreatingLayer] = useState(false);
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [newName, setNewName] = useState("");

  const orgDoc = useOrganizationStore((s) => s.doc);
  const createLayer = useOrganizationStore((s) => s.createLayer);
  const assignOccurrencesToLayer = useOrganizationStore((s) => s.assignOccurrencesToLayer);
  const createGroup = useOrganizationStore((s) => s.createGroup);
  const addOccurrencesToGroup = useOrganizationStore((s) => s.addOccurrencesToGroup);
  const removeOccurrencesFromGroup = useOrganizationStore((s) => s.removeOccurrencesFromGroup);

  const hideIds = useViewerStore((s) => s.hideIds);
  const isolateIds = useViewerStore((s) => s.isolateIds);
  const showAll = useViewerStore((s) => s.showAll);
  const clearSelection = useViewerStore((s) => s.clearSelection);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    }
    function onPointerDown(event: PointerEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointerdown", onPointerDown, true);
    };
  }, [onClose]);

  const ids = state.targetIds;
  const hasTargets = ids.length > 0;
  const maxLeft = typeof window !== "undefined" ? Math.max(8, window.innerWidth - 264) : state.x;
  const maxTop = typeof window !== "undefined" ? Math.max(8, window.innerHeight - 360) : state.y;
  const left = Math.min(Math.max(8, state.x), maxLeft);
  const top = Math.min(Math.max(8, state.y), maxTop);

  const singleAssignedLayer =
    ids.length === 1 ? orgDoc.componentLayerAssignments[ids[0]] ?? null : null;

  function submitNewLayer() {
    const trimmed = newName.trim();
    if (!trimmed || !hasTargets) return;
    const created = createLayer({ name: trimmed, memberIds: ids });
    if (created) onNotify?.(`${messages.viewer.panels.userLayer}: ${trimmed} (${ids.length})`);
    onClose();
  }

  function submitNewGroup() {
    const trimmed = newName.trim();
    if (!trimmed || !hasTargets) return;
    createGroup({ name: trimmed, memberIds: ids });
    onNotify?.(`${messages.viewer.filters.fields.userGroup}: ${trimmed} (${ids.length})`);
    onClose();
  }

  return (
    <div
      ref={menuRef}
      className="gg-context-menu"
      role="menu"
      aria-label={messages.viewer.panels.organizeSelectionAria}
      style={{ left: `${left}px`, top: `${top}px` }}
    >
      <div className="gg-context-menu__header">
        <strong>{state.label}</strong>
        {ids.length > 1 && <span className="gg-badge gg-badge--accent gg-mono">{ids.length}</span>}
      </div>

      {hasTargets ? (
        <>
          <button
            type="button"
            role="menuitem"
            className="gg-context-menu__item"
            onClick={() => {
              onFrameIds(ids);
              onClose();
            }}
          >
            <FitViewIcon size={14} strokeWidth={1.75} aria-hidden="true" />
            <span>{copy.fit}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="gg-context-menu__item"
            onClick={() => {
              isolateIds(ids);
              onClose();
            }}
          >
            <IsolateIcon size={14} strokeWidth={1.75} aria-hidden="true" />
            <span>{copy.isolateSelected}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="gg-context-menu__item"
            onClick={() => {
              hideIds(ids);
              onClose();
            }}
          >
            <EyeOffIcon size={14} strokeWidth={1.75} aria-hidden="true" />
            <span>{copy.hideSelected}</span>
          </button>

          <div className="gg-context-menu__sep" role="separator" />
          <div className="gg-context-menu__section">
            <LayersIcon size={12} strokeWidth={1.75} aria-hidden="true" />
            <span>{messages.viewer.panels.userLayer}</span>
          </div>

          {orgDoc.userLayers.slice(0, 8).map((layer) => {
            const active = singleAssignedLayer === layer.id;
            return (
              <button
                key={layer.id}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                className="gg-context-menu__item"
                onClick={() => {
                  assignOccurrencesToLayer(ids, layer.id);
                  onNotify?.(`${messages.viewer.panels.userLayer}: ${layer.name}`);
                  onClose();
                }}
              >
                <span
                  className="gg-swatch"
                  style={{ backgroundColor: layer.color }}
                  aria-hidden="true"
                />
                <span className="gg-context-menu__grow">{layer.name}</span>
                {active && <span className="gg-badge gg-badge--accent">✓</span>}
              </button>
            );
          })}

          {ids.some((id) => Boolean(orgDoc.componentLayerAssignments[id])) && (
            <button
              type="button"
              role="menuitem"
              className="gg-context-menu__item"
              onClick={() => {
                assignOccurrencesToLayer(ids, null);
                onNotify?.(messages.viewer.panels.removeLayerAssignment);
                onClose();
              }}
            >
              <ClearSelectionIcon size={14} strokeWidth={1.75} aria-hidden="true" />
              <span>{messages.viewer.panels.removeLayerAssignment}</span>
            </button>
          )}

          {creatingLayer ? (
            <form
              className="gg-context-menu__form"
              onSubmit={(event) => {
                event.preventDefault();
                submitNewLayer();
              }}
            >
              <input
                type="text"
                className="gg-input"
                placeholder={`${messages.common.values.name}…`}
                value={newName}
                maxLength={80}
                autoFocus
                onChange={(event) => setNewName(event.currentTarget.value)}
              />
              <button type="submit" className="gg-btn gg-btn--primary gg-btn--xs" disabled={!newName.trim()}>
                {messages.common.actions.save}
              </button>
            </form>
          ) : (
            <button
              type="button"
              role="menuitem"
              className="gg-context-menu__item"
              onClick={() => {
                setCreatingGroup(false);
                setCreatingLayer(true);
                setNewName("");
              }}
            >
              <FolderPlusIcon size={14} strokeWidth={1.75} aria-hidden="true" />
              <span>{messages.viewer.panels.newLayerFromSelection}</span>
            </button>
          )}

          <div className="gg-context-menu__sep" role="separator" />
          <div className="gg-context-menu__section">
            <GroupIcon size={12} strokeWidth={1.75} aria-hidden="true" />
            <span>{messages.viewer.filters.fields.userGroup}</span>
          </div>

          {orgDoc.userGroups.slice(0, 8).map((group) => {
            const memberSet = new Set(group.memberIds);
            const allIn = ids.every((id) => memberSet.has(id));
            return (
              <button
                key={group.id}
                type="button"
                role="menuitemcheckbox"
                aria-checked={allIn}
                className="gg-context-menu__item"
                onClick={() => {
                  if (allIn) {
                    removeOccurrencesFromGroup(group.id, ids);
                    onNotify?.(`${messages.common.actions.delete}: ${group.name}`);
                  } else {
                    addOccurrencesToGroup(group.id, ids);
                    onNotify?.(`${messages.viewer.filters.fields.userGroup}: ${group.name}`);
                  }
                  onClose();
                }}
              >
                <span
                  className="gg-swatch"
                  style={{ backgroundColor: group.color }}
                  aria-hidden="true"
                />
                <span className="gg-context-menu__grow">{group.name}</span>
                {allIn && <span className="gg-badge gg-badge--accent">✓</span>}
              </button>
            );
          })}

          {creatingGroup ? (
            <form
              className="gg-context-menu__form"
              onSubmit={(event) => {
                event.preventDefault();
                submitNewGroup();
              }}
            >
              <input
                type="text"
                className="gg-input"
                placeholder={`${messages.common.values.name}…`}
                value={newName}
                maxLength={80}
                autoFocus
                onChange={(event) => setNewName(event.currentTarget.value)}
              />
              <button type="submit" className="gg-btn gg-btn--primary gg-btn--xs" disabled={!newName.trim()}>
                {messages.common.actions.save}
              </button>
            </form>
          ) : (
            <button
              type="button"
              role="menuitem"
              className="gg-context-menu__item"
              onClick={() => {
                setCreatingLayer(false);
                setCreatingGroup(true);
                setNewName("");
              }}
            >
              <PlusIcon size={14} strokeWidth={1.75} aria-hidden="true" />
              <span>{messages.viewer.panels.newGroupFromSelection}</span>
            </button>
          )}

          {ids.length === 1 && (
            <>
              <div className="gg-context-menu__sep" role="separator" />
              <button
                type="button"
                role="menuitem"
                className="gg-context-menu__item"
                onClick={() => {
                  void navigator.clipboard?.writeText(ids[0]).catch(() => undefined);
                  onNotify?.(`${messages.errors.ifc.copied} (${ids[0]})`);
                  onClose();
                }}
              >
                <CopyIcon size={14} strokeWidth={1.75} aria-hidden="true" />
                <span>{messages.common.actions.copy} ID</span>
              </button>
            </>
          )}
        </>
      ) : (
        <>
          <button
            type="button"
            role="menuitem"
            className="gg-context-menu__item"
            onClick={() => {
              onFrameIds([]);
              onClose();
            }}
          >
            <FitViewIcon size={14} strokeWidth={1.75} aria-hidden="true" />
            <span>{messages.navigation.camera.fitExtents}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="gg-context-menu__item"
            onClick={() => {
              showAll();
              onClose();
            }}
          >
            <LayersIcon size={14} strokeWidth={1.75} aria-hidden="true" />
            <span>{copy.showAll}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="gg-context-menu__item"
            onClick={() => {
              clearSelection();
              onClose();
            }}
          >
            <ClearSelectionIcon size={14} strokeWidth={1.75} aria-hidden="true" />
            <span>{copy.clearSelection}</span>
          </button>
        </>
      )}
    </div>
  );
}
