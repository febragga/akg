# AKG V0.15.1 · Architectural Toolkit

- **Data** 05/12/2026
- **Base** `c2d7bfd`, integração das barras CAD e da orientação espacial da V0.15.0
- **Branch** `feat/v0.15.1-architectural-toolkit`

## Implementação

A camada editável preserva escopo, referências e trabalho autoral separado da representação processada. Markup, medições e Apresentar compartilham o sidecar. As vistas nomeadas de Walk ficam disponíveis pelo mecanismo histórico. [Estado editável](EDITABLE_PROJECT_STATE.md) · [Decisões](ADR.md)

- [Markup](MARKUP_SYSTEM.md) apresenta ponto, chamada, seta e pin de revisão, seleção pela lista, edição, filtros, reposicionamento, visibilidade e PNG com overlay opcional.
- **Medições avançadas** preservam o resultado, a unidade de exibição, a proveniência, a precisão, os pontos medidos e as matrizes de captura. Alterações de pose suprimem a linha e identificam o valor como histórico. A inspeção V1 mantém seu registro e sua exportação.
- [Walk](WALK_NAVIGATION.md) oferece navegação livre, câmera inicial atual, salva ou importada, entrada na geometria, ajustes, saída restaurando a câmera e salvamento de uma vista local.
- [Apresentar](PRESENTATION_SYSTEM.md) cria e ordena cenas com câmera, visibilidade, exibição, cortes e overlays. Reproduz e restaura a vista anterior.
- **Precisão** ocupa a fileira horizontal acima da barra CAD, com rolagem quando a largura útil é menor. A configuração de snaps continua disponível fora de uma medição.

## Auditoria de continuidade

O HEAD consolidado já usa `akg/`. O identificador interno `geogenviewer` e os contratos de dados históricos foram mantidos. A base entregue pelo Gemini preserva mapeamento do modelo, instâncias, normalização e eixos CAD. Os testes assimétricos reaproveitados cobrem Rhino em milímetros, SketchUp em polegadas, IFC em metros e GLB Y-up, com ida e volta CAD dentro de `1e-9 m` e determinante positivo. Testes de câmera, Navigation Cube, projeção ortográfica e ΔXYZ confirmam a mesma orientação do `PrecisionFrame`. Walk usa a normal CAD +Z para altura e movimento vertical.

As alterações usam o picking por ocorrência, os filtros, a inspeção, o renderer e os controles de câmera existentes. A recuperação de referências depende da geometria carregada e da identidade da fonte. O pacote `.akg` continua experimental com o contrato anterior. Inspeção V1, montagem, BIM e renderização por batches usam seus fluxos próprios.

## Verificação

| Comando | Resultado |
|---|---|
| `npm run lint` e `npm run typecheck` | Aprovados |
| `npm test` | 137 testes aprovados. A suíte V0.15.1 executa oito testes, incluindo a fixture espacial reaproveitada |
| `npm run build` | Build normal aprovado |
| `GEOGEN_STATIC_EXPORT=1 npm run build` | Exportação estática aprovada |
| `npm run test:v0151` | Chrome em desktop e toque emulado. Criação de quatro tipos, PNG com e sem overlay, medição persistida, recarga, remoção de cache, importação e rejeição de versão incompatível, Walk, vista salva, montagem de cenas, pausa e restauração |
| `npm run test:v015` | Janela/Cruzamento, teclado, touch, snapping Rhino e medição de precisão |
| `npm run test:v014` | Preparação, reabertura, pacote, partição, cache e biblioteca local. GLB/GeoGen, Rhino, IFC e SKP |
| `npm run test:v0914` | Regressão editorial com montagem, comparação, quantitativos e documentação |
| `node scripts/verify-v015-ux.mjs` | 7 resoluções, 18 capturas, zero overflow e zero sobreposição nos pares de docks verificados |

Os smokes foram repetidos com a saída estática servida localmente sob CSP. O smoke V0.15.1 final observou zero erros de página e zero requisições externas. A matriz CAD registrou onze auditorias axe-core sem violações nas regras avaliadas. O teste V0.15.1 aplica também as regras WCAG 2.2 aos novos painéis de Markup, Apresentar e Walk em tablet emulado, sem ocorrências. Uma verificação exploratória da página inteira com a regra 2.2 de tamanho de alvo sinalizou alvos do Navigation Cube da V0.15.0. A ergonomia do cubo fica para homologação física e refinamento na V0.16.

### Evidências visuais

- [Markup](evidence/01-markup.png) e [Precisão horizontal com medição persistida](evidence/02-precisao.png).
- [Walk no desktop](evidence/03-walk.png) e [Walk em tablet emulado no tema escuro](evidence/05-tablet-walk.png).
- [Apresentação limpa](evidence/04-apresentar.png).

