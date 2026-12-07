# AKG — roadmap

**Revisão** V0.15.0 · 04/12/2026

**Estado** V0.15.1 no pacote. IFC Knowledge Engine e Clash Detection Engine 2.0 estão no conjunto local de `feat/clash-detection-engine`. V0.15.2 e V0.15.3 são os marcos sugeridos para homologação em sequência.

## Roadmap AKG

| Fase | Versão | Entrega |
|---|---|---|
| Núcleo e interoperabilidade | V0.10 | Registro e adaptador GLB/glTF, geometria e semântica, capacidades, perfis e ciclo de recursos, estudos IFC/3DM/SKP, exportação estática e estratégias offline e cloud |
| Núcleo e interoperabilidade | V0.11 | Rhino 3DM, layers, GUIDs, blocos, materiais, curvas, render meshes, metadados e diagnóstico de geometria parcial |
| Núcleo e interoperabilidade | V0.12 | OpenBIM, IFC2x3 e IFC4, investigação IFC4.3, relações espaciais, psets/Qto, inspeção BIM e filtros |
| Núcleo e interoperabilidade | V0.13 | SketchUp SKP, grupos/componentes, instâncias, tags, materiais, texturas, cenas e diagnóstico |
| Núcleo e interoperabilidade | V0.14 | Cache e representações processadas, persistência, carregamento progressivo e avaliação de pacote de projeto |
| Experiência arquitetônica | V0.15.0 | Interaction & Precision Foundation, seleção, snapping, medição e integração funcional |
| Experiência arquitetônica | V0.15.1 | Architectural Toolkit, Markup, Walk (livre e no piso com colisão), Presentation e Internacionalização (PT-BR, EN, FR) |
| BIM e conhecimento | V0.15.2 | IFC Knowledge Engine e base de propriedades e quantitativos personalizados |
| Coordenação geométrica e IFC | V0.15.3 | Clash Detection Engine 2.0, testes geométricos e regras por grupo |
| Experiência arquitetônica | V0.16 | AKG Design System & Tablet Experience, interação por toque e caneta |
| Experiência arquitetônica | V0.17 | Android Alpha, PWA, arquivos e compartilhamento nativos, offline e atualização |
| Projetos conectados | V0.18 | AKG Connected, biblioteca e sincronização opcionais, autorização, revisões |
| Projetos conectados | V0.19 | Project Workspace, PDF, desenhos, issues e avaliação BCF |
| Consolidação | V1.0 | Universal Architectural Platform, formatos prioritários, web, Android, GeoGen e projetos conectados |

Os critérios, validações e pendências estão nos relatórios [V0.10](docs/v010/TECHNICAL_REPORT.md) [V0.11](docs/v011/TECHNICAL_REPORT.md) [V0.12](docs/v012/TECHNICAL_REPORT.md) [V0.13](docs/v013/TECHNICAL_REPORT.md) [V0.14](docs/v014/TECHNICAL_REPORT.md) e [V0.15.0](docs/v015/TECHNICAL_REPORT.md). Os marcos históricos abaixo preservam a sequência da entrega GeoGen.

## 1. Prioridade

Entregar um visualizador capaz de demonstrar o protótipo da Casa Gerassi em tablet. Não esperar por IA, servidor de geometria, banco de dados ou exportador perfeito para testar a experiência. Usar primeiro GLB sintético e depois um arquivo real autorizado, localmente. As versões são marcos por capacidade, não estimativas de calendário.

| Marco | Escopo | Prioridade | Status |
|---|---|---|---|
| v0.0 | Bootstrap, documentação, fixture | P0 | Concluído localmente |
| v0.1 | GLB local, câmera, reset | P0 | Primeira fatia validada em navegador |
| v0.2 | Seleção, árvore, visibilidade | P0 | Concluído localmente |
| v0.3 | Manifesto e exportador Rhino | P0 | Importação validada. Homologação no Rhino pendente |
| v0.4 | Vista explodida e propriedades | P0 | Concluído localmente |
| v0.5 | Experiência do viewer, gestão de vistas e montagem | P1 | Implementado localmente |
| v0.6 | Corte, medições e documentação técnica | P1 | Implementado localmente |
| v0.7 | Protótipos, comparações e quantitativos | P2 | Implementado e consolidado na `main` (`v0.7.0`). Ver [relatório](V07_IMPLEMENTATION_REPORT.md). |
| v0.8 | Knolling, catálogo e documentação | P2 | Implementado e consolidado na `main` (`v0.8.0`). Ver [relatório](V08_IMPLEMENTATION_REPORT.md). |
| v0.9 | Desempenho, robustez e acessibilidade | P1 | Candidata editorial na main, homologação em dispositivo pendente |
| v1.0 | Consolidação web e Android com quatro formatos | P1 | Planejada no roadmap AKG |
| v2.x | Parametrização e novos adaptadores | Futuro | Backlog |

