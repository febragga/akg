import { attrBool, buildPlainPng, create, createVff } from "openskp";

export function createSketchUpFixture({ container = "classic", repeat = 2, far = false } = {}) {
  const builder = container === "vff" ? createVff() : create();
  if (container === "classic") builder.setDocumentOptions({ lengthUnit: 2, lengthPrecision: 2 });
  const red = builder.addMaterial("Terracota", [205, 50, 25, 255], 0.65);
  const back = builder.addMaterial("Azul", [25, 95, 210, 255]);
  const png = buildPlainPng(16, 8, [255, 140, 20, 255]);
  const texture = builder.addTextureMaterial("Tijolos", png, "tijolos.png", 16, 8);
  const exterior = builder.addLayer("Exterior");
  const mechanical = builder.addLayer("Instalações");
  const base = far ? 250_000 : 0;
  const pt = (x, y, z = 0) => [x + base, y + base, z];
  const panel = builder.addComponentDefinition("Painel", (group) => {
    group.addFace([[0, 0, 0], [16, 0, 0], [16, 0, 20], [0, 0, 20]]);
  });
  builder.addGroup((group) => group.addInstance(panel, { translation: [20, 0, 5] }), { name: "Grupo de janelas", translation: pt(10, 20) });
  builder.addFace([pt(0, 0), pt(100, 0), pt(100, 40), pt(0, 40)], {
    holes: [[pt(20, 10), pt(20, 30), pt(60, 30), pt(60, 10)]], layer: exterior, material: texture, backMaterial: back,
    frontUv: [[pt(0, 0), [16, 8]], [pt(100, 0), [16, 108]], [pt(0, 40), [-24, 8]]],
    attributes: { origem: "sintética", contagem: 1, verificado: container === "classic" ? attrBool(true) : true }, attributeDictName: "Geometria",
  });
  builder.addFace([pt(0, 50), pt(30, 50), pt(30, 60), pt(10, 60), pt(10, 80), pt(0, 80)], { hidden: true, layer: mechanical, hiddenEdges: true });
  builder.addFace([pt(40, 50), pt(70, 50), pt(70, 60)], { softEdges: true, smoothEdges: true, layer: mechanical });
  for (let i = 0; i < repeat; i++) builder.addInstance(panel, { name: "Painel " + (i + 1), translation: pt(i % 64 * 25, 20 + 25 * Math.floor(i / 64), i === 1 ? 12 : 0),
    layer: exterior, material: red, matrix3x3: i === 1 ? [-1, 0, 0, 0, 1, 0, 0, 0, 1] : undefined });
  if (container === "vff") {
    builder.addScene("Axonometria", pt(120, -100, 70), pt(40, 20, 10), [0, 0, 1]);
    builder.addScene("Planta", pt(50, 20, 120), pt(50, 20, 0), [0, 1, 0], { perspective: false, orthoHeight: 80, hiddenLayers: [mechanical] });
  }
  return builder.toBytes();
}
