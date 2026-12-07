"use client";

import { createLiveLocaleProxy, getLocale, getMessages } from "../../../lib/akg/i18n/index";
import { useI18n } from "../../../lib/akg/i18n/provider";
import type { ModelCapabilities } from "../../../lib/akg/model";
import type { EffectiveProfile, PerformanceProfile } from "../../../lib/akg/performance";
import type { ImportedScene } from "../../../lib/geogen/importers/akg-gltf";
import { copy } from "../copy";
import { useViewerStore } from "../state/viewer-store";
import { downloadFile } from "./download-file";

export const performanceProfiles: Record<PerformanceProfile, string> = createLiveLocaleProxy(
  () => getMessages(getLocale()).geometry.diagnostics.profiles
);

const CAPABILITY_KEYS: (keyof ModelCapabilities)[] = [
  "geometry",
  "curves",
  "points",
  "materials",
  "textures",
  "instances",
  "hierarchy",
  "layers",
  "objectMetadata",
  "semanticEntities",
  "relationships",
  "spatialHierarchy",
  "bimClassification",
  "propertySets",
  "quantitySets",
  "measurement",
  "sectioning",
  "assembly",
  "revisionComparison",
  "fabrication",
  "cost",
  "catalog",
  "documentation",
];

function RhinoDiagnostics({ model }: { model: ImportedScene }) {
  const { messages, t, format } = useI18n();
  const diag = messages.geometry.diagnostics;
  const rhino = diag.rhino;
  const details = model.rhino;
  if (!details) return null;
  const elapsed = (value: number | undefined) =>
    value === undefined ? "—" : `${format.decimal(value, 1)} ms`;
  const metrics: [string, string][] = [
    ["3DM", String(details.version)],
    [messages.viewer.panels.sourceUnit, model.data.source.units ?? messages.common.values.unknown],
    [diag.renderableObjects, format.integer(details.objects)],
    [diag.entities, format.integer(model.complexity.entities)],
    [messages.ifc.diagnostics.metrics.rendered, format.integer(details.rendered)],
    [
      messages.ifc.diagnostics.metrics.withoutRep,
      format.integer(model.sceneGraph.componentOrder.length - details.rendered),
    ],
    [messages.viewer.panels.tabs.layers, format.integer(details.layers)],
    [messages.viewer.panels.tabs.groups, format.integer(details.groups)],
    [diag.capabilities.curves, format.integer(details.curves)],
    [diag.sourceMaterials, format.integer(model.complexity.materials)],
    [diag.textures, format.integer(model.complexity.textures)],
    [messages.documentation.quantities.blocks, format.integer(details.blocks)],
    [diag.capabilities.instances, format.integer(details.instances)],
    [messages.navigation.views.named, format.integer(model.data.namedViews?.length ?? 0)],
    ["WASM", elapsed(details.timings.wasm)],
    ["SHA-256", elapsed(details.timings.hash)],
    [diag.decoding, elapsed(details.timings.parsing)],
    [diag.validation, elapsed(details.timings.extraction)],
    [diag.normalization, elapsed(details.timings.normalization)],
    [messages.ifc.diagnostics.metrics.bufferTransfer, elapsed(details.timings.transfer)],
  ];
  return (
    <details>
      <summary>{copy.rhinoDiagnostics}</summary>
      <p>{details.partial ? copy.rhinoPartial : copy.rhinoComplete}</p>
      <dl className="gg-import-stats">
        {metrics.map(([label, value]) => (
          <div key={label} style={{ display: "contents" }}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {Boolean(details.issues.length) && (
        <details>
          <summary>{t("geometry.diagnostics.rhino.issuesSummary", { count: details.issues.length })}</summary>
          <ul>
            {details.issues.slice(0, 50).map((issue) => (
              <li key={issue.occurrenceId ?? issue.guid}>
                {issue.occurrenceId ? (
                  <button
                    type="button"
                    className="gg-mini-link-btn"
                    onClick={() => useViewerStore.getState().select(issue.occurrenceId!)}
                  >
                    {issue.name}
                  </button>
                ) : (
                  <strong>{issue.name}</strong>
                )}
                <div>
                  {issue.className}
                  {issue.layer ? " · " + issue.layer : ""}
                </div>
                <small className="gg-kv-value-wrap">
                  {issue.guid} · {rhino.reasons[issue.reason]}
                </small>
              </li>
            ))}
          </ul>
          {details.issues.length > 50 && <p>{rhino.issuesLimit}</p>}
        </details>
      )}
      {model.data.documentProperties?.map(
        (set) =>
          Boolean(set.properties.length) && (
            <details key={set.name}>
              <summary>{set.name}</summary>
              <dl className="gg-import-stats">
                {set.properties.map((property, i) => (
                  <div key={i} style={{ display: "contents" }}>
                    <dt>{property.name}</dt>
                    <dd className="gg-kv-value-wrap">{String(property.value)}</dd>
                  </div>
                ))}
              </dl>
            </details>
          )
      )}
      <button
        type="button"
        className="gg-btn gg-btn--secondary"
        onClick={() => {
          const result = {
            source: model.data.source,
            capabilities: model.capabilities,
            complexity: model.complexity,
            ...details,
            issues: details.issues.map((issue) => ({
              ...issue,
              detail: rhino.reasons[issue.reason],
            })),
          };
          downloadFile(
            new Blob([JSON.stringify(result, null, 2)], { type: "application/json" }),
            "diagnostico-3dm.json"
          );
        }}
      >
        {copy.rhinoDownload}
      </button>
    </details>
  );
}

function IfcDiagnostics({ model }: { model: ImportedScene }) {
  const { messages, t, format } = useI18n();
  const d = messages.ifc.diagnostics;
  const m = d.metrics;
  const info = model.ifc;
  if (!info) return null;
  const { index, expressToComponent } = info;
  const { source } = model.data;
  const metrics: [string, string][] = [
    [m.schema, info.schema],
    [m.authoringApp, source.application ?? "—"],
    [m.linearUnit, source.units ?? messages.common.values.unknown],
    [m.stepEntities, format.integer(info.sourceEntities)],
    [m.ifcProducts, format.integer(info.products)],
    [m.rendered, format.integer(info.rendered)],
    [m.withoutRep, format.integer(info.withoutRepresentation)],
    [m.spatial, format.integer(info.spatial)],
    [m.relationships, format.integer(info.relationships)],
    [m.propertySets, format.integer(info.sets)],
    [m.quantitySets, format.integer(info.quantities)],
    [m.bufferTransfer, format.bytes(info.transferBytes)],
    [m.semanticEstimate, format.bytes(info.semanticBytes)],
    [m.crs, source.crs ?? "—"],
  ];
  const failures = info.failedProducts.slice(0, 50);
  return (
    <details>
      <summary>{d.title}</summary>
      <p>{info.warnings.length ? d.partial : d.complete}</p>
      <dl className="gg-import-stats">
        {metrics.map(([label, value]) => (
          <div key={label} style={{ display: "contents" }}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {info.geo.length > 0 && (
        <details>
          <summary>{d.geoRef}</summary>
          <ul>
            {info.geo.map(({ expressId, className, name }) => (
              <li key={expressId}>
                {className} · {name} · #{expressId}
              </li>
            ))}
          </ul>
          <p>{d.geoRefNote}</p>
        </details>
      )}
      {failures.length > 0 && (
        <details>
          <summary>{t("ifc.diagnostics.failedGeometry", { count: info.failedProducts.length })}</summary>
          <ul>
            {failures.map((id) => {
              const entity = index.byId.get(id);
              const component = expressToComponent.get(id);
              return (
                <li key={id}>
                  {component ? (
                    <button
                      type="button"
                      className="gg-mini-link-btn"
                      onClick={() => useViewerStore.getState().select(component)}
                    >
                      {entity?.name ?? "#" + id}
                    </button>
                  ) : (
                    entity?.name ?? "#" + id
                  )}{" "}
                  · {entity?.className} · #{id}
                </li>
              );
            })}
          </ul>
        </details>
      )}
      <button
        type="button"
        className="gg-btn gg-btn--secondary"
        onClick={() => {
          const result = {
            source,
            capabilities: model.capabilities,
            complexity: model.complexity,
            schema: info.schema,
            counts: {
              sourceEntities: info.sourceEntities,
              products: info.products,
              rendered: info.rendered,
              withoutRepresentation: info.withoutRepresentation,
              spatial: info.spatial,
              sets: info.sets,
              quantitySets: info.quantities,
              relationships: info.relationships,
            },
            geo: info.geo,
            units: info.units,
            failedProducts: info.failedProducts,
            warnings: info.warnings,
            title: info.title,
            views: info.views,
            transferBytes: info.transferBytes,
            semanticBytes: info.semanticBytes,
            timings: info.timings,
          };
          downloadFile(
            new Blob([JSON.stringify(result, null, 2)], { type: "application/json" }),
            "diagnostico-ifc.json"
          );
        }}
      >
        {d.exportJson}
      </button>
    </details>
  );
}

function SkpDiagnostics({ model }: { model: ImportedScene }) {
  const { messages } = useI18n();
  const skpMsg = messages.geometry.diagnostics.skp;
  const vals = messages.common.values;
  const info = model.skp!;
  const { summary } = info;
  const counts = {
    faces: summary.faces,
    edges: summary.edges,
    holes: summary.holes,
    definitions: info.definitionCount,
    occurrences: summary.occurrences,
    groups: info.groups,
    tags: info.tags.length,
    materials: info.materials.length,
    textures: info.textures.length,
    scenes: info.views.length,
    hiddenFaces: summary.hiddenFaces,
    auxiliary: summary.auxiliary,
    unrepresented: model.sceneGraph.componentOrder.filter(
      (id) => model.sceneGraph.components[id].representationMissing
    ).length,
    lostFaces: summary.lostFaces,
    unreadEntities: summary.unreadEntities,
  };
  const rows: [string, string][] = [
    ["Status", info.status === "partial" ? `${vals.experimental} · ${vals.partial}` : vals.experimental],
    ["Adapter", "OpenSKP 1.8.0"],
    ["SKP", summary.version],
    ["Container", summary.container],
    [messages.viewer.panels.sourceUnit, summary.documentUnits || vals.unknown],
    ["SHA-256", model.data.source.sha256 || vals.unavailable],
    ["Faces / edges / holes", [counts.faces, counts.edges, counts.holes].join(" / ")],
    [
      `${messages.documentation.quantities.blocks} / ${messages.documentation.quantities.occurrences} / ${messages.viewer.panels.tabs.groups}`,
      [counts.definitions, counts.occurrences, counts.groups].join(" / "),
    ],
    [
      `Tags / ${messages.geometry.diagnostics.sourceMaterials} / ${messages.geometry.diagnostics.textures}`,
      [counts.tags, counts.materials, counts.textures, counts.scenes].join(" / "),
    ],
    [
      "Hidden / aux / missing",
      [counts.hiddenFaces, counts.auxiliary, counts.unrepresented].join(" / "),
    ],
    ["Lost / unread", [counts.lostFaces, counts.unreadEntities].join(" / ")],
  ];
  function exportReport() {
    const { byComponent, ...diagnostics } = info;
    const result = {
      adapter: "OpenSKP 1.8.0",
      source: model.data.source,
      capabilities: model.capabilities,
      counts,
      complexity: model.complexity,
      bounds: model.data.bounds,
      diagnostics,
      representedComponents: byComponent.size,
    };
    downloadFile(
      new Blob([JSON.stringify(result, null, 2)], { type: "application/json" }),
      "diagnostico-skp.json"
    );
  }
  return (
    <details>
      <summary>{skpMsg.title}</summary>
      <dl className="gg-import-stats">
        {rows.map(([label, value]) => (
          <div key={label} style={{ display: "contents" }}>
            <dt>{label}</dt>
            <dd className="gg-kv-value-wrap">{value}</dd>
          </div>
        ))}
      </dl>
      <button type="button" className="gg-btn gg-btn--secondary" onClick={exportReport}>
        {skpMsg.exportDiagnostics}
      </button>
    </details>
  );
}

export function ImportDiagnostics({
  model,
  chosen,
  applied,
  largeModelReason,
}: {
  model: ImportedScene;
  chosen: PerformanceProfile;
  applied: EffectiveProfile;
  largeModelReason: string | null;
}) {
  const { messages, t, format } = useI18n();
  const diag = messages.geometry.diagnostics;
  const { source } = model.data;
  const { complexity, timings } = model;
  const elapsed = (value: number | undefined) =>
    value === undefined ? "—" : `${format.integer(value)} ms`;
  const metrics: [string, string][] = [
    [diag.chosenProfile, diag.profiles[chosen]],
    [diag.appliedProfile, diag.profiles[applied]],
    [diag.opening, model.processedProject ? diag.processedRep : diag.originalSource],
    ...(model.processedProject
      ? ([
          [messages.common.library.reopen, elapsed(model.processedProject.restoreMs)],
          [diag.capabilities.objectMetadata, elapsed(model.processedProject.phases.metadataMs)],
          [messages.viewer.panels.scene, elapsed(model.processedProject.phases.sceneMs)],
          [diag.normalization, elapsed(model.processedProject.phases.indicesMs)],
          ["Cache", format.bytes(model.processedProject.bytes)],
        ] as [string, string][])
      : []),
    [diag.sourceFormat, source.format.toUpperCase() + (model.manifest ? " · GeoGen" : "")],
    [diag.renderableObjects, format.integer(complexity.objects)],
    [diag.entities, format.integer(complexity.entities)],
    [diag.extraInstances, format.integer(complexity.instances)],
    [diag.sourceTriangles, format.integer(complexity.triangles)],
    [diag.uniqueGeometries, format.integer(complexity.geometries)],
    [diag.sourceMaterials, format.integer(complexity.materials)],
    [diag.textures, format.integer(complexity.textures)],
    [diag.geometryBuffers, format.bytes(complexity.estimatedGeometryBytes)],
    [diag.gpuTextures, format.bytes(complexity.estimatedTextureGpuBytes)],
    [diag.validation, elapsed(timings.validation)],
    [diag.decoding, elapsed(timings.parsing)],
    [diag.normalization, elapsed(timings.normalization)],
  ];
  return (
    <>
      <dl className="gg-import-stats">
        {metrics.map(([label, value]) => (
          <div key={label} style={{ display: "contents" }}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {model.rhino && <RhinoDiagnostics model={model} />}
      {model.ifc && <IfcDiagnostics model={model} />}
      {model.skp && <SkpDiagnostics model={model} />}
      {largeModelReason && <p className="gg-v05-hint">{largeModelReason}</p>}
      {model.sceneGraph.diagnostics.warnings.length > 0 && (
        <details>
          <summary>
            {t("geometry.diagnostics.importWarnings", {
              count: model.sceneGraph.diagnostics.warnings.length,
            })}
          </summary>
          <ul>
            {model.sceneGraph.diagnostics.warnings.map((warning, index) => (
              <li key={index}>{warning}</li>
            ))}
          </ul>
        </details>
      )}
      <details>
        <summary>{diag.modelCapabilities}</summary>
        <dl className="gg-import-stats">
          {CAPABILITY_KEYS.map((key) => (
            <div key={key} style={{ display: "contents" }}>
              <dt>{diag.capabilities[key]}</dt>
              <dd>{diag.statuses[model.capabilities[key]]}</dd>
            </div>
          ))}
        </dl>
      </details>
    </>
  );
}
