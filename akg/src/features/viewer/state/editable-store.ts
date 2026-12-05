import { create } from "zustand";
import { sameSpatialScope, type SpatialReference, type SpatialScope } from "../../../lib/akg/spatial-reference";
import {
  editableLimits, emptyProject, parseEditableProject, type AdvancedMeasurement, type EditableProject, type Markup, type MarkupType,
} from "./editable-project";

export const noMeasurements: AdvancedMeasurement[] = [];
export const noMarkups: Markup[] = [];
const namespace = "akg:editable:v1:";
export const editableKey = (scope: SpatialScope) => namespace + JSON.stringify([scope.projectId, scope.modelId, scope.revisionId]);

type Draft = { type: MarkupType; anchors: SpatialReference[]; replace?: Markup; free: boolean };
interface EditableState {
  project: EditableProject | null;
  previous: Markup[];
  selected: string | null;
  draft: Draft | null;
  persisted: boolean;
  issue: string;
  load: (scope: SpatialScope | null) => void;
  change: (update: (project: EditableProject) => EditableProject) => boolean;
  importText: (text: string) => void;
  place: (anchor: SpatialReference) => void;
}

export const useEditable = create<EditableState>((set, get) => {
  let protect = false;
  let persistedRaw: string | null = null;
  return {
    project: null, previous: [], selected: null, draft: null, persisted: true, issue: "",
    load(scope) {
      let project = scope ? emptyProject(scope) : null;
      let issue = "";
      const previous: Markup[] = [];
      protect = false;
      persistedRaw = null;
      if (scope?.fingerprint) {
        try {
          const key = editableKey(scope);
          const raw = localStorage.getItem(key);
          persistedRaw = raw;
          if (raw) {
            const stored = parseEditableProject(raw);
            if (!sameSpatialScope(stored.scope, scope)) throw new Error();
            project = stored;
          }
          const prefix = namespace + JSON.stringify([scope.projectId]).slice(0, -1) + ",";
          for (let i = 0; i < localStorage.length && previous.length < editableLimits.markups; i++) {
            const other = localStorage.key(i);
            if (!other || other === key || !other.startsWith(prefix)) continue;
            try {
              const prior = parseEditableProject(localStorage.getItem(other) ?? "");
              if (prior.scope.projectId === scope.projectId) previous.push(...prior.markups);
            } catch { /* A damaged revision does not prevent opening this one. */ }
          }
        } catch {
          protect = true;
          issue = "O trabalho salvo não pôde ser lido. Exporte as novas edições ou importe um JSON válido para recuperar o armazenamento.";
        }
      } else if (scope) {
        issue = "Identidade da fonte indisponível. Exporte o trabalho antes de fechar.";
      }
      set({ project, previous: previous.slice(0, editableLimits.markups), issue, draft: null, selected: null,
        persisted: !protect && Boolean(scope?.fingerprint) });
    },
    change(update) {
      const { project } = get();
      if (!project) return false;
      const next = update(project);
      if (next === project) return false;
      const text = JSON.stringify(next);
      try {
        parseEditableProject(text);
      } catch (error) {
        set({ issue: error instanceof Error ? error.message : "Edição inválida." });
        return false;
      }
      if (project.scope.fingerprint && !protect) {
        try {
          const key = editableKey(project.scope);
          if (localStorage.getItem(key) !== persistedRaw) {
            set({ project: next, persisted: false, issue: "Outra aba alterou o estado salvo. Exporte estas edições para conciliar os arquivos." });
            return true;
          }
          localStorage.setItem(key, text);
          persistedRaw = text;
          set({ project: next, issue: "", persisted: true });
          return true;
        } catch {
          set({ issue: "O navegador não salvou esta edição. Exporte o JSON antes de fechar.", persisted: false, project: next });
          return true;
        }
      }
      set({ project: next, persisted: false });
      return true;
    },
    importText(text) {
      const incoming = parseEditableProject(text);
      const current = get().project;
      if (!current || !sameSpatialScope(current.scope, incoming.scope)) {
        throw new Error("O arquivo pertence a outro modelo ou revisão. Abra a revisão de origem para reimportar.");
      }
      const merge = <T,>(local: T[], imported: T[], id: (record: T) => string) => {
        const result = new Map(local.map((item) => [id(item), item]));
        for (const item of imported) if (!result.has(id(item))) result.set(id(item), item);
        return [...result.values()];
      };
      const wasProtected = protect;
      protect = false;
      const changed = get().change((project) => ({
        ...project,
        markups: merge(project.markups, incoming.markups, (m) => m.id),
        measurements: merge(project.measurements, incoming.measurements, (m) => m.result.id),
        presentation: merge(project.presentation, incoming.presentation, (s) => s.id),
        presentationTitle: project.presentation.length ? project.presentationTitle : incoming.presentationTitle,
      }));
      if (!changed) {
        protect = wasProtected;
        throw new Error(get().issue || "O arquivo não pôde ser importado.");
      }
    },
    place(anchor) {
      const { draft, project } = get();
      if (!draft || !project || !sameSpatialScope(anchor.scope, project.scope)) return;
      const anchors = [...draft.anchors, anchor];
      if ((draft.type === "arrow" || draft.type === "leader") && anchors.length === 1) {
        set({ draft: { ...draft, anchors } });
        return;
      }
      const now = new Date().toISOString();
      const prior = draft.replace;
      const inCurrent = prior && project.markups.some((m) => m.id === prior.id) &&
        sameSpatialScope(prior.anchors[0].scope, project.scope);
      const markup: Markup = {
        id: inCurrent ? prior.id : crypto.randomUUID(), type: draft.type,
        title: prior?.title ?? "Anotação " + (project.markups.length + 1), description: prior?.description ?? "",
        color: prior?.color ?? "#1685c4", status: prior?.status ?? "open", visible: prior?.visible ?? true,
        createdAt: prior?.createdAt ?? now, updatedAt: now, anchors,
      };
      if (get().change((doc) => ({ ...doc, markups: inCurrent ?
        doc.markups.map((item) => item.id === markup.id ? markup : item) : [...doc.markups, markup] }))) {
        set({ selected: markup.id, draft: null });
      }
    },
  };
});