Responsividade, segurança e testes são transversais desde a primeira versão; v0.9 é uma rodada de consolidação, não o primeiro teste mobile.

## 2. Critérios de aceite por etapa

### V0.15.1 — Architectural Toolkit

- Posicionar, editar e recuperar ponto, chamada, seta e pin de revisão em modelos locais.
- Reabrir medições avançadas com unidades, proveniência e informação da pose capturada, em paralelo à inspeção V1.
- Navegar em primeira pessoa, ajustar escala e guardar uma vista, com saída que restaura a câmera anterior.
- Criar, ordenar e reproduzir cenas que referenciam a representação existente. Encerrar devolve o estado anterior ao viewer.
- Configurar OSNAP, tracking, Orto e unidades na barra horizontal e transportar o trabalho em JSON versionado.

A [validação técnica](docs/v0151/TECHNICAL_REPORT.md) registra a matriz de testes. Reconciliação de revisões baseada em IDs e geometria, integração BCF, miniaturas e extensão do pacote ficam no backlog. A V0.15.2 usa o escopo editável como base para propriedades e quantitativos. A V0.16 mantém a ergonomia touch, a lupa de precisão e a homologação física. Cache IFC/SKP pesado, metadados, tamanho do pacote, Visible Only Selection, NURBS analítico, centros em outros formatos e BVH seguem pendentes.

### V0.15.1 — Advanced Spatial Navigation

- Ativar Grounded Walk com escala explicitamente confirmada e índice residente.
- Preservar trajetória em interiores com paredes, vãos, rampas, escadas e recuperação de posição.
- Salvar a câmera de Walk nas vistas locais e reutilizá-la em Apresentar.
- Manter colisão e dados editáveis independentes do pacote processado.

A [matriz de colisão](docs/v0151/WALK_COLLISION_TEST_REPORT.md) registra o alcance dos testes. NavMesh, trajetórias livres de obstáculos, portas interativas, suavização avançada e homologação física seguem no backlog.

### V0.15.1 — Internationalization & Localization (PT-BR, EN, FR)

- Disponibilizar integralmente landing page, viewer 3D, BIM/IFC, GeoGen, Markup, Walk, Presentation, Configurações e diagnósticos em Português brasileiro (`pt-BR`), Inglês (`en`) e Francês (`fr`).
- Trocar idioma instantaneamente sem recarregar a página nem reiniciar o contexto WebGL/Three.js, preservando modelo carregado, câmera, seleção, filtros, visibilidade, montagem e tema.
- Preservar integralmente dados nativos de BIM/CAD (GUIDs, classes `Ifc*` canônicas, Property Sets, nomes de arquivos e elementos, exportações) e manter unidades de medida independentes do idioma.
- Preparar glossário técnico centralizado (arquitetura, BIM, fabricação e base estrutural para o futuro AKS), formatação via `Intl`, persistência em `akg:locale`, detecção automática do navegador com fallback para `en` e testes automatizados de paridade. Ver [INTERNATIONALIZATION.md](INTERNATIONALIZATION.md).

### v0.0 — Fundação
- [x] Inspecionar projeto existente; inicializar Next.js/TS apenas se necessário.
- [x] Lockfile, scripts dev/lint/typecheck/test/build e `.gitignore` para modelos privados.
- [x] Fixture GLB sintética com pilares, vigas e laje separados; cubo de referência dimensional.
- [x] Documentação revisada, schema planejado e estado de handoff registrado.

