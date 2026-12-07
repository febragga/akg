"use client";

import { useState } from "react";
import { Crosshair, Ruler } from "lucide-react";
import { useI18n } from "../../../lib/akg/i18n/provider";
import type { ImportedScene } from "../../../lib/geogen/importers/akg-gltf";
import { formatMeasurement } from "../../../lib/geogen/inspection/measurements";
import { formatPrecision, type PrecisionUnit } from "../../../lib/akg/interaction/precision";

function formatDeltaXYZ(delta: readonly [number, number, number], unit: PrecisionUnit, decimals: number) {
  return delta
    .map((value) =>
      formatPrecision(
        {
          id: "",
          type: "point-point",
          references: [],
          points: [],
          vectors: [],
          value: Math.abs(value) < 1e-9 ? 0 : value,
          unit: "m",
          accuracy: "represented-geometry",
          provenance: [],
          status: "valid",
          warnings: [],
          overlay: [],
        },
        unit,
        decimals
      )
    )
    .join(" / ");
}
import { measurementAvailability } from "../scene/spatial-annotations";
import type { AdvancedMeasurement } from "../state/editable-project";
import { noMeasurements, useEditable } from "../state/editable-store";
import { useInspection } from "../state/inspection-store";
import { useInteraction } from "../state/interaction-store";
import { frameSpatialPoints } from "../state/toolkit-views";
import { precisionCopy } from "../v015-copy";
import { v06 } from "../v06-copy";
import { EditableTransfer } from "./editable-transfer";
import { EyeIcon, EyeOffIcon, TrashIcon } from "./icons";

function MeasurementRecordCard({
  record,
  loaded,
  decimals,
}: {
  record: AdvancedMeasurement;
  loaded: ImportedScene;
  decimals: number;
}) {
  const { messages, t } = useI18n();
  const insp = messages.geometry.precision.inspector;
  const actions = messages.common.actions;
  const [name, setName] = useState(record.name);
  const change = useEditable((s) => s.change);
  const availability = measurementAvailability(record, loaded.objectByComponentId);
  const { result } = record;
  const refCount = result.references.length;

  const poseLabel =
    availability === "ready"
      ? record.pose.kind === "posed"
        ? insp.poseActive
        : insp.poseRest
      : availability === "pose"
        ? insp.poseHistorical
        : insp.poseUnavailable;

  const poseTone =
    availability === "ready"
      ? "ready"
      : availability === "pose"
        ? "warn"
        : "muted";

  return (
    <li className={`akg-measure-card ${!record.visible ? "akg-measure-card--hidden" : ""}`}>
      <div className="akg-measure-card__head">
        <span className="akg-measure-card__type">{precisionCopy.types[result.type]}</span>
        <span className="akg-measure-card__value gg-mono gg-tabular">
          {formatPrecision(result, record.displayUnit, decimals)}
        </span>
      </div>

      <p className="akg-measure-card__summary gg-mono gg-tabular">
        {precisionCopy.types[result.type]} · {formatPrecision(result, record.displayUnit, decimals)} ·{" "}
        {precisionCopy.accuracy[result.accuracy]}
        {result.deltaXYZ ? ` · ΔXYZ ${formatDeltaXYZ(result.deltaXYZ, record.displayUnit, decimals)}` : ""}
      </p>

      <form
        className="akg-measure-card__rename"
        onSubmit={(event) => {
          event.preventDefault();
          const trimmed = name.trim();
          if (!trimmed) return;
          change((doc) => ({
            ...doc,
            measurements: doc.measurements.map((item) =>
              item.result.id === result.id ? { ...item, name: trimmed } : item
            ),
          }));
        }}
      >
        <input
          aria-label={v06.recordName}
          value={name}
          required
          maxLength={120}
          onChange={(event) => setName(event.currentTarget.value)}
        />
        <button type="submit" className="gg-btn gg-btn--secondary gg-btn--xs">
          {actions.rename}
        </button>
      </form>

      <div className="akg-measure-card__meta">
        <span className="akg-prov-chip">{precisionCopy.accuracy[result.accuracy]}</span>
        <span className={`akg-pose-chip akg-pose-chip--${poseTone}`}>{poseLabel}</span>
        <span className="akg-meta-mono gg-mono">{t("geometry.precision.inspector.refsCount", { count: refCount })}</span>
      </div>

      {result.warnings.length > 0 && (
        <p className="akg-precision-limitation">{result.warnings.join(" ")}</p>
      )}

      <div className="akg-measure-card__actions">
        <button
          type="button"
          className="gg-btn gg-btn--secondary gg-btn--xs"
          onClick={() =>
            change((doc) => ({
              ...doc,
              measurements: doc.measurements.map((item) =>
                item.result.id === result.id ? { ...item, visible: !item.visible } : item
              ),
            }))
          }
        >
          {record.visible ? <EyeOffIcon size={12} strokeWidth={1.8} aria-hidden="true" /> : <EyeIcon size={12} strokeWidth={1.8} aria-hidden="true" />}
          <span>{record.visible ? actions.hide : actions.show}</span>
        </button>
        <button
          type="button"
          className="gg-btn gg-btn--secondary gg-btn--xs"
          disabled={!result.points.length}
          onClick={() => frameSpatialPoints(result.points)}
        >
          <Crosshair size={12} strokeWidth={1.8} aria-hidden="true" />
          <span>{actions.locate}</span>
        </button>
        <button
          type="button"
          className="gg-btn gg-btn--ghost gg-btn--xs akg-btn-danger"
          onClick={() =>
            change((doc) => ({
              ...doc,
              measurements: doc.measurements.filter((item) => item.result.id !== result.id),
            }))
          }
        >
          <TrashIcon size={12} strokeWidth={1.8} aria-hidden="true" />
          <span>{actions.delete}</span>
        </button>
      </div>
    </li>
  );
}

