import { writeFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { BoxGeometry, BufferGeometry, Float32BufferAttribute, Matrix4 } from "three";

export function walkArchitecture() {
  const box = new BoxGeometry(1, 1, 1);
  const sources = [];
  const identity = () => new Matrix4();
  function element(id, x0, x1, y0, y1, z0, z1, palette = 0) {
    const matrix = new Matrix4().makeScale(x1 - x0, y1 - y0, z1 - z0);
    matrix.setPosition((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    sources.push({ id, geometry: box, matrix, palette });
  }
  function ramp(id, x0, x1, y, z0, z1, flip = false) {
    const a = [x0, 0, z0], b = [x0, 0, z1], c = [x1, y, z0], d = [x1, y, z1];
    const vertices = flip ? [a, c, d, a, d, b] : [a, b, c, b, d, c];
    const geometry = new BufferGeometry().setAttribute("position", new Float32BufferAttribute(vertices.flat(), 3));
    sources.push({ id, geometry, matrix: identity(), palette: 2 });
  }

  element("Piso principal", -11, 11, -0.15, 0, -8, 8);
  element("Piso rebaixado", -5, 5, -1.15, -1, 8, 11);
  for (const [i, [left, right]] of [[-10,-5],[-4.6,-2.65],[-1.35,2.4],[3.6,10]].entries()) {
    element(i === 2 ? "Parede fina de vidro" : "Parede fina " + (i + 1), left, right, 0, 3, -0.02, 0.02, i === 2 ? 4 : 1);
  }
  element("Verga da porta de 1,30 m", -2.65,-1.35,2.15,3,-0.02,0.02,1);
  element("Verga do vão de 0,40 m", -5,-4.6,2.15,3,-0.02,0.02,1);
  element("Verga baixa a 1,50 m", 2.4,3.6,1.5,3,-0.02,0.02,1);
  element("Corredor oeste", -3.85,-3.65,0,3,-7,-1,1);
  element("Corredor leste", -0.3,-0.1,0,3,-7,-1,1);
  for (let step = 0; step < 5; step++) element("Degrau de 0,16 m · " + (step + 1), 1 + step * 0.34,
    1 + (step + 1) * 0.34 + 0.001, 0, (step + 1) * 0.16, -5.8, -4.1, 3);
  element("Patamar da escada", 2.7,4.15,0,0.8,-5.8,-4.1,3);
  ramp("Rampa navegável 26,6°", 3.6,7.6,2,-7,-5.3);
  element("Patamar da rampa", 7.6,9.3,0,2,-7,-5.3,2);
  ramp("Rampa íngreme 50° · winding invertido", 4,5.7,2.026,4.5,6.4,true);
  element("Teto baixo", 1,3.4,1.55,1.7,-2.8,-1,1);
  element("Bancada", 6,7.4,0,0.85,2.2,2.8,3);
  for (let i = 0; i < 12; i++) element("Instância de pilar " + (i + 1), -10 + i * 0.7,
    -9.9 + i * 0.7, 0, 2.8, 6.2, 6.3, 1);
  element("Instância espelhada", 7.2,6.8,0,1.2,1,1.5,3);
  return sources;
}

export function walkFixtureGlb() {
  const sources = walkArchitecture();
  const buffers = [], bufferViews = [], accessors = [], meshes = [];
  const meshKeys = new Map();
  let offset = 0;
  function add(data, info) {
    bufferViews.push({ buffer: 0, byteLength: data.byteLength, byteOffset: offset });
    const bytes = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
    const padded = Buffer.concat([bytes, Buffer.alloc((4 - bytes.length % 4) % 4)]);
    buffers.push(padded);
    offset += padded.length;
    accessors.push({ bufferView: bufferViews.length - 1, ...info });
    return accessors.length - 1;
  }
  const nodes = sources.map(({ id, geometry, matrix, palette }) => {
    const key = geometry.uuid + ":" + palette;
    if (!meshKeys.has(key)) {
      geometry.computeBoundingBox();
      const vertices = geometry.getAttribute("position");
      const indices = geometry.getIndex();
      const position = add(vertices.array, { componentType: 5126, type: "VEC3", count: vertices.count,
        min: geometry.boundingBox.min.toArray(), max: geometry.boundingBox.max.toArray() });
      const primitive = { attributes: { POSITION: position }, material: palette };
      if (indices) primitive.indices = add(indices.array, { componentType: 5123, type: "SCALAR", count: indices.count });
      meshKeys.set(key, meshes.length);
      meshes.push({ primitives: [primitive] });
    }
    return { name: id, matrix: matrix.toArray(), mesh: meshKeys.get(key) };
  });
  const gltf = { asset: { version: "2.0", generator: "AKG walk-fixture.mjs" },
    buffers: [{ byteLength: offset }], bufferViews, accessors, nodes, meshes,
    materials: [[0.46,0.51,0.56],[0.68,0.72,0.77],[0.26,0.5,0.62],[0.76,0.54,0.34],[0.33,0.61,0.69]].map((base, i) => ({
      doubleSided: true, alphaMode: i === 4 ? "BLEND" : "OPAQUE",
      pbrMetallicRoughness: { baseColorFactor: [...base, i === 4 ? 0.32 : 1], metallicFactor: 0, roughnessFactor: 0.9 },
    })), scenes: [{ nodes: nodes.map((_, i) => i) }], scene: 0 };
  const json = Buffer.from(JSON.stringify(gltf));
  const jsonChunk = Buffer.concat([json, Buffer.alloc((4 - json.length % 4) % 4, 0x20)]);
  const bin = Buffer.concat(buffers);
  const header = Buffer.alloc(12);
  header.write("glTF");
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + jsonChunk.length + 8 + bin.length, 8);
  const chunk = (data, type) => {
    const tag = Buffer.alloc(8);
    tag.writeUInt32LE(data.length, 0);
    tag.writeUInt32LE(type, 4);
    return [tag, data];
  };
  return Buffer.concat([header, ...chunk(jsonChunk, 0x4e4f534a), ...chunk(bin, 0x004e4942)]);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const path = fileURLToPath(new URL("../../docs/v0151/fixtures/walk-lab.glb", import.meta.url));
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, walkFixtureGlb());
}
