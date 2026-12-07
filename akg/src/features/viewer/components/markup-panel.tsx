"use client";

import { useState } from "react";
import { create } from "zustand";
import {
  ArrowUpRight,
  CornerDownRight,
  Crosshair,
  Diamond,
  MapPin,
  Move,
  Search,
} from "lucide-react";
import { LOCALE_META } from "../../../lib/akg/i18n/config";
import { useI18n } from "../../../lib/akg/i18n/provider";
import type { ImportedScene } from "../../../lib/geogen/importers/akg-gltf";
import { resolveSpatialReference } from "../../../lib/akg/spatial-reference";
import {
  markupColors,
  markupTypes,
  reviewStatuses,
  type Markup,
  type MarkupColor,
  type MarkupType,
  type ReviewStatus,
} from "../state/editable-project";
import { noMarkups, useEditable } from "../state/editable-store";
import { useInspection } from "../state/inspection-store";
import { frameSpatialPoints } from "../state/toolkit-views";
import { EditableTransfer } from "./editable-transfer";
import { CloseIcon, EyeIcon, EyeOffIcon, TrashIcon } from "./icons";

interface MarkupToolUiState {
  type: MarkupType;
  free: boolean;
  setType: (type: MarkupType) => void;
  setFree: (free: boolean) => void;
}

const useMarkupToolUi = create<MarkupToolUiState>((set) => ({
  type: "point",
  free: false,
  setType: (type) => set({ type }),
  setFree: (free) => set({ free }),
}));

function startPlacement(type: MarkupType, free: boolean, replace?: Markup) {
  useInspection.getState().setTool("markup");
  useEditable.setState({ draft: { type, anchors: [], free, replace } });
}

function cancelPlacement() {
  useEditable.setState({ draft: null });
  if (useInspection.getState().tool === "markup") {
    useInspection.getState().setTool("selection");
  }
}

function frameMarkup(markup: Markup, model: ImportedScene) {
  const scope = useEditable.getState().project?.scope;
  if (!scope) return;
  const points = markup.anchors
    .map((anchor) => resolveSpatialReference(anchor, scope, model.objectByComponentId))
    .filter((entry) => entry.status === "ready")
    .map((entry) => entry.point.toArray() as [number, number, number]);
  if (points.length) frameSpatialPoints(points);
}

function TypeIcon({ type, size = 13 }: { type: MarkupType; size?: number }) {
  if (type === "leader") return <CornerDownRight size={size} strokeWidth={1.8} aria-hidden="true" />;
  if (type === "arrow") return <ArrowUpRight size={size} strokeWidth={1.8} aria-hidden="true" />;
  if (type === "review") return <Diamond size={size} strokeWidth={1.8} aria-hidden="true" />;
  return <MapPin size={size} strokeWidth={1.8} aria-hidden="true" />;
}

export function MarkupCreationBar({ onClose }: { onClose: () => void }) {
  const { messages } = useI18n();
  const mk = messages.viewer.markup;
  const type = useMarkupToolUi((s) => s.type);
  const free = useMarkupToolUi((s) => s.free);
  const setType = useMarkupToolUi((s) => s.setType);
  const setFree = useMarkupToolUi((s) => s.setFree);
  const draft = useEditable((s) => s.draft);

  const placementHint = draft
    ? draft.free
      ? mk.hintFree
      : draft.anchors.length
        ? mk.hintSecond
        : mk.hintGeometry
    : null;

  return (
    <div className="akg-markup-bar" role="toolbar" aria-label={mk.barAria}>
      <div className="akg-markup-bar__types" role="group" aria-label={mk.typeGroupAria}>
        {markupTypes.map((key) => (
          <button
            key={key}
            type="button"
            className="akg-seg-btn"
            aria-pressed={type === key}
            onClick={() => {
              setType(key);
              if (draft) startPlacement(key, free, draft.replace);
            }}
          >
            <TypeIcon type={key} size={13} />
            <span>{mk.shortTypes[key]}</span>
          </button>
        ))}
      </div>

      <span className="akg-markup-bar__sep" aria-hidden="true" />

      <button
        type="button"
        className="akg-osnap-btn"
        aria-pressed={free}
        title={mk.freeAnchorTitle}
        onClick={() => {
          const next = !free;
          setFree(next);
          if (draft) useEditable.setState({ draft: { ...draft, free: next } });
        }}
      >
        <span>{mk.freeAnchor}</span>
      </button>

      {draft ? (
        <>
          <span className="akg-markup-bar__hint" role="status">
            {placementHint}
          </span>
          <button type="button" className="gg-btn gg-btn--ghost gg-btn--xs" onClick={cancelPlacement}>
            {messages.common.actions.cancel}
          </button>
        </>
      ) : (
        <button
          type="button"
          className="gg-btn gg-btn--primary gg-btn--xs"
          onClick={() => startPlacement(type, free)}
        >
          <Crosshair size={13} strokeWidth={1.8} aria-hidden="true" />
          <span>{mk.placeShort}</span>
        </button>
      )}

      <button
        type="button"
        className="gg-btn gg-btn--ghost gg-btn--icon-sm"
        aria-label={mk.exitMarkup}
        onClick={onClose}
      >
        <CloseIcon size={14} strokeWidth={1.8} aria-hidden="true" />
      </button>
    </div>
  );
}

