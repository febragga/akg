import { getLocale, getMessages } from "../../../lib/akg/i18n/index.ts";
import type { PrecisionResult, PrecisionUnit } from "../../../lib/akg/interaction/precision.ts";
import { sameSpatialScope, type SpatialReference, type SpatialScope } from "../../../lib/akg/spatial-reference.ts";
import type { SectionConfiguration } from "../../../lib/geogen/inspection/sections.ts";
import { validFilters, validNamedView, validPose, type NamedView } from "./local-preferences.ts";

export const markupTypes = ["point", "leader", "arrow", "review"] as const;
export const reviewStatuses = ["open", "review", "resolved"] as const;
export const markupColors = ["#1685c4", "#a95612", "#38785b", "#944787"] as const;
export type MarkupType = typeof markupTypes[number];
export type ReviewStatus = typeof reviewStatuses[number];
export type MarkupColor = typeof markupColors[number];

export interface Markup {
  id: string;
  type: MarkupType;
  title: string;
  description: string;
  color: MarkupColor;
  status: ReviewStatus;
  createdAt: string;
  updatedAt: string;
  anchors: SpatialReference[];
  visible: boolean;
}

export interface AdvancedMeasurement {
  result: PrecisionResult;
  name: string;
  visible: boolean;
  slot: number;
  displayUnit: PrecisionUnit;
  anchors: SpatialReference[];
  pose: { kind: "rest" | "posed"; matrices: number[][] };
}

export interface SceneState extends Pick<NamedView, "pose" | "display" | "visibility"> {
  sections: SectionConfiguration;
  markupIds: string[];
  advancedIds: string[];
  measurementIds: string[];
}

export interface PresentationScene {
  id: string;
  title: string;
  description: string;
  duration: number;
  transition: "cut" | "smooth";
  state: SceneState;
}

export interface EditableProject {
  schema: "akg-editable-project";
  version: 1;
  scope: SpatialScope;
  markups: Markup[];
  measurements: AdvancedMeasurement[];
  presentation: PresentationScene[];
  presentationTitle: string;
  preferences: { captureMarkups: boolean };
}

export const editableLimits = { bytes: 3 * 1024 * 1024, markups: 1500, measurements: 300, presentation: 100 };
export function emptyProject(scope: SpatialScope): EditableProject {
  return { schema: "akg-editable-project", version: 1, scope, markups: [], measurements: [], presentation: [],
    presentationTitle: "Apresentação", preferences: { captureMarkups: true } };
}

const object = (v: unknown): v is Record<string, unknown> => Boolean(v && typeof v === "object" && !Array.isArray(v));
const within = (v: unknown, limit: number): v is string => typeof v === "string" && v.length <= limit && !v.includes("\0");
const id = (v: unknown): v is string => within(v, 512) && v.trim().length > 0;
const number = (v: unknown, max = 1e15): v is number => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= max;
const natural = (v: unknown) => number(v, 1e9) && Number.isInteger(v) && v >= 0;
const oneOf = (v: unknown, options: readonly string[]) => typeof v === "string" && options.includes(v);
const list = (v: unknown, max: number, test: (v: unknown) => boolean): v is unknown[] =>
  Array.isArray(v) && v.length <= max && v.every(test);
const point = (v: unknown) => list(v, 3, numberValue) && v.length === 3;
const numberValue = (v: unknown) => number(v);
const ids = (v: unknown) => list(v, 100_000, id);
const date = (v: unknown) => within(v, 32) && Number.isFinite(Date.parse(v));
const boolean = (v: unknown) => typeof v === "boolean";
const provenances = ["mesh", "discretized-curve", "represented-edge", "represented-point", "native-arc", "recognized-arc"];
const accuracies = ["represented-geometry", "discretized", "approximate", "source-geometry", "constructed"];
const kinds = ["point-point", "point-edge", "point-surface", "clearance", "angle"];
const units = ["mm", "cm", "m", "in", "ft"];

function validScope(v: unknown): v is SpatialScope {
  return object(v) && id(v.projectId) && id(v.modelId) && (v.revisionId === null || id(v.revisionId)) &&
    (v.fingerprint === null || (typeof v.fingerprint === "string" && /^[a-f0-9]{64}$/i.test(v.fingerprint)));
}

function geometry(v: unknown) {
  return object(v) && id(v.entityId) && id(v.occurrenceId) && list(v.drawablePath, 128, natural) &&
    list(v.indices, 16, natural) && (v.instanceIndex === undefined || natural(v.instanceIndex)) && oneOf(v.provenance, provenances);
}

function anchor(v: unknown, scope: SpatialScope) {
  return object(v) && validScope(v.scope) && sameSpatialScope(scope, v.scope) && v.frame === "model-y-up-m" &&
    point(v.modelPosition) && oneOf(v.accuracy, accuracies) &&
    (v.kind === "free" || (v.kind === "geometry" && geometry(v.geometry) && point(v.localPosition)));
}

function named(v: Record<string, unknown>) {
  return id(v.id) && within(v.title, 120) && v.title.trim().length > 0 && within(v.description, 4000);
}

function markup(v: unknown, scope: SpatialScope) {
  return object(v) && named(v) && oneOf(v.type, markupTypes) && oneOf(v.color, markupColors) &&
    oneOf(v.status, reviewStatuses) && date(v.createdAt) && date(v.updatedAt) && boolean(v.visible) &&
    list(v.anchors, 2, (a) => anchor(a, scope)) && v.anchors.length === (v.type === "leader" || v.type === "arrow" ? 2 : 1);
}

