# Decisão de arquitetura · Projetos processados V0.14

## Representação

A versão 1 do manifesto referencia buffers por SHA-256 e registra dimensões, tipo e interpretação em descritores separados. A geometria mantém índices, atributos, stride, ordem, grupos e transformações originais. Materiais, samplers, faces por lado, linhas nativas e associações entre ocorrências e entidades são restaurados no Three.js existente. O snapshot de repouso precede as alterações de visualização, visibilidade e montagem.

Os metadados persistem ModelData, grafo de compatibilidade, proveniência, vistas importadas e campos tipados. IFC mantém uma cópia das tabelas de origem já extraídas para reconstruir o índice existente e resolver propriedades sob demanda. GeoGen guarda o manifesto validado e a ordem de montagem. O modelo IFC continua usando as relações e quantitativos declarados, mesmo quando algumas entidades não têm malha.

| Alternativa | Escolha |
|---|---|
| Buffers compartilhados com manifesto versionado | Adotada para preservar o mapeamento de recursos e ocorrências dos quatro importadores. |
| GLB otimizado com sidecar | Útil em variantes de entrega futuras. A projeção GLB exigiria reconciliar os IDs, linhas nativas e estados por lado do SKP com as ferramentas. |
| Recursos específicos por formato | Mantidos como possibilidade de extensão. Fragments permanece estudo para IFC, com Worker e índices próprios. |

A chave deriva de uma tupla ordenada com hash da fonte e do manifesto GeoGen, versão do adaptador e parser, semântica, representação, coordenadas, política geométrica e política de textura. O contrato da versão fixa tesselação, unidades, CRS e rebasing pelos parâmetros dos importadores atuais. O manifesto preserva a informação de coordenadas efetivamente aplicada. Uma mudança nos parâmetros controláveis deve ganhar uma nova identidade. As variantes compartilham blobs de bytes iguais, mantendo tipo, stride e amostragem em seus descritores.

## Armazenamento e ciclo de vida

IndexedDB guarda manifesto, blobs, referências e uso em uma única transação serializada na origem. O projeto só aparece depois do commit. A validação de hashes ocorre antes da publicação e na leitura de cada recurso utilizado. Contadores mantêm blobs referenciados ao remover outro cache. A remoção age exclusivamente sobre o cache, enquanto vistas e preferências já persistidas seguem pelo mecanismo de estado do viewer. A biblioteca exibe o tamanho estimado pelo navegador quando disponível e mantém um limite próprio para armazenamento. A importação original continua disponível quando a persistência falha.

OPFS foi avaliado como armazenamento binário para um estágio posterior. Vincular arquivos OPFS a um catálogo IndexedDB exigiria um contrato de recuperação em dois armazenamentos. A versão atual publica ambos na mesma transação. Cache Storage é aplicável aos assets da aplicação e fica fora deste contrato. [IndexedDB](https://www.w3.org/TR/IndexedDB/) · [WHATWG File System](https://fs.spec.whatwg.org/)

| Orçamento | Limite adotado |
|---|---:|
| Fonte na importação direta | 100 MiB, conforme o registro existente |
| Recursos armazenados por projeto | 256 MiB |
| Biblioteca local, blobs únicos | 512 MiB |
| Manifesto portátil | 8 MiB |
| Recurso de metadados comprimido | 48 MiB |
| Expansão de metadados | 96 MiB |
| Cena em reabertura, estimativa de CPU / GPU | 192 MiB / 192 MiB |
| Cena em reabertura mais a cena ainda ativa | 256 MiB estimados |
| Imagem, dimensão / total de pixels decodificados | 8.192 px / 64 Mi pixels |

Estes orçamentos separam fonte, armazenamento, expansão semântica, CPU de renderização e estimativa GPU. O custo do heap JS, objetos, temporários de decodificação e driver varia com o navegador. A operação em andamento é cancelável. Se coexistirem dois modelos além do limite, a abertura é recusada e o usuário pode fechar explicitamente a cena antiga. A biblioteca conserva os projetos até remoção explícita ou evicção pelo navegador.

## Pacote e partições

O contêiner experimental `.akg` começa com assinatura e comprimento do manifesto, seguidos dos blobs na ordem declarada. A leitura usa fatias do Blob e não extrai caminhos pelo sistema de arquivos. O manifesto e as referências são limitados e cada recurso utilizado é validado por hash e comprimento. Metadados repetitivos podem usar gzip nativo com teto de expansão; o restante mantém recursos binários independentes. A exportação agrega Blobs e mantém a fonte original fora do pacote. A política de preparação Tablet reduz mapas de cor e emissivos maiores que 2.048 px, preservando a geometria e os demais mapas. Uma variante Tablet só recupera a resolução original a partir da fonte ou do cache de fidelidade original.

As regiões são atribuídas por pavimento/camada para IFC e por centro do envelope no plano XZ para os demais formatos. Cada região referencia IDs, envelopes e recursos existentes. Ao abrir uma região, a hierarquia permanece acessível e a geometria fora dela não é decodificada. Trocar de região reconstrói a cena selecionada e descarta os recursos da anterior. A interface indica estado parcial e restringe as ferramentas que precisam da cena completa. A fila atual aplica o recorte escolhido pelo usuário e sinaliza progresso. Streaming dependente de câmera continua em pesquisa.

## Renderer

O caminho SKP usa os lotes de instâncias já existentes para meshes compatíveis com a mesma geometria e aparência. Materiais por lado e UVs continuam separados. Arestas nativas continuam com sua geometria e seleção próprias. Espelhamento, translucidez, determinados efeitos e transformações incompatíveis seguem pela renderização individual. Seleção e picking convertem o número da instância na ocorrência correspondente. O contêiner portátil permanece independente desse lote de apresentação.

A próxima etapa pode avaliar lotes espaciais mais finos, índices binários, Fragments e texturas dedicadas à GPU. Cada alternativa deve medir paridade nas ferramentas e a diferença entre tempo de preparação, abertura útil e renderização em hardware real.
