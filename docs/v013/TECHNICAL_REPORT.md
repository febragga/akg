# AKG V0.13 · Relatório técnico

**Data** 04/12/2026

**Estado** Candidata local. Importação SketchUp experimental.

## A. Git e linha de base

A branch `feat/v0.13-sketchup-native-import` partiu de `b08e29e`, HEAD consolidado de `feat/v0.12-openbim-foundation`. A implementação V0.12 é `515dd4a` e sua base V0.11 é `7835712`. A referência remota local `origin/main` estava em `22616c8`. A árvore começou limpa. A implementação está no commit `cc8193b`, o teste multiformato em `8b7bdaf` e a atualização do lockfile em `0ed9c2f`. O relatório, o ADR e o handoff ficam no commit de documentação desta branch.

Na base passaram lint, TypeScript, 101 testes, build e smokes V0.10, V0.11 e V0.12. Também foram executados os três benchmarks anteriores na mesma máquina (Windows, Intel Core 7 240H, Node 22.14.0). Logs em `geogenviewer/test-results/v013/baseline/`.

## B. Tecnologia

OpenSKP **1.8.0**, MIT, é o leitor em JavaScript. Inclui os caminhos clássico e VFF. Earcut **3.1.0**, ISC, triangula os contornos. O build usa esbuild **0.28.2** para empacotar apenas o Worker. A versão e integridade dos pacotes estão fixadas no lockfile. As verificações de versão e geometria usam o SDK SketchUp 2026 instalado localmente. [Decisão de arquitetura e alternativas](SKETCHUP_IMPORT.md) · [Licenças e procedência](../../THIRD_PARTY_NOTICES.md)

## C. Implementação

`src/lib/geogen/importers/sketchup` contém o adaptador, o Worker, a extração e a projeção do Core. O registro carrega o módulo sob demanda. Transferência de fonte, índices e atributos geométricos usa buffers transferíveis. O app reutiliza Three.js, painéis, árvore, seleção, isolamento, perfis, vistas, corte e inspeção espacial. O inspetor mostra entidades SketchUp e os quantitativos agregam ocorrências por definição. O download de diagnóstico inclui SHA-256, versão, capacidades, contagens e fases.

## D. Geometria

Contornos de faces entram pela sequência de coarestas. A triangulação preserva furos, orientação, área projetada e normal. As linhas de origem ficam separadas dos triângulos e o modo Aramado usa linhas nativas. Arestas ocultas ou suavizadas respeitam a cobertura do leitor. Ocorrências recebem transformações locais, inclusive espelhamento. Polegadas e Z de origem são mapeados para metros e eixo Y; a unidade de apresentação é independente. Recentramento e pivôs locais limitam a perda de precisão visual em coordenadas distantes. O benchmark e o SDK conferiram limites geométricos; ainda falta varredura independente de todas as combinações de rotações, escalas não uniformes, clipping, seleção e UVs.

## E. Fidelidade arquitetônica

Frente e verso podem usar materiais e UVs diferentes. Materiais herdados são resolvidos por ocorrência. Texturas embutidas com dimensão e formato reconhecidos são decodificadas localmente e compartilham imagem, amostragem e buffers quando compatíveis. Opacidade usa os valores de origem. PNG foi exercitado no navegador. JPEG, WebP, UVQ projetivo, colorização, vegetação com alpha e transparências sobrepostas carecem de validação visual ampliada. Uma fixture com pinos não colineares conferiu a normalização do UV rotacionado nos dois contêineres. A aproximação de UV projetivo gera aviso.

Vistas importadas e vistas salvas localmente têm controles separados. Cenas com câmera aplicam projeção, pose e altura quando disponível. Captura de tags é aplicada se o leitor declara esse estado. Câmeras horizontais versus verticais, a fidelidade entre proporções de viewport, visibilidade duplicada por entidade, estilos e sombras seguem parciais. Planos de corte lidos são registrados no diagnóstico em coordenadas da definição; o corte interativo usa as ferramentas existentes.

## F. Interoperabilidade semântica

Há entidades de definição, ocorrência, grupo, tag e faces com ID persistente ou dicionário. O ID de arquivo, o ID persistente explícito para faces, o GUID exposto pelo leitor e o ID AKG ficam em campos separados. Caminhos de ocorrência preservam aninhamento e a relação com a definição, inclusive quando há buffers compartilhados. Atributos de origem, inclusive dados passivos de Dynamic Components quando expostos, ficam disponíveis como propriedades declaradas. Pastas de tags, travas, descrição em variantes específicas e correspondência SKP entre revisões precisam de corpus. O modelo SKP genérico permanece sem classificação BIM inferida.

