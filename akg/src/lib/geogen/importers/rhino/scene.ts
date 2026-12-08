import { Box3, BufferAttribute, BufferGeometry, ClampToEdgeWrapping, Color, DoubleSide, Group, Line, LineBasicMaterial,
  LinearFilter, LinearMipmapLinearFilter, Matrix4 as ThreeMatrix, Mesh, MeshStandardMaterial, NoColorSpace, Points, PointsMaterial,
  RepeatWrapping, SRGBColorSpace, Texture, Vector3, type Material, type Object3D } from "three";
import { scopedIds, sourceFrameToModel, type GeometryRepresentation, type ModelData,
  type ModelScope, type NamedModelView, type PropertySet, type SemanticEntity, type SemanticRelationship } from "../../../akg/model.ts";
import type { ImportContext } from "../../../akg/import.ts";
import { normalizeGltf, type ImportedScene } from "../akg-gltf.ts";
import { importedComponentIdentity } from "../../domain/component-identity.ts";
import type { CadGeometryType, ComponentRecord, GroupRecord, LayerRecord, MaterialRecord, ViewerSceneGraph } from "../../domain/model.ts";
import type { LoadedScenePackage } from "../package.ts";
import type { RhinoDocument, RhinoIssue, RhinoMaterial, RhinoObject, RhinoResource, RhinoTexture, RhinoTextureSlot, RhinoTiming } from "./types.ts";

export interface RhinoImportDetails {
  version: number;
  objects: number;
  rendered: number;
  blocks: number;
  layers: number;
  instances: number;
  curves: number;
  groups: number;
  issues: RhinoIssue[];
  warnings: string[];
  partial: boolean;
  timings: Partial<Record<RhinoTiming, number>>;
}

const parametricType: Record<string, CadGeometryType> = {
  Mesh: "mesh", Brep: "brep", Extrusion: "extrusion", SubD: "subd", InstanceReference: "blockInstance",
};

const IDENTITY_MATRIX = new ThreeMatrix();

function isIdentityMatrix(m: ThreeMatrix): boolean {
  const e = m.elements;
  return e[0] === 1 && e[1] === 0 && e[2] === 0 && e[3] === 0 &&
    e[4] === 0 && e[5] === 1 && e[6] === 0 && e[7] === 0 &&
    e[8] === 0 && e[9] === 0 && e[10] === 1 && e[11] === 0 &&
    e[12] === 0 && e[13] === 0 && e[14] === 0 && e[15] === 1;
}

function matrixNonUniformScaleRatio(m: ThreeMatrix): number {
  const e = m.elements;
  const sx = Math.hypot(e[0], e[1], e[2]);
  const sy = Math.hypot(e[4], e[5], e[6]);
  const sz = Math.hypot(e[8], e[9], e[10]);
  const min = Math.min(sx, sy, sz);
  const max = Math.max(sx, sy, sz);
  return min > 1e-9 ? max / min : 1;
}

function materialTextureMode(material: RhinoMaterial | undefined): "none" | "uv" | "wcs" {
  if (!material) return "none";
  const slots = [material.map, material.bumpMap, material.roughnessMap, material.metalnessMap, material.alphaMap, material.emissiveMap];
  let hasAny = Boolean(material.texture);
  for (const slot of slots) {
    if (!slot) continue;
    hasAny = true;
    if (slot.projection === "wcs" || slot.projection === "wcs-box") return "wcs";
  }
  return hasAny ? "uv" : "none";
}

interface UvMetrics {
  missingOrDegenerate: boolean;
  totalArea3d: number;
  degenerateArea3d: number;
  vaDistortedArea3d: number;
  scaleDistortedArea3d: number;
  extremeDistortedArea3d: number;
  severeDistortedArea3d: number;
  densities: { area: number; value: number }[];
}

function measurePieceUv(resource: RhinoResource, nativeWorld: ThreeMatrix): UvMetrics {
  const result: UvMetrics = {
    missingOrDegenerate: false,
    totalArea3d: 0,
    degenerateArea3d: 0,
    vaDistortedArea3d: 0,
    scaleDistortedArea3d: 0,
    extremeDistortedArea3d: 0,
    severeDistortedArea3d: 0,
    densities: [],
  };
  const uv = resource.uv;
  if (!uv || uv.length < 6) { result.missingOrDegenerate = true; return result; }
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  for (let i = 0; i + 1 < uv.length; i += 2) {
    const u = uv[i], v = uv[i + 1];
    if (!Number.isFinite(u) || !Number.isFinite(v)) { result.missingOrDegenerate = true; return result; }
    if (u < minU) minU = u;
    if (u > maxU) maxU = u;
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }
  if (maxU - minU < 1e-5 || maxV - minV < 1e-5) { result.missingOrDegenerate = true; return result; }

  const index = resource.index;
  const pos = resource.position;
  if (!index || index.length < 3) return result;
  const [px, py, pz] = resource.pivot;
  const identity = isIdentityMatrix(nativeWorld);
  const pa = new Vector3(), pb = new Vector3(), pc = new Vector3();
  const e1 = new Vector3(), e2 = new Vector3(), cross = new Vector3();
  const tu = new Vector3(), tv = new Vector3(), tCross = new Vector3();

  for (let i = 0; i + 2 < index.length; i += 3) {
    const ia = index[i], ib = index[i + 1], ic = index[i + 2];
    pa.set(pos[ia * 3] + px, pos[ia * 3 + 1] + py, pos[ia * 3 + 2] + pz);
    pb.set(pos[ib * 3] + px, pos[ib * 3 + 1] + py, pos[ib * 3 + 2] + pz);
    pc.set(pos[ic * 3] + px, pos[ic * 3 + 1] + py, pos[ic * 3 + 2] + pz);
    if (!identity) {
      pa.applyMatrix4(nativeWorld);
      pb.applyMatrix4(nativeWorld);
      pc.applyMatrix4(nativeWorld);
    }
    e1.subVectors(pb, pa);
    e2.subVectors(pc, pa);
    const area3d = 0.5 * cross.crossVectors(e1, e2).length();
    if (!(area3d > 1e-12)) continue;
    result.totalArea3d += area3d;

    const ua = uv[ia * 2], va = uv[ia * 2 + 1];
    const du1 = uv[ib * 2] - ua, dv1 = uv[ib * 2 + 1] - va;
    const du2 = uv[ic * 2] - ua, dv2 = uv[ic * 2 + 1] - va;
    const det = du1 * dv2 - du2 * dv1;
    if (!(Math.abs(det) > 1e-10)) {
      result.degenerateArea3d += area3d;
      continue;
    }
    const invDet = 1 / det;
    tu.set(
      (dv2 * e1.x - dv1 * e2.x) * invDet,
      (dv2 * e1.y - dv1 * e2.y) * invDet,
      (dv2 * e1.z - dv1 * e2.z) * invDet,
    );
    tv.set(
      (-du2 * e1.x + du1 * e2.x) * invDet,
      (-du2 * e1.y + du1 * e2.y) * invDet,
      (-du2 * e1.z + du1 * e2.z) * invDet,
    );
    const lu = tu.length();
    const lv = tv.length();
    if (!(lu > 1e-12) || !(lv > 1e-12)) {
      result.degenerateArea3d += area3d;
      continue;
    }
    const stretch = lu > lv ? lu / lv : lv / lu;
    const sinTheta = tCross.crossVectors(tu, tv).length() / (lu * lv);
    if (stretch >= 1.95 || sinTheta < 0.45) result.vaDistortedArea3d += area3d;
    if (stretch > 2.5 || sinTheta < 0.4) result.scaleDistortedArea3d += area3d;
    if (stretch > 6.0 || sinTheta < 0.25) result.extremeDistortedArea3d += area3d;
    if (stretch > 8.0 || sinTheta < 0.2) result.severeDistortedArea3d += area3d;
    result.densities.push({ area: area3d, value: Math.sqrt(lu * lv) });
  }

  if (result.totalArea3d > 0 && result.degenerateArea3d / result.totalArea3d > 0.08) {
    result.missingOrDegenerate = true;
  }
  return result;
}

