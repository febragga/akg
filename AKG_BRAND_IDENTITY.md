# AKG — Identidade de Marca Oficial (`V0.15.0`)

- **Marca:** `AKG`
- **Nome completo:** `AKG — Architecture, Knowledge & Geometry`
- **Posicionamento:** *The generalist toolkit for architecture.*
- **Lema:** *One project. Every format. Any device.*
- **Símbolo oficial aprovado:** **Seção Triádica** (*Triadic Section* · Direção B, aprovado oficialmente por Fernando Braga em 04/12/2026)
- **Wordmark:** Reservada ao desenvolvedor para criação autoral futura (uso temporário da tipografia institucional `Geist`, sempre independente do símbolo).
- **Prancha de aplicação:** [00-brand-triadic-sheet.png](docs/v015/evidence/00-brand-triadic-sheet.png)

---

## 1. Manifesto

**AKG — Architecture, Knowledge & Geometry**

*The generalist toolkit for architecture.*

*One project. Every format. Any device.*

Architecture is the purpose.
Knowledge is the information.
Geometry is the spatial representation.
Together, they constitute the architectural project.

A arquitetura não é definida por sua extensão de arquivo. Um mesmo projeto existe simultaneamente como geometria CAD, informação BIM, representação visual, documentação técnica e objeto físico. O AKG reúne essas manifestações sem obrigar o usuário a abandonar seus softwares de autoria. A complexidade técnica reside na infraestrutura local, nunca transferida como ruído à interface.

> **Regra de aplicação:** o manifesto orienta decisões de produto, hierarquia e desenho. Ele não deve ser repetido como texto promocional dentro do visualizador 3D.

---

## 2. Identidade Verbal

| Campo | Definição oficial | Regra de uso |
|---|---|---|
| **Brand name** | `AKG` | Uso principal na interface, header do viewer, documentação e títulos compactos. |
| **Full name** | `Architecture, Knowledge & Geometry` | Uso institucional (homepage, metadados, documentação, Open Graph). Nunca usar expansões alternativas (*Architecture Kit Generator*, *Architecture Kit Generalist* etc.). |
| **Posicionamento** | `The generalist toolkit for architecture.` | Define **o que o produto é**. Preservar redação exata; *generalist* pertence ao posicionamento, não à sigla. |
| **Lema** | `One project. Every format. Any device.` | Define a ambição de interoperabilidade e experiência multiplataforma. Não inventar slogans concorrentes nem repetir ambos os lemas em todas as telas internas. |

---

## 3. Símbolo Oficial — Seção Triádica (*Triadic Section*)

A **Seção Triádica** (Direção B) foi oficialmente aprovada como identidade gráfica principal do AKG e **deve ser preservada integralmente em sua construção geométrica**, sem gradientes, sombras, volumes 3D ou elementos decorativos.

### 3.1 Significado estrutural
Três elementos construtivos complementares convergem em uma única composição triangular:
- **Plano estrutural esquerdo** — **Architecture** (propósito e contexto).
- **Plano estrutural direito** — **Geometry** (representação espacial e precisão).
- **Delta central (chave)** — **Knowledge** (informação e inteligência que ancora o conjunto).

### 3.2 Construção geométrica preservada (`viewBox="0 0 64 64"`)
- **Envelope equilátero:** vértices virtuais `(32, 7)`, `(6, 52)` e `(58, 52)` — rigorosamente `60°`, `90°` e `0°`.
- **Polígonos oficiais:**
  - Plano esquerdo: `30.2,10.1 6,52 20.2,52 30.2,34.7`
  - Plano direito: `33.8,10.1 33.8,34.7 43.8,52 58,52`
  - Delta central: `32,39.2 24.6,52 39.4,52`
- **Juntas em espaço negativo:** abertura uniforme de ~`3,6–3,8 u` (~`6%` do `viewBox`), garantindo legibilidade de `16×16` até `512×512`.
- **Ajuste óptico exclusivo para `<= 16 px` (`viewBox="0 0 16 16"`):**
  - Plano esquerdo: `7.4,2.2 1.2,13.5 5.1,13.5 7.4,9.1`
  - Plano direito: `8.6,2.2 8.6,9.1 10.9,13.5 14.8,13.5`
  - Delta central: `8,10.2 6.1,13.5 9.9,13.5`

---

## 4. Ativos Oficiais Consolidados (`akg/`)

O uso vetorial na aplicação está centralizado em um único componente reutilizável: [akg-symbol.tsx](akg/src/features/viewer/components/akg-symbol.tsx) (reexportado como `BrandMarkIcon` em [icons.tsx](akg/src/features/viewer/components/icons.tsx)).