## G. Desempenho

Benchmark em Node com uma face quadrangular por definição, comparando definições compartilhadas e distintas, 15 amostras até 1.000 ocorrências e cinco em 10.000. Tempos em ms, sem navegador ou GPU. A coluna geométrica conta recursos de faces e arestas do renderer. Os buffers são únicos por definição e a coluna de chamadas é estimada.

| Ocorrências | Compartilhado p50/p95 | Distinto p50/p95 | Buffers compartilhados / distintos | Draw calls |
|---:|---:|---:|---:|---:|
| 10 | 2,07 / 16,39 | 2,11 / 6,90 | 248 B / 2.480 B | 30 |
| 100 | 4,40 / 8,45 | 10,70 / 14,92 | 248 B / 24.800 B | 300 |
| 1.000 | 32,77 / 51,94 | 82,62 / 126,95 | 248 B / 248.000 B | 3.000 |
| 10.000 | 402,73 / 439,23 | 1.066,17 / 1.119,43 | 248 B / 2.480.000 B | 30.000 |

As geometrias únicas variaram de 2 a 20.000. A amostra de 10.000 com uma única definição conserva 30.000 chamadas estimadas, pois a V0.13 compartilha geometria mas usa um nó selecionável por ocorrência e mantém os lados e o linework. O caminho de batching genérico foi desativado para SKP enquanto o tratamento conjunto de materiais por lado, espelhamento e visibilidade de linhas precisa de teste dedicado. Uma cena pequena passou pelos quatro perfis. O orçamento considera buffers transferidos, pixels, profundidade, triângulos e recurso retido da cena ativa. A estimativa de memória não representa o pico do navegador.

Os três casos de textura usaram 1×256, 8×1.024 com alpha e 16×1.024 PNG, com estimativas RGBA de 256 KiB, 32 MiB e 64 MiB. Node registrou arquivo, SHA, parsing, extração, normalização, tamanho de imagens embutidas e memória do processo antes, durante e após descarte. A descompressão faz parte do parsing, a semântica faz parte da extração e a construção faz parte da normalização. Upload GPU, FPS ativo em hardware móvel, latência isolada de picking e perfis de interação de modelos grandes continuam por medir.

No Chrome, os chunks iniciais somaram **2.613.391 B** decodificados ante **2.628.192 B** na base, redução de 14.801 B (0,56%). Os painéis IFC passaram a carregar sob demanda. As rodadas posteriores registraram entre 2,587 e 2,614 MB conforme a sessão. O Worker SketchUp, ausente na navegação inicial e ao abrir GLB, tinha **163.563 B** sem compressão. As amostras de navegador observam a primeira emissão de quadro da cena, com SwiftShader. Nas rodadas com transição multiformato, o tempo observado ficou entre 384 e 803 ms. A emissão do evento não comprova tempo de GPU física.

Em Node, as suítes anteriores repetiram o caso de 10.000 ocorrências com o mesmo tamanho de fonte e de geometria. As medianas e os p95 são do trabalho total de cada adaptador.

| Formato | Linha de base p50/p95 (ms) | V0.13 p50/p95 (ms) | Fonte / geometria |
|---|---:|---:|---:|
| GLB | 150,27 / 182,54 | 159,87 / 171,57 | 647.784 B / 648 B |
| 3DM | 464,12 / 501,70 | 466,17 / 501,00 | 7.395.307 B / 264 B |
| IFC | 348,28 / 374,78 | 347,57 / 387,43 | 859.920 B / 960 B |

A mediana GLB aumentou 9,60 ms e o p95 diminuiu 10,97 ms. O código de importação GLB manteve o seu caminho anterior. Uma bateria por revisão não separa ruído de execução de uma mudança de desempenho. Nenhuma bateria mistura tempos do navegador com o benchmark Node.

Evidência reproduzível em `test-results/v013/benchmark.json`, `candidate-benchmark-v010.log`, `candidate-benchmark-v011.log`, `candidate-benchmark-v012.log` e relatórios Playwright.

## H. Validação independente