### v0.1 — Visualizador básico
- [x] `/viewer`: abrir GLB via seletor local; nenhuma transferência do modelo.
- [x] Câmera com órbita, pan, zoom, fit e reset; erro e progresso de carga.
- [x] Cubo de 100 mm renderizado em escala consistente; eixos de referência corretos.
- [x] Desktop e viewport de tablet em emulação. Validação em tablet físico pendente.
- [x] Arquivo inválido não trava aplicação; segundo arquivo substitui o primeiro e libera recursos.

### v0.2 — Inspeção
- [x] Seleção individual por clique/toque e árvore; nomes duplicados não confundem IDs.
- [x] Ocultar, mostrar, isolar, restaurar; grupos/layers quando disponíveis.
- [x] Painéis recolhíveis; feedback de elemento selecionado.
- [x] Seleção permanece coerente após ocultar e restaurar peças.

### v0.3 — Contrato e Rhino
- [x] `manifest-v1.schema.json` e exemplos válidos/inválidos; validação referencial em código.
- [x] Importar GLB + manifesto; reportar divergências e rejeitar arquivo incompatível sem fallback silencioso.
- [ ] Exportador Rhino 8 não altera documento, preserva IDs, hierarquias e unidades.
- [x] Testar cubo de 100 mm, eixos assimétricos, peça rotacionada e instâncias de bloco em fixtures sintéticas.
- [ ] Registrar parâmetros de tesselação, relatório de peças omitidas e limites de precisão.
- [ ] Rodar exportador no Rhino real e comparar dimensões de origem; se não disponível, marcar pendente.

### v0.4 — Vista explodida e propriedades (MVP)
- [x] Slider de 0 a 1,5. O retorno à pose original foi verificado após 20 ciclos sintéticos.
- [x] Vetores por peça quando fornecidos, fallback visual determinístico identificado como heurístico.
- [x] Propriedades com ID, nome, tipo, camada, material, fonte e unidade.
- [ ] Abrir modelo de teste da maquete autorizado em tablet; conseguir isolar viga, pilar e laje e mostrar encaixe.
- [ ] O protótipo continua utilizável sem internet depois de carregar a página, enquanto ela permanecer aberta; persistência offline/PWA não é requisito.

### v0.5 — Experiência do visualizador e montagem

A sprint amplia o marco de montagem anterior com gestão de vistas, filtros e modos de exibição. Os estilos originalmente previstos para a V0.6 foram antecipados. [Auditoria da sprint](V05_VIEWER_AUDIT.md)

- [x] Perspectiva e ortográfica, presets, cubo de navegação e quatro layouts em um único contexto WebGL.
- [x] Vistas e combinações de filtros salvas por modelo. Seleção e visibilidade opcionais por região.
- [x] Workspaces Explorar, Explodir e Montagem, modo limpo, apresentação e PNG da região ativa.
- [x] Timeline autorada, reprodução, pausa, scrub, loop e inserções determinísticas.
- [x] Editor com passos de múltiplas peças e exportação de manifesto 1.0.0 validado.
- [x] Fixtures, teste unitário e de integração, auditoria Playwright e benchmarks.
- [ ] Validar o fluxo em tablet físico e com o exportador homologado no Rhino 8.

### v0.6 — Inspeção espacial
- [x] Clipping em três eixos, planos ajustáveis por região, contornos e caps condicionais. Picking e snapping respeitam o recorte.
- [x] Distância ponto a ponto, delta e coordenadas de malha com proveniência e contexto de pose.
- [x] Documentação técnica com capturas PNG, identificadores e JSON de inspeção versionado.
- [x] Vistas salvas compatíveis com V0.5, fixture sintética, seis resoluções e benchmark.
- [ ] Repetir a inspeção em tablet físico e validar o fluxo com o exportador homologado. [Relatório de testes](V06_TEST_REPORT.md)

### v0.7 — Comparação e análise de fabricação

- Revisões simultâneas com confirmação de projeto, identificação de ambiguidades e associação manual.
- Comparação geométrica aproximada e alinhada em pose de repouso, com distinção de tesselação, transformação e metadados.
- Quantitativos e cenários com cobertura, proveniência, métodos de massa e moedas preservados.
- Exportações locais, restauração por identidade, testes e benchmark das fixtures sintéticas. [Relatório de implementação](V07_IMPLEMENTATION_REPORT.md).

