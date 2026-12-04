# Decisões de arquitetura da V0.10

## ADR-0101 · Adaptadores e continuidade do GeoGen

**Contexto.** O GLB tem dois caminhos auditados, genérico e com manifesto, e as ferramentas existentes consomem `ViewerSceneGraph` junto à cena. Recriar renderização ou converter todos os formatos ao schema GeoGen colocaria em risco transforms, instâncias, identificação e dados CAD.

**Decisão.** Colocar registro e contratos de importação em `src/lib/akg`, e o adaptador de produção em `src/lib/geogen/importers`. Reutilizar o parser e o caminho completo do manifesto. Entregar `ModelData` independente do Three.js junto ao pacote existente, com posse comum dos recursos. Separar identificação por escopo e referência de origem. Guardar as geometrias e texturas no renderer e referenciá-las por descritores em vez de copiar buffers.

**Alternativas.** Manter ramificações por extensão no React dificultaria adicionar formatos. Substituir a cena e todos os stores de uma só vez eliminaria o caminho de migração. Converter tudo para GLB perderia semântica que nem sempre tem geometria.

**Consequências.** A UI usa a projeção antiga onde depende de operações GeoGen. Relações tipadas e vínculos muitos-para-muitos podem ser testados sem WebGL. O modelo por sessão recebe ID próprio. Cadastros persistentes e cache definirão o ID durável. Custos de descritores e commits de atualização do estado são mensuráveis. Versões futuras podem substituir a ponte para ferramentas quando dois adaptadores estiverem funcionais.

**Reavaliar** quando 3DM e IFC exigirem reutilização da seleção e árvore por entidades. Medir se a dupla projeção domina o custo de importação antes de eliminá-la.

## ADR-0102 · IFC como fonte semântica

**Contexto.** IFC é obrigatório na V1.0 e exige entidades sem objetos renderizáveis, classes, psets, Qtos e relações. Geometrias podem ser compartilhadas e um produto pode ter várias representações.

**Decisão.** Planejar a V0.12 com `web-ifc` em Worker e o renderer já usado pelo viewer. Comparar Fragments como representação otimizada. Selecionar componentes de alto nível somente quando um ensaio demonstrar benefício. Manter schema e dados originais, fonte da quantidade por valor, `GlobalId` persistente e Express ID restrito ao arquivo.

**Alternativas e riscos.** Fragments oferece Worker e otimizações, mas introduz formato, dependências e decisões de renderização que precisam passar pelos mesmos testes de picking, memória e precisão. Um conversor externo facilita processamento pesado, mas traz distribuição nativa ou operacional e altera o fluxo local. Parsing direto exige implementar e verificar mapeamento semântico, coordenação e descarte.

**Consequências e revisão.** A POC IFC4 valida a forma dos contratos, sem validar a cobertura de outros schemas. Reavaliar após medir IFC2x3, IFC4, IFC4.3, georreferenciamento e rodar no WebView com orçamentos de memória. [Matriz e fontes](INTEROPERABILITY.md)

## ADR-0103 · Orçamento gráfico e build compartilhado

**Contexto.** A V0.9 já desenha sob demanda e reutiliza recursos. Tablets limitam resolução e memória, e o APK futuro precisa de assets estáticos locais.

**Decisão.** Reutilizar os orçamentos gráficos existentes e acrescentar AUTO com heurística inicial, observação de frames ativos e histerese. Manter a qualidade selecionada distinta da aplicada. Separar limites de decodificação dos controles gráficos. Oferecer exportação estática opcional no mesmo Next.js.

**Alternativas.** Um renderer Android e um monorepo duplicariam manutenção neste estágio. Um Worker integral de renderização e LOD destrutivo colocariam os controles de medição, corte, seleção e documentos em risco. Usar só tamanho do arquivo ou User-Agent não representa custo de renderização.

**Consequências e revisão.** O perfil ECO reduz DPR, sombras e efeitos quando os perfis de exibição permitem. As contagens de buffers e texturas são estimativas. Os limites podem rejeitar um arquivo válido que precise ser dividido ou processado. Navegador ocioso não produz FPS contínuo. Reavaliar os limites após modelos de arquitetura com texturas e medições em tablet físico. [Plataforma e dados](PLATFORM.md)
