// @vitest-environment node
import { describe, expect, it } from "vitest";
import { roleDefaultDraftSchema } from "../role-default-validation";
import { isCompatibleDesignationTemplate } from "@/lib/ppt/designation-template-registry";

const role = () => ({
  slug: "president", name: "President", displayOrder: 1, isEnabled: true, allowMultiple: false,
  frequency: "TENURE", displayMode: "ROLE_TITLE", maxPerSlide: 1, maxSlidePages: null,
  mappings: [{ slideKey: "slide_04_president_announcement_1", displayOrder: 1, displayMode: "ROLE_TITLE", templateKey: "sponsor_card" }],
});
const draft = () => ({ templates: [role()], blueprints: [], sourceManifestHash: "a".repeat(64) });

describe("portable immutable role default draft", () => {
  it("accepts complete portable policy and intentional President sponsor-card mapping", () => {
    expect(roleDefaultDraftSchema.parse(draft())).toEqual(draft());
  });
  it("rejects duplicate slugs", () => {
    const input = draft(); input.templates.push({ ...role(), mappings: [] });
    expect(roleDefaultDraftSchema.safeParse(input).success).toBe(false);
  });
  it("rejects a slide claimed by two roles", () => {
    const input = draft(); input.templates.push({ ...role(), slug: "vice-president" });
    expect(roleDefaultDraftSchema.safeParse(input).success).toBe(false);
  });
  it("rejects repeated slide ownership inside one role", () => {
    const input = draft(); input.templates[0].mappings.push({ ...input.templates[0].mappings[0] });
    expect(roleDefaultDraftSchema.safeParse(input).success).toBe(false);
  });
  it.each(["memberId", "userId", "chapterId", "assignees", "profile", "media", "credentials"])("rejects %s in template metadata", (field) => {
    const input = draft(); Object.assign(input.templates[0], { [field]: "forbidden" });
    expect(roleDefaultDraftSchema.safeParse(input).success).toBe(false);
  });
  it.each([0, 51, 1.5])("rejects invalid holder limit %s", (maxPerSlide) => {
    const input = draft(); input.templates[0].maxPerSlide = maxPerSlide;
    expect(roleDefaultDraftSchema.safeParse(input).success).toBe(false);
  });
  it("rejects whitespace-only names and invalid slugs", () => {
    const input = draft(); input.templates[0].name = " "; input.templates[0].slug = "../president";
    expect(roleDefaultDraftSchema.safeParse(input).success).toBe(false);
  });
  it("rejects an unknown slide with no reviewed portable blueprint", () => {
    const input = draft(); input.templates[0].mappings[0].slideKey = "custom_designation_missing";
    expect(roleDefaultDraftSchema.safeParse(input).success).toBe(false);
  });
  it("rejects a catalog non-designation slide even with a designation template", () => {
    const input = draft(); input.templates[0].mappings[0].slideKey = "slide_60_st_report";
    expect(roleDefaultDraftSchema.safeParse(input).success).toBe(false);
  });
  it("rejects arbitrary UUIDs as logical slide keys", () => {
    const input = draft(); input.templates[0].mappings[0].slideKey = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    expect(roleDefaultDraftSchema.safeParse(input).success).toBe(false);
  });
  it("retains global snapshots above the separate 100-role batch-operation bound", () => {
    const input = draft(); input.templates = Array.from({ length: 101 }, (_, i) => ({ ...role(), slug: `role-${i}`, mappings: [] }));
    expect(roleDefaultDraftSchema.safeParse(input).success).toBe(true);
  });
  it("accepts intentional disabled defaults without changing their mappings", () => {
    const input = draft(); input.templates[0].isEnabled = false;
    expect(roleDefaultDraftSchema.parse(input)).toEqual(input);
  });
  it("accepts an explicitly reviewed neutral custom designation blueprint", () => {
    const input = draft(); input.templates[0].mappings[0].slideKey = "custom_notice";
    const reviewed = { ...input, blueprints: [{ slideKey: "custom_notice", name: "Notice", type: "DESIGNATION", displayOrder: 1, config: {} }] };
    expect(roleDefaultDraftSchema.safeParse(reviewed).success).toBe(true);
  });
  it("rejects chapter assets or profile identifiers nested in blueprint config", () => {
    const input = { ...draft(), blueprints: [{ slideKey: "custom_notice", name: "Notice", type: "DESIGNATION", displayOrder: 1, config: { assetId: "foreign-asset", memberId: "foreign-member" } }] };
    expect(roleDefaultDraftSchema.safeParse(input).success).toBe(false);
  });
  it("rejects duplicate blueprint keys", () => {
    const portable = { slideKey: "custom_notice", name: "Notice", type: "DESIGNATION", displayOrder: 1, config: {} };
    expect(roleDefaultDraftSchema.safeParse({ ...draft(), blueprints: [portable, portable] }).success).toBe(false);
  });
  it("rejects a blueprint override of a catalog slide", () => {
    const portable = { slideKey: "slide_04_president_announcement_1", name: "Notice", type: "DESIGNATION", displayOrder: 1, config: {} };
    expect(roleDefaultDraftSchema.safeParse({ ...draft(), blueprints: [portable] }).success).toBe(false);
  });
  it.each(["single_person", "multi_person", "sponsor_card", "presenter_card", "sponsor_video_sequence", "champions_auto"])("allows %s only for a compatible designation", (key) => {
    expect(isCompatibleDesignationTemplate(key, "DESIGNATION", "ROLE_TITLE")).toBe(true);
    expect(isCompatibleDesignationTemplate(key, "DATA_DRIVEN", "ROLE_TITLE")).toBe(false);
    expect(isCompatibleDesignationTemplate(key, "DESIGNATION", "unknown")).toBe(false);
  });
  it("rejects arbitrary title-only designation pairings instead of widening the registry", () => {
    const input = draft(); input.templates[0].mappings[0].templateKey = "title_only";
    expect(roleDefaultDraftSchema.safeParse(input).success).toBe(false);
    expect(input.templates[0].mappings[0].templateKey).toBe("title_only");
  });
  it("preserves the root-reviewed Secretary Treasurer title-only compatibility entry", () => {
    const input = draft();
    Object.assign(input.templates[0], { slug: "secratary-treasurer-report", name: "Secretary Treasurer Report" });
    Object.assign(input.templates[0].mappings[0], { slideKey: "slide_70_st_report_2", templateKey: "title_only" });
    const accepted = roleDefaultDraftSchema.safeParse(input);
    expect(accepted.success).toBe(true);
    if (accepted.success) expect(accepted.data.templates[0].mappings[0]).toMatchObject({ slideKey: "slide_70_st_report_2", templateKey: "title_only" });
    expect(isCompatibleDesignationTemplate("title_only", "DESIGNATION", "COMPANY_INFO", "slide_70_st_report_2")).toBe(true);
    expect(isCompatibleDesignationTemplate("title_only", "DESIGNATION", "COMPANY_INFO", "slide_04_president_announcement_1")).toBe(false);
  });
});