### v0.8 — Knolling, catálogo e documentação

- Disposição determinística e reversível com escopo, agrupamento, orientação e fixações.
- Catálogo virtualizado por ocorrência e tipo, miniaturas, callouts e listas de peças.
- Fichas técnicas, montagem imprimível e exportações locais vinculadas à revisão. [Relatório V0.8](V08_IMPLEMENTATION_REPORT.md).
- [ ] Comparação de duas versões com correspondência de IDs e câmera sincronizada.
- [ ] Quantitativos por instância, material e classe; volume/peso/custo apenas quando dados suficientes.
- [ ] Knolling: disposição organizada sem sobreposição visual, agrupamento por tipos, retorno à montagem.
- [ ] Callouts por peça e documentação vinculada; revisão de conteúdo e permissões.

### v0.9.12 — Refinamento funcional e preparação gráfica

- [x] Identidade de apresentação centralizada em GLB e manifesto com pesquisa por nomes de origem e IDs.
- [x] Resumo do modelo com escopos, agrupamentos, cobertura e dados de fabricação.
- [x] Knolling com rótulos persistentes, mais orientações e restauração da pose.
- [x] Perfis e integração de Mono, Blueprint, Dither e Clay. [Handoff da Sprint B](DISPLAY_MODES_HANDOFF.md)
- [x] Concluir os quatro perfis e auditar a candidata em ambiente sintético. [Matriz da Sprint C](SPRINT_C_RELEASE_AUDIT.md)
- [ ] Homologar em dispositivo físico com o exportador e o modelo autorizados.

### v0.9.14 — Interface editorial

- [x] Home com pranchas dos modelos públicos, seis demonstrações e manual indexado.
- [x] Navegação unificada, importação sem painéis vazios e miniaturas de representação.
- [x] Refinamentos de montagem, quantitativos, comparação, catálogo e knolling.
- [ ] Homologação em tablet físico e com arquivo acadêmico autorizado.

