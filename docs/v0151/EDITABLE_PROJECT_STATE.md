# Estado editável do projeto

## Contrato V1

O arquivo JSON declara `schema: "akg-editable-project"` e `version: 1`. O escopo inclui projeto, modelo, revisão e hash da fonte. Um arquivo avulso identifica o projeto pelo hash. Uma origem com manifesto usa o ID de projeto declarado. A posição persistida usa metros em coordenadas normalizadas Y-up.

O documento contém anotações, medições avançadas, cenas ordenadas, título da apresentação e preferência de overlay na captura. As vistas nomeadas locais seguem o armazenamento de **Vistas** e as medições convencionais seguem o documento de inspeção V1. As cenas referenciam essas medições por ID e registram os parâmetros de câmera de vistas adicionadas. Guarde o JSON V1 da inspeção quando a apresentação usar seus registros.

| Dado | Armazenamento |
|---|---|
| Fonte de desenho | Arquivo original e manifesto, quando presente |
| Representação descartável | IndexedDB `akg-processed-projects` e pacote experimental `.akg` |
| Anotações, medições avançadas e apresentações | localStorage, `akg:editable:v1:` por escopo, e sidecar JSON |
| Vistas locais e inspeção histórica | Chaves históricas do viewer e JSON V1 de inspeção |

## Validação e recuperação

A importação valida versão, escopo, IDs, unicidade, limites de registros, coordenadas finitas, enumerações, textos, poses, visibilidade e cortes. Texto em anotações é tratado como texto. Os limites são 3 MiB de JSON UTF-8, 1.500 anotações, 300 medições avançadas e 100 cenas. Ao importar o mesmo escopo, IDs já existentes preservam suas edições locais e IDs novos são adicionados. A rejeição do documento inteiro conserva os registros atuais.

Falhas de persistência mantêm a edição disponível para exportação na sessão. Um registro local ilegível fica protegido até que um JSON válido seja importado. Alterações detectadas de outra aba suspendem a gravação da sessão mais antiga e mantêm oferta de exportação para conciliação. O localStorage permanece sujeito à capacidade, remoção ou evicção de dados do perfil. Exportar uma cópia antes de trocar de origem, navegador ou dispositivo.

## Revisões

Uma representação completa e uma variante processada da mesma fonte compartilham o escopo. Geometria ausente em uma partição deixa sua âncora indisponível até a abertura da região correspondente. O painel identifica anotações de outras revisões detectadas localmente para projetos com ID declarado. Reassociar cria uma anotação no escopo atual depois que o usuário informa as novas âncoras. A revisão anterior permanece disponível no seu escopo. Referências de medições e cenas continuam no escopo em que foram gravadas.