## Desempenho

Ensaio com glTF sintético assimétrico, Chrome com SwiftShader, viewport 1440×900 em desktop Windows. A fixture forma uma malha de 12 triângulos. O tempo de criação inclui o clique via Playwright e a espera pelo marcador. Foi de 159 a 331 ms para os quatro tipos. Recarregar a página, reimportar a fonte e recuperar o overlay levou 1,48 s no ensaio.

| Anotações novas | JSON | Importação e espera pelo quadro | Nós SVG | Chamadas WebGL | Heap JS amostrado |
|---:|---:|---:|---:|---:|---:|
| 10 | 10,7 kB | 106 ms | 33 | 2 | 24,0 MB |
| 100 | 103,2 kB | 98 ms | 33 | 2 | 31,8 MB |
| 1.000 | 1,03 MB | 291 ms | 33 | 2 | 73,2 MB |

As entradas se sobrepõem de propósito e são adicionadas aos quatro registros de controle. A renderização agrupa símbolos coincidentes em células de 6 px. Antes desse agrupamento, o ensaio de 1.000 registros produziu 4.039 nós SVG. A validação, serialização, projeção e lista ainda crescem com o volume de registros. O heap é a amostra do navegador, incluindo outros objetos JavaScript. A memória do driver não foi medida. A carga distribuída e os limites de hardware móvel exigem ensaios adicionais.

Na mesma execução, a mediana de intervalo entre quadros foi de 117 ms durante o arraste sintético de Orbit (14 quadros), 59 ms com Walk (9 quadros) e 125 ms na transição amostrada (3 quadros). As amostras têm janelas e ritmos de entrada diferentes e servem como evidência de funcionamento sob rasterização por software. Cada quadro amostrado manteve duas chamadas WebGL.

## Limites

A reconciliação entre fontes revisadas segue manual. Arquivos avulsos sem ID estável de projeto continuam isolados por hash. O estado editável fica limitado à origem e ao perfil do navegador. O transporte entre origens usa sidecars. A captura das medidas descreve a representação disponível. A distância à superfície e a folga seguem limitadas às faces trianguladas, com agregação coplanar e precisão analítica em pesquisa.

Walk está disponível no viewer e nas áreas de inspeção e BIM. O experimento cobre deslocamento livre, configuração de escala e retorno ao ponto de partida. A extensão de navegação da V0.15.1 implementa Grounded Walk e colisão. Navegação orientada a regiões e testes de tablet físico seguem no backlog. A apresentação salva uma sequência por modelo e revisão. Miniaturas, referência a etapas de montagem, importação de BCF e trajetórias registradas estão no backlog.

## Homologação manual

1. Abra um GLB ou uma representação local GeoGen, 3DM, IFC ou SKP. Confira **Vistas**, **Filtros**, **Exibição**, **Cortes**, **Captura**, **Resumo** e Navigation Cube.
2. Crie uma anotação geométrica com snap de vértice e uma chamada com âncora livre. Gire a câmera, aplique um corte e oculte a ocorrência. Confirme que os marcadores reaparecem ao restaurar a representação.
3. Registre uma medição avançada, altere o nome, exporte o estado e reabra a fonte. Verifique unidade e pose. Em GeoGen, altere Explodir e retorne à pose registrada.
4. Inicie Walk, verifique Q/E no eixo CAD Z, ajuste a altura e salve uma vista. Reabra Walk e encerre restaurando a câmera.
5. Abra Apresentar, adicione a vista de Walk e uma cena de corte. Reordene, reproduza, pause e encerre. Confira a restauração de visibilidade e câmera. Compare os dois temas e a preferência de movimento reduzido.
6. Exporte o PNG com e sem marcações. Recupere o sidecar na mesma revisão. Em tablet físico, teste o controle direcional, foco, gesto de olhar e rolagem da faixa de Precisão.

O [handoff de UI](../../UI_UX_HANDOFF_V0151.md) descreve o refinamento para Gemini.

## Extensão Advanced Spatial Navigation

A branch parte de `f9e5dc7`, integração visual do Gemini. O HUD oferece Livre e No piso. A cápsula resolve paredes, deslizamento, gravidade, rampas, degraus, verga, spawn e recuperação. O índice usa os drawables residentes da representação e mantém o batching. O renderer, os importadores, ModelData e o formato do estado editável continuam compatíveis.

A extensão entrega um [GLB sintético](fixtures/walk-lab.glb) e scripts de regeneração, teste e benchmark. [Motor de colisão](COLLISION_ENGINE.md) · [Índice e política](SPATIAL_QUERY_ENGINE.md) · [Relatório de testes](WALK_COLLISION_TEST_REPORT.md)