function MarkupEditor({
  markup,
  index,
  model,
  free,
  onClearSelection,
}: {
  markup: Markup;
  index: number;
  model: ImportedScene;
  free: boolean;
  onClearSelection: () => void;
}) {
  const { messages, t } = useI18n();
  const mk = messages.viewer.markup;
  const actions = messages.common.actions;
  const [title, setTitle] = useState(markup.title);
  const [description, setDescription] = useState(markup.description);
  const [status, setStatus] = useState<ReviewStatus>(markup.status);
  const [color, setColor] = useState<MarkupColor>(markup.color);
  const change = useEditable((state) => state.change);

  const patch = (update: Partial<Markup>) =>
    change((doc) => ({
      ...doc,
      markups: doc.markups.map((item) =>
        item.id === markup.id ? { ...item, ...update, updatedAt: new Date().toISOString() } : item
      ),
    }));

  return (
    <section className="akg-markup-detail" aria-label={t("viewer.markup.detailAria", { index })}>
      <div className="akg-markup-detail__head">
        <div className="akg-markup-detail__title-row">
          <span className="akg-markup-pin-badge gg-mono" style={{ background: color }}>
            {index}
          </span>
          <span className="akg-markup-detail__kind">{mk.types[markup.type]}</span>
          <span className={`akg-review-badge akg-review-badge--${markup.status}`}>
            {mk.statuses[markup.status]}
          </span>
        </div>
        <button
          type="button"
          className="gg-btn gg-btn--ghost gg-btn--icon-sm"
          aria-label={mk.closeDetailAria}
          onClick={onClearSelection}
        >
          <CloseIcon size={13} strokeWidth={1.8} aria-hidden="true" />
        </button>
      </div>

      <form
        className="akg-markup-form"
        onSubmit={(event) => {
          event.preventDefault();
          patch({ title: title.trim() || markup.title, description, status, color });
        }}
      >
        <label className="akg-field">
          <span>{mk.titleLabel}</span>
          <input
            value={title}
            maxLength={120}
            required
            onChange={(event) => setTitle(event.currentTarget.value)}
          />
        </label>

        <label className="akg-field">
          <span>{mk.descriptionLabel}</span>
          <textarea
            rows={2}
            value={description}
            maxLength={4000}
            placeholder={mk.descriptionPlaceholder}
            onChange={(event) => setDescription(event.currentTarget.value)}
          />
        </label>

        <div className="akg-markup-form__row">
          <label className="akg-field">
            <span>{mk.statusLabel}</span>
            <select
              aria-label={mk.statusLabel}
              value={status}
              onChange={(event) => {
                const next = event.currentTarget.value as ReviewStatus;
                setStatus(next);
                patch({ status: next });
              }}
            >
              {reviewStatuses.map((key) => (
                <option key={key} value={key}>
                  {mk.statuses[key]}
                </option>
              ))}
            </select>
          </label>

          <div className="akg-field">
            <span>{mk.colorLabel}</span>
            <div className="akg-swatch-row" role="group" aria-label={mk.colorGroupAria}>
              {markupColors.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  className="akg-swatch"
                  style={{ background: hex }}
                  aria-label={mk.colors[hex]}
                  title={mk.colors[hex]}
                  aria-pressed={color === hex}
                  onClick={() => {
                    setColor(hex);
                    patch({ color: hex });
                  }}
                />
              ))}
            </div>
          </div>
        </div>

        <button type="submit" className="gg-btn gg-btn--primary gg-btn--xs">
          {mk.saveBtn}
        </button>
      </form>

      <div className="akg-markup-detail__actions">
        <button
          type="button"
          className="gg-btn gg-btn--secondary gg-btn--xs"
          onClick={() => frameMarkup(markup, model)}
        >
          <Crosshair size={12} strokeWidth={1.8} aria-hidden="true" />
          <span>{mk.frameShort}</span>
        </button>
        <button
          type="button"
          className="gg-btn gg-btn--secondary gg-btn--xs"
          onClick={() => patch({ visible: !markup.visible })}
        >
          {markup.visible ? (
            <EyeOffIcon size={12} strokeWidth={1.8} aria-hidden="true" />
          ) : (
            <EyeIcon size={12} strokeWidth={1.8} aria-hidden="true" />
          )}
          <span>{markup.visible ? actions.hide : actions.show}</span>
        </button>
        <button
          type="button"
          className="gg-btn gg-btn--secondary gg-btn--xs"
          onClick={() => startPlacement(markup.type, free, markup)}
        >
          <Move size={12} strokeWidth={1.8} aria-hidden="true" />
          <span>{mk.reposition}</span>
        </button>
        <button
          type="button"
          className="gg-btn gg-btn--ghost gg-btn--xs akg-btn-danger"
          onClick={() => {
            change((doc) => ({
              ...doc,
              markups: doc.markups.filter((item) => item.id !== markup.id),
            }));
            useEditable.setState({ selected: null });
          }}
        >
          <TrashIcon size={12} strokeWidth={1.8} aria-hidden="true" />
          <span>{actions.remove}</span>
        </button>
      </div>
    </section>
  );
}

