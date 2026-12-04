# AKG V0.15.0 · Handoff para Gemini

**AKG — Architecture, Knowledge & Geometry**

**The generalist toolkit for architecture.**

**One project. Every format. Any device.**

Architecture reúne contexto e comunicação. Knowledge reúne informação, semântica e conhecimento acrescentado pelo usuário. Geometry reúne representação e precisão. AKG Viewer, AKG BIM, GeoGen e a futura AKG Presentation são especialidades da mesma infraestrutura. GeoGen concentra fabricação, montagem, knolling, catálogo, custos e documentação. A identidade textual convive com o domínio, repositório, pacote, schemas e interoperabilidade GeoGenExporter existentes. [Identidade de produto](docs/v015/PRODUCT_IDENTITY.md)

## Inventário funcional

| Workspace ou ferramenta | Capacidade e disponibilidade | Situação |
|---|---|---|
| Explorar | Navegação, hierarquia, filtros, seleção convencional e retangular para a geometria carregada | Validado com cena local |
| Inspecionar | Cortes, captura, medição existente e precisão de sessão quando há geometria e escala aplicáveis | Funcional. Medição avançada limitada à representação selecionada |
| Quantificar | Quantidades declaradas ou geometria com escala conhecida. Usa IFC, SKP ou painel quantitativo compartilhado | Funcional |
| Comparar | Capacidade de comparação, geometria e escala conhecida | Funcional nos formatos aceitos pelo registro |
| BIM | Classificação BIM. Reutiliza painel IFC, filtros, relações e propriedades | Funcional para IFC compatível |
| GeoGen | Explodir, montagem, knolling, catálogo, fabricação, custos e documentação conforme capacidades por ferramenta | Fluxos existentes |
| Apresentar, Markup e Walk | Marcos posteriores | Adiados |
| Modelo parcial | Explorar e Inspecionar com geometria residente | Experimental |

Use `describeWorkspace(id, graph, capabilities)` e `describeTools(graph, capabilities, active)` em `state/workspace-registry.ts`. As descrições retornam ID, categoria, disponibilidade, requisito, motivo, modalidades, entradas, estado e comando quando aplicável. Os estados nativos chegam por `useViewerStore`, com as permissões aplicadas também no comando de troca de workspace.

## Integração em código

Caminhos relativos a `geogenviewer/src/features/viewer/`.

| Arquivo e exportação | Props e dependências | Ponto de integração |
|---|---|---|
| `components/viewport-tools.tsx` · `ViewportTools` | `loaded`, `loadTime`, `onFit`, `onReset`, `comparison?`, `documentation?`, `summary?` | Popover de inspeção e overlay na viewport compartilhada |
| `components/inspection-tools.tsx` · `InspectionTools` | `loaded: ImportedScene`, `onFit(ids?)` | Ferramentas visíveis por capacidade. Usa `useInspection.setTool` |
| `components/interaction-tools.tsx` · `SelectionCommands`, `BoxOptions`, `PrecisionOptions`, `InteractionOverlay` | Sem props. Consomem os stores, seleção da vista e registros | Superfícies funcionais substituíveis. Reutilize rótulos em `v015-copy.ts` |
| `state/inspection-store.ts` · `useInspection`, `inspectionModes` | `tool`, `setTool`, `cancel`, documento V1 existente | Fonte de verdade da ferramenta ativa. Mudança limpa transientes |
| `state/interaction-store.ts` · `useInteraction`, `resolvedRule` | `box`, `rule`, `operation`, `candidates`, `settings`, `first`, `preview`, `records`, `unit`, `decimals` | `start`, `update`, `previewBox`, `inspectBox`, `confirmBox`, `context`, `confirmPoint`, `cancel` e `reset` |
| `scene/box-input.ts` · `bindBoxInput(canvas, view)` | Canvas e acesso à câmera por slot | Eventos e captura de ponteiro. Retorna limpeza |
| `scene/viewport.tsx` e `scene/inspection-scene.ts` | Cena carregada, renderer, câmera, callbacks e clipping | Vinculam consultas, picking, prévias e marcações sem duplicar o estado UI |
| `state/viewer-store.ts` · `useViewerStore` | `selectedIds`, `sceneGraph`, `capabilities`, `workspace` | Seleção final e escopo compartilhado/coordenado entre vistas |

