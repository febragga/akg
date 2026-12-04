import { MaterialLoader, Texture, type Material } from "three";
import { imageDimensions } from "../../akg/image-dimensions.ts";
import { finiteTuple, invalidProject, projectLimits, type PreparationPolicy, type resourceCollector } from "./resources.ts";

const types = new Set(["MeshBasicMaterial", "MeshStandardMaterial", "MeshPhysicalMaterial", "MeshPhongMaterial",
  "MeshLambertMaterial", "LineBasicMaterial", "PointsMaterial"]);
const slots = new Set(["map", "alphaMap", "aoMap", "lightMap", "emissiveMap", "roughnessMap", "metalnessMap", "normalMap",
  "bumpMap", "displacementMap", "clearcoatMap", "clearcoatRoughnessMap", "clearcoatNormalMap", "iridescenceMap",
  "iridescenceThicknessMap", "sheenColorMap", "sheenRoughnessMap", "specularMap", "specularColorMap", "specularIntensityMap",
  "transmissionMap", "thicknessMap", "anisotropyMap", "gradientMap"]);
export interface ImageRef {
  hash: string; width: number; height: number;
}
export interface TextureDesc {
  image: ImageRef; name: string; colorSpace: string; channel: number; wrap: number[]; filter: number[];
  offset: number[]; repeat: number[]; center: number[]; rotation: number; anisotropy: number;
  mipmaps: boolean; uploadFlip: boolean; premultiplyAlpha: boolean; matrixAutoUpdate: boolean; matrix: number[];
}
export interface MaterialDesc {
  params: ReturnType<Material["toJSON"]>;
  maps: Record<string, number>;
}

