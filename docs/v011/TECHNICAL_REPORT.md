# AKG V0.11.0 — importação nativa Rhino

## A. Git e baseline

A implementação partiu de `16969eb`, na candidata local V0.10 com `8af3e54` e `95937b3`. A árvore inicial estava limpa. `git ls-remote --symref origin HEAD refs/heads/main` confirmou a `main` em `22616c8`. A V0.10 consolidada ainda estava três commits à frente desse ponto e foi usada como base de `feat/v0.11-rhino-native-import`. O commit de implementação é `83cac75`. As verificações desta versão foram registradas em um commit de documentação separado. Use `git log --oneline 16969eb..HEAD` e `git diff --name-status 16969eb..HEAD` para conferir a série local.

Na baseline V0.10, lint, tipos, 85 testes, build padrão e `test:v010` passaram. O Chrome abriu os quatro tamanhos auditados sem falhas, overflow ou violações axe observadas. Foram confirmados Three.js 0.187.0, React Three Fiber 9.8.2 e Next.js 16.4.6. O ambiente usa Node 22.14.0 e possui Rhino 8.37.26307.15001.

## B. Decisões de arquitetura

Leitura direta com `rhino3dm` 8.32.1. Um Worker dedicado lê o arquivo, extrai tabelas e transfere buffers de geometria ao renderer existente. O loader do Three.js serviu de referência para avaliar APIs. A integração precisa dar acesso a classes, GUIDs, definições, propriedades e objetos sem geometria, de modo que a extração permanece no adaptador. [Arquitetura, decisão e matriz](RHINO_IMPORT.md)

## C. Implementação e dependências

| Área | Caminhos principais |
|---|---|
| Registro e contrato | `src/lib/akg/import.ts`, `model.ts`, `image-dimensions.ts` e `geogen/importers/akg-gltf.ts` |
| Importador nativo | `geogenviewer/src/lib/geogen/importers/rhino/` |
| Integração com o viewer | `viewer.tsx`, abertura local, comparador, árvore, vistas, ferramentas de inspeção e diagnóstico |
| Distribuição | `prepare-rhino-runtime.mjs`, scripts npm, lockfile, licença MIT incluída |
| Verificação | `v011-rhino.test.mjs`, `rhino-fixture.mjs`, `verify-v011.mjs`, `check-rhino-common.mjs`, `benchmark-v011.mjs` e gerador RhinoCommon em `experiments/rhino/` |

O manifesto GeoGen v1.0.0 e o GeoGenExporter permanecem compatíveis. O arquivo 3DM tem fluxo próprio sem manifesto. O código do Worker e seus assets são carregados a partir da mesma origem quando uma importação 3DM começa. A auditoria npm de produção encontrou zero advisories no lockfile examinado.

## D. Compatibilidade Rhino

