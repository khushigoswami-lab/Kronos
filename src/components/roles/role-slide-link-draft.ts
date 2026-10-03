import type { SuggestedRoleLinks, SlideLinkCandidate } from "@/lib/ppt/role-slide-link-suggestions";
import { bulkApplyRequestSchema, type MappingOperation } from "@/lib/ppt/role-slide-link-contract";
import { isCompatibleDesignationTemplate, DESIGNATION_TEMPLATE_KEYS } from "@/lib/ppt/designation-template-registry";
export type DraftSlideLinkCandidate = SlideLinkCandidate & { removeConfirmed: boolean };
export type RoleLinkDraft = Omit<SuggestedRoleLinks, "candidates"> & { replace: boolean; candidates: DraftSlideLinkCandidate[] };
export function applyTemplateToSelected(draft: RoleLinkDraft[], templateKey: string): { draft: RoleLinkDraft[]; appliedCount: number; skippedCount: number } {
  if (!DESIGNATION_TEMPLATE_KEYS.includes(templateKey as typeof DESIGNATION_TEMPLATE_KEYS[number])) throw new Error("Choose a supported general designation template.");
  let appliedCount = 0; let skippedCount = 0;
  const next = draft.map((entry) => ({ ...entry, candidates: entry.candidates.map((row) => {
    if (!row.selected) return row;
    if ((entry.role.mappings.length > 0 && !entry.replace) || !row.compatible || row.owner || !isCompatibleDesignationTemplate(templateKey, "DESIGNATION", row.displayMode, row.slideId)) { skippedCount++; return row; }
    appliedCount++; return { ...row, templateKey, needsTemplate: false };
  }) }));
  return { draft: next, appliedCount, skippedCount };
}
export const canSelectDraftCandidate = (row: SlideLinkCandidate) => row.compatible && !row.owner && !!row.templateKey && isCompatibleDesignationTemplate(row.templateKey, "DESIGNATION", row.displayMode, row.slideId);
export function createRoleLinkDraft(roles: SuggestedRoleLinks[]): RoleLinkDraft[] {
  return roles.map((entry) => ({ ...structuredClone(entry), replace: false, candidates: entry.candidates.map((row) => ({ ...row, removeConfirmed: false, selected: entry.role.mappings.length === 0 && row.selected && canSelectDraftCandidate(row) })) }));
}
export function replaceDraftRole(draft: RoleLinkDraft[], roleId: string, replace: boolean): RoleLinkDraft[] {
  return draft.map((entry) => entry.role.id !== roleId ? entry : { ...entry, replace,
    candidates: entry.candidates.map((row) => ({ ...row, removeConfirmed: false, selected: replace && canSelectDraftCandidate(row) })) });
}
export function changeDraftCandidate(draft: RoleLinkDraft[], roleId: string, slideId: string, patch: Partial<Pick<DraftSlideLinkCandidate, "selected" | "templateKey" | "displayMode" | "displayOrder" | "removeConfirmed">>): RoleLinkDraft[] {
  return draft.map((entry) => entry.role.id !== roleId ? entry : { ...entry, candidates: entry.candidates.map((row) => {
    if (row.slideId !== slideId) return row;
    const next = { ...row, ...patch }; next.needsTemplate = !next.templateKey || !isCompatibleDesignationTemplate(next.templateKey, "DESIGNATION", next.displayMode, next.slideId);
    if (patch.templateKey && entry.replace && row.source === "current" && row.needsTemplate && !next.needsTemplate) { next.selected = true; next.removeConfirmed = false; }
    if (next.removeConfirmed) next.selected = false;
    next.selected = next.selected && canSelectDraftCandidate(next) && (entry.role.mappings.length === 0 || entry.replace); return next;
  }) });
}
export function collectRoleLinkOperations(draft: RoleLinkDraft[]): { operations: MappingOperation[]; confirmedRoleIds: string[] } {
  for (const entry of draft) if (entry.replace) for (const row of entry.candidates) if (row.source === "current" && row.needsTemplate && !row.removeConfirmed) throw new Error(`Choose a supported template or explicitly remove the existing link for ${row.label}.`);
  const operations: MappingOperation[] = draft.filter((entry) => entry.replace || (entry.role.mappings.length === 0 && entry.candidates.some((row) => row.selected))).map((entry) => ({
    roleId: entry.role.id, expectedMappingRevision: entry.role.mappingRevision, mode: entry.replace ? "replace-confirmed" : "add-if-unmapped",
    mappings: entry.candidates.filter((row) => row.selected && canSelectDraftCandidate(row)).map((row) => ({ slideId: row.slideId, templateKey: row.templateKey!, displayOrder: row.displayOrder, displayMode: row.displayMode })),
  }));
  const confirmedRoleIds = operations.filter((entry) => entry.mode === "replace-confirmed").map((entry) => entry.roleId);
  if (!operations.length) return { operations, confirmedRoleIds };
  const parsed = bulkApplyRequestSchema.safeParse({ operations, confirmedRoleIds, idempotencyKey: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", previewToken: "pending-review" });
  if (!parsed.success) throw new Error(parsed.error.issues.map((issue) => issue.message).join(". "));
  return { operations: parsed.data.operations, confirmedRoleIds: parsed.data.confirmedRoleIds };
}
