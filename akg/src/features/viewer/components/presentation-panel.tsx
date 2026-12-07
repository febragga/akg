"use client";

import { useEffect, useRef, useState } from "react";
import { create } from "zustand";
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Film,
  Maximize2,
  RefreshCw,
} from "lucide-react";
import { useI18n } from "../../../lib/akg/i18n/provider";
import type { ImportedScene } from "../../../lib/geogen/importers/akg-gltf";
import type { PresentationScene, SceneState } from "../state/editable-project";
import { useEditable } from "../state/editable-store";
import { applyScene, endPlayback, useToolkit } from "../state/toolkit-session";
import { captureScene, sceneFromView, toolkitViews } from "../state/toolkit-views";
import { EditableTransfer } from "./editable-transfer";
import { CloseIcon, EyeIcon, PauseIcon, PlayIcon, PlusIcon, TrashIcon } from "./icons";

const emptyScenes: PresentationScene[] = [];

interface PresentationUiState {
  selectedId: string;
  clean: boolean;
  playing: boolean;
  setSelectedId: (id: string) => void;
  setClean: (clean: boolean) => void;
  setPlaying: (playing: boolean) => void;
}

const usePresentationUi = create<PresentationUiState>((set) => ({
  selectedId: "",
  clean: false,
  playing: false,
  setSelectedId: (selectedId) => set({ selectedId }),
  setClean: (clean) => set({ clean }),
  setPlaying: (playing) => set({ playing }),
}));

function updateScenes(operations: (list: PresentationScene[]) => PresentationScene[]) {
  return useEditable.getState().change((project) => ({
    ...project,
    presentation: operations(project.presentation),
  }));
}

function patchScene(scene: PresentationScene, changes: Partial<PresentationScene>) {
  updateScenes((list) => list.map((item) => (item.id === scene.id ? { ...item, ...changes } : item)));
}

function moveScene(scene: PresentationScene, offset: number) {
  updateScenes((list) => {
    const from = list.indexOf(scene);
    const to = from + offset;
    if (from < 0 || to < 0 || to >= list.length) return list;
    const next = [...list];
    [next[from], next[to]] = [next[to], next[from]];
    return next;
  });
}

function startSceneShow(scene: PresentationScene, auto: boolean, clean: boolean) {
  if (applyScene(scene, clean)) {
    usePresentationUi.getState().setPlaying(auto);
  }
}

