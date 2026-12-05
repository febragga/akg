# Motor de colisão do Walk · V0.15.1

## Corpo e coordenadas

O controlador usa uma cápsula rígida vertical em metros do modelo normalizado. Para base `p`, normal CAD vertical unitária `u`, raio `r` e altura total `h`, o segmento central liga `p + r u` a `p + (h − r) u`. Sua extensão é `h − 2r`. A região de colisão inclui os pontos cuja distância ao segmento é menor que `r + margem`. Os olhos ficam em `p + alturaDosOlhos × u`. A orientação da câmera pode mudar sem inclinar a cápsula.

| Parâmetro no preset 1:1 | Valor |
|---|---:|
| Altura total / olhos | 1,80 m / 1,65 m |
| Raio / margem | 0,25 m / 0,009 m |
| Velocidade / gravidade | 1,50 m/s / 9,81 m/s² |
| Altura de degrau / rampa máxima | 0,20 m / 40° |

Os parâmetros são ajustes de navegação. A escala deve ser confirmada. O fator de escala do corpo pode ser ajustado de 0,01 a 2,5. Altura, raio, olhos, margem, degrau, gravidade e inclinação aceitam entradas validadas. Shift multiplica a velocidade por três dentro do teto de 18 m/s. A velocidade vertical de queda tem teto de 30 m/s.

## Movimento

A consulta usa a distância mínima segmento-triângulo. Ela testa cruzamento interior, pontos extremos e pares de segmentos das arestas. Para o deslocamento linear `v`, a normal dos pontos mais próximos estabelece um plano separador. Enquanto houver aproximação, o avanço máximo conservador é a folga dividida pela projeção de `v` nessa normal. Cada triângulo usa até 24 iterações. O esgotamento retorna um limite conservador. A tolerância absoluta é de 0,1 µm no espaço de consulta. A aproximação numérica pode bloquear mais cedo em contato degenerado. [Avanço conservador em colisão convexa](https://mujoco.readthedocs.io/en/stable/computation/speculative.html)

O controlador avança até o primeiro contato, projeta o restante do movimento e resolve até cinco contatos por passo. A resposta separa a normal de contato da normal geométrica, usada para classificar apoio. Em subida, um contato com superfície íngreme é tratado como barreira horizontal. Em queda, a resposta pode deslizar pela inclinação. O passo fixo é de 1/120 s, com até oito passos por atualização. Páginas em segundo plano e perda de foco limpam comandos e acumulador.

O degrau exige varredura livre para cima e pela faixa horizontal, seguida por uma sonda de piso. A aceitação exige altura compatível, apoio navegável e cápsula sem interseção. Tetos, vergas e paredes continuam sendo testados na elevação. A descida usa uma sonda limitada. A gravidade assume sem apoio em representação completa. Em representação parcial, a perda de chão residente suspende o movimento e conserva a posição segura. A correção de spawn se limita ao entorno imediato do ponto candidato.

## Escopo

A solução é cinemática, de translação contínua conservadora contra as superfícies da representação. A câmera acompanha a altura resolvida sem interpolação suplementar em degraus. A execução preserva Free Walk e as vistas existentes. A apresentação reproduz poses salvas sem física, de modo que uma interpolação de apresentação pode cruzar geometria.

[Consultas espaciais](SPATIAL_QUERY_ENGINE.md) · [Uso e homologação](WALK_NAVIGATION.md)
