import { createLiveLocaleProxy, getLocale, getMessages } from "../../lib/akg/i18n/index.ts";

function buildV06() {
  const m = getMessages(getLocale());
  const i = m.geometry.inspection;
  const p = m.common.provenance;
  const e = m.errors.viewer;

  return {
    inspect: i.inspect,
    selection: i.selection,
    sections: i.sections,
    measure: i.measure,
    capture: i.capture,
    plane: i.plane,
    share: i.share,
    cut: i.cut,
    position: i.position,
    flip: i.flip,
    gizmo: i.gizmo,
    gizmoOpacity: i.gizmoOpacity,
    resetPlane: i.resetPlane,
    resetAll: i.resetAll,
    center: i.center,
    centerSelection: i.centerSelection,
    fit: i.fit,
    selectionMin: i.selectionMin,
    selectionMax: i.selectionMax,
    mode: i.mode,
    fill: i.fill,
    fillColor: i.fillColor,
    outlineColor: i.outlineColor,
    opacity: i.opacity,
    lineWidth: i.lineWidth,
    axesNote: i.axesNote,
    measurement: i.measurement,
    pose: i.pose,
    rest: i.rest,
    current: i.current,
    distance: i.distance,
    delta: i.delta,
    point: i.point,
    inactive: i.inactive,
    first: i.first,
    second: i.second,
    pointPrompt: i.pointPrompt,
    cancel: i.cancel,
    sensitivity: i.sensitivity,
    snap: i.snap,
    snapHelp: i.snapHelp,
    precision: i.precision,
    provenance: i.provenance,
    mesh: p.mesh,
    cad: p.cad,
    authored: p.authored,
    derived: p.derived,
    method: i.method,
    element: i.element,
    availability: i.availability,
    delete: i.delete,
    visible: i.visible,
    records: i.records,
    recordName: i.recordName,
    fitRecord: i.fitRecord,
    basis: i.basis,
    currentRecord: i.currentRecord,
    briefing: i.briefing,
    resolution: i.resolution,
    background: i.background,
    color: i.color,
    measurements: i.measurements,
    identifiers: i.identifiers,
    gizmos: i.gizmos,
    grid: i.grid,
    axes: i.axes,
    selected: i.selected,
    scale: i.scale,
    lastCapture: i.lastCapture,
    png: i.png,
    exportJson: i.exportJson,
    importJson: i.importJson,
    captureError: e.captureError,
    importError: e.importInspectionError,
    lab: i.lab,
    labTitle: i.labTitle,
  };
}

export const v06: ReturnType<typeof buildV06> = createLiveLocaleProxy(buildV06);

export const sectionModes = createLiveLocaleProxy(
  () => getMessages(getLocale()).geometry.inspection.sectionModes
);

export const snapLabels = createLiveLocaleProxy(
  () => getMessages(getLocale()).geometry.inspection.snapLabels
);
