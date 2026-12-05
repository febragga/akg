"use client";

import Image from "next/image";
import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { ArrowDown, ArrowRight, ArrowUpRight, FolderOpen } from "lucide-react";
import { ThemeToggle } from "../viewer/components/theme-toggle";
import { BrandMarkIcon } from "../viewer/components/icons";
import { product } from "../../lib/akg/product";
import { GEOGEN_CONTRACT_VERSION, GEOGEN_VERSION_LABEL } from "../../lib/geogen/version";
import {
  clearRecentProjects,
  demoHrefFor,
  readRecentProjects,
  type RecentProjectRecord,
} from "./recent-projects";

const studies = [
  {
    id: "pavilion",
    title: "Pavilhão desmontável",
    href: "/viewer?demo=pavilhao",
    technique: "Vista explodida · Montagem",
    description: "Acompanhe a montagem de 18 peças, das bases às lajes, em seis etapas.",
    alt: "Axonometria com bases, pilares, conectores, vigas e lajes separados verticalmente.",
  },
  {
    id: "catalog",
    title: "Catálogo e knolling",
    href: "/viewer?demo=catalog",
    technique: "Disposição planar · Pranchas",
    description: "Organize as ocorrências em uma prancha e consulte fichas por tipo de peça.",
    alt: "Peças alinhadas em vista superior, com chamadas ligadas aos componentes.",
  },
  {
    id: "inspection",
    title: "Laboratório de inspeção",
    href: "/viewer?demo=inspecao",
    technique: "Cortes · Medições",
    description: "Explore os planos de corte e compare medições à referência de 100 mm.",
    alt: "Peças em axonometria com corte horizontal e medição de referência de 100 mm.",
  },
  {
    id: "revision",
    title: "Comparação de revisões",
    href: "/viewer?demo=revisao",
    technique: "Revisão base ↔ Revisão comparada",
    description: "Compare dois protótipos lado a lado e localize peças revistas, incluídas e removidas.",
    alt: "Protótipos lado a lado, com as categorias de alteração destacadas pela comparação.",
  },
  {
    id: "contract",
    title: "Contrato CAD",
    href: "/viewer?demo=contrato",
    technique: "Manifesto · Proveniência",
    description: "Inspecione os dados CAD de um cubo de referência com arestas de 100 mm.",
    alt: "Cubo de referência e componentes do exemplo de intercâmbio CAD.",
  },
  {
    id: "basic",
    title: "Estrutura básica",
    href: "/viewer?demo=1",
    technique: "GLB sem manifesto",
    description: "Inspecione oito componentes e organize camadas e grupos no navegador.",
    alt: "Axonometria da estrutura, com uma cobertura apoiada por pilares.",
  },
] as const;

const heroViews = [
  { id: "assembled", name: "Montado", alt: "Pavilhão com bases, pilares, vigas e cobertura montados." },
  { id: "exploded", name: "Explodido", alt: "Pavilhão em axonometria explodida, com lajes, vigas, conectores, pilares e bases separados." },
  { id: "knolling", name: "Organizado", alt: "Componentes do pavilhão dispostos lado a lado em um plano." },
] as const;

const topics = [
  ["guia", "Guia rápido"],
  ["formatos", "Formatos suportados"],
  ["contrato", "Contrato de dados"],
  ["exportador", "GeoGenExporter"],
  ["privacidade", "Privacidade"],
  ["limitacoes", "Limitações"],
  ["changelog", "Changelog"],
] as const;

const EMPTY_RECENTS: RecentProjectRecord[] = [];
let cachedRecentKey: string | undefined;
let cachedRecents = EMPTY_RECENTS;

function subscribeRecents(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener("geogen-recent-change", callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener("geogen-recent-change", callback);
  };
}

function getRecentsSnapshot() {
  try {
    const raw = window.localStorage.getItem("geogen:v09:recent-projects") ?? "";
    if (raw !== cachedRecentKey) {
      cachedRecentKey = raw;
      cachedRecents = readRecentProjects();
    }
    return cachedRecents;
  } catch {
    return EMPTY_RECENTS;
  }
}

