# IFC Knowledge Engine

Base de trabalho `d349805`, AKG 0.15.1 com localização PT-BR, EN e FR. A branch `feat/ifc-knowledge-engine` parte dessa revisão para usar os dicionários já integrados. Versão sugerida para publicação após homologação `0.15.2`, conforme o marco de Knowledge no roadmap.

## Auditoria da base

O importador V0.12 já roteava STEP por assinatura ou extensão, usava web-ifc 0.0.81 em Worker descartável, transferia buffers e fechava o parser. O viewer já tinha árvore espacial e por classe, seleção e isolamento, Inspector de Psets e Qtos, filtros limitados, cor por classe/pavimento/tipo/material e quantitativos declarados. A V0.14 adicionou representação processada e biblioteca local. A V0.15 definiu escopo de identidade e tipos para atribuições personalizadas. A base desta branch já localizava o workspace BIM em três idiomas. O arquivo `knowledge.ts` descreve atribuições personalizadas de modelo/revisão, que seguem um contrato distinto das declarações IFC. [Importação IFC](v012/IFC_IMPORT.md) · [Cache de projetos](v014/PROJECT_ENGINE.md) · [ADR V0.15](v015/ADR.md) · [Localização](../INTERNATIONALIZATION.md)

| Requisito do pedido | Estado anterior |
| --- | --- |
| 3 · Separação de render, semântica e consultas | Parcial. Tabelas IFC já existiam, com filtros semânticos no React. |
| 4 · Schemas | Implementado nos casos testados para IFC2x3 e IFC4. IFC4.3 experimental. |
| 5 · Identidade e vínculo com geometria | Implementado. Escopo, identidade de revisão, GlobalId persistente elegível e Express ID local. |
| 6 · Estrutura espacial | Parcial. Árvore com agregação e contenção, associações secundárias no índice. |
| 7 · Relações | Parcial. Índices de saída e incidência. Conexões, documentos, limites e relações analíticas com cobertura limitada. |
| 8 · Explorador de relações | Parcial. Ligações diretas, sem histórico entre mudanças de seleção. |
| 9 · Propriedades e herança | Parcial. Resolução efetiva para filtros básicos, sem comparação explícita por origem. |
| 10 · Materiais compostos | Parcial. Alguns componentes e atributos já extraídos, sem consulta reutilizável das propriedades de material. |
| 11 · Quantitativos | Parcial. Agregação declarada no IFC e métricas trianguladas na infraestrutura de revisão. |
| 12 · Proveniência | Parcial. Tipos genéricos em ModelData e Knowledge, com referências STEP e origem nas tabelas IFC. |
| 13 · Unidades e coordenadas | Parcial. Conversão de unidades básicas, origem, placements e declarações CRS. Conversões derivadas e afins ausentes. |
| 14 · Consultas compostas independentes | Ausente. |
| 15 · Editor visual e consulta salva | Parcial. Filtros básicos de uma condição de propriedade. |
| 16 · Tabela BIM | Ausente. Havia listas e agregados no workspace Quantitativos. |
| 17 · Colorização | Parcial. Modos temáticos fixos. |
| 18 · Classificações e sistemas | Parcial. Registro de associações e sistemas, sem consulta dedicada. |
| 19 · Diagnósticos informacionais por entidade | Parcial. Diagnóstico de compatibilidade e perdas por arquivo. |
| 20 · Contratos para colisão futura | Parcial. Identidade, geometria normalizada e seleção já disponíveis. |
| 21 · Dados analíticos para AKS | Parcial. Registro IFC de entidades raiz sem garantia de retenção dos recursos analíticos referenciados. |
| 22 · Workspace BIM integrado | Parcial. Estrutura, Inspector, filtros e quantitativos existentes. |
| 23 · Internacionalização | Implementado. Valores de origem e chaves canônicas permanecem estáveis. |
| 24 · Desempenho e cancelamento | Parcial. Worker de importação, transferência, cache e limites já presentes. Consulta avançada ainda ausente. |
| 25 · API de consulta | Parcial. `ModelData.readProperties` e funções de índice direto. |
| 26 · Persistência e interoperabilidade | Implementado para representação anterior do IFC e formatos suportados. |
| 27–30 · Incrementos, testes, benchmarks e documentos | Parcial. Suíte, corpus de referência, benchmarks e ADRs disponíveis para extensão. |
| 31–32 · Aceite e restrições | Aplicados à entrega. Os limites observados estão abaixo. |

## Implementação e contratos

