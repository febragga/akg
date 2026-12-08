import type { ModelCapabilities, ModelData, ModelFormat, ModelScope } from "./model.ts";

export const defaultImportLimits = {
  sourceBytes: 200 * 1024 ** 2,
  jsonBytes: 24 * 1024 ** 2,
  accessorElements: 16_000_000,
  totalAccessorElements: 32_000_000,
  expandedTriangles: 24_000_000,
  declaredBufferBytes: 320 * 1024 ** 2,
  texturePixels: 192 * 1024 ** 2,
  textureEdge: 8192,
};
export type ImportLimits = Readonly<typeof defaultImportLimits>;

export interface ImportSource {
  readonly name: string;
  readonly bytes: ArrayBuffer;
  readonly manifest?: ArrayBuffer;
}
export type ImportPhase = "validation" | "wasm" | "parsing" | "extraction" | "normalization" | "complete";
export interface ImportProgress {
  readonly phase: ImportPhase;
  readonly fraction?: number;
}
export interface ImportContext {
  readonly signal?: AbortSignal;
  readonly onProgress?: (progress: ImportProgress) => void;
  readonly limits: ImportLimits;
  readonly scope?: ModelScope;
  readonly timeoutMs?: number;
  readonly retainedBytes?: number;
}

export interface ImportResourceHandle {
  dispose(): void;
}
export interface ImportResult extends ImportResourceHandle {
  readonly data: ModelData;
  readonly capabilities: ModelCapabilities;
  readonly timings: Readonly<Partial<Record<ImportPhase, number>>>;
}

export interface ModelImporter<Result extends ImportResult> {
  readonly formats: readonly ModelFormat[];
  import(source: ImportSource, format: ModelFormat, context: ImportContext): Promise<Result>;
}

type ImportErrorCode = "UNKNOWN_FORMAT" | "UNSUPPORTED_FORMAT" | "RESOURCE_LIMIT";

export class ImportError extends Error {
  readonly code: ImportErrorCode;

  constructor(code: ImportErrorCode, message: string) {
    super(message);
    this.name = "ImportError";
    this.code = code;
  }
}

const fileFormats = new Set<ModelFormat>(["glb", "gltf", "ifc", "3dm", "skp"]);

export function detectModelFormat({ name, bytes }: ImportSource): ModelFormat | null {
  if (bytes.byteLength >= 4 && new DataView(bytes).getUint32(0, true) === 0x46546c67) return "glb";
  const prefix = new TextDecoder().decode(new Uint8Array(bytes, 0, Math.min(bytes.byteLength, 128))).trimStart();
  if (prefix.startsWith("ISO-10303-21;")) return "ifc";
  if (prefix.startsWith("3D Geometry File Format")) return "3dm";
  const suffix = name.split(".").at(-1)?.toLowerCase() as ModelFormat | undefined;
  if (suffix && fileFormats.has(suffix)) return suffix;
  return prefix.startsWith("{") ? "gltf" : null;
}

export class ImportRegistry<Result extends ImportResult> {
  private readonly adapters = new Map<ModelFormat, ModelImporter<Result>>();

  register(adapter: ModelImporter<Result>): void {
    for (const format of adapter.formats) {
      if (this.adapters.has(format)) throw new Error(`Já existe um importador para ${format}.`);
    }
    for (const format of adapter.formats) this.adapters.set(format, adapter);
  }

  async open(source: ImportSource, options: Partial<ImportContext> = {}): Promise<Result> {
    const limits = { ...defaultImportLimits, ...options.limits };
    options.signal?.throwIfAborted();
    if (source.bytes.byteLength > limits.sourceBytes) {
      throw new ImportError("RESOURCE_LIMIT", `O arquivo excede ${limits.sourceBytes / 1024 ** 2} MiB.`);
    }
    const format = detectModelFormat(source);
    if (!format) throw new ImportError("UNKNOWN_FORMAT", "Formato de modelo desconhecido.");
    const adapter = this.adapters.get(format);
    if (!adapter) throw new ImportError("UNSUPPORTED_FORMAT", `Formato .${format} indisponível nesta versão.`);
    const result = await adapter.import(source, format, { ...options, limits });
    try {
      options.signal?.throwIfAborted();
      options.onProgress?.({ phase: "complete", fraction: 1 });
      return result;
    } catch (error) {
      result.dispose();
      throw error;
    }
  }
}