### v0.9–v1.0 — Estabilização e deploy
- [x] Product Design V0.9: marca `#3B82F6`, Home Launchpad, Cubo de Navegação 3D sólido, famílias de workspace, Organização do Usuário (`organization-v1.schema.json`), Menu de Contexto, Configurações e otimização `InstancedMesh` ([Relatório V0.9](V09_IMPLEMENTATION_REPORT.md), [Desempenho V0.9](V09_PERFORMANCE_REPORT.md)).
- [x] Verificações automatizadas: `lint`, `typecheck`, 62 testes unitários (`tests/*.test.mjs`), `build` e 6 suítes Playwright (`test:ui`, `test:v05`..`test:v09`) com 0 violações `axe` ([Relatório de Testes](V09_TEST_REPORT.md)).
- [x] V0.9.1: auditoria de engenharia, correções de identidade, retenção de estado, rendering e recuperação. [Implementação](V091_IMPLEMENTATION_REPORT.md) · [Regressão](V091_REGRESSION_REPORT.md).
- [ ] Medir em dispositivos físicos (tablet/smartphone reais), validar exportação real do Rhino 8 (`GeoGenExporter`) e testar com modelo autorizado da Casa Gerassi. [Checklist de homologação](V1_RELEASE_CANDIDATE_CHECKLIST.md).
- [ ] Homologar o build final no [domínio oficial do AKG](https://akg.fernandobragaportfolio.com.br/) após aprovação da publicação. [Migração GitHub–Vercel](docs/v015/REPOSITORY_MIGRATION.md).
- [ ] Verificar que nenhum dado da IC foi publicado inadvertidamente antes do release V1.0.

## 3. Backlog futuro

- Suporte direto a `.3dm` via biblioteca compatível (avaliar fidelidade, tamanho, blocos, WASM e custo de integração).
- Conectores adicionais para Blender e Grasshopper e evolução do versionamento de modelos após os adaptadores prioritários do roadmap AKG.
- PWA offline, armazenamento local opcional, compartilhamento autenticado e links por projeto.
- Rhino Compute ou serviço paramétrico, sujeito a licenciamento, custo e segurança.
- Integração com agentes de IA por ferramentas bem delimitadas; nunca execução arbitrária de scripts enviados.
- Encaixes e colisões como análise geométrica separada, validada contra CAD; não deduzir adequação estrutural.

## 4. Ordem operacional para os agentes

Codex começa com v0.0 e fatia v0.1. Antigravity prepara UI responsiva depois que a API do viewer e fixture estiverem definidas. Alternar revisão e integração em vez de concorrência sobre a mesma pasta. A cada marco atualizar `HANDOFF.md`. Manter `main` funcional; adiar recursos P2 se prejudicarem a demonstração.


## Registro de Aceite — Sprint 03 (V0.2 e V0.3) · 25/11/2026

- **V0.2 (Interação geométrica):** concluída com IDs estáveis (`userData.geogenElementId` + chave determinística fallback + suporte a compósitos multi-malha e instâncias), picking por raycasting diferenciando arraste de clique/toque, multi-seleção, destaque não destrutivo, sincronização bidirecional viewport ↔ árvore, árvore hierárquica com abas `Componentes` / `Camadas` / `Grupos`, busca por nome/ID, virtualização acima de 100 linhas, ocultação/isolamento/restauração com estado parcial (`partial`), enquadramento de seleção e propriedades com separação de proveniência (`Malha`, `CAD`, `Manifesto`).
- **V0.3 (Pipeline de importação e contrato Rhino 8):** concluída com entrega prioritária da pasta `exporter-contract/`, comparativo de formatos (`FORMAT_COMPARISON.md`), validação JSON Schema 2020-12 + regras semânticas estritas (`ajv`), verificação `SHA-256`, suporte dual GLB-only e GLB+JSON sem fallback silencioso, testes unitários/integração e benchmark sintético até 10.000 componentes (`PERFORMANCE_REPORT.md`).
- **Fora de escopo respeitado:** explosão (`v0.4`), montagem animada (`v0.5`), planos de corte e medição (`v0.6`) e deploy de produção permanecem reservados.


## Registro de Aceite — Sprint 04 (V0.4 — Vista Explodida) · 25/11/2026

- **Motor e modos:** `ExplodedViewController` concluído com modos **Radial**, **Axial (X/Y/Z na convenção CAD)**, **Direcional** (vetor CAD ou `explodeOffsetM`/`assemblyDirectionM` do manifesto v1.0.0) e **Hierárquica**; restauração exata em `factor = 0` e proteção contra deriva e dupla transformação pai-filho.
- **Escopo e granularidade:** separação clara entre escopo (`all`, `selection`, `layer`, `group`) e granularidade (`component`, `layer`, `group`), com deduplicação determinística para grupos sobrepostos.
- **Integração e linhas de referência:** seleção, raycasting, hover, ocultação, isolamento, enquadramento (`Fit` considerando pose explodida), propriedades (diferenciando AABB original vs. visual temporária) e linhas de referência tracejadas em lote único.
- **Demonstração independente:** `pavilhao-explosao.glb` + `pavilhao-explosao.manifest.json` (18 componentes com fundação, pilares, vigas longitudinais, viga composta, lajes, escada composta, conectores instanciados e grupos sobrepostos).
- **Fora de escopo respeitado:** timeline construtiva (`v0.5`), corte/medição (`v0.6`), colisão/física, edição CAD e alteração do contrato externo v1.0.0 não foram introduzidos.


## V0.15.2 · IFC Knowledge Engine

As consultas e os índices de relações atendem o workspace BIM. A entrega inclui propriedades efetivas, materiais compostos, quantidades com origem, resultados selecionáveis, tabela BIM, cores semânticas e diagnósticos. Os testes de compatibilidade, a cobertura dos schemas e as lacunas para federação, IDS, Clash Detection 2.0 e AKS constam na [documentação da etapa](docs/IFC_KNOWLEDGE_ENGINE.md).

## V0.15.3 · Clash Detection Engine 2.0

Coordenação no visor com Worker, índice espacial, evidências de triângulos, testes de sólidos, regras IFC, sessão local e exportação. BCF, matriz multidisciplinar e validação com projetos profissionais permanecem previstos. A publicação depende da homologação das etapas IFC Knowledge e Clash. [Relatório técnico](docs/CLASH_DETECTION_ENGINE.md)