A matriz detalhada descreve quais dados vieram de fixture sintética, quais operações passam pelo renderer e onde o adaptador declara resultados parciais. O Rhino 8.37 gravou três arquivos independentes do escritor JS, em 3DM 7 (mm), 3DM 8 (mm) e 3DM 8 (ft). O corpus contém grupos sobrepostos, layers, bloco aninhado espelhado, seis malhas de Brep com cache, Brep e extrusão sem cache, curvas, SubD, User Text, PNG embutido e câmera nomeada. A leitura comparada verificou dimensões, GUIDs, matriz de bloco, os estados das representações Brep/SubD, textura e câmera. O Chrome aplicou a vista e decodificou a textura do 3DM 8 em milímetros. A comparação dimensional RhinoCommon tolera 10⁻⁷ m nos objetos de referência. O ensaio sintético em cinco unidades usa coordenadas deslocadas em 10 milhões de unidades e tolerância de 10⁻⁶ m nas dimensões do retângulo. [Matriz e ensaios](RHINO_IMPORT.md#matriz-de-compatibilidade-e-perdas)

## E. Limites geométricos

Uma Brep sem malha de renderização armazenada tem identificação e metadados preservados, com motivo no diagnóstico e sem proxy no viewport. Curvas discretizadas têm indicação de aproximação. Textura externa indisponível recebe aviso e a geometria permanece visualizável. A SubD do corpus usa a rede de controle e aparece como aproximação. Layouts, anotações e objetos proprietários têm cobertura semântica limitada ao que o parser expõe. Arquivos VisualARQ autorizados e arquivos de autoria real complexos ficam pendentes de homologação. [Escopo por classe](RHINO_IMPORT.md#matriz-de-compatibilidade-e-perdas)

## F. Desempenho

No ensaio GLB com 10 mil ocorrências, a V0.11 mediu **141,54/164,66 ms** no p50/p95. O pipeline legado mediu **135,83/151,47 ms** na mesma rodada, diferença de 4,2% e 8,7%. O relatório da V0.10 registra 146,01/173,54 ms frente a 136,07/140,62 ms do legado. A repetição da baseline V0.10 no início desta tarefa, com maior variação entre amostras, registrou 366,57/626,28 ms. A comparação dentro da mesma rodada é a referência para a regressão GLB. [Log GLB](../../geogenviewer/test-results/v011/glb-benchmark.log)

| Blocos no fixture 3DM | Amostras | Bytes de arquivo | Parsing p50/p95 | Extração p50/p95 | Normalização p50/p95 | Total p50/p95 |
|---:|---:|---:|---:|---:|---:|---:|
| 3 | 25 | 27.518 | 1,18/1,35 ms | 0,43/0,70 ms | 0,37/0,48 ms | 2,25/2,70 ms |
| 100 | 25 | 99.007 | 2,13/2,42 ms | 1,57/2,06 ms | 2,40/3,78 ms | 6,22/8,05 ms |
| 1.000 | 15 | 762.307 | 10,18/11,00 ms | 11,53/12,75 ms | 21,50/24,25 ms | 44,48/47,64 ms |
| 10.000 | 15 | 7.395.307 | 90,45/93,19 ms | 100,34/103,54 ms | 264,57/294,69 ms | 459,41/490,64 ms |

Node 22.14.0 inicializou o WASM em 44,52 ms na amostra fria. As séries usam o runtime aquecido e o arquivo já em memória. No corpus de 10 mil blocos, a normalização dominou o custo. Ela montou 20.009 entidades e 20.002 triângulos expandidos com três geometrias únicas e 264 bytes de atributos geométricos estimados. Essa estimativa exclui a cena, o heap WASM e o driver. As 10.002 chamadas estimadas precedem o batching do renderer. Pico de heap, memória real de GPU, FPS, latência de I/O isolada e liberação em bytes não foram medidos. [Benchmark 3DM](../../geogenviewer/test-results/v011/benchmark.json)

O Chrome registrou 473–607 ms no build web e 525–956 ms no estático para uma abertura sintética por tela. O tempo vai da seleção do arquivo até o evento emitido depois da chamada de desenho e inclui leitura, inicialização e transferência. A GPU segue assíncrona. A amostra por tela descreve o smoke em SwiftShader, sem estimar a experiência em tablet físico.

A abertura de `/viewer/` em um contexto Chrome novo pediu 11 chunks de JavaScript na V0.10 e 13 na V0.11. A soma dos arquivos iniciais sem compressão passou de 2.424.482 para 2.431.121 bytes, aumento de **6.639 bytes (0,27%)**. No build web completo, os 17 chunks da V0.11 somam 2.874.430 bytes frente a 2.853.300 bytes na V0.10. O chunk carregado sob demanda do adaptador Rhino tem 14.384 bytes. O WASM32 tem 2.656.984 bytes e o wrapper minificado tem 113.815 bytes. A sessão GLB não pediu Worker nem WASM. O diagnóstico 3DM exportável mede ainda hash, inicialização do runtime, transferência e construção da cena. [Chamadas iniciais do Chrome](../../geogenviewer/test-results/v011/initial-js.json)

## G. Plataformas

O Chrome passou em desktop de 1440×900, tablet retrato de 768×1024, tablet paisagem de 1024×768 e smartphone de 375×812, com toque emulado nos três últimos tamanhos. Android SDK, ADB e Java não foram encontrados. Validação em WebView Android, tablet físico e análise de latência móvel permanecem pendentes. O pipeline usa assets da própria origem. Nas duas distribuições, Chrome abriu GLB sem iniciar Worker Rhino, abriu 3DM com MIME `application/wasm`, aplicou uma vista Rhino e decodificou o PNG embutido. O cancelamento e a rejeição do cabeçalho inválido preservaram a cena ativa. Nos quatro tamanhos, o teste observou zero requisições externas, zero erros de página, zero overflow horizontal e zero violações axe. [Smoke padrão](../../geogenviewer/test-results/v011/web-smoke.json) · [Smoke estático](../../geogenviewer/test-results/v011/static-smoke.json)

Ao desligar toda a conectividade no Chrome, uma nova importação 3DM falhou ao iniciar outro Worker e o modelo anterior permaneceu aberto. Uma origem local funciona sem Internet. Recarga fria e reabertura com a rede desligada dependem de cache persistente e ficam para a etapa PWA. [Ciclo de recursos](RHINO_IMPORT.md#limites-e-prontidão-de-distribuição)

## H. Verificação reproduzível

Passaram lint, tipos, 94 testes unitários, auditoria de dependências de produção e os builds padrão/estático. Em Chrome, passaram `test:v010`, `test:v011`, `test:ui`, `test:v05`, `test:v06`, `test:v07`, `test:v08`, `test:v09`, `test:v091`, `test:v0912`, `test:v0914`, `test:sprint-c` e `node scripts/verify-sprint-b.mjs` na porta 3495. O smoke V0.11 foi repetido sobre o build estático com o caso RhinoCommon, e `test:rhino-common` passou nos três arquivos.

A primeira tentativa de CSP com `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'` bloqueou a compilação de schema do Ajv usado pelo viewer. O smoke estático passou adicionando `'unsafe-eval'` à política de script existente no ensaio e mantendo `worker-src 'self'` e `connect-src 'self'`. Para endurecer essa política, será preciso distribuir os validadores Ajv pré-compilados.

Na raiz do repositório, os arquivos do RhinoCommon podem ser regenerados rodando `experiments/rhino/generate_fixture_rhino8.py` com `RunPythonScript` no Rhino 8. O gerador só abre documentos headless e grava em `geogenviewer/test-results/v011/rhino8`. As referências são JSON com GUIDs, classes, dimensões e matriz de ocorrência. Defina `$env:GEOGEN_V011_NATIVE = '1'` para incluir o arquivo RhinoCommon no smoke.

```powershell
cd geogenviewer
npm ci
npm run lint
npm run typecheck
npm test
npm run build
npm run test:v010
npm run test:v011
npm run test:rhino-common
npm run benchmark:v010
npm run benchmark:v011
npm audit --omit=dev
```

Para a exportação estática:

```powershell
$env:GEOGEN_STATIC_EXPORT = '1'
npm run build
Remove-Item Env:GEOGEN_STATIC_EXPORT
python -m http.server 3413 --bind 127.0.0.1 --directory out
```

Em outro terminal na raiz do aplicativo, defina `$env:GEOGEN_V011_ORIGIN = 'http://127.0.0.1:3413'` e execute `npm run test:v011`. Para medir o GLB com o comparativo V0.10, prepare a árvore histórica conforme o [relatório V0.10](../v010/TECHNICAL_REPORT.md#j-verificação).

## I. Matriz de aceite

| Nº | Critério | Estado da candidata |
|---:|---|---|
| 1 | Abertura 3DM direta | Implementada no viewer |
| 2 | Independência do GeoGenExporter | Implementada para 3DM |
| 3 | Registro universal | Implementado |
| 4 | Renderer existente | Implementado com projeção de compatibilidade |
| 5 | WASM sob demanda | Validado pela abertura em Chrome |
| 6 | Worker | Implementado para inicialização, parsing e extração |
| 7 | Progresso, erros e cancelamento | Implementado com etapas e encerramento do Worker |
| 8 | GUIDs e proveniência | Validado em testes sintéticos e arquivo RhinoCommon |
| 9 | Layers e sublayers | Validado na geometria de referência |
| 10 | Blocos e transformações | Validado para compartilhamento, aninhamento, espelho e escala do corpus |
| 11 | Curvas e geometria | Implementado com as limitações da matriz |
| 12 | Objetos sem representação | Validado por objeto sem cache e inspeção |
| 13 | Materiais e texturas | Parcial. Bitmap PNG difuso validado no Chrome e propriedades básicas importadas |
| 14 | User Text | Validado em objeto, geometria e documento |
| 15 | Unidades e coordenadas | Validado para mm, cm, m, in, ft e rebasing sintético |
| 16 | Medições e cortes | Chrome registrou uma medição em malha e ativou um plano Z. A precisão é a da representação |
| 17 | Model Capabilities | Implementado com estados parcial, derivado e indisponível |
| 18 | Adaptive Resource Engine | Quatro perfis testados e estimativas integradas |
| 19 | Descarte | Cancelamento, troca e recuperação testados. Heap e GPU sem instrumentação independente |
| 20 | GLB e GeoGenExporter | Cobertos pela bateria de regressão do viewer |
| 21 | Builds padrão e estático | Ambos validados em quatro tamanhos com Worker e WASM |
| 22 | Matriz Rhino | Documentada com níveis de evidência |
| 23 | Desempenho | Medições e limites em F |
| 24 | VisualARQ, Brep, SubD, plugins | Limitações documentadas |
| 25 | Verificações de código e teste | 94 testes unitários, três arquivos RhinoCommon, regressões e smoke de produção |
| 26 | Reuso para IFC | Documentado em K |

## J. Aceite no viewer

1. Em `geogenviewer`, rode `npm run dev` e abra `http://localhost:3000/viewer`.
2. Escolha um `.3dm` no seletor ou solte-o no viewport. Para repetir os casos conhecidos, use os arquivos de `test-results/v011/rhino8/` depois de executar o gerador.
3. Em **Estrutura**, abra **Camadas**, **Grupos** e **Blocos**. Selecione um objeto ou ocorrência, teste ocultação e isolamento e procure pelo GUID ou User Text. Abra **Propriedades** para verificar identidade, layer, classe e metadados.
4. Em **Inspeção espacial**, escolha **Medir** e clique em dois pontos de uma malha. Em **Cortes**, ative um plano, mude sua posição e verifique o contorno. A unidade de origem está em **Propriedades** e a medida usa a representação visual.
5. Em **Vistas**, selecione uma vista importada do Rhino. Salve uma vista local para confirmar o fluxo separado de edição.
6. Em **Exibição → Diagnóstico → Compatibilidade Rhino**, consulte tempos, avisos e objetos sem malha. Selecione uma ocorrência pelo diagnóstico e exporte o JSON. Compare Automático, Eco, Equilibrada e Alta definição com o mesmo objeto selecionado.

## K. V0.12 OpenBIM Foundation

Reusar detecção, registro lazy, transferência de buffers, sinais de cancelamento, escopo de IDs, bounds, recursos compartilhados e entes sem representação. A experiência mostra que uma projeção temporária para ferramentas legadas é viável e que a associação de IDs de ocorrência deve ser explícita. O adaptador IFC deve conservar GlobalId persistente, Express ID apenas para referências no arquivo, relações espaciais, tipos e grupos de propriedades/quantidades sem convertê-los a atributos Rhino ou GeoGen. Medir memória antes de processar projetos BIM grandes e comparar o custo de carregar e editar relações em `web-ifc` e Fragments. [ADR e matriz de V0.10](../v010/INTEROPERABILITY.md#ifc)
