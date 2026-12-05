# Decisões da V0.15.1

## Estado editável por identidade de conteúdo

O estado editável tem schema próprio e chave versionada em localStorage. O namespace é independente do IndexedDB do cache e dos registros históricos de inspeção e vistas locais. Escolhemos localStorage para um documento limitado, com gravação síncrona e recuperação via arquivo JSON. IndexedDB seria a evolução para bibliotecas maiores, edição frequente e transações entre abas.

O sidecar transporta o documento editável sem aumentar o tamanho do pacote processado `.akg` ou exigir alteração nos seus leitores. A origem, o cache e as autorias seguem ciclos de vida independentes.

Sem hash de origem a sessão fica com uma identidade temporária e sinaliza a indisponibilidade de armazenamento confiável. Entre revisões de um projeto com ID declarado, o usuário vê referências anteriores e faz a reassociação manual. IDs de geometria reutilizados em revisões diferentes são tratados como correspondência incerta. A V0.15.2 poderá acrescentar evidências dos IDs persistentes e da assinatura geométrica.

## Referências espaciais e pose

Uma referência combina escopo, ponto no modelo normalizado e classificação. Quando associada a um drawable, armazena posição local, caminho determinístico, identidade de ocorrência e índices da geometria de origem. A âncora segue a transformação da ocorrência. As medições registram o resultado da consulta, incluindo as matrizes de captura. O overlay de uma medição depende da disponibilidade e da compatibilidade da pose atual. Preferimos suprimir a linha de um valor histórico quando as matrizes divergem.

O Markup usa o picking e os candidatos de snap do Precision System. A projeção reutiliza o overlay SVG e a composição de PNG da inspeção. Uma interseção ou centro aproximado continua identificado pela classificação de precisão.

## Walk e Apresentar

Walk usa o rig atual com projeção perspectiva, direção vertical CAD e movimentação por tempo. Os Pointer Events e os botões de direção chamam o mesmo cálculo de pose que o teclado. A captura de cursor é opcional e o arraste funciona como alternativa.

Apresentar armazena os parâmetros de câmera, exibição, visibilidade, cortes e IDs de overlay. O playback aplica máscaras transitórias e restaura a câmera e o estado do viewer. O renderer usa os parâmetros da cena sem serializar a geometria. A transição suave reutiliza a interpolação do rig e faz um corte imediato entre projeções ou em movimento reduzido.

## Grounded Walk · extensão da V0.15.1

Escolhemos cápsula cinemática e varredura conservadora contra faces trianguladas, com fase ampla em dois níveis. Um corpo em caixa introduziria dependência de orientação nos vãos. Uma física dinâmica completa ampliaria o estado e o custo de integração. Uma malha de navegação seria apropriada para planejamento de trajetórias posterior, com processamento próprio para degraus e passagens.

A geometria local indexada é compartilhada por identidade de buffer. A distância e as normais são calculadas em coordenadas mundiais, preservando o comportamento de espelhos e escalas não uniformes. O índice é criado sob demanda e descartado ao sair. A simulação usa passos fixos de 1/120 s e a câmera segue o corpo via rig existente. Nenhum estado de simulação é persistido junto das vistas. A política de geometria visível e os limites estão em [Consultas espaciais](SPATIAL_QUERY_ENGINE.md) e [Motor de colisão](COLLISION_ENGINE.md).
