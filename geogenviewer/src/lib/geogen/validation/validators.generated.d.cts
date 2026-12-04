import type { ValidateFunction } from "ajv";

declare const validators: Readonly<Record<
  "manifest" | "organization" | "inspection" | "documentation" | "comparison" | "fabrication",
  ValidateFunction
>>;
export = validators;
