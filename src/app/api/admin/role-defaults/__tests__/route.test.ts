// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "../route";
import { POST } from "../versions/route";
import type { PublishRoleDefaultsInput } from "@/lib/roles/default-version-contract";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), user: vi.fn(), read: vi.fn(), publish: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: mocks.user } } }));
vi.mock("@/lib/roles/role-default-versions", async (original) => ({ ...await original<typeof import("@/lib/roles/role-default-versions")>(), getActiveRoleDefaults: mocks.read, publishRoleDefaults: mocks.publish }));
import { RoleDefaultError } from "@/lib/roles/role-default-versions";

const input: PublishRoleDefaultsInput = {
  baseVersionId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", sourceManifestHash: "a".repeat(64), blueprints: [], templates: [{
    slug: "president", name: "President", displayOrder: 1, isEnabled: true, allowMultiple: false,
    frequency: "TENURE", displayMode: "ROLE_TITLE", maxPerSlide: 1, maxSlidePages: null,
    mappings: [{ slideKey: "slide_04_president_announcement_1", displayOrder: 1, displayMode: "ROLE_TITLE", templateKey: "sponsor_card" }],
  }],
};
const snapshot = { ...input, versionId: input.baseVersionId, versionNumber: 1, manifestHash: "b".repeat(64) };
const request = (body: unknown) => new NextRequest("http://localhost/api/admin/role-defaults/versions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
beforeEach(() => {
  vi.clearAllMocks(); mocks.auth.mockResolvedValue({ user: { id: "fixture-sa", role: "SUPER_ADMIN" } });
  mocks.user.mockResolvedValue({ id: "fixture-sa", role: "SUPER_ADMIN", status: "ACTIVE", memberId: null, updatedAt: new Date("2026-10-03T00:00:00Z") });
  mocks.read.mockResolvedValue(snapshot); mocks.publish.mockResolvedValue({ ...snapshot, versionNumber: 2 });
});

describe("global role-default routes with the real live platform guard", () => {
  it("denies anonymous reads/publications before any domain read or write", async () => {
    mocks.auth.mockResolvedValue(null);
    expect((await GET()).status).toBe(401); expect((await POST(request(input))).status).toBe(401);
    expect(mocks.user).not.toHaveBeenCalled(); expect(mocks.read).not.toHaveBeenCalled(); expect(mocks.publish).not.toHaveBeenCalled();
  });
  it.each(["CHAPTER_ADMIN", "LT_MEMBER"])("denies live %s despite an elevated session claim", async (role) => {
    mocks.user.mockResolvedValue({ id: "fixture-sa", role, status: "ACTIVE" });
    expect((await GET()).status).toBe(403); expect((await POST(request(input))).status).toBe(403);
    expect(mocks.read).not.toHaveBeenCalled(); expect(mocks.publish).not.toHaveBeenCalled();
  });
  it("denies an inactive or deleted SA", async () => {
    mocks.user.mockResolvedValueOnce({ id: "fixture-sa", role: "SUPER_ADMIN", status: "INACTIVE" }).mockResolvedValueOnce(null);
    expect((await GET()).status).toBe(403); expect((await POST(request(input))).status).toBe(403);
    expect(mocks.read).not.toHaveBeenCalled(); expect(mocks.publish).not.toHaveBeenCalled();
  });
  it("reads an active snapshot as private, non-cacheable metadata", async () => {
    const response = await GET(); expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: snapshot });
    expect(response.headers.get("cache-control")).toContain("no-store");
  });
  it.each([
    { ...input, memberId: "owned-member" },
    { ...input, templates: [...input.templates, input.templates[0]] },
    { ...input, templates: [{ ...input.templates[0], maxPerSlide: 0 }] },
    { ...input, templates: [{ ...input.templates[0], mappings: [{ ...input.templates[0].mappings[0], slideKey: "unknown" }] }] },
  ])("rejects an invalid complete snapshot before publication", async (body) => {
    const response = await POST(request(body)); expect(response.status).toBe(400);
    expect((await response.json()).details).toBeDefined(); expect(mocks.publish).not.toHaveBeenCalled();
  });
  it("rejects malformed JSON with no publication", async () => {
    const response = await POST(new NextRequest("http://localhost/api/admin/role-defaults/versions", { method: "POST", body: "{" }));
    expect(response.status).toBe(400); expect(mocks.publish).not.toHaveBeenCalled();
  });
  it("publishes a pinned complete version using the live actor", async () => {
    const response = await POST(request(input)); expect(response.status).toBe(201);
    expect(mocks.publish).toHaveBeenCalledWith(input, "fixture-sa");
  });
  it("returns a stale snapshot conflict without concealing it as a validation failure", async () => {
    mocks.publish.mockRejectedValue(new RoleDefaultError("Defaults changed. Review the latest version before publishing.", 409));
    const response = await POST(request(input)); expect(response.status).toBe(409);
    expect((await response.json()).error).toContain("Defaults changed");
  });
});
