# AKG V0.15.0 · Interaction & Precision Engine

**Data** 04/12/2026

**Base** `ae03c9d` em `main`, contendo `ee5268f`. A árvore inicial estava limpa. Branch `feat/v0.15-interaction-precision-engine`.

## Escopo

A V0.15.0 adiciona fundamentos de seleção, snapping, medição e integração funcional. A identidade **AKG — Architecture, Knowledge & Geometry** está registrada em [PRODUCT_IDENTITY.md](PRODUCT_IDENTITY.md). AKG é o nome público da aplicação. Os contratos do GeoGenExporter permanecem interoperáveis. [Registro da migração](REPOSITORY_MIGRATION.md) As decisões de geometria, estado, persistência e fronteira visual estão em [ADR.md](ADR.md) e no [handoff para Gemini](../../UI_UX_HANDOFF_V015.md).

## Auditoria e mudanças

O inventário completo de arquivos está em `git diff --stat ae03c9d..HEAD`.

| Antes | Aplicação na V0.15.0 | Arquivos centrais |
|---|---|---|
| Regras de workspaces separadas por formato | Registro de capacidade, escala e carregamento, usado pelo seletor, paleta e comandos. IFC tem entrada BIM com as ferramentas semânticas existentes | `state/workspace-registry.ts`, `state/viewer-store.ts` |
| Pick de clique/tap e seleção por modificadores | Caixa com direção ou regra explícita, operações de conjunto, contagem e confirmação. Mouse, toque, caneta e teclado chegam ao mesmo contrato | `interaction/selection.ts`, `scene/box-input.ts`, `state/interaction-store.ts` |
| Encaixes avaliados na face de malha | Provedor de precisão usa vértices e faces representadas e os segmentos de linhas e curvas. Rotula origem e tipo da referência | `interaction/precision.ts`, `scene/viewport.tsx` |
| Medições V1 persistidas por âncora | Fluxo adicional de sessão com ponto–ponto, ponto–aresta, ponto–face, folga e ângulo. Inclui deltas, referências, avisos, unidades e overlays | `interaction/precision.ts`, `scene/inspection-scene.ts`, `components/interaction-tools.tsx` |
| Quantificação declarada e derivada | Tipos preparatórios para valores, unidades, atribuição, classificação e proveniência de Knowledge | `lib/akg/knowledge.ts` |

## Validação e critérios

| Critério | Evidência | Estado |
|---|---|---|
| Window, Crossing, perspectiva e ortográfica | Primitivas sem vértice interno, envelopes falsos positivos, grupo com mais de um drawable, ponto ocluso, escopo da vista e clipping | Validado em testes geométricos. Navegador exercitou caixa pelo fluxo normal |
| Identidade e visibilidade | IDs individuais em batch, espelhamento preservado, exclusão de ocultos e GUID IFC. Importação e cache seguem pela regressão V0.14 | Validado nos conjuntos testados |
| Incluir, remover, inverter, limpar e selecionar no contexto | Testes unitários de operação de conjunto. Contagem, consulta e confirmação no navegador | Validado |
| Snaps e perpendicular | Prioridade determinística, pinagem por tolerância de tela, camada de referência, limite finito, transformação acumulada não uniforme e espelhada, e clipping | Validado na representação. NURBS exata adiada |
| Geometria de medição | Distâncias de referência por fórmula independente, ângulo e conversões. Navegador confirma ponto–ponto, ΔXYZ e overlay | Validado com fixtures. Ponto–superfície abrange a face triangulada escolhida |
| Folga | 0,1 / 0,2 / 0,5 / 1 / 2 mm, com offset de coordenadas, espelhamento e escala. Rejeição de falta de sobreposição e variação excessiva | Validado para regiões sintéticas. Estimativa de folga na representação |
| Dispositivos | Chrome desktop, clique e arraste, teclado, 1024×768 com toque emulado e dois cantos | Validado em emulação. Caneta física, tablet físico e Android pendentes |
| Visible Only e tracking | Seleção Through, com separação entre oclusão e visibilidade. Guia temporária da primeira referência e perpendicular | Parcial. Visible Only e SmartTrack completo adiados |
| Workspaces, GeoGen e Knowledge | Registro e testes por capacidade. BIM e fluxos compatíveis do GeoGen utilizam componentes existentes. Knowledge tem tipos de integração | Funcional. Edição em lote e persistência de Knowledge previstas para V0.15.2 |

