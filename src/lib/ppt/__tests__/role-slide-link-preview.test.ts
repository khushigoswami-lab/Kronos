// @vitest-environment node
import { describe, expect, it } from "vitest";
import { operationsHash, previewIdentity, signSlideLinkPreview, verifySlideLinkPreview, type SlideLinkPreviewClaims } from "../role-slide-link-preview";
const claims: SlideLinkPreviewClaims = { actorUserId: "actor", chapterId: "chapter", permissionRevision: "live-v1", consumedVersionId: "v1", activeFallbackVersionId: null, roles: [{ roleId: "r1", mappingRevision: 4, updatedAt: "2026-10-03T00:00:00Z" }], operationHash: "a".repeat(64), expiresAt: 2000 };
const secret = "isolated-preview-signing-fixture";
describe("actor-bound read-only preview identities", () => {
  it("verifies an unchanged signed preview and stable receipt identity", () => {
    const token = signSlideLinkPreview(claims, secret);
    expect(verifySlideLinkPreview(token, claims, secret, 1999)).toEqual(claims); expect(previewIdentity(token)).toMatch(/^[a-f0-9]{64}$/);
  });
  it.each([{ actorUserId: "foreign" }, { chapterId: "foreign" }, { permissionRevision: "revoked" }])("rejects a changed actor/chapter/live permission binding", (patch) => {
    const token = signSlideLinkPreview(claims, secret); expect(() => verifySlideLinkPreview(token, { ...claims, ...patch }, secret, 1000)).toThrow(/refresh/i);
  });
  it("rejects expiry, tampering, malformed claims and wrong secret", () => {
    const token = signSlideLinkPreview(claims, secret);
    for (const [candidate, key, now] of [[token, secret, 2000], [token.replace(/^./, "x"), secret, 1000], [token, "foreign", 1000], ["junk.signature", secret, 1000]] as const) expect(() => verifySlideLinkPreview(candidate, claims, key, now)).toThrow(/refresh/i);
    expect(() => verifySlideLinkPreview(signSlideLinkPreview({ ...claims, roles: [] }, secret), claims, secret, 1000)).toThrow(/refresh/i);
  });
  it("requires configured signing secret rather than silently using an insecure fallback", () => expect(() => signSlideLinkPreview(claims, "")).toThrow(/configured/i));
  it("canonicalizes operation and mapping order while binding every reviewed field and confirmation", () => {
    const one = { roleId: "r1", expectedMappingRevision: 1, mode: "replace-confirmed" as const, mappings: [{ slideId: "slide_b", templateKey: "sponsor_card", displayMode: "ROLE_TITLE" as const, displayOrder: 2 }, { slideId: "slide_a", templateKey: "multi_person", displayMode: "BLANK" as const, displayOrder: 0 }] };
    const two = { ...one, roleId: "r2", mappings: [] };
    const hash = operationsHash([one, two], ["r1", "r2"]);
    expect(hash).toMatch(/^[a-f0-9]{64}$/); expect(operationsHash([two, { ...one, mappings: [...one.mappings].reverse() }], ["r2", "r1"])).toBe(hash);
    expect(operationsHash([{ ...one, expectedMappingRevision: 2 }, two], ["r1", "r2"])).not.toBe(hash);
    expect(operationsHash([{ ...one, mappings: [{ ...one.mappings[0], displayOrder: 3 }, one.mappings[1]] }, two], ["r1", "r2"])).not.toBe(hash);
    expect(operationsHash([one, two], [])).not.toBe(hash);
  });
});