export function MarkupPanel({ model, close }: { model: ImportedScene; close: () => void }) {
  const { locale, messages, t } = useI18n();
  const mk = messages.viewer.markup;
  const actions = messages.common.actions;
  const bcp47 = LOCALE_META[locale].bcp47;

  const markups = useEditable((state) => state.project?.markups ?? noMarkups);
  const previous = useEditable((state) => state.previous);
  const selected = useEditable((state) => state.selected);
  const draft = useEditable((state) => state.draft);
  const issue = useEditable((state) => state.issue);
  const type = useMarkupToolUi((s) => s.type);
  const free = useMarkupToolUi((s) => s.free);
  const setType = useMarkupToolUi((s) => s.setType);
  const setFree = useMarkupToolUi((s) => s.setFree);

  const [filter, setFilter] = useState<"all" | ReviewStatus | "hidden">("all");
  const [query, setQuery] = useState("");

  const activeIndex = markups.findIndex((item) => item.id === selected);
  const active = activeIndex >= 0 ? markups[activeIndex] : undefined;

  const filtered = markups.filter((item) => {
    if (filter === "hidden" && item.visible) return false;
    if (filter !== "all" && filter !== "hidden" && item.status !== filter) return false;
    if (query.trim()) {
      const q = query.trim().toLocaleLowerCase(bcp47);
      return (item.title + " " + item.description + " " + mk.statuses[item.status])
        .toLocaleLowerCase(bcp47)
        .includes(q);
    }
    return true;
  });

  const change = useEditable((state) => state.change);

  return (
    <section className="akg-inspector-pane akg-toolkit-panel" aria-label={mk.regionAria}>
      <div className="akg-inspector-section akg-inspector-section--create">
        <div className="akg-inspector-head">
          <h2>{mk.newHeading}</h2>
          <button type="button" className="gg-btn gg-btn--ghost gg-btn--xs" onClick={close}>
            {actions.close}
          </button>
        </div>

        <div className="akg-markup-create-grid">
          <label className="akg-field">
            <span>{mk.typeLabel}</span>
            <select
              aria-label={mk.typeLabel}
              value={type}
              onChange={(event) => setType(event.currentTarget.value as MarkupType)}
            >
              {markupTypes.map((key) => (
                <option key={key} value={key}>
                  {mk.types[key]}
                </option>
              ))}
            </select>
          </label>
          <label className="akg-check-inline">
            <input
              type="checkbox"
              checked={free}
              onChange={(event) => {
                const value = event.currentTarget.checked;
                setFree(value);
                if (draft) useEditable.setState({ draft: { ...draft, free: value } });
              }}
            />
            <span>{mk.freeAnchor}</span>
          </label>
        </div>

        <div className="akg-toolkit-actions">
          <button
            type="button"
            className="gg-btn gg-btn--primary gg-btn--xs"
            disabled={Boolean(draft)}
            onClick={() => startPlacement(type, free)}
          >
            <Crosshair size={13} strokeWidth={1.8} aria-hidden="true" />
            <span>{mk.placeBtn}</span>
          </button>
          {draft && (
            <button type="button" className="gg-btn gg-btn--ghost gg-btn--xs" onClick={cancelPlacement}>
              {mk.cancelPlacement}
            </button>
          )}
        </div>

        {draft && (
          <p className="akg-inline-hint" role="status">
            {draft.free
              ? mk.panelHintFree
              : draft.anchors.length
                ? mk.panelHintSecond
                : mk.panelHintGeometry}
          </p>
        )}
        {issue && (
          <p className="akg-inline-alert" role="status">
            {issue}
          </p>
        )}
      </div>

      <div className="akg-inspector-section">
        <div className="akg-inspector-head">
          <h3>{t("viewer.markup.recordsHeading", { count: markups.length })}</h3>
        </div>

        {markups.length > 0 && (
          <>
            <div className="akg-search-box">
              <Search size={13} strokeWidth={1.75} className="akg-search-box__icon" aria-hidden="true" />
              <input
                type="search"
                aria-label={mk.searchAria}
                placeholder={mk.searchPlaceholder}
                value={query}
                onChange={(event) => setQuery(event.currentTarget.value)}
              />
            </div>

            <div className="akg-filter-pills" role="group" aria-label={mk.statusFilterAria}>
              {(
                [
                  ["all", mk.filterAll],
                  ["open", mk.statuses.open],
                  ["review", mk.filterReviewShort],
                  ["resolved", mk.statuses.resolved],
                  ["hidden", mk.filterHidden],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className="akg-filter-pill"
                  aria-pressed={filter === key}
                  onClick={() => setFilter(key)}
                >
                  {label}
                </button>
              ))}
            </div>
          </>
        )}

        {markups.length === 0 ? (
          <p className="akg-empty-hint">{mk.emptyHint}</p>
        ) : filtered.length === 0 ? (
          <p className="akg-empty-hint">{mk.noMatch}</p>
        ) : (
          <ul className="akg-markup-list">
            {filtered.map((item) => {
              const displayIdx = markups.indexOf(item) + 1;
              const isSelected = item.id === selected;
              return (
                <li
                  key={item.id}
                  className={`akg-markup-item ${isSelected ? "akg-markup-item--selected" : ""}`}
                >
                  <button
                    type="button"
                    className="akg-markup-item__main"
                    aria-pressed={isSelected}
                    onClick={() => {
                      useEditable.setState({ selected: isSelected ? null : item.id });
                      if (!isSelected) frameMarkup(item, model);
                    }}
                  >
                    <span
                      className="akg-markup-pin-badge gg-mono"
                      style={{ background: item.color, opacity: item.visible ? 1 : 0.45 }}
                    >
                      {displayIdx}
                    </span>
                    <span className="akg-markup-item__body">
                      <span className="akg-markup-item__title">{item.title}</span>
                      <span className="akg-markup-item__meta">
                        <TypeIcon type={item.type} size={11} />
                        <span>{mk.shortTypes[item.type]}</span>
                        <span className={`akg-review-badge akg-review-badge--${item.status}`}>
                          {mk.statuses[item.status]}
                        </span>
                        {!item.visible && <span className="akg-muted-tag">{mk.hiddenTag}</span>}
                      </span>
                    </span>
                  </button>
                  <div className="akg-markup-item__quick">
                    <button
                      type="button"
                      className="gg-btn gg-btn--ghost gg-btn--icon-sm"
                      aria-label={`${mk.frameShort} #${displayIdx}`}
                      title={mk.frameTooltip}
                      onClick={() => {
                        useEditable.setState({ selected: item.id });
                        frameMarkup(item, model);
                      }}
                    >
                      <Crosshair size={13} strokeWidth={1.75} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="gg-btn gg-btn--ghost gg-btn--icon-sm"
                      aria-label={`${item.visible ? actions.hide : actions.show} #${displayIdx}`}
                      title={item.visible ? actions.hide : actions.show}
                      onClick={() =>
                        change((doc) => ({
                          ...doc,
                          markups: doc.markups.map((m) =>
                            m.id === item.id
                              ? { ...m, visible: !m.visible, updatedAt: new Date().toISOString() }
                              : m
                          ),
                        }))
                      }
                    >
                      {item.visible ? (
                        <EyeIcon size={13} strokeWidth={1.75} aria-hidden="true" />
                      ) : (
                        <EyeOffIcon size={13} strokeWidth={1.75} aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {active && (
        <MarkupEditor
          key={active.id}
          markup={active}
          index={activeIndex + 1}
          model={model}
          free={free}
          onClearSelection={() => useEditable.setState({ selected: null })}
        />
      )}

      {previous.length > 0 && (
        <details className="akg-inspector-disclosure">
          <summary>{t("viewer.markup.previousRevision", { count: previous.length })}</summary>
          <ul className="akg-markup-list">
            {previous.map((item) => (
              <li key={item.id} className="akg-markup-item">
                <button
                  type="button"
                  className="akg-markup-item__main"
                  onClick={() => startPlacement(item.type, free, item)}
                >
                  <span className="akg-markup-item__title">{item.title}</span>
                  <span className="akg-markup-item__meta">{mk.reassociate}</span>
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}

      <div className="akg-inspector-footer">
        <EditableTransfer />
      </div>
    </section>
  );
}
