import { resolveCategorySubtitle as _resolveCategorySubtitle, categoryLeaf as _categoryLeaf } from "./resolve-category-subtitle.mjs";

export interface CategorySources {
  presentingCategory: string | null | undefined;
  bniCategory: string | null | undefined;
  memberCategory: string | null | undefined;
}

export function resolveCategorySubtitle(opts: CategorySources): string {
  return _resolveCategorySubtitle(opts) as string;
}

export function categoryLeaf(value: string | null | undefined): string {
  return _categoryLeaf(value) as string;
}
