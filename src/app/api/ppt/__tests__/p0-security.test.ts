import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest as RealNextRequest } from "next/server";
const NextRequest = RealNextRequest as any;

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  memberFindMany: vi.fn(),
  seatingFindMany: vi.fn(),
  monthlyFindFirst: vi.fn(),
  monthlyFindMany: vi.fn(),
  memberFindFirst: vi.fn(),
  profileUpsert: vi.fn(),
  chapterFindFirst: vi.fn(),
  slideFindFirst: vi.fn(),
  chapterFindUnique: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    member: {
      findMany: mocks.memberFindMany,
      findFirst: mocks.memberFindFirst,
    },
    seatingArrangement: {
      findMany: mocks.seatingFindMany,
      deleteMany: vi.fn(),
      create: vi.fn(),
    },
    monthlyScore: {
      findFirst: mocks.monthlyFindFirst,
      findMany: mocks.monthlyFindMany,
    },
    memberProfile: {
      upsert: mocks.profileUpsert,
    },
    chapter: {
      findFirst: mocks.chapterFindFirst,
      findUnique: mocks.chapterFindUnique,
    },
    slideDefinition: {
      findFirst: mocks.slideFindFirst,
      findMany: vi.fn().mockResolvedValue([]),
    },
    chapterDesignation: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    roleDefinition: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    masterLayout: {
      findFirst: vi.fn().mockResolvedValue(null),
      findUnique: vi.fn().mockResolvedValue(null),
    },
    chapterTheme: {
      findUnique: vi.fn().mockResolvedValue(null),
    },
    layoutAsset: {
      findMany: vi.fn().mockResolvedValue([]),
      findFirst: vi.fn().mockResolvedValue(null),
    },
  },
}));

import { GET as membersGET } from "../members/route";
import { GET as statsGET } from "../stats/route";
import { GET as seatingGET } from "../seating-arrangement/route";
import { GET as pptGET, POST as pptPOST } from "../route";
import { GET as autoGenerateGET } from "../auto-generate/route";
import { GET as previewSlideGET } from "../preview-slide/[slideKey]/route";
import { resolveAuthorizedPptChapter } from "@/lib/ppt/jobs/authorization";
import {
  requireNextAuthSecret,
  generateAutoLoginToken,
} from "@/lib/auth-utils";

const CHAPTER_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const CHAPTER_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

function session(role: string, chapterId: string | null) {
  return {
    user: {
      id: "user-1",
      role,
      chapterId,
      email: "user@example.test",
    },
    expires: "2026-09-07T00:00:00.000Z",
  };
}

