"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Footprints,
  LogOut,
  MousePointerClick,
  RotateCcw,
  Save,
  SlidersHorizontal,
} from "lucide-react";
import type { ImportedScene } from "../../../lib/geogen/importers/akg-gltf";
import { walkPose, type WalkSettings } from "../../../lib/akg/interaction/walk";
import { useInspection } from "../state/inspection-store";
import { usePresentation } from "../state/presentation-store";
import { WalkCollision } from "../scene/walk-collision";
import { useViewerStore } from "../state/viewer-store";
import { useOrganizationStore } from "../state/organization-store";
import { endWalk, useToolkit } from "../state/toolkit-session";
import { saveToolkitView, toolkitViews } from "../state/toolkit-views";
import { CloseIcon } from "./icons";

const directions = { w: "Avançar", a: "Esquerda", s: "Recuar", d: "Direita", q: "Descer", e: "Subir" };
type Direction = keyof typeof directions;
const neutral = { right: 0, forward: 0, vertical: 0 };

export function startWalk(model: ImportedScene) {
  const view = usePresentation.getState();
  const prior = view.access?.pose(view.active);
  if (!prior) return;
  const span = model.model.bounds.getSize(model.model.bounds.min.clone()).length();
  const settings: WalkSettings = {
    speed: Math.max(span / 4, 0.00001),
    eyeHeight: Math.max(span / 10, 0.00001),
    sensitivity: 1,
    fov: 60,
  };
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
  const [locked, setLocked] = useState(false);
  const [touchDevice, setTouchDevice] = useState(false);
  const active = Boolean(session);
  const collision = useMemo(() => new WalkCollision(model), [model]);
  const contact = useSyncExternalStore(collision.subscribe, collision.snapshot, collision.snapshot);
  const grounded = contact.mode === "grounded";
  const [scaleFactor, setScaleFactor] = useState("1");
  const contactText = { supported: "Piso OK", falling: "Em queda", blocked: "Obstáculo",
    invalid: "Posição inválida", unknown: "Piso desconhecido" };


  useEffect(() => {
    if (typeof window === "undefined") return;
    const mqCoarse = window.matchMedia("(pointer: coarse)");
    const mqNoHover = window.matchMedia("(hover: none)");
    const sync = () => {
      setTouchDevice(mqCoarse.matches || mqNoHover.matches || (navigator.maxTouchPoints ?? 0) > 0);
    };
    sync();
    mqCoarse.addEventListener?.("change", sync);
    mqNoHover.addEventListener?.("change", sync);
    return () => {
      mqCoarse.removeEventListener?.("change", sync);
      mqNoHover.removeEventListener?.("change", sync);
    };
  }, []);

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

    function change(seconds: number, lookX = 0, lookY = 0, direction?: Direction) {
      const walk = useToolkit.getState().walk;
      if (!walk || walk.placing) return;
      const access = usePresentation.getState().access;
      const pose = access?.pose(walk.slot);
      if (!pose) return;
      const down = (key: string) => Number(direction ? direction === key : keys.has(key) || buttons.has(key));
      const next = collision.move(
        pose,
        {
          right: down("d") - down("a"),
          forward: down("w") - down("s"),
          vertical: down("e") - down("q"),
          fast: keys.has("shift"),
          lookX,
          lookY,
        },
        seconds
      );
      access?.applySlot(walk.slot, next);
    }

    function tick(now: number) {
      frame = 0;
      if (!collision.airborne && ![...keys].some((key) => Object.hasOwn(directions, key)) && !buttons.size) {
        time = 0;
        return;
      }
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
    function keyStep(event: Event) { change(0.05, 0, 0, (event as CustomEvent<Direction>).detail); schedule(); }
    function keyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey) return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.matches("input, select, textarea") ||
          target.isContentEditable ||
          target.closest("[role=dialog]"))
      ) {
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        if (document.pointerLockElement === root) document.exitPointerLock();
        else endWalk();
        return;
      }
      const key = event.key.toLowerCase();
      if (key === "g" && !event.repeat && collision.snapshot().scale !== null) {
        event.preventDefault();
        if (collision.snapshot().mode === "free") void collision.prepare();
        else collision.free();
        return;
      }
      if (!Object.hasOwn(directions, key) && key !== "shift") return;
      if ((key === "q" || key === "e") && collision.snapshot().mode === "grounded") { event.preventDefault(); return; }
      event.preventDefault();
      keys.add(key);
      schedule();
    }
    function keyUp(event: KeyboardEvent) {
      keys.delete(event.key.toLowerCase());
    }
    function reset() {
      keys.clear();
      buttons.clear();
      drag = null;
      time = 0;
      cancelAnimationFrame(frame);
      frame = 0;
      collision.resetTiming();
    }
    function visibility() { if (document.hidden) reset(); else if (collision.airborne) schedule(); }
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
    function up(event: PointerEvent) {
      if (drag?.id === event.pointerId) drag = null;
    }
    function onLockChange() {
      setLocked(document.pointerLockElement === root);
    }
    function onLockError() { setMessage("Captura do cursor indisponível. Continue arrastando para olhar."); }

    const stop = useToolkit.subscribe((state, prior) => {
      const walk = state.walk;
      if (!walk || (walk.entry === prior.walk?.entry && walk.settings === prior.walk?.settings)) return;
      const access = usePresentation.getState().access;
      const current = access?.pose(walk.slot);
      if (current && collision.snapshot().mode === "grounded") {
        if (walk.entry && walk.entry !== prior.walk?.entry) collision.place(current, walk.entry);
        else access?.applySlot(walk.slot, collision.move(current, neutral, 0));
        return;
      }
      if (current && collision.snapshot().mode === "free") {
        access?.applySlot(
          walk.slot,
          walkPose(
            current,
            walk.settings,
            neutral,
            0,
            walk.entry &&
              (walk.entry !== prior.walk?.entry || walk.settings.eyeHeight !== prior.walk?.settings.eyeHeight)
              ? walk.entry
              : undefined
          )
        );
      }
    });

    const stopVisibility = useViewerStore.subscribe((state, prior) => {
      if (state.sceneGraph !== model.sceneGraph || collision.snapshot().mode === "free") return;
      if (state.hiddenIds !== prior.hiddenIds || state.hiddenGroupKeys !== prior.hiddenGroupKeys ||
          state.isolatedIds !== prior.isolatedIds || state.filters !== prior.filters || state.bimAllowed !== prior.bimAllowed ||
          state.workspace !== prior.workspace) {
        reset();
        void collision.prepare(true);
      }
    });
    const stopOrganization = useOrganizationStore.subscribe((state, prior) => {
      if (state.doc !== prior.doc && collision.snapshot().mode !== "free") {
        reset();
        void collision.prepare(true);
      }
    });
    window.addEventListener("keydown", keyDown, true);
    window.addEventListener("keyup", keyUp);
    window.addEventListener("blur", reset);
    window.addEventListener("focus", visibility);
    document.addEventListener("visibilitychange", visibility);
    document.addEventListener("pointerlockchange", onLockChange);
    document.addEventListener("pointerlockerror", onLockError);
    root.addEventListener("pointerdown", down);
    root.addEventListener("pointermove", move);
    root.addEventListener("pointerup", up);
    root.addEventListener("pointercancel", up);
    root.addEventListener("lostpointercapture", up);
    controls.current?.addEventListener("akg-walk-step", step);
    controls.current?.addEventListener("akg-walk-key-step", keyStep);
    const panel = controls.current;
    root.focus({ preventScroll: true });
    return () => {
      reset();
      cancelAnimationFrame(frame);
      stop();
      stopVisibility();
      stopOrganization();
      collision.free();
      if (document.pointerLockElement === root) document.exitPointerLock();
      window.removeEventListener("keydown", keyDown, true);
      window.removeEventListener("keyup", keyUp);
      window.removeEventListener("blur", reset);
      window.removeEventListener("focus", visibility);
      document.removeEventListener("visibilitychange", visibility);
      document.removeEventListener("pointerlockchange", onLockChange);
      document.removeEventListener("pointerlockerror", onLockError);
      root.removeEventListener("pointerdown", down);
      root.removeEventListener("pointermove", move);
      root.removeEventListener("pointerup", up);
      root.removeEventListener("pointercancel", up);
      root.removeEventListener("lostpointercapture", up);
      panel?.removeEventListener("akg-walk-step", step);
      panel?.removeEventListener("akg-walk-key-step", keyStep);
    };
  }, [active, collision, model]);

  if (!session) return null;
  const settings = session.settings;
  const hasKnownUnit = Boolean(model.data.source.metersPerUnit);
  const unitSuffix = hasKnownUnit ? "m" : "u";
  const speedSuffix = hasKnownUnit ? "m/s" : "u/s";
  const partial = Boolean(model.sceneGraph.representationPartial || model.rhino?.partial);

  function adjust(key: keyof WalkSettings, value: number) {
    const walk = useToolkit.getState().walk;
    if (walk && Number.isFinite(value) && value > 0) {
      useToolkit.setState({ walk: { ...walk, settings: { ...walk.settings, [key]: value } } });
    }
  }
  function release(direction: Direction) {
    touch.current.delete(direction);
  }
  function press(direction: Direction, event: React.PointerEvent<HTMLButtonElement>) {
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* ignore synthetic pointer capture error */
    }
    touch.current.add(direction);
    controls.current?.dispatchEvent(new Event("akg-walk-step"));
  }
  function tap(direction: Direction, event: React.MouseEvent<HTMLButtonElement>) {
    if (event.detail !== 0) return;
    controls.current?.dispatchEvent(new CustomEvent("akg-walk-key-step", { detail: direction }));
  }

  const modes = (location: string) => <div className="akg-walk-mode" role="group" aria-label={"Modo de navegação · " + location}>
    <button type="button" aria-pressed={contact.mode === "free"} onClick={collision.free}>Livre</button>
    <button type="button" aria-pressed={grounded} disabled={!contact.scale || contact.mode === "preparing" || grounded}
      title={!contact.scale ? "Confirme a escala em Posição e ajustes" : undefined}
      onClick={() => void collision.prepare()}>No piso</button>
  </div>;

  return (
    <section
      ref={controls}
      className="akg-walk-hud akg-walk-panel akg-toolkit-panel"
      aria-label={grounded ? "Walk no piso" : "Walk livre"}
      data-picking={session.placing || undefined}
      data-locked={locked || undefined}
    >
      {/* Subtle center architectural reticle */}
      <div className="akg-walk-reticle" data-blocked={contact.contact === "blocked" || undefined} aria-hidden="true">
        <span className="akg-walk-reticle__h" />
        <span className="akg-walk-reticle__v" />
        <span className="akg-walk-reticle__dot" />
      </div>

      {/* Top-Left: Mode badge + telemetry */}
      <div className="akg-walk-hud__top-left">
        <div className="akg-walk-badge">
          <Footprints size={14} strokeWidth={1.85} aria-hidden="true" />
          <h2 className="akg-walk-badge__title">{grounded ? "Walk no piso" : "Walk livre"}</h2>
          {modes("HUD")}
          {contact.contact && <span role="status" className="akg-walk-badge__contact" data-contact={contact.contact}>
            {contactText[contact.contact]}
          </span>}
          <span className="akg-walk-badge__sep" aria-hidden="true" />
          <span
            className="akg-walk-badge__readout gg-mono gg-tabular"
            title="Altura do olhar · Velocidade · Campo de visão"
          >
            H {Number(settings.eyeHeight.toPrecision(3))} {unitSuffix} ·{" "}
            {Number(settings.speed.toPrecision(3))} {speedSuffix} · {Math.round(settings.fov)}°
          </span>
          {partial && (
            <span
              className="akg-walk-badge__warn"
              title="Modelo parcial. A geometria ausente é desconhecida."
            >
              Parcial
            </span>
          )}
        </div>

        {session.placing && (
          <div className="akg-walk-prompt" role="status">
            <Crosshair size={13} strokeWidth={1.85} aria-hidden="true" />
            <span>{grounded ? "Indique uma superfície de piso." : "Toque ou clique na geometria para posicionar a câmera à altura configurada."}</span>
            <button
              type="button"
              className="gg-btn gg-btn--ghost gg-btn--xs"
              onClick={() => useToolkit.setState({ walk: { ...session, placing: false } })}
            >
              Cancelar
            </button>
          </div>
        )}

        {partial && (
          <p className="akg-walk-notice" role="status">
            Modelo parcial. A geometria ausente é desconhecida. Use Restaurar vista anterior para retornar.
          </p>
        )}

        {contact.mode === "preparing" && <p className="akg-walk-notice" role="status">Preparando colisões…</p>}
        {grounded && <p className="akg-walk-notice">Os cortes visuais mantêm as barreiras físicas.</p>}
        {grounded && (contact.contact === "invalid" || contact.contact === "unknown") &&
          <button type="button" className="gg-btn gg-btn--secondary gg-btn--xs" onClick={collision.recover}>Recuperar posição</button>}
        {contact.message && <p role="status" className="akg-walk-notice">{contact.message}</p>}

        {message && (
          <p className="akg-walk-notice" role="status">
            <span>{message}</span>
            <button
              type="button"
              className="gg-btn gg-btn--ghost gg-btn--icon-sm"
              aria-label="Dispensar aviso"
              onClick={() => setMessage("")}
            >
              <CloseIcon size={12} strokeWidth={1.8} aria-hidden="true" />
            </button>
          </p>
        )}
      </div>

      {/* Top-Right: Settings popover + Exit controls + Save View */}
      <div className="akg-walk-hud__top-right">
        <div className="akg-walk-bar">
          <details className="akg-walk-settings">
            <summary className="akg-walk-settings__trigger">
              <SlidersHorizontal size={13} strokeWidth={1.8} aria-hidden="true" />
              <span>Posição e ajustes</span>
            </summary>
            <div className="akg-walk-settings__popover">
              {modes("Configurações")}
              <div className="akg-walk-settings__group">
                <label className="akg-field">
                  <span>Vista inicial</span>
                  <select
                    aria-label="Vista inicial"
                    value=""
                    onChange={(event) => {
                      const selected = toolkitViews(model).find((view) => view.id === event.currentTarget.value);
                      if (selected && grounded) {
                        collision.place(selected.pose);
                      } else if (selected && contact.mode === "free") {
                        usePresentation.getState().access?.applySlot(
                          session.slot,
                          walkPose(selected.pose, settings, neutral, 0)
                        );
                      }
                    }}
                  >
                    <option value="">Escolher vista</option>
                    {toolkitViews(model).map((view) => (
                      <option key={view.id} value={view.id}>
                        {view.name}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="akg-walk-settings__btns">
                  <button
                    type="button"
                    className="gg-btn gg-btn--secondary gg-btn--xs"
                    aria-pressed={session.placing}
                    onClick={() => useToolkit.setState({ walk: { ...session, placing: !session.placing } })}
                  >
                    <Crosshair size={13} strokeWidth={1.8} aria-hidden="true" />
                    <span>{session.placing ? "Cancelar ponto inicial" : "Escolher ponto inicial"}</span>
                  </button>
                  <button
                    type="button"
                    className="gg-btn gg-btn--secondary gg-btn--xs"
                    aria-pressed={locked}
                    onClick={async () => {
                      const canvas = controls.current?.closest(".gg-viewport")?.querySelector("canvas");
                      try {
                        if (!canvas?.requestPointerLock) throw new Error();
                        if (document.pointerLockElement === canvas) document.exitPointerLock();
                        else await canvas.requestPointerLock();
                      } catch {
                        setMessage("Captura do cursor indisponível. Continue arrastando para olhar.");
                      }
                    }}
                  >
                    <MousePointerClick size={13} strokeWidth={1.8} aria-hidden="true" />
                    <span>{locked ? "Liberar cursor" : "Capturar cursor"}</span>
                  </button>
                </div>

                {contact.mode === "free" && <>
                  {hasKnownUnit && <button type="button" className="gg-btn gg-btn--secondary gg-btn--xs"
                    onClick={() => collision.scale(1)}>Usar escala arquitetônica 1:1 (1,65 m · 1,5 m/s)</button>}
                  <div className="akg-walk-settings__btns">
                    <label className="akg-field">Fator da escala de navegação
                      <input type="number" min={0.01} max={2.5} step="any" value={scaleFactor}
                        onChange={(event) => setScaleFactor(event.currentTarget.value)} />
                    </label>
                    <button type="button" className="gg-btn gg-btn--secondary gg-btn--xs" onClick={() => collision.scale(Number(scaleFactor))}>
                      Confirmar escala do modelo
                    </button>
                  </div>
                  {contact.scale !== null && <span role="status">Escala de navegação confirmada × {contact.scale}</span>}
                </>}
              </div>

              <div className="akg-walk-sliders">
                {(
                  [
                    ["speed", hasKnownUnit ? "Velocidade (m/s)" : "Velocidade (unidades/s)"],
                    ["eyeHeight", hasKnownUnit ? "Altura no ponto inicial (m)" : "Altura no ponto inicial (unidades)"],
                    ["sensitivity", "Sensibilidade"],
                    ["fov", "Campo de visão (°)"],
                  ] as const
                ).map(([field, label]) => (
                  <label key={field} className="akg-field">
                    <span>{label}</span>
                    <input
                      type="number"
                      value={Number(settings[field].toPrecision(4))}
                      min={field === "fov" ? 20 : 0.00001}
                      max={field === "fov" ? 120 : undefined}
                      step="any"
                      onChange={(event) => {
                        const value = event.currentTarget.valueAsNumber;
                        if (field === "eyeHeight" && grounded) collision.setBody({ eyeHeight: value });
                        else if (field !== "fov" || (value >= 20 && value <= 120)) adjust(field, value);
                      }}
                    />
                  </label>
                ))}
              </div>
              {grounded && <fieldset className="akg-walk-body">
                <legend>Corpo e piso</legend>
                <div className="akg-walk-sliders">
                  {([["height", "Altura total (m)"], ["radius", "Raio do corpo (m)"], ["stepHeight", "Degrau máximo (m)"],
                    ["maxSlope", "Rampa máxima (°)"], ["skin", "Margem de contato (m)"], ["gravity", "Gravidade (m/s²)"]] as const)
                    .map(([key, label]) => <label className="akg-field" key={key}>{label}
                      <input type="number" min={0} step="any" value={Number(contact.body[key].toPrecision(4))}
                        onChange={(event) => collision.setBody({ [key]: event.currentTarget.valueAsNumber })} />
                    </label>)}
                </div>
                <label><input type="checkbox" checked={contact.body.gravityEnabled}
                  onChange={(event) => collision.setBody({ gravityEnabled: event.currentTarget.checked })} /> Gravidade ativa</label>
                <button type="button" className="gg-btn gg-btn--secondary gg-btn--xs" onClick={collision.recover}>Voltar ao ponto inicial</button>
              </fieldset>}
              <p className="akg-precision-limitation">
                O modo livre começa com ajustes proporcionais ao modelo. Use 1:1 quando a escala arquitetônica estiver confirmada.
              </p>
            </div>
          </details>

          <button
            type="button"
            className="gg-btn gg-btn--secondary gg-btn--xs"
            onClick={() => endWalk(false)}
          >
            <LogOut size={13} strokeWidth={1.8} aria-hidden="true" />
            <span>Manter posição e sair</span>
          </button>

          <button
            type="button"
            className="gg-btn gg-btn--primary gg-btn--xs"
            onClick={() => endWalk(true)}
          >
            <RotateCcw size={13} strokeWidth={1.8} aria-hidden="true" />
            <span>Restaurar vista anterior</span>
          </button>
        </div>

        <form
          className="akg-walk-save-bar"
          onSubmit={(event) => {
            event.preventDefault();
            if (!name.trim()) return;
            if (saveToolkitView(model, name.trim())) endWalk(false);
            else setMessage("A vista local não pôde ser salva neste navegador.");
          }}
        >
          <input
            aria-label="Nome da vista"
            required
            maxLength={80}
            placeholder="Nome da vista…"
            value={name}
            onChange={(event) => setName(event.currentTarget.value)}
          />
          <button type="submit" className="gg-btn gg-btn--secondary gg-btn--xs">
            <Save size={13} strokeWidth={1.8} aria-hidden="true" />
            <span>Salvar vista e sair</span>
          </button>
        </form>
      </div>

      {/* Touch / Tablet Virtual D-Pad + Vertical Elevation (coarse pointer only) */}
      {touchDevice && (
        <div className="akg-walk-touch" role="group" aria-label="Controles táteis de deslocamento">
          <div className="akg-walk-dpad">
            <button
              type="button"
              className="akg-walk-dpad__btn akg-walk-dpad__btn--up"
              aria-label="Avançar"
              onPointerDown={(e) => press("w", e)}
              onPointerUp={() => release("w")}
              onPointerCancel={() => release("w")}
              onLostPointerCapture={() => release("w")}
              onClick={(e) => tap("w", e)}
            >
              <ArrowUp size={18} strokeWidth={2} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="akg-walk-dpad__btn akg-walk-dpad__btn--left"
              aria-label="Esquerda"
              onPointerDown={(e) => press("a", e)}
              onPointerUp={() => release("a")}
              onPointerCancel={() => release("a")}
              onLostPointerCapture={() => release("a")}
              onClick={(e) => tap("a", e)}
            >
              <ArrowLeft size={18} strokeWidth={2} aria-hidden="true" />
            </button>
            <span className="akg-walk-dpad__core" aria-hidden="true" />
            <button
              type="button"
              className="akg-walk-dpad__btn akg-walk-dpad__btn--right"
              aria-label="Direita"
              onPointerDown={(e) => press("d", e)}
              onPointerUp={() => release("d")}
              onPointerCancel={() => release("d")}
              onLostPointerCapture={() => release("d")}
              onClick={(e) => tap("d", e)}
            >
              <ArrowRight size={18} strokeWidth={2} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="akg-walk-dpad__btn akg-walk-dpad__btn--down"
              aria-label="Recuar"
              onPointerDown={(e) => press("s", e)}
              onPointerUp={() => release("s")}
              onPointerCancel={() => release("s")}
              onLostPointerCapture={() => release("s")}
              onClick={(e) => tap("s", e)}
            >
              <ArrowDown size={18} strokeWidth={2} aria-hidden="true" />
            </button>
          </div>

          {!grounded && <div className="akg-walk-elev" role="group" aria-label="Altura no Walk">
            <button
              type="button"
              className="akg-walk-elev__btn"
              aria-label="Subir"
              onPointerDown={(e) => press("e", e)}
              onPointerUp={() => release("e")}
              onPointerCancel={() => release("e")}
              onLostPointerCapture={() => release("e")}
              onClick={(e) => tap("e", e)}
            >
              <ChevronUp size={17} strokeWidth={2} aria-hidden="true" />
              <span>Subir</span>
            </button>
            <button
              type="button"
              className="akg-walk-elev__btn"
              aria-label="Descer"
              onPointerDown={(e) => press("q", e)}
              onPointerUp={() => release("q")}
              onPointerCancel={() => release("q")}
              onLostPointerCapture={() => release("q")}
              onClick={(e) => tap("q", e)}
            >
              <ChevronDown size={17} strokeWidth={2} aria-hidden="true" />
              <span>Descer</span>
            </button>
          </div>}
        </div>
      )}

      {/* Desktop keyboard hint strip (fine pointer only) */}
      {!touchDevice && (
        <div className="akg-walk-hints gg-mono" aria-hidden="true">
          <span><kbd>WASD</kbd> Mover</span>
          {!grounded && <span><kbd>Q</kbd>/<kbd>E</kbd> Altura</span>}
          <span><kbd>Shift</kbd> Acelerar</span>
          {contact.scale !== null && <span><kbd>G</kbd> Modo</span>}
          <span>Arraste Olhar</span>
          <span><kbd>Esc</kbd> Sair</span>
        </div>
      )}
    </section>
  );
}