Dez SKPs foram abertos localmente e inspecionados via SketchUp C API. Ela salvou três versões do modelo de furo e componente espelhado e um caso com 1.026 ocorrências. A geometria dos quatro casos foi gravada e relida sem OpenSKP. As outras seis amostras, gravadas via SDK no repositório OpenSKP, cobrem duas famílias de cenas com herança, textura e visibilidade. Os números coincidiram para ocorrências, a malha perdeu zero faces nos dez arquivos e os envelopes visíveis coincidiram com diferença máxima de 4,5×10⁻¹⁶ m. Nos quatro arquivos próprios, foi comparada também a área da face raiz com furo, 3.200 in². Arquivos e resultados brutos ficam no diretório ignorado `test-results/v013/corpus`. [Corpus e procedência](https://github.com/iamahsanmehmood/openskp/blob/2dc793098a890033ca8f0a8c51d9c2f3865c2e95/docs/LANGUAGE_PARITY.md#4-real-sketchup-file-version-support) · [API C SketchUp](https://extensions.sketchup.com/developers/sketchup_c_api/sketchup/index.html)

| Família | Cabeçalho observado | Validação |
|---|---|---|
| Clássico | 17.0.1, 20.0.1 | SDK + leitura AKG. Faces com furos, componentes e envelopes. |
| VFF versionless | 25.0.575, 26.2.243 | SDK + leitura AKG. Envelopes, espelhamento, furo e repetição. |
| Outros builds clássicos e VFF posteriores | Variável | Compatibilidade por arquivo. Matriz ainda aberta. |
| Truncado, contêiner desconhecido e limite excedido | Diversos | Erro ou perdas identificáveis conforme estágio e o que o leitor conseguiu recuperar. |

Para reproduzir, use `experiments/sketchup/generate_native_reference.py` com `--dll` e `--output geogenviewer/test-results/v013/corpus`; adicione `--grid 32` para volumes repetidos. Baixe os nomes `sdk_scene_hidden_back_uv_{2017,2020,2021}.skp` e `sdk_scene_instance_paint_{2017,2020,2021}.skp` de `packages/cpp/tests/fixtures` na revisão indicada, caso queira reproduzir as seis amostras externas. `--inspect` permite gerar sua referência oficial sem escrever nos SKPs de entrada. Gere o JSON externo em outro diretório e copie-o como `sdk-upstream.json` no corpus. Execute `npm run test:sketchup-reference` em `geogenviewer`. O recurso Ruby opcional gera um relatório mais detalhado no console SketchUp. Sua execução via interface não entrou nos resultados da API C. Residência, interiores, vegetação e arquivos autorais autorizados de grande porte continuam fora do corpus homologado.

## I. Plataforma e segurança

Chrome e Edge no Windows exercitaram desktop 1440×900, tablet retrato 768×1024, tablet paisagem 1024×768 e celular 375×812. A seleção, a recuperação e o axe foram exercitados no desktop. O arquivo abriu sem requisições externas. A mesma sessão passou por GLB, 3DM, IFC e propriedades BIM, abriu SKP, aplicou cena, cancelou outra abertura e retornou a GLB antes de reabrir SKP. Os Workers estavam encerrados ao concluir cada importação. O teste com rede desligada e cache já aquecido não conseguiu iniciar outro Worker e preservou a cena ativa. A distribuição dos assets é local à origem. O cache offline disponível entre sessões e Android WebView seguem pendentes, assim como Firefox, Safari e tablet físico.

O viewer dispõe de exportação estática. A CSP do teste usa `worker-src 'self'` e não concede `unsafe-eval` ao documento ou ao Worker SKP. O Worker SketchUp é JavaScript, sem WASM. A exceção de JavaScript eval existente para Rhino continua limitada ao runtime Rhino. Os limites de descompressão e memória estão no ADR. A auditoria integral identificou `cross-spawn` como dependência transitiva de desenvolvimento do ESLint. O lockfile resolveu a versão 7.1.2, compatível com o intervalo já declarado. A auditoria integral e a auditoria de produção passaram sem alertas após a atualização. [Limites e estados](SKETCHUP_IMPORT.md#limites-e-estados)

## J. Testes

- `npm run lint`, `npm run typecheck`, `npm test` com 106 casos e `npm run build`.
- `npm run test:v010`, `test:v011`, `test:v012`, `test:rhino-common` e `test:ifc-reference`. Fixtures do contrato GeoGenExporter e os fluxos BIM existentes permaneceram operacionais. A validação passou pelo contrato exportado, sem executar o plug-in comercial de exportação.
- `npm run test:v013` em Chrome e Edge, com relatórios JSON e captura local. `PLAYWRIGHT_CHANNEL=msedge` seleciona Edge. Para o export estático, use `GEOGEN_STATIC_EXPORT=1`, sirva `out/` com `scripts/serve-static-v012.mjs` e execute o smoke com `GEOGEN_V013_ORIGIN` e `GEOGEN_V013_CSP=1`.
- `test:ui`, `test:v05`, `test:v06`, `test:v07`, `test:v08`, `test:v09`, `test:v091`, `test:v0912`, `test:v0914`, `test:sprint-c` e `node scripts/verify-sprint-b.mjs` passaram. Esses smokes exercitaram montagem, inspeção, vistas, comparação, custos, quantitativos, catálogo, knolling, documentação e exportações existentes.
- `npm run test:sketchup-reference` com os dez arquivos e os relatórios oficiais.
- `benchmark:v010`, `benchmark:v011`, `benchmark:v012` e `benchmark:v013` preservados em logs separados. Os comparativos usam a mesma máquina e distinguem Node de navegador.

## K. Critérios de pronto

| Nº | Critério | Estado e evidência |
|---:|---|---|
| 1 | Abertura direta | Validado para SKP clássico e VFF no corpus. |
| 2 | Evidência independente | Validado com SDK SketchUp e indicação experimental. |
| 3 | Importação local | Validado em Chrome e Edge sem requisições externas. |
| 4 | Registro universal | Integrado. |
| 5 | Leitor sob demanda | Validado em GLB e SKP pela rede do navegador. |
| 6 | Trabalho pesado em Worker | Contêiner, leitura, hash e extração executados no Worker. |
| 7 | Triangulação | Validada para triângulo, quadrilátero, contorno côncavo e face furada. |
| 8 | Arestas reais | Validado em fixtures de contorno e suavização. |
| 9 | Definições e ocorrências | Validadas na comparação com SDK. |
| 10 | Compartilhamento de recursos | Validado em 10–10.000 ocorrências. Chamadas de desenho permanecem proporcionais às ocorrências. |
| 11 | Grupos e tags | Navegação e ocultação exercitadas. Pastas de tags pendentes. |
| 12 | Transformações aninhadas | Cobertura parcial, com caso sintético aninhado e caso nativo espelhado. |
| 13 | Unidades e coordenadas | Escala SDK e recentramento verificados. Mais modelos de unidade e eixos seguem pendentes. |
| 14 | Materiais | Cor, opacidade e herança. Paridade de aparências avançadas pendente. |
| 15 | Frente e verso | Materiais distintos preservados em fixtures. |
| 16 | Texturas e UV | PNG decodificado, UV planar rotacionado confirmado numericamente. Paridade visual e UVQ projetivo ainda parciais. |
| 17 | Cenas | Aplicação de cena e criação de vista local verificadas. Demais estados com cobertura parcial. |
| 18 | Identidade e atributos | Disponíveis quando expostos. Persistência entre revisões pendente. |
| 19 | Toolkit | Seleção, isolamento, tags, vistas, quantitativos, corte e perfis exercitados. A medida de 1,05 m foi verificada entre pontos selecionados em lados opostos do furo. |
| 20 | Capacidades | Presentes no Core e no diagnóstico. |
| 21 | Motor adaptativo | Integrado a métricas, orçamento e perfis. |
| 22 | Limites | Documentados no ADR e exercitados em teste de regressão. |
| 23 | Falhas e descarte | Abertura cancelada ou inválida preserva cena anterior. Descarte idempotente testado. |
| 24 | GLB, 3DM e IFC | Smokes anteriores aprovados. |
| 25 | GeoGenExporter | Contrato GLB + manifesto aprovado via fixture. |
| 26 | BIM | Testes de workspaces V0.12 aprovados. |
| 27 | Builds | Build padrão e exportação estática aprovados. Smoke SKP e IFC executado sob CSP no estático. |
| 28 | Matriz SKP | Seção H e ADR. |
| 29 | Benchmarks | Contagens, fases, estimativas e baseline registrados. GPU e interação em dispositivo físico pendentes. |
| 30 | V0.14 | Auditoria e proposta nas seções M e N. |

## L. Aceite

Em `geogenviewer`, execute `npm ci` e `npm run dev`. Abra `/viewer` e selecione um SKP local do corpus. Use a fixture nativa de 100 × 40 polegadas, com furo de 40 × 20 polegadas, para inspecionar a escala e executar uma medição. Abra **Estrutura → Componentes** e inspecione o grupo e uma ocorrência; em **Tags**, oculte uma tag. Isole uma ocorrência. Para textura, lados e cenas, use a fixture VFF da suíte ou um arquivo autorizado com esse conteúdo. Escolha o modo gráfico de material para conferir as cores e texturas. Inspecione os lados em **Propriedades** e aplique uma cena em **Vistas**, salvando depois uma vista do AKG. Use **Inspeção → Inspeção espacial** para testar corte e medida. Abra **Quantitativos**, alterne o perfil em **Exibição** e exporte **Diagnóstico → Compatibilidade SketchUp**. Abra outro formato e confirme montagem com um pacote GeoGen e inspeção BIM com IFC.

## M. Auditoria multiformato

| Origem | Reaproveitar no cache | Fonte e metadados a conservar |
|---|---|---|
| GLB/glTF | Buffers, material e imagem já processados. GLB otimizado pode ser variante de entrega. | Hierarquia, transforms, seleção por nó, atributos, hash do manifesto, vínculo do GeoGenExporter e montagem. |
| Rhino 3DM | Malhas de render e tesselação ou polilinhas por definição. | Unidade, origem, GUID, layers, blocos, User Text, vistas e referência às entidades de CAD mesmo sem malha. |
| IFC | Índices de propriedades e relações, geometria por representação. Fragments segue candidato para volumes IFC. | IFC schema, expressID local, GlobalId, CRS, unidade, relações espaciais, dados declarados e proveniência. |
| SketchUp SKP | Geometria por definição e lote, linha nativa, UV por lado, imagem e mapas de material. | Caminhos de ocorrência, transforms, tags, estados de cenas, atributos, lados, estilo suportado e perdas. |

Os quatro formatos podem usar buffers e recursos por hash com entidades separadas. O adaptador deve conservar propósito geométrico e identidade semântica mesmo quando a geometria é subdividida ou simplificada. Cenas e vistas precisam do estado de origem e do recorte aplicado. O cache binário de semântica deve medir acessos, tempo de deserialização e impacto de índices antes de qualquer troca de representação.

## N. Próxima versão · Optimized Project Engine

1. Persistir um índice versionado e um manifesto de recursos separado da fonte. Manter a fonte original imutável e listar políticas da projeção. A chave base `sourceSha256 + adapterVersion + geometryPolicy + semanticSchemaVersion` precisa incluir hash do sidecar GeoGen, versão do parser, algoritmo de unidade/CRS/recentramento, tesselação e seu nível de detalhe, versão do formato intermediário e política de textura. Variantes de entrega/GPU precisam de identificador próprio. Estados de usuário usam modelo, revisão e contexto de identidade; ficam separados dos dados processados.
2. Avaliar GLB otimizado e Fragments com os mesmos testes de seleção, clipping, precisão e semântica. Comparar compressão de malha, compressão e cache de imagens, índices binários e leitura seletiva. Permitir deduplicação por hash para buffers e imagens com o mesmo conteúdo e metadados de interpretação.
3. Prototipar pré-processamento desktop, blocos espaciais, recursos compartilhados, níveis de detalhe e renderização progressiva. Priorizar envelope, árvore e picking inicial. Preparar seleção estável, auditoria de metadados, invalidação transacional e funcionamento offline depois de baixar um pacote explícito. Interromper processamento e descarga de blocos em função de orçamento medido.
4. Para 100–500 MB ou mais, exigir amostras autorizadas, escalas representativas, custo de criação offline, tamanho do pacote, tempo até primeiro quadro, latência de interação, picos de heap do Worker e GPU em hardware real. O limiar de abertura direta permanece independente do volume do projeto processado.
5. Entregar cenas importadas como insumos à V0.15 com ordem, pose, natureza da projeção e máscaras disponíveis. Uma sequência local pode aplicar transições e combinar cenas com vistas do AKG após validar o estado capturado.

Os casos sintéticos desta entrega sustentam um primeiro experimento de cache por definição e índices semânticos. A decisão sobre formato de projeto e carregamento progressivo permanece aberta até a validação em arquivos complexos e hardware real.
