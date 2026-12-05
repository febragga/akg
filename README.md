# AKG — Architecture, Knowledge & Geometry

**The generalist toolkit for architecture.**

**One project. Every format. Any device.**

O AKG abre modelos arquitetônicos localmente no navegador. O AKG Viewer cobre visualização, inspeção e precisão. O AKG BIM expõe dados e relações IFC. O GeoGen reúne montagem, fabricação digital, knolling e documentação especializada.

**Site oficial** [AKG](https://akg.fernandobragaportfolio.com.br/) · **Repositório** [febragga/akg](https://github.com/febragga/akg)

- **Aplicação Next.js (Root Directory no Vercel):** [`geogenviewer/`](geogenviewer/) — rotas `/` e `/viewer`
- **Contrato de interoperabilidade Rhino 8 (`v1.0.0`):** [`exporter-contract/`](exporter-contract/)
- **Versão** 0.15.0 experimental. [Identidade](docs/v015/PRODUCT_IDENTITY.md) · [Relatório](docs/v015/TECHNICAL_REPORT.md) · [Migração e dados locais](docs/v015/REPOSITORY_MIGRATION.md)

## Funcionalidades implementadas

- **V0.1:** Visualizador GLB local sem upload de arquivos, cubo de referência 100 mm, controles de órbita/pan/zoom/enquadramento/reset e temas claro/escuro.
- **V0.2–V0.3:** Seleção individual e múltipla, árvore pesquisável (`Componentes`, `Camadas`, `Grupos`), visibilidade/isolamento, validação GLB + manifesto JSON `1.0.0` (SHA-256 e JSON Schema 2020-12).
- **V0.4:** Vista explodida (`radial`, `axial` CAD, `directional`, `hierarchical`), escopo/granularidade e linhas de referência em lote.
- **V0.5:** Perspectiva/ortográfica, múltiplas câmeras até 4 viewports em contexto WebGL único, filtros combináveis, Named Views, modo apresentação e timeline/editor de montagem.
- **V0.6:** Workspace Inspecionar, clipping em 3 eixos por região, picking/snapping com recorte, medições ancoradas, captura PNG técnica e schema independente [`inspection-v1.schema.json`](geogenviewer/schemas/inspection-v1.schema.json).
- **V0.7:** Dois GLBs no workspace Comparar, alinhamento, correspondência por identidade e revisão manual, diff em pose de repouso, quantitativos por ocorrência e análise de fabricação com proveniência e cobertura. Exportações locais CSV, JSON e PNG. [Guia V0.7](V07_USER_GUIDE.md) · [Relatório](V07_IMPLEMENTATION_REPORT.md).
- **V0.8:** Knolling (cinco modos, planos XY/XZ/YZ, fixações e retorno à pose), catálogo com miniaturas em cache e seleção sincronizada, callouts vinculados às ocorrências, listas de peças, fichas A4/A3 e manual imprimível baseado nas etapas autoradas. [Guia V0.8](V08_USER_GUIDE.md) · [Relatório](V08_IMPLEMENTATION_REPORT.md).
- **V0.9:** Identidade visual `#3B82F6` e Home Launchpad com showcase e projetos recentes, Cubo de Navegação 3D sólido chanfrado com rotação 90°, workspaces em 4 famílias, **Sistema Independente de Camadas e Grupos do Usuário** ([`organization-v1.schema.json`](geogenviewer/schemas/organization-v1.schema.json)) com Undo/Redo e Menu de Contexto, diálogo de **Configurações**, `InstancedMesh` GPU batching (`10.001` → `2` draw calls em 10.000 peças) e cancelamento de carregamento (`AbortController`).

- **V0.9.1:** Validação de identidade, organização por revisão, máscaras independentes de grupos, picking de instâncias e recuperação de carregamento/WebGL. O manual explicita a cobertura das ilustrações. [Implementação](V091_IMPLEMENTATION_REPORT.md)

- **V0.9.12:** rótulos por PartID, Resumo, orientação e nomenclatura de Knolling, modos Mono, Blueprint, Dither e Clay. [Changelog](CHANGELOG.md)

- **V0.10–V0.13:** núcleo multiformato, GLB/glTF autocontido, 3DM, IFC e SKP. Os importadores nativos usam processamento local no navegador.
- **V0.14–V0.15:** biblioteca local, cache, pacote experimental .akg, seleção retangular e medição de precisão com snaps e tracking. [Handoff da V0.15](UI_UX_HANDOFF_V015.md)

## Homologações pendentes

- Execução e homologação do `GeoGenExporter` em ambiente real do Rhino 8.
- Testes de usabilidade em tablet físico.
- Validação com geometria autorizada da Casa Gerassi.

## Executar e verificar localmente

Consulte [`geogenviewer/README.md`](geogenviewer/README.md) para os scripts `lint`, `typecheck`, `test`, `build` e suítes Playwright, incluindo os fluxos de cache e de precisão da V0.15.
