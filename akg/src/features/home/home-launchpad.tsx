"use client";

import Image from "next/image";
import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { ArrowDown, ArrowRight, ArrowUpRight, FolderOpen } from "lucide-react";
import { LanguageSwitcher } from "../viewer/components/language-switcher";
import { ThemeToggle } from "../viewer/components/theme-toggle";
import { BrandMarkIcon } from "../viewer/components/icons";
import { product } from "../../lib/akg/product";
import { useI18n } from "../../lib/akg/i18n/provider";
import { GEOGEN_CONTRACT_VERSION, GEOGEN_VERSION_LABEL } from "../../lib/geogen/version";
import {
  clearRecentProjects,
  demoHrefFor,
  readRecentProjects,
  type RecentProjectRecord,
} from "./recent-projects";

const STUDY_DEFS = [
  { id: "pavilion", href: "/viewer?demo=pavilhao" },
  { id: "catalog", href: "/viewer?demo=catalog" },
  { id: "inspection", href: "/viewer?demo=inspecao" },
  { id: "revision", href: "/viewer?demo=revisao" },
  { id: "contract", href: "/viewer?demo=contrato" },
  { id: "basic", href: "/viewer?demo=1" },
] as const;

const HERO_VIEW_IDS = ["assembled", "exploded", "knolling"] as const;

