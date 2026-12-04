# AKG V0.14 · Relatório técnico

**Data** 04/12/2026

**Estado** Candidata local. A biblioteca e a reabertura funcionam no corpus exercitado. O pacote portátil, as regiões e a variante Tablet são experimentais.

## A. Git e linha de base

A branch `feat/v0.14-optimized-project-engine` partiu do HEAD consolidado V0.13 `7c8e09d`, sobre `cc8193b`, `8b7bdaf` e `0ed9c2f`. A referência local `origin/main` estava em `22616c8`. A árvore começou limpa. A implementação e os testes da candidata estão no commit `ee5268f`.

A linha de base aprovou lint, TypeScript, 106 testes, build normal e smokes de V0.10 a V0.13. Os quatro benchmarks anteriores foram executados. O build estático de base e o ensaio real de renderização usam uma cópia isolada do commit V0.13. Logs em `geogenviewer/test-results/v014/baseline`.

## B. Arquitetura

A representação usa buffers por hash e descritores versionados. O cache preserva metadados IFC e GeoGen, dados parciais de Rhino e SKP, formas, transformações e vínculos de ocorrência. Os descritores de geometria que são projeções determinísticas em IFC e SKP podem ser reconstruídos pelos mesmos recursos e ordenação. O render usa a mesma cena e o mesmo toolkit. As alternativas GLB com sidecar e codecs por formato permanecem disponíveis em outras variantes. [ADR e orçamentos](PROJECT_ENGINE.md)

## C. Cache persistente

**Projetos locais → Preparar projeto** grava uma representação normalizada em IndexedDB. A lista permite abrir sem o parser de origem. Selecionar novamente a fonte e o manifesto correspondentes também pode usar o cache de fidelidade original. A identidade combina fonte, sidecar e versões e políticas do codec. As preferências locais seguem o contrato de origem do viewer.

Publicação, contadores de referência e metadados entram na mesma transação. A integridade do conteúdo é conferida antes da publicação e na leitura. Remover um cache preserva os recursos ainda referenciados. A biblioteca mostra tamanho de cada projeto, total deduplicado e quota estimada quando disponível. Versões incompatíveis, corrupção e limites locais são relatados.

## D. Recursos

As geometrias compartilham os mesmos buffers. O armazenamento separa tipo, stride, offsets, sampler e orientação. As imagens são recodificadas em PNG a partir das imagens disponíveis no viewer. Na variante Tablet, mapas de cor e emissivos acima de 2.048 px são reduzidos, enquanto a geometria e os demais mapas permanecem. A fidelidade em alpha nas transições de cor precisa de mais amostras. Classes especiais como malhas com esqueleto e tipos de textura não cobertos pelo codec ainda podem ser abertas normalmente por seus importadores.

A reabertura considera limites de CPU, GPU, pixels e coexistência com a cena ativa. As ferramentas gráficas e o codec cooperam com descarte explícito. Métricas de buffers e imagens são estimativas de recursos identificados e não representam o total reservado pelo navegador ou pelo driver.

## E. Renderização

Instâncias SKP compatíveis entram no batching compartilhado. A chave de execução mantém geometria, material e lado. Espelhamento, translucidez, wireframe e efeitos incompatíveis usam o caminho de origem. Os casos de seleção usam a correspondência instância → ocorrência. A linha nativa permanece separada dos triângulos. A identidade foi exercitada com picking de uma face posterior e com exclusão de uma ocorrência espelhada do lote.

| Fixture SKP de 10.000 ocorrências | V0.13 | V0.14 |
|---|---:|---:|
| Chamadas WebGL observadas por quadro | 20.001 | 5 |
| Amostras em Chrome/SwiftShader | 12 | 12 |

As duas rodadas usaram o mesmo SKP e o mesmo mecanismo de contagem de WebGL. Os intervalos p50/p95 entre quadros observados foram 236,8/251,0 ms na base e 155,8/181,6 ms na candidata, durante a interação roteirizada. O resultado caracteriza um conjunto compatível de geometrias repetidas. Modelos com transparência, muitos materiais ou arestas ativas podem exigir mais chamadas. A medição não prevê FPS em tablet.

