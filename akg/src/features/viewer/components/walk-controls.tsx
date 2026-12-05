"use client";

import { useEffect, useRef, useState } from "react";
import type { ImportedScene } from "../../../lib/geogen/importers/akg-gltf";
import { walkPose, type WalkSettings } from "../../../lib/akg/interaction/walk";
import { useInspection } from "../state/inspection-store";
import { usePresentation } from "../state/presentation-store";
import { endWalk, useToolkit } from "../state/toolkit-session";
import { saveToolkitView, toolkitViews } from "../state/toolkit-views";

const directions = { w: "Avançar", a: "Esquerda", s: "Recuar", d: "Direita", q: "Descer", e: "Subir" };
type Direction = keyof typeof directions;
const neutral = { right: 0, forward: 0, vertical: 0 };

export function startWalk(model: ImportedScene) {
  const view = usePresentation.getState();
  const prior = view.access?.pose(view.active);
  if (!prior) return;
  const span = model.model.bounds.getSize(model.model.bounds.min.clone()).length();
  const settings = { speed: Math.max(span / 4, 0.00001), eyeHeight: Math.max(span / 10, 0.00001),
    sensitivity: 1, fov: 60 };
  useInspection.getState().setTool("walk");
  useToolkit.setState({ walk: { prior, slot: view.active, settings, entry: null, placing: false } });
  view.access?.applySlot(view.active, walkPose(prior, settings, neutral, 0));
}

