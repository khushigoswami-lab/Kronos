import { resolveCategorySubtitle as _resolveCategorySubtitle } from "./resolve-category-subtitle.mjs";

export interface CategorySources {
  presentingCategory: string | null | undefined;
  bniCategory: string | null | undefined;
  memberCategory: string | null | undefined;
}

export function resolveCategorySubtitle(opts: CategorySources): string {
  return _resolveCategorySubtitle(opts) as string;
}