## F. Pacote portátil

A extensão experimental `.akg` guarda uma tabela de faixas e Blobs independentes. A leitura por fatias valida a versão, os tamanhos e os hashes dos recursos utilizados. O pacote atual transporta geometria, semântica e vistas importadas. Exportar não inclui automaticamente o arquivo de origem ou as preferências editáveis do usuário.

O fluxo foi exercitado em contexto de navegador novo, com o pacote SKP produzido na biblioteca. Transferências para outro navegador ou dispositivo preservam os dados processados que o codec suporta. O formato ainda pode mudar antes da homologação.

## G. Partições e progresso

IFC utiliza pavimento/camada quando identificado. Os demais modelos ganham uma divisão experimental por posição no plano. O índice combina envelopes e IDs. A abertura seletiva lê apenas os buffers, materiais e imagens usados pela região, com visualização parcial identificada e ferramentas dependentes da cena completa bloqueadas. Trocar de região reconstrói a seleção e libera os recursos da anterior. O processamento inicial dos metadados ainda inclui o modelo inteiro. Não foi implementado streaming por movimento de câmera.

## H. IFC e Fragments

O ensaio local usa a mesma fonte sintética IFC de 85.735 B e 1.000 ocorrências. Fragments 3.6.1 produziu 44.509 B em p50/p95 de 75,0/117,2 ms. A leitura do esquema comprimido levou 0,44/0,56 ms e encontrou 1.019 IDs locais, 1.009 GUIDs e estrutura espacial. O AKG produziu 112.573 B de cache e preparou a representação em 62,1/76,3 ms após a importação. A leitura do esquema Fragments mede descompressão e acesso a tabelas. A reabertura AKG inclui validação, restauração e reconstrução Three.js. São etapas distintas.

