"use client";

import { useEffect, useRef, useState } from "react";
import type { ImportedScene } from "../../../lib/geogen/importers/akg-gltf";
import type { PresentationScene, SceneState } from "../state/editable-project";
import { useEditable } from "../state/editable-store";
import { applyScene, endPlayback, useToolkit } from "../state/toolkit-session";
import { captureScene, sceneFromView, toolkitViews } from "../state/toolkit-views";
import { EditableTransfer } from "./editable-transfer";

const empty: PresentationScene[] = [];

export function PresentationPanel({ model }: { model: ImportedScene }) {
  const scenes = useEditable((state) => state.project?.presentation ?? empty);
  const title = useEditable((state) => state.project?.presentationTitle ?? "");
  const issue = useEditable((state) => state.issue);
  const playback = useToolkit((state) => state.playback);
  const showing = Boolean(playback);
  const [selected, setSelected] = useState("");
  const [playing, setPlaying] = useState(false);
  const [clean, setClean] = useState(false);
  const remaining = useRef<number | null>(null);
  const panel = useRef<HTMLElement>(null);
  const chosen = scenes.find((scene) => scene.id === selected);
  const index = playback ? scenes.findIndex((scene) => scene.id === playback.scene.id) : -1;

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
  }, [index, playback, playing, scenes]);

  useEffect(() => {
    if (!showing) return;
    const button = panel.current?.querySelector<HTMLElement>("button");
    button?.focus({ preventScroll: true });
  }, [showing]);

  function update(operations: (list: PresentationScene[]) => PresentationScene[]) {
    return useEditable.getState().change((project) => ({ ...project, presentation: operations(project.presentation) }));
  }

  function add(state: SceneState | null, name: string) {
    if (!state) return;
    const scene: PresentationScene = { id: crypto.randomUUID(), title: name.slice(0, 120), description: "", duration: 5, transition: "cut", state };
    if (update((list) => [...list, scene])) setSelected(scene.id);
  }

  function patch(scene: PresentationScene, changes: Partial<PresentationScene>) {
    update((list) => list.map((item) => item.id === scene.id ? { ...item, ...changes } : item));
  }

  function move(scene: PresentationScene, offset: number) {
    update((list) => {
      const from = list.indexOf(scene);
      const to = from + offset;
      if (from < 0 || to < 0 || to >= list.length) return list;
      const next = [...list];
      [next[from], next[to]] = [next[to], next[from]];
      return next;
    });
  }

  function show(scene: PresentationScene, auto: boolean) {
    remaining.current = null;
    if (applyScene(scene, clean)) setPlaying(auto);
  }

  if (playback) return <section ref={panel} className="akg-toolkit-panel akg-playback-panel" aria-label="Reprodução da apresentação">
    <header><h2>{playback.scene.title}</h2><button type="button" onClick={() => { setPlaying(false); endPlayback(); }}>Encerrar apresentação</button></header>
    {playback.scene.description && <p>{playback.scene.description}</p>}
    <div className="akg-toolkit-actions">
      <button type="button" disabled={index <= 0} onClick={() => show(scenes[index - 1], playing)}>Anterior</button>
      <button type="button" onClick={() => setPlaying(!playing)}>{playing ? "Pausar" : "Reproduzir"}</button>
      <button type="button" disabled={index >= scenes.length - 1} onClick={() => show(scenes[index + 1], playing)}>Próxima</button>
      <label>Cena em reprodução <select value={playback.scene.id} onChange={(event) => {
        const next = scenes.find((scene) => scene.id === event.currentTarget.value);
        if (next) show(next, playing);
      }}>{scenes.map((scene) => <option value={scene.id} key={scene.id}>{scene.title}</option>)}</select></label>
      <label><input type="checkbox" checked={clean} onChange={(event) => {
        setClean(event.currentTarget.checked);
        applyScene(playback.scene, event.currentTarget.checked);
      }} />Apresentação limpa</label>
    </div>
  </section>;

  const views = toolkitViews(model);
  return <section className="akg-toolkit-panel akg-presentation-panel" aria-label="Editor da apresentação">
    <header><h2>Apresentar</h2></header>
    <form className="akg-toolkit-actions" onSubmit={(event) => {
      event.preventDefault();
      const name = String(new FormData(event.currentTarget).get("name")).trim();
      if (name) useEditable.getState().change((project) => ({ ...project, presentationTitle: name }));
    }}>
      <label>Nome da apresentação <input name="name" defaultValue={title} required maxLength={120} /></label>
      <button type="submit">Salvar nome</button>
    </form>
    <div className="akg-toolkit-actions">
      <button type="button" onClick={() => add(captureScene(), "Cena " + (scenes.length + 1))}>Criar cena da vista atual</button>
      <label>Adicionar vista <select aria-label="Adicionar vista" value="" onChange={(event) => {
        const view = views.find((item) => item.id === event.currentTarget.value);
        if (view) add(sceneFromView(model, view), view.name);
      }}>
        <option value="">Escolher vista</option>
        {views.map((view) => <option key={view.id} value={view.id}>{view.name}{view.imported ? " · Importada" : ""}</option>)}
      </select></label>
      <button type="button" disabled={!scenes.length} onClick={() => show(scenes[0], true)}>Reproduzir apresentação</button>
      <label><input type="checkbox" checked={clean} onChange={(event) => setClean(event.currentTarget.checked)} />Apresentação limpa</label>
    </div>
    <ol className="akg-scene-list">{scenes.map((scene) =>
      <li key={scene.id}><button type="button" aria-pressed={scene.id === selected} onClick={() => setSelected(scene.id)}>
        {scene.title} · {scene.duration} s
      </button></li>)}</ol>
    {!scenes.length && <p>Crie uma cena da vista atual ou escolha uma vista salva ou importada.</p>}
    {chosen && <form key={chosen.id} onSubmit={(event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      const title = String(data.get("title")).trim();
      if (title) patch(chosen, { title, description: String(data.get("description")), duration: Number(data.get("duration")),
        transition: data.get("transition") === "smooth" ? "smooth" : "cut" });
    }}>
      <label>Título da cena <input name="title" required maxLength={120} defaultValue={chosen.title} /></label>
      <label>Descrição <textarea name="description" maxLength={4000} defaultValue={chosen.description} /></label>
      <div className="akg-toolkit-actions">
        <label>Duração (s) <input type="number" name="duration" required min={1} max={300} step={0.1} defaultValue={chosen.duration} /></label>
        <label>Transição <select aria-label="Transição" name="transition" defaultValue={chosen.transition}>
          <option value="cut">Instantânea</option><option value="smooth">Suave</option>
        </select></label>
        <button type="submit">Salvar cena</button>
        <button type="button" onClick={() => show(chosen, false)}>Visualizar cena</button>
        <button type="button" onClick={() => {
          const state = captureScene();
          if (state) patch(chosen, { state });
        }}>Atualizar da vista atual</button>
        <button type="button" disabled={scenes[0] === chosen} onClick={() => move(chosen, -1)}>Mover antes</button>
        <button type="button" disabled={scenes.at(-1) === chosen} onClick={() => move(chosen, 1)}>Mover depois</button>
        <button type="button" onClick={() => {
          const copy = { ...chosen, id: crypto.randomUUID(), title: (chosen.title.slice(0, 110) + " · Cópia") };
          if (update((list) => [...list, copy])) setSelected(copy.id);
        }}>Duplicar</button>
        <button type="button" onClick={() => update((list) => list.filter((scene) => scene !== chosen))}>Excluir cena</button>
      </div>
    </form>}
    <EditableTransfer />
    {issue && <p role="status">{issue}</p>}
  </section>;
}
