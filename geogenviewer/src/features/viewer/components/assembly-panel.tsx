"use client";

import { useEffect, useRef, useState } from "react";
import { Pause, Play, RotateCcw, SkipBack, SkipForward, Square } from "lucide-react";
import { motion } from "motion/react";
import { playbackTime } from "../../../lib/geogen/assembly/timeline";
import { useAssembly } from "../state/assembly-store";
import { playbackLabels, v05 } from "../v05-copy";
import { ActionTooltip } from "./ui-tooltip";
import { AssemblyEditor } from "./assembly-editor";
import { GG_PANEL_TRANSITION } from "./motion-shell";

const seconds = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 2 });

export function AssemblyPanel() {
  const timeline = useAssembly((state) => state.timeline);
  const playback = useAssembly((state) => state.playback);
  const stepIndex = useAssembly((state) => state.stepIndex);
  const source = useAssembly((state) => state.source);
  const sourceIssue = useAssembly((state) => state.sourceIssue);
  const ghost = useAssembly((state) => state.ghost);
  const solo = useAssembly((state) => state.solo);
  const [editing, setEditing] = useState(false);
  const slider = useRef<HTMLInputElement>(null);
  const timestamp = useRef<HTMLOutputElement>(null);
  const steps = useRef<HTMLOListElement>(null);
  const playing = playback.status === "playing";
  const effectiveStep = timeline.schedule[solo ?? stepIndex];

  useEffect(() => {
    function update() {
      const time = playbackTime(playback, timeline.total, performance.now());
      if (slider.current) slider.current.value = String(time);
      if (steps.current && effectiveStep) {
        const progress = (time - effectiveStep.start) / (effectiveStep.end - effectiveStep.start);
        steps.current.style.setProperty("--gg-step-progress", `${Math.min(1, Math.max(0, progress)) * 100}%`);
      }
      if (timestamp.current) timestamp.current.value = seconds.format(time) + " / " + seconds.format(timeline.total) + " s";
    }
    update();
    if (!playing) return;
    const timer = window.setInterval(update, 80);
    return () => window.clearInterval(timer);
  }, [effectiveStep, playback, playing, timeline]);

  function openEditor() {
    useAssembly.getState().pause();
    setEditing(true);
  }

  const controls = [
    { label: v05.prev, Icon: SkipBack, action: () => useAssembly.getState().advance(-1) },
    { label: playing ? v05.pause : v05.play, Icon: playing ? Pause : Play, action: () => {
      if (playing) useAssembly.getState().pause(); else useAssembly.getState().play();
    } },
    { label: v05.stop, Icon: Square, action: () => useAssembly.getState().stop() },
    { label: v05.restart, Icon: RotateCcw, action: () => useAssembly.getState().play(true) },
    { label: v05.next, Icon: SkipForward, action: () => useAssembly.getState().advance(1) },
  ];

  const activeStepNumber = (solo ?? stepIndex) + 1;

  return (
    <motion.section
      className="gg-assembly"
      aria-label={v05.sequence}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={GG_PANEL_TRANSITION}
    >
      <div className="gg-assembly__header">
        <div className="gg-assembly__status">
          <h2>{v05.sequence}</h2>
          {timeline.schedule.length > 0 && effectiveStep && (
            <span className="gg-assembly__step gg-mono">
              Etapa {activeStepNumber}/{timeline.schedule.length}
            </span>
          )}
          <span>{effectiveStep ? effectiveStep.step.title : playbackLabels[playback.status]}</span>
        </div>
        <button type="button" className="gg-btn gg-btn--secondary" onClick={openEditor} disabled={!source}>{v05.editor}</button>
      </div>
      {timeline.total > 0 ? (
        <>
          <ol className="gg-assembly__steps" aria-label={v05.sequence} ref={steps}>
            {timeline.schedule.map(({ step, start, end }, index) => {
              const active = index === (solo ?? stepIndex);
              const duration = end - start;
              return (
                <li key={step.id} style={{ flexGrow: duration }}>
                  <button
                    type="button"
                    aria-current={active ? "step" : undefined}
                    data-complete={index < stepIndex || undefined}
                    onClick={() => {
                      const actions = useAssembly.getState();
                      actions.pause();
                      actions.seek(start);
                    }}
                  >
                    <span className="gg-assembly__step-time gg-mono">
                      {String(index + 1).padStart(2, "0")}
                      <span>{seconds.format(start)} s</span>
                    </span>
                    <strong title={step.title}>{step.title}</strong>
                  </button>
                </li>
              );
            })}
          </ol>
          <div className="gg-assembly__timeline">
            <div className="gg-assembly__buttons" role="group" aria-label="Controles de reprodução">
              {controls.map(({ label, Icon, action }) => (
                <ActionTooltip key={label} label={label}>
                  <button type="button" className="gg-btn gg-btn--ghost gg-btn--icon" aria-label={label} onClick={action}><Icon size={16} /></button>
                </ActionTooltip>
              ))}
            </div>
            <input aria-label="Tempo da montagem" type="range" min="0" max={timeline.total} step="any" defaultValue={playback.seconds}
              ref={slider} onChange={(event) => {
                if (playing) useAssembly.getState().pause();
                useAssembly.getState().seek(Number(event.currentTarget.value));
              }} />
            <output aria-label="Progresso temporal" className="gg-mono" ref={timestamp} />
          </div>
          <div className="gg-assembly__options">
            <label>{v05.speed}
              <select value={playback.speed} onChange={(event) => useAssembly.getState().speed(Number(event.currentTarget.value))}>
                {[0.25, 0.5, 1, 1.5, 2, 4].map((value) => <option value={value} key={value}>{value}×</option>)}
              </select>
            </label>
            <label><input type="checkbox" checked={playback.loop} onChange={(event) => useAssembly.getState().loop(event.currentTarget.checked)} />{v05.loop}</label>
            <label><input type="checkbox" checked={ghost} onChange={(event) => useAssembly.setState({ ghost: event.currentTarget.checked })} />{v05.ghost}</label>
            {solo !== null && <button className="gg-btn gg-btn--ghost" onClick={() => useAssembly.getState().setSolo(null)} type="button">{v05.endPreview}</button>}
          </div>
        </>
      ) : <p className="gg-v05-hint">{sourceIssue ?? (source ? v05.noAssembly : v05.noManifest)}</p>}
      {editing && source && <AssemblyEditor onClose={() => setEditing(false)} />}
    </motion.section>
  );
}