function shouldFallbackObjectUv(
  pieces: readonly RhinoResource[],
  nativeWorld: ThreeMatrix,
  isVisualArq: boolean,
  isBlockMember: boolean,
): { objectFallback: boolean; pieceFallback: boolean[] } {
  const pieceFallback = pieces.map(() => false);
  const scaleRatio = isIdentityMatrix(nativeWorld) ? 1 : matrixNonUniformScaleRatio(nativeWorld);
  let totalArea3d = 0;
  let degenerateArea3d = 0;
  let vaDistortedArea3d = 0;
  let scaleDistortedArea3d = 0;
  let extremeDistortedArea3d = 0;
  let severeDistortedArea3d = 0;
  const densities: { area: number; value: number }[] = [];

  for (let i = 0; i < pieces.length; i++) {
    const piece = pieces[i];
    if (piece.kind !== "mesh") continue;
    const m = measurePieceUv(piece, nativeWorld);
    if (m.missingOrDegenerate || (isVisualArq && m.totalArea3d > 0 && m.degenerateArea3d / m.totalArea3d > 0.02)) {
      pieceFallback[i] = true;
    }
    totalArea3d += m.totalArea3d;
    degenerateArea3d += m.degenerateArea3d;
    vaDistortedArea3d += m.vaDistortedArea3d;
    scaleDistortedArea3d += m.scaleDistortedArea3d;
    extremeDistortedArea3d += m.extremeDistortedArea3d;
    severeDistortedArea3d += m.severeDistortedArea3d;
    for (const d of m.densities) densities.push(d);
  }

  if (!(totalArea3d > 0)) return { objectFallback: false, pieceFallback };

  let densitySpread = 1;
  if (densities.length >= 2) {
    let minD = Infinity, maxD = 0;
    const significant = totalArea3d * 0.005;
    for (const item of densities) {
      if (item.area < significant) continue;
      if (item.value < minD) minD = item.value;
      if (item.value > maxD) maxD = item.value;
    }
    if (minD > 0 && Number.isFinite(minD) && maxD > 0) densitySpread = maxD / minD;
  }

  let objectFallback = false;
  if (degenerateArea3d / totalArea3d > (isVisualArq ? 0.02 : 0.08)) objectFallback = true;
  else if (severeDistortedArea3d / totalArea3d > 0.25) objectFallback = true;
  else if (isVisualArq && (vaDistortedArea3d / totalArea3d > 0.25 || densitySpread > 2.5)) objectFallback = true;
  else if (isBlockMember && (
    extremeDistortedArea3d / totalArea3d > 0.25 ||
    densitySpread > 5.0 ||
    (scaleRatio > 1.8 && scaleDistortedArea3d / totalArea3d > 0.25)
  )) {
    objectFallback = true;
  }
  return { objectFallback, pieceFallback };
}

function chooseFaceBasis(
  nx: number, ny: number, nz: number,
  outU: Vector3,
  outV: Vector3,
): void {
  const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
  if (az > 0.70710678) {
    outU.set(1, 0, 0);
    outV.set(0, 1, 0);
    return;
  }
  // Tangent frame in the face plane with V aligned upward along Z:
  // exact 1:1 physical scale at any angle (0°, 30°, 45°, 90°, etc.) and continuous across coplanar faces.
  outV.set(-nz * nx, -nz * ny, 1 - nz * nz);
  const vLen = outV.length();
  if (vLen > 1e-6) {
    outV.divideScalar(vLen);
    outU.set(
      outV.y * nz - outV.z * ny,
      outV.z * nx - outV.x * nz,
      outV.x * ny - outV.y * nx,
    );
    const uLen = outU.length();
    if (uLen > 1e-6) {
      outU.divideScalar(uLen);
      return;
    }
  }
  if (ax >= ay) {
    outU.set(0, 1, 0);
    outV.set(0, 0, 1);
  } else {
    outU.set(1, 0, 0);
    outV.set(0, 0, 1);
  }
}

