import type { Change, DiffStatus } from "../../lib/geogen/revisions/diff";
import type { MatchMethod } from "../../lib/geogen/revisions/matching";
import type { Grouping, QuantityScope } from "../../lib/geogen/revisions/quantities";
import { createLiveLocaleProxy, getLocale, getMessages } from "../../lib/akg/i18n/index.ts";
import type { CompareMode } from "./state/revision-workspace";

function buildV07() {
  const m = getMessages(getLocale());
  const cmp = m.clash.comparison;
  const q = m.documentation.quantities;

  return {
    compare: cmp.compare,
    quantities: q.title,
    base: cmp.base,
    comparison: cmp.comparison,
    revisionLab: cmp.revisionLab,
    revisions: cmp.revisions,
    load: cmp.load,
    replace: cmp.replace,
    remove: cmp.remove,
    reverse: cmp.reverse,
    chooseBase: cmp.chooseBase,
    project: cmp.project,
    revision: cmp.revision,
    prototype: cmp.prototype,
    scale: cmp.scale,
    source: cmp.source,
    hash: cmp.hash,
    unknown: cmp.unknown,
    original: cmp.original,
    diffColors: cmp.diffColors,
    glbOnly: cmp.glbOnly,
    verified: cmp.verified,
    manifest: cmp.manifest,
    loading: cmp.loading,
    loadingAnalysis: cmp.loadingAnalysis,
    associate: cmp.associate,
    associationRequired: cmp.associationRequired,
    originAvailable: cmp.originAvailable,
    originMissing: cmp.originMissing,
    scaleWarning: cmp.scaleWarning,
    kindWarning: cmp.kindWarning,
    alignment: cmp.alignment,
    sourceAlignment: cmp.sourceAlignment,
    resetAlignment: cmp.resetAlignment,
    translation: cmp.translation,
    rotation: cmp.rotation,
    tolerance: cmp.tolerance,
    viewing: cmp.viewing,
    sync: cmp.sync,
    context: cmp.context,
    visibility: cmp.visibility,
    opacity: cmp.opacity,
    status: cmp.status,
    differences: cmp.differences,
    all: cmp.all,
    search: cmp.search,
    prev: cmp.prev,
    next: cmp.next,
    noResults: cmp.noResults,
    manual: cmp.manual,
    manualApply: cmp.manualApply,
    replacement: cmp.replacement,
    unmatch: cmp.unmatch,
    undo: cmp.undo,
    useSuggestion: cmp.useSuggestion,
    baseId: cmp.baseId,
    nextId: cmp.nextId,
    properties: cmp.properties,
    noProperties: cmp.noProperties,
    property: cmp.property,
    delta: cmp.delta,
    inspections: cmp.inspections,
    loadInspection: cmp.loadInspection,
    invalid: cmp.invalid,
    missingReference: cmp.missingReference,
    acceptMeasurement: cmp.acceptMeasurement,
    pendingMeasurement: cmp.pendingMeasurement,
    confirmedMeasurement: cmp.confirmedMeasurement,
    export: cmp.export,
    comparisonJson: cmp.comparisonJson,
    comparisonCsv: cmp.comparisonCsv,
    comparisonPng: cmp.comparisonPng,
    importComparison: cmp.importComparison,
    quantitiesCsv: q.quantitiesCsv,
    analysisJson: q.analysisJson,
    importAnalysis: q.importAnalysis,
    scope: q.scope,
    scopeValue: q.scopeValue,
    group: q.group,
    column: q.column,
    sort: q.sort,
    component: q.component,
    components: q.components,
    occurrences: q.occurrences,
    geometries: q.geometries,
    types: q.types,
    blocks: q.blocks,
    area: q.area,
    volume: q.volume,
    dimensions: q.dimensions,
    material: q.material,
    category: q.category,
    layer: q.layer,
    coverage: q.coverage,
    volumeCoverage: q.volumeCoverage,
    subtotal: q.subtotal,
    noData: q.noData,
    overlap: q.overlap,
    configuration: q.configuration,
    library: q.library,
    scenarios: q.scenarios,
    scenario: q.scenario,
    save: q.save,
    density: q.density,
    cost: q.cost,
    currency: q.currency,
    name: q.name,
    code: q.code,
    notes: q.notes,
    provenance: q.provenance,
    mapping: q.mapping,
    authored: q.authored,
    machine: q.machine,
    production: q.production,
    recorded: q.recorded,
    costSubtotal: q.costSubtotal,
    scenarioSubstitution: q.scenarioSubstitution,
    compareQuantities: q.compareQuantities,
    compareCoverage: q.compareCoverage,
    noComparison: q.noComparison,
    visual: q.visual,
    chart: q.chart,
    covered: q.covered,
    excluded: q.excluded,
    quantityTable: q.quantityTable,
    automatic: q.automatic,
    selectedRows: q.selectedRows,
    modeSwitch: cmp.modeSwitch,
    fit: cmp.fit,
    noHash: cmp.noHash,
    reset: cmp.reset,
    focusTable: q.focusTable,
    focusModel: q.focusModel,
    modelTable: q.modelTable,
    modelAnalytics: q.modelAnalytics,
    inspectionRecordsEmpty: cmp.inspectionRecordsEmpty,
    bakedTransforms: cmp.bakedTransforms,
    isolatePair: cmp.isolatePair,
  };
}

export const v07: ReturnType<typeof buildV07> = createLiveLocaleProxy(buildV07);

export const diffLabels: Record<DiffStatus, string> = createLiveLocaleProxy(
  () => getMessages(getLocale()).clash.comparison.diffLabels
);
export const diffSymbols: Record<DiffStatus, string> = {
  unchanged: "=",
  added: "+",
  removed: "−",
  modified: "Δ",
  unresolved: "?",
};
export const changeLabels: Record<Change, string> = createLiveLocaleProxy(
  () => getMessages(getLocale()).clash.comparison.changeLabels
);
export const shapeLabels = createLiveLocaleProxy(
  () => getMessages(getLocale()).clash.comparison.shapeLabels
);
export const matchLabels: Record<MatchMethod, string> = createLiveLocaleProxy(
  () => getMessages(getLocale()).clash.comparison.matchLabels
);
export const compareModeLabels: Record<CompareMode, string> = createLiveLocaleProxy(
  () => getMessages(getLocale()).clash.comparison.compareModes
);
export const scopeLabels: Record<QuantityScope, string> = createLiveLocaleProxy(
  () => getMessages(getLocale()).documentation.quantities.scopes
);
export const groupLabels: Record<Grouping, string> = createLiveLocaleProxy(
  () => getMessages(getLocale()).documentation.quantities.groups
);
export const massLabels = createLiveLocaleProxy(
  () => getMessages(getLocale()).documentation.quantities.masses
);
export const timeLabels = createLiveLocaleProxy(() => {
  const q = getMessages(getLocale()).documentation.quantities;
  return { machine: q.machine, production: q.production, recorded: q.recorded };
});
export const provenanceLabels: Record<string, string> = createLiveLocaleProxy(() => {
  const p = getMessages(getLocale()).common.provenance;
  return { cad: p.cad, mesh: p.mesh, authored: p.authored, scenario: p.scenario };
});
export const coverageReasons: Record<string, string> = createLiveLocaleProxy(
  () => getMessages(getLocale()).documentation.quantities.coverageReasons
);
