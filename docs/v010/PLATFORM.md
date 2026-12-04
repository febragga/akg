# Plataformas, distribuição e projetos

## Web, PWA e Android

O Next.js App Router gera a home, o viewer e os assets de metadados como rotas estáticas. A entrada do viewer e WebGL rodam no cliente com `dynamic(..., { ssr: false })` para o canvas. O layout server é resolvido no build. A auditoria local não encontrou Server Actions, rotas API, sessão de servidor ou arquivo `vercel.json`. A configuração normal continua compatível com a hospedagem atual. A opção `GEOGEN_STATIC_EXPORT=1` seleciona `output: "export"`, URLs com barra final e imagens sem otimização no servidor. O resultado vai para `out/`. [Exportação estática Next.js](https://nextjs.org/docs/app/guides/static-exports)

```powershell
cd geogenviewer
$env:GEOGEN_STATIC_EXPORT = '1'
npm run build
Remove-Item Env:GEOGEN_STATIC_EXPORT
python -m http.server 3411 --bind 127.0.0.1 --directory out
```

Abra `http://127.0.0.1:3411/viewer/` enquanto o servidor local estiver rodando. Rode `npm run build` com a variável ausente para voltar ao build padrão de hospedagem.

Capacitor é o candidato para V0.17. Usar `out/` como `webDir`, rotas locais sob a origem do app, arquivos via Android Storage Access Framework e compartilhamento via bridge quando necessário. Um protótipo descartável deverá medir WebGL2, Worker e Worker WASM single-thread, carregamento de assets com MIME correto, textura embutida, abertura de URI de documento, retorno de background, retomada após perda de contexto e atualização entre duas versões instaladas. Proteger a bridge contra navegação remota e limitar operações a origens e métodos previstos. Android SDK/ADB e Java não estavam disponíveis neste ambiente. Os smoke tests Chrome com viewports e toque emulado têm valor para layout e interação. Tablet físico e Android WebView exigem execução separada. [Instalação do Capacitor](https://capacitorjs.com/docs/getting-started)

Preferir APIs diretas por enquanto. O primeiro contrato justificado já é `ImportSource` com bytes, nome e metadados opcionais. Hoje `FileReader` cancela a leitura local e o picker de arquivo não exige permissão permanente. Quando houver duas plataformas, introduzir portas pequenas somente para arquivos, persistência, compartilhamento, conectividade e atualização que tenham duas implementações. Core, ferramentas e renderer permanecem compartilhados.

## Plano offline e representação otimizada

| Dado | Estado atual | Evolução proposta |
|---|---|---|
| Preferências e vistas | `localStorage` com escopo de revisão, projeto e hash quando disponíveis | Migrar pequenas preferências de forma aditiva |
| Sessões e registros | Estado em memória, recentes e dados específicos de ferramentas localmente | IndexedDB para índice, metadados e operações transacionais |
| Binários originais e cache processado | Abertura local sob ação do usuário | OPFS com fallback IndexedDB quando a quota e o browser permitirem, e armazenamento nativo via Capacitor |
| Shell e assets de release | Build web ou estático | Service Worker versionado para cache do shell. Carregar antes de ficar offline é o comportamento observado no viewer atual |
| Seletores de arquivo | Picker padrão | File System Access opcional na web. Validar SAF e revogação de acesso no Android |

Consultar estimativa e persistência de armazenamento, lidar com quota e perda de cache, e permitir reimportar usando hash. Priorizar eviction de representações reconstruíveis e manter originais sob controle de quem importou. Não gravar versões de cache como formato permanente antes de verificar migração e recuperação. Worker futuro recebe `ArrayBuffer` transferido quando a UI não precisar manter outra cópia. O fallback GeoGen atual ainda precisa conservar os bytes originais para reabrir sem manifesto. Na POC IFC, o arquivo fica no Worker e só estatísticas saem dele. [Storage quotas e eviction](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria) · [OPFS](https://developer.mozilla.org/en-US/docs/Web/API/File_System_API/Origin_private_file_system)

A V0.14 deve testar cache chaveado por `sourceSha256 + adapterVersion + geometryPolicy + semanticSchemaVersion`. Um manifesto de trabalho pode apontar para originais, malhas subdivididas por pavimento, semântica indexada, índices espaciais, vistas, documentos e previews. Os blocos grandes são endereçados por conteúdo. Fragments é candidato a uma representação IFC e GLB é candidato a geometria otimizada. A unidade, a transformação reversível e a associação de entidades preservam medições e seleção. Cache e pacote devem versionar representações independentemente da release do aplicativo. Escrever blocos antes do manifesto, validar tamanhos/hashes e publicar o manifesto como último passo atômico. Nenhuma extensão `.akg` definitiva foi criada.

A futura federação associa um projeto a modelos, cada um com revisões, assets e transformações. Vistas referenciam modelos com posições absolutas e identificadores locais escopados. Um modelo novo substitui somente a entrada correspondente. Marcação e documentos referenciam os IDs do modelo/revisão e não dependem do UUID de um objeto Three.js. Rebasing altera apenas o referencial visual. As ferramentas de precisão devem usar dados de origem ou representação de análise com proveniência indicada.

## Distribuição do aplicativo

Web conserva o canal estável no domínio existente e pode usar preview separado para releases experimentais. Um manifesto de release futuro distinguirá `appVersion`, canal, versão mínima compatível, versão nativa, hash e compatibilidade de schemas. A publicação web deve trocar cache de shell por revisão de forma atômica, oferecer reabertura com a versão anterior e evitar ativar durante trabalho local. APKs de distribuição serão assinados, com incremento de `versionCode`. Atualizações de componentes nativos passam pela distribuição de aplicativo. Priorizar PWA/cache e APK assinado. Qualquer OTA de assets depende de compatibilidade com política de distribuição, assinatura, integridade, staging e rollback verificados. [Android sobre carregamento dinâmico](https://developer.android.com/privacy-and-security/risks/dynamic-code-loading)

## Sincronização opcional de projetos

A V0.18 deve sincronizar operações autorizadas, independentes da atualização do aplicativo. O desenho proposto usa manifesto de projeto com ETag ou revisão-base, modelos e revisões independentes, assets com SHA-256 e uploads incrementais por blocos. Um conflito entre revisões cria uma versão concorrente para revisão explícita. Para campos editáveis de vistas e anotações, sincronizar operações por ID e aplicar merge por campo ou pedir escolha em conflito. Preservar autor, permissões, versão, estado de sincronização e política de retenção, com exclusão propagada via marcador. Login é requisito apenas para funções conectadas. Vistas offline e fontes locais funcionam sem conta. A sincronização de um asset exige seleção explícita do projeto e ciência sobre dados enviados.

| Opção | Custo a medir | Consequências |
|---|---|---|
| Vercel para shell e eventual API de autorização | Limites de plano, transferência, invocações e observabilidade | Hospedagem atual. Evitar usar funções como caminho obrigatório para arquivos grandes. |
| Supabase | Plano, Postgres, Auth, Storage e egress | Integração relacional e políticas por linha. Portabilidade SQL para metadados e dependência dos serviços gerenciados para autenticação e objetos. |
| Firebase | Operações Firestore, índices, transferência, Storage multiusuário e autenticação | SDK offline e sincronização de documentos com regras e modelo de dados específicos do fornecedor. Binários têm custo separado. |
| Cloudflare R2 + banco/autenticação | GB-mês, operações e recuperação Infrequent Access. Egress de internet sem cobrança do R2 | API compatível com S3 reduz acoplamento a objetos. Serviço relacional e identidade precisam de operação e autorização próprias. |

Dimensionar por GB originais, cópias de trabalho, revisões por projeto, chamadas por sessão e usuários por organização. A decisão requer simulação com regiões, dados privados, retenção e padrões de leitura reais. [Vercel Plans](https://vercel.com/docs/plans) · [Supabase Egress](https://supabase.com/kb/faqs/platform/egress-cost) · [Firebase Pricing](https://firebase.google.com/pricing) · [Cloudflare R2](https://developers.cloudflare.com/r2/pricing/)

## Referências de UX e tablet

A evidência desta tabela vem de documentação do fornecedor e, para That Open, exemplos e código disponíveis. Nenhum deles foi medido localmente. Evitar transpor interfaces, métricas de marketing ou cobertura de produto ao AKG.

| Referência | Evidência | Estado no AKG e implicação |
|---|---|---|
| iRhino 3D | Orbit/pan/zoom por toque, biblioteca de arquivos, seleção/informações, layers, vistas de página, estilos e markup vinculado a uma vista | Navegação, seleção e modos existem. Refinar gestos e exposição de propriedades. Markup e biblioteca conectada são futuros. Medição e cortes do iRhino não foram confirmados pela fonte consultada. |
| SketchUp Viewer | A documentação descreve interface mobile, cenas, layers e controles. O fornecedor retirou o download Android em 29/08/2025 | Adaptar vistas e filtros para toque e conservar a relação cena + visibilidade. AR está fora do escopo. |
| Autodesk Construction Cloud Viewer | Viewer iOS associa issues a localizações no modelo. Docs compara revisões e vistas 3D, incluindo IFC, em sobreposição ou lado a lado | Comparação de revisões é nativa GeoGen. Issues e revisão conectada são futuras. |
| BIMcollab Zoom | Smart Views por regras, múltiplos IFC, listas de dados/quantitativos, BCF | Busca, isolamento e quantitativos GeoGen existem. Acrescentar árvores espacial e de classes, Qto declarado e filtros BIM na V0.12/0.15. |
| That Open | Exemplos IfcLoader, Fragments, Highlighter e consulta por modelo | Picking existe. Federação, consultas BIM e cache progressivo são futuros. Medir custo de integração com as ferramentas atuais. |

[iRhino 3D](https://www.rhino3d.com/ios/) · [SketchUp Viewer](https://help.sketchup.com/en/sketchup-viewer/introducing-mobile-interface) · [Disponibilidade do SketchUp Viewer](https://help.sketchup.com/en/sketchup-viewer/sketchup-viewer-mobile) · [Autodesk Viewer iOS](https://help.autodesk.com/cloudhelp/ENU/Build-Issues/files/issues-on-autodesk-construction-cloud-mobile-app/issues-on-mobile-ios/Issues_iOS_Work_with_Issues_in_Viewer.html) · [Comparação no Autodesk Docs](https://help.autodesk.com/cloudhelp/ENU/Docs-Files/files/files-view/files-viewer-additional-tools/Compare_Files.html) · [BIMcollab Smart Views](https://helpcenter.bimcollab.com/en/articles/360469-creating-smart-views-in-bimcollab-zoom) · [Capacidades do BIMcollab Zoom](https://helpcenter.bimcollab.com/en/articles/340793-what-added-features-does-bimcollab-zoom-offer-on-top-of-ifc-model-viewing) · [That Open IfcLoader](https://docs.thatopen.com/Tutorials/Components/Core/IfcLoader)

### Matriz de capacidades de interação

| Capacidade | Classificação V0.10 | Próxima validação |
|---|---|---|
| Órbita, pan e zoom desktop, seleção e isolamento | Existente e satisfatória no teste web | Validar entrada combinada em tablet físico |
| Gestos, seleção em viewport compacto e menu contextual | Existente, precisa de adaptação touch | Ensaiar tarefas com uma e duas mãos e cancelamento de gestos |
| Vistas, estilos, layers e árvore GeoGen | Existente, precisa de refinamento | Organizar vistas e layers para leitura e mudanças rápidas em landscape |
| Propriedades, medida e cortes | Existente, precisa de adaptação touch | Verificar precisão de seleção de vértice, snap, zoom e clipping juntos |
| Apresentação, markup, layouts de desenhos e biblioteca de projetos | Faltante ou planejada | V0.15 para markup/apresentação, V0.18 para biblioteca e V0.19 para desenhos |
| Árvores espacial e de classes, níveis, psets e Qto declarado | Faltante no viewer | Adapter e inspeção BIM na V0.12 |
| Busca, filtros e quantitativos | Existente, precisa de refinamento | Reusar ações e introduzir regras por entidade, classe e proveniência |
| Federação, carregamento progressivo BIM e revisões semânticas | Faltante | Separar cache, federação e comparação nas V0.14 e V0.15 |
| Issues e BCF | Faltante | Vincular entidade, modelo e vista na V0.19 |
| AR, LiDAR e autoria CAD | Fora do escopo | Sem etapa na V1.0 |

Manter viewport predominante, painéis recolhíveis em landscape e sheets em portrait. Não inferir modalidade pela largura: aceitar toque, caneta, teclado, mouse e trackpad. Validar um dedo para órbita, dois para pan/pinch e toque curto para seleção com limiar de deslocamento. Testar toque duplo e long press antes de adotar, pois competem com medida, seleção e clipping. Mostrar estado do modo, oferecer cancelamento e manter atalhos de teclado. A futura caneta em Markup deve separar gesto de desenho de toque de navegação. A V0.16 consolida o desenho após testes de tarefas reais.
