import { describe, expect, it } from "vitest";
import { suggestRoleSlideLinks, type SuggestionRole, type SuggestionSlide } from "../role-slide-link-suggestions";
import type { RoleDefaultSnapshot } from "../../roles/default-version-contract";
const mapping = (slideId: string, templateKey = "sponsor_card", displayOrder = 0) => ({ slideId, templateKey, displayOrder, displayMode: "ROLE_TITLE" as const });
const role = (patch: Partial<SuggestionRole> = {}): SuggestionRole => ({ id: "r1", name: "President", slug: "president", defaultTemplateSlug: "president", isActive: true, mappingRevision: 4, updatedAt: "2026-10-03T00:00:00.000Z", mappings: [], ...patch });
const slide = (slideId: string, patch: Partial<SuggestionSlide> = {}): SuggestionSlide => ({ slideId, name: slideId, type: "DESIGNATION", archived: false, ...patch });
const snapshot = (keys: string[], id = "consumed"): RoleDefaultSnapshot => ({ versionId: id, versionNumber: 1, createdAt: "2026-10-03T00:00:00Z", sourceKind: "CANONICAL_CHAPTER", sourceReference: null, manifestHash: "a".repeat(64), sourceManifestHash: "b".repeat(64), blueprints: [], templates: [{ slug: "president", name: "President", isEnabled: true, allowMultiple: true, frequency: "TENURE", displayOrder: 1, displayMode: "ROLE_TITLE", maxPerSlide: 1, maxSlidePages: null, mappings: keys.map((slideKey, index) => ({ slideKey, templateKey: "sponsor_card", displayOrder: index, displayMode: "ROLE_TITLE" })) }] });
const input = (patch: Partial<Parameters<typeof suggestRoleSlideLinks>[0]> = {}) => ({ roles: [role()], slides: [], owners: [], consumed: snapshot([]), active: null, ...patch });
describe("complete role-slide recommendations", () => {
  it("keeps all13 approved President mappings and the intentional sponsor-card template", () => {
    const keys = Array.from({ length: 13 }, (_, i) => `president_custom_${i}`);
    const result = suggestRoleSlideLinks(input({ consumed: snapshot(keys), slides: keys.map((key) => slide(key)) }))[0];
    expect(result.candidates).toHaveLength(13); expect(result.candidates.every((row) => row.selected && row.templateKey === "sponsor_card" && row.source === "consumed-default")).toBe(true);
  });
  it("preserves a chapter override, including unknown legacy templates, without appending new defaults", () => {
    const rows = [mapping("slide_01_sponsors", "retained_previous_renderer", 9)];
    const result = suggestRoleSlideLinks(input({ roles: [role({ mappings: rows })], consumed: snapshot(["other_new_default"]) }))[0];
    expect(result.candidates).toHaveLength(1); expect(result.candidates[0]).toMatchObject({ slideId: rows[0].slideId, templateKey: rows[0].templateKey, displayOrder: 9, source: "current", selected: false });
  });
  it("pins the consumed snapshot even when the active platform version changes", () => {
    const result = suggestRoleSlideLinks(input({ consumed: snapshot(["owned_slide"]), active: snapshot(["new_slide"], "new-version"), slides: [slide("owned_slide"), slide("new_slide")] }))[0];
    expect(result.defaultVersionId).toBe("consumed"); expect(result.candidates.map((row) => row.slideId)).toEqual(["owned_slide"]);
  });
  it("offers the active snapshot as a labelled exact-slug fallback only for an unprovenanced role", () => {
    const result = suggestRoleSlideLinks(input({ roles: [role({ defaultTemplateSlug: null })], active: snapshot(["owned_slide"], "active-version"), slides: [slide("owned_slide")] }))[0];
    expect(result.defaultVersionId).toBe("active-version"); expect(result.candidates[0]).toMatchObject({ source: "active-default", selected: true });
  });
  it("keeps explicit non-PPT defaults empty instead of guessing by role name", () => {
    const result = suggestRoleSlideLinks(input({ slides: [slide("custom_president")] }))[0];
    expect(result.candidates).toEqual([]); expect(result.skipped).toBe(true);
  });
  it("does not use active-default fallback when a chapter-provenanced role is absent from its snapshot", () => {
    const result = suggestRoleSlideLinks(input({ consumed: { ...snapshot([]), templates: [] }, active: snapshot(["new_slide"]), slides: [slide("new_slide")] }))[0];
    expect(result.candidates).toEqual([]);
  });
  it("shows every name-match candidate unchecked, including candidates beyond ten", () => {
    const keys = Array.from({ length: 17 }, (_, i) => `custom_president_${i}`);
    const result = suggestRoleSlideLinks(input({ roles: [role({ defaultTemplateSlug: null })], active: null, slides: keys.map((key) => slide(key)) }))[0];
    expect(result.candidates).toHaveLength(17); expect(result.candidates.every((row) => !row.selected && row.source === "name-match" && row.needsTemplate)).toBe(true);
  });
  it("surfaces an inactive competing role by name and never selects its slide", () => {
    const result = suggestRoleSlideLinks(input({ consumed: snapshot(["custom_president"]), slides: [slide("custom_president")], owners: [{ slideId: "custom_president", roleId: "inactive-owner", roleName: "Former President" }] }))[0];
    expect(result.candidates[0]).toMatchObject({ selected: false, owner: { roleName: "Former President" } });
  });
  it("respects persisted non-designation type and archived state before catalog/default suggestions", () => {
    const result = suggestRoleSlideLinks(input({ consumed: snapshot(["slide_70_st_report_2", "archived_president"]), slides: [slide("slide_70_st_report_2", { type: "IMAGE" }), slide("archived_president", { archived: true })] }))[0];
    expect(result.candidates.every((row) => !row.compatible && !row.selected)).toBe(true);
  });
  it("allows the reviewed key70 title-only compatibility without generalizing it", () => {
    const defaults = snapshot(["slide_70_st_report_2", "custom_president"]); defaults.templates[0].mappings.forEach((row) => { row.templateKey = "title_only"; });
    const result = suggestRoleSlideLinks(input({ consumed: defaults, slides: [slide("slide_70_st_report_2"), slide("custom_president")] }))[0];
    expect(result.candidates[0]).toMatchObject({ selected: true, needsTemplate: false }); expect(result.candidates[1]).toMatchObject({ selected: false, needsTemplate: true });
  });
  it("never suggests inactive role writes", () => expect(suggestRoleSlideLinks(input({ roles: [role({ isActive: false })] }))).toEqual([]));
  it("name-matches the Vice President role to slide_67 as a compatible single_person link", () => {
    const vp = role({ id: "vp", name: "Vice President", slug: "vice-president", defaultTemplateSlug: null });
    const result = suggestRoleSlideLinks(input({ roles: [vp], slides: [slide("slide_67_vp_announcement", { name: "Vice President Announcement" })] }))[0];
    expect(result.candidates).toHaveLength(1);
    expect(result.candidates[0]).toMatchObject({ slideId: "slide_67_vp_announcement", templateKey: "single_person", compatible: true, needsTemplate: false, source: "name-match" });
  });
  it("treats the catalog types of slide_67 and slide_21c as linkable when no persisted row exists", () => {
    const rows = [mapping("slide_67_vp_announcement", "single_person"), mapping("slide_21c_one_plus", "multi_person")];
    const result = suggestRoleSlideLinks(input({ roles: [role({ mappings: rows })] }))[0];
    expect(result.candidates.map((row) => row.compatible)).toEqual([true, true]);
  });
  it("name-match links default to the role's display mode, not COMPANY_INFO", () => {
    const vp = role({ id: "vp", name: "Vice President", slug: "vice-president", defaultTemplateSlug: null, displayMode: "MEMBER_NAME" });
    const result = suggestRoleSlideLinks(input({ roles: [vp], slides: [slide("slide_67_vp_announcement", { name: "Vice President Announcement" })] }))[0];
    expect(result.candidates[0]).toMatchObject({ displayMode: "MEMBER_NAME", needsTemplate: false });
  });
});
