"use client";

import { useClashVisual } from "../state/clash-visual";

const noRaycast = () => {};
export function ClashEvidenceOverlay({ revision, size }: { revision: string; size: number }) {
  const marker = useClashVisual((state) => state.marker);
  if (!marker || marker.revision !== revision) return null;
  const [a, b] = marker.points;
  return <group userData={{ ggInspectionHelper: "clash" }}>
    <lineSegments raycast={noRaycast} renderOrder={20}>
      <bufferGeometry><bufferAttribute attach="attributes-position" args={[new Float32Array([...a, ...b]), 3]} /></bufferGeometry>
      <lineBasicMaterial color="#e0a020" depthTest={false} depthWrite={false} />
    </lineSegments>
    <mesh raycast={noRaycast} position={[...a]} renderOrder={20}>
      <sphereGeometry args={[size, 8, 6]} />
      <meshBasicMaterial color="#1274bc" depthTest={false} depthWrite={false} />
    </mesh>
    <mesh raycast={noRaycast} position={[...b]} renderOrder={20}>
      <sphereGeometry args={[size * 0.65, 8, 6]} />
      <meshBasicMaterial color="#d67826" depthTest={false} depthWrite={false} />
    </mesh>
  </group>;
}