O AKG mantém o índice IFC e seu contrato de propriedades e relações. A adoção de Fragments requer ensaios equivalentes de inicialização, montagem no renderer existente, picking, clipping, quantitativos, georreferenciamento e Android. Por isso, Fragments permanece como experimento isolado. [Experimento reproduzível](../../experiments/ifc/compare_processed_fragments.mjs) · [Arquitetura Fragments](https://docs.thatopen.com/Tutorials/Components/Core/FragmentsManager)

## I. Desempenho

Em Node 22.14 no Windows, Intel Core 7 240H, foram feitas dez rodadas por formato, após aquecimento. A fonte inclui leitura e hash. Cache e pacote fazem validação e restauração sem GPU. A medição de cache usa Blobs em memória. Os tempos da biblioteca em IndexedDB são medidos separadamente no navegador.

| Formato | Original p50/p95 ms | Preparação p50/p95 ms | Cache p50/p95 ms | Pacote p50/p95 ms | Fonte / cache / pacote |
|---|---:|---:|---:|---:|---:|
| GLB | 1,4 / 4,2 | 0,9 / 1,5 | 0,8 / 1,4 | 1,1 / 1,5 | 2.972 / 25.451 / 26.403 B |
| 3DM | 3,3 / 5,3 | 1,3 / 2,4 | 1,2 / 1,9 | 1,2 / 2,4 | 27.518 / 55.902 / 56.966 B |
| IFC, 1.000 ocorrências | 39,5 / 89,2 | 62,1 / 76,3 | 62,4 / 72,8 | 62,3 / 77,7 | 85.735 / 112.573 / 113.437 B |
| SKP, 10.000 ocorrências | 412,6 / 507,4 | 1.347,7 / 1.438,8 | 1.212,0 / 1.410,0 | 1.316,7 / 2.021,3 | 284.072 / 3.015.411 / 3.016.582 B |

A reabertura elimina os pedidos ao parser de origem. No caso pesado SKP, o ganho gráfico não se converteu em ganho de abertura. O custo de expansão, validação, semântica e criação de objetos permaneceu elevado mesmo após compactar metadados e eliminar tabelas duplicadas. A leitura de uma região SKP teve 1.192,1/1.274,4 ms e carregou uma fração da geometria. A meta de reduzir em 50% a reabertura de modelos moderados ou complexos não foi comprovada.

Os smokes de navegador com arquivos pequenos exercitaram preparação, reabertura IndexedDB e primeiro quadro útil, sem pedidos ao parser ao reabrir. Na rodada final do Chrome, fonte/cache até o quadro medido foram 1.754/278 ms em GLB, 495/265 ms em 3DM, 2.680/257 ms em IFC e 387/319 ms em SKP. Os chunks iniciais somaram 2.589.882 bytes decodificados nessa sessão. São amostras de fluxo e não equivalem a percentis ou previsões de hardware. Os dados brutos incluem contadores WebGL e tempos por fase.

## J. Precisão e equivalência

Os testes compararam os buffers, poses de repouso, fronteiras, materiais, IDs escopados, estruturas e vínculos, inclusive após edição de pose antes de preparar. O lado posterior e o espelhamento mantêm correspondência de ocorrência. Comparações de propriedades IFC confirmaram valores booleanos, unidades e volumes declarados. Vistas locais foram reaplicadas após reabertura. GeoGen preservou seu manifesto e sequência de montagem. A representação continua triangulada e conserva a precisão já entregue pelos importadores. A cobertura de texturas de alta resolução, transparências complexas e paridade visual em projetos arquitetônicos extensos permanece limitada.

## K. Plataforma

A biblioteca foi exercitada em Chrome e Edge e em contextos de tamanhos móvel, tablet retrato e tablet paisagem. O teste offline desliga a rede depois de inicializar o viewer e demonstra reabertura de cache com a aplicação já disponível. Recarga fria offline, PWA, tablet físico e Android WebView não foram homologados. O contrato de armazenamento se resume à leitura de recursos identificados, manifesto e publicação, permitindo uma implementação nativa futura.

Para modelos de 100–500 MB, a etapa seguinte precisa de amostras autorizadas, medições de heap, tempo até quadro útil e prova de preparo externo. Os limites de abertura direta atuais permanecem aplicáveis.

## L. Segurança

Validação cobre versões, limites, dados comprimidos, hashes, referências, faixas de índices, dimensões de imagens e hierarquia. O pacote usa dados passivos e um contêiner sem caminhos extraíveis. A biblioteca trabalha na origem local do navegador. Não há serviço de conversão remoto nem alterações de CSP. O build estático mantém os Workers originais confinados às políticas existentes. A auditoria `npm audit --omit=dev` retornou zero alertas nas dependências de produção.

## M. Testes

- `npm run lint`, `npm run typecheck`, 113 testes unitários, build normal e exportação estática. O smoke estático passou sob CSP.
- `test:v014` em Chrome e Edge. Exercita abertura original, preparo, reabertura, pacote em contexto independente, descarregamento por região, conservação de vistas, corrupção com preservação da cena ativa e remoção de cache deduplicado.
- `test:v010`, `test:v011`, `test:v012` e `test:v013` passaram no viewer. Os oráculos `test:rhino-common`, `test:ifc-reference` e `test:sketchup-reference` também passaram.
- `benchmark:v010` a `benchmark:v013` na base. `benchmark:v014` para o codec e `benchmark:v014-render` para a medição WebGL.
- `node experiments/ifc/compare_processed_fragments.mjs` usa as dependências isoladas da V0.12 e a fixture IFC gerada pelo benchmark V0.14.
- Cancelamento é exercitado no codec e nas aberturas legadas. Simulações completas de falta de quota, encerramento do processo durante escrita e concorrência prolongada entre abas ainda carecem de uma suíte dedicada.

## N. Critérios de pronto

| Nº | Estado | Evidência |
|---:|---|---|
| 1 | Validado | Manifesto versionado e ADR. |
| 2 | Validado no corpus | Cache GLB, 3DM, IFC e SKP em navegador real. |
| 3 | Validado | Reaberturas monitoradas sem pedidos ao parser original. |
| 4 | Validado no corpus | Buffers, poses, IDs, propriedades e relações conferidos. |
| 5 | Validado | Chaves incluem fonte, manifesto, política e versão. Falhas são identificadas. |
| 6 | Implementado, validação limitada | Publicação atômica IndexedDB e cancelamento no codec. Encerramento abrupto pendente. |
| 7 | Validado no corpus | Referências entre variantes e remoção seletiva verificadas. |
| 8 | Validado | Preparo, reabertura, exportação, regiões e remoção pela biblioteca. |
| 9 | Parcial | Ferramentas exercitadas em modelos reabertos, com cobertura distinta por formato. |
| 10 | Validado | Medição de chamadas WebGL em SKP com 10.000 ocorrências. |
| 11 | Validado para conjuntos compatíveis | Instanciamento com fallback. |
| 12 | Validado com cobertura limitada | Buffers UV, lados e picking preservados. Detalhes visuais complexos pendentes. |
| 13 | Implementado | Recursos, samplers e descarte. Recodificação PNG e limite de pixels. |
| 14 | Implementado | Orçamentos separados. Sem telemetria de GPU física. |
| 15 | Validado | Benchmarks Node e navegador, com regressões e dados brutos. |
| 16 | Experimental funcional | Exportação e importação em contexto limpo. |
| 17 | Experimental funcional | Leitura de buffers por região, estado parcial e troca explícita. |
| 18 | Pesquisa | Tamanho e acesso a tabelas Fragments medidos. Integração segue fora do renderer. |
| 19 | Validado | Builds padrão e estático. |
| 20 | Validado no corpus | Testes dos quatro formatos mantidos. |
| 21 | Validado no corpus | Manifesto e sequência GeoGen preservados. |
| 22 | Parcial | Cancelamento, integridade, troca de modelo e descarte exercitados. Falhas externas amplas pendentes. |
| 23 | Validado | Scripts e evidências locais. |
| 24 | Documentado | Limites de fonte, preparação, persistência e GPU estimada. |
| 25 | Preparado | Contrato local reutilizável e sem hardware móvel homologado nesta entrega. |

## O. Aceite

Inicie o viewer em `geogenviewer` com `npm run dev`. Abra uma fonte e confira **Exibição → Diagnóstico**. Em **Projetos locais**, selecione **Fidelidade original** ou **Tablet**, prepare o projeto e compare os tamanhos. Feche o modelo e reabra da biblioteca. Verifique as propriedades, uma vista e uma medição conhecida. Em IFC, confira os quantitativos declarados. Em SKP, confira frente e verso e selecione uma ocorrência repetida. Abra uma região e observe o estado parcial. Exporte um pacote e abra-o em outro perfil do navegador a partir de **Projetos locais**. Remova o cache de teste e confira se a vista local permanece após reconstrução.

Para um projeto pesado, use um arquivo autorizado dentro do limite direto. Compare tempos e resíduos com os relatórios do benchmark, feche a cena anterior se o orçamento combinado for atingido e teste as regiões antes de distribuir a variante Tablet. A fixture SKP de 10.000 ocorrências pode ser criada com `npm run benchmark:v014`. Ela serve para instrumentação, não como modelo de desempenho de uma residência real.

## P. Próxima versão

A V0.15 pode fixar anotações em IDs escopados, coordenadas e revisões, com estado editável fora da representação processada. A navegação Walk pode consultar regiões e envelopes antes de introduzir colisão. A apresentação pode encadear as vistas restauradas com estado de visibilidade, filtragem e clipping. O toolkit BIM pode reutilizar o índice IFC e manter propriedades declaradas separadas de medições. Para ampliar escala, vale particionar as tabelas semânticas em recursos pesquisáveis e medir visualização progressiva antes de homologar arquivos maiores ou dispositivos Android.
