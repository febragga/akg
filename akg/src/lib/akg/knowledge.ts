import type { ModelScope } from "./model";

export type KnowledgeValue =
  | { type: "text"; value: string }
  | { type: "boolean"; value: boolean }
  | { type: "number"; value: number; unit: string | null }
  | { type: "classification"; scheme: string; code: string };

export type KnowledgeScope =
  | { level: "model"; projectId: ModelScope["projectId"]; modelId: ModelScope["modelId"] }
  | { level: "revision"; model: ModelScope };

export type KnowledgeProvenance =
  | { kind: "source"; field: string }
  | { kind: "derived"; method: string; version: string }
  | { kind: "user"; recordedAt: string };

export type CustomPropertyDefinition = {
  id: string;
  label: string;
  type: KnowledgeValue["type"];
  unit: string | null;
};

export type KnowledgeAssignment = {
  definitionId: string;
  scope: KnowledgeScope;
  entityIds: readonly string[];
  value: KnowledgeValue;
  provenance: KnowledgeProvenance;
};