function buildPlanarBoxGeometry(
  resource: RhinoResource,
  nativeWorld: ThreeMatrix,
  origin: Vector3,
  uvUnitScale: number,
): BufferGeometry {
  const pos = resource.position;
  const index = resource.index;
  if (!index || index.length < 3) {
    const fallback = new BufferGeometry().setAttribute("position", new BufferAttribute(pos, 3));
    if (resource.normal) fallback.setAttribute("normal", new BufferAttribute(resource.normal, 3));
    else fallback.computeVertexNormals();
    if (resource.color) fallback.setAttribute("color", new BufferAttribute(resource.color, 3));
    fallback.computeBoundingBox();
    return fallback;
  }

  const [px, py, pz] = resource.pivot;
  const [ox, oy, oz] = [origin.x, origin.y, origin.z];
  const identity = isIdentityMatrix(nativeWorld);
  const srcNormal = resource.normal;
  const triCount = Math.floor(index.length / 3);

  const pa = new Vector3(), pb = new Vector3(), pc = new Vector3();
  const e1 = new Vector3(), e2 = new Vector3(), faceN = new Vector3();
  const uAxis = new Vector3(), vAxis = new Vector3();
  const firstU = new Vector3(), firstV = new Vector3();
  let uniformBasis = true;
  let hasFirstBasis = false;

  const basisU = new Float32Array(triCount * 3);
  const basisV = new Float32Array(triCount * 3);

  for (let t = 0; t < triCount; t++) {
    const ia = index[t * 3], ib = index[t * 3 + 1], ic = index[t * 3 + 2];
    pa.set(pos[ia * 3] + px, pos[ia * 3 + 1] + py, pos[ia * 3 + 2] + pz);
    pb.set(pos[ib * 3] + px, pos[ib * 3 + 1] + py, pos[ib * 3 + 2] + pz);
    pc.set(pos[ic * 3] + px, pos[ic * 3 + 1] + py, pos[ic * 3 + 2] + pz);
    if (!identity) {
      pa.applyMatrix4(nativeWorld);
      pb.applyMatrix4(nativeWorld);
      pc.applyMatrix4(nativeWorld);
    }
    e1.subVectors(pb, pa);
    e2.subVectors(pc, pa);
    faceN.crossVectors(e1, e2);
    const nLen = faceN.length();
    if (nLen > 1e-12) faceN.divideScalar(nLen);
    else faceN.set(0, 0, 1);

    chooseFaceBasis(faceN.x, faceN.y, faceN.z, uAxis, vAxis);
    basisU[t * 3] = uAxis.x; basisU[t * 3 + 1] = uAxis.y; basisU[t * 3 + 2] = uAxis.z;
    basisV[t * 3] = vAxis.x; basisV[t * 3 + 1] = vAxis.y; basisV[t * 3 + 2] = vAxis.z;

    if (!hasFirstBasis) {
      firstU.copy(uAxis);
      firstV.copy(vAxis);
      hasFirstBasis = true;
    } else if (uniformBasis && (firstU.dot(uAxis) < 0.999 || firstV.dot(vAxis) < 0.999)) {
      uniformBasis = false;
    }
  }

  // Fast indexed path when every triangle shares the same projection plane (e.g. a single BrepFace).
  if (uniformBasis && hasFirstBasis) {
    const vertexCount = pos.length / 3;
    const uv = new Float32Array(vertexCount * 2);
    for (let i = 0; i < vertexCount; i++) {
      pa.set(pos[i * 3] + px, pos[i * 3 + 1] + py, pos[i * 3 + 2] + pz);
      if (!identity) pa.applyMatrix4(nativeWorld);
      const wx = pa.x - ox, wy = pa.y - oy, wz = pa.z - oz;
      uv[i * 2] = (wx * firstU.x + wy * firstU.y + wz * firstU.z) * uvUnitScale;
      uv[i * 2 + 1] = (wx * firstV.x + wy * firstV.y + wz * firstV.z) * uvUnitScale;
    }
    const geometry = new BufferGeometry().setAttribute("position", new BufferAttribute(pos, 3));
    geometry.setIndex(new BufferAttribute(index, 1));
    if (srcNormal) geometry.setAttribute("normal", new BufferAttribute(srcNormal, 3));
    else geometry.computeVertexNormals();
    geometry.setAttribute("uv", new BufferAttribute(uv, 2));
    if (resource.color) geometry.setAttribute("color", new BufferAttribute(resource.color, 3));
    geometry.computeBoundingBox();
    return geometry;
  }

  // Non-indexed per-face projection prevents corner UV distortion across perpendicular faces.
  const outCount = triCount * 3;
  const outPos = new Float32Array(outCount * 3);
  const outUv = new Float32Array(outCount * 2);
  const outNormal = srcNormal ? new Float32Array(outCount * 3) : null;
  const outColor = resource.color ? new Float32Array(outCount * 3) : null;

  for (let t = 0; t < triCount; t++) {
    const ux = basisU[t * 3], uy = basisU[t * 3 + 1], uz = basisU[t * 3 + 2];
    const vx = basisV[t * 3], vy = basisV[t * 3 + 1], vz = basisV[t * 3 + 2];
    for (let k = 0; k < 3; k++) {
      const dst = t * 3 + k;
      const src = index[dst];
      const lx = pos[src * 3], ly = pos[src * 3 + 1], lz = pos[src * 3 + 2];
      outPos[dst * 3] = lx; outPos[dst * 3 + 1] = ly; outPos[dst * 3 + 2] = lz;
      if (outNormal && srcNormal) {
        outNormal[dst * 3] = srcNormal[src * 3];
        outNormal[dst * 3 + 1] = srcNormal[src * 3 + 1];
        outNormal[dst * 3 + 2] = srcNormal[src * 3 + 2];
      }
      if (outColor && resource.color) {
        outColor[dst * 3] = resource.color[src * 3];
        outColor[dst * 3 + 1] = resource.color[src * 3 + 1];
        outColor[dst * 3 + 2] = resource.color[src * 3 + 2];
      }
      pa.set(lx + px, ly + py, lz + pz);
      if (!identity) pa.applyMatrix4(nativeWorld);
      const wx = pa.x - ox, wy = pa.y - oy, wz = pa.z - oz;
      outUv[dst * 2] = (wx * ux + wy * uy + wz * uz) * uvUnitScale;
      outUv[dst * 2 + 1] = (wx * vx + wy * vy + wz * vz) * uvUnitScale;
    }
  }

  const geometry = new BufferGeometry().setAttribute("position", new BufferAttribute(outPos, 3));
  if (outNormal) geometry.setAttribute("normal", new BufferAttribute(outNormal, 3));
  else geometry.computeVertexNormals();
  geometry.setAttribute("uv", new BufferAttribute(outUv, 2));
  if (outColor) geometry.setAttribute("color", new BufferAttribute(outColor, 3));
  geometry.computeBoundingBox();
  return geometry;
}

