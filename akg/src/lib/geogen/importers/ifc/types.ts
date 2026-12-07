import type { ImportLimits, ImportPhase } from "../../../akg/import.ts";
import type { Matrix4, ModelProperty, PropertySet, SemanticRelationship, Vec3 } from "../../../akg/model.ts";

export const ifcRuntimeBase = "/_akg/ifc-0.0.81";
export type IfcTiming = "validation" | "wasm" | "hash" | "parsing" | "semantics" | "geometry" | "transfer" | "normalization";
export type IfcScalar = string | number | boolean | null;
export interface IfcUnit { label: string; dimension: string; siFactor: number | null; siOffset?: number; expressId?: number }
export interface IfcProperty extends ModelProperty {
  expressId: number;
  ifcType: string;
  propertyClass?: string;
  description?: string;
  valueState?: "value" | "null" | "unsupported";
  unitSource?: "explicit" | "project" | "dimensionless";
  unitInfo?: IfcUnit;
  children?: IfcProperty[];
  fields?: Record<string, IfcScalar | IfcScalar[]>;
}
export interface IfcSet extends PropertySet { expressId: number; properties: IfcProperty[] }
export interface IfcEntity {
  expressId: number;
  className: string;
  globalId: string | null;
  name: string;
  attributes: Record<string, IfcScalar | IfcScalar[]>;
  kind: "product" | "spatial" | "type" | "relation" | "property-set" | "material" | "classification" | "system" | "group" | "other";
  representation: number | null;
  placement: number | null;
  representations?: { expressId: number; identifier: string; type: string; itemIds: number[] }[];
}
export interface IfcEdge {
  from: number; to: number; expressId: number; className: string; kind: SemanticRelationship["kind"];
}
export interface IfcResource {
  id: number;
  kind: "mesh" | "curve" | "points";
  vertices: Float32Array;
  indices: Uint32Array;
  min: Vec3;
  max: Vec3;
}
export interface IfcPart {
  resource: number;
  matrix: Matrix4;
  min: Vec3;
  max: Vec3;
  color: readonly [number, number, number, number];
}
export interface IfcRelationshipIssue {
  expressId: number;
  field: string;
  target?: number;
}
export interface IfcDocument {
  schema: string;
  sourceSchema: string;
  application: string | null;
  title: string;
  views: string[];
  byteLength: number;
  sourceEntities: number;
  entities: IfcEntity[];
  edges: IfcEdge[];
  relationshipIssues?: IfcRelationshipIssue[];
  sets: IfcSet[];
  units: Record<string, IfcUnit>;
  geo: IfcEntity[];
  originMeters: Vec3;
  resources: IfcResource[];
  parts: [number, IfcPart[]][];
  warnings: string[];
  failedProducts: number[];
  transferBytes: number;
  semanticBytes: number;
}
export interface IfcRequest { sessionId: string; bytes: ArrayBuffer; limits: ImportLimits }
export type IfcMessage =
  | { sessionId: string; kind: "phase"; phase: ImportPhase }
  | { sessionId: string; kind: "error"; message: string }
  | { sessionId: string; kind: "ok"; document: IfcDocument; sha256: string | null; timings: Partial<Record<IfcTiming, number>>; sentAt: number };

export function validateIfc(bytes: ArrayBuffer): string {
  const decode = new TextDecoder();
  const header = decode.decode(new Uint8Array(bytes, 0, Math.min(bytes.byteLength, 64 * 1024))).trimStart();
  const end = decode.decode(new Uint8Array(bytes, Math.max(0, bytes.byteLength - 4096)));
  const schema = /\bFILE_SCHEMA\s*\(\s*\(\s*'([A-Z0-9_]+)'/i.exec(header.split(/\bDATA\s*;/i, 1)[0])?.[1]?.toUpperCase();
  if (!header.startsWith("ISO-10303-21;") || !schema || !/END-ISO-10303-21;\s*$/i.test(end)) {
    throw new Error("O arquivo IFC está incompleto ou tem cabeçalho STEP inválido.");
  }
  if (!/^(IFC2X3|IFC4|IFC4X3)(?:_ADD[12](?:_TC1)?|_TC1)?$/.test(schema)) {
    throw new Error("O arquivo IFC usa um schema indisponível: " + schema + ".");
  }
  return schema;
}
