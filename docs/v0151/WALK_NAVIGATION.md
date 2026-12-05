# AKG Walk

**Walk livre** na barra de navegação começa na pose da câmera ativa. Em **Posição e ajustes**, é possível escolher uma vista salva ou importada ou indicar um ponto na geometria. Quando se escolhe um ponto, a altura dos olhos é aplicada ao longo do eixo CAD +Z, correspondente ao +Y da representação normalizada.

| Entrada | Operação |
|---|---|
| W A S D | Avançar, recuar ou deslocar lateralmente |
| Q E | Descer e subir |
| Shift | Aumentar a velocidade |
| Arraste no canvas | Olhar ao redor com mouse, toque ou caneta |
| Capturar cursor | Pedir Pointer Lock em navegadores com suporte |
| Botões direcionais | Mover por toque, mouse ou teclado |
| Escape ou Restaurar vista anterior | Encerrar e restaurar. Com Pointer Lock, Escape primeiro libera o cursor do navegador. |

Os ajustes incluem velocidade, sensibilidade, campo de visão e altura no ponto inicial. Os padrões são proporcionais à envolvente carregada. Em modelo com unidades conhecidas, a ação de escala arquitetônica 1:1 aplica 1,65 m de altura e 1,5 m/s. Use-a para fontes cuja escala arquitetônica esteja confirmada. A câmera pode continuar onde o usuário parou. **Salvar vista e sair** registra a pose entre as vistas locais, disponível para adicionar em Apresentar.

Walk livre usa deslocamento sem física. Em representações parciais, o painel identifica a ausência de dados e mantém a ação de retorno. Grounded Walk e colisão ficam em pesquisa. Um índice espacial ou BVH poderia limitar consultas a superfícies e volumes próximos da câmera. A validação precisa verificar piso inclinado, degraus, aberturas, instâncias, máscaras e regiões não carregadas.
