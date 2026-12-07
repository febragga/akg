# Clash Detection Engine 2.0

Entrega na branch `feat/clash-detection-engine` sobre `d349805` e o conjunto de trabalho local da IFC Knowledge Engine. O pacote ainda declara `0.15.1`. `0.15.3` é a versão sugerida depois da homologação da V0.15.2 e desta etapa.

## Auditoria e baseline

A auditoria encontrou dois fluxos geométricos relevantes. O Walk V0.15.1 testa uma cápsula cinemática contra triângulos residentes, com avanço conservador, teste de apoio e BVHs por malha e por ocorrência. A comparação de revisões usa identidade, envelopes, amostras de distância e assinaturas geométricas para medir mudança. Nenhum dos dois gera testes entre grupos de elementos, nem relata sobreposição de AABB como colisão confirmada. A IFC Knowledge Engine já estava disponível no checkout, com identidade escopada, semântica e consultas. As dependências instaladas são Three.js 0.187.0, Next.js 16.4.6 e web-ifc 0.0.81.

| Requisitos do pedido | Estado anterior |
| --- | --- |
| 1–3 · Contexto, auditoria e baseline | Walk e comparação de revisões implementados. Ausência de baseline de coordenação entre pares. |
| 4–7 · Núcleo, contrato, coordenadas e broad phase | Parcial. ModelData, transforms de repouso, geometria compartilhada e BVHs usados pelo Walk. |
| 8–12 · Narrow phase, qualidade, classificação, tolerâncias e métricas | Parcial. Distância segmento–triângulo para cápsula e topologia para métricas de revisão. Coordenação de sólidos, contato e afastamento ausentes. |
| 13–14 · Knowledge e contexto IFC | API implementada. Integração com detecção entre pares ausente. |
| 15–22 · Regras, matriz, federação, resultados, grupos, severidade e workflow | Ausentes para colisões. Identidades e referências por escopo já disponíveis. |
| 23–27 · Inspector, viewport, tabela, sessões e exportação | Seleção e isolamento implementados. Vistas e sessões de projeto existentes. Fluxo de coordenação ausente. |
| 28–31 · Workers, cancelamento, experiência e localização | Parcial. Worker de importação e progresso em outras ferramentas. Walk em thread principal. Interface traduzida em três idiomas. |
| 32–40 · Extensão AKS, testes, métricas, documentação e aceite | Geometria sintética, regressões e benchmark Walk implementados. Nenhuma API reutilizável de coordenação entre pares. |

Em 07/12/2026, `npm run benchmark:walk-collision` rodou no Windows com Intel Core 7 240H e Node 22.14.0. O ensaio sintético seleciona a geometria perto da cápsula, portanto usa outra unidade de trabalho.

| Cenário Walk | Ocorrências | Triângulos únicos | Construção (ms) | Sweep p95 (ms) | Última consulta |
| --- | ---: | ---: | ---: | ---: | --- |
| Laboratório | 35 | 16 | 1,89 | 0,0122 | 1 ocorrência e 10 triângulos candidatos |
| Repetição | 10.035 | 28 | 30,59 | 0,0115 | 1 ocorrência e 10 triângulos candidatos |
| Geometrias únicas | 2.035 | 24.016 | 26,66 | 0,0086 | 1 ocorrência e 10 triângulos candidatos |

A versão anterior passou 166 testes. As métricas de pares, falsos positivos/negativos e quantidade de clashes são inaplicáveis ao Walk. A comparação AABB no benchmark novo usa a infraestrutura espacial anterior para gerar candidatos em pares equivalentes. Serve como controle de broad phase. [Walk](v0151/COLLISION_ENGINE.md) · [Consultas espaciais](v0151/SPATIAL_QUERY_ENGINE.md) · [IFC Knowledge Engine](IFC_KNOWLEDGE_ENGINE.md)

## Contrato e algoritmos

