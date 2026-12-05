import { BufferGeometry, Color, Float32BufferAttribute, LineBasicMaterial, LineSegments } from "three";
import { axisNormals, cadAxes, type CadAxis } from "../../../lib/geogen/inspection/sections.ts";
import { SPATIAL_PALETTES, type SpatialTheme } from "./spatial-colors.ts";

export interface CadAxisSegment {
  axis: CadAxis;
  end: readonly [number, number, number];
  color: string;
}

/**
 * Pure descriptor for CAD global Z-up origin axes mapped into Three.js Y-up world space:
 *   +X (mineral red)  -> [length, 0, 0]
 *   +Y (sage green)   -> [0, 0, -length]  (points UP in standard orthographic Top view)
 *   +Z (steel blue)   -> [0, length, 0]   (points vertically UP / toward viewer in Top view)
 */
export function buildCadAxesDescriptor(length: number, theme: SpatialTheme = "light"): CadAxisSegment[] {
  const palette = SPATIAL_PALETTES[theme].axis;
  return cadAxes.map((axis) => {
    const [nx, ny, nz] = axisNormals[axis];
    return {
      axis,
      end: [nx * length, ny * length, nz * length] as const,
      color: palette[axis],
    };
  });
}

export function createCadAxesObject(length: number, theme: SpatialTheme = "light"): LineSegments {
  const segments = buildCadAxesDescriptor(length, theme);
  const positions: number[] = [];
  const colors: number[] = [];
  const color = new Color();

  for (const segment of segments) {
    color.set(segment.color);
    positions.push(0, 0, 0, segment.end[0], segment.end[1], segment.end[2]);
    colors.push(color.r, color.g, color.b, color.r, color.g, color.b);
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));

  const material = new LineBasicMaterial({
    vertexColors: true,
    toneMapped: false,
  });

  const lines = new LineSegments(geometry, material);
  lines.name = "akg-cad-axes-helper";
  lines.userData.ggInspectionHelper = "axes";
  return lines;
}

export function disposeCadAxesObject(lines: LineSegments): void {
  lines.geometry.dispose();
  if (Array.isArray(lines.material)) {
    for (const mat of lines.material) mat.dispose();
  } else {
    lines.material.dispose();
  }
}
