import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ actor: vi.fn(), modules: vi.fn(), chapter: vi.fn(), entitlements: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { module: { findMany: m.modules }, chapter: { findUnique: m.chapter } } }));
vi.mock("@/lib/billing/purchase-actor", () => ({ purchaseActor: m.actor, purchaseErrorResponse: (e: { status: number }) => NextResponse.json({}, { status: e.status ?? 503 }) }));
vi.mock("@/lib/billing/module-entitlements", () => ({ loadChapterModuleEntitlements: m.entitlements }));
import { GET } from "./route";
describe("public catalog with authorized chapter context", () => {
  beforeEach(() => { vi.clearAllMocks(); m.modules.mockResolvedValue([{ key: "ppt", name: "PPT", pricePerMemberPerTenure: 25, billingModel: "PER_MEMBER_PER_TENURE", subFeatures: [{ name: "Slides" }] }]); m.actor.mockResolvedValue({}); m.chapter.mockResolvedValue({ seatCeiling: 60 }); m.entitlements.mockResolvedValue({ planKeys: ["ppt"], modules: [{ key: "ppt", state: "ACTIVE" }], serviceKeys: [], services: [] }); });
  it("serves catalog without exposing chapter context", async () => { const result = await GET(new NextRequest("https://app.test/api/public/modules")); expect(result.status).toBe(200); expect((await result.json()).data[0]).toMatchObject({ key: "ppt", purchaseState: "AVAILABLE", subFeatures: ["Slides"] }); expect(m.actor).not.toHaveBeenCalled(); expect(m.chapter).not.toHaveBeenCalled(); });
  it("rejects foreign chapter access before reading the catalog or entitlements", async () => { m.actor.mockRejectedValue({ status: 403 }); expect((await GET(new NextRequest("https://app.test/api/public/modules?chapterId=foreign"))).status).toBe(403); expect(m.modules).not.toHaveBeenCalled(); expect(m.entitlements).not.toHaveBeenCalled(); });
  it("shows server entitlements and member ceiling only after chapter authorization", async () => { const result = await GET(new NextRequest("https://app.test/api/public/modules?chapterId=ch")); const data = await result.json(); expect(m.actor).toHaveBeenCalledWith(expect.anything(), "ch", true); expect(data.chapterSeatCeiling).toBe(60); expect(data.data[0].purchaseState).toBe("ACTIVE"); });
});
