import { Matrix4, type InstancedMesh, type Mesh } from "three";
import type { LoadedScenePackage } from "../../../lib/geogen/importers/package";
import type { CollisionSource } from "../../../lib/akg/interaction/spatial-query";
import type { SceneDisplay } from "./display";

type Provider = { model: LoadedScenePackage; sources: (slot: number) => Iterable<CollisionSource> };
let provider: Provider | null = null;

export function bindWalkCollision(model: LoadedScenePackage, display: SceneDisplay, prepare: (slot: number) => void) {
  const binding = { model, sources: (slot: number) => {
    prepare(slot);
    model.model.scene.updateMatrixWorld(true);
    return sources(model, display);
  } };
  provider = binding;
  return () => { if (provider === binding) provider = null; };
}

export function walkCollisionSources(model: LoadedScenePackage, slot: number) {
  if (provider?.model !== model) throw new Error("A geometria da vista ainda está sendo preparada.");
  return provider.sources(slot);
}

const nonphysical = /^class:Ifc(Space|OpeningElement|VirtualElement|SpatialZone|Annotation|Grid|DistributionPort)$/i;

function* sources(model: LoadedScenePackage, display: SceneDisplay): Iterable<CollisionSource> {
  for (const { object, id } of display.selectionObjects((id) => model.sceneGraph.mode === "ifc" &&
    Boolean(model.sceneGraph.components[id]?.groupIds.some((group) => nonphysical.test(group))))) {
    const mesh = object as Mesh;
    if (!mesh.isMesh || !mesh.geometry?.getAttribute("position")) continue;
    if ("isSkinnedMesh" in mesh || mesh.morphTargetInfluences?.some((weight) => weight !== 0)) {
      throw new Error("A representação visível contém deformações incompatíveis com o índice de colisão.");
    }
    if ((mesh as InstancedMesh).isInstancedMesh) {
      const instances = mesh as InstancedMesh;
      const matrix = new Matrix4();
      for (let instance = 0; instance < instances.count; instance++) {
        instances.getMatrixAt(instance, matrix);
        yield { id, instance, geometry: mesh.geometry, matrix: matrix.clone().premultiply(mesh.matrixWorld) };
      }
    } else {
      yield { id, geometry: mesh.geometry, matrix: mesh.matrixWorld.clone() };
    }
  }
}