function measureResult(v: unknown) {
  return object(v) && id(v.id) && oneOf(v.type, kinds) && list(v.references, 16, geometry) && v.references.length > 0 &&
    list(v.points, 8, point) && list(v.vectors, 8, point) && (v.value === null || number(v.value)) &&
    v.unit === (v.type === "angle" ? "deg" : "m") && oneOf(v.accuracy, accuracies) && list(v.provenance, 16, (p) => oneOf(p, provenances)) &&
    oneOf(v.status, ["valid", "ambiguous", "incompatible"]) && (v.status !== "valid" || number(v.value)) &&
    list(v.warnings, 32, (w) => within(w, 512)) && list(v.overlay, 8, point) &&
    (v.deltaXYZ === undefined || point(v.deltaXYZ)) && (v.guide === undefined || (object(v.guide) && oneOf(v.guide.kind, ["axis-alignment", "parallel", "ortho"]) &&
      point(v.guide.start) && point(v.guide.end) && (v.guide.axis === undefined || oneOf(v.guide.axis, ["X", "Y", "Z"])) &&
      (v.guide.frameId === undefined || id(v.guide.frameId))));
}

function measurement(v: unknown, scope: SpatialScope) {
  return object(v) && measureResult(v.result) && object(v.result) && Array.isArray(v.result.references) &&
    id(v.name) && within(v.name, 120) && boolean(v.visible) && natural(v.slot) && Number(v.slot) < 4 &&
    oneOf(v.displayUnit, units) && list(v.anchors, 16, (a) => anchor(a, scope)) && object(v.pose) &&
    oneOf(v.pose.kind, ["rest", "posed"]) && list(v.pose.matrices, 16, (m) => list(m, 16, numberValue) && m.length === 16) &&
    v.pose.matrices.length === v.result.references.length;
}

function sections(v: unknown) {
  const hex = (color: unknown) => typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color);
  const opacity = (value: unknown) => number(value, 1) && value >= 0;
  const slot = (s: unknown) => object(s) && oneOf(s.mode, ["open", "outline", "filled", "technical"]) &&
    boolean(s.fill) && hex(s.fillColor) && hex(s.outlineColor) && opacity(s.opacity) && number(s.lineWidth, 20) &&
    list(s.planes, 3, (p) => object(p) && id(p.id) && oneOf(p.axis, ["X", "Y", "Z"]) && number(p.positionM) &&
      boolean(p.enabled) && within(p.name, 120) && boolean(p.flipped) && boolean(p.gizmo) && opacity(p.gizmoOpacity)) &&
    s.planes.length === 3 && new Set(s.planes.map((p) => (p as Record<string, unknown>).axis)).size === 3;
  return object(v) && boolean(v.shared) && list(v.views, 4, slot) && v.views.length === 4;
}

function scene(v: unknown) {
  if (!(object(v) && named(v) && number(v.duration, 300) && v.duration >= 1 && oneOf(v.transition, ["cut", "smooth"]) &&
      object(v.state) && validPose(v.state.pose) && object(v.state.display) && object(v.state.visibility))) return false;
  const { display, pose, visibility } = v.state;
  return point(pose.position) && point(pose.target) && point(pose.up) && number(pose.height) &&
    (pose.verticalFovDeg === undefined || (number(pose.verticalFovDeg, 170) && pose.verticalFovDeg >= 1)) &&
    pose.position.some((value, axis) => value !== pose.target[axis]) && pose.up.some((value) => value !== 0) &&
    oneOf(display.background, ["theme", "white", "dark"]) && number(display.opacity, 1) && display.opacity >= 0 &&
    number(display.light, 10) && display.light >= 0 && ["grid", "axes", "ground", "edges", "shadows"].every((field) => boolean(display[field])) &&
    validFilters(visibility.filters) && ids(visibility.hiddenIds) &&
    (visibility.hiddenGroupKeys === undefined || ids(visibility.hiddenGroupKeys)) &&
    (visibility.isolatedIds === null || ids(visibility.isolatedIds)) &&
    validNamedView({ pose, display, visibility } as unknown as NamedView) &&
    sections(v.state.sections) && ids(v.state.markupIds) && ids(v.state.advancedIds) && ids(v.state.measurementIds);
}

function unique(records: readonly string[]) { return new Set(records).size === records.length; }

export function parseEditableProject(text: string): EditableProject {
  const err = getMessages(getLocale()).errors.editable;
  if (text.length > editableLimits.bytes || new TextEncoder().encode(text).byteLength > editableLimits.bytes) {
    throw new Error(err.aboveLimit);
  }
  const v: unknown = JSON.parse(text);
  if (!object(v) || v.schema !== "akg-editable-project" || v.version !== 1 || !validScope(v.scope)) {
    throw new Error(err.incompatibleFormat);
  }
  const scope = v.scope;
  if (!list(v.markups, editableLimits.markups, (item) => markup(item, scope)) ||
      !list(v.measurements, editableLimits.measurements, (item) => measurement(item, scope)) ||
      !list(v.presentation, editableLimits.presentation, scene) || !id(v.presentationTitle) || !within(v.presentationTitle, 120) ||
      !object(v.preferences) || !boolean(v.preferences.captureMarkups)) {
    throw new Error(err.invalidRecords);
  }
  const project = v as unknown as EditableProject;
  if (!unique(project.markups.map((m) => m.id)) || !unique(project.measurements.map((m) => m.result.id)) ||
      !unique(project.presentation.map((s) => s.id))) throw new Error(err.duplicateIds);
  return project;
}