A linha de base passou lint, 113 testes, build normal, tipos e `test:v014`. Na V0.15.0, lint, typecheck, 123 testes, build normal e exportação estática passaram. A exportação servida localmente também passou `test:v011`, `test:v012`, `test:v013` e `test:v014`. `test:rhino-common`, `test:sketchup-reference` e `test:ifc-reference` exercitaram os corpora existentes de RhinoCommon, SketchUp C SDK e IFC buildingSMART/IfcOpenShell. `test:v014` verificou formatos, reabertura, pacote local e regiões. `test:v0914` registrou interações e auditoria da interface. A suíte adicional `test:v015` verifica o retângulo, escape, teclado, toque emulado, resultado de medição e ausência de erros de página.

## Refinamento do Precision System antes da integração visual

Nearest já existia. A projeção em pixels, corrigida para perspectiva, foi preservada e estendida aos segmentos locais da mesma curva no conjunto de hits. O provedor recorta o segmento pelos planos de seção e, quando necessário, pela profundidade da câmera. O resultado é exato sobre o segmento representado e acompanha a aproximação da discretização quando a fonte é curva.

| Recurso | Estado e decisão geométrica |
|---|---|
| Intersection | Ativo por padrão em etapas de seleção de ponto. Testa segmentos finitos em 3D e guarda as duas referências. A tolerância em espaço mundial é de 1 nm em escala normal, ajustada ao arredondamento para coordenadas muito distantes. Uma separação aceita pela tolerância e acima do arredondamento recebe o estado aproximado. Sobreposições colineares sem ponto único ficam sem candidato. |
| Center | Ativo por padrão quando há metadado Rhino elegível. Extrai o centro nativo de `ArcCurve` ou usa o centro de uma NURBS circular reconhecida pelo SDK, com precisão aproximada para o reconhecimento. O centro local acompanha transformações e cache, e é elegível em tela após adquirir a curva pelo picking. Uma única referência de centro é mantida na vista. Um cache antigo pode ser regenerado a partir da fonte para obter o metadado. |
| Axis Alignment | Opt-in em Ponto a ponto. Projeta o destino nos três eixos CAD que passam pela primeira referência. A distância ao cursor determina se a guia pode ser escolhida. |
| Parallel Tracking | Opt-in em Ponto a ponto. A guia passa pela primeira referência e usa a direção do segmento capturado ou de um segmento local sob o cursor. A precisão registra a eventual origem discretizada. |
| Ortho | Opt-in em Ponto a ponto. A confirmação usa apenas o componente dominante no referencial CAD ativo, com X, Y e Z e vertical Z. Continua operante com os snaps globais desligados. O corte pode invalidar a projeção. No contrato, `PrecisionFrame` aceita uma base ortonormal orientada. A aplicação usa o referencial CAD global existente. |

A coleta adicional para os snaps reaproveita o raycast existente. Examina até 64 hits e usa até oito segmentos nas consultas locais. Uma mesma curva pode oferecer mais de um segmento. Junções adjacentes da mesma polilinha ficam a cargo do snap de extremo. O Intersection descarta cruzamentos aparentes em tela. O Center usa exclusivamente o centro identificado na fonte. A aquisição não cobre arcos fora do conjunto de hits, e a oclusão do centro em sua própria projeção não é avaliada por um passe adicional. Nenhuma dessas operações varre a geometria inteira para oferecer novos candidatos.

