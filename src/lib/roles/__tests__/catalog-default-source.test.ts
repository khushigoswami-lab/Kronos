// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEFAULT_ROLES, type DefaultRole } from "../../role-defaults.ts";
import { SLIDE_SPEC_MAP } from "../../ppt-slides";
import { roleDefaultDraftSchema } from "../role-default-validation";
import { createRoleDefaultManifestHash } from "../role-default-manifest";
import {
  buildCatalogRoleDefaultDraft,
  CATALOG_ROLE_DEFAULT_SOURCE_KIND,
  CATALOG_ROLE_DEFAULT_SOURCE_REFERENCE,
} from "../catalog-default-source";

// The slug list of DEFAULT_ROLES (src/lib/role-defaults.ts) as read at the pack base: 34 roles, 44 slide links.
// Defaults version 1 is built from the catalog exactly as it stands, with no trim and no allow-list. If a later change
// edits the catalog, the first test below fails ON PURPOSE: that change must also edit this list in the same MR.
const PINNED_SLUGS = [
  "president", "vice-president", "secretary-treasurer", "showrunner", "lvh", "visitor-host",
  "education-coordinator", "attendance-coordinator", "membership-committee", "extended-lt", "mentor-coordinator", "mentor",
  "event-announcement", "announcement", "go-green-announcement",
  "silver-sponsor-1", "silver-sponsor-2", "silver-sponsor-3",
  "silver-sponsor-a", "silver-sponsor-b", "silver-sponsor-c", "silver-sponsor-d", "silver-sponsor-e", "silver-sponsor-f",
  "fastest-finger-first", "champions-of-the-month", "success-story",
  "title-sponsor", "gold-sponsor", "chapter-partners", "visitor-gifting-partners", "networking-education",
  "feature-presentation", "training-announcement",
];
const PINNED_LINK_COUNT = 44;
const linkCount = (roles: readonly DefaultRole[]) => roles.reduce((count, role) => count + role.slideMappings.length, 0);

