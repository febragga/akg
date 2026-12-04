import type { ValidateFunction } from "ajv";
import validators from "./validators.generated.cjs";

export function getValidator<T>(key: keyof typeof validators): ValidateFunction<T> {
  return validators[key] as ValidateFunction<T>;
}