export function captureAppearance(collector: ReturnType<typeof resourceCollector>, policy: PreparationPolicy, signal?: AbortSignal) {
  const textures: TextureDesc[] = [], materials: MaterialDesc[] = [];
  const knownImages = new WeakMap<object, Map<number, ImageRef>>();
  const textureId = new WeakMap<Texture, Map<number, number>>(), materialId = new WeakMap<Material, number>();
  async function imageFor(texture: Texture, edge: number) {
    const image = texture.image as (CanvasImageSource & { width: number; height: number }) | null;
    if (!image || !image.width || !image.height || image.width > projectLimits.imageEdge || image.height > projectLimits.imageEdge ||
        (texture as Texture & { isDataTexture?: boolean; isCompressedTexture?: boolean }).isDataTexture ||
        (texture as Texture & { isCompressedTexture?: boolean }).isCompressedTexture) {
      throw new Error("Este tipo de imagem de origem ainda não pode ser preparado para reabertura.");
    }
    const prior = knownImages.get(image) ?? new Map<number, ImageRef>();
    const existing = prior.get(edge);
    if (existing) return existing;
    const scale = Math.min(1, edge / Math.max(image.width, image.height));
    const width = Math.max(1, Math.round(image.width * scale));
    const height = Math.max(1, Math.round(image.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    try {
      const context = canvas.getContext("2d");
      if (!context) throw new Error("O navegador não pôde preparar as texturas.");
      context.drawImage(image, 0, 0, width, height);
      const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((result) => {
        if (result) resolve(result);
        else reject(new Error("A textura não pôde ser armazenada."));
      }, "image/png"));
      const entry = { hash: await collector.add(blob, "image"), width, height };
      prior.set(edge, entry);
      knownImages.set(image, prior);
      return entry;
    } finally {
      canvas.width = canvas.height = 0;
    }
  }
  async function addTexture(texture: Texture, slot: string) {
    // A shared image can have different policies depending on its use.
    const edge = policy === "tablet" && ["map", "emissiveMap"].includes(slot) ? 2048 : projectLimits.imageEdge;
    const byPolicy = textureId.get(texture) ?? new Map<number, number>();
    const existing = byPolicy.get(edge);
    if (existing !== undefined) return existing;
    const image = await imageFor(texture, edge);
    const id = textures.length;
    textures.push({ image, name: texture.name, colorSpace: texture.colorSpace, channel: texture.channel,
      wrap: [texture.wrapS, texture.wrapT], filter: [texture.magFilter, texture.minFilter],
      offset: texture.offset.toArray(), repeat: texture.repeat.toArray(), center: texture.center.toArray(),
      rotation: texture.rotation, anisotropy: texture.anisotropy, mipmaps: texture.generateMipmaps,
      uploadFlip: texture.flipY && !(typeof ImageBitmap !== "undefined" && texture.image instanceof ImageBitmap),
      premultiplyAlpha: texture.premultiplyAlpha, matrixAutoUpdate: texture.matrixAutoUpdate, matrix: texture.matrix.toArray() });
    byPolicy.set(edge, id);
    textureId.set(texture, byPolicy);
    return id;
  }
  return { textures, materials, async addMaterial(material: Material) {
    signal?.throwIfAborted();
    const existing = materialId.get(material);
    if (existing !== undefined) return existing;
    if (!types.has(material.type)) throw new Error("Este material de origem ainda não pode ser preparado para reabertura.");
    const maps: Record<string, number> = Object.create(null);
    const clone = material.clone();
    try {
      for (const [key, value] of Object.entries(material)) {
        if (!value?.isTexture) continue;
        if (!slots.has(key)) throw new Error("Um mapa de material ainda não pode ser preparado para reabertura.");
        maps[key] = await addTexture(value as Texture, key);
        Object.assign(clone, { [key]: null });
      }
      const params = clone.toJSON();
      delete (params as { uuid?: string }).uuid;
      const id = materials.length;
      materials.push({ params, maps });
      materialId.set(material, id);
      return id;
    } finally { clone.dispose(); }
  } };
}

export function restoreAppearance(materials: MaterialDesc[], textures: TextureDesc[], read: (hash: string, kind: "image") => Promise<Blob>,
  debit: (cpu: number, gpu: number) => void, signal?: AbortSignal) {
  const materialObjects = new Map<number, Material>();
  const images = new Map<string, ImageBitmap>();
  const textureObjects = new Map<number, Texture>();
  let pixels = 0;
  async function textureAt(id: number) {
    const prior = textureObjects.get(id);
    if (prior) return prior;
    const data = textures[id];
    if (!data || !data.image || !["", "srgb", "srgb-linear", "display-p3", "display-p3-linear"].includes(data.colorSpace) ||
        !Number.isInteger(data.channel) || data.channel < 0 || data.channel > 3 ||
        !finiteTuple(data.wrap, 2) || !data.wrap.every((v) => v === 1000 || v === 1001 || v === 1002) ||
        !finiteTuple(data.filter, 2) || !data.filter.every((v) => v >= 1003 && v <= 1008 && Number.isInteger(v)) ||
        !finiteTuple(data.matrix, 9) || !finiteTuple(data.offset, 2) || !finiteTuple(data.repeat, 2) || !finiteTuple(data.center, 2) ||
        !Number.isFinite(data.rotation) || !Number.isFinite(data.anisotropy)) throw invalidProject();
    const key = data.image.hash + ":" + Number(data.uploadFlip);
    let image = images.get(key);
    if (!image) {
      const blob = await read(data.image.hash, "image");
      const header = new Uint8Array(await blob.slice(0, 64).arrayBuffer());
      if (header[0] !== 0x89 || header[1] !== 0x50) throw invalidProject();
      const dimensions = imageDimensions(header);
      if (!dimensions || dimensions[0] !== data.image.width || dimensions[1] !== data.image.height ||
          dimensions.some((size) => !size || size > projectLimits.imageEdge)) throw invalidProject();
      const area = dimensions[0] * dimensions[1];
      pixels += area;
      if (pixels > projectLimits.imagePixels) throw new Error("As imagens deste projeto excedem o limite de decodificação.");
      debit(area * 4, 0);
      image = await createImageBitmap(blob, { imageOrientation: data.uploadFlip ? "flipY" : "none", premultiplyAlpha: "none" });
      images.set(key, image);
      signal?.throwIfAborted();
    } else if (image.width !== data.image.width || image.height !== data.image.height) throw invalidProject();
    debit(0, data.image.width * data.image.height * (data.mipmaps ? 16 / 3 : 4));
    const texture = new Texture(image);
    texture.name = typeof data.name === "string" ? data.name : "";
    texture.colorSpace = data.colorSpace;
    texture.channel = data.channel;
    [texture.wrapS, texture.wrapT] = data.wrap as [Texture["wrapS"], Texture["wrapT"]];
    [texture.magFilter, texture.minFilter] = data.filter as [Texture["magFilter"], Texture["minFilter"]];
    texture.offset.fromArray(data.offset);
    texture.repeat.fromArray(data.repeat);
    texture.center.fromArray(data.center);
    texture.rotation = data.rotation;
    texture.anisotropy = Math.max(1, Math.min(16, data.anisotropy));
    texture.generateMipmaps = Boolean(data.mipmaps);
    texture.flipY = false;
    texture.premultiplyAlpha = Boolean(data.premultiplyAlpha);
    texture.matrixAutoUpdate = Boolean(data.matrixAutoUpdate);
    texture.matrix.fromArray(data.matrix);
    texture.needsUpdate = true;
    textureObjects.set(id, texture);
    return texture;
  }
  return {
    async materialAt(id: number) {
      const prior = materialObjects.get(id);
      if (prior) return prior;
      const entry = materials[id];
      if (!entry?.params || !types.has(entry.params.type) || !entry.maps || typeof entry.maps !== "object") throw invalidProject();
      const material = new MaterialLoader().parse(entry.params);
      materialObjects.set(id, material);
      for (const [slot, texture] of Object.entries(entry.maps)) {
        if (!slots.has(slot) || !Number.isInteger(texture)) throw invalidProject();
        Object.assign(material, { [slot]: await textureAt(texture) });
      }
      return material;
    },
    dispose() {
      for (const material of materialObjects.values()) material.dispose();
      for (const texture of textureObjects.values()) texture.dispose();
      for (const image of images.values()) image.close();
      materialObjects.clear(); textureObjects.clear(); images.clear();
    },
  };
}
