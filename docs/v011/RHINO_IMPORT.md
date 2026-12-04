# Importação Rhino 3DM

## ADR — openNURBS direto no Worker

O adaptador usa `rhino3dm` 8.32.1 com o mesmo Three.js 0.187.0 e React Three Fiber 9.8.2 do viewer. Foi fixada a versão já executada na prova da V0.10 e usada pelo addon Three.js instalado. A versão 8.35.0 estava publicada. A primeira integração ficou na versão com baseline conhecida e WASM32. O addon `Rhino3dmLoader` foi comparado para compreender o comportamento de malhas armazenadas, curvas e instâncias. A chamada direta permite capturar GUIDs, relações e metadados em uma passagem. A leitura de layouts ainda exige um contrato próprio. [McNeel JavaScript e WASM](https://github.com/mcneel/rhino3dm/blob/8.x/docs/javascript/RHINO3DM.JS.md) · [Three.js Rhino3dmLoader](https://threejs.org/docs/pages/Rhino3dmLoader.html)

A licença MIT é entregue ao lado dos dois assets extraídos do pacote fixado pelo lockfile. O build copia os assets WASM32 para um caminho versionado e transpila Worker, tipos de transferência e utilitário de imagem. Os arquivos gerados ficam no diretório de distribuição e fora do Git. O pacote completo npm inclui outros wrappers e WASM64. A implementação reserva URLs da mesma origem e inicia o adaptador por importação dinâmica apenas quando o registro recebe 3DM. [Licença original 8.32.1](../../geogenviewer/third-party/rhino3dm-LICENSE.txt)

```mermaid
flowchart LR
  F[Arquivo local] --> I[Registro AKG]
  I --> W[Worker 3DM]
  W --> P[OpenNURBS WASM32]
  P --> T[Tabelas e buffers transferíveis]
  T --> A[Adaptador semântico e projeção de cena]
  A --> V[Viewer Three.js e ferramentas]
  A --> D[Diagnóstico e capabilities]
```

O adaptador valida bytes e assinatura antes de transferir uma vez o buffer ao Worker. Há fases de validação, WASM, parsing, extração e normalização. A duração destas fases é medida, e o andamento de uma etapa sem contador fica indeterminado. Existe um Worker por importação. Cancelamento, timeout de 120 segundos, erro de mensagem e entrega final encerram a instância. O Worker libera handles ao percorrer tabelas e preserva apenas descritores e buffers transferíveis. A cena possui descarte idempotente de materiais, texturas, bitmaps e geometrias. A sessão ativa só troca após a nova cena concluir a normalização.

## Modelo e ferramentas

O pacote legado recebe componentes, layers e grupos a partir do mesmo resultado. Camadas e grupos são entidades com relações próprias. Definições e membros que existem apenas no bloco continuam acessíveis na semântica. Ocorrências recebem o caminho de GUIDs e mantêm a transformação de cada referência aninhada. A geometria de uma definição só aparece por suas ocorrências. Materiais e buffers são compartilhados. Matriz de bloco espelhada permanece com orientação invertida. O batching do renderer pode manter no caminho normal instâncias com material translúcido, escala espelhada ou outros casos incompatíveis com seus lotes.

A unidade Rhino é lida e registrada com o eixo Z original. A matriz fonte → modelo aplica conversão a metros e Y para cima e registra a origem usada. A geometria local é recentrada antes de ir para `Float32Array` e o pivot preserva sua posição. A cena usa origem visual deslocada em coordenadas distantes. Unidades desconhecidas ainda permitem inspeção visual com aviso e restringem ferramentas métricas. A referência de coordenadas no projeto é preservada para recuperar a posição original. CRS geodésico/linhas geográficas de plugin aguardam validação própria.

Visibilidade, busca, seleção, inspeção, cortes e medidas reaproveitam os recursos do viewer. User Text do objeto e da geometria são conjuntos distintos na semântica. A seção de propriedades agrupa o texto geométrico por origem, e o diagnóstico mostra o User Text do documento. O parser preserva nomes, atributos de cadastro e GUIDs. Um texto de usuário com nome “Volume” permanece texto declarado. Vistas importadas são opções de leitura separadas das vistas editáveis salvas no AKG. Elas preservam posição, target, vetor up, projeção e enquadramento disponível. O frustum assimétrico e os viewports de layout exigem trabalho específico.

Montagem, catálogo, documentação e cenários de fabricação ficam indisponíveis para 3DM genérico. A comparação atual exige associação manual entre revisões de arquivo distintas. Reusa IDs estáveis e ocorrências de malha compatíveis. Curvas e objetos sem malha permanecem fora do diff geométrico de revisão. Quantidades verificáveis nesta versão são contagens e medidas derivadas da representação, sem volume NURBS exato.

## Matriz de compatibilidade e perdas

| Recurso | Estado | Comportamento |
|---|---|---|
| Mesh e quads | Implementado e validado | Vértices, winding, triângulos, normais, UV e cor por vértice quando presentes. Faces inválidas são eliminadas com diagnóstico. |
| Brep com cache | Validado em arquivos RhinoCommon 7/8 | Lê malha Render por face. Uma parte incompleta marca compatibilidade parcial. |
| Brep sem cache | Parcial | Preserva GUID, classe, atributos, layer e User Text sem proxy visual. |
| Extrusion | Parcial | Usa a malha Render quando presente; sem ela preserva o objeto. Conversão para Brep e retesselação exigem validação própria. |
| Line e Polyline | Implementadas | Representação linear. A polilinha usa seus vértices originais quando a API devolve a representação. Caso contrário, aplica amostragem com limite. |
| Arc, PolyCurve e NURBS | Aproximadas | Amostragem com teste adaptativo de corda, tolerância do documento, até 8.192 pontos e limites por segmento. Preserva a classe. |
| Point e PointCloud | Implementados parcialmente | Leitura quando a versão expõe a representação e cabe no orçamento. A medição atual usa interseções de malha. |
| SubD | Experimental, com caso RhinoCommon validado | Exibe a rede de controle em arquivos testados e registra aproximação. Sem rede acessível, preserva o objeto sem visual. A superfície limite SubD demanda outro método. |
| Blocos, reflexões e escala não uniforme | Implementados | Definições e membros, transformações, ocorrências com IDs distintos e recursos compartilhados. Ciclos e profundidade excessiva são recusados. |
| Materiais e cor | Parcial | Cor, transparência, origem por objeto/layer/bloco e parâmetros simples PBR. Atribuições por face, shaders, luzes e render completo do Rhino têm cobertura futura. |
| Texturas | Parcial, PNG RhinoCommon validado no Chrome | Textura bitmap difusa embutida em PNG, JPEG ou WebP quando acessível. Limites de bytes/pixels e inspeção do cabeçalho antes da decodificação. Caminhos externos só geram aviso. |
| Layers, sublayers e grupos | Implementados | Hierarquia de layers, visibilidade, cor, índices e vínculos e grupos sobrepostos. Não duplica a geometria em grupos. |
| Anotações, layout e proxies de plugin | Parcial | Identidade e metadados quando o openNURBS expõe o objeto. Classes desconhecidas aparecem no diagnóstico. |
| VisualARQ | Pendente de corpus autorizado | Representações já disponibilizadas em classes compatíveis podem ser exibidas. Semântica paramétrica e dados proprietários exigem amostra e análise. IFC é caminho complementar planejado. |
| Named Views | Perspectiva validada com RhinoCommon e Chrome | Leitura, normalização e aplicação. A API expõe também projeção paralela. Frustum assimétrico e layouts têm cobertura futura. |

Se uma Brep vier sem cache, a ação indicada é salvar uma cópia no Rhino com malhas de renderização ou exportar por GeoGenExporter. O gerador RhinoCommon mostra como anexar malhas a faces e escrever uma cópia em documento headless. Generalizar esse procedimento a modelos de produção requer verificar trims, aberturas, parâmetros de tesselação e manter GUIDs durante a recriação. Rhino.Compute permanece alternativa futura sujeita a licenciamento e consentimento de envio. [RhinoCommon Mesh.CreateFromBrep](https://developer.rhino3d.com/api/rhinocommon/type/rhino.geometry.mesh/)

## Limites e prontidão de distribuição

Source de 100 MiB. A extração verifica tabelas com até 50 mil entradas, 100 mil ocorrências, profundidade 24, buffers e triângulos pelos limites do registro. Cada textura embutida tem limite de 16 MiB codificados, 32 MiB acumulados e limites de pixels globais. A pré-validação protege as etapas conhecidas após o parser. O arquivo ainda pode induzir alocações internas ao abrir o contêiner. O Worker é descartável e contém o travamento da sessão. As estimativas de GPU são aproximadas e ECO altera apenas renderização.

A política de distribuição deve permitir Workers da própria origem e compilação WebAssembly. Os assets são arquivos estáticos com MIME correto para JS e WASM. A V0.11 cabe no build padrão e em `out/`. Uma página já carregada precisa acessar os assets da mesma origem para iniciar um novo Worker. O Chrome bloqueou essa carga ao simular rede totalmente desligada, inclusive após uma primeira importação. A distribuição por servidor local funciona sem tráfego externo. Carregamento frio e persistência no navegador entram no trabalho de PWA. Android WebView aguarda teste.

A V0.12 pode usar os mesmos padrões de transferência, origem, GUIDs escopados, entidades sem geometria, recursos compartilhados e relações de ocorrência. Psets/quantidades e hierarquia espacial vêm do IFC, e a ponte para o viewer deve tratar representações e proveniência explicitamente.
