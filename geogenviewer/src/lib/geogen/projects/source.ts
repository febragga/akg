import type { BufferGeometry, Material, Object3D } from "three";
import type { LoadedScenePackage } from "../importers/package.ts";

interface SourceNode {
  parent: number;
  object: Object3D;
  geometry?: BufferGeometry;
  material?: Material | Material[];
  matrix: number[];
  position: number[];
  rotation: number[];
  scale: number[];
  matrixAutoUpdate: boolean;
  visible: boolean;
  castShadow: boolean;
  receiveShadow: boolean;
  owner: string | null;
}

export const libraryHint = "geogenviewer:processed-projects";
const sources = new WeakMap<LoadedScenePackage, SourceNode[]>();

// Capture the normalized import before viewport effects change materials, poses and visibility.
export function rememberProjectSource(project: LoadedScenePackage) {
  if (sources.has(project)) return sources.get(project)!;
  const rows: SourceNode[] = [];
  const parents = new WeakMap<Object3D, number>();
  project.model.scene.traverse((object) => {
    const drawable = object as Object3D & { geometry?: BufferGeometry; material?: Material | Material[] };
    const parent = object.parent ? parents.get(object.parent) ?? -1 : -1;
    parents.set(object, rows.length);
    if (object.matrixAutoUpdate) object.updateMatrix();
    rows.push({ parent, object, geometry: drawable.geometry, material: drawable.material,
      matrix: object.matrix.toArray(), position: object.position.toArray(), rotation: object.quaternion.toArray(),
      scale: object.scale.toArray(), matrixAutoUpdate: object.matrixAutoUpdate, visible: object.visible, castShadow: object.castShadow, receiveShadow: object.receiveShadow,
      owner: project.resolveComponentId(object) });
  });
  sources.set(project, rows);
  return rows;
}
