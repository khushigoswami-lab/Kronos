import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  authorizeChapterAction: vi.fn(),
  draftFindUnique: vi.fn(),
  draftUpdateMany: vi.fn(),
  draftCreate: vi.fn(),
  assetFindMany: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: mocks.authorizeChapterAction,
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    chapterPptDraft: {
      findUnique: mocks.draftFindUnique,
      updateMany: mocks.draftUpdateMany,
      create: mocks.draftCreate,
    },
    layoutAsset: { findMany: mocks.assetFindMany },
  },
  Prisma: { PrismaClientKnownRequestError: class extends Error {} },
}));

import { GET, PUT } from "../route";

const chapterA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const chapterB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const assetId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

function params(chapterId = chapterA) {
  return { params: Promise.resolve({ chapterId }) };
}

function put(payload: unknown) {
  return new NextRequest(`http://localhost/api/chapters/${chapterA}/ppt-draft`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.auth.mockResolvedValue({ user: { id: "admin-a" } });
  mocks.authorizeChapterAction.mockResolvedValue({
    ok: true,
    actor: { userId: "admin-a", chapterId: chapterA },
  });
  mocks.draftFindUnique.mockResolvedValue(null);
  mocks.draftUpdateMany.mockResolvedValue({ count: 1 });
  mocks.draftCreate.mockResolvedValue({
    revision: 1,
    payloadJson: { slides: { welcome: { heading: "Chapter A" } }, enabled: { welcome: true } },
    updatedAt: new Date("2026-10-03T00:00:00.000Z"),
  });
  mocks.assetFindMany.mockResolvedValue([]);
});

describe("chapter PPT draft", () => {
  it("returns an independent empty default without creating a global draft", async () => {
    const response = await GET(new NextRequest("http://localhost/draft"), params());

    expect(mocks.authorizeChapterAction).toHaveBeenCalledWith(
      { user: { id: "admin-a" } }, chapterA, "chapter.manage",
    );
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      payload: { slides: {}, enabled: {} }, warnings: [], revision: 0, updatedAt: null,
    });
    expect(mocks.draftCreate).not.toHaveBeenCalled();
  });

  it("rejects a chapter A session attempting a chapter B draft before draft lookup", async () => {
    mocks.authorizeChapterAction.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    });

    const response = await GET(new NextRequest("http://localhost/draft"), params(chapterB));

    expect(response.status).toBe(403);
    expect(mocks.draftFindUnique).not.toHaveBeenCalled();
  });

  it("persists a valid chapter-private payload with optimistic revision", async () => {
    const payload = {
      revision: 0,
      payload: {
        slides: { welcome: { heading: "Chapter A" } },
        enabled: { welcome: true },
      },
    };
    mocks.draftUpdateMany.mockResolvedValue({ count: 0 });

    const response = await PUT(put(payload), params());

    expect(response.status).toBe(200);
    expect(mocks.draftCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        chapterId: chapterA,
        revision: 1,
        updatedByUserId: "admin-a",
        payloadJson: payload.payload,
      }),
      select: expect.any(Object),
    });
  });

  it("returns 409 without revealing another draft when the submitted revision is stale", async () => {
    mocks.draftUpdateMany.mockResolvedValue({ count: 0 });
    const response = await PUT(put({
      revision: 4,
      payload: { slides: {}, enabled: {} },
    }), params());

    expect(response.status).toBe(409);
    expect(mocks.draftCreate).not.toHaveBeenCalled();
  });

  it("rejects a private asset URL whose asset is not owned by this chapter", async () => {
    mocks.assetFindMany.mockResolvedValue([]);

    const response = await PUT(put({
      revision: 0,
      payload: {
        slides: { weekly: { photo: `/api/chapters/${chapterA}/ppt-assets/${assetId}` } },
        enabled: {},
      },
    }), params());

    expect(response.status).toBe(400);
    expect(mocks.draftUpdateMany).not.toHaveBeenCalled();
  });
});
