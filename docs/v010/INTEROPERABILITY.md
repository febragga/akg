# Interoperabilidade na V0.10

A aplicação abre GLB 2.0 e glTF 2.0 autocontido. O contrato GeoGen acrescenta dados autorados quando o GLB acompanha o manifesto. IFC, 3DM e SKP têm ensaios separados em Node e Workers, com fixtures sintéticas. A V1.0 exige os quatro formatos e a camada OpenBIM faz parte da arquitetura desde a V0.10.

## IFC

| Versão | Objetivo | Evidência e lacunas |
|---|---|---|
| IFC2x3 TC1 | V0.12 | Validar variantes de geometria, `OwnerHistory`, propriedades e unidades com fontes independentes |
| IFC4 ADD2 TC1 | V0.12 | POC de uma parede extrudada. Ampliar para representações mapeadas, abertura, tipo, contenção, pset/Qto e coordenadas de levantamento |
| IFC4.3 ADD2 | Investigação da V0.12 | Validar o schema exato, alinhamentos e placements. O reconhecimento do header pelo parser tem alcance diferente da cobertura geométrica e semântica |

O buildingSMART distingue os releases oficiais 2.3.0.1, 4.0.2.1 e 4.3.2.0. `GlobalId` identifica objetos com identidade persistente. O número `#n` do STEP é local ao arquivo. O índice interno usa escopo de projeto, modelo e revisão para evitar colisões em federação. Relações espaciais, agregações, tipos e propriedades preservam a classe de origem. Ler psets/Qtos sob demanda, com unidade e proveniência por valor. Tratar placements, unidades de conversão, `IfcMapConversion` e CRS como informações distintas. [Padrão IFC do buildingSMART](https://www.buildingsmart.org/standards/bsi-standards/industry-foundation-classes/) · [IFC4.3 oficial](https://ifc43-docs.standards.buildingsmart.org/)

| Estratégia | Integração e compatibilidade | Custo e evidência |
|---|---|---|
| A. `web-ifc` direto | WASM, sem acoplamento ao Three.js no contrato do parser. `GetLine`, `GetLineIDsWithType`, streaming de malhas, matrizes de posicionamento e fechamento por modelo. Usar Worker e adaptar para o Three.js 0.187 atual. | MPL-2.0, npm 0.0.81 com 25,9 MB desempacotados contendo múltiplas variantes. A POC valida a variante Node. Copiar apenas os buffers que precisam sobreviver ao heap WASM e transferir os buffers selecionados. |
| B. `web-ifc` + Fragments | Fragments usa Worker, estruturas compactas e recursos de consulta, visibilidade, culling e LOD no seu ecossistema. `@thatopen/fragments` 3.6.1 declara Three.js ≥0.182.0, incluindo 0.187 no intervalo. | MIT, 31,2 MB desempacotados. Dependências diretas incluem pako, earcut, flatbuffers, lru-cache e xxhash-wasm. Benchmark e integração com picking, clipping, transparência e análise do AKG pendentes. |
| C. Componentes That Open seletivos | `@thatopen/components` 3.6.0 requer Fragments ~3.6.0, Three.js ≥0.182.0, Web-IFC ≥0.0.77 e camera-controls ≥3.1.2. Considerar consultas ou utilitários com ganho demonstrado. | MIT, 3,7 MB desempacotados, além de Fragments e peers. Inclui jszip, three-mesh-bvh e fast-xml-parser. Integrar câmeras, gerenciadores ou novo loop de render exigiria reavaliar as ferramentas existentes. |
| Desktop externo | IfcOpenShell/IfcConvert permite geometria triangulada ou BReps, paralelismo e cache, e pode gerar artefatos de trabalho fora do browser. | Referência para paridade e modelos grandes. Portabilidade do binário, custo operacional e obrigações das licenças da revisão empacotada exigem uma decisão própria. |

Tamanho desempacotado é metadado do npm, sem equivalência com download efetivo do browser. Os resultados do laboratório não medem Fragments, Android, memória de modelos IFC grandes ou desempenho de streaming efetivo. Carregar os assets WASM e Worker pela mesma origem e por versão. Testar primeiro WASM single-thread e só habilitar multithreading após confirmar disponibilidade e requisitos de isolamento no browser e WebView. A matriz de coordenação deve acompanhar os resultados quando o importador configurar rebasing. [web-ifc e licença](https://github.com/ThatOpen/engine_web-ifc) · [API IfcAPI](https://thatopen.github.io/engine_web-ifc/docs/classes/web-ifc.IfcAPI.html) · [Fragments](https://github.com/ThatOpen/engine_fragment) · [Exemplo de FragmentsManager](https://github.com/ThatOpen/engine_components/blob/main/packages/core/src/fragments/FragmentsManager/example.ts) · [IfcOpenShell geometry iterator](https://docs.ifcopenshell.org/ifcopenshell/geometry_iterator.html)

**Decisão V0.12.** Começar pela estratégia A em Worker com parser e renderer independentes. Comparar A e B usando as mesmas fontes IFC, métricas de memória e interação, e validação de psets/quantidades. Avaliar C por componente após o primeiro adaptador. Preservar IFC original e SHA-256 em qualquer cache futuro. Consultar o [ADR](ADR.md).

## Rhino 3DM

`rhino3dm.js` de McNeel (MIT, código openNURBS compilado para WASM) fornece arquivo, geometria, atributos, layers, definições, unidades e APIs de metadados. A POC com 8.32.1 cria e relê um arquivo em milímetros com mesh, curva e Brep, valida GUID, layer, User Text e definição de bloco. A Brep construída sem malhas armazenadas devolveu zero render meshes. Um bloco com definição e elementos independe da estratégia que renderiza suas ocorrências.

O `Rhino3dmLoader` do Three.js é candidato a referência de visualização e Worker, com validação contra a revisão 0.187 efetivamente instalada. Usaria `rhino3dm.js` para extrair grafo, posições, unidades e proveniência antes de chamar o renderer. A versão da documentação do addon pode divergir da versão instalada. Curvas NURBS exigem amostragem com erro explicitado. Breps e extrusões podem exigir mesh armazenada ou tesselação externa. Para SubD, verificar interpolação e conversões suportadas por versão, e separar aproximação visual da superfície original. Verificar mapeamento de faces, texturas embutidas, objetos de plugin VisualARQ, Named Views, materiais e blocos aninhados com reflexão. Um elemento que perde sua representação deve conservar identidade e um diagnóstico. [API JS da McNeel](https://github.com/mcneel/rhino3dm/blob/8.x/docs/javascript/RHINO3DM.JS.md) · [Limitação de render meshes](https://discourse.mcneel.com/t/meshing-out-rhino-files-for-rhino3dm-js/208113) · [Rhino3dmLoader](https://threejs.org/docs/pages/Rhino3dmLoader.html)

`Rhino.Compute` pode fornecer tesselação de casos complexos via RhinoCommon quando um fluxo futuro tiver autorização para envio e operar com infraestrutura licenciada. Para a V0.11, oferecer reexportação local com malhas armazenadas ou GLB GeoGen em caso de render mesh ausente. A prova inicial não certifica suporte geral a 3DM.

## SketchUp SKP

OpenSKP 1.8.0 (MIT, 2,5 MB desempacotados) é um parser TypeScript publicado a partir de engenharia reversa, acompanhado de outros ports. O upstream declara formatos clássico e moderno, grupos, componentes, tags, materiais, texturas e cenas. Usar `buildInstancedScene()` para estudar recursos únicos e instâncias. O ensaio local faz round-trip sintético do escritor e parser e distingue triângulos de frente das cópias destinadas a exibir pintura de verso. Isso não demonstra paridade com arquivos independentes do SketchUp. [OpenSKP](https://openskp.com/index.html) · [Código e licença](https://github.com/anhntcv/openskp-sketchup)

O SketchUp C SDK é a referência de paridade nativa. A distribuição requer revisão das condições do SDK e dos binários por plataforma. Esse caminho é candidato a conversor local de desktop e a oráculo para o corpus de testes, sem evidência de uso em browser ou WASM. Não foi identificada uma opção WASM oficial distribuível para assumir como base. Um conversor GLB fora do AKG é fallback geométrico, com perda possível de tags, IDs e cenas. Em V0.13, comparar corpus legal e independente (2017/2020, 2021+, modelos de interiores com texturas, UV, materiais herdados e frente/verso, instâncias aninhadas, tags, cenas, arestas e unidades), validar Persistent IDs e registrar perdas por versão. [SketchUp C API](https://extensions.sketchup.com/developers/sketchup_c_api/sketchup/index.html)

## Reproduzir

Na raiz, com Node 22.14+, instale somente no diretório ignorado e execute. O script termina cada Worker quando recebe o resultado. A POC IFC chama `CloseModel` e verifica o fechamento, a Rhino libera os handles WASM e o processo do laboratório termina também no caso de falha. Os pacotes e WASM do laboratório ficam fora do aplicativo e da publicação.

```powershell
npm install --prefix geogenviewer/test-results/v010-poc-deps --no-audit --no-fund --ignore-scripts web-ifc@0.0.81 rhino3dm@8.32.1 openskp@1.8.0
node --experimental-strip-types experiments/akg/probe.mjs
```
