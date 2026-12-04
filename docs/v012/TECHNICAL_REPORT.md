# AKG V0.12.0 — OpenBIM Foundation

## A. Git e baseline

A árvore inicial estava limpa em `7835712`, na V0.11 consolidada. A implementação Rhino era `83cac75` sobre `16969eb`. A `main` local e remota estava em `22616c8`, cinco commits atrás da candidata V0.11. A branch `feat/v0.12-openbim-foundation` partiu diretamente de `7835712`. A implementação foi registrada em `515dd4a`. O segundo commit registra decisões, resultados e handoff.

Antes das mudanças passaram lint, tipos, 94 testes, build padrão, `test:v010`, `test:v011` com o caso RhinoCommon, `test:rhino-common` e os benchmarks GLB/3DM. O ambiente usa Node 22.14.0, Next.js 16.4.6, Three.js 0.187.0, React Three Fiber 9.8.2, Zustand 5.1.0, Ajv 8.20.0 e rhino3dm 8.32.1. Use `git log --oneline 7835712..HEAD` e `git status --short --branch` para verificar a série local.

## B. Decisões arquitetônicas

O adaptador usa web-ifc 0.0.81 single-thread e o renderer compartilhado. Um Worker descartável valida e lê o IFC, calcula os envelopes posicionados e transfere geometria e semântica. Psets e Qtos são compartilhados por referência e o Inspector resolve conjuntos da seleção atual. A estratégia evita reter o parser após a abertura. A V0.14 poderá avaliar um cache processado para consultar volumes maiores de dados por demanda. [ADR e orçamentos](IFC_IMPORT.md)

## C. Implementação

| Superfície | Caminhos |
|---|---|
| Extração, unidades, relações, índices, normalização | `geogenviewer/src/lib/geogen/importers/ifc/` |
| Contratos e reutilização da cena | `src/lib/akg/import.ts`, `model.ts`, `src/lib/geogen/importers/akg-gltf.ts` |
| Inspector, Explorer, seleção, visibilidade, quantificação | `ifc-panels.tsx`, `viewer-panels.tsx`, `viewer.tsx`, `viewer-store.ts`, `visibility-state.ts`, `viewport.tsx` |
| Distribuição e CSP | `prepare-ifc-runtime.mjs`, `prepare-validators.mjs`, `validation/standalone.ts`, `serve-static-v012.mjs` |
| Referência independente e testes | `experiments/ifc/`, `ifc-fixture.mjs`, `check-ifc-reference.mjs`, `verify-v012.mjs`, `v012-ifc.test.mjs` |

O único novo pacote de produção é `web-ifc` 0.0.81. Fragments e IfcOpenShell ficaram no laboratório, em diretórios ignorados. O importador preserva GLB, glTF autocontido, Rhino e os pares GLB + manifesto. O IFC entra pelo mesmo registro e pode ser aberto pelo seletor ou arrastado.

## D. Compatibilidade IFC

