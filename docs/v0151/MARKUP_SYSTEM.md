# AKG Markup

**Anotações** na barra inferior abre o painel. Escolha Ponto, Linha de chamada, Seta ou Revisão e selecione **Posicionar anotação**. Clique ou toque na geometria. Linhas de chamada e setas usam dois pontos e permitem misturar âncoras geométricas e livres. A âncora livre usa a interseção do raio de entrada com o plano perpendicular à câmera que passa pelo alvo, salva em coordenadas de modelo.

Selecione o registro na lista para editar título, descrição, cor ou estado de revisão. A lista permite filtrar, enquadrar, reposicionar, ocultar, exibir e excluir. Escape e **Cancelar posicionamento** descartam o rascunho. Os estados da revisão são Aberto, Em revisão e Resolvido.

O modo de posicionamento usa o picking da viewport e os snaps geométricos configurados em Precisão. Âncoras sobre ocorrências seguem seus transforms atuais. A máscara de visibilidade, o estado de montagem, o recorte e a presença da geometria na região carregada governam o overlay. Quando algum extremo está fora do corte ou da viewport, a anotação de dois pontos é suprimida. A distribuição de etiquetas tenta posições próximas. Símbolos do mesmo tipo com extremos na mesma célula de 6 px compartilham um desenho na viewport, com prioridade para o registro selecionado. Todos os registros seguem disponíveis na lista.

**Exportar estado JSON** e **Importar estado JSON** usam o sidecar editável. **Captura → Anotações no PNG** determina a inclusão das anotações no PNG técnico e na captura da viewport. Marcadores à mão livre, polígonos e regiões de destaque ficam no backlog. Uma marcação 2D futura precisa do vínculo explícito a uma vista. A interoperabilidade BCF poderá mapear referências, comentários e estado de revisão.