### Seleção retangular

1. Armar a ferramenta e escolher direção, Janela ou Cruzamento. A operação pode substituir, adicionar ou remover.
2. Arrastar com mouse ou caneta, ou indicar os dois cantos com toques ou cliques separados. A prévia usa coordenadas normalizadas e permanece na vista inicial.
3. Consultar candidatos mostra a contagem. Confirmar aplica uma consulta atualizada à seleção. Cancelar ou Escape descarta o retângulo.
4. Com foco no canvas, Enter define o primeiro canto, avança para o segundo e confirma. Setas ajustam o canto atual. Shift amplia o passo. Selecionar nesta vista, inverter e limpar também são comandos explícitos.

A borda contínua representa Janela e a tracejada representa Cruzamento. Preserve um sinal além da cor. O retângulo recebe `pointer-events: none`. A captura de ponteiro pertence a uma interação única. Acionar outro modo, trocar de vista ou introduzir um segundo toque cancela o gesto. Oclusos entram na consulta Through. Distinguir a disponibilidade declarada e oclusão geométrica será necessário ao integrar Visible Only.

### Snapping, tracking e medidas

A primeira referência inicia a medição. A segunda resolve a operação e gera `PrecisionResult`. Escape cancela os transientes e o modo. O primeiro ponto pode orientar uma guia e gerar a projeção perpendicular sobre um segmento. A viewport apresenta ponto atual, referência visual, nome e precisão do snap. Configurações incluem ativação global, tipos ativos e tolerância CSS em pixels.

O contrato de candidatos inclui entidade, ocorrência, caminho de drawable, índices de geometria, posição mundial e na tela, distância, tipo, proveniência e exatidão da representação. Não use UUID do Three.js como chave de produto. `instanceIndex` é um localizador de geometria dentro de um drawable instanciado. A seleção usa IDs individuais nos batches do SKP quando o importador fornece identidade individual.

Os resultados incluem ID, tipo, referências, pontos, vetores, valor em metros ou graus, proveniência, precisão, status, avisos e geometria de overlay. A unidade e as casas decimais são de apresentação. Exiba estados incompatível e ambíguo mesmo sem valor. Distinga curva discretizada, geometria representada e folga aproximada. A geometria do overlay avançado representa a pose capturada e aparece quando as referências estão visíveis e passam pelo clipping. O histórico avançado é de sessão. Os controles da inspeção V1 continuam exportando os registros V1.

### Fronteiras de engenharia

A integração visual deve chamar contratos de estado e comandos e manter o trecho dispositivo → intenção → consulta → decisão. Preserve `lib/akg/interaction/selection.ts`, `precision.ts`, a identidade por ocorrência, a preparação das máscaras de `SceneDisplay`, as poses e o contrato do importador. Reutilize o RAF e os limites de snapping. Solicite consultas geométricas durante confirmação ou quando a interface pedir candidatos. Mantenha botões acionáveis por teclado, alvos adequados a toque e texto associado a estados, unidades e avisos. A organização estética, componentes definitivos e gestos especializados ficam no escopo de design.

## Homologação

Em `geogenviewer/`, execute `npm run build`, `npm run test:v015` e `npm run test:v014`. Use `npm run dev` para validar manualmente em `/viewer`. Abra `public/demos/contrato-exemplo.glb` com o manifesto correspondente. Abra **Inspeção espacial** para trocar de ferramenta. Confirme a contagem na seleção, reproduza com toque, exercite dois cantos e compare com o modo por direção. Use um arquivo Rhino com curvas para extremo, ponto médio e perpendicular. Use as fixtures de `tests/v015-interaction.test.mjs` como referência matemática das folgas.

O script cria um cubo GLTF sintético para validar a medição de ponta a ponta. Capturas e latências ficam em `geogenviewer/test-results/v015/` após a execução. Valide o comportamento com caneta e tablet físico antes de considerar a experiência homologada. [Relatório e limites](docs/v015/TECHNICAL_REPORT.md)