IFC2x3 TC1 e IFC4 ADD2 TC1 são funcionais nos arquivos do corpus. IFC4.3 ADD2 foi lido em um caso de ponte e segue experimental. A semântica distingue GlobalIds, Express IDs e o escopo AKG, além de classes, tipo, ocorrência, contenção, agregação, relações de abertura, material e classificação. Psets e Qtos preservam nome, tipo, unidade e origem. A API do parser define a cobertura geométrica. IFCZIP e IFCXML ficam fora desta etapa. [Matriz por família e representação](IFC_IMPORT.md#geometria-origem-e-perdas)

## E. Exatidão geométrica

Com IfcOpenShell 0.8.5, o ensaio verificou unidades, GUIDs e classes de 404 entidades `IfcRoot` em cinco arquivos públicos de certificação. Os 85 envelopes comparados passaram na tolerância de 2 mm em dimensões e posicionamento. A leitura explícita de IfcSpace recuperou os dois espaços no IFC2x3 de arquitetura que o streaming geral do parser deixava de fora. Envelopes superestimados em geometrias rotacionadas foram corrigidos calculando os limites dos vértices transformados.

Na parede oficial com janela, o resultado triangulado foi **1,5000 m³** nos dois leitores. O vazio ficou fora dos sólidos exibidos, e as relações de abertura e preenchimento foram preservadas. O IfcOpenShell devolveu coordenadas brutas em milímetros nesse arquivo específico mesmo com a conversão de volta desativada. O utilitário registrou o fator 0,001, conferido nas dimensões STEP e na unidade declarada. As coordenadas da referência e do viewer foram comparadas em metros.

Fixtures sintéticas verificaram uma parede de 3 × 2,5 × 0,2 m em IFC2x3 e IFC4, posições encadeadas, milímetros e deslocamento de 10 km. O teste também verificou a referência a EPSG:31983 e os parâmetros de map conversion. O viewer preserva georreferência declarada e não aplica automaticamente uma transformação de CRS. [Comparação independente](../../geogenviewer/test-results/v012/corpus/comparison.json) · [Oráculo](../../experiments/ifc/validate_ifc_reference.py)

## F. Ferramentas BIM

- **Explorer** reutiliza a árvore com as perspectivas de componentes, estrutura espacial e classes. Controles de visibilidade, isolamento e enquadramento apontam para as mesmas ocorrências.
- **Inspector** apresenta atributos, GlobalId copiável, Express ID, contexto, tipo, Psets, Qtos, materiais, classificações, relações e limites derivados da malha. Troca rápida de objeto cancela o pedido anterior.
- **Filtros** combinam classe, edifício, pavimento, espaço, tipo, material, PredefinedType, nome/ID e propriedade. A regra de propriedade aceita existência ou igualdade tipada na unidade declarada.
- **Visualização BIM** colore por classe, pavimento, tipo ou material com legenda. O controle retorna aos materiais originais e reutiliza seleção, instanciamento e cortes.
- **Quantitativos** contam ocorrências e somam apenas quantidades declaradas compatíveis. Cobertura, unidade, origem e nomes de conjuntos acompanham a exportação CSV. Dados de tipo ficam disponíveis para inspeção.
- **Revisão** usa o comparador existente e, após associação explícita, GlobalIds únicos identificam correspondências IFC iniciais. Comparação semântica completa e Systems View ficam pendentes.

## G. Desempenho

| Benchmark | Amostras | Bytes de fonte | Parsing p50/p95 | Semântica p50/p95 | Geometria p50/p95 | Normalização p50/p95 | Total p50/p95 |
|---|---:|---:|---:|---:|---:|---:|---:|
| IFC, 1 parede | 25 | 2.711 | 0,06/0,07 ms | 0,88/1,36 ms | 0,11/0,29 ms | 0,31/0,48 ms | 1,37/2,29 ms |
| IFC, 100 paredes | 15 | 10.820 | 0,11/0,14 ms | 2,00/2,98 ms | 1,50/2,26 ms | 2,02/2,50 ms | 5,72/7,98 ms |
| IFC, 1.000 paredes | 15 | 85.720 | 0,44/0,71 ms | 11,47/14,83 ms | 10,16/14,26 ms | 12,92/18,21 ms | 35,74/48,80 ms |
| IFC, 10.000 paredes | 10 | 859.920 | 3,46/4,50 ms | 90,19/102,43 ms | 85,22/89,85 ms | 177,77/207,58 ms | 361,39/389,73 ms |
| IFC4.3, ponte de certificação | 10 | 1.739.554 | 7,81/8,20 ms | 3,73/5,19 ms | 6,79/9,74 ms | 1,76/2,53 ms | 20,52/25,24 ms |

O runtime WASM iniciou em 13,63 ms em uma amostra fria no Node. A tabela mede o parser aquecido com a fonte em memória. No caso de 10 mil paredes, a cena tem uma geometria reutilizada e 120 mil triângulos expandidos. O Worker transferiu 960 bytes de geometria. A semântica teve estimativa de 11.133.474 bytes. A agregação registrou 3,84/5,91 ms. O acesso ao Pset por ID ficou abaixo de 0,01 ms no índice local. A consulta de linha no parser residente mediu 0,02/0,06 ms sem transporte de mensagens. O processo Node registrou 582 MiB de RSS na amostra ativa de 10 mil paredes. A sonda residente mediu 596 MB antes do descarte e 525 MB depois de fechamento, descarte e coleta. As amostras refletem o processo Node e sua atividade acumulada. Heap WASM, memória real da GPU, I/O físico e FPS ativo não foram isolados. [Benchmark IFC e sonda residente](../../geogenviewer/test-results/v012/benchmark.json)

| Regressão no mesmo ambiente | Baseline V0.11 p50/p95 | V0.12 p50/p95 |
|---|---:|---:|
| GLB, 10 mil ocorrências | 155,42/166,51 ms | 145,57/172,43 ms |
| 3DM, 10 mil blocos | 486,27/532,89 ms | 462,61/505,84 ms |

O GLB baixou no p50 e subiu no p95 entre as rodadas. Na mesma rodada da V0.12, o pipeline legado GLB marcou 136,29/145,89 ms. A normalização ainda domina 3DM e representa 49% do tempo no stress IFC. A ponte passou a evitar alocações semânticas redundantes quando o adaptador fornece essas entidades. O IFC calcula envelopes no Worker e monta a cena em lotes de até dois mil componentes. [Log GLB](../../geogenviewer/test-results/v012/benchmark-v010.log) · [Log 3DM](../../geogenviewer/test-results/v012/benchmark-v011.log)

Na abertura de `/viewer`, o Chrome requisitou 12 chunks JavaScript que somaram 2.601.660 bytes iniciais sem compressão. A V0.11 mediu 2.431.121 bytes. O crescimento observado foi de **170.539 bytes (7,0%)**. O build padrão completo tem 18 chunks e 3.082.161 bytes. O adaptador IFC carrega seu chunk de 10.456 bytes sob demanda. O Worker tem 2.495 bytes, o wrapper web-ifc tem 6.146.968 bytes e o WASM tem 1.721.836 bytes. GLB e Rhino não pediram esse runtime.

O smoke padrão registrou 691–2.909 ms e o estático 596–1.661 ms entre a seleção e o evento de frame após a chamada de desenho, com uma amostra por tela. O resultado inclui leitura, inicialização e transferência. O desktop carregou GLB e um pacote GeoGen na mesma sessão antes do IFC. O SwiftShader e o evento assíncrono de quadro não medem latência real de GPU móvel.

## H. Fragments

Foi isolado `@thatopen/fragments` 3.6.1 com web-ifc 0.0.81 e Three.js 0.187.0. O ensaio fez oito conversões por fonte com `IfcImporter`, `parseOnce` e saída comprimida.

| Fonte compartilhada | AKG p50/p95 aquecido | Fragments p50/p95 por conversor | Bytes comprimidos |
|---|---:|---:|---:|
| IFC2x3 arquitetura | 4,51/6,09 ms | 37,26/78,36 ms | 15.520 |
| IFC4 parede com abertura | 2,06/2,28 ms | 22,20/44,77 ms | 3.799 |
| IFC4 estrutura | 4,90/5,71 ms | 34,26/67,69 ms | 18.047 |
| IFC4 instalações | 3,06/3,57 ms | 28,33/56,33 ms | 11.354 |
| IFC4.3 ponte | 20,52/25,24 ms | 56,06/100,32 ms | 52.134 |
| 1.000 paredes | 35,74/48,80 ms | 73,56/94,88 ms | 44.478 |

O AKG usa parser aquecido e monta a projeção da cena. Fragments inicia o conversor e serializa um arquivo compacto. Os números caracterizam esses estágios. Memória de render, picking, clipping, FPS, recuperação de cache e Android ficam fora da comparação. Recomenda-se manter a importação direta e avaliar Fragments como cache IFC na V0.14. Comparar reabertura, memória e paridade de IDs, georreferência, seleção, visibilidade e quantidades sobre os mesmos modelos. [Prova de conceito](../../experiments/ifc/compare_fragments.mjs) · [Dados](../../geogenviewer/test-results/v012/fragments.json)

## I. Segurança e CSP

A entrada tem validação de assinatura, schema e terminador STEP. O Worker limita linhas, entidades, relações, propriedades, ocorrências, profundidade indireta nas consultas e buffers. O parser ainda pode alocar antes de completar a validação interna. Textos e caminhos do documento são lidos como dados. O processo local não executa scripts do arquivo nem busca referências externas. Os seis schemas de documentos GeoGen passaram para Ajv standalone gerado no build, com as mesmas opções previamente usadas no runtime. A auditoria npm de produção encontrou zero vulnerabilidades. O build estático validou o manifesto GeoGen e o Worker IFC sem `'unsafe-eval'` na página e no Worker IFC. A política mantém `'wasm-unsafe-eval'` para compilar WebAssembly. O binding upstream do Rhino 8.32.1 usa geração de JavaScript e precisa de `'unsafe-eval'` na resposta do próprio Worker. O teste confinou essa exceção ao caminho do Worker Rhino e validou a troca de formatos. [Política e servidor de teste](../../geogenviewer/scripts/serve-static-v012.mjs)

## J. Plataformas

O smoke usa Chrome 159.0.8154.59 em desktop 1440×900, tablet 768×1024 e 1024×768 e celular 375×812, com toque emulado nos tamanhos móveis. Os assets são da mesma origem. GLB e GeoGen com manifesto seguem sem carregar os parsers IFC ou Rhino, e uma abertura Rhino não inicia web-ifc. O Worker carrega WASM com MIME `application/wasm`. Desktop físico de QA usa SwiftShader. Tablet físico, WebView Android e o objetivo de aproximadamente 30 FPS em tablets continuam sem medição. SDK, ADB e Java não foram encontrados. Nos quatro tamanhos, o smoke observou zero requisições externas, zero erros de página, zero overflow horizontal e zero violações axe. [Web](../../geogenviewer/test-results/v012/web-smoke.json) · [Estático com CSP](../../geogenviewer/test-results/v012/static-smoke.json)

Com toda a rede desligada, um novo Worker pode ficar sem acesso aos assets. O smoke registra o comportamento e confirma a preservação da cena anterior. A distribuição local utiliza o mesmo build. Cache persistente do shell e recarga fria ficam para a PWA.

## K. Verificação e corpus

Arquivos públicos CC BY 4.0 da revisão `5030f652e85d3e679b392fcb38bfa3328d6d9f79` do repositório de certificação buildingSMART. Foram baixados para `geogenviewer/test-results/v012/corpus`, fora do Git. [Revisão do corpus](https://github.com/buildingSMART/Certification-datasets/tree/5030f652e85d3e679b392fcb38bfa3328d6d9f79) · [Licença do corpus](https://github.com/buildingSMART/Certification-datasets/blob/5030f652e85d3e679b392fcb38bfa3328d6d9f79/LICENSE)

| Nome local | Arquivo de origem |
|---|---|
| `2x3-architecture.ifc` | IFC 2x3 TC1 / Simple-Scene / Building-Architecture |
| `4-opening.ifc` | IFC 4 ADD2 TC1 / ISO Spec - ReferenceView_V1.2 / wall-with-opening-and-window |
| `4-structural.ifc` | IFC 4 ADD2 TC1 / Simple-Scene / Building-Structural |
| `4-hvac.ifc` | IFC 4 ADD2 TC1 / Simple-Scene / Building-Hvac |
| `43-bridge.ifc` | IFC 4.3 ADD2 / Simple-Scene / Infra-Bridge |

Com os arquivos locais e IfcOpenShell 0.8.5 disponível, execute o roteiro abaixo. O benchmark GLB usa o checkout histórico descrito na V0.10. [Preparar baseline GLB](../v010/TECHNICAL_REPORT.md#j-verificação)

```powershell
python experiments/ifc/validate_ifc_reference.py <arquivos-ifc> --output geogenviewer/test-results/v012/corpus/oracle --source-unit-geometry 4-opening
cd geogenviewer
npm ci
npm run lint
npm run typecheck
npm test
npm run build
npm run test:v010
npm run test:v011
npm run test:rhino-common
npm run test:ifc-reference
$env:GEOGEN_V012_NATIVE = '1'
npm run test:v012
npm run benchmark:v010
npm run benchmark:v011
$env:GEOGEN_V012_CORPUS = '1'
npm run benchmark:v012
npm audit --omit=dev
```

Durante a validação, passaram 101 testes unitários, as regressões `test:ui`, `test:v05`, `test:v06`, `test:v07`, `test:v08`, `test:v09`, `test:v091`, `test:v0912`, `test:v0914`, `test:sprint-c`, Sprint B na porta 3495, `test:v010`, `test:v011` e `test:rhino-common`. A comparação independente passou em cinco arquivos. Os ensaios de desempenho rodaram em sequência. O corpus independente usa amostras de certificação. Ainda faltam ensaios com múltiplos exportadores comerciais de arquitetura, infraestrutura IFC4.3 adicional e posicionamentos que exigem conversão de CRS.

Para a distribuição estática, rode `npm run build` com `GEOGEN_STATIC_EXPORT=1` e execute `node scripts/serve-static-v012.mjs`. Em outro terminal, defina `GEOGEN_V012_ORIGIN=http://127.0.0.1:3421` e `GEOGEN_V012_CSP=1` antes do smoke.

## L. Matriz de aceite

| Nº | Critério | Estado e evidência |
|---:|---|---|
| 1 | Abertura IFC2x3 e IFC4 | Validada em Chrome e corpus |
| 2 | Processamento local | Validado por rede e assets de mesma origem |
| 3 | Import Registry | Implementado e verificado nas transições de formato |
| 4 | WASM sob demanda | Validado pela ausência de requisição em GLB e Rhino |
| 5 | Worker | Parsing, semântica, geometria e transferência em Worker |
| 6 | Associação entidade ↔ geometria | Validada em fixtures, corpus e picking existente |
| 7 | GlobalId e Express ID | Validados em arquivos distintos e duplicatas sintéticas |
| 8 | Estrutura espacial | Validada com relações de origem e casos IfcSpace |
| 9 | Classes IFC | Disponíveis por classe e em pesquisa |
| 10 | Relações tipadas | Validadas para contenção, agregação, tipos, propriedades e aberturas do corpus |
| 11 | Psets | Inspeção e precedência ocorrência/tipo validadas |
| 12 | Qtos e unidades | Validados com valores declarados e cobertura |
| 13 | Tipo e ocorrência | Diferenciados no índice, Inspector e filtros |
| 14 | Materiais e classificações | Parcial para estruturas avançadas. Associações acessíveis preservadas |
| 15 | Unidades e placements | Validados em metros, milímetros e deslocamento de origem. CRS declarado preservado |
| 16 | BIM Inspector | Validado no Chrome |
| 17 | Navegação espacial e por classe | Integrada à árvore e seleção existentes |
| 18 | Filtros | Filtros básicos e igualdade/existência testados |
| 19 | Cor por classe e pavimento | Validada com legenda e retorno à aparência original |
| 20 | Quantitativos | Agregação inicial e exportação CSV verificadas |
| 21 | Declarado e derivado | Qtos e dimensões geométricas em seções distintas |
| 22 | Medições e cortes | Validados no Chrome sobre a malha de referência |
| 23 | Gerenciamento de recursos | Limites, fases e perfis integrados |
| 24 | Cancelamento, falhas, troca | Validados em smoke e descarte testado em Node |
| 25 | GLB, glTF e 3DM | Suítes anteriores e fluxo de troca passaram |
| 26 | GeoGenExporter | Schema preservado e verificado com manifesto público |
| 27 | Web padrão e estático | Smoke de ambos os modos |
| 28 | Corpus independente | Cinco arquivos buildingSMART e referência IfcOpenShell |
| 29 | Benchmarks e memória | Ensaio reproduzível e estimativas documentadas |
| 30 | Fragments | Ensaio isolado de conversão e implicações para cache |
| 31 | Limites IFC4.3 | Experimental no arquivo de ponte, cobertura restrita |
| 32 | Preparação SKP, tablet e Android | Arquitetura compartilhada. Android e tablet físico pendentes |
| 33 | Testes de código | Lint, tipos, unitários, regressões e browser |
| 34 | Evidência das compatibilidades | Matriz distingue resultado funcional, parcial e experimental |

## M. Homologação manual

1. Em `geogenviewer`, rode `npm run dev` e abra `http://localhost:3000/viewer`.
2. Abra um IFC2x3 ou IFC4 pelo seletor ou arrastando o arquivo. Compare a forma geral, a escala, unidades e origem em **Exibição → Diagnóstico → Compatibilidade IFC**. Exporte o JSON quando houver perdas.
3. Abra **Estrutura → Espacial** e expanda edifício e pavimento. Alterne para **Classes**, selecione uma ocorrência pelo nome ou pelo viewport e use ocultar, isolar e enquadrar.
4. Em **Propriedades**, copie o GlobalId e compare classe, Express ID, tipo, Psets, Qtos, materiais e relações. Confirme que quantidades de tipo têm identificação distinta de quantidades da ocorrência.
5. Em **Filtros BIM**, combine classe e pavimento e aplique um Pset. Em **Visualização BIM**, selecione cor por classe e por pavimento. Verifique a legenda e retorne para **Materiais originais**.
6. Em **Inspeção espacial**, meça dois pontos de uma malha e ative um plano de corte. Confira o vazio de uma janela sem um volume extra no viewport.
7. No workspace **Quantitativos**, agrupe por classe, pavimento, tipo ou material e exporte CSV. Confira cobertura e unidade de GrossVolume e NetVolume. Alterne os perfis e confira que o valor declarado permanece igual.
8. Abra outro IFC, um 3DM e um GLB. Cancele uma abertura e confirme a preservação da cena ativa. Para ampliar o corpus, configure o exportador BIM para incluir hierarquia, GlobalIds, propriedades, quantidades de base e materiais quando suportados.

## N. V0.13 SketchUp Native Import

Reutilizar o registro universal, Worker descartável, buffers transferíveis, escopo de identidade, geometria compartilhada, ocorrências e relações tipadas. Investigar OpenSKP, a API oficial como oráculo e um corpus independente com grupos, tags, instâncias aninhadas, texturas, unidades, cenas, arestas e materiais por face. A classificação IFC e a hierarquia espacial são projeções do adaptador BIM. O núcleo pode receber uma hierarquia de componentes SketchUp sem inferir classes construtivas. A V0.14 deve validar representação processada e cache antes de torná-los formatos de trabalho.
