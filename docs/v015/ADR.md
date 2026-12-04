# Decisões da V0.15.0

## Consulta por ocorrência na representação ativa

O renderer aplica as máscaras da vista e fornece os drawables originais, inclusive quando o batch está renderizando a ocorrência. O núcleo usa bounds de geometria, planos derivados da matriz de projeção e clipping de primitivas. A caixa trabalha com a geometria carregada e oclusa, incluindo elementos interceptados sem vértice dentro da região. A decisão se aplica ao conjunto de drawables de cada componente. Elementos indisponíveis, ocultos, filtrados, isolados para fora, fantasmas de montagem ou totalmente recortados ficam fora da consulta. Selecionar e inverter nesta vista usam o frustum inteiro e a mesma máscara.

Uma alternativa era o buffer de IDs da GPU. Ele serviria a Visible Only, com custo de um passe e readback e regras adicionais para transparência e multiview. Outra era selecionar por bounds apenas, que gera falsos positivos em curvas e malhas diagonais. A solução atual oferece Through Selection com confirmação CPU. Visible Only, com teste explícito de oclusão, fica para etapa posterior. O renderer V0.14 mantém seus batches. Instancing nativo de GLB sem IDs publicados continua com a granularidade de componente do importador.

## Integração e precisão

A modalidade da inspeção permanece no store existente. O estado transitório de retângulo, parâmetros de precisão, referências e resultados da sessão reside em um store complementar. Pointer Events e teclado chamam os mesmos comandos. Coordenadas do retângulo são normalizadas por viewport. A prévia de arraste é barata e a consulta se dá ao solicitar candidatos ou confirmar. Picking e snapping seguem a frequência do frame. Reaproveitamos raycast, bounds por geometria, estado do renderer e máscaras. Um BVH por geometria poderá acelerar malhas densas se os perfis justificarem o custo de memória e invalidação. A seleção usa primitivas da representação estática carregada, com transforms atuais. Deformações GPU, espessuras em pixels, materiais transparentes e preenchimento artificial de cortes ficam fora da consulta.

A precisão é calculada em espaço mundial com metros internos. A perpendicular usa projeção vetorial e limites finitos. Curvas Rhino discretizadas e linhas representadas têm proveniência explícita. A nova medição usa as referências efetivamente representadas, incluindo faces trianguladas. A folga exige até 1° entre normais alinhadas ou opostas, área projetada comum e variação de até 0,05 mm. A formulação evita tolerar cruzamento de planos dentro da área comum. O valor representa distância normal na região sobreposta. Ângulo segmento–segmento usa as direções armazenadas de 0° a 180°. Ângulo face–face usa o menor ângulo entre planos, de 0° a 90°. A distância de ponto à superfície vale para a face triangulada selecionada e retida pelo corte. A busca de superfície contínua por componente e suporte analítico NURBS permanecem em aberto.

Os resultados novos são instantâneos da pose visível e vivem na sessão. A V1 de inspeção continua responsável por medidas com âncoras persistentes, exportação e capturas técnicas. Nenhum schema persistido recebeu novos tipos. Interseções analíticas, centros, alinhamento por eixo e SmartTrack integral ficam adiados. O primeiro ponto já fornece referência à perpendicular e à guia temporária.

## Knowledge na V0.15.2

`knowledge.ts` expressa escopo de modelo/revisão, propriedades tipadas, unidades, classificação, atribuição em lote e a distinção entre fonte, derivação e usuário. Uma futura camada persistente do usuário será um documento separado, com versão e identidade de projeto. O arquivo original e o cache reconstruível permanecem fontes distintas. A reconciliação entre revisões deverá usar IDs estáveis e pedir resolução para ocorrências removidas ou ambíguas.
