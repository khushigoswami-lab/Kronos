import { describe, expect, it } from "vitest";
import type { RoleDefinition } from "@/hooks/useRoleDefinitions";
import type { SlideDefinition } from "@/hooks/useSlideDefinitions";
import { applyRoleDisplayModeToNewLinks, initialRoleDefinitionDraft, roleDefinitionDraftMappings } from "../role-definition-draft";
import { changeDraftCandidate, replaceDraftRole } from "../role-slide-link-draft";
const slides = Array.from({ length: 17 }, (_, index) => ({ id: `slide-${index}`, chapterId: "chapter-a", slideKey: `custom_${index}`, label: `Sponsor ${index}`, slideType: "DESIGNATION", templateKey: "sponsor_card" })) as SlideDefinition[];
const role = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", chapterId: "chapter-a", name: "Sponsor", slug: "sponsor", isActive: true, slideMappings: [], mappingRevision: 4, updatedAt: "2026-01-01", defaultTemplateSlug: null } as unknown as RoleDefinition;
describe("role editor draft candidate and atomic payload contract", () => {
  it("shows every exact owned custom designation and leaves name suggestions unchecked", () => { const draft = initialRoleDefinitionDraft(undefined, [...slides, { ...slides[0], chapterId: "foreign", slideKey: "foreign" }], [], "chapter-a"); expect(draft[0].candidates).toHaveLength(17); expect(draft[0].candidates.every((row) => !row.selected)).toBe(true); expect(roleDefinitionDraftMappings(draft, false)).toEqual([]); });
  it("an existing unmapped role submits a selected complete atomic mapping set with its actual revision", () => { let draft = initialRoleDefinitionDraft(role, slides, [role], "chapter-a"); expect(roleDefinitionDraftMappings(draft, true)).toBeUndefined(); draft = changeDraftCandidate(draft, role.id, "custom_16", { selected: true }); expect(roleDefinitionDraftMappings(draft, true)).toEqual([{ slideId: "custom_16", templateKey: "sponsor_card", displayOrder: 16, displayMode: "COMPANY_INFO" }]); });
  it("current inherited mappings remain omitted from metadata-only saves and require explicit supported replacement", () => { const mapped = { ...role, slideMappings: [{ id: "map", slideId: "custom_0", templateKey: null, displayOrder: 3, displayMode: "ROLE_TITLE" as const }] }; let draft = initialRoleDefinitionDraft(mapped, slides, [mapped], "chapter-a"); expect(roleDefinitionDraftMappings(draft, true)).toBeUndefined(); draft = replaceDraftRole(draft, role.id, true); expect(() => roleDefinitionDraftMappings(draft, true)).toThrow(/supported template/); draft = changeDraftCandidate(draft, role.id, "custom_0", { templateKey: "presenter_card" }); expect(roleDefinitionDraftMappings(draft, true)?.[0]).toMatchObject({ slideId: "custom_0", templateKey: "presenter_card", displayOrder: 3 }); });
  it("new link candidates default to the role's display mode and a changed mode applies to unsaved links only", () => {
    const named = { ...role, displayMode: "MEMBER_NAME" } as unknown as RoleDefinition;
    let draft = initialRoleDefinitionDraft(named, slides, [named], "chapter-a");
    expect(draft[0].candidates.every((row) => row.displayMode === "MEMBER_NAME")).toBe(true);
    draft = changeDraftCandidate(draft, role.id, "custom_16", { selected: true });
    expect(roleDefinitionDraftMappings(draft, true)).toEqual([expect.objectContaining({ slideId: "custom_16", displayMode: "MEMBER_NAME" })]);
    expect(roleDefinitionDraftMappings(applyRoleDisplayModeToNewLinks(draft, "BLANK"), true)).toEqual([expect.objectContaining({ slideId: "custom_16", displayMode: "BLANK" })]);
    const fresh = initialRoleDefinitionDraft(undefined, slides, [], "chapter-a", "COMPANY_ONLY");
    expect(fresh[0].candidates.every((row) => row.displayMode === "COMPANY_ONLY")).toBe(true);
    const mapped = { ...named, slideMappings: [{ id: "m", slideId: "custom_0", templateKey: "sponsor_card", displayOrder: 0, displayMode: "ROLE_TITLE" as const }] } as unknown as RoleDefinition;
    let current = initialRoleDefinitionDraft(mapped, slides, [mapped], "chapter-a");
    current = replaceDraftRole(current, role.id, true);
    expect(roleDefinitionDraftMappings(applyRoleDisplayModeToNewLinks(current, "BLANK"), true)?.find((row) => row.slideId === "custom_0")).toMatchObject({ displayMode: "ROLE_TITLE" });
  });
});