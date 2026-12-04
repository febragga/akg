# AKG V0.10.0 — relatório técnico

**04/12/2026** · Candidata de desenvolvimento. O nome público continua GeoGenViewer.

## A. Repositório e Git

A árvore inicial estava limpa, sem arquivos staged, unstaged ou untracked. A `main` local estava alinhada com `origin/main` em `22616c8` (mais 0, menos 0), que integra a V0.9.14 editorial, o ajuste do indicador e as skills de design. O atalho local `origin/HEAD` ainda apontava para `origin/feat/viewer-bootstrap`. `git ls-remote --symref origin HEAD refs/heads/main` confirmou `main` como branch-padrão do servidor e o mesmo SHA. Tags locais e remotas: `v0.6.0`, `v0.7.0`, `v0.8.0`, `v0.9.11`. A API pública de GitHub Releases respondeu HTTP 200 com uma lista vazia em 04/12/2026, apesar das quatro tags Git. Remoto [febragga/geogenviewer](https://github.com/febragga/geogenviewer).

A candidata foi criada localmente em `feat/v0.10-akg-core-foundation`. Os commits `8af3e54` e `95937b3` registram o núcleo e a integração do viewer. A consolidação acrescenta documentação e os ensaios isolados. `git log --oneline 22616c8..HEAD` e `git diff --name-status 22616c8..HEAD` dão, respectivamente, os commits incrementais e o inventário exato de arquivos. A distribuição, o domínio, o remoto e o contrato GeoGen v1.0.0 continuam no estado de referência.

```powershell
cd geogenviewer
npm ci
npm run dev
```

O viewer padrão fica em `http://localhost:3000/viewer`. Abra um GLB ou glTF 2.0 autocontido. Para dados GeoGen, selecione o GLB com o manifesto JSON. Em **Exibição**, habilite **Diagnóstico** para ver as fases, contagens, orçamento e dados de origem.

## B. Auditoria inicial

| Área | Implementação da V0.9.14 | Acoplamento ou risco |
|---|---|---|
| Entrada GLB | `glb.ts`: GLTFLoader, árvore validada, extensões permitidas, prevenção de links externos, URLs temporárias e descarte. `package.ts`: caminho genérico e GeoGen, transformação de registros e ligação a objetos Three.js. | Entrada principal e secundária chamavam o pacote diretamente. Parsing e normalização ocupam a main thread. |
| GeoGenExporter e contrato | JSON Schema/Ajv, validação semântica, SHA-256, matching por extras/nome, IDs de origem, reivindicação de nós, hierarquia, materiais, blocos e unidades. Exportador Rhino é parte separada do fluxo. | `ViewerSceneGraph` é focado em componentes e manifesto. Misturar nível visual e espacial dificultaria IFC. |
| Renderer e navegação | Three.js 0.187.0, R3F 9.8.2, canvas com render sob demanda, múltiplas regiões, controle de câmera, modos Shaded/Mono/Blueprint/Dither/Clay e outros, instancing, picking e highlight. | Alguns efeitos e ferramentas dependem do Three.js. A V0.9 já possui ciclo de recursos, limites de DPR e perdas/recuperação WebGL. Trocar o renderer colocaria isso em risco. |
| Inspeção e organização | Selecionar, isolar, buscar, filtrar, mostrar/ocultar camadas e grupos, medidas com snaps, cortes com clipping e registros locais. | Filtros do produto dependem da árvore GeoGen. Capacidades semânticas e espaciais futuras precisam de projeções e consulta próprias. |
| Montagem e documentação | Vista explodida, timeline autorada ou editada, knolling, catálogo, callouts, dimensões, fichas, manual e exportações PNG/JSON/CSV. | Poses de repouso, IDs e propriedades de fabricação são parte do contrato. Fusão de malhas ou substituição de transforms pode mudar o resultado. |
| Revisões e quantitativos | Dois modelos no comparador, associação e alinhamento manual, métricas geométricas/CAD com proveniência, estimativas de fabricação e custos, tabela e exportações. | A comparação não constitui federação. Custos e geometria triangulada precisam continuar distinguidos de Qto BIM. |
| Aplicação e armazenamento | Next App Router, Zustand, Base UI, CSS e temas, painéis desktop e sheet responsivo, preferências e vistas/arquivos recentes em armazenamento local. | O arquivo original ainda é aberto pelo usuário a cada sessão. Não havia Service Worker, persistência binária, Android empacotado ou API de servidor. |

A baseline repetiu lint, tipos, 79 testes, build e `test:v0914`, que registrou zero violações nas quatro telas auditadas, zero erros de página e nenhuma requisição externa durante aquele ensaio. O ambiente usa Windows, Node 22.14.0, npm 10.9.2 e Chrome 159 com SwiftShader para navegador. A revisão de UI usou o conjunto de padrões do viewer e consulta focada à skill `ui-ux-pro-max`.

## C. Decisões

O [ADR](ADR.md) descreve o registro com camada compatível, a integração IFC via Worker, a escolha por renderizador comum e o build estático. A representação semântica conserva tipos e vínculos separados da identidade visual e pode resolver atributos e psets posteriormente. As seções [Interoperabilidade](INTEROPERABILITY.md) e [Plataforma](PLATFORM.md) contêm as alternativas descartadas ou reservadas a uma etapa posterior.

## D. Implementação

| Mudança | Principais caminhos |
|---|---|
| Contratos, registro, detecção, identidade e proveniência | `geogenviewer/src/lib/akg/model.ts` e `import.ts` |
| Adaptador com validação e render compatíveis | `src/lib/geogen/importers/akg-gltf.ts`, `glb.ts` e `package.ts` |
| Progresso, cancelamento e estado ativo | `viewer.tsx`, `local-model-file.ts` e `revision-workspace.ts` |
| Complexidade, AUTO, orçamentos manuais e diagnóstico | `src/lib/akg/performance.ts`, `settings-store.ts`, `viewport.tsx` e `import-diagnostics.tsx` |
| Produto e build | `src/lib/akg/product.ts`, `src/lib/geogen/version.ts`, `app/layout.tsx`, `next.config.ts` |
| Verificação e pesquisa | `tests/v010-akg.test.mjs`, `scripts/benchmark-v010.mjs`, `scripts/verify-v010.mjs`, `experiments/akg` |

A sequência de fases cobre validação, parsing, normalização e conclusão. A fonte tem limite padrão de 100 MiB e documentos JSON glTF de 24 MiB. O manifesto preserva seu limite de 10 MiB. A pré-validação compara tamanhos declarados, relaciona buffer views, limita acessores e triângulos expandidos por instâncias e examina cabeçalhos PNG, WebP, JPEG e GIF quando acessíveis. Recursos externos e compressões obrigatórias sem decoder são recusados. AVIF e casos cujo cabeçalho está inacessível, incluindo imagens em certas views de buffers data URI, dependem do decoder. Os limites não constituem um teto total de memória. As estimativas não incluem heaps do parser, framebuffers, drivers ou o custo de duas revisões combinadas. Assets que excedem um limite exigem uma representação otimizada. Eco atua depois da importação.

O perfil Automático começa equilibrado ou Eco conforme trabalho estimado, limiares e capacidades presentes. Frame times de atividade em janelas de dois segundos degradam após duas janelas abaixo de 26 FPS, e recuperam até o teto inicial após três janelas acima de 48 FPS. A troca tem intervalo mínimo de oito segundos e o contador reinicia após pausas longas. Os perfis manuais conservam a escolha entre sessões. Eco conserva as restrições já aplicadas aos efeitos e pode reduzir DPR e desativar sombras sem alterar origem, identificação ou cálculo.

O handle de recursos é idempotente. Troca, cancelamento, falha durante normalização e encerramento do viewer descartam resultados órfãos. A leitura local com FileReader e fetch das demonstrações aceitam cancelamento. A biblioteca Three.js pode completar partes internas de parsing antes de devolver controle. Um erro de importação mantém o modelo anterior ativo. O pipeline bloqueia referências remotas por pré-validação e gerenciador de URIs. O aplicativo não coleta telemetria de projeto. `npm audit --omit=dev` retornou zero advisories no lockfile de produção na data do ensaio.

## E. IFC

A POC de IFC4 usou `web-ifc` 0.0.81 em Worker Node. Extraiu cinco entidades, quatro relações, 34 vértices de render, 12 triângulos, um vínculo parede → malha, unidade metro, `IsExternal` declarado e `Length=3 m` declarado. Projeto, site, edifício e pavimento não exigiram geometria. `CloseModel` confirmou encerramento e a instância WASM foi descartada.

A V0.12 deve começar com `web-ifc` em Worker no browser e camada própria de preservação semântica. É necessário corpus independente para IFC2x3 e IFC4, ensaios de IFC4.3, relações tipo/ocorrência, propriedades sob demanda, unidades de conversão, origem e modelos grandes. OpenBIM permanece requisito da V1.0. [Tecnologias e alternativas](INTEROPERABILITY.md#ifc)

## F. Rhino e SketchUp

O ensaio Rhino com 8.32.1 relê quatro objetos de um 3DM sintético, incluindo a geometria da definição de bloco. Conservou GUIDs, layer, User Text e milímetros. A Brep sintética não tinha render mesh armazenada. O ensaio SKP com OpenSKP 1.8.0 relê o formato clássico `{17.0.1}`, um material, duas definições e três instâncias. Registra três triângulos frontais e seis quando a representação inclui faces de verso distintas. Os resultados são de round-trip sintético em Node, com nenhum parser adicional enviado no bundle. [Avaliação 3DM e SKP](INTEROPERABILITY.md#rhino-3dm)

## G. Desempenho

O benchmark Node compara as funções de importação da revisão `22616c8` extraídas por Git Archive com a entrada da candidata. Usa três aquecimentos, 25 amostras para demos pequenas, 15 para cenas sintéticas repetidas e alterna a ordem. Tempo de importação inclui validação e preparação, mas exclui leitura do arquivo e primeiro quadro. As cenas grandes enumeram ocorrências com geometria única, portanto não representam um prédio texturizado.

| Fixture | Objetos / triângulos | Baseline p50 / p95 (ms) | V0.10 p50 / p95 (ms) |
|---|---:|---:|---:|
| Estrutura | 8 / 96 | 0,61 / 0,80 | 0,65 / 0,92 |
| Pavilhão GeoGen | 23 / 276 | 1,31 / 1,72 | 1,37 / 2,06 |
| Catálogo GeoGen | 21 / 252 | 1,28 / 2,24 | 1,36 / 2,03 |
| 1.000 ocorrências | 1.000 / 12.000 | 12,22 / 22,76 | 12,93 / 14,45 |
| 10.000 ocorrências | 10.000 / 120.000 | 136,07 / 140,62 | 146,01 / 173,54 |

A candidata levou cerca de 10 ms a mais no p50 e 33 ms a mais no p95 de 10 mil ocorrências. A diferença foi de aproximadamente 7% e 23%, respectivamente, neste ensaio. A cena registrou p50 de 11,51 ms em validação, 94,31 ms em parsing e 37,75 ms em normalização, com buffers geométricos estimados em 648 B compartilhados e 10 mil draws pré-instancing. A latência em casos com texturas e hardware móvel permanece aberta. O número de draws estimado antes do renderer não equivale a chamadas efetivas com instancing, regiões, clipping ou pós-processamento.

O smoke de glTF reporta tempo até canvas visível em vez de primeiro quadro com GPU sincronizada. Os scripts de exibição existentes medem FPS ativo, draw calls e recursos do renderer. Heap real e memória do driver permanecem sem medição. O build web tem 14 chunks JavaScript. A soma não comprimida passou de 2.829.948 bytes na baseline para 2.853.300 bytes na candidata, acréscimo de 0,83%. No ensaio SwiftShader do pavilhão em Shaded/Equilibrada, o Sprint C registrou 24 draws, 276 triângulos e p50/p95 de 99,3/108,4 ms numa janela de 11 quadros. O teste de recuperação V0.9.1 verificou importação inválida e cancelada com modelo anterior preservado e recuperação de perda WebGL induzida. As medidas do SwiftShader não estimam FPS de tablet. [Benchmark de importação](../../geogenviewer/test-results/v010/import-benchmark.txt) · [Diagnóstico do renderer](../../geogenviewer/test-results/sprint-c/report.json) · [Recuperação](../../geogenviewer/test-results/v091/browser.json)

## H. Multiplataforma

Desktop e viewports tablet/telefone usam a mesma aplicação. O Chrome validou toque emulado em orientação retrato e paisagem. O build estático gerou a home, o viewer e o manifesto sob `out/`. Servido por `python -m http.server` em loopback, passou pelos mesmos quatro tamanhos em Chrome, incluindo abrir outro arquivo autocontido com a rede desligada após inicialização. O primeiro canvas ficou visível em 847–869 ms no smoke estático desta máquina. A instalação PWA completa, Service Worker, recarga fria offline, Android SDK, WebView, modelos pesados e uso físico em tablet requerem rodadas próprias. [Resultado estático](../../geogenviewer/test-results/v010/static-smoke.json) · [Estratégia de plataforma](PLATFORM.md)

## I. Cloud e release

O produto centraliza codinome, canal, versão e plataforma. A sincronização futura trata originais e revisões como ativos com hash, e atualização de aplicação como fluxo de release com integridade e rollback. O projeto preserva fluxo local-first e prevê autorização de envio por projeto. Custos, edições offline, cache, transferência e retenção estão em [Plataforma](PLATFORM.md#sincronização-opcional-de-projetos).

## J. Verificação

```powershell
# Na raiz, extrair somente o importador e seu contrato histórico para o benchmark
New-Item -ItemType Directory -Force geogenviewer/test-results/v010 | Out-Null
git archive --format=zip --output=geogenviewer/test-results/v010/baseline-src.zip 22616c8 geogenviewer/src/lib geogenviewer/schemas
Expand-Archive -LiteralPath geogenviewer/test-results/v010/baseline-src.zip -DestinationPath geogenviewer/test-results/v010/baseline -Force
cd geogenviewer
npm run lint
npm run typecheck
npm test
npm run build
npm run test:v010
npm run benchmark:v010
npm run benchmark:v091
npm audit --omit=dev
```

Use os [comandos das POCs](INTEROPERABILITY.md#reproduzir) na raiz. O app usa o lockfile existente com alteração de versão, sem adicionar dependências de produção. As suítes legadas cobrem abertura, busca, seleção, isolamento, vistas, medição, clipping, montagem, comparação, análise, knolling, catálogo, documentos e exportação. Um seletor do diagnóstico novo colidiu com as sondas legadas em execução intermediária. A correção preservou o DOM das estatísticas antigas e atribuiu classe própria ao diagnóstico novo.

O build de produção, lint, tipos e 85 testes unitários passaram. A rodada de regressão Playwright aprovou `test:ui`, `test:v05`, `test:v06`, `test:v07`, `test:v08`, `test:v09`, `test:v091`, `test:v0912`, `test:v0914`, `test:sprint-c` e `node scripts/verify-sprint-b.mjs`. Na última rodada, o Sprint B passou na repetição com `GEOGEN_SPRINT_B_PORT=3495`, após o servidor da porta padrão ficar indisponível. O smoke V0.10 abriu glTF, preservou o modelo ativo após rejeitar um recurso externo e aceitou novo glTF com a rede desligada, sem overflow, erros de página, requisições externas ou violações axe observadas em quatro viewports. A primeira exportação estática apontou a necessidade de declarar o manifesto como rota estática. Com a correção, o build em modo estático e o smoke servido por HTTP local passaram. [Reproduzir exportação estática](PLATFORM.md#web-pwa-e-android) [Smoke web](../../geogenviewer/test-results/v010/web-smoke.json) · [Smoke estático](../../geogenviewer/test-results/v010/static-smoke.json)

## K. Matriz de aceite

| Nº | Critério | Estado |
|---:|---|---|
| 1 | Pipeline GLB integrado | Validado pelo registro, viewer e comparador |
| 2 | GeoGenExporter preservado | Validado para fixtures do contrato, pendente homologação no Rhino 8 |
| 3 | Regressões em funcionalidades existentes | Suítes funcionais passaram. A latência de 10 mil ocorrências aumentou no ensaio descrito em G |
| 4 | Núcleo extensível sem reescrita | Implementado, validado com registro e contratos das POCs |
| 5 | Entidades independentes da geometria | Validado na POC IFC e em testes de vínculos |
| 6 | Relações, propriedades e espaço | Validado em fixture IFC4 e projeção GeoGen |
| 7 | IDs multiformato/multimodelo | Validado com fontes e escopos distintos |
| 8 | Model Capabilities | Validado em GLB, glTF e GeoGen |
| 9 | Análise de complexidade | Validado em cinco fixtures, com valores explicitamente estimados |
| 10 | Perfis de desempenho | Validado por teste de janelas e controle no Chrome |
| 11 | Ciclo de recursos | Validado para troca, descarte idempotente, cancelamento tardio e recuperação conhecida. Memória intermediária do parser ainda parcial |
| 12 | Progresso, cancelamento e erros | Implementado e validado nas fronteiras disponíveis. Parsing síncrono não é preemptivo |
| 13 | Avaliação e POC IFC | Validado em IFC4 sintético com Worker Node |
| 14 | Rhino e SketchUp | Avaliados e validados em round-trips sintéticos |
| 15 | Preparação para federação | Contratos implementados. UI federada futura |
| 16 | Representação otimizada | Proposta documentada para V0.14 |
| 17 | Tablet, PWA e Android | Parcial. Chrome e build estático validados. Android físico e PWA instalada pendentes |
| 18 | Estratégia de atualização | Proposta documentada |
| 19 | Estratégia de sincronização | Proposta documentada |
| 20 | Rebranding sem ruptura | Validado no código, contrato e metadados |
| 21 | Interface existente funcional | Validada no ambiente web de teste |
| 22 | Formatos futuros identificados corretamente | Validado. A seleção expõe GLB/glTF e manifesto |
| 23 | Testes, tipos e build executados | Validado, com resultados e recortes descritos em J |
| 24 | Riscos, resultados e limitações | Documentados. Validações em hardware e dados reais permanecem abertas |

## L. Próxima versão • V0.11 Rhino Native Import

1. Fixar `rhino3dm` após comparar revisão do laboratório e revisão instalada do Three.js. Carregar o WASM sob demanda e da mesma origem, com avisos de licença e teste de inicialização controlada.
2. Criar Worker de importação que transfira arquivo e buffers, preserve GUIDs, layers, blocos, material, User Text e named views quando acessíveis. Expor etapas, cancelamento e diagnósticos por classe, e liberar cada handle explícito.
3. Preparar fixtures provenientes do Rhino 8 autorizado com mesh armazenada e sem malha, curvas NURBS, extrusões, SubD, instâncias aninhadas e espelhadas, texturas, mm/m/polegadas e objeto VisualARQ. Usar identificação por GUID com fallback local explícito e métricas por objeto.
4. Critérios: importação local e cancelável nas etapas comprovadas, IFC e SKP ainda fora do seletor, precisão de eixo/unidade/transforms com referência independente, ausência de regressão GeoGen, escolha e consistência de instâncias, renderização parcial claramente indicada, benchmark web e primeira rodada em tablet real. Brep sem mesh conserva identidade e indica como obter representação visual.
5. Usar os contratos da V0.10 para distinção entidade/representação, source → model reversível e capacidades por arquivo. Aferir impacto da segunda projeção em modelos grandes e preservar o renderer atual.
