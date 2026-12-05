import type { CadAxis } from "../../../lib/geogen/inspection/sections";

export type SpatialTheme = "light" | "dark" | "blueprint";

export interface SpatialAxisColors {
  /** Accent stroke for 3D origin axes, overlay guides, and ΔXYZ indicators */
  axis: Record<CadAxis, string>;
  /** Axis-based Navigation Cube primary (+axis) face fill */
  cubePositive: Record<CadAxis, string>;
  /** Axis-based Navigation Cube opposite (-axis) face fill */
  cubeNegative: Record<CadAxis, string>;
  /** Subtle colored face border for Navigation Cube */
  cubeStroke: Record<CadAxis, string>;
  /** Text ink on axis-tinted Navigation Cube faces */
  cubeInk: Record<CadAxis, string>;
}

/**
 * Single source of truth for AKG spatial XYZ axis colors.
 * Soft mineral architectural palette harmonizing with AKG steel blue (#24668B / #B5DAF2):
 *   X — Mineral Red   (#CE9999 / #795356)
 *   Y — Sage Green    (#A0C1A3 / #4C6956)
 *   Z — Steel Blue    (#98C4E1 / #416F8C)
 */
export const SPATIAL_PALETTES: Record<SpatialTheme, SpatialAxisColors> = {
  light: {
    axis: {
      X: "#b54b4d",
      Y: "#3a7652",
      Z: "#24668b",
    },
    cubePositive: {
      X: "#f0dede",
      Y: "#e1ece3",
      Z: "#dceaf4",
    },
    cubeNegative: {
      X: "#e5cbcc",
      Y: "#d0e1d3",
      Z: "#c7ddeb",
    },
    cubeStroke: {
      X: "#b87a7c",
      Y: "#6f9b78",
      Z: "#5d93b5",
    },
    cubeInk: {
      X: "#5c2527",
      Y: "#1f472e",
      Z: "#17425c",
    },
  },
  dark: {
    axis: {
      X: "#ce9999",
      Y: "#a0c1a3",
      Z: "#98c4e1",
    },
    cubePositive: {
      X: "#795356",
      Y: "#4c6956",
      Z: "#416f8c",
    },
    cubeNegative: {
      X: "#624245",
      Y: "#3c5445",
      Z: "#335870",
    },
    cubeStroke: {
      X: "#ce9999",
      Y: "#a0c1a3",
      Z: "#98c4e1",
    },
    cubeInk: {
      X: "#f7ebeb",
      Y: "#ebf4ec",
      Z: "#eaf4fb",
    },
  },
  blueprint: {
    axis: {
      X: "#df9c9e",
      Y: "#9ac8a5",
      Z: "#98c4e1",
    },
    cubePositive: {
      X: "#4f3a4a",
      Y: "#295252",
      Z: "#1e5078",
    },
    cubeNegative: {
      X: "#3f2e3d",
      Y: "#204345",
      Z: "#173f61",
    },
    cubeStroke: {
      X: "#df9c9e",
      Y: "#9ac8a5",
      Z: "#98c4e1",
    },
    cubeInk: {
      X: "#f6e6e7",
      Y: "#e3f5e8",
      Z: "#e3f2fc",
    },
  },
};

export function resolveSpatialTheme(element?: Element | null): SpatialTheme {
  if (typeof window === "undefined") return "light";
  const viewport = element?.closest?.(".gg-viewport") ?? document.querySelector(".gg-viewport");
  const modeBg = viewport?.getAttribute("data-mode-background");
  if (modeBg === "blueprint") return "blueprint";
  if (modeBg === "mono" || modeBg === "dither" || modeBg === "neutral") return "light";
  const meta = document.querySelector('meta[name="color-scheme"]')?.getAttribute("content");
  const isDark =
    meta === "dark" ||
    (meta !== "light" && window.matchMedia?.("(prefers-color-scheme: dark)").matches);
  return isDark ? "dark" : "light";
}

export function resolveSpatialPalette(element?: Element | null): SpatialAxisColors {
  return SPATIAL_PALETTES[resolveSpatialTheme(element)];
}
