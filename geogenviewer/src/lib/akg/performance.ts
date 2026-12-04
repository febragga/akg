export type PerformanceProfile = "auto" | "performance" | "balanced" | "high";
export type EffectiveProfile = Exclude<PerformanceProfile, "auto">;

export interface ModelComplexity {
  readonly objects: number;
  readonly entities: number;
  readonly geometries: number;
  readonly instances: number;
  readonly vertices: number;
  readonly triangles: number;
  readonly curves: number;
  readonly materials: number;
  readonly textures: number;
  readonly texturePixels: number;
  readonly depth: number;
  readonly estimatedDrawCalls: number;
  readonly estimatedGeometryBytes: number;
  readonly estimatedTextureGpuBytes: number;
}

export interface DeviceCapabilities {
  readonly viewport: readonly [number, number];
  readonly pixelRatio: number;
  readonly touchPoints: number;
  readonly coarsePointer: boolean;
  readonly logicalProcessors: number | null;
  readonly memoryGiB: number | null;
  readonly workers: boolean;
  readonly wasm: boolean;
}

export function browserCapabilities(browser: Window): DeviceCapabilities {
  const navigator = browser.navigator as Navigator & { deviceMemory?: number };
  return {
    viewport: [browser.innerWidth, browser.innerHeight],
    pixelRatio: browser.devicePixelRatio,
    touchPoints: navigator.maxTouchPoints,
    coarsePointer: browser.matchMedia("(any-pointer: coarse)").matches,
    logicalProcessors: navigator.hardwareConcurrency || null,
    memoryGiB: navigator.deviceMemory ?? null,
    workers: typeof Worker !== "undefined",
    wasm: typeof WebAssembly !== "undefined",
  };
}

export function initialProfile(
  chosen: PerformanceProfile,
  complexity: Pick<ModelComplexity, "estimatedGeometryBytes" | "estimatedTextureGpuBytes">,
  device: Pick<DeviceCapabilities, "memoryGiB" | "logicalProcessors">,
  large: boolean,
): EffectiveProfile {
  if (chosen !== "auto") return chosen;
  const budgetBytes = (device.memoryGiB !== null && device.memoryGiB <= 4 ? 96 : 192) * 1024 ** 2;
  if (large || (device.logicalProcessors !== null && device.logicalProcessors <= 2) ||
      complexity.estimatedGeometryBytes + complexity.estimatedTextureGpuBytes >= budgetBytes) return "performance";
  return "balanced";
}

/** Consumes only consecutive rendered frames. Gaps represent idle time and reset the sample window. */
export function createFrameMonitor(initial: EffectiveProfile) {
  let quality = initial;
  let frames = 0;
  let elapsed = 0;
  let slowWindows = 0;
  let fastWindows = 0;
  let lastChange = 0;
  return {
    sample(seconds: number, now: number, ceiling: EffectiveProfile) {
      if (seconds <= 0 || seconds > 0.25) {
        frames = elapsed = slowWindows = fastWindows = 0;
        return null;
      }
      frames++;
      elapsed += seconds;
      if (elapsed < 2) return null;
      const fps = frames / elapsed;
      frames = elapsed = 0;
      slowWindows = fps < 26 ? slowWindows + 1 : 0;
      fastWindows = fps >= 48 ? fastWindows + 1 : 0;
      if (now - lastChange >= 8000) {
        const next = slowWindows >= 2 && quality !== "performance" ? "performance"
          : fastWindows >= 3 && quality === "performance" ? ceiling : quality;
        if (next !== quality) {
          quality = next;
          lastChange = now;
          slowWindows = fastWindows = 0;
        }
      }
      return { fps, quality };
    },
  };
}
