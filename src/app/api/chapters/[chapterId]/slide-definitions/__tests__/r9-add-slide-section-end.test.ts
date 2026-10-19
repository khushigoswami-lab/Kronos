/**
 * R9 / M29 — POST /api/chapters/:chapterId/slide-definitions
 * places new custom slides at the END OF THE CHOSEN SECTION BLOCK,
 * not at the end of the deck.
 *
 * Contract:
 *   1. New slide's displayOrder = max(existing same-section displayOrder) + 1.
 *   2. Rows at >= newDisplayOrder shift by +1 (updateMany).
 *   3. When the chosen section is empty, the new slide lands at the
 *      canonical block boundary for that section (after the last slide of
 *      the previous canonical section, or at 1 if it would be first).
 *   4. The shift + insert run atomically inside prisma.$transaction.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import type { Session } from "next-auth";
import { Prisma } from "@prisma/client";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    slideDefinition: {
      count: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      updateMany: vi.fn(),
    },
    $transaction: vi.fn(),
    $queryRaw: vi.fn().mockResolvedValue([]),
  },
}));

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: vi.fn(async (session, chapterId, capability) => ({
    ok: true,
    actor: { userId: session.user.id, chapterId, capabilities: [capability] },
  })),
}));

vi.mock("@/lib/seedRoleDefaults", () => ({
  seedDefaultSlides: vi.fn(),
}));

vi.mock("@/lib/ppt/slide-numbering", () => ({
  fetchSlideNumbering: vi.fn().mockResolvedValue({}),
}));

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { POST } from "../route";

const CHAPTER_ID = "chapter-1";

function adminSession(): Session {
  return {
    user: {
      id: "user-1",
      role: "CHAPTER_ADMIN",
      chapterId: CHAPTER_ID,
      email: "test@test.com",
      planKeys: ["ppt"],
    },
    expires: "2099-01-01",
  } as unknown as Session;
}

function makePOST(body: unknown): NextRequest {
  return new NextRequest(
    `http://localhost/api/chapters/${CHAPTER_ID}/slide-definitions`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    },
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(prisma.$queryRaw).mockResolvedValue([]);
  vi.mocked(auth as any).mockResolvedValue(adminSession());

  // Default: $transaction passes a tx object that mirrors prisma. Both the
  // top-level mock and the tx use the SAME vi.fn instances so the tests
  // can assert against either.
  vi.mocked(prisma.$transaction).mockImplementation(async (cb: any) => cb(prisma));
});

describe("R9 M29 — POST places slide at end of chosen section block", () => {
  it("uses max(existing same-section displayOrder) + 1 when the section has slides", async () => {
    // Section "Announcements" has slides at displayOrder 50, 51, 52.
    // After: deck-wide rows at >= 53 shift by +1 to make room.
    vi.mocked(prisma.slideDefinition.findFirst).mockResolvedValueOnce({
      displayOrder: 52,
    } as never);
    vi.mocked(prisma.slideDefinition.updateMany).mockResolvedValueOnce({
      count: 4,
    } as never);
    vi.mocked(prisma.slideDefinition.create).mockResolvedValueOnce({
      id: "new-id",
      displayOrder: 53,
    } as never);

    const req = makePOST({
      label: "New Custom",
      slideType: "STATIC",
      section: "Announcements",
      templateKey: "blank",
    });
    const res = await POST(req, { params: Promise.resolve({ chapterId: CHAPTER_ID }) });
    expect(res.status).toBe(201);

    // findFirst was called WITH section filter — i.e. it's looking up the
    // last slide IN that section, not the deck-wide tail.
    expect(prisma.slideDefinition.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          chapterId: CHAPTER_ID,
          section: "Announcements",
          isArchived: false,
        }),
        orderBy: { displayOrder: "desc" },
      }),
    );

    // updateMany shifted rows at >= 53 by +1.
    expect(prisma.slideDefinition.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          chapterId: CHAPTER_ID,
          displayOrder: { gte: 53 },
          isArchived: false,
        }),
        data: { displayOrder: { increment: 1 } },
      }),
    );

    // The new slide was created at displayOrder = 53.
    expect(prisma.slideDefinition.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          displayOrder: 53,
          section: "Announcements",
          isCustom: true,
        }),
      }),
    );
  });

  it("falls back to the canonical block boundary when the chosen section is empty", async () => {
    // Empty section: findFirst (in-section) returns null. The handler then
    // walks back to the previous non-empty canonical section to derive a
    // boundary position. For this test pretend "Mentors" is empty and the
    // last "Extended LT" slide (the canonical predecessor) sits at 38.
    vi.mocked(prisma.slideDefinition.findFirst)
      // first call: same-section lookup returns null
      .mockResolvedValueOnce(null as never)
      // second call: prior-canonical-section lookup returns 38
      .mockResolvedValueOnce({ displayOrder: 38 } as never);

    vi.mocked(prisma.slideDefinition.updateMany).mockResolvedValueOnce({
      count: 9,
    } as never);
    vi.mocked(prisma.slideDefinition.create).mockResolvedValueOnce({
      id: "new-id",
      displayOrder: 39,
    } as never);

    const req = makePOST({
      label: "Lone Mentor Slide",
      slideType: "STATIC",
      section: "Mentors",
      templateKey: "blank",
    });
    const res = await POST(req, {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });
    expect(res.status).toBe(201);

    // First findFirst: empty section
    expect(prisma.slideDefinition.findFirst).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        where: expect.objectContaining({ section: "Mentors" }),
      }),
    );

    // Boundary insert at predecessor + 1 = 39, with shift of >= 39.
    expect(prisma.slideDefinition.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          displayOrder: { gte: 39 },
        }),
      }),
    );
    expect(prisma.slideDefinition.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          displayOrder: 39,
          section: "Mentors",
        }),
      }),
    );
  });

  it("wraps the section lookup + shift + insert inside prisma.$transaction", async () => {
    vi.mocked(prisma.slideDefinition.findFirst).mockResolvedValueOnce({
      displayOrder: 5,
    } as never);
    vi.mocked(prisma.slideDefinition.updateMany).mockResolvedValueOnce({
      count: 0,
    } as never);
    vi.mocked(prisma.slideDefinition.create).mockResolvedValueOnce({
      id: "x",
      displayOrder: 6,
    } as never);

    const req = makePOST({
      label: "Tx Test",
      slideType: "STATIC",
      section: "Opening",
      templateKey: "blank",
    });
    const res = await POST(req, {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });
    expect(res.status).toBe(201);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    });
    const lock = vi.mocked(prisma.$queryRaw).mock.calls[0]?.[0] as Prisma.Sql;
    expect(lock?.sql).toBe('SELECT "id" FROM "Chapter" WHERE "id" = ? FOR NO KEY UPDATE');
    expect(lock?.values).toEqual([CHAPTER_ID]);
    expect(vi.mocked(prisma.$queryRaw).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(prisma.slideDefinition.findFirst).mock.invocationCallOrder[0],
    );
  });

  it.each(["Mentors", "New orphan section", "Opening"])("uses only live rows throughout %s boundary placement", async section => {
    vi.mocked(prisma.slideDefinition.findFirst).mockResolvedValue(null);
    vi.mocked(prisma.slideDefinition.create).mockResolvedValue({ id: "new", displayOrder: 1 } as never);
    const response = await POST(makePOST({ label: "Boundary", slideType: "STATIC", section, templateKey: "blank" }), {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });
    expect(response.status).toBe(201);
    for (const [query] of vi.mocked(prisma.slideDefinition.findFirst).mock.calls) {
      expect(query?.where).toMatchObject({ chapterId: CHAPTER_ID, isArchived: false });
    }
    expect(prisma.slideDefinition.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { chapterId: CHAPTER_ID, isArchived: false, displayOrder: { gte: 1 } },
    }));
  });

  it("locks before shifting an explicit position without changing the requested placement", async () => {
    vi.mocked(prisma.slideDefinition.create).mockResolvedValue({ id: "new", displayOrder: 12 } as never);
    const response = await POST(makePOST({ label: "Explicit", slideType: "STATIC", section: "Opening", templateKey: "blank", displayOrder: 12 }), {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });
    expect(response.status).toBe(201); expect(prisma.slideDefinition.findFirst).not.toHaveBeenCalled();
    expect(prisma.slideDefinition.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { chapterId: CHAPTER_ID, isArchived: false, displayOrder: { gte: 12 } },
    }));
    expect(vi.mocked(prisma.$queryRaw).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(prisma.slideDefinition.updateMany).mock.invocationCallOrder[0],
    );
  });

  it.each([
    ["P2034", undefined], ["P2010", "40001"], ["P2010", "40P01"],
  ])("returns safe 409 without retrying a %s / %s transaction failure", async (code, sqlstate) => {
    vi.mocked(prisma.$transaction).mockRejectedValueOnce(new Prisma.PrismaClientKnownRequestError("Write conflict", {
      code: code!, clientVersion: "fixture", meta: sqlstate ? { code: sqlstate } : undefined,
    }));
    const response = await POST(makePOST({ label: "Draft", slideType: "STATIC", section: "Opening", templateKey: "blank" }), {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: "SLIDE_CREATE_CONFLICT", error: expect.stringMatching(/reload.*retry/i) });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1); expect(prisma.slideDefinition.create).not.toHaveBeenCalled();
  });

  it("maps the native Prisma connector deadlock observed in the PG reproduction to safe 409", async () => {
    vi.mocked(prisma.$transaction).mockRejectedValueOnce(new Prisma.PrismaClientUnknownRequestError(
      'ConnectorError(QueryError(PostgresError { code: "40P01", message: "deadlock detected" }))', { clientVersion: "fixture" },
    ));
    const response = await POST(makePOST({ label: "Draft", slideType: "STATIC", section: "Opening", templateKey: "blank" }), {
      params: Promise.resolve({ chapterId: CHAPTER_ID }),
    });
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: "SLIDE_CREATE_CONFLICT", error: expect.stringMatching(/reload.*retry/i) });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });
});