- **Extração e ciclo de vida.** O Worker existente constrói tabelas semânticas e buffers. `indexIfc` expõe incidência, entrada e saída. Códigos, atributos e referências vêm das linhas que o parser reconhece em cada schema. O índice preserva contextos simultâneos. A árvore primária usa agregação espacial e contenção, com poda de caminhos ambíguos e cíclicos. Relações de grupo e sistema usam a declaração IFC, como `IfcRelAssignsToGroup` cujo destino conceitual pode ser `IfcSystem`. Espaços, tipos, relações, classificações, documentos, materiais, condições de contorno e cargas retidas podem ser consultados sem representação visual. [IfcRelAssignsToGroup](https://standards.buildingsmart.org/IFC/DEV/IFC4_3/HTML/lexical/IfcRelAssignsToGroup.html) · [IfcRelSpaceBoundary](https://standards.buildingsmart.org/IFC/DEV/IFC4_3/HTML/lexical/IfcRelSpaceBoundary.html) · [IfcRelConnectsStructuralMember](https://standards.buildingsmart.org/IFC/DEV/IFC4_3/HTML/lexical/IfcRelConnectsStructuralMember.html)
- **Identidade e geometria.** `createIfcKnowledge({ scope, index, components?, geometryIds?, modelData? })` recebe um modelo/revisão. `identity` resolve Express ID ou ID interno. `getByGlobalId` retorna todos os candidatos do modelo. A associação com ocorrências usa o mapa do adaptador. `getGeometry` usa os vínculos de ModelData e retorna representações normalizadas com transformações e limites quando presentes. `getSourceContext` expõe unidades, origem, CRS e a matriz fonte → modelo. As APIs devolvem cópias dos dados consultados. Combine resultados entre modelos pelo escopo e pelo ID interno.
- **Relações.** `getRelationships(id, className?)` retorna extremos, direção, Express ID e atributos da relação. `getRelatedEntities` retorna os IDs alcançáveis em um passo. `getSpatialContext` devolve caminho, referências espaciais, grupos e sistemas em campos próprios. Agregação, aninhamento, contenção, referências espaciais, tipos, propriedades, materiais, classificações, documentos, agrupamentos, aberturas, preenchimentos, conexões entre elementos e portas, limites de espaços e conexões analíticas têm mapeamentos explícitos. O Inspector navega entre os extremos, o registro STEP e o hospedeiro de uma abertura com evidência IFC.
- **Valores e proveniência.** `getField`, `getEffectiveProperties`, `getPropertyVariants` e `getPropertyProvenance` retornam valores e origem com escopo, entidade, conjunto, propriedade, unidade original e fator de conversão quando identificáveis. Ausência é uma lista vazia. Nulo e tipo sem interpretação têm estados distintos. Zero, texto vazio e falso permanecem valores. Ocorrência prevalece sobre tipo pelo nome original do conjunto e caminho da propriedade. Variantes do mesmo nível permanecem acessíveis. Valores limitados, tabulares e de referência conservam campos IFC identificados. [IfcPropertySet](https://standards.buildingsmart.org/IFC/DEV/IFC4_3/HTML/lexical/IfcPropertySet.html)
- **Unidades.** A camada IFC preserva rótulo, referência STEP e conversão SI, incluindo prefixos, unidades derivadas e conversões baseadas em fator e offset. Um operando com unidade exige grandezas compatíveis, ou coincidência com a unidade declarada. O núcleo considera operandos numéricos sem unidade como SI quando a propriedade tem conversão disponível. O editor usa a unidade de origem quando o catálogo identifica uma unidade comum. Strings IFC continuam textuais. [IfcDerivedUnit](https://ifc43-docs.standards.buildingsmart.org/IFC/RELEASE/IFC4x3/HTML/lexical/IfcDerivedUnit.htm) · [IfcConversionBasedUnitWithOffset](https://standards.buildingsmart.org/IFC/DEV/IFC4_3/HTML/lexical/IfcConversionBasedUnitWithOffset.html)
- **Materiais e quantidades.** `getMaterials` resolve entidades e composições declaradas, inclusive a ordem das camadas, perfis, frações e atributos disponíveis. Propriedades declaradas `IfcMaterialProperties` usam proveniência própria. `aggregate(ids, groupBy?)` aceita uma seleção ou resultado de consulta, evita duplicação de IDs, exclui tipos e reduz dupla contagem de montagem quando um todo e seus componentes diretos estão no mesmo conjunto. Agrupa Qtos por conjunto, caminho e grandeza. O Inspector aciona sob demanda as métricas de malha já usadas por Quantitativos. Volumes exigem uma parte de malha, duas faces de orientação oposta por aresta. O Inspector apresenta NetVolume IFC e a diferença geométrica em campos distintos.
- **Consultas.** `executeQuery(query, { ids?, signal? })` retorna Express IDs do modelo. `IfcQuery` é uma união serializável com grupos E/OU, negação, predicados de igualdade, desigualdade, intervalos, texto, existência, ausência e nulidade. A execução usa candidatos do índice por classe quando a árvore lógica permite e coopera com cancelamento entre lotes. `listProperties` enumera chaves de conjunto/caminho com amostras dos dados disponíveis. A UI salva localmente um rascunho por hash de fonte, com fallback no escopo do modelo.
- **Diagnósticos.** `validate({ ids?, required?, signal? })` retorna código, severidade, categoria, evidência, modelo e vínculo visual quando disponível. As regras distinguem recomendações informacionais, referências inconsistentes, requisitos explícitos e limitações do importador. O workspace apresenta os resultados em páginas navegáveis. As regras de propriedades exigidas são configuráveis pela API.
- **Workspace.** Em **Estrutura → Conhecimento IFC** estão editor de consulta, tabela com páginas de 30 linhas, exportação JSON/CSV, agregação, cores e diagnósticos. A seleção 3D localiza a linha quando incluída no resultado. A tabela e o Inspector também abrem entidades sem geometria. Legendas permitem selecionar e isolar. Cores avançadas são temporárias e restauram o modo de visualização anterior.

## Persistência e limites

O cache continua serializando as tabelas IFC existentes. Os novos campos têm leitura opcional. Reabrir uma representação antiga permite consultar a semântica já preservada nela. A reimportação da fonte disponibiliza as relações e os atributos extraídos pelo adaptador atualizado. Consultas salvas são preferências locais deste navegador. O JSON da tabela exporta valores canônicos e proveniência. Alterar o idioma afeta a apresentação.

IFC2x3 e IFC4 foram exercitados no corpus histórico. IFC4.3 permanece experimental. A validação semântica cobre regras específicas do AKG. Conformidade IDS, validação integral de schema, identificação normativa de Psets padronizados, conversão aplicada de CRS, múltiplas fontes carregadas no mesmo viewport, geometria analítica, inferência de materiais e solver ficam fora desta entrega. O importador conserva os atributos de limites, placements e bases de referência que seleciona. A comparação por malha usa a tesselação disponível e não detecta autointerseções. O diagnóstico global de divergências geométricas ainda depende de uma política de equivalência explícita entre métricas IFC e geométricas. Consultas cooperativas e paginação reduzem trabalho por evento. Ordenar, agrupar e colorir listas extensas ainda pode ocupar a thread do navegador. A validação de performance disponível cobre modelos sintéticos pequenos e médios.

## Future AKS Extraction

O adaptador de extração, as tabelas de entidades e arestas, a identidade escopada, `ifc-query.ts`, `ifc-knowledge.ts`, os conversores e a localização são candidatos à reutilização. As estruturas de origem IFC preservam registros de membros, conexões e ações analíticas reconhecidos, as condições de contorno e cargas retidas, além das referências projetadas no índice. Compartilhar o adaptador exige transportar a configuração de WASM e Worker. A associação a componentes, a UI de inspeção, a aparência e o armazenamento local ainda pertencem ao AKG. O AKS precisará interpretar e verificar eixos locais, graus de liberdade, referências de carga, idealização, combinações, unidades e requisitos normativos antes de qualquer cálculo.

Para a futura Clash Detection Engine 2.0, `getGeometry`, `getSourceContext`, a identidade escopada e as relações explícitas fornecem contexto de transformação, abertura, hospedeiro, conexão e contenção. A camada futura de colisão decide como usar essas evidências no seu próprio teste geométrico.

## Benchmarks e testes

Medições locais em 07/12/2026, Windows, Intel Core 7 240H, Node 22.14.0, web-ifc 0.0.81. `npm run benchmark:v012` usa STEP sintético em RAM, duas execuções de aquecimento e 10 a 25 amostras por escala. A baseline foi registrada a partir do checkout anterior. Tempos totais incluem parsing, extração e normalização da cena, sem GPU. A coluna de semântica estima bytes serializados pela extração. Os buffers de geometria somaram 960 bytes em todas as escalas por compartilhamento da mesma malha.

| Paredes | Importação anterior p50/p95 (ms) | Importação com expansão p50/p95 (ms) | Extração semântica p50 antes → depois (ms) | Semântica estimada antes → depois (bytes) |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 1,39 / 1,94 | 1,46 / 2,52 | 0,88 → 0,97 | 20.432 → 21.578 |
| 100 | 5,62 / 7,55 | 5,57 / 7,81 | 2,09 → 1,95 | 130.682 → 131.828 |
| 1.000 | 32,23 / 40,91 | 32,35 / 39,41 | 10,80 → 10,93 | 1.125.074 → 1.138.628 |
| 10.000 | 366,59 / 383,13 | 317,09 / 354,02 | 91,79 → 85,89 | 11.133.474 → 11.291.228 |

As duas execuções registraram heap ativo entre 292 e 296 MB para 10.000 paredes, com uma amostra por execução. A variação dos tempos de importação descreve essas execuções. FPS, tablet físico, latência de abertura do Inspector, exportações por ferramenta de autoria e tamanho real de cache para modelos IFC grandes permanecem sem medições comparáveis.

O mesmo benchmark com `AKG_KNOWLEDGE_BENCHMARK=1` mede construção da API e uma consulta `IfcWall AND Pset_WallCommon.IsExternal = true`. Cada primeira e segunda consulta usa o mesmo índice. A consulta avançada foi acrescentada nesta versão.

| Paredes | Índice p50/p95 (ms) | Primeira consulta p50/p95 (ms) | Repetição p50/p95 (ms) |
| ---: | ---: | ---: | ---: |
| 1 | 0,03 / 0,05 | 0,01 / 0,02 | 0,01 / 0,01 |
| 100 | 0,09 / 0,13 | 0,08 / 0,17 | 0,08 / 0,14 |
| 1.000 | 0,65 / 0,75 | 0,39 / 2,47 | 0,30 / 2,68 |
| 10.000 | 6,66 / 6,97 | 3,93 / 6,87 | 3,42 / 3,81 |

A suíte automatizada usa fixtures sintéticos para identidades coincidentes em escopos distintos, GlobalId duplicado, ciclos, herança, substituição, estados de valor, materiais compostos, unidades, agregação, cancelamento e reabertura de projeto. O oráculo IfcOpenShell 0.8.5 foi comparado com cinco modelos de certificação buildingSMART, abrangendo arquitetura IFC2x3, abertura, estrutura e HVAC IFC4 e ponte IFC4.3 ADD2. Foram verificados 85 envelopes geométricos, além de contagens, tipos, contenção e volume da parede com abertura. [Corpus da V0.12](v012/IFC_IMPORT.md)

### Resultados das verificações

| Comando | Resultado |
| --- | --- |
| `npm run lint`, `npm run typecheck`, `npm run build` | Aprovados. O build também passou com GEOGEN_STATIC_EXPORT=1. |
| `npm test` | 166/166, incluindo os novos testes de Knowledge e a reabertura via cache. |
| `npm run test:ifc-reference` | Cinco modelos, sem divergências nas verificações do oráculo. |
| `node scripts/verify-ifc-knowledge.mjs` | Chrome 159.0.8154.59 em desktop 1440×900 e tablet emulado 1024×768. Consulta salva, legendas, tabela, exportação e diagnósticos nos dois tamanhos. Histórico de relações e comparação com a malha no desktop. Sem overflow horizontal, erros de página ou violações Axe no painel. |
| `npm run test:v0151` | Passou nos oito testes unitários e no Playwright de marcação, apresentação e navegação. |
| `npm run test:v012` | Validou os fluxos IFC até quantitativos no desktop. Interrompido no seletor histórico que procura um botão "Inspeção espacial". A revisão base já expõe esse texto como nome acessível de um grupo, com botões separados. |

### Arquivos da etapa

- **Criados** `akg/src/lib/akg/ifc-knowledge.ts`, `akg/src/lib/akg/ifc-query.ts`, `akg/src/features/viewer/components/ifc-knowledge-workspace.tsx`, `akg/tests/ifc-knowledge.test.mjs`, `akg/scripts/verify-ifc-knowledge.mjs` e este relatório.
- **Alterados** `ifc/{extract,index,properties,types}.ts`, `lib/akg/model.ts`, `lib/geogen/revisions/geometry.ts`, `ifc-panels.tsx`, `viewer-panels.tsx`, `viewer-store.ts`, `app/globals.css`, os três dicionários `ifc.json`, `scripts/benchmark-v012.mjs` e `tests/project-cache.test.mjs`.
- **Documentação atualizada** `ARCHITECTURE.md`, `DATA_SCHEMA.md`, `ROADMAP.md`, `HANDOFF.md` e `docs/v012/IFC_IMPORT.md`. As dependências e o lockfile permanecem os da base.

A homologação seguinte deve priorizar tablet físico e exportações representativas de Revit, Archicad, Rhino/VisualARQ e Bonsai, além de medir FPS, heap e custo da tabela/colorização em IFCs maiores. Antes de integrar dados de federação ou regras IDS, definir como distinguir relações entre modelos, validação de qualidade e validação por requisitos de projeto.
