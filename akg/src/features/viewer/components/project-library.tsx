"use client";

import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import type { ImportedScene } from "../../../lib/geogen/importers/akg-gltf";
import { exportProjectPackage, openProjectPackage } from "../../../lib/geogen/projects/portable";
import { prepareProject, readProcessedMetadata, restoreProject, type Partition } from "../../../lib/geogen/projects/representation";
import { listProjects, markProjectOpened, projectManifest, publishProject, readProjectResource,
  removeProjectCache } from "../../../lib/geogen/projects/storage";
import { libraryHint } from "../../../lib/geogen/projects/source";
import { projectLimits, type PreparationPolicy } from "../../../lib/geogen/projects/resources";
import { downloadFile } from "./download-file";
import { CloseIcon, LibraryIcon } from "./icons";

type Listing = Awaited<ReturnType<typeof listProjects>>;
const number = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
function size(bytes: number) {
  if (bytes < 1024) return number.format(bytes) + " B";
  if (bytes < 1024 ** 2) return number.format(bytes / 1024) + " KiB";
  if (bytes < 1024 ** 3) return number.format(bytes / 1024 ** 2) + " MiB";
  return number.format(bytes / 1024 ** 3) + " GiB";
}

export default function ProjectLibrary({ active, close, activate, closeModel }: {
  active?: ImportedScene; close: () => void; activate: (scene: ImportedScene) => void; closeModel: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const operation = useRef<AbortController | null>(null);
  const [listing, setListing] = useState<Listing>();
  const [quota, setQuota] = useState<number>();
  const [policy, setPolicy] = useState<PreparationPolicy>(active?.processedProject?.policy ?? "full");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState<string>();
  const [regions, setRegions] = useState<{ key: string; items: Partition[] }>();
  const [progress, setProgress] = useState<number>();
  const refresh = useCallback(async () => { setListing(await listProjects()); }, []);

  useEffect(() => {
    const element = dialog.current;
    const trigger = document.activeElement;
    element?.showModal();
    let mounted = true;
    void listProjects().then((result) => { if (mounted) setListing(result); })
      .catch((cause: Error) => { if (mounted) setError(cause.message); });
    void navigator.storage?.estimate().then((estimate) => { if (mounted) setQuota(estimate.quota); }).catch(() => {});
    return () => {
      mounted = false;
      operation.current?.abort();
      element?.close();
      if (trigger instanceof HTMLElement && document.contains(trigger)) trigger.focus();
    };
  }, []);

  async function run(label: string, task: (signal: AbortSignal) => Promise<void>) {
    if (operation.current) return;
    const controller = new AbortController();
    operation.current = controller;
    setBusy(true);
    setProgress(undefined);
    setError("");
    setStatus(label);
    try {
      await task(controller.signal);
    } catch (cause) {
      if (controller.signal.aborted) setStatus("Operação cancelada.");
      else {
        setStatus("");
        setError(cause instanceof Error ? cause.message : "Não foi possível concluir a operação.");
      }
    } finally {
      operation.current = null;
      setBusy(false);
      setProgress(undefined);
    }
  }

  const retainedBytes = (active?.complexity.estimatedGeometryBytes ?? 0) + (active?.complexity.estimatedTextureGpuBytes ?? 0);
  const usedRatio = listing ? Math.min(1, listing.uniqueBytes / Math.max(1, projectLimits.storageBytes)) : 0;

  function open(key: string, partition?: string) {
    void run("Reabrindo o projeto processado…", async (signal) => {
      const manifest = await projectManifest(key);
      const result = await restoreProject(manifest, readProjectResource, { signal, partition, retainedBytes, onProgress: setProgress });
      void markProjectOpened(key).catch(() => {});
      activate(result);
      close();
    });
  }
  function importPackage(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!selected) return;
    void run("Conferindo e abrindo o pacote…", async (signal) => {
      const { manifest, read } = await openProjectPackage(selected);
      const result = await restoreProject(manifest, read, { signal, retainedBytes, onProgress: setProgress });
      activate(result);
      close();
    });
  }

  return <dialog ref={dialog} className="gg-dialog gg-project-library" aria-labelledby="gg-project-library-title"
    onCancel={(event) => { event.preventDefault(); if (operation.current) operation.current.abort(); else close(); }}>
    <div className="gg-dialog__surface">
      <div className="gg-dialog__header">
        <div className="akg-library-title-group">
          <LibraryIcon size={16} strokeWidth={1.75} aria-hidden="true" />
          <h2 id="gg-project-library-title" className="gg-dialog__title">Projetos locais</h2>
          <span className="gg-badge gg-badge--neutral gg-mono">Armazenamento no dispositivo</span>
        </div>
        <button type="button" autoFocus className="gg-btn gg-btn--ghost gg-btn--icon-sm"
          aria-label="Fechar biblioteca" onClick={close}><CloseIcon size={16} strokeWidth={1.75} /></button>
      </div>
      <div className="gg-dialog__body">
        <p className="akg-library-intro">
          Arquivo original, cache processado neste navegador e pacotes experimentais <code>.akg</code> são camadas distintas. Vistas e preferências locais são preservadas independentemente do cache.
        </p>

        <section className="gg-dialog__section akg-library-prep" aria-label="Preparação de projeto">
          {active && (
            <div className="akg-library-active">
              <div className="akg-library-active__meta">
                <strong>{active.sceneGraph.projectTitle || active.sceneGraph.fileName}</strong>
                <div className="akg-library-badges">
                  <span className="gg-badge akg-prov-tag akg-prov-tag--native gg-mono">
                    {active.data.source.format.toUpperCase()}
                  </span>
                  {active.processedProject?.policy === "tablet" && (
                    <span className="gg-badge akg-prov-tag akg-prov-tag--approx">Variante Tablet</span>
                  )}
                  {active.processedProject?.partition && (
                    <span className="gg-badge akg-prov-tag akg-prov-tag--approx">Representação parcial</span>
                  )}
                </div>
              </div>
              <div className="gg-project-tools">
                <label>
                  <span>Variante de preparação</span>
                  <select className="gg-input" value={policy} disabled={busy}
                    onChange={(event) => setPolicy(event.currentTarget.value as PreparationPolicy)}>
                    <option value="full" disabled={active.processedProject?.policy === "tablet"}>Fidelidade original</option>
                    <option value="tablet">Tablet · texturas de cor até 2.048 px</option>
                  </select>
                </label>
                <p className="akg-library-note">As duas variantes mantêm geometria, identidade e propriedades. As imagens são recodificadas em PNG.</p>
                <button type="button" className="gg-btn gg-btn--primary" disabled={busy || Boolean(active.processedProject?.partition)}
                  onClick={() => void run("Preparando geometria, semântica e texturas…", async (signal) => {
                    const prepared = await prepareProject(active, policy, { signal, onProgress: setProgress });
                    await publishProject(prepared, signal);
                    try { localStorage.setItem(libraryHint, "1"); } catch { /* library remains available through IndexedDB */ }
                    await refresh();
                    setStatus("Projeto preparado · " + size(prepared.manifest.storedBytes));
                  })}>Preparar projeto</button>
                <button type="button" className="gg-btn gg-btn--secondary" disabled={busy} onClick={closeModel}>Fechar modelo atual</button>
              </div>
            </div>
          )}
          <div className="akg-library-pkg-row">
            <button type="button" className="gg-btn gg-btn--secondary" disabled={busy} onClick={() => file.current?.click()}>
              Abrir pacote .akg experimental
            </button>
            <span className="akg-library-note">Pacote portátil local (recurso experimental; não substitui o arquivo de origem).</span>
            <input type="file" accept=".akg" ref={file} hidden onChange={importPackage} />
          </div>
        </section>

        {status && <div className="akg-library-status" aria-live="polite" role="status">{status}</div>}
        {busy && <div className="akg-library-progress">
          <progress aria-label="Progresso da operação" max={1} value={progress} />
          <button type="button" className="gg-btn gg-btn--secondary gg-btn--xs" onClick={() => operation.current?.abort()}>Cancelar operação</button>
        </div>}
        {error && <p className="akg-library-error" role="alert">{error}</p>}

        <section className="gg-dialog__section" aria-label="Armazenamento de projetos">
          <div className="akg-library-head">
            <h3 className="gg-section-index">Biblioteca</h3>
            {listing && <span className="gg-mono gg-tabular akg-library-count">{listing.rows.length} projeto(s)</span>}
          </div>
          {listing && (
            <div className="akg-storage-meter">
              <div className="akg-storage-meter__track" aria-hidden="true">
                <div className="akg-storage-meter__fill" style={{ width: `${Math.max(2, Math.round(usedRatio * 100))}%` }} />
              </div>
              <p className="akg-storage-meter__label gg-mono gg-tabular">
                {size(listing.uniqueBytes)} de recursos únicos · limite local {size(projectLimits.storageBytes)}
                {quota ? " · quota estimada do navegador " + size(quota) : ""}
              </p>
            </div>
          )}
          {listing?.rows.length === 0 && (
            <p className="akg-library-empty">Prepare um modelo aberto para reabri-lo sem reprocessar o arquivo original.</p>
          )}
          {listing?.rows.map(({ manifest, openedAt }) => (
            <article className="gg-project-entry" key={manifest.key}>
              <div className="akg-project-entry__head">
                <h4>{manifest.name}</h4>
                <div className="akg-library-badges">
                  <span className="gg-badge akg-prov-tag akg-prov-tag--native gg-mono">
                    {manifest.identity.format.toUpperCase()}
                  </span>
                  <span className={`gg-badge akg-prov-tag ${manifest.identity.texture === "tablet" ? "akg-prov-tag--approx" : "akg-prov-tag--derived"}`}>
                    {manifest.identity.texture === "full" ? "Fidelidade original" : "Variante Tablet"}
                  </span>
                </div>
              </div>
              <p className="akg-project-entry__stats gg-mono gg-tabular">
                <span>Cache {size(manifest.storedBytes)}</span>
                <span>Fonte original {size(manifest.sourceBytes)}</span>
                <span>Aberto em {new Date(openedAt).toLocaleDateString("pt-BR")}</span>
              </p>
              <div className="gg-project-tools">
                <button type="button" className="gg-btn gg-btn--primary gg-btn--xs" disabled={busy} onClick={() => open(manifest.key)}>Reabrir</button>
                <button type="button" className="gg-btn gg-btn--secondary gg-btn--xs" disabled={busy}
                  onClick={() => void run("Lendo regiões do projeto…", async (signal) => {
                    const current = await projectManifest(manifest.key);
                    const { metadata } = await readProcessedMetadata(current, readProjectResource, signal);
                    setRegions({ key: manifest.key, items: metadata.partitions });
                    setStatus("");
                  })}>Regiões</button>
                <button type="button" className="gg-btn gg-btn--secondary gg-btn--xs" disabled={busy}
                  onClick={() => void run("Verificando recursos do pacote…", async (signal) => {
                    const current = await projectManifest(manifest.key);
                    const blob = await exportProjectPackage(current, readProjectResource, signal);
                    downloadFile(blob, "projeto-" + manifest.key.slice(0, 10) + ".akg", dialog.current ?? document.body);
                    setStatus("Pacote experimental exportado.");
                  })}>Exportar .akg</button>
                <button type="button" className="gg-btn gg-btn--ghost gg-btn--xs" disabled={busy}
                  onClick={() => setConfirm(manifest.key)}>Remover cache</button>
              </div>
              {regions?.key === manifest.key && (
                <div className="akg-project-regions-box">
                  <span className="akg-library-note">Abrir apenas uma região (representação parcial):</span>
                  <ul className="gg-project-regions">
                    {regions.items.map((region) => (
                      <li key={region.id}>
                        <button type="button" className="gg-btn gg-btn--ghost gg-btn--xs" disabled={busy}
                          onClick={() => open(manifest.key, region.id)}>
                          <span>{region.name}</span>
                          <span className="gg-mono gg-tabular">· {region.count} elementos</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {confirm === manifest.key && (
                <div className="gg-project-confirm">
                  <p>Os recursos não partilhados serão liberados. Suas vistas e preferências locais serão preservadas.</p>
                  <div className="gg-project-tools">
                    <button type="button" className="gg-btn gg-btn--secondary gg-btn--xs" disabled={busy}
                      onClick={() => void run("Removendo o cache…", async () => {
                        await removeProjectCache(manifest.key);
                        setConfirm(undefined);
                        await refresh();
                        setStatus("Cache removido.");
                      })}>Confirmar remoção</button>
                    <button type="button" className="gg-btn gg-btn--ghost gg-btn--xs" disabled={busy} onClick={() => setConfirm(undefined)}>Voltar</button>
                  </div>
                </div>
              )}
            </article>
          ))}
        </section>
      </div>
    </div>
  </dialog>;
}
