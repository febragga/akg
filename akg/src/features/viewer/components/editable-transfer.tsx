"use client";

import { useRef, useState } from "react";
import { editableLimits } from "../state/editable-project";
import { useEditable } from "../state/editable-store";
import { downloadFile } from "./download-file";

export function exportEditableProject() {
  const project = useEditable.getState().project;
  if (project) downloadFile(new Blob([JSON.stringify(project)], { type: "application/json" }), "akg-estado-editavel.json");
}

export function EditableTransfer() {
  const picker = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState("");
  return <>
    <div className="akg-toolkit-actions">
      <button type="button" onClick={exportEditableProject}>Exportar estado JSON</button>
      <button type="button" onClick={() => picker.current?.click()}>Importar estado JSON</button>
      <input ref={picker} type="file" hidden accept=".json,application/json" onChange={async (event) => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = "";
        if (!file) return;
        const scope = useEditable.getState().project?.scope;
        try {
          if (file.size > editableLimits.bytes) throw new Error("Estado editável acima de 3 MiB.");
          const text = await file.text();
          if (scope !== useEditable.getState().project?.scope) throw new Error("O modelo mudou durante a leitura.");
          useEditable.getState().importText(text);
          setMessage("Registros importados.");
        } catch (error) {
          setMessage(error instanceof Error ? error.message : "Falha na importação.");
        }
      }} />
    </div>
    {message && <p role="status">{message}</p>}
  </>;
}
