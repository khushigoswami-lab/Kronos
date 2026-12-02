// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { prepareCanonicalRoleDefaultDraft } from "../canonical-default-source";

const roles = readFileSync(new URL("./fixtures/canonical-kronos-role-metadata.json", import.meta.url), "utf8");
const mappings = readFileSync(new URL("./fixtures/canonical-kronos-role-mapping-metadata.json", import.meta.url), "utf8");

describe("frozen canonical Kronos V1 source", () => {
  it("copies all 67 policies enabled, all 52 mappings and exact legacy rendering metadata", () => {
    const draft = prepareCanonicalRoleDefaultDraft(roles, mappings);
    expect(draft.templates).toHaveLength(67);
    expect(draft.templates.filter((role) => role.isEnabled)).toHaveLength(67);
    expect(draft.templates.reduce((count, role) => count + role.mappings.length, 0)).toBe(52);
    expect(draft.templates.find((role) => role.slug === "secratary-treasurer-report")?.mappings).toContainEqual({
      slideKey: "slide_70_st_report_2", displayOrder: 1, displayMode: "COMPANY_INFO", templateKey: "title_only",
    });
    expect(draft.sourceManifestHash).toBe("64dba0fd8c14fa20398820cc800c2eb51f7d2c2f03cf47e145606996db84ed07");
    expect(draft.templates.some((role) => "memberId" in role || "chapterId" in role || "isActive" in role)).toBe(false);
    expect(JSON.parse(roles).roles.filter((role: { isActive: boolean }) => role.isActive)).toHaveLength(49);
    expect(draft.templates.find((role) => role.slug === "showrunner")).toMatchObject({
      displayOrder: 4,
      allowMultiple: false,
      isEnabled: true,
    });
    for (const [slug, slideKey] of [
      ["title-sponsor", "slide_05_title_sponsor"],
      ["gold-sponsor", "slide_06_gold_sponsor"],
      ["chapter-partners", "slide_08_chapter_partners"],
      ["visitor-gifting-partners", "slide_09_visitor_gifting_partners"],
      ["networking-education", "slide_35_networking_education"],
      ["feature-presentation", "slide_62_feature_presentor_1"],
      ["training-announcement", "slide_76_training_announcement"],
    ] as const) {
      const role = draft.templates.find((entry) => entry.slug === slug);
      expect(role?.isEnabled).toBe(true);
      expect(role?.mappings.some((mapping) => mapping.slideKey === slideKey)).toBe(true);
    }
  });
  it("rejects another chapter instead of importing its defaults", () => {
    const foreign = JSON.parse(roles); foreign.sourceChapterId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    expect(() => prepareCanonicalRoleDefaultDraft(JSON.stringify(foreign), mappings)).toThrow();
  });
  it("rejects modified or reduced role metadata instead of silently publishing a partial V1", () => {
    const changed = JSON.parse(roles); changed.roles.pop();
    expect(() => prepareCanonicalRoleDefaultDraft(JSON.stringify(changed), mappings)).toThrow();
  });
  it("rejects a dropped mapping instead of accepting a reserialized replacement", () => {
    const changed = JSON.parse(mappings); changed.mappings.pop();
    expect(() => prepareCanonicalRoleDefaultDraft(roles, JSON.stringify(changed))).toThrow();
  });
  it("rejects added holder data even when the valid role policies are retained", () => {
    const changed = JSON.parse(roles); changed.roles[0].memberId = "must-never-import";
    expect(() => prepareCanonicalRoleDefaultDraft(JSON.stringify(changed), mappings)).toThrow();
  });
});
