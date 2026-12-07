"use client";

import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import { useI18n } from "../../../lib/akg/i18n/provider";
import type { ImportedScene } from "../../../lib/geogen/importers/akg-gltf";
import { exportProjectPackage, openProjectPackage } from "../../../lib/geogen/projects/portable";
import {
  prepareProject,
  readProcessedMetadata,
  restoreProject,
  type Partition,
} from "../../../lib/geogen/projects/representation";
import {
  listProjects,
  markProjectOpened,
  projectManifest,
  publishProject,
  readProjectResource,
  removeProjectCache,
} from "../../../lib/geogen/projects/storage";
import { libraryHint } from "../../../lib/geogen/projects/source";
import { projectLimits, type PreparationPolicy } from "../../../lib/geogen/projects/resources";
import { downloadFile } from "./download-file";
import { CloseIcon, LibraryIcon } from "./icons";

type Listing = Awaited<ReturnType<typeof listProjects>>;

export default function ProjectLibrary({
  active,
  close,
  activate,
  closeModel,
}: {
  active?: ImportedScene;
  close: () => void;
  activate: (scene: ImportedScene) => void;
  closeModel: () => void;
}) {
  const { messages, t, format } = useI18n();
  const lib = messages.common.library;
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
  const refresh = useCallback(async () => {
    setListing(await listProjects());
  }, []);

  useEffect(() => {
    const element = dialog.current;
    const trigger = document.activeElement;
    element?.showModal();
    let mounted = true;
    void listProjects()
      .then((result) => {
        if (mounted) setListing(result);
      })
      .catch((cause: Error) => {
        if (mounted) setError(cause.message);
      });
    void navigator.storage
      ?.estimate()
      .then((estimate) => {
        if (mounted) setQuota(estimate.quota);
      })
      .catch(() => {});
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
      if (controller.signal.aborted) setStatus(lib.status.cancelled);
      else {
        setStatus("");
        setError(cause instanceof Error ? cause.message : messages.errors.viewer.operationFailed);
      }
    } finally {
      operation.current = null;
      setBusy(false);
      setProgress(undefined);
    }
  }

  const retainedBytes =
    (active?.complexity.estimatedGeometryBytes ?? 0) +
    (active?.complexity.estimatedTextureGpuBytes ?? 0);
  const usedRatio = listing
    ? Math.min(1, listing.uniqueBytes / Math.max(1, projectLimits.storageBytes))
    : 0;

  function open(key: string, partition?: string) {
    void run(lib.status.reopening, async (signal) => {
      const manifest = await projectManifest(key);
      const result = await restoreProject(manifest, readProjectResource, {
        signal,
        partition,
        retainedBytes,
        onProgress: setProgress,
      });
      void markProjectOpened(key).catch(() => {});
      activate(result);
      close();
    });
  }

  function importPackage(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!selected) return;
    void run(lib.status.openingPackage, async (signal) => {
      const { manifest, read } = await openProjectPackage(selected);
      const result = await restoreProject(manifest, read, {
        signal,
        retainedBytes,
        onProgress: setProgress,
      });
      activate(result);
      close();
    });
  }

  return (
    <dialog
      ref={dialog}
      className="gg-dialog gg-project-library"
      aria-labelledby="gg-project-library-title"
      onCancel={(event) => {
        event.preventDefault();
        if (operation.current) operation.current.abort();
        else close();
      }}
    >
      <div className="gg-dialog__surface">
        <div className="gg-dialog__header">
          <div className="akg-library-title-group">
            <LibraryIcon size={16} strokeWidth={1.75} aria-hidden="true" />
            <h2 id="gg-project-library-title" className="gg-dialog__title">
              {lib.title}
            </h2>
            <span className="gg-badge gg-badge--neutral gg-mono">{lib.deviceStorage}</span>
          </div>
          <button
            type="button"
            autoFocus
            className="gg-btn gg-btn--ghost gg-btn--icon-sm"
            aria-label={lib.closeAria}
            onClick={close}
          >
            <CloseIcon size={16} strokeWidth={1.75} />
          </button>
        </div>
        <div className="gg-dialog__body">
          <p className="akg-library-intro">{lib.intro}</p>

          <section className="gg-dialog__section akg-library-prep" aria-label={lib.prepAria}>
            {active && (
              <div className="akg-library-active">
                <div className="akg-library-active__meta">
                  <strong>{active.sceneGraph.projectTitle || active.sceneGraph.fileName}</strong>
                  <div className="akg-library-badges">
                    <span className="gg-badge akg-prov-tag akg-prov-tag--native gg-mono">
                      {active.data.source.format.toUpperCase()}
                    </span>
                    {active.processedProject?.policy === "tablet" && (
                      <span className="gg-badge akg-prov-tag akg-prov-tag--approx">
                        {lib.tabletVariant}
                      </span>
                    )}
                    {active.processedProject?.partition && (
                      <span className="gg-badge akg-prov-tag akg-prov-tag--approx">
                        {lib.partialRep}
                      </span>
                    )}
                  </div>
                </div>
                <div className="gg-project-tools">
                  <label>
                    <span>{lib.prepVariant}</span>
                    <select
                      className="gg-input"
                      value={policy}
                      disabled={busy}
                      onChange={(event) => setPolicy(event.currentTarget.value as PreparationPolicy)}
                    >
                      <option value="full" disabled={active.processedProject?.policy === "tablet"}>
                        {lib.fullFidelity}
                      </option>
                      <option value="tablet">{lib.tabletOption}</option>
                    </select>
                  </label>
                  <p className="akg-library-note">{lib.variantNote}</p>
                  <button
                    type="button"
                    className="gg-btn gg-btn--primary"
                    disabled={busy || Boolean(active.processedProject?.partition)}
                    onClick={() =>
                      void run(lib.status.preparing, async (signal) => {
                        const prepared = await prepareProject(active, policy, {
                          signal,
                          onProgress: setProgress,
                        });
                        await publishProject(prepared, signal);
                        try {
                          localStorage.setItem(libraryHint, "1");
                        } catch {
                          /* library remains available through IndexedDB */
                        }
                        await refresh();
                        setStatus(
                          t("common.library.status.prepared", {
                            size: format.bytes(prepared.manifest.storedBytes),
                          })
                        );
                      })
                    }
                  >
                    {lib.prepareBtn}
                  </button>
                  <button
                    type="button"
                    className="gg-btn gg-btn--secondary"
                    disabled={busy}
                    onClick={closeModel}
                  >
                    {lib.closeModelBtn}
                  </button>
                </div>
              </div>
            )}
            <div className="akg-library-pkg-row">
              <button
                type="button"
                className="gg-btn gg-btn--secondary"
                disabled={busy}
                onClick={() => file.current?.click()}
              >
                {lib.openPackageBtn}
              </button>
              <span className="akg-library-note">{lib.packageNote}</span>
              <input type="file" accept=".akg" ref={file} hidden onChange={importPackage} />
            </div>
          </section>

          {status && (
            <div className="akg-library-status" aria-live="polite" role="status">
              {status}
            </div>
          )}
          {busy && (
            <div className="akg-library-progress">
              <progress aria-label={lib.progressAria} max={1} value={progress} />
              <button
                type="button"
                className="gg-btn gg-btn--secondary gg-btn--xs"
                onClick={() => operation.current?.abort()}
              >
                {lib.cancelOp}
              </button>
            </div>
          )}
          {error && (
            <p className="akg-library-error" role="alert">
              {error}
            </p>
          )}

          <section className="gg-dialog__section" aria-label={lib.storageAria}>
            <div className="akg-library-head">
              <h3 className="gg-section-index">{lib.heading}</h3>
              {listing && (
                <span className="gg-mono gg-tabular akg-library-count">
                  {t("common.library.projectCount", { count: listing.rows.length })}
                </span>
              )}
            </div>
            {listing && (
              <div className="akg-storage-meter">
                <div className="akg-storage-meter__track" aria-hidden="true">
                  <div
                    className="akg-storage-meter__fill"
                    style={{ width: `${Math.max(2, Math.round(usedRatio * 100))}%` }}
                  />
                </div>
                <p className="akg-storage-meter__label gg-mono gg-tabular">
                  {t("common.library.storageUsage", {
                    used: format.bytes(listing.uniqueBytes),
                    limit: format.bytes(projectLimits.storageBytes),
                  })}
                  {quota ? t("common.library.browserQuota", { quota: format.bytes(quota) }) : ""}
                </p>
              </div>
            )}
            {listing?.rows.length === 0 && <p className="akg-library-empty">{lib.empty}</p>}
            {listing?.rows.map(({ manifest, openedAt }) => (
              <article className="gg-project-entry" key={manifest.key}>
                <div className="akg-project-entry__head">
                  <h4>{manifest.name}</h4>
                  <div className="akg-library-badges">
                    <span className="gg-badge akg-prov-tag akg-prov-tag--native gg-mono">
                      {manifest.identity.format.toUpperCase()}
                    </span>
                    <span
                      className={`gg-badge akg-prov-tag ${
                        manifest.identity.texture === "tablet"
                          ? "akg-prov-tag--approx"
                          : "akg-prov-tag--derived"
                      }`}
                    >
                      {manifest.identity.texture === "full" ? lib.fullFidelity : lib.tabletVariant}
                    </span>
                  </div>
                </div>
                <p className="akg-project-entry__stats gg-mono gg-tabular">
                  <span>{t("common.library.cacheSize", { size: format.bytes(manifest.storedBytes) })}</span>
                  <span>{t("common.library.sourceSize", { size: format.bytes(manifest.sourceBytes) })}</span>
                  <span>{t("common.library.openedAt", { date: format.date(openedAt) })}</span>
                </p>
                <div className="gg-project-tools">
                  <button
                    type="button"
                    className="gg-btn gg-btn--primary gg-btn--xs"
                    disabled={busy}
                    onClick={() => open(manifest.key)}
                  >
                    {lib.reopen}
                  </button>
                  <button
                    type="button"
                    className="gg-btn gg-btn--secondary gg-btn--xs"
                    disabled={busy}
                    onClick={() =>
                      void run(lib.status.readingRegions, async (signal) => {
                        const current = await projectManifest(manifest.key);
                        const { metadata } = await readProcessedMetadata(
                          current,
                          readProjectResource,
                          signal
                        );
                        setRegions({ key: manifest.key, items: metadata.partitions });
                        setStatus("");
                      })
                    }
                  >
                    {lib.regions}
                  </button>
                  <button
                    type="button"
                    className="gg-btn gg-btn--secondary gg-btn--xs"
                    disabled={busy}
                    onClick={() =>
                      void run(lib.status.exportingPackage, async (signal) => {
                        const current = await projectManifest(manifest.key);
                        const blob = await exportProjectPackage(
                          current,
                          readProjectResource,
                          signal
                        );
                        downloadFile(
                          blob,
                          "projeto-" + manifest.key.slice(0, 10) + ".akg",
                          dialog.current ?? document.body
                        );
                        setStatus(lib.status.exportedPackage);
                      })
                    }
                  >
                    {lib.exportAkg}
                  </button>
                  <button
                    type="button"
                    className="gg-btn gg-btn--ghost gg-btn--xs"
                    disabled={busy}
                    onClick={() => setConfirm(manifest.key)}
                  >
                    {lib.removeCache}
                  </button>
                </div>
                {regions?.key === manifest.key && (
                  <div className="akg-project-regions-box">
                    <span className="akg-library-note">{lib.openRegionHint}</span>
                    <ul className="gg-project-regions">
                      {regions.items.map((region) => (
                        <li key={region.id}>
                          <button
                            type="button"
                            className="gg-btn gg-btn--ghost gg-btn--xs"
                            disabled={busy}
                            onClick={() => open(manifest.key, region.id)}
                          >
                            <span>{region.name}</span>
                            <span className="gg-mono gg-tabular">
                              {t("common.library.elementsCount", { count: region.count })}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {confirm === manifest.key && (
                  <div className="gg-project-confirm">
                    <p>{lib.confirmRemoveText}</p>
                    <div className="gg-project-tools">
                      <button
                        type="button"
                        className="gg-btn gg-btn--secondary gg-btn--xs"
                        disabled={busy}
                        onClick={() =>
                          void run(lib.status.removingCache, async () => {
                            await removeProjectCache(manifest.key);
                            setConfirm(undefined);
                            await refresh();
                            setStatus(lib.status.removedCache);
                          })
                        }
                      >
                        {lib.confirmRemoveBtn}
                      </button>
                      <button
                        type="button"
                        className="gg-btn gg-btn--ghost gg-btn--xs"
                        disabled={busy}
                        onClick={() => setConfirm(undefined)}
                      >
                        {messages.common.actions.cancel}
                      </button>
                    </div>
                  </div>
                )}
              </article>
            ))}
          </section>
        </div>
      </div>
    </dialog>
  );
}