Os testes independentes cobrem projeção perspectiva e recortes de Nearest, segmentos oblíquos e coordenadas distantes, linhas reversas em profundidade, pares de referências, arcos e círculos Rhino com rebase e reabertura pelo cache, projeção nos eixos CAD, paralelismo e Ortho com corte e referencial girado. Nesta revisão passaram lint, typecheck, 129 testes, build normal, exportação estática e as regressões `test:rhino-common` e `test:v014`. `test:v015` confirmou a aquisição e o uso de Center, o alvo Intersection e a gravação de Ortho com dois componentes nulos. Em 34 amostras de desktop em Chrome/SwiftShader com fixtures pequenas, picking teve mediana de 0,1 ms e máximo de 3,7 ms. Snapping após o picking teve mediana de 0,1 ms e máximo de 0,8 ms. A suíte passou a incluir um cenário Rhino, por isso os máximos têm uma distribuição de casos diferente da entrega inicial. [Testes geométricos](../../geogenviewer/tests/v015-precision.test.mjs) · [Estados, símbolos e contratos de integração](../../UI_UX_HANDOFF_V015.md#snapping-tracking-e-medidas)

## Benchmarks da entrega inicial

`benchmark:v014` foi executado para GLB, Rhino, IFC e SKP. Os dados em `geogenviewer/test-results/v014/benchmark.json` medem importação e restauração de recursos em Node. A escrita de cache, a decodificação e o custo WebGL variam entre os dispositivos.

| Formato | Fonte p50 | Cache p50 | Pacote p50 |
|---|---:|---:|---:|
| GLB | 2,1 ms | 1,3 ms | 1,7 ms |
| 3DM | 5,7 ms | 2,3 ms | 2,4 ms |
| IFC | 100,2 ms | 130,1 ms | 150,4 ms |
| SKP | 411,7 ms | 1.148,7 ms | 1.164,7 ms |

`benchmark:v014-render` repetiu 5 chamadas WebGL por quadro nas 13 amostras da candidata, no cenário SKP compatível de 10 mil ocorrências em Chrome/SwiftShader. A referência original desse cenário, publicada na V0.14, foi de 20.001. Esse cenário mede a órbita, em uma única vista e sem destaque de uma seleção em massa.

A telemetria de duração é local, por evento `akg-query-timing`, sem tráfego externo. As amostras V0.15 distinguem cálculo de retângulo, picking, snapping, confirmação e aplicação visual do destaque. São tempos no ambiente e fixtures indicados.

| Operação em fixtures pequenas · Chrome/SwiftShader | Amostras | Mediana | Máximo |
|---|---:|---:|---:|
| Consulta retangular | 4 | 0,9 ms | 0,9 ms |
| Atualização da seleção | 2 | 0,1 ms | 0,1 ms |
| Aplicação visual do destaque | 2 | 0,3 ms | 0,3 ms |
| Picking | 25 | 0,1 ms | 0,8 ms |
| Snapping após picking | 25 | Abaixo da resolução do cronômetro | 0,3 ms |
| Confirmação de referência de medição | 2 | 0,3 ms | 0,3 ms |

Em uma execução de estresse com `GEOGEN_V015_SKP` apontando para `test-results/v014/10000-occurrences.skp`, selecionar na vista encontrou 10.000 ocorrências. A consulta levou 19,4 ms, a atualização do estado 1,3 ms e o destaque 30,6 ms. Essa consulta ocorre no comando explícito. [Dados produzidos por test:v015](../../geogenviewer/test-results/v015/report.json)

## Homologação

Execute em `geogenviewer/` com Node 22.14 ou superior.

```powershell
npm run lint
npm run typecheck
npm run test
npm run build
npm run test:v015
npm run test:v014
npm run test:v0914
npm run test:rhino-common
npm run test:sketchup-reference
npm run test:ifc-reference
npm run benchmark:v014
npm run benchmark:v014-render
$env:GEOGEN_STATIC_EXPORT = "1"
npm run build
Remove-Item Env:GEOGEN_STATIC_EXPORT
```

- Abra a demonstração de contrato ou importe o GLB e manifesto de `public/demos`. Em **Inspeção espacial**, escolha **Seleção retangular**. Arraste da esquerda e da direita ou escolha a regra explicitamente. Confirme e teste as operações aditiva e subtrativa.
- Em tablet ou modo touch, use dois toques para marcar os extremos. Inspecione candidatos antes de confirmar e verifique cancelamento ao trocar a vista.
- Em **Medição de precisão**, use duas referências. Teste linhas ou curvas para extremo, ponto médio e perpendicular. Para folga, escolha duas faces com área comum. Compare a leitura com a distância conhecida da fixture. Cada resultado tem avisos e precisão de sua representação.
- Use as capturas [desktop](../../geogenviewer/test-results/v015/desktop-precisao.png) e [tablet emulado](../../geogenviewer/test-results/v015/tablet-emulado-retangulo.png) produzidas localmente.

## Limites em aberto

A seleção considera geometria residente em representação estática e usa o clipping da vista. Casos de pior custo incluem malhas muito densas nos limites da caixa. O picking usa os testes de bounds do raycast existente. Uma malha densa aceita na fase de bounds ainda pode exigir percorrer os seus triângulos em um frame de picking. A precisão usa o hit e a representação disponível. Segmentos de curvas discretizadas têm precisão limitada à representação disponível. O Center tem acesso ao metadado nativo elegível da fonte Rhino. Interseções analíticas de curvas gerais e SmartTrack completo seguem fora deste refinamento. A seleção de um GLB com instancing nativo e sem identidade por ocorrência publicada opera no componente disponível. Medidas avançadas expiram com a sessão do modelo, enquanto exportação da inspeção V1 continua pelos tipos preexistentes.

Reabertura IFC/SKP pesada, expansão de metadados, tamanho de algumas representações e limites de memória permanecem no backlog. O feedback humano de V0.14 com 3DM e SKP de aproximadamente 20 MB permanece um registro histórico independente. Os testes desta versão usaram fixtures sintéticas e corpora existentes.