export function MeasurementsInspector({
  loaded,
  onFit,
}: {
  loaded: ImportedScene;
  onFit: (ids: string[]) => void;
}) {
  const { messages, t } = useI18n();
  const insp = messages.geometry.precision.inspector;
  const actions = messages.common.actions;
  const advanced = useEditable((state) => state.project?.measurements ?? noMeasurements);
  const issue = useEditable((state) => state.issue);
  const decimals = useInteraction((state) => state.decimals);
  const inspection = useInspection();
  const conventional = inspection.doc?.measurements ?? [];
  const { displayUnit, scaleDenominator } = loaded.sceneGraph;

  return (
    <section className="akg-inspector-pane akg-toolkit-panel" aria-label={insp.regionAria}>
      <div className="akg-inspector-section">
        <div className="akg-inspector-head">
          <h2>{t("geometry.precision.inspector.heading", { count: advanced.length })}</h2>
        </div>
        {issue && <p className="akg-inline-alert" role="status">{issue}</p>}
        {advanced.length === 0 ? (
          <p className="akg-empty-hint">
            <Ruler size={13} strokeWidth={1.75} aria-hidden="true" /> {insp.empty}
          </p>
        ) : (
          <ul className="akg-measure-list">
            {advanced.map((record) => (
              <MeasurementRecordCard
                key={record.result.id + ":" + record.name}
                record={record}
                loaded={loaded}
                decimals={decimals}
              />
            ))}
          </ul>
        )}
      </div>

      {conventional.length > 0 && (
        <details className="akg-inspector-disclosure" open>
          <summary>{t("geometry.precision.inspector.conventionalHeading", { count: conventional.length })}</summary>
          <ul className="akg-measure-list">
            {conventional.map((record) => {
              const invalid = inspection.invalidIds.includes(record.id);
              const ids = [...new Set(record.anchors.map((a) => a.elementId))];
              return (
                <li key={record.id} className="akg-measure-card">
                  <div className="akg-measure-card__head">
                    <span className="akg-measure-card__type">
                      {record.name} · {record.pose === "rest" ? v06.rest : v06.current}
                    </span>
                    <span className="akg-measure-card__value gg-mono gg-tabular">
                      {invalid ? v06.availability : formatMeasurement(record.valueM, displayUnit)}
                    </span>
                  </div>
                  {record.pose === "rest" &&
                    record.kind === "distance" &&
                    scaleDenominator &&
                    loaded.sceneGraph.geometryKind === "physicalModel" && (
                      <p className="akg-precision-limitation">
                        {t("geometry.precision.inspector.scalePrefix", {
                          scale: scaleDenominator,
                          value: formatMeasurement(Number(record.valueM) * scaleDenominator, displayUnit),
                        })}
                      </p>
                    )}
                  <div className="akg-measure-card__actions">
                    <button
                      type="button"
                      className="gg-btn gg-btn--secondary gg-btn--xs"
                      disabled={invalid}
                      onClick={() => onFit(ids)}
                    >
                      <Crosshair size={12} strokeWidth={1.8} aria-hidden="true" />
                      <span>{actions.locate}</span>
                    </button>
                    <button
                      type="button"
                      className="gg-btn gg-btn--ghost gg-btn--xs akg-btn-danger"
                      onClick={() => inspection.remove(record.id)}
                    >
                      <TrashIcon size={12} strokeWidth={1.8} aria-hidden="true" />
                      <span>{actions.delete}</span>
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </details>
      )}

      <div className="akg-inspector-footer">
        <EditableTransfer />
      </div>
    </section>
  );
}