- **Dados.** `ClashInput` aceita buffers de vértices e índices, referências a partes, matrizes afins de repouso, identidade de ocorrência e `ClashFrame` por modelo/revisão. Recursos são compartilhados entre instâncias. Cada parte usa sua transformação própria. O adaptador do viewer usa o snapshot de revisão capturado na importação. Cores, câmera, visibilidade, clipping e explosão permanecem na apresentação.
- **Coordenadas.** A implementação usa metros. As matrizes de entrada podem espelhar, girar e escalar. O adaptador do AKG aproveita a geometria já normalizada e o `sourceToModel` do IFC. A engine subtrai uma origem de cálculo conservando posições dos marcadores no referencial comum. A escala de fonte e a chave espacial são obrigatórias. Referenciais incompatíveis ou sem alinhamento retornam diagnóstico. A política de federação exige uma transformação confirmada para um referencial compartilhado. A compatibilidade do token espacial é responsabilidade de quem fornece o alinhamento.
- **Broad phase.** Dois níveis do BVH existente. Folhas representam até oito itens. O índice testa envelopes expandidos pela maior tolerância relevante e depois a distância entre envelopes. Cada par não ordenado elegível aparece uma vez. Itens em ambos os grupos continuam com a mesma identidade. Candidatos permanecem na estatística.
- **Narrow phase.** O BVH local guia travessia entre partes. A distância entre triângulos compara segmentos, faces e arestas em metros. O teste de área coplanar usa recorte do polígono. Testes de interior exigem superfícies fechadas segundo o diagnóstico de arestas. O cruzamento transversal e a testemunha de interior comum sustentam a classificação física. Quando as superfícies permanecem disjuntas, raios em direções determinísticas consultam a paridade. As amostras por casca conectada permitem identificar contenção e preservar cavidades testadas. Distâncias numéricas e pontos vêm dos triângulos. A caixa exportada é um envelope da região candidata.
- **Validade.** A inspeção de malha reúne vértices coincidentes em coordenadas locais e classifica faces duplicadas, triângulos degenerados, superfícies abertas, multiplicidade de arestas e orientação. Aberturas intencionais podem produzir evidência superficial. O algoritmo preserva o original e processa somente as faces utilizáveis. Ambiguidade e limites de trabalho aparecem como diagnóstico, evidência inconclusiva ou análise parcial. A qualidade `closed` significa arestas fechadas e orientadas para a representação utilizada.
- **Classificações.** Física, superficial, contato, contenção, afastamento, duplicação e inconclusivo descrevem geometria. Contexto IFC, resultado da regra, severidade e estado de acompanhamento são campos separados. Duplicação compara correspondência de triângulos ordenados com tolerância e considera até 10.000 triângulos por parte. O par agrega suas evidências de partes, incluindo as partes em regiões desconectadas. A tabela agrupa por tipo, pavimento, severidade ou estado.
- **Tolerâncias.** Automática numérica `max(1e-9 m, diagonal × 1e-13, módulo da origem × 8 × Number.EPSILON)`. O teste de afastamento usa `distância + tolerância numérica < requisito`. A igualdade é permitida. Contato e duplicação têm parâmetros próprios. A API aceita um limite de penetração para evidenciar avaliação indeterminada enquanto a métrica estiver indisponível. Os presets são operacionais, sem vínculo normativo.

| Preset | Contato (mm) | Afastamento (mm) | Duplicação (mm) |
| --- | ---: | ---: | ---: |
| Estrito | 0,01 | 5 | 0,01 |
| Padrão | 0,1 | 25 | 0,1 |
| Coordenação | 0,5 | 50 | 0,5 |

