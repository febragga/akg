export const precisionCopy = {
  navigate: "Só navegar", box: "Seleção retangular", measure: "Medição de precisão",
  selectionCount: "Selecionados", direction: "Pela direção", window: "Janela", crossing: "Cruzamento",
  replace: "Substituir", add: "Adicionar", remove: "Remover",
  all: "Selecionar nesta vista", invert: "Inverter nesta vista", clear: "Limpar seleção",
  start: "Marque o primeiro canto na vista ou arraste.", end: "Marque o segundo canto.",
  preview: "Confira o retângulo e confirme.",
  keyboard: "Na vista, use Enter para avançar e as setas para ajustar os cantos.",
  through: "Inclui geometria oclusa.",
  confirm: "Confirmar retângulo", inspect: "Consultar candidatos", cancel: "Cancelar",
  first: "Indique a primeira referência.", second: "Indique a segunda referência.",
  types: {
    "point-point": "Ponto a ponto", "point-edge": "Ponto a aresta",
    "point-surface": "Ponto a superfície", clearance: "Folga", angle: "Ângulo",
  },
  snaps: {
    intersection: "Interseção 3D", perpendicular: "Perpendicular", endpoint: "Extremo", vertex: "Vértice",
    center: "Centro", midpoint: "Ponto médio", "axis-alignment": "Alinhamento", parallel: "Paralela",
    nearest: "Mais próximo", face: "Face", ortho: "Orto",
  },
  ortho: "Restringir a X, Y ou Z",
  accuracy: {
    "represented-geometry": "Geometria representada", discretized: "Curva discretizada", approximate: "Aproximada",
    "source-geometry": "Geometria de origem", constructed: "Ponto construído",
  },
} as const;