function PavilionPlate() {
  const [selected, setSelected] = useState(1);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const view = heroViews[selected];
  const src = `/showcase/hero-${view.id}.png`;
  const isLoaded = loadedSrc === src;
  const isFailed = failedSrc === src;

  return (
    <figure className="gg-home-plate">
      <div className="gg-home-plate__drawing" data-loading={!isLoaded && !isFailed ? "true" : undefined}>
        <span className="gg-home-plate__title">Pavilhão desmontável</span>
        {isFailed ? (
          <p className="akg-plate-fallback gg-mono" role="status">
            Prévia estática indisponível. Abra o estudo diretamente no visualizador.
          </p>
        ) : (
          <Image
            key={src}
            src={src}
            alt={view.alt}
            width={1600}
            height={1120}
            sizes="(max-width: 760px) 100vw, (max-width: 1500px) 62vw, 880px"
            priority
            loading="eager"
            fetchPriority="high"
            onLoad={() => setLoadedSrc(src)}
            onError={() => setFailedSrc(src)}
          />
        )}
        <span className="gg-home-plate__scale gg-mono" aria-hidden="true">18 peças · Axonometria</span>
      </div>
      <figcaption className="gg-home-plate__caption">
        <span className="gg-home-plate__ref gg-mono">Fig. 01</span>
        <div className="gg-home-plate__views" role="group" aria-label="Vista do pavilhão">
          {heroViews.map((item, index) => (
            <button type="button" key={item.id} aria-pressed={index === selected} onClick={() => setSelected(index)}>
              {item.name}
            </button>
          ))}
        </div>
      </figcaption>
    </figure>
  );
}

