import { describe, expect, it } from "vitest";
import { createRoleLinkDraft, replaceDraftRole, changeDraftCandidate, collectRoleLinkOperations, applyTemplateToSelected } from "../role-slide-link-draft";
import type { SuggestedRoleLinks, SlideLinkCandidate } from "@/lib/ppt/role-slide-link-suggestions";
const uuid = (index: number) => `aaaaaaaa-aaaa-4aaa-8aaa-${String(index).padStart(12, "0")}`;
const candidate = (index: number, patch: Partial<SlideLinkCandidate> = {}): SlideLinkCandidate => ({ slideId: `custom_fixture_${index}`, label: `Candidate ${index}`, displayOrder: index, displayMode: "ROLE_TITLE", templateKey: "sponsor_card", source: "consumed-default", selected: true, owner: null, needsTemplate: false, compatible: true, ...patch });
const role = (index = 1, candidates = [candidate(index)], mapped = false): SuggestedRoleLinks => ({ role: { id: uuid(index), name: `Role ${index}`, slug: `role-${index}`, defaultTemplateSlug: null, isActive: true, mappingRevision: 4, updatedAt: "2026-10-03T00:00:00Z", mappings: mapped ? candidates.map(({ slideId, displayOrder, displayMode, templateKey }) => ({ slideId, displayOrder, displayMode, templateKey })) : [] }, candidates, defaultVersionId: null, skipped: false });
describe("complete reviewed UI draft operations", () => {
  it("bulk template change applies every selected compatible row, preserves unselected/current-skip rows and reports incompatible skips", () => {
    const draft = createRoleLinkDraft([role(1, [candidate(1), candidate(2, { selected: false }), candidate(3)]), role(2, [candidate(4, { source: "current" })], true)]);
    draft[0].candidates[2].compatible = false; const before = structuredClone(draft);
    const result = applyTemplateToSelected(draft, "presenter_card"); expect(result.appliedCount).toBe(1); expect(result.skippedCount).toBe(1); expect(result.draft[0].candidates[0].templateKey).toBe("presenter_card"); expect(result.draft[0].candidates[1].templateKey).toBe("sponsor_card"); expect(result.draft[1]).toEqual(before[1]); expect(draft).toEqual(before);
  });
  it("bulk templates never introduce an arbitrary or generalized title-only choice", () => {
    const draft = createRoleLinkDraft([role()]); expect(() => applyTemplateToSelected(draft, "title_only")).toThrow(/supported|general|template/i); expect(() => applyTemplateToSelected(draft, "custom_unsafe")).toThrow(/supported|template/i);
  });
  it("retains all17 candidates and all27 selected roles without truncating", () => {
    const draft = createRoleLinkDraft([role(1, Array.from({ length: 17 }, (_, i) => candidate(i)))]); expect(draft[0].candidates).toHaveLength(17); expect(collectRoleLinkOperations(draft).operations[0].mappings).toHaveLength(17);
    expect(collectRoleLinkOperations(createRoleLinkDraft(Array.from({ length: 27 }, (_, i) => role(i + 1)))).operations).toHaveLength(27);
  });
  it("keeps customized current mappings skipped until explicit replacement and retains every reviewed field", () => {
    const source = role(1, [candidate(1, { source: "current", selected: false, displayOrder: 9, displayMode: "BLANK" })], true); const draft = createRoleLinkDraft([source]);
    expect(collectRoleLinkOperations(draft).operations).toEqual([]); const replacing = replaceDraftRole(draft, uuid(1), true);
    expect(collectRoleLinkOperations(replacing)).toEqual({ confirmedRoleIds: [uuid(1)], operations: [{ roleId: uuid(1), expectedMappingRevision: 4, mode: "replace-confirmed", mappings: [{ slideId: "custom_fixture_1", displayOrder: 9, displayMode: "BLANK", templateKey: "sponsor_card" }] }] });
    expect(source.candidates[0].selected).toBe(false);
  });
  it("permits an explicitly reviewed empty replacement, and unchecking replacement skips it again", () => {
    let draft = replaceDraftRole(createRoleLinkDraft([role(1, [candidate(1)], true)]), uuid(1), true); draft = changeDraftCandidate(draft, uuid(1), "custom_fixture_1", { selected: false });
    expect(collectRoleLinkOperations(draft).operations[0].mappings).toEqual([]); expect(collectRoleLinkOperations(replaceDraftRole(draft, uuid(1), false)).operations).toEqual([]);
  });
  it("requires a custom template choice before selection and never rewrites the source snapshot", () => {
    const source = role(1, [candidate(1, { templateKey: null, selected: false, needsTemplate: true, source: "name-match" })]); let draft = createRoleLinkDraft([source]);
    draft = changeDraftCandidate(draft, uuid(1), "custom_fixture_1", { selected: true }); expect(collectRoleLinkOperations(draft).operations).toEqual([]);
    draft = changeDraftCandidate(draft, uuid(1), "custom_fixture_1", { templateKey: "presenter_card", selected: true }); expect(collectRoleLinkOperations(draft).operations[0].mappings[0].templateKey).toBe("presenter_card"); expect(source.candidates[0].templateKey).toBeNull();
  });
  it.each([{ owner: { slideId: "custom_fixture_1", roleId: uuid(9), roleName: "Former owner" } }, { compatible: false }, { templateKey: "invalid" }])("never selects a blocked candidate", (patch) => {
    let draft = createRoleLinkDraft([role(1, [candidate(1, patch)])]); draft = changeDraftCandidate(draft, uuid(1), "custom_fixture_1", { selected: true }); expect(collectRoleLinkOperations(draft).operations).toEqual([]);
  });
  it("shows duplicate selection as a whole-batch error instead of silently dropping either choice", () => {
    const draft = createRoleLinkDraft([role(1), role(2, [candidate(1)])]); expect(() => collectRoleLinkOperations(draft)).toThrow(/one role|Duplicate|slide/i); expect(draft[1].candidates[0].selected).toBe(true);
  });
  it("retains an unknown existing key readably but requires a supported choice or explicit removal for replacement", () => {
    const draft = replaceDraftRole(createRoleLinkDraft([role(1, [candidate(1, { templateKey: "retained_renderer", source: "current", selected: false, needsTemplate: true })], true)]), uuid(1), true);
    expect(draft[0].candidates[0].templateKey).toBe("retained_renderer"); expect(() => collectRoleLinkOperations(draft)).toThrow(/explicitly remove|supported/i);
    expect(collectRoleLinkOperations(changeDraftCandidate(draft, uuid(1), "custom_fixture_1", { removeConfirmed: true })).operations[0].mappings).toEqual([]);
    expect(collectRoleLinkOperations(changeDraftCandidate(draft, uuid(1), "custom_fixture_1", { templateKey: "sponsor_card" })).operations[0].mappings[0].templateKey).toBe("sponsor_card");
  });
  it("keeps title-only restricted to the reviewed key70 slide", () => {
    const draft = createRoleLinkDraft([role(1, [candidate(1, { slideId: "slide_70_st_report_2", templateKey: "title_only" }), candidate(2, { templateKey: "title_only" })])]); expect(collectRoleLinkOperations(draft).operations[0].mappings.map((row) => row.slideId)).toEqual(["slide_70_st_report_2"]);
  });
  it("rejects an over-limit complete selection and does not mutate/truncate it", () => {
    const draft = createRoleLinkDraft(Array.from({ length: 101 }, (_, i) => role(i + 1))); expect(() => collectRoleLinkOperations(draft)).toThrow(/100|Invalid|Too big/i); expect(draft).toHaveLength(101);
  });
});
