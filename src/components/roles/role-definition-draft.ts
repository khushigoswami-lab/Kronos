import type { RoleDefinition, RoleMappingInput, SlideDisplayMode } from "@/hooks/useRoleDefinitions";
import type { SlideDefinition } from "@/hooks/useSlideDefinitions";
import { isCompatibleDesignationTemplate } from "@/lib/ppt/designation-template-registry";
import { createRoleLinkDraft, collectRoleLinkOperations, type RoleLinkDraft } from "./role-slide-link-draft";
/** New links follow the role's one subtitle setting; links already saved keep what they store. */
export function applyRoleDisplayModeToNewLinks(draft: RoleLinkDraft[], mode: SlideDisplayMode): RoleLinkDraft[] {
  return draft.map((entry) => ({ ...entry, role: { ...entry.role, displayMode: mode }, candidates: entry.candidates.map((row) => row.source === "current" ? row : { ...row, displayMode: mode }) }));
}
export function initialRoleDefinitionDraft(role: RoleDefinition | undefined, slides: SlideDefinition[], roles: RoleDefinition[], chapterId: string, defaultMode?: SlideDisplayMode): RoleLinkDraft[] {
  const roleMode: SlideDisplayMode = role?.displayMode ?? defaultMode ?? "COMPANY_INFO";
  slides = slides.filter((slide) => slide.chapterId === chapterId); roles = roles.filter((item) => item.chapterId === chapterId);
  const current = role?.slideMappings ?? [];
  const known = new Map(slides.map((slide) => [slide.slideKey, slide]));
  const rows = [...current.map((row) => ({ ...row, current: true })), ...slides.filter((slide) => slide.slideType === "DESIGNATION" && !((slide as SlideDefinition & { isArchived?: boolean }).isArchived) && !current.some((row) => row.slideId === slide.slideKey)).map((slide, index) => ({ slideId: slide.slideKey, templateKey: slide.templateKey || null, displayOrder: current.length + index, displayMode: roleMode, current: false }))];
  const id = role?.id ?? "new-role-draft"; // React draft identity only; never a persisted ID or signed request.
  return createRoleLinkDraft([{ role: { id, name: role?.name ?? "New role", slug: role?.slug ?? "", displayMode: roleMode, defaultTemplateSlug: role?.defaultTemplateSlug ?? null, isActive: role?.isActive ?? true, mappingRevision: role?.mappingRevision ?? 0, updatedAt: role?.updatedAt ?? "", mappings: current.map((row) => ({ ...row, templateKey: row.templateKey ?? null })) }, defaultVersionId: null, skipped: false, candidates: rows.map((row) => {
    const slide = known.get(row.slideId); const owner = roles.find((item) => item.id !== role?.id && item.slideMappings.some((mapping) => mapping.slideId === row.slideId));
    const compatible = !!slide && slide.slideType === "DESIGNATION" && !(slide as SlideDefinition & { isArchived?: boolean }).isArchived;
    return { slideId: row.slideId, label: slide?.label ?? row.slideId, templateKey: row.templateKey ?? null, displayMode: row.displayMode, displayOrder: row.displayOrder, source: row.current ? "current" : "name-match", selected: false, owner: owner ? { slideId: row.slideId, roleId: owner.id, roleName: owner.name } : null, compatible, needsTemplate: !row.templateKey || !isCompatibleDesignationTemplate(row.templateKey, "DESIGNATION", row.displayMode, row.slideId) };
  }) }]);
}
export function roleDefinitionDraftMappings(draft: RoleLinkDraft[], persisted: boolean): RoleMappingInput[] | undefined {
  const entry = draft[0];
  if (persisted) return collectRoleLinkOperations(draft).operations[0]?.mappings;
  return entry.candidates.filter((row) => row.selected).map((row) => {
    if (!row.compatible || row.owner || !row.templateKey || !isCompatibleDesignationTemplate(row.templateKey, "DESIGNATION", row.displayMode, row.slideId)) throw new Error("Review the selected designation links.");
    return { slideId: row.slideId, templateKey: row.templateKey, displayOrder: row.displayOrder, displayMode: row.displayMode };
  });
}