| Ativo | Caminho | Aplicação |
|---|---|---|
| **Símbolo adaptativo (claro/escuro)** | [akg-symbol.svg](akg/public/brand/akg-symbol.svg) | Manifesto web, documentação e referências SVG adaptativas |
| **Símbolo tema claro** | [akg-symbol-light.svg](akg/public/brand/akg-symbol-light.svg) | `#242627` (planos) + `#24668B` (delta Knowledge) |
| **Símbolo tema escuro** | [akg-symbol-dark.svg](akg/public/brand/akg-symbol-dark.svg) | `#F1F1EE` (planos) + `#B5DAF2` (delta Knowledge) |
| **Símbolo monocromático** | [akg-symbol-mono.svg](akg/public/brand/akg-symbol-mono.svg) | `currentColor` — carimbo técnico, impressão, alta legibilidade |
| **Android Adaptive Icon (vetorial)** | [akg-symbol-android-adaptive.svg](akg/public/brand/akg-symbol-android-adaptive.svg) | Foreground `108×108 dp` com símbolo `54×54 dp` na zona segura `66×66 dp` (preparado para V0.17) |
| **Lockup AKG + GeoGen** | [akg-geogen-lockup.svg](akg/public/brand/akg-geogen-lockup.svg) | Referência institucional com tipografia `Geist` temporária |
| **Favicon SVG / ICO** | [icon.svg](akg/app/icon.svg) · [favicon.ico](akg/app/favicon.ico) | SVG adaptativo + ICO multi-resolução (`16`, `32`, `48 px`) |
| **Apple Touch & PWA Icons** | [apple-icon.png](akg/app/apple-icon.png) · [icon-192.png](akg/public/icons/icon-192.png) · [icon-512.png](akg/public/icons/icon-512.png) | `180`, `192` e `512 px` sobre fundo `#0C0D0E` |
| **Open Graph** | [akg-og.png](akg/public/brand/akg-og.png) | `1200×630 px` referenciado em [public-metadata.ts](akg/app/public-metadata.ts) |
| **Gerador reproduzível** | [generate-brand-assets.mjs](akg/scripts/generate-brand-assets.mjs) | Gera rasters oficiais e a prancha [00-brand-triadic-sheet.png](docs/v015/evidence/00-brand-triadic-sheet.png) |

> **Registro histórico preservado:** as propostas exploratórias A, B e C permanecem arquivadas em `akg/public/brand/proposals/`, e os ativos legados `geogenviewer-mark.svg` e `geogenviewer-og.png` permanecem preservados sem uso ativo em produção.

---

## 5. Wordmark — Reservada ao Desenvolvedor

A wordmark definitiva do AKG será criada pessoalmente por Fernando Braga em etapa posterior.

- **Regras em vigor:** não utilizar a Proposta C nem modificar geometricamente as letras `A`, `K` e `G`.
- **Representação textual atual:** tipografia institucional `Geist` (`font-weight: 600–650`, `letter-spacing: -0.015em` a `-0.03em`).
- **Independência arquitetônica:** `AkgSymbol` e o texto `AKG` são renderizados como nós irmãos independentes no header e na homepage, permitindo substituir futuramente o texto pela wordmark vetorial definitiva sem alterar o símbolo nem a estrutura de layout.

---

## 6. Relação entre AKG e GeoGen

- **AKG** é a marca e infraestrutura principal (**AKG Viewer**, **AKG BIM**, futura **AKG Presentation**).
- **GeoGen** permanece como especialidade de fabricação digital, montagem sequencial, vista explodida, knolling, catálogo, custos e documentação técnica — preservando `GeoGenExporter`, manifestos `v1.0.0`, schemas e identificadores existentes.
- A relação entre AKG e GeoGen é comunicada por hierarquia tipográfica, agrupamento no seletor de workspace (**GeoGen · Fabricação**) e tag contextual discreta (`GEOGEN`), sem criar um logotipo paralelo para o GeoGen nesta etapa.

---

## 7. Tipografia e Sistema Cromático

- **Tipografia local (zero fontes remotas):** `Geist` (interface e títulos editoriais) e `Geist Mono` (`tabular-nums` obrigatório em medidas, `ΔXYZ`, contagens, escalas e armazenamento).
- **Tema claro:** fundo `#F6F5F1`, viewport `#DEDDD7` (com suave nuance radial de estúdio `#E6E5DF → #DEDDD7`), painéis `#FDFDFB`, texto principal `#242627`, acento aço `#24668B`.
- **Tema escuro:** fundo `#0C0D0E`, viewport `#101214`, painéis `#17191A`, texto principal `#F1F1EE`, acento azul-gelo `#B5DAF2`.
- **Estados funcionais:** Janela (`#1D6396` / `#6EC1F5`, contínuo), Cruzamento (`#1B7A4B` / `#4ADE80`, tracejado), Folga (`#9A4F0A` / `#FBBF24`) e seis classes semânticas de proveniência Knowledge calibradas WCAG AA/AAA (`--akg-prov-*`).

---

## 8. Pendências externas à etapa visual

1. Criação autoral da wordmark pelo desenvolvedor em momento oportuno.
2. Atualização do Root Directory da Vercel de `geogenviewer` para `akg` (conforme renomeação da pasta da aplicação) antes do próximo deploy em `https://akg.fernandobragaportfolio.com.br/`.
3. Homologação em tablet físico, caneta (stylus) e Android WebView (V0.16–V0.17).
