import type { ImportLimits } from "../../../akg/import.ts";
import type { Matrix4, Vec3 } from "../../../akg/model.ts";

export interface RhinoLayer {
  id: string; index: number; name: string; path: string; parent: string | null;
  color: string; visible: boolean; locked: boolean; material: number;
}
export interface RhinoGroup { id: string; index: number; name: string }
export interface RhinoDefinition { id: string; name: string; members: string[]; description?: string; visualArq?: boolean }
export interface RhinoTexture { name: string; bytes: Uint8Array<ArrayBuffer>; width: number; height: number; mime: string }
export interface RhinoTextureSlot {
  asset: number;
  wrapU: "repeat" | "clamp";
  wrapV: "repeat" | "clamp";
  repeat: [number, number];
  offset: [number, number];
  rotationRad: number;
  invertAlpha?: boolean;
  projection?: "uv" | "wcs" | "wcs-box";
}
export interface RhinoMaterial {
  id: string; index: number; name: string; color: string; opacity: number; roughness: number;
  metalness: number; emissiveColor?: string; hasPbr?: boolean;
  texture?: RhinoTexture;
  map?: RhinoTextureSlot;
  bumpMap?: RhinoTextureSlot;
  roughnessMap?: RhinoTextureSlot;
  metalnessMap?: RhinoTextureSlot;
  alphaMap?: RhinoTextureSlot;
  emissiveMap?: RhinoTextureSlot;
}
export interface RhinoResource {
  kind: "mesh" | "curve" | "points";
  pivot: Vec3;
  curveApproximate?: boolean;
  circularCenter?: { point: Vec3; recognized: boolean };
  position: Float32Array<ArrayBuffer>; index?: Uint32Array<ArrayBuffer>;
  normal?: Float32Array<ArrayBuffer>; uv?: Float32Array<ArrayBuffer>; color?: Float32Array<ArrayBuffer>;
}
export type RhinoIssueCode = "no-render-mesh" | "unsupported" | "invalid-geometry" | "approximation" | "missing-definition" | "layout";
export interface RhinoIssue { guid: string; occurrenceId?: string; name: string; layer: string; className: string; reason: RhinoIssueCode }
export interface RhinoObject {
  guid: string; name: string; className: string; layer: number; groups: number[];
  visible: boolean; locked: boolean; definitionMember: boolean; mode: string;
  objectColor: string; colorSource: "layer" | "object" | "material" | "parent";
  materialIndex: number; materialSource: "layer" | "object" | "parent";
  userText: [string, string][]; geometryText: [string, string][];
  pieces: number[]; issue?: RhinoIssueCode; visualArq?: boolean;
  instance?: { definition: string; matrix: Matrix4 };
}
export interface RhinoView {
  name: string; position: Vec3; target: Vec3; up: Vec3; projection: "perspective" | "orthographic";
  verticalFovDeg?: number; height?: number;
}
export interface RhinoDocument {
  version: number; application: string; units: string; metersPerUnit: number | null; tolerance: number;
  layers: RhinoLayer[]; groups: RhinoGroup[]; definitions: RhinoDefinition[]; materials: RhinoMaterial[];
  textures?: RhinoTexture[];
  objects: RhinoObject[]; views: RhinoView[]; documentText: [string, string][];
  resources: RhinoResource[]; warnings: string[]; bytes: number;
}
export type RhinoTiming = "wasm" | "validation" | "hash" | "parsing" | "extraction" | "transfer" | "normalization";
export type RhinoWorkerRequest = { bytes: ArrayBuffer; limits: ImportLimits };
export type RhinoWorkerMessage =
  | { kind: "phase"; phase: "wasm" | "parsing" | "extraction" }
  | { kind: "error"; message: string }
  | { kind: "result"; document: RhinoDocument; sha256: string | null; timings: Partial<Record<RhinoTiming, number>>; sentAt: number };

export const rhinoRuntimeBase = "/_akg/rhino-8.32.1";

export function validateRhinoHeader(bytes: ArrayBuffer): void {
  const header = new TextDecoder().decode(new Uint8Array(bytes, 0, Math.min(bytes.byteLength, 32)));
  if (bytes.byteLength < 32 || !/^3D Geometry File Format\s+\d+$/.test(header.trimEnd())) {
    throw new Error("O arquivo 3DM tem um cabeçalho inválido.");
  }
}
