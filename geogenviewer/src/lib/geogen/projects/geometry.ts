import { Box3, BufferAttribute, BufferGeometry, InterleavedBuffer, InterleavedBufferAttribute, Vector3 } from "three";
import { finiteTuple, invalidProject, type resourceCollector } from "./resources.ts";

const arrays = { Int8Array, Uint8Array, Uint8ClampedArray, Int16Array, Uint16Array, Uint32Array, Int32Array, Float32Array, Float64Array };
type AttributeArray = InstanceType<(typeof arrays)[keyof typeof arrays]>;
type Attribute = BufferAttribute | InterleavedBufferAttribute;
export interface AttributeDesc {
  hash: string; type: keyof typeof arrays; itemSize: number; size: number;
  stride?: number; offset?: number; normalized: boolean;
}
export interface GeometryDesc {
  attributes: Record<string, AttributeDesc>;
  index?: AttributeDesc;
  morph: Record<string, AttributeDesc[]>;
  morphRelative: boolean;
  groups: { start: number; count: number; materialIndex?: number }[];
  range: [number, number | null];
  bounds?: { min: number[]; max: number[] };
}

export function captureGeometry(collector: ReturnType<typeof resourceCollector>) {
  const definitions: GeometryDesc[] = [];
  const bufferIds = new WeakMap<AttributeArray, string>();
  const geometryIds = new WeakMap<BufferGeometry, number>();
  async function describe(attr: Attribute): Promise<AttributeDesc> {
    const interleaved = (attr as InterleavedBufferAttribute).isInterleavedBufferAttribute ? attr as InterleavedBufferAttribute : null;
    if ((attr as BufferAttribute & { isFloat16BufferAttribute?: boolean }).isFloat16BufferAttribute) {
      throw new Error("A representação processada ainda não aceita atributos em meia precisão.");
    }
    const array = (interleaved ? interleaved.data.array : attr.array) as AttributeArray;
    const type = array.constructor.name as keyof typeof arrays;
    if (!Object.hasOwn(arrays, type)) throw invalidProject();
    let hash = bufferIds.get(array);
    if (!hash) {
      // Hash the exact typed-array range, including any shared interleaved components.
      const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
      hash = await collector.add(new Blob([bytes as Uint8Array<ArrayBuffer>]), "buffer");
      bufferIds.set(array, hash);
    }
    return { hash, type, itemSize: attr.itemSize, size: array.length, stride: interleaved?.data.stride,
      offset: interleaved?.offset, normalized: attr.normalized };
  }
  return { definitions, describe, async add(geometry: BufferGeometry) {
    const previous = geometryIds.get(geometry);
    if (previous !== undefined) return previous;
    const attributes: Record<string, AttributeDesc> = Object.create(null);
    const morph: GeometryDesc["morph"] = Object.create(null);
    for (const [key, attribute] of Object.entries(geometry.attributes)) attributes[key] = await describe(attribute);
    for (const [key, list] of Object.entries(geometry.morphAttributes)) {
      morph[key] = [];
      for (const item of list ?? []) morph[key].push(await describe(item));
    }
    const index = geometry.index ? await describe(geometry.index) : undefined;
    const id = definitions.length;
    definitions.push({ attributes, index, morph, morphRelative: geometry.morphTargetsRelative, groups: geometry.groups,
      range: [geometry.drawRange.start, Number.isFinite(geometry.drawRange.count) ? geometry.drawRange.count : null],
      bounds: geometry.boundingBox && !geometry.boundingBox.isEmpty() ?
        { min: geometry.boundingBox.min.toArray(), max: geometry.boundingBox.max.toArray() } : undefined });
    geometryIds.set(geometry, id);
    return id;
  } };
}

function integer(value: unknown, min = 0, max = Number.MAX_SAFE_INTEGER): value is number {
  return Number.isSafeInteger(value) && Number(value) >= min && Number(value) <= max;
}

