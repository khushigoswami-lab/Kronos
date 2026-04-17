import { canRoleLinkToSlide as _canRoleLinkToSlide } from "./designation-slide-validation.mjs";

export type SlideTypeForValidation =
  | "DESIGNATION"
  | "RULES_BASED"
  | "DATA_DRIVEN"
  | "STATIC"
  | undefined;
export type LinkValidationResult = { ok: true } | { ok: false; reason: string };

export function canRoleLinkToSlide(input: {
  slideType: SlideTypeForValidation;
}): LinkValidationResult {
  return _canRoleLinkToSlide(input) as LinkValidationResult;
}