function SceneEditorForm({
  scene,
  index,
  total,
}: {
  scene: PresentationScene;
  index: number;
  total: number;
}) {
  const { messages, t } = useI18n();
  const pr = messages.navigation.presentation;
  const views = messages.navigation.views;
  const clean = usePresentationUi((s) => s.clean);
  const setSelectedId = usePresentationUi((s) => s.setSelectedId);
  const sceneProj = scene.state.pose.projection === "orthographic" ? views.orthographic : views.perspective;
  const activeCuts = scene.state.sections.views[0]?.planes.filter((p) => p.enabled).length ?? 0;

  return (
    <section className="akg-scene-detail" aria-label={t("navigation.presentation.scenePropsAria", { index: index + 1 })}>
      <div className="akg-scene-detail__head">
        <span className="akg-scene-index gg-mono gg-tabular">
          #{String(index + 1).padStart(2, "0")} / {String(total).padStart(2, "0")}
        </span>
        <div className="akg-scene-detail__chips">
          <span className="akg-prov-chip">{sceneProj}</span>
          {activeCuts > 0 && <span className="akg-prov-chip">{t("navigation.presentation.cutsCount", { count: activeCuts })}</span>}
          {scene.state.markupIds.length > 0 && (
            <span className="akg-prov-chip">{t("navigation.presentation.markupsCount", { count: scene.state.markupIds.length })}</span>
          )}
        </div>
      </div>

      <form
        className="akg-scene-form"
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const nextTitle = String(data.get("title") ?? "").trim();
          const duration = Number(data.get("duration"));
          if (nextTitle && Number.isFinite(duration)) {
            patchScene(scene, {
              title: nextTitle,
              description: String(data.get("description") ?? ""),
              duration: Math.min(300, Math.max(1, duration)),
              transition: data.get("transition") === "smooth" ? "smooth" : "cut",
            });
          }
        }}
      >
        <label className="akg-field">
          <span>{pr.sceneTitle}</span>
          <input name="title" required maxLength={120} defaultValue={scene.title} />
        </label>

        <label className="akg-field">
          <span>{pr.sceneDescription}</span>
          <textarea
            name="description"
            rows={2}
            maxLength={4000}
            defaultValue={scene.description}
            placeholder={pr.sceneDescriptionPlaceholder}
          />
        </label>

        <div className="akg-scene-form__row">
          <label className="akg-field">
            <span>{pr.durationSec}</span>
            <input
              type="number"
              name="duration"
              required
              min={1}
              max={300}
              step={0.1}
              defaultValue={scene.duration}
            />
          </label>
          <label className="akg-field">
            <span>{pr.transition}</span>
            <select aria-label={pr.transition} name="transition" defaultValue={scene.transition}>
              <option value="cut">{pr.transitionCut}</option>
              <option value="smooth">{pr.transitionSmooth}</option>
            </select>
          </label>
        </div>

        <button type="submit" className="gg-btn gg-btn--primary gg-btn--xs">
          {pr.saveScene}
        </button>
      </form>

      <div className="akg-scene-detail__actions">
        <button
          type="button"
          className="gg-btn gg-btn--secondary gg-btn--xs"
          onClick={() => startSceneShow(scene, false, clean)}
        >
          <EyeIcon size={12} strokeWidth={1.8} aria-hidden="true" />
          <span>{pr.previewScene}</span>
        </button>
        <button
          type="button"
          className="gg-btn gg-btn--secondary gg-btn--xs"
          onClick={() => {
            const state = captureScene();
            if (state) patchScene(scene, { state });
          }}
        >
          <RefreshCw size={12} strokeWidth={1.8} aria-hidden="true" />
          <span>{pr.updateFromView}</span>
        </button>
        <button
          type="button"
          className="gg-btn gg-btn--secondary gg-btn--xs"
          onClick={() => {
            const duplicate: PresentationScene = {
              ...scene,
              id: crypto.randomUUID(),
              title: scene.title.slice(0, 110) + pr.copySuffix,
            };
            if (updateScenes((list) => [...list, duplicate])) {
              setSelectedId(duplicate.id);
            }
          }}
        >
          <Copy size={12} strokeWidth={1.8} aria-hidden="true" />
          <span>{pr.duplicateScene}</span>
        </button>
        <button
          type="button"
          className="gg-btn gg-btn--ghost gg-btn--xs akg-btn-danger"
          onClick={() => {
            updateScenes((list) => list.filter((item) => item.id !== scene.id));
            setSelectedId("");
          }}
        >
          <TrashIcon size={12} strokeWidth={1.8} aria-hidden="true" />
          <span>{pr.deleteScene}</span>
        </button>
      </div>
    </section>
  );
}

export function PresentationSceneInspector() {
  const { messages, t } = useI18n();
  const pr = messages.navigation.presentation;
  const scenes = useEditable((state) => state.project?.presentation ?? emptyScenes);
  const title = useEditable((state) => state.project?.presentationTitle ?? "");
  const issue = useEditable((state) => state.issue);
  const selectedId = usePresentationUi((s) => s.selectedId);

  const chosenIndex = scenes.findIndex((s) => s.id === selectedId);
  const activeIndex = chosenIndex >= 0 ? chosenIndex : scenes.length > 0 ? 0 : -1;
  const active = activeIndex >= 0 ? scenes[activeIndex] : undefined;

  return (
    <section className="akg-inspector-pane akg-toolkit-panel" aria-label={pr.editorAria}>
      <div className="akg-inspector-section">
        <div className="akg-inspector-head">
          <h2>{pr.title}</h2>
          <span className="akg-meta-mono gg-mono gg-tabular">{t("navigation.presentation.sceneCount", { count: scenes.length })}</span>
        </div>

        <form
          className="akg-measure-card__rename"
          onSubmit={(event) => {
            event.preventDefault();
            const nextName = String(new FormData(event.currentTarget).get("name") ?? "").trim();
            if (nextName) {
              useEditable.getState().change((project) => ({ ...project, presentationTitle: nextName }));
            }
          }}
        >
          <input
            name="name"
            aria-label={pr.nameLabel}
            defaultValue={title}
            required
            maxLength={120}
          />
          <button type="submit" className="gg-btn gg-btn--secondary gg-btn--xs">
            {pr.saveName}
          </button>
        </form>
        {issue && <p className="akg-inline-alert" role="status">{issue}</p>}
      </div>

      <div className="akg-inspector-section">
        {active ? (
          <SceneEditorForm
            key={active.id + ":" + active.title + ":" + active.duration + ":" + active.transition}
            scene={active}
            index={activeIndex}
            total={scenes.length}
          />
        ) : (
          <p className="akg-empty-hint">
            <Film size={13} strokeWidth={1.75} aria-hidden="true" />{" "}
            {pr.emptyHint}
          </p>
        )}
      </div>

      <div className="akg-inspector-footer">
        <EditableTransfer />
      </div>
    </section>
  );
}

