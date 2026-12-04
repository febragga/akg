# Decisão de arquitetura · Importador SketchUp

O arquivo SKP entra pelo registro do AKG. O aplicativo valida o cabeçalho, abre um Worker JavaScript servido pela própria origem e transfere a fonte em memória. O Worker valida o contêiner, calcula SHA-256 quando Web Crypto está disponível e extrai estruturas OpenSKP para um documento intermediário tipado. A thread principal decodifica as imagens embutidas e constrói a projeção no renderer Three.js existente. O arquivo original permanece local.

## Escolha do leitor

| Alternativa | Resultado |
|---|---|
| OpenSKP 1.8.0 (MIT) | Cobre clássico e VFF no pacote JavaScript. O modelo bruto expõe contornos, tags, componentes, materiais por lado e câmeras. A cobertura é experimental. |
| Saída GLB direta do OpenSKP | Útil para visualização. A interface pública entrega outro nível de detalhe e exigiria reconciliar malhas com faces, ocorrências, arestas e atributos após uma segunda leitura. |
| SketchUp C SDK / Ruby API | Referências para o leitor independente e para uma possível ferramenta desktop. A API nativa e o aplicativo têm condições próprias de distribuição e execução. |
| Conversão em serviço ou CLI proprietária | Exigiria plataforma separada, autorização de transferência e outra fronteira de privacidade. |
| Parser próprio | O formato binário e suas famílias demandariam manutenção e um corpus significativamente maior. |

O SDK oficial documenta a transição para a família versionless no SketchUp 2021. O byte de versão gravado pelo aplicativo pode ser posterior à opção de formato de salvamento. [API de versão](https://extensions.sketchup.com/developers/sketchup_c_api/sketchup/model__version_8h.html) · [OpenSKP 1.8.0](https://www.npmjs.com/package/openskp/v/1.8.0)

## Implementação

- `extract.ts` valida limites, decodifica uma vez, reúne coarestas, triangula contornos com Earcut e confere orientação e área. A linha de origem fica em `LineSegments`. O modo Aramado exibe a linha de origem.
- `scene.ts` compartilha posições, normais, índices e UVs por lote da definição. Os materiais usam os lados frontais e posteriores de Three.js. Uma ocorrência tem seu próprio grupo, matriz e chave de seleção. A duplicação de nós para renderização permanece mensurável.
- `import.ts` fecha o Worker por resposta, erro, tempo limite ou cancelamento. A aplicação compara o número da solicitação antes de ativar a cena. Imagens decodificadas, texturas, materiais e geometrias têm descarte explícito.
- O renderer opera em metros com Y para cima. A fonte registra Z para cima, polegada interna e origem. A unidade de apresentação é consultada separadamente. O pivô local de cada lote e o recentramento acima de 1 km reduzem erros de Float32. As coordenadas de origem continuam recuperáveis pela transformação publicada.
- Definições, ocorrências, tags e faces com ID persistente ou atributos entram como entidades escopadas. Relações de composição, tag e ocorrência preservam o contexto. GUIDs disponibilizados pelo leitor ficam separados de IDs de arquivo. A estabilidade entre revisões permanece por validar.

## Limites e estados

| Recurso | Limite por abertura |
|---|---:|
| Fonte | 100 MiB |
| Conteúdo expandido declarado do ZIP | 256 MiB |
| Entrada ZIP / razão de expansão declarada | 160 MiB por entrada / 1.000× para entradas acima de 1 MiB |
| Tabelas / entidades brutas | 50.000 registros de tabelas / 450.000 entidades brutas |
| Instâncias / profundidade | 100.000 / 32 níveis |
| Triângulos expandidos, limite conservador para dois lados | 24 milhões |
| Buffers geométricos / metadados serializados | 160 MiB / 24 MiB |
| Texturas comprimidas | 32 MiB no total e 16 MiB por imagem |
| Texturas em pixels | 64 Mi pixels no total, dimensão máxima de 8.192 px |
| Estimativa combinada, cena atual e entrada | 256 MiB em buffers geométricos e texturas |
| Tempo do Worker | 120 s |

Os limites do contêiner usam informações declaradas e a extração aplica limites próprios. O heap total do navegador, o pico do parser e outras alocações do driver variam. O leitor é carregado como código local fixado pelo lockfile. A entrada é tratada como dados. Imagens exigem cabeçalho e dimensões compatíveis. Os atributos são texto e valores passivos, inclusive Dynamic Components. A saída de diagnóstico contém dados da fonte e só é baixada por ação explícita. Um SKP com perdas identificadas recebe estado parcial dentro do suporte experimental. Violações de limites e erros fatais ficam visíveis no fluxo de abertura.

## Cobertura arquitetônica

| Recurso | Resultado nesta versão |
|---|---|
| Faces planas, côncavas e com furos | Triangulação, lados e unidades verificados em fixtures. Contorno inválido ou degenerado gera perda diagnosticada. |
| Linhas e arestas | Arestas originais separadas das diagonais. Ocultação e flags soft/smooth mapeadas pelo leitor. Curvas ficam em segmentos. |
| Grupos, componentes e tags | Definições, ocorrências, visibilidade e materiais herdados. Pastas de tags e bloqueios de origem ainda carecem de verificação. |
| Materiais e UV | Cores, opacidade, lados distintos, imagens PNG/JPEG/WebP reconhecidas. Projeção planar e UV fornecido pelo leitor. Colorização, UVQ projetivo e vegetação complexa têm cobertura parcial. |
| Cenas | Câmeras perspective/parallel e estado de tags quando informado pelo leitor. Visibilidade individual capturada, cortes, estilo, sombras e estados dependentes de cena seguem pendentes. |
| Metadados e quantitativos | Dicionários passivos, material de origem, dimensões visuais e contagens. Área geométrica por ocorrência e faces próprias sob transformação uniforme. Quantidades BIM e volume não são inferidos. |
| Revisão e fabricação | Comparação SKP indisponível enquanto a identidade entre revisões carece de prova. Contrato de fabricação e montagem permanece no pacote GeoGen. |
| Auxiliares | Guias, anotações, dimensões, imagens e cortes nativos têm cobertura parcial. Os diagnósticos registram recursos identificados sem representação garantida. |

Consulte a matriz de versões e os testes no [relatório técnico](TECHNICAL_REPORT.md).