As referências de produto orientaram a separação entre regra, interseção e afastamento e a composição por grupos. A interface segue os controles existentes do AKG. O BVH local reutiliza o código do Walk, com isolamento das consultas. A biblioteca externa three-mesh-bvh foi dispensada porque o BVH atual já expõe folhas, envelopes locais e travessia. [Autodesk Clash Test Options](https://help.autodesk.com/cloudhelp/2023/ENU/Navisworks-Clash-Detective/files/GUID-B13377D4-8AFA-4E95-8435-C6DC4DF26AF4.htm) · [Solibri BIM Clash Detection](https://www.solibri.com/solutions/bim-quality-assurance/clash-detection)

## Operação, regras e persistência

**Colisões** fica junto das ferramentas de inspeção do visor. Grupos A e B aceitam modelo inteiro, seleção corrente, classe, tipo, material, pavimento, sistema, classificação e consulta IFC salva. Uma consulta salva novamente no painel Knowledge registra o AST de `IfcQuery`, inclusive condições por propriedade. O motor reutiliza `executeQuery` e as APIs de identidade, geometria, origem, materiais, classificação, contexto espacial e relações da base. Abertura/hospedeiro, montagem e conexão aparecem no resultado com o Express ID do registro. A disponibilidade de representação da abertura é informada pelo contrato. A geometria da parede, inclusive o recorte quando importado, decide a evidência física. Um vínculo IFC sozinho conserva o resultado geométrico.

A regra serializável permite salvar, editar, duplicar e configurar severidade, análises, grupos, tolerâncias, contextos IFC e exclusões explícitas. As exclusões usam o ID escopado ou o par local comprovado pelo hash da mesma fonte. O Inspector mostra pontos, método, qualidade, distância e relações. O usuário pode enquadrar, isolar e inspecionar os elementos com as ferramentas existentes. Marcadores azul/laranja e segmento interno representam as testemunhas geométricas quando disponíveis. Câmera ortográfica/perspectiva, estilos, cortes e visualização continuam disponíveis no visor.

O Worker modular de mesma origem recebe uma cópia transferível por geometria única, preservando os buffers do renderer. O bundle minificado do Worker mediu 280.039 bytes antes de compressão HTTP. Um índice em memória atende reexecuções do mesmo snapshot e tolerâncias diferentes. A inicialização local limita a cópia a 96 MiB, o núcleo limita 100.000 ocorrências, 500.000 triângulos únicos, 150.000 pares e 1,5 milhão de testes de triângulos. Existem também limites por par e por combinação de partes. Cancelamento durante geometria termina o Worker, e troca de modelo encerra a instância. A preparação e a avaliação semântica cedem a thread principal em lotes. O progresso mostra etapas e totais conhecidos.

A sessão JSON versão 2 mantém o referencial, regra, estado, diagnósticos, pares, métricas disponíveis e histórico. O CSV usa códigos e unidade canônicos. As quatro sessões mais recentes podem ser armazenadas por hash do arquivo e representação local, com teto de 2 milhões de caracteres e opção de download. Reexecuções equivalentes com resultados completos registram persistentes, novos e ausentes pelo mesmo arquivo. O status é alterado por uma decisão manual. Uma comparação entre arquivos exige correspondência explícita e independente de Express ID. Para BCF faltam mapeamento de tópicos, câmera, planos, snapshots e homologação de schema. [BCF-XML 3.0](https://github.com/buildingSMART/BCF-XML/blob/release_3_0/Documentation/README.md)

## Limites de cobertura

- O diagnóstico de arestas cobre a topologia local. Autointerseção global, tolerância de soldagem para costuras imperfeitas e orientação de cascas conectadas por vértices exigem verificações adicionais. Sólidos próximos de uma configuração degenerada podem produzir interseção superficial ou resultado inconclusivo. Profundidade de penetração, área de interseção e volume de sobreposição seguem indisponíveis.
- O contrato aceita entradas de múltiplos modelos alinhados. A interface executa regras na fonte atualmente aberta. A matriz de coordenação, regras por disciplina decorrentes de atribuições entre arquivos, exportação BCF e coordenação entre revisões diferentes ficam para homologação posterior.
- A tabela preserva evidências por par e por parte. Ainda falta segmentar testemunhas em regiões de uma mesma combinação de partes, salvar câmera e planos de corte por ocorrência e homologar transparência dos elementos restantes. Evidências no visor são pontos e segmentos de afastamento, com seleção e isolamento existentes.
- A validação usa fixtures com resultados analíticos, incluindo abertura, cavidade e envelopes sobrepostos sem interseção. Uma diferença de tesselação pode impedir detecção de duplicação. FPS, footprint de GPU, tablet físico e corpus profissional de coordenação continuam sem amostra comparável.

## Future AKS Extraction

`contracts.ts`, BVH, `geometry-distance.ts`, as consultas de sólidos, os testes de topologia e o motor de pares usam buffers, unidades, matrizes e identidades. São candidatos para checagem de geometria, proximidade e duplicação do futuro AKS. Three.js fornece matemática e leitura de triângulos. Os contratos podem ser extraídos com a matemática necessária em uma etapa posterior. O adaptador de renderables/rest, o Worker de publicação, a persistência do navegador, a localização e o overlay pertencem ao AKG. A interpretação de elementos analíticos precisa de um adaptador próprio para nós, membros, eixos, condições, conectividade e dados IFC. O resultado geométrico desta etapa registra evidência espacial e coordenação.

## Benchmark de pares

`npm run benchmark:clash` compara a broad phase com a consulta AABB do Walk adaptada para enumerar os mesmos pares. As duas usam o mesmo fixture em RAM e o mesmo Node. São sete amostras por cenário, com aquecimento e um ponto de coleta de heap. A narrow phase inclui suas pausas cooperativas. O ensaio não inclui importação, transferência do Worker, interface, GPU ou avaliação IFC.

| Modelo sintético | Pares possíveis | Candidatos/testados | Testes de triângulos | Resultados | Índice p50 (ms) | Broad p50 (ms) | Narrow p50 (ms) | Total p50/p95 (ms) | Reuso p50 (ms) | AABB Walk adaptada, índice/broad p50 (ms) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 100 · afastamento | 4.950 | 50 | 6.000 | 50 | 0,76 | 0,08 | 4,80 | 5,50 / 21,22 | 4,59 | 0,34 / 0,11 |
| 1.000 · afastamento | 499.500 | 500 | 60.000 | 500 | 3,08 | 0,55 | 64,48 | 66,27 / 90,69 | 71,66 | 2,50 / 1,03 |
| 10.000 · afastamento | 49.995.000 | 5.000 | 600.000 | 5.000 | 24,90 | 5,80 | 795,03 | 824,41 / 977,64 | 800,29 | 6,71 / 6,35 |
| 100 · denso | 4.950 | 4.950 | 664.156 | 4.950 | 0,41 | 1,36 | 949,01 | 950,97 / 1.031,46 | 900,39 | 0,28 / 0,99 |
| 50.000 · esparso | 1.249.975.000 | 0 | 0 | 0 | 191,23 | 36,38 | 0 | 225,90 / 284,14 | 34,37 | 32,20 / 24,02 |
| 100.000 · esparso | 4.999.950.000 | 0 | 0 | 0 | 405,61 | 95,31 | 0 | 501,40 / 590,45 | 97,08 | 78,31 / 54,64 |

Todos os cenários reutilizam 12 triângulos únicos. A broad phase rejeitou 99,99% dos pares potenciais no modelo de 10.000 elementos. O cenário denso ilustra o custo quando os envelopes se sobrepõem em todos os pares. O caso esparso de 50.000 elementos estimou 986.672 bytes para caixas e ordenação do índice. Esse valor exclui overhead de objetos, buffers e matrizes. A segunda execução, com AKG_CLASH_LARGE=100000, estimou 1.973.104 bytes de caixas e ordenação para 100.000 elementos. O heap da última amostra foi 475 MB para 50.000 e 738 MB para 100.000, mantendo simultaneamente os fixtures, o índice de controle e o índice novo. Os totais dos fixtures de afastamento e densidade corresponderam aos valores analíticos. O fixture rotacionado confirmou uma sobreposição de AABB rejeitada pela narrow phase. Esses resultados não medem precisão ou recall em projetos reais.

## Verificações e arquivos

- `akg/tests/clash-engine.test.mjs` valida sólidos separados e sobrepostos, face/aresta/vértice, afastamento e igualdade, falso candidato de AABB, instâncias, duplicação, malhas abertas e degeneradas, partes compostas, escalas, espelhamento, grandes coordenadas, escopos distintos, cavidade, abertura, semântica IFC, cancelamento e ordem determinística.
- `akg/scripts/verify-clash.mjs` cobre o Worker, progressão, sessão, exportações, seleção, descarte ao trocar a fonte e acessibilidade do painel. `akg/scripts/verify-v012.mjs` usa os controles atuais de corte, medição e Inspector preservando as verificações do fluxo IFC.
- **Criados** `akg/src/lib/akg/clash/{contracts,engine,mesh,narrow,rules,worker}.ts`, `akg/src/lib/akg/geometry-distance.ts`, `akg/src/features/viewer/components/clash-panel.tsx`, `akg/src/features/viewer/scene/clash-evidence.tsx`, `akg/src/features/viewer/state/{clash-analysis,clash-visual,ifc-knowledge-model}.ts`, `akg/scripts/{prepare-clash-runtime,benchmark-clash,verify-clash}.mjs`, os testes de colisão e este relatório.
- **Atualizados** `SpatialQuery`, consulta de cápsula, toolbar, popover, canvas, dicionários `clash.json`, painel Knowledge, `globals.css`, scripts de `package.json` e documentação de arquitetura, esquema, roadmap e handoff. O lockfile e as dependências são os da base.

Próxima etapa sugerida após verificar a base IFC e publicar a V0.15.3. Homologar coordenação com corpus profissional e tablet físico, medir memória e responsividade do Worker e escolher um corpus independente para validar sólidos e duplicação com triangulações diferentes.


| Verificação executada | Resultado |
| --- | --- |
| `npm run lint`, `npm run typecheck` e `npm run build` | Aprovados. |
| `npm test` | 179/179, incluindo 13 testes novos de geometria e semântica. |
| `npm run test:clash` | Chrome headless em PT-BR (1440×900), EN (1024×768) e FR (768×1024, escuro). IFC e glTF, troca de modelo, Worker, reuso, CSV, JSON, cancelamento e histórico. Zero violações Axe no painel e zero erros de página. |
| `npm run test:v012` | Aprovado em desktop, tablet emulado em duas orientações e telefone emulado. Cobriu GLB, manifesto GeoGen, IFC2x3 e IFC4, quantidades, cortes, medição, troca Rhino e cancelamento. O teste registrou `warmOffline=false`. |
| `npm run test:ifc-reference` e `node scripts/verify-ifc-knowledge.mjs` | Cinco IFCs de referência sem divergências do oráculo e smoke Knowledge aprovado em desktop e tablet emulado. |
| `npm run test:v014`, `npm run test:v015`, `npm run test:v0151` | Aprovados para cache de projetos, precisão e seleção, marcação, apresentação e navegação. |
| `GEOGEN_STATIC_EXPORT=1 npm run build` e smoke com `AKG_CLASH_STATIC=1` | Aprovados com CSP de mesma origem para Worker. Zero violações Axe no painel e zero erros de página nos três viewports. |
| `npm run test:v0151-collision` | 12 testes unitários e smoke Grounded Walk aprovados. Incluiu desktop, toque emulado, GLB, IFC, 3DM, SKP e liberação de entrada ao perder foco. |
