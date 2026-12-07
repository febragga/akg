"use client";

import { useRef, useState } from "react";
import { useI18n } from "../../../lib/akg/i18n/provider";
import { editableLimits } from "../state/editable-project";
import { useEditable } from "../state/editable-store";
import { downloadFile } from "./download-file";
import { DownloadIcon, UploadIcon } from "./icons";

export function exportEditableProject() {
  const project = useEditable.getState().project;
  if (project) {
    downloadFile(
      new Blob([JSON.stringify(project)], { type: "application/json" }),
      "akg-estado-editavel.json"
    );
  }
}

export function EditableTransfer() {
  const { messages } = useI18n();
  const picker = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState("");
  return (
    <div className="akg-transfer-block">
      <div className="akg-toolkit-actions">
        <button
          type="button"
          className="gg-btn gg-btn--secondary gg-btn--xs"
          onClick={exportEditableProject}
        >
          <DownloadIcon size={13} strokeWidth={1.75} aria-hidden="true" />
          <span>{messages.viewer.transfer.exportJson}</span>
        </button>
        <button
          type="button"
          className="gg-btn gg-btn--secondary gg-btn--xs"
          onClick={() => picker.current?.click()}
        >
          <UploadIcon size={13} strokeWidth={1.75} aria-hidden="true" />
          <span>{messages.viewer.transfer.importJson}</span>
        </button>
        <input
          ref={picker}
          type="file"
          hidden
          accept=".json,application/json"
          onChange={async (event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (!file) return;
            const scope = useEditable.getState().project?.scope;
            try {
              if (file.size > editableLimits.bytes) {
                throw new Error(messages.errors.editable.aboveLimit);
              }
              const text = await file.text();
              if (scope !== useEditable.getState().project?.scope) {
                throw new Error(messages.errors.editable.modelChanged);
              }
              useEditable.getState().importText(text);
              setMessage(messages.viewer.transfer.imported);
            } catch (error) {
              setMessage(
                error instanceof Error ? error.message : messages.errors.editable.importFailed
              );
            }
          }}
        />
      </div>
      {message && (
        <p className="akg-transfer-status" role="status">
          {message}
        </p>
      )}
    </div>
  );
}
