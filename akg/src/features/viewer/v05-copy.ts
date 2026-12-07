import type { PlaybackStatus } from "../../lib/geogen/assembly/timeline";
import type { FilterField } from "../../lib/geogen/domain/visibility";
import { createLiveLocaleProxy, getLocale, getMessages } from "../../lib/akg/i18n/index.ts";
import type { ViewLayout, ViewPreset } from "./scene/camera-state";
import type { DisplayMode, GraphicsQuality } from "./state/presentation-store";
import type { Workspace } from "./state/viewer-store";

export const workspaces: Record<Workspace, string> = createLiveLocaleProxy(() => {
  const w = getMessages(getLocale()).navigation.workspaces;
  return {
    explore: w.explore,
    present: w.present,
    explode: w.explode,
    assembly: w.assembly,
    inspect: w.inspect,
    compare: w.compare,
    quantities: w.quantities,
    bim: w.bim,
    knolling: w.knolling,
    catalog: w.catalog,
  };
});

export const presets: Record<ViewPreset, string> = createLiveLocaleProxy(
  () => getMessages(getLocale()).navigation.views.presets
);

export const layouts: Record<ViewLayout, string> = createLiveLocaleProxy(
  () => getMessages(getLocale()).navigation.views.layouts
);

export const displayModes: Record<DisplayMode, string> = createLiveLocaleProxy(
  () => getMessages(getLocale()).viewer.display.modes
);

export const qualities: Record<GraphicsQuality, string> = createLiveLocaleProxy(
  () => getMessages(getLocale()).viewer.display.qualities
);

export const filterFields: Record<FilterField, string> = createLiveLocaleProxy(
  () => getMessages(getLocale()).viewer.filters.fields
);

export const playbackLabels: Record<PlaybackStatus, string> = createLiveLocaleProxy(
  () => getMessages(getLocale()).assembly.playback
);

export const assemblyStates = createLiveLocaleProxy(
  () => getMessages(getLocale()).assembly.states
);

function buildV05() {
  const m = getMessages(getLocale());
  const c = m.common;
  const n = m.navigation;
  const d = m.viewer.display;
  const f = m.viewer.filters;
  const a = m.assembly;
  const e = m.errors;

  return {
    workspace: n.workspaces.label,
    views: n.views.title,
    projection: n.views.projection,
    orientation: n.views.orientation,
    homeView: n.views.homeView,
    rotate90Ccw: n.views.rotate90Ccw,
    rotate90Cw: n.views.rotate90Cw,
    perspShort: n.views.perspShort,
    orthoShort: n.views.orthoShort,
    toggleProjection: n.views.toggleProjection,
    navCubeLabel: n.views.navCubeLabel,
    perspective: n.views.perspective,
    orthographic: n.views.orthographic,
    layout: n.views.layout,
    named: n.views.named,
    syncTarget: n.views.syncTarget,
    syncZoom: n.views.syncZoom,
    maximize: n.views.maximize,
    restoreLayout: n.views.restoreLayout,
    display: d.title,
    filters: f.title,
    settings: m.documentation.docs.presentation,
    fitSelection: n.camera.frameSelected,
    fitExtents: n.camera.fitExtents,
    hideUnselected: f.hideUnselected,
    undoIsolate: f.undoIsolate,
    invert: f.invert,
    selectVisible: f.selectVisible,
    selectionShared: f.selectionShared,
    visibilityShared: f.visibilityShared,
    exposure: d.exposure,
    aoIntensity: d.aoIntensity,
    edgeWidth: d.edgeWidth,
    invertPalette: d.invertPalette,
    blueprintGrid: d.blueprintGrid,
    blueprintUiTheme: d.blueprintUiTheme,
    ditherMatrix: d.ditherMatrix,
    ditherIntensity: d.ditherIntensity,
    ditherContrast: d.ditherContrast,
    ditherScale: d.ditherScale,
    ditherEdges: d.ditherEdges,
    surfaceColor: d.surfaceColor,
    edgeColor: d.edgeColor,
    backgroundColor: d.backgroundColor,
    lightTone: d.lightTone,
    darkTone: d.darkTone,
    resetMode: d.resetMode,
    featuredModes: d.featuredModes,
    otherModes: d.otherModes,
    clean: d.clean,
    fullscreen: d.fullscreen,
    exportPng: d.exportPng,
    transparent: d.transparent,
    resolution: d.resolution,
    quality: d.quality,
    diagnostics: d.diagnostics,
    background: d.background,
    grid: d.grid,
    axes: d.axes,
    ground: d.ground,
    shadows: d.shadows,
    edges: d.edges,
    light: d.light,
    opacity: d.opacity,
    save: c.actions.save,
    apply: c.actions.apply,
    update: c.actions.update,
    rename: c.actions.rename,
    duplicate: c.actions.duplicate,
    remove: c.actions.remove,
    name: c.values.name,
    localFailure: e.viewer.localStorageFailure,
    filterHelp: f.help,
    searchFilters: f.search,
    moreOptions: f.moreOptions,
    emptyFilter: f.empty,
    savePreset: f.savePreset,
    preset: f.preset,
    sequence: a.sequence,
    editor: a.editor,
    editTitle: a.editTitle,
    ghost: a.ghost,
    noAssembly: a.noAssembly,
    noManifest: a.noManifest,
    play: a.play,
    pause: a.pause,
    stop: a.stop,
    restart: a.restart,
    prev: a.prev,
    next: a.next,
    speed: a.speed,
    loop: a.loop,
    title: a.title,
    duration: a.duration,
    insert: a.insert,
    depends: a.depends,
    noDependencies: a.noDependencies,
    pieces: a.pieces,
    addSelection: a.addSelection,
    addStep: a.addStep,
    moveUp: a.moveUp,
    moveDown: a.moveDown,
    preview: a.preview,
    endPreview: a.endPreview,
    importSequence: a.importSequence,
    downloadManifest: a.downloadManifest,
    savedSequence: a.savedSequence,
    offsetHint: a.offsetHint,
  };
}

export const v05: ReturnType<typeof buildV05> = createLiveLocaleProxy(buildV05);
