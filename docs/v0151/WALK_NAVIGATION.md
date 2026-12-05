# AKG Walk

**Walk livre** na barra de navegação começa na pose da câmera ativa. Em **Posição e ajustes**, é possível escolher uma vista salva ou importada ou indicar um ponto na geometria. Quando se escolhe um ponto, a altura dos olhos é aplicada ao longo do eixo CAD +Z, correspondente ao +Y da representação normalizada.

| Entrada | Operação |
|---|---|
| W A S D | Avançar, recuar ou deslocar lateralmente |
| Q E | Descer e subir no modo Livre |
| G | Alternar após confirmar a escala |
| Shift | Aumentar a velocidade |
| Arraste no canvas | Olhar ao redor com mouse, toque ou caneta |
| Capturar cursor | Pedir Pointer Lock em navegadores com suporte |
| Botões direcionais | Mover por toque, mouse ou teclado |
| Escape ou Restaurar vista anterior | Encerrar e restaurar. Com Pointer Lock, Escape primeiro libera o cursor do navegador. |

Os ajustes incluem velocidade, sensibilidade, campo de visão e altura no ponto inicial. Os padrões são proporcionais à envolvente carregada. Em modelo com unidades conhecidas, a ação de escala arquitetônica 1:1 aplica 1,65 m de altura e 1,5 m/s. Use-a para fontes cuja escala arquitetônica esteja confirmada. A câmera pode continuar onde o usuário parou. **Salvar vista e sair** registra a pose entre as vistas locais, disponível para adicionar em Apresentar.

## Walk no piso

1. Abra uma fonte com piso e elementos físicos. Para reproduzir os testes, use a [fixture Walk Lab](fixtures/walk-lab.glb), gerada com `npm run fixture:walk` em `akg/`.
2. Inicie Walk. Em **Posição e ajustes**, confirme `1:1` se a escala real for conhecida. Para uma maquete, informe o fator correspondente ao tamanho dos obstáculos representados.
3. Selecione **No piso**. O HUD informa a preparação do índice e o estado de contato.
4. Comece da câmera atual, escolha uma vista inicial ou use **Escolher ponto inicial** para indicar o piso. O controlador verifica apoio e espaço para a cápsula. Em caso de posição inválida, escolha outro piso ou use **Recuperar posição**.
5. Mova-se com WASD ou mantenha pressionado o pad tátil. A visão continua livre com arraste ou captura de cursor. Em **Corpo e piso**, ajuste os parâmetros da cápsula, rampa, degrau e gravidade.
6. Use **Livre** para retomar movimento vertical com Q/E. Salve a vista ou encerre com **Restaurar vista anterior**. A vista salva entra em Apresentar pelo seletor **Adicionar vista**.

Na fixture, a faixa de paredes sobre Z = 0 separa três passagens. A porta de 1,30 m fica em X ≈ −2 m. O vão de 0,40 m fica em X ≈ −4,8 m. A passagem em X ≈ 3 m tem verga a 1,50 m. A escada tem cinco espelhos de 0,16 m até o patamar. A rampa navegável sobe de X = 3,6 m a X = 7,6 m no lado Z negativo. As coordenadas acima referem-se ao modelo normalizado. O cubo mostra a orientação CAD.

Os cortes do viewer mantêm as barreiras físicas. Em parciais, o HUD avisa sobre a geometria ausente e o controlador interrompe o movimento ao perder apoio residente. A reprodução Apresentar usa as poses salvas e pode cruzar geometria durante uma interpolação.

[Algoritmo e parâmetros](COLLISION_ENGINE.md) · [Matriz de testes](WALK_COLLISION_TEST_REPORT.md)
