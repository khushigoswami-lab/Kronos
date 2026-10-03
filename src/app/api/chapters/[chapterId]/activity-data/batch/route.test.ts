// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  authorize: vi.fn(),
  findMany: vi.fn(),
  transaction: vi.fn(),
  calculateChapterScores: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: mocks.authorize }));
vi.mock("@/lib/prisma", () => ({ prisma: { member: { findMany: mocks.findMany }, $transaction: mocks.transaction, chapter: { findUnique: vi.fn() } } }));
vi.mock("@/lib/scoring/calculator", () => ({ calculateChapterScores: mocks.calculateChapterScores }));

import { POST } from "./route";

const chapterId = "11111111-1111-4111-8111-111111111111";
const params = { params: Promise.resolve({ chapterId }) };
const malformedPost = () => new NextRequest(`https://fixture.invalid/api/chapters/${chapterId}/activity-data/batch`, { method: "POST", body: "not-json" });

describe("batch activity-data live authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue({ user: { id: "stale-lt-cookie", role: "LT_MEMBER" } });
    mocks.authorize.mockResolvedValue({ ok: true, actor: { userId: "live-ca", chapterId, capabilities: ["traffic-lights.edit"] } });
  });

  it("denies a foreign or unallowed actor before parsing, member lookup, transaction, or score work", async () => {
    mocks.authorize.mockResolvedValue({ ok: false, response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) });

    const response = await POST(malformedPost(), params);

    expect(response.status).toBe(403);
    expect(mocks.authorize).toHaveBeenCalledWith(expect.anything(), chapterId, "traffic-lights.edit");
    expect(mocks.findMany).not.toHaveBeenCalled();
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.calculateChapterScores).not.toHaveBeenCalled();
  });
});