// The catalog exists twice: src/lib/role-defaults.ts (what the builder imports) and its twin src/lib/role-defaults.mjs
// (what the node:test files import). Both are read as text here so a change to either one fails the pin.
const catalogText = (file: string) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
const textSlugs = (text: string) => [...text.matchAll(/^\s*slug:\s*"([^"]+)"/gm)].map((match) => match[1]);
const textLinks = (text: string) => [...text.matchAll(/slideId:\s*"[^"]+"/g)].length;

describe("SETUP-DRAFT defaults version 1 built from the role catalog as it stands", () => {
  it("SETUP-DRAFT pin: the role catalog still has the recorded slug list and link count", () => {
    expect(DEFAULT_ROLES.map((role) => role.slug)).toEqual(PINNED_SLUGS);
    expect(DEFAULT_ROLES).toHaveLength(34);
    expect(linkCount(DEFAULT_ROLES)).toBe(PINNED_LINK_COUNT);
  });

  it.each(["role-defaults.ts", "role-defaults.mjs"])("SETUP-DRAFT pin: %s holds the recorded slug list and link count", (file) => {
    const text = catalogText(file);
    expect(textSlugs(text)).toEqual(PINNED_SLUGS);
    expect(textLinks(text)).toBe(PINNED_LINK_COUNT);
  });

  it("SETUP-DRAFT builds a draft the real validator accepts, one template per catalog role, nothing trimmed", () => {
    const draft = buildCatalogRoleDefaultDraft();
    expect(roleDefaultDraftSchema.safeParse(draft).success).toBe(true);
    expect(draft.templates.map((role) => role.slug)).toEqual(PINNED_SLUGS);
    expect(draft.templates.map((role) => role.displayOrder)).toEqual(PINNED_SLUGS.map((_, index) => index + 1));
    expect(draft.templates.every((role) => role.isEnabled)).toBe(true);
    expect(draft.templates.reduce((count, role) => count + role.mappings.length, 0)).toBe(PINNED_LINK_COUNT);
    expect(draft.blueprints).toEqual([]);
    expect(draft.sourceManifestHash).toMatch(/^[a-f0-9]{64}$/);
    const slides = draft.templates.flatMap((role) => role.mappings.map((link) => link.slideKey));
    expect(new Set(slides).size).toBe(slides.length);
    expect(slides.every((slideKey) => SLIDE_SPEC_MAP.get(slideKey)?.type === "DESIGNATION")).toBe(true);
  });

  it("SETUP-DRAFT fills exactly the seven links without a template key from the canonical map and keeps every explicit key", () => {
    const missing = DEFAULT_ROLES.flatMap((role) => role.slideMappings.filter((link) => !link.templateKey).map((link) => link.slideId));
    expect([...missing].sort()).toEqual([
      "slide_12_membership_committee", "slide_13_leadership_team_2", "slide_15_visitor_host_members", "slide_17_extended_lt",
      "slide_23_mentors", "slide_60a_fastest_finger_first", "slide_81_st_announcement",
    ]);
    const keys = new Map(buildCatalogRoleDefaultDraft().templates.flatMap((role) => role.mappings.map((link) => [link.slideKey, link.templateKey] as const)));
    expect(keys.get("slide_13_leadership_team_2")).toBe("multi_person");
    expect(keys.get("slide_12_membership_committee")).toBe("multi_person");
    expect(keys.get("slide_15_visitor_host_members")).toBe("multi_person");
    expect(keys.get("slide_17_extended_lt")).toBe("multi_person");
    expect(keys.get("slide_23_mentors")).toBe("multi_person");
    expect(keys.get("slide_81_st_announcement")).toBe("single_person");
    expect(keys.get("slide_60a_fastest_finger_first")).toBe("single_person");
    for (const role of DEFAULT_ROLES) {
      for (const link of role.slideMappings) {
        if (link.templateKey) expect(keys.get(link.slideId)).toBe(link.templateKey);
      }
    }
  });

  it("SETUP-DRAFT copies the role fields without inventing any (limits default exactly as the database does)", () => {
    const draft = buildCatalogRoleDefaultDraft();
    DEFAULT_ROLES.forEach((role, index) => {
      const template = draft.templates[index];
      expect(template).toMatchObject({
        slug: role.slug, name: role.name, allowMultiple: role.allowMultiple, frequency: role.frequency, displayMode: role.displayMode,
        maxPerSlide: role.maxPerSlide ?? 8, maxSlidePages: role.maxSlidePages ?? null,
      });
      expect(template.mappings.map((link) => [link.slideKey, link.displayOrder, link.displayMode])).toEqual(
        role.slideMappings.map((link) => [link.slideId, link.displayOrder, role.displayMode]),
      );
    });
    expect(draft.templates.find((role) => role.slug === "champions-of-the-month")?.maxSlidePages).toBe(2);
  });

  it("SETUP-DRAFT is deterministic: the same catalog gives the same draft and the same manifest hash", () => {
    const first = buildCatalogRoleDefaultDraft();
    const again = buildCatalogRoleDefaultDraft();
    expect(again).toEqual(first);
    expect(createRoleDefaultManifestHash(again)).toBe(createRoleDefaultManifestHash(first));
    expect(createRoleDefaultManifestHash(first)).toMatch(/^[a-f0-9]{64}$/);
  });

  it("SETUP-DRAFT holds no holder or chapter data", () => {
    const draft = buildCatalogRoleDefaultDraft();
    expect(Object.keys(draft).sort()).toEqual(["blueprints", "sourceManifestHash", "templates"]);
    expect(draft.templates.some((role) => "memberId" in role || "chapterId" in role || "isActive" in role)).toBe(false);
    expect(JSON.stringify(draft)).not.toMatch(/memberId|chapterId|assignees|passwordHash|email/i);
  });

  it("SETUP-DRAFT the source is labelled so the version can be told apart from the Kronos version", () => {
    expect(CATALOG_ROLE_DEFAULT_SOURCE_KIND).toBe("CATALOG_STANDARD");
    expect(CATALOG_ROLE_DEFAULT_SOURCE_REFERENCE).toBe("role-catalog");
  });

  it("SETUP-DRAFT the validator accepts zero roles, so the builder itself refuses an empty catalog", () => {
    expect(roleDefaultDraftSchema.safeParse({ templates: [], blueprints: [], sourceManifestHash: "a".repeat(64) }).success).toBe(true);
    expect(() => buildCatalogRoleDefaultDraft([])).toThrow("The role catalog is empty");
  });

  const role = (slug: string, slideId: string): DefaultRole => ({
    name: slug, slug, allowMultiple: false, frequency: "TENURE", displayMode: "ROLE_TITLE",
    slideMappings: [{ slideId, displayOrder: 1, templateKey: "single_person" }],
  });
  it.each([
    ["a duplicate role slug", [role("president", "slide_04_president_announcement_1"), role("president", "slide_10_president_announcement_2")]],
    ["one slide linked to two roles", [role("one", "slide_04_president_announcement_1"), role("two", "slide_04_president_announcement_1")]],
    ["a slide that is not in the catalog", [role("one", "slide_does_not_exist")]],
    ["a slug the validator does not allow", [role("Not A Slug", "slide_04_president_announcement_1")]],
  ])("SETUP-DRAFT rejects %s instead of building a partial version", (_label, roles) => {
    expect(() => buildCatalogRoleDefaultDraft(roles)).toThrow();
  });
});