export function restoreGeometry(definitions: GeometryDesc[], read: (hash: string, kind: "buffer") => Promise<Blob>,
  debit: (cpu: number, gpu: number) => void) {
  const buffers = new Map<string, ArrayBuffer>();
  const geometries = new Map<number, BufferGeometry>();
  const shared = new Map<string, InterleavedBuffer>();
  const verifiedFloatViews = new Set<string>();
  async function attribute(data: AttributeDesc) {
    if (!data || !Object.hasOwn(arrays, data.type) || !integer(data.itemSize, 1, 16) ||
        !integer(data.size, 1, 64_000_000) || typeof data.normalized !== "boolean") throw invalidProject();
    const Constructor = arrays[data.type];
    const size = data.size * Constructor.BYTES_PER_ELEMENT;
    let buffer = buffers.get(data.hash);
    if (!buffer) {
      const blob = await read(data.hash, "buffer");
      if (blob.size !== size) throw invalidProject();
      debit(size, size);
      buffer = await blob.arrayBuffer();
      buffers.set(data.hash, buffer);
    } else if (buffer.byteLength !== size) throw invalidProject();
    if (data.type === "Float32Array" || data.type === "Float64Array") {
      const key = data.hash + ":" + data.type;
      if (!verifiedFloatViews.has(key)) {
        if (!new Constructor(buffer).every(Number.isFinite)) throw invalidProject();
        verifiedFloatViews.add(key);
      }
    }
    if (data.stride !== undefined) {
      const stride = data.stride;
      if (!integer(stride, data.itemSize, 64) || !integer(data.offset, 0, stride - data.itemSize) || data.size % stride) throw invalidProject();
      const key = [data.hash, data.type, stride].join(":");
      let interleaved = shared.get(key);
      if (!interleaved) { interleaved = new InterleavedBuffer(new Constructor(buffer), stride); shared.set(key, interleaved); }
      return new InterleavedBufferAttribute(interleaved, data.itemSize, data.offset, data.normalized);
    }
    if (data.size % data.itemSize) throw invalidProject();
    return new BufferAttribute(new Constructor(buffer), data.itemSize, data.normalized);
  }
  return { attribute, async at(id: number) {
    const existing = geometries.get(id);
    if (existing) return existing;
    const definition = definitions[id];
    if (!definition?.attributes || !definition.morph || !Array.isArray(definition.groups) ||
        !Array.isArray(definition.range) || !integer(definition.range[0]) ||
        (definition.range[1] !== null && !integer(definition.range[1]))) throw invalidProject();
    const result = new BufferGeometry();
    geometries.set(id, result);
    for (const [name, desc] of Object.entries(definition.attributes)) {
      if (!/^[a-zA-Z_][a-zA-Z0-9_]{0,63}$/.test(name)) throw invalidProject();
      result.setAttribute(name, await attribute(desc));
    }
    const position = result.getAttribute("position");
    if (!position || position.itemSize !== 3) throw invalidProject();
    if (definition.index) {
      const { type } = definition.index;
      if (!["Uint8Array", "Uint16Array", "Uint32Array"].includes(type) || definition.index.itemSize !== 1 ||
          definition.index.stride !== undefined || definition.index.normalized) throw invalidProject();
      const index = await attribute(definition.index) as BufferAttribute;
      if (!index.array.every((value) => value < position.count)) throw invalidProject();
      result.setIndex(index);
    }
    for (const [name, entries] of Object.entries(definition.morph)) {
      if (!["position", "normal", "color"].includes(name) || !Array.isArray(entries) || entries.length > 64) throw invalidProject();
      const attributes: BufferAttribute[] = [];
      for (const desc of entries) {
        const item = await attribute(desc);
        if (item.count !== position.count) throw invalidProject();
        attributes.push(item as BufferAttribute);
      }
      result.morphAttributes[name as "position" | "normal" | "color"] = attributes;
    }
    result.morphTargetsRelative = Boolean(definition.morphRelative);
    const size = result.index?.count ?? position.count;
    for (const { start, count, materialIndex } of definition.groups) {
      if (!integer(start, 0, size) || !integer(count, 0, size - start) || !integer(materialIndex ?? 0, 0, 65535)) throw invalidProject();
      result.addGroup(start, count, materialIndex);
    }
    if (definition.range[0] > size || (definition.range[1] !== null && definition.range[1] > size - definition.range[0])) throw invalidProject();
    result.setDrawRange(definition.range[0], definition.range[1] ?? Infinity);
    if (definition.bounds) {
      if (!finiteTuple(definition.bounds.min, 3) || !finiteTuple(definition.bounds.max, 3) ||
          definition.bounds.min.some((v, i) => v > definition.bounds!.max[i])) throw invalidProject();
      result.boundingBox = new Box3(new Vector3().fromArray(definition.bounds.min), new Vector3().fromArray(definition.bounds.max));
    }
    return result;
  }, dispose() {
    for (const geometry of geometries.values()) geometry.dispose();
    geometries.clear(); shared.clear(); buffers.clear(); verifiedFloatViews.clear();
  } };
}
