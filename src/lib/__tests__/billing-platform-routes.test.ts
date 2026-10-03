// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
const mocks = vi.hoisted(() => ({
  auth: vi.fn(), guard: vi.fn(),
  db: { platformSettings: { upsert: vi.fn() }, module: { findUnique: vi.fn() }, moduleSubFeature: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() } },
}));
vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/prisma", () => ({ prisma: mocks.db }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizePlatformAction: mocks.guard }));
import { GET, PATCH } from "@/app/api/admin/billing-settings/route";
import { POST } from "@/app/api/modules/[id]/sub-features/route";
import { PUT, DELETE } from "@/app/api/modules/[id]/sub-features/[subFeatureId]/route";
const contexts = { params: Promise.resolve({ id: "module-a", subFeatureId: "feature-a" }) };
const cases = [
  { verb: "GET", action: "billing-settings.read", status: 200, call: (_request: NextRequest) => GET() },
  { verb: "PATCH", action: "billing-settings.manage", status: 200, call: (request: NextRequest) => PATCH(request) },
  { verb: "POST", action: "modules.manage", status: 201, call: (request: NextRequest) => POST(request, contexts) },
  { verb: "PUT", action: "modules.manage", status: 200, call: (request: NextRequest) => PUT(request, contexts) },
  { verb: "DELETE", action: "modules.manage", status: 200, call: (request: NextRequest) => DELETE(request, contexts) },
];
function request(verb: string) { return new NextRequest("http://fixture.invalid/api/platform", { method: verb, ...(verb === "GET" ? {} : { body: JSON.stringify({ name: "Synthetic", tenureMonths: 6 }) }) }); }
beforeEach(() => {
  vi.resetAllMocks();
  mocks.auth.mockResolvedValue({ user: { id: "claimed-actor", role: "SUPER_ADMIN" } });
  mocks.guard.mockResolvedValue({ ok: true, actor: { userId: "current-actor", role: "SUPER_ADMIN" } });
  mocks.db.module.findUnique.mockResolvedValue({ id: "module-a" });
  mocks.db.moduleSubFeature.findUnique.mockResolvedValue({ id: "feature-a", moduleId: "module-a" });
  mocks.db.platformSettings.upsert.mockResolvedValue({ id: "singleton" });
  for (const mutation of ["create", "update", "delete"] as const) mocks.db.moduleSubFeature[mutation].mockResolvedValue({ id: "feature-a" });
});
describe.each(cases)("$verb platform boundary", ({ verb, action, call, status }) => {
  it.each([401, 403])("returns typed denial %i before body or domain lookup", async deniedStatus => {
    mocks.guard.mockResolvedValue({ ok: false, response: NextResponse.json({ error: "Denied" }, { status: deniedStatus }) });
    const req = request(verb); const json = vi.spyOn(req, "json");
    expect((await call(req)).status).toBe(deniedStatus);
    expect(mocks.guard).toHaveBeenCalledWith({ user: { id: "claimed-actor", role: "SUPER_ADMIN" } }, action);
    expect(json).not.toHaveBeenCalled();
    for (const model of Object.values(mocks.db)) for (const query of Object.values(model)) expect(query).not.toHaveBeenCalled();
  });
  it("retains authorized super-admin behavior with the exact capability", async () => {
    expect((await call(request(verb))).status).toBe(status);
    expect(mocks.guard).toHaveBeenCalledWith({ user: { id: "claimed-actor", role: "SUPER_ADMIN" } }, action);
    if (verb === "PATCH") expect(mocks.db.platformSettings.upsert.mock.calls[0][0].update.updatedBy).toBe("current-actor");
  });
});
it.each(["PUT", "DELETE"])("%s retains nested module ownership denial", async verb => {
  mocks.db.moduleSubFeature.findUnique.mockResolvedValue({ id: "feature-a", moduleId: "module-b" });
  expect((await cases.find(item => item.verb === verb)!.call(request(verb))).status).toBe(404);
  expect(mocks.db.moduleSubFeature.update).not.toHaveBeenCalled();
  expect(mocks.db.moduleSubFeature.delete).not.toHaveBeenCalled();
});