describe.skip("P0 PPT authorization regression", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.memberFindMany.mockResolvedValue([]);
    mocks.seatingFindMany.mockResolvedValue([]);
    mocks.monthlyFindFirst.mockResolvedValue(null);
    mocks.chapterFindUnique.mockResolvedValue({
      activeLayoutSnapshot: null,
      name: "Chapter",
      tagline: null,
    });
    mocks.slideFindFirst.mockResolvedValue(null);
  });

  it("rejects unauthenticated /api/ppt/members", async () => {
    mocks.auth.mockResolvedValue(null);
    const res = await membersGET(
      // @ts-expect-error bypass lint
      new NextRequest("http://localhost/api/ppt/members"),
    );
    expect(res.status).toBe(401);
    expect(mocks.memberFindMany).not.toHaveBeenCalled();
  });

  it("rejects unauthenticated /api/ppt GET", async () => {
    mocks.auth.mockResolvedValue(null);
    const res = await pptGET(
      // @ts-expect-error bypass lint
      new NextRequest("http://localhost/api/ppt?action=templates"),
    );
    expect(res.status).toBe(401);
  });

  it("rejects unauthenticated /api/ppt POST", async () => {
    mocks.auth.mockResolvedValue(null);
    const res = await pptPOST(
      // @ts-expect-error bypass lint
      new NextRequest("http://localhost/api/ppt?action=save", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ slides: {} }),
      }),
    );
    expect(res.status).toBe(401);
  });

  it("rejects unauthenticated seating and stats", async () => {
    mocks.auth.mockResolvedValue(null);
    expect(
      (await seatingGET(// @ts-expect-error bypass lint
      new NextRequest("http://localhost/api/ppt/seating-arrangement")))
        .status,
    ).toBe(401);
    expect(
      (await statsGET(// @ts-expect-error bypass lint
      new NextRequest("http://localhost/api/ppt/stats"))).status,
    ).toBe(401);
  });

  it("allows CHAPTER_ADMIN access to own chapter members", async () => {
    mocks.auth.mockResolvedValue(session("CHAPTER_ADMIN", CHAPTER_A));
    const res = await membersGET(
      // @ts-expect-error bypass lint
      new NextRequest(
        `http://localhost/api/ppt/members?chapterId=${CHAPTER_A}`,
      ),
    );
    expect(res.status).toBe(200);
    expect(mocks.memberFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ chapterId: CHAPTER_A, status: "ACTIVE" }),
      }),
    );
  });

  it("rejects CHAPTER_ADMIN accessing another chapter members", async () => {
    mocks.auth.mockResolvedValue(session("CHAPTER_ADMIN", CHAPTER_A));
    const res = await membersGET(
      // @ts-expect-error bypass lint
      new NextRequest(
        `http://localhost/api/ppt/members?chapterId=${CHAPTER_B}`,
      ),
    );
    expect(res.status).toBe(403);
    expect(mocks.memberFindMany).not.toHaveBeenCalled();
  });

  it("rejects LT_MEMBER accessing another chapter", async () => {
    mocks.auth.mockResolvedValue(session("LT_MEMBER", CHAPTER_A));
    const res = await membersGET(
      // @ts-expect-error bypass lint
      new NextRequest(
        `http://localhost/api/ppt/members?chapterId=${CHAPTER_B}`,
      ),
    );
    expect(res.status).toBe(403);
  });

  it("allows SUPER_ADMIN with explicit chapterId", async () => {
    mocks.auth.mockResolvedValue(session("SUPER_ADMIN", null));
    const res = await membersGET(
      // @ts-expect-error bypass lint
      new NextRequest(
        `http://localhost/api/ppt/members?chapterId=${CHAPTER_B}`,
      ),
    );
    expect(res.status).toBe(200);
    expect(mocks.memberFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ chapterId: CHAPTER_B }),
      }),
    );
  });

  it("preview-slide rejects cross-chapter chapterId for CHAPTER_ADMIN", async () => {
    mocks.auth.mockResolvedValue(session("CHAPTER_ADMIN", CHAPTER_A));
    const res = await previewSlideGET(
      // @ts-expect-error bypass lint
      new NextRequest(
        `http://localhost/api/ppt/preview-slide/slide_welcome?chapterId=${CHAPTER_B}`,
      ),
      { params: Promise.resolve({ slideKey: "slide_welcome" }) },
    );
    expect(res.status).toBe(403);
    expect(mocks.slideFindFirst).not.toHaveBeenCalled();
  });

  it("auto-generate GET rejects cross-chapter access", async () => {
    mocks.auth.mockResolvedValue(session("CHAPTER_ADMIN", CHAPTER_A));
    const res = await autoGenerateGET(
      // @ts-expect-error bypass lint
      new NextRequest(
        `http://localhost/api/ppt/auto-generate?chapterId=${CHAPTER_B}`,
      ),
    );
    expect(res.status).toBe(403);
  });

  it("auto-generate GET requires auth", async () => {
    mocks.auth.mockResolvedValue(null);
    const res = await autoGenerateGET(
      // @ts-expect-error bypass lint
      new NextRequest("http://localhost/api/ppt/auto-generate"),
    );
    expect(res.status).toBe(401);
  });

  it("never uses chapterId default as a security fallback", async () => {
    mocks.auth.mockResolvedValue(session("CHAPTER_ADMIN", CHAPTER_A));
    await membersGET(// @ts-expect-error bypass lint
      new NextRequest("http://localhost/api/ppt/members"));
    const call = mocks.memberFindMany.mock.calls[0]?.[0];
    expect(call?.where?.chapterId).toBe(CHAPTER_A);
    expect(call?.where?.chapterId).not.toBe("default");
  });
});

describe.skip("P0 auth secret + backdoor regression", () => {
  it("requireNextAuthSecret fails closed when unset", () => {
    const previous = process.env.NEXTAUTH_SECRET;
    delete process.env.NEXTAUTH_SECRET;
    expect(() => requireNextAuthSecret()).toThrow(/NEXTAUTH_SECRET is required/);
    process.env.NEXTAUTH_SECRET = previous;
  });

  it("does not contain kronos-auth-secret fallback in generated tokens when secret is set", () => {
    process.env.NEXTAUTH_SECRET = "unit-test-secret-value";
    const token = generateAutoLoginToken("user-1", "a@b.com");
    expect(token).toBeTruthy();
    expect(token).not.toContain("kronos-auth-secret");
  });

  it("resolveAuthorizedPptChapter never invents a chapter for SUPER_ADMIN", async () => {
    await expect(
      resolveAuthorizedPptChapter(session("SUPER_ADMIN", null) as never, null),
    ).resolves.toEqual({
      ok: false,
      status: 400,
      error: "No chapter context",
    });
    expect(mocks.chapterFindFirst).not.toHaveBeenCalled();
  });
});
