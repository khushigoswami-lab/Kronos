import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: { chapter: { findFirst: vi.fn() } } }));

import { prisma } from "@/lib/prisma";
import { resolveChapterByToken } from "../public-token";

const findFirst = vi.mocked(prisma.chapter.findFirst);
const KRONOS = {
  id: "ch-kronos", name: "Kronos", slug: "kronos", publicToken: "tok-1",
  meetingDay: "WEDNESDAY" as const, membershipFee: { toString: () => "0" }, currency: "INR",
  timezone: "Asia/Kolkata", slipCutoffTimeOfDay: "21:30", settings: {}, isReferenceChapter: false,
};

const checkStatusSelect = (where: object, nth = 1) =>
  expect(findFirst).toHaveBeenNthCalledWith(nth, expect.objectContaining({ where, select: expect.objectContaining({ status: true }) }));

describe("resolveChapterByToken status persistence", () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it("requests Chapter.status in select and returns exact ACTIVE state for slug", async () => {
    findFirst.mockResolvedValue({ ...KRONOS, status: "ACTIVE" } as never);
    const res = await resolveChapterByToken("kronos");
    checkStatusSelect({ slug: "kronos" });
    expect(res).toMatchObject({ status: "ACTIVE", matchedBy: "slug" });
  });

  it("requests Chapter.status in select and returns exact INACTIVE state for slug", async () => {
    findFirst.mockResolvedValue({ ...KRONOS, slug: "test-kronos", status: "INACTIVE" } as never);
    const res = await resolveChapterByToken("test-kronos");
    checkStatusSelect({ slug: "test-kronos" });
    expect(res).toMatchObject({ status: "INACTIVE", matchedBy: "slug" });
  });

  it("requests Chapter.status in select and returns exact INACTIVE state for legacy token", async () => {
    findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce({ ...KRONOS, publicToken: "tok-1", status: "INACTIVE" } as never);
    const res = await resolveChapterByToken("tok-1");
    checkStatusSelect({ publicToken: "tok-1" }, 2);
    expect(res).toMatchObject({ status: "INACTIVE", matchedBy: "token" });
  });

  it("requests Chapter.status in select for historic staging alias (kronos1)", async () => {
    findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce(null).mockResolvedValueOnce({ ...KRONOS, slug: "test-kronos", status: "INACTIVE" } as never);
    const res = await resolveChapterByToken("kronos1");
    checkStatusSelect({ slug: "test-kronos" }, 3);
    expect(res).toMatchObject({ status: "INACTIVE", matchedBy: "token" });
  });

  it("preserves standard chapter metadata alongside status", async () => {
    findFirst.mockResolvedValue({ ...KRONOS, status: "ACTIVE" } as never);
    const res = await resolveChapterByToken("kronos");
    expect(res).toMatchObject({
      id: "ch-kronos", name: "Kronos", slug: "kronos", meetingDay: "WEDNESDAY",
      currency: "INR", timezone: "Asia/Kolkata", isReferenceChapter: false, status: "ACTIVE", matchedBy: "slug",
    });
  });

  it("returns null without querying DB for invalid or short input", async () => {
    expect(await resolveChapterByToken("")).toBeNull();
    expect(await resolveChapterByToken("a")).toBeNull();
    expect(findFirst).not.toHaveBeenCalled();
  });

  it("returns null when no chapter matches slug or token", async () => {
    findFirst.mockResolvedValue(null);
    expect(await resolveChapterByToken("nonexistent")).toBeNull();
  });
});
