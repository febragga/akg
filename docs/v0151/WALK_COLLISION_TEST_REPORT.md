# Validação do Grounded Walk · V0.15.1

**Base visual** `f9e5dc7` · **Branch** `feat/v0.15.1-spatial-navigation-collision`

## Geometria e movimento

| Ensaio sintético independente | Resultado |
|---|---|
| Varredura linear de 100 m contra parede de 2 mm | Contato na posição esperada descontando raio e margem |
| Colisão diagonal e canto interno | Deslizamento com ponto final idêntico em 30, 60 e 120 Hz |
| Canto externo | A cápsula contornou a extremidade e retomou avanço |
| Frame atrasado de 30 s | Avanço limitado a oito passos de 1/120 s |
| Vãos em uma única malha | Abertura suficiente atravessável, vão estreito e verga baixa bloqueados |
| Rampas em sentidos opostos | Subida e descida da rampa de 26,6°, aceitação no limite de 40° e bloqueio da subida a 50° com winding invertido |
| Escada e patamar | Subida e descida de cinco espelhos de 0,16 m. Degrau de 0,31 m e teto baixo bloqueados |
| Borda em representação completa ou parcial | Queda e recuperação na representação completa. Interrupção no último apoio seguro na parcial |
| Instâncias e coordenadas | Mesma geometria em 100 ocorrências, escala não uniforme, espelho e deslocamento de 10.000.000 m |
| Integridade | Triângulo degenerado sem contato, cancelamento da preparação e entrada sem triângulos rejeitada |

A [fixture visual](fixtures/walk-lab.glb) e suas referências dimensionais são sintéticas. O gerador usa malhas comuns com transforms e materiais para representar piso rebaixado, vidro, pilares, corredor, degraus e rampas. A suíte é `npm run test:v0151-collision`.

## Integração no Chrome

- No GLB de homologação, o personagem bloqueou diante do vidro em Z ≈ 0,279 m, deslizou lateralmente e atravessou a porta de 1,30 m. A altura de repouso do corpo foi de aproximadamente 9 mm acima do piso, correspondente à margem de contato.
- A vista gravada no modo No piso foi adicionada em Apresentar. A troca para Livre e o encerramento restauraram a câmera de entrada. Q/E permaneceram bloqueadas durante Grounded Walk.
- Em tablet escuro emulado, toque curto, movimento com o pad mantido e arraste para orientar a câmera passaram. Em um percurso de ensaio, a posição mudou de Z = 2,20 m para 1,75 m à altura dos olhos de 1,659 m.
- Pointer Lock e liberação via Escape passaram. Perda de foco soltou comandos mantidos. O retorno ao ponto inicial e a troca de modelo em Grounded Walk foram exercitados.
- As fontes sintéticas 3DM, IFC e SKP passaram pela preparação do índice residente no viewer. A validação de percurso com obstáculos identificados usou o GLB. A auditoria axe-core do HUD passou e os smokes registraram zero erros de página.
- Lint e typecheck sem avisos ou erros. Suíte geral 149/149 e suíte de colisão 12/12. Build normal e exportação estática aprovados.
- `test:v0151`, `test:v015`, `test:v014` e `test:v0914` validaram as regressões de interação, cache e fluxos legados. A exportação estática foi servida sob CSP local no smoke.

[Evidência desktop em frente à parede transparente](evidence/walk-collision/01-grounded-desktop.png) · [Travessia da porta](evidence/walk-collision/02-passage-desktop.png) · [Walk em tablet emulado](evidence/walk-collision/03-grounded-tablet.png)

## Desempenho sintético

`npm run benchmark:walk-collision` em Node 22.14.0 no desktop Windows. O percurso de consulta é local e as instâncias extras ficam distribuídas fora da sua vizinhança imediata. Meta de engenharia para esse ensaio, até 2 ms de CPU por atualização Grounded a 60 Hz.

| Cenário | Ocorrências / geometrias / triângulos únicos | Construção | Carga numérica do índice | p95 varredura | p95 atualização Grounded | p95 pose Livre |
|---|---:|---:|---:|---:|---:|---:|
| Walk Lab | 35 / 3 / 16 | 1,79 ms | 12,1 kB | 0,0116 ms | 0,1170 ms | 0,0059 ms |
| 10 mil instâncias adicionais | 10.035 / 4 / 28 | 29,99 ms | 3,34 MB | 0,0175 ms | 0,0852 ms | 0,0041 ms |
| 2 mil geometrias distintas adicionais | 2.035 / 2.003 / 24.016 | 26,36 ms | 1,41 MB | 0,0049 ms | 0,0329 ms | 0,0020 ms |

Cada varredura amostrada consultou uma ocorrência e dez triângulos candidatos. A fase ampla isolada registrou 0,0003–0,0004 ms e a fase estreita 0,0025–0,0043 ms na amostra de diagnóstico. A varredura exaustiva no laboratório teve p95 de 0,1385 ms. A carga numérica é estimada por ordem, bounds, intervalos e matrizes. Ela exclui overhead de objetos JavaScript, buffers de origem e memória GPU. No navegador com SwiftShader, a amostra de intervalo entre quadros ao atravessar a porta foi de 69,2 ms. O p95 Grounded inclui a simulação e o p95 Livre inclui o cálculo da pose. Os tempos ficam sujeitos ao ruído do host e à distribuição de triângulos próximos.

## Limitações de homologação

A rampa e a escada usam superfícies trianguladas conhecidas. Outros desenhos de degrau, mudanças de direção em escada estreita, malhas densas e variados modelos reais pedem ensaio de uso. A captura do navegador usa rasterização por software e dispositivo touch emulado. Pointer Lock depende das permissões da origem e do navegador. Tablet físico, stylus e Android seguem para homologação. Colisão da representação é uma ferramenta de navegação arquitetônica, sem critério normativo embutido.
