import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const { prisma, authorize } = vi.hoisted(() => ({
  prisma: { chapter: { findUnique: vi.fn() }, bniFetchJob: { findFirst: vi.fn(), create: vi.fn() } },
  authorize: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: authorize }));
import { auth } from "@/lib/auth";
import { POST } from "../route";

const params = { params: Promise.resolve({ chapterId: "chapter-1" }) };
const request = (month: string) => new NextRequest("http://localhost/api/chapters/chapter-1/bni-fetch/historical-palms", { method: "POST", body: JSON.stringify({ month }) });

describe("POST historical PALMS queue", () => {
  beforeEach(() => {
    vi.clearAllMocks(); vi.mocked(auth).mockResolvedValue({ user: { id: "admin-1" } } as never);
    authorize.mockResolvedValue({ ok: true, actor: { userId: "admin-1" } });
    prisma.chapter.findUnique.mockResolvedValue({ id: "chapter-1", bniCredential: { id: "credential-1" } });
    prisma.bniFetchJob.findFirst.mockResolvedValue(null); prisma.bniFetchJob.create.mockResolvedValue({ id: "job-1" });
  });
  it("rejects a month outside the approved historical set before queuing", async () => {
    const response = await POST(request("2026-05"), params);
    expect(response.status).toBe(400); expect(prisma.bniFetchJob.create).not.toHaveBeenCalled();
  });
  it("queues only a marked PALMS job for an approved month", async () => {
    const response = await POST(request("2026-03"), params);
    expect(response.status).toBe(201);
    expect(prisma.bniFetchJob.create).toHaveBeenCalledWith({ data: expect.objectContaining({ chapterId: "chapter-1", reportTypes: ["PALMS"], reportMonth: "2026-03", triggerType: "HISTORICAL_PALMS_BACKFILL" }) });
  });
  it("does not queue while any queued or processing job exists", async () => {
    prisma.bniFetchJob.findFirst.mockResolvedValue({ id: "other-job" });
    const response = await POST(request("2026-03"), params);
    expect(response.status).toBe(409); expect(prisma.bniFetchJob.create).not.toHaveBeenCalled();
  });
});
