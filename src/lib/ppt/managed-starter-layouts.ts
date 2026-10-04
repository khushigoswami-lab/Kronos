import { SLIDE_TEMPLATE_MAP } from "../ppt-slides";
import {
  MANAGED_LAYOUT_CATALOG,
  createManagedLayoutDocument,
  type ManagedLayoutCatalogEntry,
} from "./managed-layout-catalog";
import type { MasterLayoutDocument } from "./master-layout";

export interface PlannedManagedStarterLayout {
  catalogId: string;
  name: string;
  document: MasterLayoutDocument;
  slideKeys: string[];
}

export function planManagedStarterLayouts(input: {
  slides: readonly { slideKey: string; templateKey: string | null }[];
  roleMappings: readonly { slideId: string; templateKey: string | null }[];
}): PlannedManagedStarterLayout[] {
  const roleMappingBySlideId = new Map<string, string>();
  for (const mapping of input.roleMappings) {
    const trimmed = mapping.templateKey?.trim();
    if (trimmed && !roleMappingBySlideId.has(mapping.slideId)) {
      roleMappingBySlideId.set(mapping.slideId, trimmed);
    }
  }

  const groups = new Map<string, { choice: ManagedLayoutCatalogEntry; slideKeys: string[] }>();

  for (const slide of input.slides) {
    const roleFamily = roleMappingBySlideId.get(slide.slideKey);
    const defFamily = slide.templateKey?.trim();
    const fallbackFamily = SLIDE_TEMPLATE_MAP[slide.slideKey]?.trim();

    const family = roleFamily || defFamily || fallbackFamily;
    if (!family) {
      continue;
    }

    const choice = MANAGED_LAYOUT_CATALOG.find((entry) => entry.templateKey === family);
    if (!choice) {
      continue;
    }

    const existingGroup = groups.get(choice.id);
    if (existingGroup) {
      existingGroup.slideKeys.push(slide.slideKey);
    } else {
      groups.set(choice.id, {
        choice,
        slideKeys: [slide.slideKey],
      });
    }
  }

  return Array.from(groups.values()).map((group) => ({
    catalogId: group.choice.id,
    name: `BNI — ${group.choice.name}`,
    document: createManagedLayoutDocument(group.choice.id),
    slideKeys: group.slideKeys,
  }));
}
