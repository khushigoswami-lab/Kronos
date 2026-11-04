// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "../route";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), user: vi.fn(), setup: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: mocks.user } } }));
vi.mock("@/lib/roles/role-default-versions", async (original) => ({
  ...await original<typeof import("@/lib/roles/role-default-versions")>(),
  initializeRoleDefaultsFromCatalog: mocks.setup,
}));
import { RoleDefaultError } from "@/lib/roles/role-default-versions";

const snapshot = {
  versionId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", versionNumber: 1, createdAt: "created-at-fixture",
  sourceKind: "CATALOG_STANDARD", sourceReference: "role-catalog", sourceManifestHash: "a".repeat(64), manifestHash: "b".repeat(64),
  blueprints: [], templates: [],
};
const request = (body: unknown) => new NextRequest("http://localhost/api/admin/role-defaults/initial-setup", {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
});
const good = { source: "role-catalog" };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.auth.mockResolvedValue({ user: { id: "fixture-sa", role: "SUPER_ADMIN" } });
  mocks.user.mockResolvedValue({ id: "fixture-sa", role: "SUPER_ADMIN", status: "ACTIVE", activationPending: false, memberId: null, updatedAt: new Date(0) });
  mocks.setup.mockResolvedValue(snapshot);
});

describe("SETUP-API first-time defaults setup route with the real live platform guard", () => {
  it("SETUP-API denies anonymous callers before any user lookup or setup", async () => {
    mocks.auth.mockResolvedValue(null);
    expect((await POST(request(good))).status).toBe(401);
    expect(mocks.user).not.toHaveBeenCalled();
    expect(mocks.setup).not.toHaveBeenCalled();
  });

  it.each(["CHAPTER_ADMIN", "LT_MEMBER"])("SETUP-API denies a live %s despite an elevated session claim", async (role) => {
    mocks.user.mockResolvedValue({ id: "fixture-sa", role, status: "ACTIVE", activationPending: false });
    expect((await POST(request(good))).status).toBe(403);
    expect(mocks.setup).not.toHaveBeenCalled();
  });

  it.each([
    ["an inactive Super Admin", { id: "fixture-sa", role: "SUPER_ADMIN", status: "INACTIVE", activationPending: false }],
    ["a Super Admin whose activation is pending", { id: "fixture-sa", role: "SUPER_ADMIN", status: "ACTIVE", activationPending: true }],
    ["a deleted user", null],
  ])("SETUP-API denies %s", async (_label, row) => {
    mocks.user.mockResolvedValue(row);
    expect((await POST(request(good))).status).toBe(403);
    expect(mocks.setup).not.toHaveBeenCalled();
  });

  it("SETUP-API creates version 1 for the live Super Admin and returns it private and non-cacheable", async () => {
    const response = await POST(request(good));
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ data: snapshot });
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(mocks.setup).toHaveBeenCalledTimes(1);
    expect(mocks.setup).toHaveBeenCalledWith("fixture-sa");
  });

  it.each([
    ["an empty object", {}],
    ["another source", { source: "kronos" }],
    ["the right source plus an extra field", { source: "role-catalog", extra: true }],
    ["the source inside an array", { source: ["role-catalog"] }],
    ["an array", []],
    ["null", null],
    ["a string", "role-catalog"],
    ["a number", 42],
  ])("SETUP-API rejects %s with 400 and no setup", async (_label, body) => {
    const response = await POST(request(body));
    expect(response.status).toBe(400);
    expect(mocks.setup).not.toHaveBeenCalled();
  });

  it("SETUP-API rejects a missing or malformed JSON body with 400 and no setup", async () => {
    const missing = new NextRequest("http://localhost/api/admin/role-defaults/initial-setup", { method: "POST" });
    const broken = new NextRequest("http://localhost/api/admin/role-defaults/initial-setup", { method: "POST", body: "{" });
    expect((await POST(missing)).status).toBe(400);
    expect((await POST(broken)).status).toBe(400);
    expect(mocks.setup).not.toHaveBeenCalled();
  });

  it.each([
    ["Role defaults are already configured.", 409],
    ["Role defaults require administrator recovery before initial setup.", 409],
    ["Forbidden", 403],
  ])("SETUP-API passes the service error %s through with status %i", async (message, status) => {
    mocks.setup.mockRejectedValue(new RoleDefaultError(message, status));
    const response = await POST(request(good));
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ error: message });
  });

  it("SETUP-API turns an unexpected failure into a generic 500 that leaks no detail", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.setup.mockRejectedValue(new Error("connection to 10.0.0.9 refused"));
    const response = await POST(request(good));
    expect(response.status).toBe(500);
    const text = JSON.stringify(await response.json());
    expect(text).toBe(JSON.stringify({ error: "Role defaults could not be set up. Try again." }));
    expect(text).not.toContain("10.0.0.9");
    log.mockRestore();
  });
});
