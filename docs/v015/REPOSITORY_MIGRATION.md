
# Migração de repositório e infraestrutura · AKG V0.15.0

## GitHub, Vercel e domínio

| Item | Configuração |
|---|---|
| Repositório | [febragga/akg](https://github.com/febragga/akg) |
| Plataforma | Vercel, preset Next.js |
| Projeto existente | Root Directory `geogenviewer`, branch de produção esperada `main`, lockfile no diretório da aplicação |
| Endereço público e canônico | [akg.fernandobragaportfolio.com.br](https://akg.fernandobragaportfolio.com.br/) |
| Build na Vercel | Build padrão `npm run build`, incluindo `prebuild`. Use uma versão de Node compatível com o requisito `>=22.14.0` do pacote |
| Exportação estática independente | `GEOGEN_STATIC_EXPORT=1` durante o build. Sirva `geogenviewer/out/` na raiz da origem |

Em 04/12/2026, o remoto local já apontava para `febragga/akg`. O GitHub confirmou `main` como branch padrão e reportou o status `Vercel: success` para o commit `ae03c9d`. O domínio oficial respondeu via HTTPS com HTTP 200 e cabeçalhos da Vercel atrás da Cloudflare. `/`, `/viewer`, o manifesto web, os três Workers e os WASM de IFC e Rhino responderam com os tipos esperados. O deploy consultado ainda entregava metadados GeoGenViewer. O domínio antigo respondeu HTTP 404 com `DEPLOYMENT_NOT_FOUND`.

O painel da Vercel ainda precisa confirmar o repositório ligado ao projeto existente, a branch de produção, o Root Directory, o estado do domínio e a validação do certificado na origem. O teste público verificou DNS e TLS até a Cloudflare e a resposta da Vercel. O proxy público não expõe o CNAME de origem nem a configuração privada. Após aprovação da publicação, conferir os metadados renderizados e abrir um arquivo de cada formato no domínio oficial. [Integração Vercel–GitHub](https://vercel.com/docs/git/vercel-for-github) · [Domínio personalizado](https://vercel.com/docs/domains/set-up-custom-domain)

## Dados locais e exportação

O navegador separa IndexedDB e localStorage por esquema, host e porta, dentro do perfil de navegador. O domínio oficial tem armazenamento próprio. Um redirecionamento do endereço antigo também leva a outra origem e não transfere os dados. Nenhuma migração automática foi implementada. O cache `akg-processed-projects`, a marca `geogenviewer:processed-projects` e as chaves de preferências, organização, vistas, montagem e inspeção usam seus nomes históricos em cada origem.

Se o site antigo ainda abrir, use a mesma origem HTTPS e o mesmo perfil do navegador em que os dados foram criados. Faça as exportações antes de desativar ou redirecionar a origem.

1. Guarde os arquivos de origem e seus manifestos. Em **Projetos locais**, prepare o modelo caso ainda não esteja na biblioteca e use **Exportar .akg** para cada projeto desejado. O pacote experimental contém a representação processada e seus recursos.
2. Exporte os estados que têm controles próprios. Use **Exportar organization.json** na organização, **Baixar JSON de inspeção** na inspeção V1 e **Baixar manifesto JSON** para a sequência de montagem quando a opção estiver disponível. Guarde também as exportações de documentação ou comparação que precisar consultar.
3. No domínio oficial, use **Projetos locais → Abrir pacote .akg experimental** ou reimporte os arquivos de origem. Reimporte os JSONs de organização e de inspeção com o modelo correspondente e confira as referências. Preserve os originais até verificar os projetos e os estados restaurados.
4. Refaça as preferências, os presets e as vistas locais sem exportação própria. O histórico de precisão avançada dura a sessão. Um pacote .akg sozinho não é um backup de todo o navegador.

Caso o host antigo já esteja indisponível, use os arquivos originais e as exportações que já possui. Dados exclusivos do navegador só poderão ser exportados pelo aplicativo se a origem antiga voltar a servi-lo no mesmo perfil. A migração do código não inclui a reativação desse endereço.

## Caminhos, CSP e compatibilidade

- O domínio oficial entra nos metadados canônicos e no Open Graph. A navegação, o manifesto instalável, os ícones, as demonstrações e os runtimes usam caminhos na origem em execução. O nome interno do pacote e o diretório `geogenviewer/` continuam sendo usados pelo build, pelas referências da documentação e pelos experimentos. Os scripts de preparação e o gerador do pavilhão resolvem seus arquivos a partir do próprio script. O benchmark V0.10 referencia a árvore histórica e os experimentos irmãos apontam para o diretório de aplicação dentro do repositório.
- O prebuild gera validadores a partir dos schemas locais e prepara os arquivos em `public/_akg/`. O IFC e o Rhino usam WASM servido com `application/wasm`; o SKP usa o Worker OpenSKP empacotado como módulo JavaScript. Os `$id` históricos dos schemas v1 são identificadores e não são baixados pelo build. GeoGenExporter, seus manifestos e os contratos do GeoGen continuam compatíveis.
- A inspeção HTTP do deploy atual não encontrou CSP na home, no viewer ou nos Workers. A política de referência do servidor estático usa `worker-src 'self'` e `connect-src 'self' data:` para buffers locais do glTF autocontido, permite compilação WASM e mantém a exceção de `'unsafe-eval'` restrita à resposta do Worker Rhino, cujo binding gera funções. Um host estático que aplicar CSP deve enviar os cabeçalhos apropriados para o documento e o Worker. [Servidor de validação](../../geogenviewer/scripts/serve-static-v012.mjs)
- O build não depende de variáveis de ambiente da Vercel, de um hostname público em tempo de execução ou de segredos específicos do deploy. `GEOGEN_STATIC_EXPORT` só seleciona a saída estática. A opção de empacotar assets locais para Android permanece aberta. A WebView ainda requer homologação de WebGL, Workers, WASM, contexto seguro e persistência.

## Validação local em 04/12/2026

- Node 22.14.0. Passaram `npm run lint`, `npm run typecheck`, `npm test` com 129 testes, `npm run build` e o build com `GEOGEN_STATIC_EXPORT=1`.
- Em Chrome, `test:v014` e `test:v015` passaram com Next.js e com a exportação estática servida sob CSP. Os testes exercitam GLB + manifesto, 3DM, IFC, SKP, cache, exportação e abertura do pacote .akg, seleção e medição em desktop e toque emulado. O refinamento foi coberto pelo conjunto unitário e pelo smoke de interseção, centro de arco/círculo e Orto. As guias de alinhamento e paralela têm cobertura unitária.
- O HTML gerado nos dois builds mostrou título, canonical, Open Graph e imagem no domínio oficial para cada rota. A navegação da home para o visualizador funcionou na origem local, sem requisições externas. O smoke confirmou tipos MIME dos Workers e WASM e isolamento de IndexedDB/localStorage entre duas origens locais.
- A inspeção do diff confirmou os contratos e namespaces de persistência. A homologação em tablet físico e Android e o smoke pós-publicação no domínio oficial continuam pendentes.

O próximo trabalho é integrar a proposta visual do Gemini pelo Antigravity usando o [handoff V0.15](../../UI_UX_HANDOFF_V015.md).
