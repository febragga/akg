# AKG V0.15.0 · Handoff para Gemini

**AKG — Architecture, Knowledge & Geometry**

**The generalist toolkit for architecture.**

**One project. Every format. Any device.**

Architecture reúne contexto e comunicação. Knowledge reúne informação, semântica e conhecimento acrescentado pelo usuário. Geometry reúne representação e precisão. AKG Viewer, AKG BIM, GeoGen e a futura AKG Presentation são especialidades da mesma infraestrutura. GeoGen concentra fabricação, montagem, knolling, catálogo, custos e documentação. [Identidade de produto](docs/v015/PRODUCT_IDENTITY.md)

## Infraestrutura para a integração visual

A referência de produto é [AKG](https://akg.fernandobragaportfolio.com.br/) e o código está em [febragga/akg](https://github.com/febragga/akg). A Vercel usa `geogenviewer/` como Root Directory. Para integrar a proposta do Gemini pelo Antigravity, leia primeiro [AGENTS.md](AGENTS.md), execute a aplicação localmente e mantenha links internos e recursos na origem em execução. O pacote .akg, os schemas, os identificadores e o GeoGenExporter mantêm os contratos existentes. [Migração da infraestrutura](docs/v015/REPOSITORY_MIGRATION.md)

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
| `state/interaction-store.ts` · `useInteraction`, `resolvedRule` | `box`, `rule`, `operation`, `candidates`, `settings`, `first`, `preview`, `records`, `unit`, `decimals` | `start`, `update`, `previewBox`, `inspectBox`, `confirmBox`, `context`, `setPrecisionSettings`, `setPrecisionPreview`, `confirmPoint`, `cancel` e `reset` |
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

A primeira referência inicia a medição. A segunda resolve a operação e gera `PrecisionResult`. Escape cancela os transientes e o modo. `settings.enabled` e `settings.types` controlam os snaps e as guias temporárias. `settings.pixels` é a tolerância em pixels CSS. `settings.ortho` ativa a restrição direcional independentemente dos snaps e começa desligado. Use `setPrecisionSettings(patch)` para limpar a prévia ao mudar as opções. Alinhamento e Paralela são opt-in para Ponto a ponto e ficam inativos enquanto Orto estiver ligado.

| Candidato ou modo | Elegibilidade e efeito | Distinção a representar na integração |
|---|---|---|
| Interseção 3D | Dois segmentos locais, ponto espacial comum dentro da tolerância em metros e candidato dentro da tolerância em tela. Preserva as duas referências | Cruz de interseção com rótulo 3D |
| Perpendicular | Primeiro ponto e projeção interna no segmento atual | Marcador de ângulo reto |
| Extremo, Vértice e Ponto médio | Extremo de segmento, vértice de malha ou ponto e meio de segmento | Pontos distinguíveis entre si |
| Centro | Curva Rhino com centro de origem. Ao passar na curva, a prévia indica o centro adquirido. É possível mover o cursor até ele mesmo sem hit na curva | Centro disponível, adquirido e ativo. Símbolo de centro, com indicação de exatidão ou aproximação |
| Mais próximo | Posição no segmento ou nos segmentos locais da mesma curva, por distância em tela e com profundidade e clipping preservados | Marcador sobre o segmento |
| Face | Hit em uma face triangulada | Marcador de superfície |
| Alinhamento | Após a primeira referência, projeta a geometria atual sobre X, Y ou Z quando a projeção estiver perto do cursor | Guia e eixo ativo X, Y ou Z |
| Paralela | Após a primeira referência, usa a direção do segmento capturado ou de um segmento local sob o cursor | Guia e indicação de paralelismo |
| Orto | Em Ponto a ponto, depois da primeira referência. Projeta o destino selecionado ou o snap no eixo de maior deslocamento. O endpoint pode ficar além da tolerância em pixels. Se o corte rejeitar a projeção, a confirmação fica indisponível | Estado do modo e eixo ativo X, Y ou Z |

`snapTypes` registra a ordem de prioridade. Interseção e referências geométricas pontuais têm precedência sobre guias. Mais próximo e Face ficam no fim. Quando Orto está ativo, o eixo é aplicado após a escolha do destino. Essas distinções são requisitos semânticos do handoff. O renderer existente usa seus marcadores, rótulos e linhas de prévia durante a homologação. A apresentação definitiva dos símbolos segue com o Gemini.

O contrato de candidatos inclui `reference` primária e `references` participantes, entidade, ocorrência, caminho de drawable, índices de geometria, posição mundial e na tela, distância, tipo, proveniência e precisão. `preview.input` pode estar vazio enquanto `preview.center` contém a posição mundial e a referência de um centro adquirido. O `guide` informa tipo, início, fim, eixo e identificador do referencial quando aplicável. A cena usa eixos CAD globais com Z vertical. Não use UUID do Three.js como chave de produto. `instanceIndex` é um localizador de geometria dentro de um drawable instanciado. A seleção usa IDs individuais nos batches do SKP quando o importador fornece identidade individual.

Os resultados incluem ID, tipo, referências, pontos, vetores, valor em metros ou graus, proveniência, precisão, status, avisos e geometria de overlay. A unidade e as casas decimais são de apresentação. Exiba estados incompatível e ambíguo mesmo sem valor. Distinga curva discretizada, geometria representada e folga aproximada. A geometria do overlay avançado representa a pose capturada e aparece quando as referências estão visíveis e passam pelo clipping. O histórico avançado é de sessão. Os controles da inspeção V1 continuam exportando os registros V1.

### Fronteiras de engenharia

A integração visual deve chamar contratos de estado e comandos e manter o trecho dispositivo → intenção → consulta → decisão. Preserve `lib/akg/interaction/selection.ts`, `precision.ts`, a identidade por ocorrência, a preparação das máscaras de `SceneDisplay`, as poses e o contrato do importador. Reutilize o RAF e os limites de snapping. Solicite consultas geométricas durante confirmação ou quando a interface pedir candidatos. Mantenha botões acionáveis por teclado, alvos adequados a toque e texto associado a estados, unidades e avisos. A organização estética, componentes definitivos e gestos especializados ficam no escopo de design.

## Homologação

Em `geogenviewer/`, execute `npm run build`, `npm run test:v015` e `npm run test:v014`. Use `npm run dev` para validar manualmente em `/viewer`. Abra `public/demos/contrato-exemplo.glb` com o manifesto correspondente. Abra **Inspeção espacial** para trocar de ferramenta. Confirme a contagem na seleção, reproduza com toque, exercite dois cantos e compare com o modo por direção. Use um arquivo Rhino com segmentos para testar extremo, ponto médio, perpendicular e interseção. Passe sobre um círculo ou arco reconhecido e mova o cursor ao centro marcado. Em Ponto a ponto, habilite Alinhamento, Paralela ou Orto e confira o eixo ou direção da guia. O seletor de centro conserva uma aquisição local por vista. O arquivo antigo de cache permanece compatível, e a reimportação da fonte pode adicionar o metadado de centro. Use as fixtures de `tests/v015-interaction.test.mjs` como referência matemática das folgas.

O script cria um cubo GLTF sintético para validar a medição de ponta a ponta. Capturas e latências ficam em `geogenviewer/test-results/v015/` após a execução. Valide o comportamento com caneta e tablet físico antes de considerar a experiência homologada. [Relatório e limites](docs/v015/TECHNICAL_REPORT.md)