async function invertImageBitmap(source: ImageBitmap): Promise<ImageBitmap | null> {
  if (typeof createImageBitmap !== "function") return null;
  let canvas: OffscreenCanvas | HTMLCanvasElement | null = null;
  let ctx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D | null = null;
  if (typeof OffscreenCanvas !== "undefined") {
    canvas = new OffscreenCanvas(source.width, source.height);
    ctx = canvas.getContext("2d");
  } else if (typeof document !== "undefined") {
    const el = document.createElement("canvas");
    el.width = source.width;
    el.height = source.height;
    canvas = el;
    ctx = el.getContext("2d");
  }
  if (!canvas || !ctx) return null;
  try {
    ctx.drawImage(source, 0, 0);
    const data = ctx.getImageData(0, 0, source.width, source.height);
    const pixels = data.data;
    for (let i = 0; i < pixels.length; i += 4) {
      pixels[i] = 255 - pixels[i];
      pixels[i + 1] = 255 - pixels[i + 1];
      pixels[i + 2] = 255 - pixels[i + 2];
    }
    ctx.putImageData(data, 0, 0);
    return await createImageBitmap(canvas);
  } catch {
    return null;
  } finally {
    if ("width" in canvas) { canvas.width = 0; canvas.height = 0; }
  }
}

function geometryOf(resource: RhinoResource, origin: Vector3, uvScale: number) {
  if (resource.kind === "mesh" && !resource.uv) {
    return buildPlanarBoxGeometry(resource, IDENTITY_MATRIX, origin, uvScale);
  }
  const geometry = new BufferGeometry().setAttribute("position", new BufferAttribute(resource.position, 3));
  if (resource.index) geometry.setIndex(new BufferAttribute(resource.index, 1));
  if (resource.normal) geometry.setAttribute("normal", new BufferAttribute(resource.normal, 3));
  else if (resource.kind === "mesh") geometry.computeVertexNormals();
  if (resource.uv) geometry.setAttribute("uv", new BufferAttribute(resource.uv, 2));
  if (resource.color) geometry.setAttribute("color", new BufferAttribute(resource.color, 3));
  geometry.computeBoundingBox();
  return geometry;
}

function importedViews(document: RhinoDocument, transform: ThreeMatrix): NamedModelView[] {
  return document.views.map((view, index) => ({
    id: "rhino-view-" + index, name: view.name, source: "3dm", projection: view.projection,
    position: new Vector3(...view.position).applyMatrix4(transform).toArray(),
    target: new Vector3(...view.target).applyMatrix4(transform).toArray(),
    up: new Vector3(...view.up).transformDirection(transform).toArray(),
    verticalFovDeg: view.verticalFovDeg,
    height: view.height && view.height * (document.metersPerUnit ?? 1),
  }));
}