const TOPIC_IDS = [
  "guia",
  "formatos",
  "contrato",
  "exportador",
  "privacidade",
  "limitacoes",
  "changelog",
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
  const { messages } = useI18n();
  const [selected, setSelected] = useState(1);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const viewId = HERO_VIEW_IDS[selected];
  const view = messages.home.plate.views[viewId];
  const src = `/showcase/hero-${viewId}.png`;
  const isLoaded = loadedSrc === src;
  const isFailed = failedSrc === src;

  return (
    <figure className="gg-home-plate">
      <div className="gg-home-plate__drawing" data-loading={!isLoaded && !isFailed ? "true" : undefined}>
        <span className="gg-home-plate__title">{messages.home.plate.title}</span>
        {isFailed ? (
          <p className="akg-plate-fallback gg-mono" role="status">
            {messages.home.plate.fallback}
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
        <span className="gg-home-plate__scale gg-mono" aria-hidden="true">
          {messages.home.plate.scale}
        </span>
      </div>
      <figcaption className="gg-home-plate__caption">
        <span className="gg-home-plate__ref gg-mono">{messages.home.plate.ref}</span>
        <div className="gg-home-plate__views" role="group" aria-label={messages.home.plate.viewsAria}>
          {HERO_VIEW_IDS.map((id, index) => (
            <button
              type="button"
              key={id}
              aria-pressed={index === selected}
              onClick={() => setSelected(index)}
            >
              {messages.home.plate.views[id].name}
            </button>
          ))}
        </div>
      </figcaption>
    </figure>
  );
}

function RecentProjects() {
  const { messages, t, format } = useI18n();
  const recent = useSyncExternalStore(subscribeRecents, getRecentsSnapshot, () => EMPTY_RECENTS);
  if (recent.length === 0) return null;

  return (
    <section className="gg-home-recents" aria-labelledby="gg-recent-heading">
      <div className="gg-home-recents__head">
        <h2 id="gg-recent-heading">{messages.home.recents.heading}</h2>
        <button
          type="button"
          className="gg-home-text-link"
          onClick={() => {
            if (window.confirm(messages.home.recents.confirmClear)) {
              clearRecentProjects();
              window.dispatchEvent(new Event("geogen-recent-change"));
            }
          }}
        >
          {messages.home.recents.clearHistory}
        </button>
      </div>
      <ul>
        {recent.map((item) => (
          <li key={item.key}>
            <Link href={demoHrefFor(item.demoKind)}>
              <strong>{item.title}</strong>
              <span>
                {item.demoKind ? messages.home.recents.openDemo : messages.home.recents.selectLocal} ·{" "}
                {item.fileName}
                {item.revisionId ? ` · ${item.revisionId}` : ""} ·{" "}
                {t("home.recents.piecesCount", {
                  count: item.componentCount,
                  formatted: format.integer(item.componentCount),
                })}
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
  const { messages, t } = useI18n();
  const manual = messages.home.manual;

  return (
    <section id="documentacao" className="gg-home-manual" aria-labelledby="gg-doc-heading">
      <div className="gg-home-manual__index">
        <h2 id="gg-doc-heading">{manual.heading}</h2>
        <nav aria-label={manual.navAria}>
          <ol>
            {TOPIC_IDS.map((id) => (
              <li key={id}>
                <a href={`#${id}`}>{manual.topics[id]}</a>
              </li>
            ))}
          </ol>
        </nav>
      </div>
      <div className="gg-home-manual__body">
        <section id="guia" aria-labelledby="gg-doc-guide">
          <h3 id="gg-doc-guide">{manual.topics.guia}</h3>
          <ol>
            <li>{manual.guide.step1}</li>
            <li>{manual.guide.step2}</li>
            <li>{manual.guide.step3}</li>
          </ol>
        </section>
        <section id="formatos" aria-labelledby="gg-doc-formats">
          <h3 id="gg-doc-formats">{manual.topics.formatos}</h3>
          <p>{manual.formats.p1}</p>
          <p>{manual.formats.p2}</p>
        </section>
        <section id="contrato" aria-labelledby="gg-doc-contract">
          <h3 id="gg-doc-contract">{manual.topics.contrato}</h3>
          <p>{t("home.manual.contract.p1", { version: GEOGEN_CONTRACT_VERSION })}</p>
        </section>
        <section id="exportador" aria-labelledby="gg-doc-exporter">
          <h3 id="gg-doc-exporter">{manual.topics.exportador}</h3>
          <p>{manual.exporter.p1}</p>
        </section>
        <section id="privacidade" aria-labelledby="gg-doc-privacy">
          <h3 id="gg-doc-privacy">{manual.topics.privacidade}</h3>
          <p>{manual.privacy.p1}</p>
        </section>
        <section id="limitacoes" aria-labelledby="gg-doc-limits">
          <h3 id="gg-doc-limits">{manual.topics.limitacoes}</h3>
          <p>{manual.limits.p1}</p>
        </section>
        <section id="changelog" aria-labelledby="gg-doc-changelog">
          <h3 id="gg-doc-changelog">{manual.topics.changelog}</h3>
          <p>
            <strong>{GEOGEN_VERSION_LABEL}</strong> · {manual.changelog.latest}
          </p>
          <p>
            <strong>v0.10–v0.14</strong> · {manual.changelog.v010_014}
          </p>
          <p>
            <strong>v0.9.12–v0.9.14</strong> · {manual.changelog.v0912_0914}
          </p>
        </section>
      </div>
    </section>
  );
}

export function HomeLaunchpad() {
  const { messages, t } = useI18n();
  const home = messages.home;

  return (
    <div className="gg-home-shell">
      <a className="gg-home-skip" href="#conteudo">
        {home.skipToContent}
      </a>
      <header className="gg-home-header">
        <Link
          href="/"
          className="gg-brand"
          aria-label={t("home.homeAria", { product: product.publicName })}
        >
          <BrandMarkIcon className="gg-brand__mark" aria-hidden="true" />
          <span>{product.publicName}</span>
        </Link>
        <nav className="gg-home-nav" aria-label={home.navAria}>
          <a href="#demo-library">{home.nav.demos}</a>
          <a href="#documentacao">{home.nav.docs}</a>
          <Link href="/viewer">
            {home.nav.viewer} <ArrowUpRight size={14} aria-hidden="true" />
          </Link>
        </nav>
        <div className="gg-home-header__utilities">
          <LanguageSwitcher />
          <ThemeToggle />
        </div>
      </header>

      <main id="conteudo" className="gg-home-main" tabIndex={-1}>
        <section className="gg-home-hero" aria-labelledby="gg-hero-title">
          <div className="gg-home-hero__copy">
            <p className="akg-home-eyebrow gg-mono">
              <span lang="en">Architecture, Knowledge &amp; Geometry</span>
            </p>
            <h1 id="gg-hero-title">
              {home.hero.titleLine1}
              <br />
              {home.hero.titleLine2}
            </h1>
            <p className="akg-home-lead">
              <strong lang="en">{product.positioning}</strong> {home.hero.lead}
            </p>
            <div className="gg-home-actions">
              <Link href="/viewer?open=1" className="gg-btn gg-btn--primary">
                <FolderOpen size={17} aria-hidden="true" /> {home.hero.openModel}
              </Link>
              <a href="#demo-library" className="gg-home-text-link">
                {home.hero.exploreDemos} <ArrowDown size={16} aria-hidden="true" />
              </a>
            </div>
            <p className="akg-home-motto gg-mono">
              <span lang="en">{product.motto}</span>
              <span className="akg-home-motto__formats" aria-label={home.hero.formatsAria}>
                GLB · 3DM · IFC · SKP · .akg
              </span>
            </p>
          </div>
          <PavilionPlate />
        </section>

        <section className="akg-home-triad" aria-label={home.triad.aria}>
          <ol className="akg-triad-list">
            <li>
              <span className="akg-triad-index gg-mono" aria-hidden="true">
                01
              </span>
              <div>
                <h2 lang="en">Architecture</h2>
                <p>{home.triad.architecture}</p>
                <span className="akg-triad-spec gg-mono">AKG Viewer</span>
              </div>
            </li>
            <li>
              <span className="akg-triad-index gg-mono" aria-hidden="true">
                02
              </span>
              <div>
                <h2 lang="en">Knowledge</h2>
                <p>{home.triad.knowledge}</p>
                <span className="akg-triad-spec gg-mono">AKG BIM</span>
              </div>
            </li>
            <li>
              <span className="akg-triad-index gg-mono" aria-hidden="true">
                03
              </span>
              <div>
                <h2 lang="en">Geometry</h2>
                <p>{home.triad.geometry}</p>
                <span className="akg-triad-spec gg-mono">GeoGen</span>
              </div>
            </li>
          </ol>
        </section>

        <RecentProjects />

        <section id="demo-library" className="gg-home-studies" aria-labelledby="gg-demo-heading">
          <div className="gg-home-studies__intro">
            <h2 id="gg-demo-heading">{home.studies.heading}</h2>
            <p>{home.studies.subtitle}</p>
          </div>
          <ol className="gg-home-studies__list">
            {STUDY_DEFS.map((studyDef, index) => {
              const study = home.studies.items[studyDef.id];
              return (
                <li key={studyDef.id} data-study={studyDef.id}>
                  <article className="gg-study">
                    <div className="gg-study__visual">
                      <Image
                        src={`/showcase/demo-${studyDef.id}.png`}
                        alt={study.alt}
                        width={1600}
                        height={1000}
                        sizes={
                          index === 0 || index === 3
                            ? "(max-width: 760px) 100vw, 60vw"
                            : "(max-width: 760px) 100vw, 40vw"
                        }
                      />
                    </div>
                    <div className="gg-study__caption">
                      <span className="gg-study__number gg-mono">
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      <div>
                        <h3>
                          <Link href={studyDef.href}>{study.title}</Link>
                        </h3>
                        <p>{study.description}</p>
                        <span className="gg-study__technique">{study.technique}</span>
                      </div>
                      <ArrowUpRight className="gg-study__arrow" size={19} aria-hidden="true" />
                    </div>
                  </article>
                </li>
              );
            })}
          </ol>
        </section>

        <FieldManual />
      </main>

      <footer className="gg-home-footer">
        <p>
          <strong>{product.publicName}</strong> ·{" "}
          <span lang="en">Architecture, Knowledge &amp; Geometry</span> · {GEOGEN_VERSION_LABEL} ·{" "}
          {home.footer.note}
        </p>
        <Link href="/viewer" className="gg-home-text-link">
          {home.footer.openViewer} <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </footer>
    </div>
  );
}
