import { Matrix4, Vector3, type InstancedMesh, type Object3D } from "three";
import type { LoadedScenePackage } from "../geogen/importers/package.ts";
import type { Point3 } from "../geogen/inspection/sections.ts";
import type { ModelScope } from "./model.ts";
import type { Accuracy, GeometryReference } from "./interaction/precision.ts";

export interface SpatialScope extends ModelScope {
  fingerprint: string | null;
}

export type SpatialReference = {
  scope: SpatialScope;
  frame: "model-y-up-m";
  modelPosition: Point3;
  accuracy: Accuracy;
} & ({ kind: "free" } | { kind: "geometry"; geometry: GeometryReference; localPosition: Point3 });

export function spatialScope(model: LoadedScenePackage): SpatialScope {
  const fingerprint = model.binarySha256 ?? null;
  const project = model.manifest?.project;
  const key = fingerprint ?? crypto.randomUUID();
  return { projectId: project?.id ?? key, modelId: key, revisionId: project?.revisionId ?? model.sceneGraph.revisionId, fingerprint };
}

export function sameSpatialScope(a: SpatialScope, b: SpatialScope) {
  return a.projectId === b.projectId && a.modelId === b.modelId && a.revisionId === b.revisionId && a.fingerprint === b.fingerprint;
}

export function drawableFor(objects: ReadonlyMap<string, Object3D>, ref: GeometryReference) {
  let object = objects.get(ref.entityId);
  for (const index of ref.drawablePath) object = object?.children[index];
  if (ref.instanceIndex !== undefined && (!(object as InstancedMesh | undefined)?.isInstancedMesh ||
    ref.instanceIndex >= (object as InstancedMesh).count)) return undefined;
  return object;
}

export function drawableMatrix(object: Object3D, geometry: GeometryReference) {
  object.updateWorldMatrix(true, false);
  const matrix = object.matrixWorld.clone();
  if (geometry.instanceIndex !== undefined) {
    const instance = new Matrix4();
    (object as InstancedMesh).getMatrixAt(geometry.instanceIndex, instance);
    matrix.multiply(instance);
  }
  return matrix;
}

export function makeSpatialReference(scope: SpatialScope, point: Vector3, objects: ReadonlyMap<string, Object3D>,
  geometry?: GeometryReference, accuracy: Accuracy = "constructed"): SpatialReference | null {
  const base = { scope, frame: "model-y-up-m" as const, modelPosition: point.toArray(), accuracy };
  if (!geometry) return { ...base, kind: "free" };
  const object = drawableFor(objects, geometry);
  if (!object) return null;
  const matrix = drawableMatrix(object, geometry);
  if (matrix.determinant() === 0) return null;
  return { ...base, kind: "geometry", geometry, localPosition: point.clone().applyMatrix4(matrix.invert()).toArray() };
}

export function resolveSpatialReference(ref: SpatialReference, scope: SpatialScope, objects: ReadonlyMap<string, Object3D>) {
  if (!sameSpatialScope(ref.scope, scope)) return { status: "revision" } as const;
  if (ref.kind === "free") return { status: "ready", point: new Vector3(...ref.modelPosition) } as const;
  const drawable = drawableFor(objects, ref.geometry);
  if (!drawable) return { status: "unavailable" } as const;
  return { status: "ready", drawable, point: new Vector3(...ref.localPosition).applyMatrix4(drawableMatrix(drawable, ref.geometry)) } as const;
}
