# Consultas espaciais do Walk · V0.15.1

A V0.15.0 já usa raycasting, seleção por ocorrência, bounds e lotes de instâncias. O caminho de colisão enumera os drawables originais que o renderer reconhece como residentes e visíveis, incluindo meshes representados por lotes. O cache e o pacote local fornecem a mesma representação reconstruída. A estrutura de colisão é transitória.

## Índice em dois níveis

Um BVH de triângulos locais por `BufferGeometry` compartilha buffers e ordenação entre ocorrências. Um segundo BVH organiza os envelopes das ocorrências em coordenadas mundiais. Cada ocorrência guarda ID, índice de instância quando aplicável, matriz mundial e inversa. A consulta converte o envelope de busca para um envelope local conservador. Cada candidato é testado após transformar seus três vértices ao espaço mundial. Assim, o corpo permanece isotrópico mesmo em ocorrência espelhada ou com escala não uniforme.

As folhas agrupam até oito índices. Os nós usam partição espacial pelo maior eixo com corte por quantidade quando necessário. O núcleo oferece `nearby`, `triangles`, `raycast`, `closestSurface`, overlap, sweep e sonda de piso. O renderer continua responsável pelo picking e clipping visuais. A criação de índice evita cópia de vértices ou GPU e cede o controle em lotes antes de publicar o resultado. Em sessão normal, a construção trabalha na thread do navegador com cancelamento. Worker fica como opção para cenas de maior custo, onde a transferência precisa ser medida.

| Orçamento explícito | Limite |
|---|---:|
| Triângulos únicos preparados | 500.000 |
| Ocorrências preparadas | 100.000 |
| Triângulos candidatos em uma consulta | 48.000 |

O alerta de orçamento libera o modo Livre. A memória inclui ordem de índices, nós e duas matrizes por ocorrência. As estatísticas separam a ordem em bytes e relatam a quantidade de nós, ocorrências e geometrias. A estimativa de objetos JavaScript não corresponde à memória do driver.

## Política de colisão

- Usa malhas físicas residentes e visíveis segundo ocultação, isolamento e filtros ativos. Paredes e aberturas usam sua triangulação. Os envelopes apenas descartam candidatos.
- Superfícies transparentes permanecem sólidas. A aparência e os modos de exibição não classificam portas, vidros nem vãos.
- Linhas, pontos, textos de overlay, luzes e câmeras ficam fora do índice. Textos convertidos em malha seguem a política genérica de malha. IFC exclui espaços, aberturas, elementos virtuais, zonas espaciais, anotações, grids e pontos IFC de conexão de distribuição.
- Cortes visuais deixam a colisão da parede ativa. Tampas artificiais do renderer ficam fora do índice.
- O modo Grounded é limitado aos workspaces de navegação, inspeção e BIM. Alterações de máscaras ou workspace invalidam a estrutura. A troca de modelo ou região encerra a sessão e libera o índice. Deformações skinned ou morph ativo da representação visível impedem ativação.
- Em partições sem fronteira espacial confiável, o HUD indica dados incompletos. A perda de apoio residente bloqueia o progresso nessas representações. As regiões ausentes não acrescentam obstáculos artificiais.

A integração usa as dependências já presentes. [Contrato das instâncias no Three.js](https://threejs.org/docs/#InstancedMesh)
