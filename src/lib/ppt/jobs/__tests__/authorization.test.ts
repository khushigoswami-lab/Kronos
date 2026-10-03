import { NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  authorizeChapterAction: vi.fn(),
}));

vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: mocks.authorizeChapterAction,
}));

import {
  authorizePptChapterAction,
  chapterIdFromLayoutsSrc,
} from "../authorization";

const session = {
  user: {
    id: "user-a",
    role: "SUPER_ADMIN",
    chapterId: "stale-session-chapter",
  },
  expires: "2026-10-04T00:00:00.000Z",
} as never;

function granted(chapterId: string) {
  return {
    ok: true as const,
    actor: {
      userId: "user-a",
      role: "CHAPTER_ADMIN",
      chapterId,
      memberId: null,
      capabilities: ["ppt.read", "ppt.edit", "ppt.generate"],
      permissionRevision: "live-revision",
    },
  };
}

describe("authorizePptChapterAction", () => {
  beforeEach(() => vi.clearAllMocks());

  it("uses only the explicit caller chapter and typed capability", async () => {
    mocks.authorizeChapterAction.mockResolvedValue(granted("chapter-a"));

    await expect(
      authorizePptChapterAction(session, "chapter-a", "ppt.generate"),
    ).resolves.toMatchObject({
      ok: true,
      chapterId: "chapter-a",
      actor: expect.objectContaining({
        userId: "user-a",
        permissionRevision: "live-revision",
      }),
    });

    expect(mocks.authorizeChapterAction).toHaveBeenCalledWith(
      session,
      "chapter-a",
      "ppt.generate",
    );
    expect(mocks.authorizeChapterAction).toHaveBeenCalledTimes(1);
  });

  it("does not substitute a stale session chapter for a missing SA context", async () => {
    mocks.authorizeChapterAction.mockResolvedValue({
      ok: false as const,
      response: NextResponse.json(
        { error: "An explicit chapter context is required" },
        { status: 400 },
      ),
    });

    await expect(
      authorizePptChapterAction(session, null, "ppt.read"),
    ).resolves.toMatchObject({
      ok: false,
      status: 400,
      error: "An explicit chapter context is required",
    });
    expect(mocks.authorizeChapterAction).toHaveBeenCalledWith(
      session,
      null,
      "ppt.read",
    );
  });

  it("forwards the central live-user denial rather than trusting an old JWT role", async () => {
    mocks.authorizeChapterAction.mockResolvedValue({
      ok: false as const,
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    });

    await expect(
      authorizePptChapterAction(session, "chapter-a", "ppt.edit"),
    ).resolves.toMatchObject({ ok: false, status: 403, error: "Forbidden" });
  });
});

describe("chapterIdFromLayoutsSrc", () => {
  it("accepts only a canonical chapter-scoped layout URL", () => {
    expect(
      chapterIdFromLayoutsSrc("/uploads/layouts/chapter-a/deck.pptx"),
    ).toBe("chapter-a");
  });

  it.each([
    "/uploads/layouts/deck.pptx",
    "/uploads/layouts/../other/deck.pptx",
    "/uploads/layouts/chapter-a/../other/deck.pptx",
    "/uploads/layouts/chapter-a",
    "/uploads/members/chapter-a/deck.pptx",
    "https://outside.example/uploads/layouts/chapter-a/deck.pptx",
  ])("rejects noncanonical or traversal source %s", (src) => {
    expect(chapterIdFromLayoutsSrc(src)).toBeNull();
  });
});