export function PresentationStoryboard({ model }: { model: ImportedScene }) {
  const { messages, t } = useI18n();
  const pr = messages.navigation.presentation;
  const viewsMsg = messages.navigation.views;
  const scenes = useEditable((state) => state.project?.presentation ?? emptyScenes);
  const selectedId = usePresentationUi((s) => s.selectedId);
  const setSelectedId = usePresentationUi((s) => s.setSelectedId);
  const clean = usePresentationUi((s) => s.clean);
  const setClean = usePresentationUi((s) => s.setClean);

  const views = toolkitViews(model);
  const active = scenes.find((s) => s.id === selectedId) ?? scenes[0];
  const activeIndex = active ? scenes.indexOf(active) : -1;

  function addScene(state: SceneState | null, name: string) {
    if (!state) return;
    const scene: PresentationScene = {
      id: crypto.randomUUID(),
      title: name.slice(0, 120),
      description: "",
      duration: 5,
      transition: "cut",
      state,
    };
    if (updateScenes((list) => [...list, scene])) {
      setSelectedId(scene.id);
    }
  }

  return (
    <section className="akg-storyboard akg-toolkit-panel" aria-label={pr.storyboardAria}>
      <div className="akg-storyboard__bar">
        <div className="akg-storyboard__controls">
          <button
            type="button"
            className="gg-btn gg-btn--secondary gg-btn--xs"
            onClick={() => addScene(captureScene(), t("navigation.presentation.defaultSceneName", { index: scenes.length + 1 }))}
          >
            <PlusIcon size={13} strokeWidth={1.85} aria-hidden="true" />
            <span>{pr.createFromView}</span>
          </button>

          <label className="akg-storyboard__view-add">
            <span className="visually-hidden">{pr.addView}</span>
            <select
              aria-label={pr.addView}
              value=""
              onChange={(event) => {
                const view = views.find((item) => item.id === event.currentTarget.value);
                if (view) addScene(sceneFromView(model, view), view.name);
              }}
            >
              <option value="">{pr.addViewPlaceholder}</option>
              {views.map((view) => (
                <option key={view.id} value={view.id}>
                  {view.name}{view.imported ? pr.importedSuffix : ""}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="akg-storyboard__play">
          {active && scenes.length > 1 && (
            <div className="akg-storyboard__reorder" role="group" aria-label={pr.reorderAria}>
              <button
                type="button"
                className="gg-btn gg-btn--ghost gg-btn--xs"
                disabled={activeIndex <= 0}
                onClick={() => moveScene(active, -1)}
              >
                <ChevronLeft size={13} strokeWidth={1.9} aria-hidden="true" />
                <span>{pr.moveBefore}</span>
              </button>
              <button
                type="button"
                className="gg-btn gg-btn--ghost gg-btn--xs"
                disabled={activeIndex < 0 || activeIndex >= scenes.length - 1}
                onClick={() => moveScene(active, 1)}
              >
                <span>{pr.moveAfter}</span>
                <ChevronRight size={13} strokeWidth={1.9} aria-hidden="true" />
              </button>
            </div>
          )}

          <label className="akg-check-inline akg-check-inline--compact">
            <input
              type="checkbox"
              checked={clean}
              onChange={(event) => setClean(event.currentTarget.checked)}
            />
            <span>{pr.cleanMode}</span>
          </label>

          <button
            type="button"
            className="gg-btn gg-btn--primary gg-btn--xs"
            disabled={!scenes.length}
            onClick={() => scenes[0] && startSceneShow(scenes[0], true, clean)}
          >
            <PlayIcon size={13} strokeWidth={1.9} aria-hidden="true" />
            <span>{pr.play}</span>
          </button>
        </div>
      </div>

      {scenes.length > 0 && (
        <ol className="akg-storyboard__list" aria-label={pr.sequenceAria}>
          {scenes.map((scene, index) => {
            const isSelected = scene.id === active?.id;
            const projTag = scene.state.pose.projection === "orthographic" ? viewsMsg.orthoShort : viewsMsg.perspShort;
            const transTag = scene.transition === "smooth" ? pr.transitionSmooth : pr.transitionCutShort;
            return (
              <li key={scene.id} className={`akg-scene-card ${isSelected ? "akg-scene-card--active" : ""}`}>
                <button
                  type="button"
                  className="akg-scene-card__btn"
                  aria-pressed={isSelected}
                  onClick={() => setSelectedId(scene.id)}
                >
                  <span className="akg-scene-card__top gg-mono gg-tabular">
                    <span className="akg-scene-card__num">{String(index + 1).padStart(2, "0")}</span>
                    <span className="akg-scene-card__meta">
                      {projTag} · {scene.duration}s · {transTag}
                    </span>
                  </span>
                  <span className="akg-scene-card__title">{scene.title}</span>
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

export function PresentationPlaybackHud() {
  const { messages } = useI18n();
  const pr = messages.navigation.presentation;
  const playback = useToolkit((state) => state.playback);
  const scenes = useEditable((state) => state.project?.presentation ?? emptyScenes);
  const playing = usePresentationUi((s) => s.playing);
  const setPlaying = usePresentationUi((s) => s.setPlaying);
  const clean = usePresentationUi((s) => s.clean);
  const setClean = usePresentationUi((s) => s.setClean);

  const [idle, setIdle] = useState(false);
  const remaining = useRef<number | null>(null);
  const panel = useRef<HTMLElement>(null);

  const index = playback ? scenes.findIndex((scene) => scene.id === playback.scene.id) : -1;
  const showing = Boolean(playback);

  const show = (scene: PresentationScene, auto: boolean, nextClean = playback?.clean ?? clean) => {
    remaining.current = null;
    if (applyScene(scene, nextClean)) setPlaying(auto);
  };

  useEffect(() => {
    if (!playing || !playback) return;
    const duration = remaining.current ?? playback.scene.duration * 1000;
    const start = performance.now();
    const timeout = window.setTimeout(() => {
      const next = scenes[index + 1];
      remaining.current = null;
      if (next) applyScene(next, playback.clean);
      else setPlaying(false);
    }, duration);
    return () => {
      window.clearTimeout(timeout);
      if (useToolkit.getState().playback?.scene === playback.scene && performance.now() - start < duration) {
        remaining.current = Math.max(0, duration - (performance.now() - start));
      }
    };
  }, [index, playback, playing, scenes, setPlaying]);

  useEffect(() => {
    if (!showing) return;
    const button = panel.current?.querySelector<HTMLElement>("button");
    button?.focus({ preventScroll: true });
  }, [showing]);

  useEffect(() => {
    if (!playback) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setPlaying(false);
        endPlayback();
      } else if (event.key === "ArrowRight" && index >= 0 && index < scenes.length - 1) {
        remaining.current = null;
        if (applyScene(scenes[index + 1], playback.clean)) setPlaying(playing);
      } else if (event.key === "ArrowLeft" && index > 0) {
        remaining.current = null;
        if (applyScene(scenes[index - 1], playback.clean)) setPlaying(playing);
      } else if (event.key === " ") {
        event.preventDefault();
        setPlaying(!playing);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [playback, index, scenes, playing, setPlaying]);

  useEffect(() => {
    if (!playback || !playing) return;
    let timer = window.setTimeout(() => setIdle(true), 4000);
    const wake = () => {
      setIdle(false);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setIdle(true), 4000);
    };
    window.addEventListener("pointermove", wake, { passive: true });
    window.addEventListener("pointerdown", wake, { passive: true });
    window.addEventListener("keydown", wake);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pointermove", wake);
      window.removeEventListener("pointerdown", wake);
      window.removeEventListener("keydown", wake);
    };
  }, [playback, playing]);

  if (!playback) return null;

  const isIdle = playing && idle;
  const total = Math.max(scenes.length, 1);
  const displayIdx = Math.max(index, 0);
  const progressPct = ((displayIdx + 1) / total) * 100;

  return (
    <section
      ref={panel}
      className="akg-playback-hud akg-toolkit-panel"
      aria-label={pr.playbackAria}
      data-idle={isIdle || undefined}
      onPointerEnter={() => setIdle(false)}
    >
      <div className="akg-playback-hud__progress" aria-hidden="true">
        <span className="akg-playback-hud__fill" style={{ width: `${progressPct}%` }} />
      </div>

      <div className="akg-playback-hud__info">
        <span className="akg-playback-hud__counter gg-mono gg-tabular">
          {String(displayIdx + 1).padStart(2, "0")} / {String(total).padStart(2, "0")}
        </span>
        <div className="akg-playback-hud__titles">
          <h2>{playback.scene.title}</h2>
          {playback.scene.description && <p>{playback.scene.description}</p>}
        </div>
      </div>

      <div className="akg-playback-hud__controls">
        <button
          type="button"
          className="gg-btn gg-btn--ghost gg-btn--xs"
          disabled={index <= 0}
          onClick={() => show(scenes[index - 1], playing)}
        >
          <ChevronLeft size={14} strokeWidth={2} aria-hidden="true" />
          <span>{pr.previous}</span>
        </button>

        <button
          type="button"
          className="gg-btn gg-btn--primary gg-btn--xs"
          onClick={() => setPlaying(!playing)}
        >
          {playing ? (
            <>
              <PauseIcon size={13} strokeWidth={2} aria-hidden="true" />
              <span>{pr.pause}</span>
            </>
          ) : (
            <>
              <PlayIcon size={13} strokeWidth={2} aria-hidden="true" />
              <span>{pr.resume}</span>
            </>
          )}
        </button>

        <button
          type="button"
          className="gg-btn gg-btn--ghost gg-btn--xs"
          disabled={index < 0 || index >= scenes.length - 1}
          onClick={() => show(scenes[index + 1], playing)}
        >
          <span>{pr.next}</span>
          <ChevronRight size={14} strokeWidth={2} aria-hidden="true" />
        </button>

        {scenes.length > 1 && (
          <select
            className="akg-playback-hud__select"
            aria-label={pr.playingScene}
            value={playback.scene.id}
            onChange={(event) => {
              const next = scenes.find((scene) => scene.id === event.currentTarget.value);
              if (next) show(next, playing);
            }}
          >
            {scenes.map((scene, idx) => (
              <option key={scene.id} value={scene.id}>
                {String(idx + 1).padStart(2, "0")} · {scene.title}
              </option>
            ))}
          </select>
        )}

        <button
          type="button"
          className="gg-btn gg-btn--ghost gg-btn--xs"
          aria-pressed={playback.clean}
          title={pr.cleanToggleTitle}
          onClick={() => {
            const nextClean = !playback.clean;
            setClean(nextClean);
            applyScene(playback.scene, nextClean);
          }}
        >
          <Maximize2 size={13} strokeWidth={1.85} aria-hidden="true" />
          <span className="gg-hide-sm">{pr.cleanShort}</span>
        </button>

        <button
          type="button"
          className="gg-btn gg-btn--secondary gg-btn--xs"
          onClick={() => {
            setPlaying(false);
            endPlayback();
          }}
        >
          <CloseIcon size={13} strokeWidth={1.9} aria-hidden="true" />
          <span>{pr.exitPlayback}</span>
        </button>
      </div>
    </section>
  );
}

export function PresentationPanel({ model }: { model: ImportedScene }) {
  const playback = useToolkit((state) => state.playback);
  if (playback) return <PresentationPlaybackHud />;
  return <PresentationStoryboard model={model} />;
}
