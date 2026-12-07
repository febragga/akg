# IFC no AKG

## ADR — web-ifc direto e semântica compartilhada

O adaptador usa **web-ifc 0.0.81**, a versão que a V0.10 usou no laboratório e a publicada no momento da seleção. O pacote expõe `GetLine`, leitura de tipos e schema, `StreamAllMeshes`, acesso a geometria e descarte. A distribuição usa o runtime single-thread, sob a mesma origem do viewer. A licença é MPL-2.0 e os arquivos do upstream são distribuídos sem alterações, com licença e referência à revisão correspondente. [API do parser](https://thatopen.github.io/engine_web-ifc/docs/classes/web-ifc.IfcAPI.html) · [Código correspondente](https://github.com/ThatOpen/engine_web-ifc/tree/43189a7d65cd6e471d3fb674939dd1844ee46ac6)

O registro universal escolhe o adaptador pela assinatura STEP ou extensão. O Worker descartável abre o modelo, gera índices de relações, normaliza limites das geometrias posicionadas e transfere os arrays que sobreviverão ao heap WASM. Web-ifc já copia os buffers nessa API, então o adaptador transfere essa cópia ao aplicativo. A cena usa posições e normais intercaladas sem duplicá-las. A projeção legada reaproveita seleção, isolamento, visibilidade, batching, recorte, medidas e perfis do GeoGenViewer.

```mermaid
flowchart LR
  F[Arquivo IFC local] --> R[Registro de importação]
  R --> W[Worker IFC]
  W --> E[WASM e extração de geometria]
  W --> S[Entidades, relações e conjuntos IFC]
  E --> T[Buffers transferíveis]
  T --> V[Renderer compartilhado]
  S --> M[ModelData]
  M --> B[Explorer, Inspector e quantitativos]
  M --> V
```

| Estratégia | Avaliação |
|---|---|
| Worker descartável com conjuntos compartilhados | Implementado. Grava cada conjunto uma vez e retém referências de tipo e ocorrência. A seleção resolve apenas as referências do objeto. Fecha o IFC e termina o Worker. |
| Worker de sessão | Pode consultar linhas sem materializar conjuntos antecipadamente. O modelo aberto, os índices do parser e a capacidade do heap WASM permanecem na sessão. Exigiria fila, cancelamento e estados adicionais no cliente. |
| Híbrido com cache processado | Alternativa para V0.14. Compartilhar índices persistentes e decodificar propriedades mais caras por demanda sem reabrir o IFC em cada consulta. |
| Fragments | Ensaio isolado com o mesmo corpus, sem integrar seu renderer. A representação comprimida é candidata a cache. A integração exigiria equivalência de entidades, clipping, seleção, georreferência e descarte. |
| That Open Components | Pode fornecer utilitários futuros. A adoção de componentes que controlam cena, câmera ou renderer exigiria revisar ferramentas já usadas em GLB e Rhino. |

O acesso local às propriedades verifica o sinal de cancelamento e a sessão descartada. O inspetor aborta a consulta anterior ao trocar de seleção e só apresenta resultados da seleção correspondente. O Worker tem ID de sessão e timeout padrão de 120 s, configurável pelo contexto do registro. A UI mostra fases indeterminadas durante parsing e extração. A abertura ativa troca após a montagem da nova cena. [Fluxo anterior Rhino](../v011/RHINO_IMPORT.md)

## ModelData e identidade

Entidades `IfcRoot` e entidades referenciadas de material, classificação e coordenadas mantêm seus tipos de origem. A semântica independe do número de malhas. O GlobalId válido e único no arquivo é candidato a correspondência entre revisões associadas. O Express ID é uma referência de arquivo. O ID AKG inclui projeto, modelo e revisão. GlobalIds duplicados ou sintaticamente inválidos permanecem como dados declarados e acionam fallback de arquivo. O comparador existente conserva associação explícita entre arquivos e usa GlobalId para a correspondência inicial quando ambos são IFC.

A árvore espacial usa agregação IFC entre entidades espaciais e contenção explicitamente declarada. Arestas de referência espacial, tipo, grupos e sistemas, propriedade, material, classificação e abertura ficam disponíveis separadamente. O Inspector pode acessar entidades correlatas. Uma árvore plana por classe aponta para as mesmas ocorrências. Produtos sem contenção real aparecem na listagem de componentes/classes e permanecem pesquisáveis. A projeção evita adotar uma relação ambígua de parentesco. [Contenção espacial](https://standards.buildingsmart.org/IFC/RELEASE/IFC4_3/HTML/concepts/Object_Connectivity/Spatial_Structure/Spatial_Container/content.html) · [Referência espacial](https://standards.buildingsmart.org/IFC/RELEASE/IFC4_3/HTML/lexical/IfcRelReferencedInSpatialStructure.htm)

O Inspector agrupa Psets e Qtos por conjunto e origem. A ocorrência e o tipo associado aparecem em grupos próprios. Na busca por propriedade efetiva, o valor de ocorrência tem precedência no conjunto e nome correspondentes. Propriedades conservam Express ID, tipo, valor e unidade quando disponíveis. Os filtros de valor aceitam igualdade tipada na unidade declarada e existência. A agregação usa medidas declaradas na ocorrência, agrupa por conjunto, nome e grandeza e converte unidades compatíveis. Quantidade ausente fica fora da soma e aparece na cobertura. Atributos geométricos derivados, como dimensões da malha, ficam no Inspetor. [IfcElementQuantity](https://ifc43-docs.standards.buildingsmart.org/lexical/IfcElementQuantity.htm)

## Geometria, origem e perdas

Web-ifc monta placements e devolve transformações em metros, com eixo Y para cima. O adaptador conserva a unidade original e registra a transformação fonte → modelo e a origem removida em modelos distantes. Os limites de cada ocorrência vêm dos vértices transformados quando existe rotação. Tomar a caixa local como volume antes de girar superestimaria esses limites. A validação comparou 85 envelopes à referência independente, com tolerância de 2 mm. Dados CRS, Map Conversion, escala e TrueNorth ficam acessíveis como declaração. A aplicação automática de CRS e a federação futura exigem compatibilizar referências entre modelos. [IfcMapConversion](https://ifc43-docs.standards.buildingsmart.org/lexical/IfcMapConversion.htm)

| Recurso | Estado |
|---|---|
| IFC2x3 TC1 e IFC4 ADD2 TC1 | Funcionais nos casos verificados. No IFC2x3 de arquitetura, as duas geometrias IfcSpace exigiram leitura explícita pelo tipo. |
| IFC4.3 ADD2 | Experimental. Confirmado em uma ponte de certificação, com 48 entidades visuais. Infraestrutura, alinhamentos e placements especiais exigem corpus adicional. |
| Extrusão, sólidos e tesselação | Usam as malhas fornecidas pelo kernel. Sem retesselação IFC própria ou equivalência CAD exata. |
| Body, Axis, Box, FootPrint | O adaptador conserva os identificadores declarados. Quando existe Body, itens auxiliares diretamente identificáveis ficam fora da malha principal. |
| Aberturas e preenchimentos | Relações preservadas. A abertura continua inspecionável e o volume do vazio fica fora da cena. O caso oficial de parede com janela foi comparado após tesselação. |
| Geometria reutilizada | A ocorrência retém transformação e identidade. O buffer é compartilhado quando o parser fornece o mesmo identificador geométrico. |
| Materiais e estilos | Associações e estruturas de materiais por tipo e ocorrência quando acessíveis. Cor e opacidade do estilo gráfico seguem o parser. Misturas, texturas IFC e render PBR avançado exigem validação adicional. |
| Espaços | Ficam ocultos por padrão. Podem ser exibidos com transparência quando existe geometria. |
| Dados avançados | Propriedades complexas e campos estruturados têm cobertura parcial. Systems View completo, busca numérica com conversão de unidade e comparação semântica abrangente ficam pendentes. |

## Orçamentos e distribuição

O limite de fonte é 100 MiB. A extração verifica até 600 mil linhas STEP, 150 mil entidades, 360 mil relações, 180 mil propriedades ou ocorrências gráficas e os limites compartilhados de buffers e triângulos. Distribuição encerra Worker em erro, deadline ou cancelamento. O kernel pode alocar antes dessas verificações. Cada Worker recebe a fonte transferida, abre uma vez e libera o modelo no fim. As estimativas de geometria e metadados excluem memória interna do navegador, driver e picos do kernel.

Os seis schemas internos de documentos GeoGen são compilados com Ajv standalone antes do build. A validação de manifesto usa os mesmos schemas e opções. A organização versionada dos assets prepara cache de shell e de Workers. A aplicação pode ser servida por uma origem local e o novo Worker ainda depende de conseguir carregar o seu runtime. Recarga fria offline e Android WebView aguardam a etapa de plataforma. [Ajv standalone](https://ajv.js.org/standalone.html)


## Evolução da camada semântica

A [IFC Knowledge Engine](../IFC_KNOWLEDGE_ENGINE.md) amplia as relações, a proveniência e o consumo de ModelData pelo workspace BIM. Os limites e os resultados históricos deste documento se referem à V0.12.
