import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { createRoleDefaultManifestHash } from "../role-default-manifest";
import { roleDefaultPublishSchema } from "../role-default-validation";
import type { RoleDefaultDraft } from "../role-default-validation";

const draft: RoleDefaultDraft = {
  sourceManifestHash: "a".repeat(64), blueprints: [], templates: [
    { slug: "president", name: "President", displayOrder: 1, isEnabled: true, allowMultiple: false,
      frequency: "TENURE", displayMode: "ROLE_TITLE", maxPerSlide: 1, maxSlidePages: null,
      mappings: [{ slideKey: "slide_04_president_announcement_1", displayOrder: 1, displayMode: "ROLE_TITLE", templateKey: "sponsor_card" }] },
    { slug: "secretary", name: "Secretary", displayOrder: 2, isEnabled: true, allowMultiple: false,
      frequency: "TENURE", displayMode: "ROLE_TITLE", maxPerSlide: 1, maxSlidePages: null, mappings: [] },
  ],
};

describe("immutable role-default manifest", () => {
  it("uses ordinal logical-key order for portable custom keys regardless of locale collation", () => {
    const upper = { slideKey: "A_note", name: "Upper", type: "DESIGNATION" as const, displayOrder: 1, config: {} };
    const lower = { slideKey: "a_note", name: "Lower", type: "DESIGNATION" as const, displayOrder: 2, config: {} };
    const portable = { templates: [], blueprints: [lower, upper], sourceManifestHash: "a".repeat(64) };
    const expected = createHash("sha256").update(JSON.stringify({ templates: [], blueprints: [upper, lower], sourceManifestHash: "a".repeat(64) })).digest("hex");
    expect(createRoleDefaultManifestHash(portable)).toBe(expected);
  });
  it("is independent of object property order and row input order", () => {
    const reordered = { ...draft };
    // Build a genuine semantically identical snapshot with reversed role rows/properties.
    reordered.templates = [...draft.templates].reverse().map((role) => Object.fromEntries(Object.entries(role).reverse()) as typeof role);
    expect(createRoleDefaultManifestHash(reordered)).toBe(createRoleDefaultManifestHash(draft));
  });
  it.each([
    (copy: RoleDefaultDraft) => { copy.templates[0].isEnabled = false; },
    (copy: RoleDefaultDraft) => { copy.templates[0].maxPerSlide = 2; },
    (copy: RoleDefaultDraft) => { copy.templates[0].mappings[0].templateKey = "single_person"; },
    (copy: RoleDefaultDraft) => { copy.templates[0].mappings[0].displayOrder = 4; },
    (copy: RoleDefaultDraft) => { copy.templates.pop(); },
  ])("changes when an effective policy or complete mapping changes", (change) => {
    const copy = structuredClone(draft); change(copy);
    expect(createRoleDefaultManifestHash(copy)).not.toBe(createRoleDefaultManifestHash(draft));
  });
  it("rejects hidden owned content instead of hashing it as a portable snapshot", () => {
    expect(() => createRoleDefaultManifestHash({ ...draft, memberId: "owned-member" } as RoleDefaultDraft)).toThrow();
  });
});

describe("role-default publication request", () => {
  const baseVersionId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  it("requires a pinned version UUID and preserves complete snapshot validation", () => {
    expect(roleDefaultPublishSchema.safeParse({ ...draft, baseVersionId }).success).toBe(true);
    expect(roleDefaultPublishSchema.safeParse({ ...draft, baseVersionId: "old-version" }).success).toBe(false);
    expect(roleDefaultPublishSchema.safeParse(draft).success).toBe(false);
    expect(roleDefaultPublishSchema.safeParse({ ...draft, baseVersionId, templates: [...draft.templates, draft.templates[0]] }).success).toBe(false);
  });
});
