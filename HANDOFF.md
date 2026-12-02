# GeoGenViewer — handoff

- **Versão** `0.9.14`
- **Data** 02/12/2026
- **Branch** `feat/v0.9.14-editorial-redesign`, retomada a partir de `69efea4` (V0.9.13)
- **Responsável pelas decisões** Fernando Braga

## Candidata editorial

A branch já continha pranchas dos modelos públicos e o script de geração. A sprint reaproveitou esse trabalho, corrigiu enquadramentos e integrou as imagens na home e em Exibição. A direção **Editorial de arquitetura** usa o pavilhão como figura principal, seis estudos de geometria e um manual com índice ancorado. Os estudos de composição e a revisão com Better Interface estão na [pesquisa de UX](UX_RESEARCH.md#7-v0914--auditoria-editorial-e-alternativas).

A topbar tem um seletor de workspace agrupado. A importação começa sem painéis laterais. A árvore dá mais espaço aos nomes dos elementos. As propriedades mostram o resumo da cena e agrupam dados técnicos numa seção expansível. Os refinamentos incluem a sequência segmentada de montagem, a grade virtualizada de catálogo, a apresentação de knolling, a leitura de quantitativos e o filtro pela legenda de comparação. A [arquitetura de interface](UI_ARCHITECTURE.md#8-v0914--home-e-superfícies-de-trabalho) lista os componentes e rotas.

## Verificação

A validação usou Chrome 159 com SwiftShader, as demonstrações sintéticas e a compilação local da candidata.

- `npm run lint` e `npm run typecheck` passaram. `npm test` aprovou 79 de 79 testes e `npm run build` gerou as páginas estáticas.
- Passaram `test:ui`, `test:v05`, `test:v06`, `test:v07`, `test:v08`, `test:v09`, `test:v091`, `test:v0912`, `test:v0914`, `test:sprint-c` e `node scripts/verify-sprint-b.mjs`.
- `test:v0914` verificou desktop, tablet e celular em seis tamanhos de 320 a 1440 px, sem overflow horizontal. [Relatório do axe e da rede](geogenviewer/test-results/v0914/report.json) registra zero violações nas quatro telas auditadas, zero erros de página e nenhuma requisição externa observada. Um GLB local com nome longo preservou o título completo a 320 px.
- `GEOGEN_V08_GPU=1 npm run test:v08` exercitou 100, 1.000 e 10.000 componentes com um contexto WebGL. Com 10.000 peças, carregamento e disposição levaram 1.006 ms, a primeira miniatura 531 ms e filtro com seleção 346 ms nesta máquina. [Evidência](geogenviewer/test-results/v08/browser.json)

O commit `d6bb1e7` reúne a aplicação, as pranchas e a automação. Capturas da V0.9.13 estão em `geogenviewer/test-results/v0913-after/`. A V0.9.14 registra imagens e relatório em `geogenviewer/test-results/v0914/`. O comando `npm run showcase` em `geogenviewer/` reproduz as imagens públicas. O [design toolchain](DESIGN_TOOLCHAIN.md#6-v0914--captura-de-geometria-e-estudos) descreve as referências e o processo de geração.

## Ajuste da barra do viewport na main

O indicador de projeção acompanha a altura de 30 px dos controles e usa raio de 4 px. Em uma única linha, o indicador tem o mesmo recuo de 4 px no topo, na base e na extremidade da barra.

Lint, typecheck, build, 79 testes unitários e `npm run test:v0914` passaram. O Chrome confirmou o alinhamento em 1440, 1024, 768, 390 e 320 px nos temas claro, escuro e Blueprint, incluindo a troca para a vista ortográfica.


## Skills de design na main

As 16 skills de `jakubkrehel/skills` foram registradas nas pastas `.agents/skills/`, `.claude/skills/` e `agent/skills/` com seus hashes em `skills-lock.json`. A revisão de origem, as diferenças no cabeçalho YAML e a licença MIT constam nos [avisos de terceiros](THIRD_PARTY_NOTICES.md).

Lint, typecheck, build e os 79 testes unitários passaram. O próximo passo de validação do produto continua na seção abaixo.

## Continuidade

Faltam a verificação em tablet físico, o ensaio com arquivo autorizado da Casa Gerassi e a homologação do GeoGenExporter no Rhino 8. O próximo passo é a revisão visual da candidata em dispositivo físico. Push, merge e deploy dependem da aprovação de Fernando Braga.