function RecentProjects() {
  const recent = useSyncExternalStore(subscribeRecents, getRecentsSnapshot, () => EMPTY_RECENTS);
  if (recent.length === 0) return null;

  return (
    <section className="gg-home-recents" aria-labelledby="gg-recent-heading">
      <div className="gg-home-recents__head">
        <h2 id="gg-recent-heading">Projetos recentes</h2>
        <button type="button" className="gg-home-text-link" onClick={() => {
          if (window.confirm("Limpar a lista de projetos recentes deste navegador?")) {
            clearRecentProjects();
            window.dispatchEvent(new Event("geogen-recent-change"));
          }
        }}>
          Limpar histórico
        </button>
      </div>
      <ul>
        {recent.map((item) => (
          <li key={item.key}>
            <Link href={demoHrefFor(item.demoKind)}>
              <strong>{item.title}</strong>
              <span>
                {item.demoKind ? "Abrir demonstração" : "Selecionar arquivo local"} · {item.fileName}
                {item.revisionId ? ` · ${item.revisionId}` : ""} · {item.componentCount} peças
              </span>
              <ArrowUpRight size={16} aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function FieldManual() {
  return (
    <section id="documentacao" className="gg-home-manual" aria-labelledby="gg-doc-heading">
      <div className="gg-home-manual__index">
        <h2 id="gg-doc-heading">Documentação</h2>
        <nav aria-label="Índice da documentação">
          <ol>
            {topics.map(([id, label]) => <li key={id}><a href={`#${id}`}>{label}</a></li>)}
          </ol>
        </nav>
      </div>
      <div className="gg-home-manual__body">
        <section id="guia" aria-labelledby="gg-doc-guide">
          <h3 id="gg-doc-guide">Guia rápido</h3>
          <ol>
            <li>Abra um arquivo local (GLB, glTF, 3DM, IFC, SKP ou pacote .akg) ou escolha um estudo público.</li>
            <li>Selecione peças individualmente ou por caixa CAD (Janela e Cruzamento). Use o seletor de workspace para alternar entre AKG Viewer, AKG BIM e as ferramentas GeoGen.</li>
            <li>Arraste para orbitar e use o cubo para orientar a vista. Pressione <kbd>F</kbd> para enquadrar, <kbd>R</kbd> para redefinir, <kbd>V</kbd> para quatro vistas, <kbd>J</kbd> para modo limpo e <kbd>Ctrl</kbd> + <kbd>K</kbd> ou <kbd>⌘</kbd> + <kbd>K</kbd> para a paleta de comandos.</li>
          </ol>
        </section>
        <section id="formatos" aria-labelledby="gg-doc-formats">
          <h3 id="gg-doc-formats">Formatos suportados</h3>
          <p>Suporte local para <code>.glb</code> e <code>.gltf</code> autocontido (com ou sem <code>manifest.json</code>), Rhino <code>.3dm</code>, OpenBIM <code>.ifc</code> (IFC2x3 e IFC4), SketchUp <code>.skp</code> (modo experimental) e pacotes portáteis experimentais <code>.akg</code>. O limite por fonte é de 100 MiB.</p>
          <p>A disponibilidade de ferramentas depende das capacidades reais do modelo aberto, sem reorganizar o ambiente a cada troca de formato.</p>
        </section>
        <section id="contrato" aria-labelledby="gg-doc-contract">
          <h3 id="gg-doc-contract">Contrato de dados</h3>
          <p>O manifesto CAD v{GEOGEN_CONTRACT_VERSION} descreve camadas, grupos, materiais, dimensões com proveniência e etapas de montagem. O visualizador valida o JSON e pode verificar o SHA-256 do GLB associado.</p>
        </section>
        <section id="exportador" aria-labelledby="gg-doc-exporter">
          <h3 id="gg-doc-exporter">GeoGenExporter</h3>
          <p>O exportador em desenvolvimento para Rhino 8 usa RhinoCommon e relaciona ocorrências pelo campo <code>extras.geogenElementId</code>. A homologação no Rhino 8 está pendente. O visualizador aceita GLBs de outras origens.</p>
        </section>
        <section id="privacidade" aria-labelledby="gg-doc-privacy">
          <h3 id="gg-doc-privacy">Privacidade</h3>
          <p>Os arquivos são processados no navegador. O histórico de projetos guarda somente metadados locais. As demonstrações são modelos sintéticos públicos.</p>
        </section>
        <section id="limitacoes" aria-labelledby="gg-doc-limits">
          <h3 id="gg-doc-limits">Limitações</h3>
          <p>Medições sobre a malha GLB são aproximadas e têm proveniência indicada. Edição NURBS, análise estrutural e validação física de encaixes estão fora do escopo. Faltam verificações com tablet físico, Rhino 8 e o arquivo autorizado da Casa Gerassi.</p>
        </section>
        <section id="changelog" aria-labelledby="gg-doc-changelog">
          <h3 id="gg-doc-changelog">Changelog</h3>
          <p><strong>{GEOGEN_VERSION_LABEL}</strong> · Identidade AKG (Architecture, Knowledge &amp; Geometry), seleção CAD Janela/Cruzamento, barra de precisão com snaps espaciais, medições arquitetônicas e workspaces guiados por capacidades.</p>
          <p><strong>v0.10–v0.14</strong> · Fundação interoperável com Rhino 3DM, OpenBIM IFC, SketchUp SKP, biblioteca de projetos processados e pacote experimental <code>.akg</code>.</p>
          <p><strong>v0.9.12–v0.9.14</strong> · Direção editorial, modos gráficos Mono, Blueprint, Dither e Clay e cubo de navegação 3D.</p>
        </section>
      </div>
    </section>
  );
}

export function HomeLaunchpad() {
  return (
    <div className="gg-home-shell">
      <a className="gg-home-skip" href="#conteudo">Ir ao conteúdo</a>
      <header className="gg-home-header">
        <Link href="/" className="gg-brand" aria-label={product.publicName + ", início"}>
          <BrandMarkIcon className="gg-brand__mark" aria-hidden="true" />
          <span>{product.publicName}</span>
        </Link>
        <nav className="gg-home-nav" aria-label="Navegação principal">
          <a href="#demo-library">Demonstrações</a>
          <a href="#documentacao">Documentação</a>
          <Link href="/viewer">Visualizador <ArrowUpRight size={14} aria-hidden="true" /></Link>
        </nav>
        <ThemeToggle />
      </header>

      <main id="conteudo" className="gg-home-main" tabIndex={-1}>
        <section className="gg-home-hero" aria-labelledby="gg-hero-title">
          <div className="gg-home-hero__copy">
            <p className="akg-home-eyebrow gg-mono">
              <span lang="en">Architecture, Knowledge &amp; Geometry</span>
            </p>
            <h1 id="gg-hero-title">Da geometria<br />ao projeto.</h1>
            <p className="akg-home-lead">
              <strong lang="en">{product.positioning}</strong>{" "}
              Inspecione modelos CAD, BIM e malhas 3D localmente, da medição de precisão à montagem digital.
            </p>
            <div className="gg-home-actions">
              <Link href="/viewer?open=1" className="gg-btn gg-btn--primary">
                <FolderOpen size={17} aria-hidden="true" /> Abrir modelo
              </Link>
              <a href="#demo-library" className="gg-home-text-link">
                Explorar demonstrações <ArrowDown size={16} aria-hidden="true" />
              </a>
            </div>
            <p className="akg-home-motto gg-mono">
              <span lang="en">{product.motto}</span>
              <span className="akg-home-motto__formats" aria-label="Formatos suportados">GLB · 3DM · IFC · SKP · .akg</span>
            </p>
          </div>
          <PavilionPlate />
        </section>

        <section className="akg-home-triad" aria-label="Dimensões da plataforma AKG">
          <ol className="akg-triad-list">
            <li>
              <span className="akg-triad-index gg-mono" aria-hidden="true">01</span>
              <div>
                <h2 lang="en">Architecture</h2>
                <p>Contexto espacial, vistas coordenadas, cortes e comunicação técnica em uma única interface contínua.</p>
                <span className="akg-triad-spec gg-mono">AKG Viewer</span>
              </div>
            </li>
            <li>
              <span className="akg-triad-index gg-mono" aria-hidden="true">02</span>
              <div>
                <h2 lang="en">Knowledge</h2>
                <p>Semântica IFC, propriedades nativas, relações espaciais, proveniência explícita e quantitativos rastreáveis.</p>
                <span className="akg-triad-spec gg-mono">AKG BIM</span>
              </div>
            </li>
            <li>
              <span className="akg-triad-index gg-mono" aria-hidden="true">03</span>
              <div>
                <h2 lang="en">Geometry</h2>
                <p>Seleção CAD Janela e Cruzamento, snapping espacial, medições de precisão e fluxos de fabricação digital.</p>
                <span className="akg-triad-spec gg-mono">GeoGen</span>
              </div>
            </li>
          </ol>
        </section>

        <RecentProjects />

        <section id="demo-library" className="gg-home-studies" aria-labelledby="gg-demo-heading">
          <div className="gg-home-studies__intro">
            <h2 id="gg-demo-heading">Estudos de geometria</h2>
            <p>Seis modelos públicos para explorar montagem, inspeção e documentação.</p>
          </div>
          <ol className="gg-home-studies__list">
            {studies.map((study, index) => (
              <li key={study.id} data-study={study.id}>
                <article className="gg-study">
                  <div className="gg-study__visual">
                    <Image
                      src={`/showcase/demo-${study.id}.png`}
                      alt={study.alt}
                      width={1600}
                      height={1000}
                      sizes={index === 0 || index === 3 ? "(max-width: 760px) 100vw, 60vw" : "(max-width: 760px) 100vw, 40vw"}
                    />
                  </div>
                  <div className="gg-study__caption">
                    <span className="gg-study__number gg-mono">{String(index + 1).padStart(2, "0")}</span>
                    <div>
                      <h3><Link href={study.href}>{study.title}</Link></h3>
                      <p>{study.description}</p>
                      <span className="gg-study__technique">{study.technique}</span>
                    </div>
                    <ArrowUpRight className="gg-study__arrow" size={19} aria-hidden="true" />
                  </div>
                </article>
              </li>
            ))}
          </ol>
        </section>

        <FieldManual />
      </main>

      <footer className="gg-home-footer">
        <p>
          <strong>{product.publicName}</strong> · <span lang="en">Architecture, Knowledge &amp; Geometry</span> · {GEOGEN_VERSION_LABEL} · Especialidade GeoGen e pesquisa FAU-USP sobre a maquete desmontável da Casa Gerassi.
        </p>
        <Link href="/viewer" className="gg-home-text-link">Abrir visualizador <ArrowRight size={16} aria-hidden="true" /></Link>
      </footer>
    </div>
  );
}