export function WalkControls({ model }: { model: ImportedScene }) {
  const session = useToolkit((state) => state.walk);
  const controls = useRef<HTMLElement>(null);
  const held = useRef(new Set<string>());
  const touch = useRef(new Set<string>());
  const [name, setName] = useState("Vista Walk");
  const [message, setMessage] = useState("");
  const active = Boolean(session);

  useEffect(() => {
    if (!active) return;
    const canvas = controls.current?.closest(".gg-viewport")?.querySelector("canvas");
    if (!canvas) return;
    const root = canvas;
    const keys = held.current;
    const buttons = touch.current;
    let frame = 0;
    let time = 0;
    let drag: { id: number; x: number; y: number } | null = null;

    function change(seconds: number, lookX = 0, lookY = 0) {
      const walk = useToolkit.getState().walk;
      if (!walk || walk.placing) return;
      const access = usePresentation.getState().access;
      const pose = access?.pose(walk.slot);
      if (!pose) return;
      const down = (key: string) => Number(keys.has(key) || buttons.has(key));
      const next = walkPose(pose, walk.settings, {
        right: down("d") - down("a"), forward: down("w") - down("s"), vertical: down("e") - down("q"),
        fast: keys.has("shift"), lookX, lookY,
      }, seconds);
      access?.applySlot(walk.slot, next);
    }

    function tick(now: number) {
      frame = 0;
      if (![...keys].some((key) => key in directions) && !buttons.size) { time = 0; return; }
      change(time ? (now - time) / 1000 : 1 / 60);
      time = now;
      frame = requestAnimationFrame(tick);
    }

    function schedule() {
      if (!frame) frame = requestAnimationFrame(tick);
    }
    function step() {
      change(1 / 60);
      schedule();
    }
    function keyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.matches("input, select, textarea, button") || target.isContentEditable ||
        target.closest("[role=dialog]"))) return;
      const key = event.key.toLowerCase();
      if (!(key in directions) && key !== "shift") return;
      event.preventDefault();
      keys.add(key);
      schedule();
    }
    function keyUp(event: KeyboardEvent) { keys.delete(event.key.toLowerCase()); }
    function reset() { keys.clear(); buttons.clear(); drag = null; }
    function down(event: PointerEvent) {
      if (event.button !== 0 || useToolkit.getState().walk?.placing) return;
      root.setPointerCapture(event.pointerId);
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
    }
    function move(event: PointerEvent) {
      if (document.pointerLockElement === root) change(0, event.movementX, event.movementY);
      else if (drag?.id === event.pointerId) {
        change(0, event.clientX - drag.x, event.clientY - drag.y);
        drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
      }
    }
    function up(event: PointerEvent) { if (drag?.id === event.pointerId) drag = null; }

    const stop = useToolkit.subscribe((state, prior) => {
      const walk = state.walk;
      if (!walk || (walk.entry === prior.walk?.entry && walk.settings === prior.walk?.settings)) return;
      const access = usePresentation.getState().access;
      const current = access?.pose(walk.slot);
      if (current) access?.applySlot(walk.slot, walkPose(current, walk.settings, neutral, 0,
        walk.entry && (walk.entry !== prior.walk?.entry || walk.settings.eyeHeight !== prior.walk?.settings.eyeHeight) ? walk.entry : undefined));
    });
    window.addEventListener("keydown", keyDown, true);
    window.addEventListener("keyup", keyUp);
    window.addEventListener("blur", reset);
    root.addEventListener("pointerdown", down);
    root.addEventListener("pointermove", move);
    root.addEventListener("pointerup", up);
    root.addEventListener("pointercancel", up);
    root.addEventListener("lostpointercapture", up);
    controls.current?.addEventListener("akg-walk-step", step);
    const panel = controls.current;
    root.focus({ preventScroll: true });
    return () => {
      reset();
      cancelAnimationFrame(frame);
      stop();
      if (document.pointerLockElement === root) document.exitPointerLock();
      window.removeEventListener("keydown", keyDown, true);
      window.removeEventListener("keyup", keyUp);
      window.removeEventListener("blur", reset);
      root.removeEventListener("pointerdown", down);
      root.removeEventListener("pointermove", move);
      root.removeEventListener("pointerup", up);
      root.removeEventListener("pointercancel", up);
      root.removeEventListener("lostpointercapture", up);
      panel?.removeEventListener("akg-walk-step", step);
    };
  }, [active]);

  if (!session) return null;
  const settings = session.settings;
  function adjust(key: keyof WalkSettings, value: number) {
    const walk = useToolkit.getState().walk;
    if (walk && Number.isFinite(value) && value > 0) useToolkit.setState({ walk: { ...walk, settings: { ...walk.settings, [key]: value } } });
  }
  function release(direction: Direction) { touch.current.delete(direction); }

  return <section ref={controls} className="akg-toolkit-panel akg-walk-panel" aria-label="Walk livre">
    <header><h2>Walk livre</h2><button type="button" onClick={() => endWalk()}>Restaurar vista anterior</button></header>
    <p>W A S D para deslocar, Q E para baixar e subir. Arraste para olhar. Shift acelera.</p>
    {(model.sceneGraph.representationPartial || model.rhino?.partial) &&
      <p role="status">Modelo parcial. A geometria ausente é desconhecida. Use Restaurar vista anterior para retornar.</p>}
    <div className="akg-toolkit-actions">
      {(Object.entries(directions) as [Direction, string][]).map(([direction, label]) => <button type="button" key={direction}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          touch.current.add(direction);
          controls.current?.dispatchEvent(new Event("akg-walk-step"));
        }}
        onPointerUp={() => release(direction)} onPointerCancel={() => release(direction)} onLostPointerCapture={() => release(direction)}
        onClick={(event) => {
          if (event.detail !== 0) return;
          const walk = useToolkit.getState().walk;
          if (!walk || walk.placing) return;
          const camera = usePresentation.getState().access;
          const pose = camera?.pose(walk.slot);
          if (pose) camera?.applySlot(walk.slot, walkPose(pose, walk.settings, {
            right: Number(direction === "d") - Number(direction === "a"),
            forward: Number(direction === "w") - Number(direction === "s"),
            vertical: Number(direction === "e") - Number(direction === "q"),
          }, 0.05));
        }}>{label}</button>)}
    </div>
    <details>
      <summary>Posição e ajustes</summary>
      <div className="akg-toolkit-actions">
        <label>Vista inicial <select aria-label="Vista inicial" value="" onChange={(event) => {
          const selected = toolkitViews(model).find((view) => view.id === event.currentTarget.value);
          if (selected) usePresentation.getState().access?.applySlot(session.slot, walkPose(selected.pose, settings, neutral, 0));
        }}><option value="">Escolher vista</option>
          {toolkitViews(model).map((view) => <option key={view.id} value={view.id}>{view.name}</option>)}
        </select></label>
        <button type="button" aria-pressed={session.placing} onClick={() => useToolkit.setState({ walk: { ...session, placing: !session.placing } })}>
          {session.placing ? "Cancelar ponto inicial" : "Escolher ponto inicial"}
        </button>
        <button type="button" onClick={async () => {
          const canvas = controls.current?.closest(".gg-viewport")?.querySelector("canvas");
          try {
            if (!canvas?.requestPointerLock) throw new Error();
            await canvas.requestPointerLock();
          } catch { setMessage("Captura do cursor indisponível. Continue arrastando para olhar."); }
        }}>Capturar cursor</button>
      </div>
      <div className="akg-toolkit-actions">
        {model.data.source.metersPerUnit && <button type="button" onClick={() => {
          useToolkit.setState({ walk: { ...session, settings: { ...settings, speed: 1.5, eyeHeight: 1.65 } } });
        }}>Usar escala arquitetônica 1:1</button>}
        {([["speed", model.data.source.metersPerUnit ? "Velocidade (m/s)" : "Velocidade (unidades/s)"], ["eyeHeight", model.data.source.metersPerUnit ? "Altura no ponto inicial (m)" : "Altura no ponto inicial (unidades)"], ["sensitivity", "Sensibilidade"], ["fov", "Campo de visão (°)"]] as const)
          .map(([field, label]) => <label key={field}>{label} <input type="number" value={Number(settings[field].toPrecision(4))}
            min={field === "fov" ? 20 : 0.00001} max={field === "fov" ? 120 : undefined}
            step="any" onChange={(event) => {
              const value = event.currentTarget.valueAsNumber;
              if (field !== "fov" || (value >= 20 && value <= 120)) adjust(field, value);
            }} /></label>)}
      </div>
      <p>O modo livre começa com ajustes proporcionais ao modelo. Use 1:1 quando a escala arquitetônica estiver confirmada.</p>
    </details>
    {session.placing && <p role="status">Toque ou clique na geometria para posicionar a câmera à altura configurada.</p>}
    <form className="akg-toolkit-actions" onSubmit={(event) => {
      event.preventDefault();
      if (!name.trim()) return;
      if (saveToolkitView(model, name.trim())) endWalk(false);
      else setMessage("A vista local não pôde ser salva neste navegador.");
    }}>
      <label>Nome da vista <input required maxLength={80} value={name} onChange={(event) => setName(event.currentTarget.value)} /></label>
      <button type="submit">Salvar vista e sair</button>
      <button type="button" onClick={() => endWalk(false)}>Manter posição e sair</button>
    </form>
    {message && <p role="status">{message}</p>}
  </section>;
}