export async function buildRhinoScene(document: RhinoDocument, name: string, sha256: string | null,
  context: Pick<ImportContext, "signal" | "scope"> = {}, timings: Partial<Record<RhinoTiming, number>> = {}): Promise<ImportedScene> {
  const startedAt = performance.now();
  const scene = new Group();
  const geometry = new Map<number, BufferGeometry>();
  const projectedGeometries: BufferGeometry[] = [];
  const ownedMaterials = new Map<string, Material>();
  const bitmaps = new Map<RhinoTexture, ImageBitmap>();
  const invertedBitmaps = new Map<RhinoTexture, ImageBitmap>();
  const textures = new Map<string, Texture>();
  const warnings = new Set(document.warnings);
  let disposed = false;
  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const resource of geometry.values()) resource.dispose();
    for (const resource of projectedGeometries) resource.dispose();
    for (const material of ownedMaterials.values()) material.dispose();
    for (const texture of textures.values()) texture.dispose();
    for (const bitmap of bitmaps.values()) bitmap.close();
    for (const bitmap of invertedBitmaps.values()) bitmap.close();
    scene.clear();
    geometry.clear();
    projectedGeometries.length = 0;
    ownedMaterials.clear();
    textures.clear();
    bitmaps.clear();
    invertedBitmaps.clear();
  }
  try {
    const allAssets = new Set<RhinoTexture>(document.textures ?? []);
    for (const mat of document.materials) if (mat.texture) allAssets.add(mat.texture);
    const invertNeeded = new Set<RhinoTexture>();
    for (const mat of document.materials) {
      if (mat.alphaMap?.invertAlpha) {
        const asset = document.textures?.[mat.alphaMap.asset];
        if (asset) invertNeeded.add(asset);
      }
    }
    for (const asset of allAssets) {
      context.signal?.throwIfAborted();
      if (bitmaps.has(asset)) continue;
      try {
        const image = await createImageBitmap(new Blob([asset.bytes], { type: asset.mime }), { imageOrientation: "flipY" });
        bitmaps.set(asset, image);
        if (invertNeeded.has(asset)) {
          const inverted = await invertImageBitmap(image);
          if (inverted) invertedBitmaps.set(asset, inverted);
        }
      } catch {
        warnings.add("A textura embutida não pôde ser decodificada: " + asset.name);
      }
    }
    context.signal?.throwIfAborted();
    const layerByIndex = new Map(document.layers.map((layer) => [layer.index, layer]));
    const groupByIndex = new Map(document.groups.map((group) => [group.index, group]));
    const materialByIndex = new Map(document.materials.map((material) => [material.index, material]));
    const definitions = new Map(document.definitions.map((def) => [def.id, def]));
    const byGuid = new Map(document.objects.map((object) => [object.guid, object]));
    const layers: Record<string, LayerRecord> = Object.create(null);
    const groups: Record<string, GroupRecord> = Object.create(null);
    const materials: Record<string, MaterialRecord> = Object.create(null);
    const components: Record<string, ComponentRecord> = Object.create(null);
    const order: string[] = [], roots: string[] = [];
    const objectByComponentId = new Map<string, Object3D>();
    const ownerByObject = new WeakMap<Object3D, string>();
    const sourceByComponent = new Map<string, RhinoObject>();
    const partial = new Set<string>();
    const issues: RhinoIssue[] = [];
    const used = new Set<string>();
    let bounding: Box3 | null = null;
    let triangles = 0, vertices = 0, meshes = 0, rendered = 0, instances = 0;

    for (const layer of document.layers) {
      layers[layer.id] = { id: layer.id, parentId: layer.parent, name: layer.name, fullPath: layer.path || layer.name,
        colorHex: layer.color, defaultVisible: layer.visible, childLayerIds: [], elementIds: [] };
    }
    // Native layer records can refer to missing or cyclic parent chains.
    for (const record of Object.values(layers)) {
      const visited = new Set([record.id]);
      for (let parent = record.parentId; parent; parent = layers[parent]?.parentId) {
        if (visited.has(parent) || !layers[parent] || visited.size >= 256) {
          record.parentId = null;
          warnings.add("Uma relação inválida de sublayers foi ignorada.");
          break;
        }
        visited.add(parent);
      }
      if (record.parentId) layers[record.parentId].childLayerIds.push(record.id);
    }
    for (const record of Object.values(layers)) {
      const path: string[] = [];
      for (let layer: LayerRecord | undefined = record; layer; layer = layer.parentId ? layers[layer.parentId] : undefined) {
        path.unshift(layer.name);
      }
      record.fullPath = path.join("::");
    }
    for (const group of document.groups) {
      groups[group.id] = { id: group.id, parentId: null, name: group.name, childGroupIds: [], elementIds: [] };
    }
    for (const material of document.materials) {
      materials[material.id] = { id: material.id, name: material.name, colorHex: material.color, densityKgM3: null };
    }

    const scale = document.metersPerUnit ?? 1;
    const origin = new Vector3();
    function findAnchor(object: RhinoObject, matrix: ThreeMatrix, active = new Set<string>()): Vector3 | null {
      if (object.pieces.length) return new Vector3(...document.resources[object.pieces[0]].pivot).applyMatrix4(matrix);
      if (!object.instance || active.has(object.instance.definition) || active.size >= 24) return null;
      const { definition, matrix: pose } = object.instance;
      active.add(definition);
      const world = matrix.clone().multiply(new ThreeMatrix().fromArray(pose));
      for (const id of definitions.get(definition)?.members ?? []) {
        const entry = byGuid.get(id);
        if (!entry) continue;
        const anchor = findAnchor(entry, world, active);
        if (anchor) { active.delete(definition); return anchor; }
      }
      active.delete(definition);
      return null;
    }
    const topLevel = document.objects.filter((object) => !object.definitionMember);
    for (const object of topLevel) {
      const first = findAnchor(object, new ThreeMatrix());
      if (!first) continue;
      if (first.length() * scale > 1000) origin.copy(first);
      break;
    }
    const nativeTransform = sourceFrameToModel("Z", scale, origin.toArray());
    const worldFrame = new ThreeMatrix().fromArray(nativeTransform);
    scene.matrixAutoUpdate = false;
    scene.matrix.copy(worldFrame);
    const layerVisibility = new Map<string, boolean>();
    function layerIsVisible(id: string | null): boolean {
      if (!id) return true;
      const cached = layerVisibility.get(id);
      if (cached !== undefined) return cached;
      const layer = layers[id];
      const visible = !layer || (layer.defaultVisible && layerIsVisible(layer.parentId));
      layerVisibility.set(id, visible);
      return visible;
    }
    const scope: ModelScope = context.scope ?? {
      projectId: sha256 ?? name, modelId: globalThis.crypto?.randomUUID?.() ?? ("3dm-" + performance.timeOrigin + "-" + startedAt),
      revisionId: null,
    };
    const index = scopedIds(scope);

    const assetIds = new Map<RhinoTexture, number>();
    let nextAssetId = 0;
    const assetKey = (asset: RhinoTexture) => {
      let id = assetIds.get(asset);
      if (id === undefined) { id = nextAssetId++; assetIds.set(asset, id); }
      return id;
    };

    function resolveTexture(slot: RhinoTextureSlot | undefined, legacy: RhinoTexture | undefined, isColor: boolean): Texture | null {
      const asset = slot ? document.textures?.[slot.asset] ?? legacy : legacy;
      if (!asset) return null;
      const bitmap = slot?.invertAlpha ? invertedBitmaps.get(asset) : bitmaps.get(asset);
      if (!bitmap) return null;
      const wrapU = slot?.wrapU ?? "repeat";
      const wrapV = slot?.wrapV ?? "repeat";
      const repeat = slot?.repeat ?? [1, 1];
      const offset = slot?.offset ?? [0, 0];
      const rotationRad = slot?.rotationRad ?? 0;
      const key = JSON.stringify([assetKey(asset), isColor ? "srgb" : "lin", Boolean(slot?.invertAlpha), wrapU, wrapV, repeat, offset, rotationRad]);
      let map = textures.get(key);
      if (map) return map;
      map = new Texture(bitmap);
      map.name = asset.name;
      map.colorSpace = isColor ? SRGBColorSpace : NoColorSpace;
      map.wrapS = wrapU === "clamp" ? ClampToEdgeWrapping : RepeatWrapping;
      map.wrapT = wrapV === "clamp" ? ClampToEdgeWrapping : RepeatWrapping;
      map.repeat.set(repeat[0], repeat[1]);
      map.offset.set(offset[0], offset[1]);
      map.rotation = rotationRad;
      map.minFilter = LinearMipmapLinearFilter;
      map.magFilter = LinearFilter;
      map.generateMipmaps = true;
      map.anisotropy = 8;
      map.flipY = false;
      map.needsUpdate = true;
      textures.set(key, map);
      return map;
    }

    function visualMaterial(kind: RhinoResource["kind"], material: RhinoMaterial | undefined, objectColor: string, vertexColors: boolean) {
      const key = JSON.stringify([kind, material?.id, objectColor, vertexColors]);
      let cached = ownedMaterials.get(key);
      if (cached) return cached;
      const opacity = material?.opacity ?? 1;
      if (kind === "curve") {
        cached = new LineBasicMaterial({ color: new Color(objectColor), vertexColors, opacity, transparent: opacity < 0.999 });
      } else if (kind === "points") {
        cached = new PointsMaterial({ color: new Color(objectColor), vertexColors, opacity, transparent: opacity < 0.999, size: 4, sizeAttenuation: false });
      } else {
        const colorMap = resolveTexture(material?.map, material?.texture, true);
        const bumpMap = resolveTexture(material?.bumpMap, undefined, false);
        const roughnessMap = resolveTexture(material?.roughnessMap, undefined, false);
        const metalnessMap = resolveTexture(material?.metalnessMap, undefined, false);
        const alphaMap = resolveTexture(material?.alphaMap, undefined, false);
        const emissiveMap = resolveTexture(material?.emissiveMap, undefined, true);
        const transparent = opacity < 0.999 || Boolean(alphaMap);
        const baseRoughness = material?.roughness ?? 0.75;
        const baseMetalness = material?.metalness ?? 0;
        // Rhino albedo textures replace the fallback diffuse color instead of multiplying it.
        const color = colorMap ? new Color("#ffffff") : new Color(objectColor);
        const emissive = emissiveMap
          ? new Color(material?.emissiveColor ?? "#ffffff")
          : material?.emissiveColor ? new Color(material.emissiveColor) : new Color(0x000000);
        cached = new MeshStandardMaterial({
          color,
          vertexColors,
          opacity,
          transparent,
          depthWrite: !transparent,
          side: DoubleSide,
          roughness: roughnessMap && baseRoughness === 0 ? 1 : baseRoughness,
          metalness: metalnessMap && baseMetalness === 0 ? 1 : baseMetalness,
          map: colorMap,
          bumpMap,
          bumpScale: bumpMap ? 0.015 : 1,
          roughnessMap,
          metalnessMap,
          alphaMap,
          emissive,
          emissiveMap,
        });
      }
      cached.name = material?.name || objectColor;
      ownedMaterials.set(key, cached);
      return cached;
    }

    function attach(object: RhinoObject, parent: Group, parentId: string | null, parentWorld: ThreeMatrix,
      parentNativeWorld: ThreeMatrix,
      ancestorLook?: { material?: RhinoMaterial; color: string; visible: boolean; visualArq?: boolean }, active = new Set<string>()): Box3 {
      const id = parentId ? parentId + "/" + object.guid : object.guid;
      if (components[id]) return new Box3();
      used.add(object.guid);
      sourceByComponent.set(id, object);
      if (object.issue) {
        issues.push({ guid: object.guid, occurrenceId: id, name: object.name,
          layer: layerByIndex.get(object.layer)?.path ?? "", className: object.className, reason: object.issue });
        if (object.issue !== "approximation") partial.add(id);
      }
      const layer = layerByIndex.get(object.layer);
      const material = object.materialSource === "parent" ? ancestorLook?.material ?? materialByIndex.get(layer?.material ?? -1)
        : materialByIndex.get(object.materialSource === "object" ? object.materialIndex : layer?.material ?? -1);
      const color = object.colorSource === "object" ? object.objectColor
        : object.colorSource === "material" ? material?.color ?? layer?.color ?? object.objectColor
          : object.colorSource === "parent" ? ancestorLook?.color ?? layer?.color ?? object.objectColor
            : layer?.color ?? object.objectColor;
      const visible = object.visible && layerIsVisible(layer?.id ?? null) && (ancestorLook?.visible ?? true);
      const groupIds = object.groups.flatMap((group) => groupByIndex.get(group)?.id ?? []);
      const properties: Record<string, string | number | boolean | null> = {
        "Classe Rhino": object.className, "GUID Rhino": object.guid, "Bloqueado no Rhino": object.locked,
        "Visível no arquivo": object.visible, "Índice da camada": object.layer,
        "Origem da cor": object.colorSource, "Origem do material": object.materialSource,
      };
      if (object.instance) properties["Definição de bloco"] = object.instance.definition;
      const userText = Object.fromEntries(object.userText);
      for (const [key, value] of object.geometryText) userText["Geometria · " + key] = value;
      const record: ComponentRecord = {
        id, name: object.name, identity: importedComponentIdentity({ manifestName: object.name, glbNames: [], userText }),
        sourceObjectId: object.guid, category: "other", layerId: layer?.id ?? null, groupIds, materialId: material?.id ?? null,
        materialNames: material ? [material.name] : [], parentId, childIds: [], isComposite: Boolean(object.instance) || object.pieces.length > 1,
        isInstance: Boolean(object.instance) || Boolean(parentId), blockDefinitionId: object.instance?.definition ?? null,
        instancePath: parentId ? id : null, defaultVisible: visible, representationMissing: false,
        meshCount: 0, vertexCount: 0, triangleCount: 0, meshBoundsMeters: [0, 0, 0],
        meshMinMaxMeters: { min: [0, 0, 0], max: [0, 0, 0] },
        cad: { geometryType: parametricType[object.className] ?? "other", colorHex: color, isClosed: null, isValid: null,
          boundingBoxM: null, dimensions: null, areaM2: null, volumeM3: null, centroidM: null, explodeOffsetM: null,
          assemblyDirectionM: null, connectorIds: [], userText, properties, fabrication: null },
      };
      components[id] = record;
      order.push(id);
      if (parentId) components[parentId].childIds.push(id); else roots.push(id);
      if (layer) layers[layer.id].elementIds.push(id);
      for (const group of groupIds) groups[group].elementIds.push(id);

      const node = new Group();
      node.name = object.name;
      const world = parentWorld.clone();
      const nativeWorld = parentNativeWorld.clone();
      if (object.instance) {
        node.matrixAutoUpdate = false;
        node.matrix.fromArray(object.instance.matrix);
        world.multiply(node.matrix);
        nativeWorld.multiply(node.matrix);
      }
      const instanceDef = object.instance ? definitions.get(object.instance.definition) : undefined;
      const isVisualArq = Boolean(ancestorLook?.visualArq || object.visualArq || instanceDef?.visualArq);
      const isBlockMember = Boolean(parentId);
      const texMode = materialTextureMode(material);
      const own = new Box3();
      const pieceResources = object.pieces.map((pieceKey) => document.resources[pieceKey]);
      const uvCheck = texMode === "uv" && pieceResources.some((r) => r.kind === "mesh")
        ? shouldFallbackObjectUv(pieceResources, nativeWorld, isVisualArq, isBlockMember)
        : null;
      for (let pieceIdx = 0; pieceIdx < object.pieces.length; pieceIdx++) {
        const key = object.pieces[pieceIdx];
        const resource = pieceResources[pieceIdx];
        let buffer: BufferGeometry;
        const needsProjectedUv = resource.kind === "mesh" && (
          texMode === "wcs" ||
          Boolean(uvCheck && (uvCheck.objectFallback || uvCheck.pieceFallback[pieceIdx]))
        );
        if (needsProjectedUv) {
          const uvUnitScale = texMode === "wcs" ? 1 : scale;
          buffer = buildPlanarBoxGeometry(resource, nativeWorld, origin, uvUnitScale);
          projectedGeometries.push(buffer);
        } else {
          let cached = geometry.get(key);
          if (!cached) { cached = geometryOf(resource, origin, scale); geometry.set(key, cached); }
          buffer = cached;
        }
        const displayColor = resource.kind === "mesh" ? material?.color ?? color : color;
        const surface = visualMaterial(resource.kind, material, displayColor, Boolean(resource.color));
        const item = resource.kind === "curve" ? new Line(buffer, surface)
          : resource.kind === "points" ? new Points(buffer, surface) : new Mesh(buffer, surface);
        item.name = object.name;
        if (resource.kind === "curve") {
          if (resource.curveApproximate !== undefined) item.userData.akgRhinoCurveApproximate = resource.curveApproximate;
          if (resource.circularCenter) item.userData.akgRhinoCenter = {
            local: resource.circularCenter.point.map((coordinate, axis) => coordinate - resource.pivot[axis]),
            recognized: resource.circularCenter.recognized,
          };
        }
        item.position.set(...resource.pivot);
        item.updateMatrix();
        node.add(item);
        ownerByObject.set(item, id);
        if (buffer.boundingBox) own.union(buffer.boundingBox.clone().applyMatrix4(world.clone().multiply(item.matrix)));
        if (resource.kind === "mesh") record.meshCount++;
        record.triangleCount += (resource.index?.length ?? 0) / 3;
        record.vertexCount += resource.position.length / 3;
      }
      const instance = object.instance;
      if (instance) {
        instances++;
        if (!active.has(instance.definition) && active.size < 24) {
          active.add(instance.definition);
          for (const member of definitions.get(instance.definition)?.members ?? []) {
            const entry = byGuid.get(member);
            if (entry) own.union(attach(entry, node, id, world, nativeWorld, { material, color, visible, visualArq: isVisualArq }, active));
          }
          active.delete(instance.definition);
        }
      }
      record.representationMissing = own.isEmpty();
      if (record.representationMissing && instance && !object.issue) {
        issues.push({ guid: object.guid, occurrenceId: id, name: object.name, className: object.className,
          layer: layer?.path ?? "", reason: "missing-definition" });
        partial.add(id);
      }
      if (!own.isEmpty()) {
        record.meshBoundsMeters = own.getSize(new Vector3()).toArray();
        record.meshMinMaxMeters = { min: own.min.toArray(), max: own.max.toArray() };
        rendered++;
      }
      meshes += record.meshCount;
      vertices += record.vertexCount;
      triangles += record.triangleCount;
      // Empty semantic nodes remain selectable in the tree and have no scene proxy.
      if (node.children.length) {
        parent.add(node);
        objectByComponentId.set(id, node);
        ownerByObject.set(node, id);
      }
      return own;
    }

    for (const object of topLevel) {
      const bounds = attach(object, scene, null, worldFrame, IDENTITY_MATRIX);
      if (bounds.isEmpty()) continue;
      if (bounding) bounding.union(bounds); else bounding = bounds;
    }
    // Retain unsupported or unplaced definitions in the diagnostic without placing them at the world origin.
    for (const object of document.objects) if (!used.has(object.guid) && object.issue) {
      issues.push({ guid: object.guid, name: object.name, layer: layerByIndex.get(object.layer)?.path ?? "",
        className: object.className, reason: object.issue });
    }
    scene.updateMatrixWorld(true);

    const graph: ViewerSceneGraph = {
      mode: "rhino", fileName: name, fileSizeBytes: document.bytes, projectTitle: name, revisionId: null, geometryKind: "unknown",
      scaleDenominator: null, displayUnit: document.units === "mm" || document.units === "cm" ? document.units : "m",
      sourceApplication: document.application || "Rhinoceros", sourceUnit: document.units,
      totalNodes: order.length, totalMeshes: meshes, totalVertices: vertices, totalTriangles: triangles,
      sceneBoundsMeters: bounding ? bounding.getSize(new Vector3()).toArray() : [0, 0, 0],
      components, componentOrder: order, rootComponentIds: roots, layers,
      rootLayerIds: Object.values(layers).filter((layer) => !layer.parentId).map((layer) => layer.id),
      groups, rootGroupIds: Object.keys(groups), materials,
      diagnostics: { sha256Verified: null, nodeMatchStrategy: "extras", warnings: [...warnings], matchedCount: rendered },
    };
    const packageModel: LoadedScenePackage = {
      binarySha256: sha256, sceneGraph: graph, objectByComponentId,
      model: { scene, bounds: bounding ?? new Box3(new Vector3(-0.5, -0.5, -0.5), new Vector3(0.5, 0.5, 0.5)),
        sourceNames: new WeakMap(), dispose },
      resolveComponentId(object) { return object ? ownerByObject.get(object) ?? null : null; },
      dispose,
    };
    const normal = normalizeGltf(packageModel, scope, false);
    const { complexity, capabilities, ...normalized } = normal;
    const entities: SemanticEntity[] = [];
    const relationships: SemanticRelationship[] = normalized.relationships.map((relationship) =>
      relationship.kind === "group" ? { ...relationship, sourceClass: "RhinoGroup" } : relationship);
    const entityId = (id: string) => index("entity", "component:" + id);
    const layerId = (id: string) => index("entity", "rhino-layer:" + id);
    const definitionId = (id: string) => index("entity", "rhino-definition:" + id);
    const memberId = (id: string) => index("entity", "rhino-definition-object:" + id);
    const declared = (name: string, value: string | boolean | number): PropertySet["properties"][number] => ({ name, value, origin: "declared" });
    const userSets = (object: RhinoObject): PropertySet[] => [
      { name: "User Text · objeto", kind: "properties", properties: object.userText.map(([key, value]) => declared(key, value)) },
      { name: "User Text · geometria", kind: "properties", properties: object.geometryText.map(([key, value]) => declared(key, value)) },
    ].filter(({ properties }) => properties.length) as PropertySet[];

    for (const [id, object] of sourceByComponent) {
      const record = components[id];
      const idInCore = entityId(id);
      entities.push({ id: idInCore, name: object.name, className: object.className,
        sourceIds: [{ scheme: "rhinoGuid", scope: "persistent", value: object.guid }], propertySets: userSets(object),
        attributes: Object.entries(record.cad!.properties).map(([key, value]) => ({ name: key, value, origin: "declared" })) });
      if (record.parentId) relationships.push({ kind: "composition", sourceId: entityId(record.parentId), targetId: idInCore });
      if (record.layerId) relationships.push({ kind: "containment", sourceId: layerId(record.layerId), targetId: idInCore, sourceClass: "RhinoLayer" });
      if (object.instance && definitions.has(object.instance.definition)) {
        relationships.push({ kind: "occurrence-of", sourceId: idInCore, targetId: definitionId(object.instance.definition), sourceClass: "InstanceReference" });
      }
      if (object.definitionMember) relationships.push({ kind: "occurrence-of", sourceId: idInCore, targetId: memberId(object.guid) });
    }
    for (const object of document.objects) if (object.definitionMember) {
      entities.push({ id: memberId(object.guid), name: object.name, className: object.className,
        sourceIds: [{ scheme: "rhinoGuid", scope: "persistent", value: object.guid }], propertySets: userSets(object) });
    }
    for (const definition of document.definitions) {
      const id = definitionId(definition.id);
      entities.push({ id, name: definition.name, className: "InstanceDefinition",
        sourceIds: [{ scheme: "rhinoGuid", scope: "persistent", value: definition.id }] });
      for (const member of definition.members) if (byGuid.get(member)?.definitionMember) {
        relationships.push({ kind: "composition", sourceId: id, targetId: memberId(member), sourceClass: "InstanceDefinition" });
      }
    }
    for (const layer of document.layers) {
      const id = layerId(layer.id);
      entities.push({ id, name: layer.name, className: "Layer", sourceIds: [{ scheme: "rhinoGuid", scope: "persistent", value: layer.id }],
        attributes: [declared("Índice", layer.index), declared("Caminho", layer.path), declared("Visível", layer.visible),
          declared("Bloqueada", layer.locked), declared("Cor", layer.color), declared("Índice do material", layer.material)] });
      const parent = layers[layer.id]?.parentId;
      if (parent) relationships.push({ kind: "composition", sourceId: layerId(parent), targetId: id, sourceClass: "RhinoLayer" });
    }
    for (const group of document.groups) {
      const id = index("entity", "group:" + group.id);
      entities.push({ id, name: group.name, className: "Group", sourceIds: [{ scheme: "rhinoGuid", scope: "persistent", value: group.id }] });
    }
    const views = importedViews(document, worldFrame);
    const visibleByEntity = new Map(order.map((id) => [entityId(id), components[id].defaultVisible]));
    const visibleByGeometry = new Map(normalized.links.map((link) => [link.geometryId, visibleByEntity.get(link.entityId)]));
    const shapes: GeometryRepresentation[] = normalized.geometry.map((shape) => ({
      ...shape, initiallyVisible: visibleByGeometry.get(shape.id) ?? shape.initiallyVisible,
    }));
    const data: ModelData = { ...normalized, scope, entities, relationships, geometry: shapes, namedViews: views,
      documentProperties: [{ name: "User Text · documento", kind: "properties", properties: document.documentText.map(([k, v]) => declared(k, v)) }],
      bounds: bounding ? { min: bounding.min.toArray(), max: bounding.max.toArray() } : undefined,
      source: { format: "3dm", name, byteLength: document.bytes, sha256, application: graph.sourceApplication,
        schema: String(document.version), units: document.units, metersPerUnit: document.metersPerUnit, upAxis: "Z",
        origin: origin.toArray(), sourceToModel: document.metersPerUnit === null ? undefined : nativeTransform },
    };
    const normalization = performance.now() - startedAt;
    return {
      ...packageModel, data, nativeSource: data.source,
      capabilities: { ...capabilities, geometry: bounding ? (partial.size ? "partial" : "available") : "unavailable",
        semanticEntities: "available", relationships: relationships.length ? "available" : "unavailable",
        propertySets: entities.some((entity) => entity.propertySets?.length) ? "available" : "unavailable",
        layers: document.layers.length ? "available" : "unavailable", instances: instances ? "available" : "unavailable",
        measurement: document.metersPerUnit && meshes ? "derived" : "unavailable",
        sectioning: meshes ? "derived" : "unavailable", revisionComparison: document.metersPerUnit && meshes ? "partial" : "unavailable",
        fabrication: "unavailable", cost: "unavailable", catalog: "unavailable", documentation: "unavailable", assembly: "unavailable" },
      complexity: { ...complexity, entities: entities.length },
      timings: { validation: timings.validation, parsing: timings.parsing, normalization },
      rhino: { version: document.version, objects: document.objects.length, rendered, blocks: definitions.size,
        layers: document.layers.length, instances, groups: document.groups.length,
        curves: document.objects.filter((object) => object.className.endsWith("Curve")).length,
        issues, warnings: [...warnings], partial: Boolean(partial.size || issues.some((issue) =>
          issue.reason !== "approximation") || warnings.size), timings: { ...timings, normalization } },
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
