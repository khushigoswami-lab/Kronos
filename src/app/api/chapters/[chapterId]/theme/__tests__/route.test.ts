import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  authorize: vi.fn(),
  findTheme: vi.fn(),
  upsertTheme: vi.fn(),
  findAssets: vi.fn(),
  updateAssets: vi.fn(),
  transaction: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: mocks.authorize,
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    $transaction: mocks.transaction,
    chapterTheme: { findUnique: mocks.findTheme, upsert: mocks.upsertTheme },
    layoutAsset: { findMany: mocks.findAssets, updateMany: mocks.updateAssets },
  },
}));

import { GET, PUT } from "../route";

const chapterId = "theme-route-fixture";
const actor = {
  userId: "theme-route-actor",
  chapterId,
  capabilities: ["ppt.read", "ppt.edit"],
  permissionRevision: "fixture-revision",
};

let storedTheme: Record<string, unknown> | null;

function params() {
  return { params: Promise.resolve({ chapterId }) };
}

function put(body: unknown) {
  return new NextRequest(`http://fixture.test/api/chapters/${chapterId}/theme`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  storedTheme = null;
  mocks.auth.mockResolvedValue({ user: { id: actor.userId } });
  mocks.authorize.mockResolvedValue({ ok: true, actor });
  mocks.findTheme.mockImplementation(async () => storedTheme);
  mocks.findAssets.mockImplementation(async ({ where }: { where: { id: { in: string[] } } }) =>
    where.id.in.map((id) => ({
      id,
      chapterId,
      filename: `${id}.png`,
      sha256: `${id}-hash`,
      publishingScope: "PRIVATE_PPT" as const,
    })),
  );
  mocks.updateAssets.mockResolvedValue({ count: 1 });
  mocks.upsertTheme.mockImplementation(async ({ create, update }: { create: Record<string, unknown>; update: Record<string, unknown> }) => {
    storedTheme = { id: "theme-fixture", ...(storedTheme ?? create), ...(storedTheme ? update : {}) };
    return storedTheme;
  });
  mocks.transaction.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) => callback({
    chapterTheme: { findUnique: mocks.findTheme, upsert: mocks.upsertTheme },
    layoutAsset: { findMany: mocks.findAssets, updateMany: mocks.updateAssets },
  }));
});

describe("PUT /api/chapters/[chapterId]/theme", () => {
  it("round-trips two owned logos through the live ppt edit/read route contract", async () => {
    const body = {
      logos: [
        { assetId: "asset-1", xIn: 0.5, yIn: 6, widthIn: 1.5, opacity: null },
        { assetId: "asset-2", xIn: 2.5, yIn: 6, widthIn: 1.5, opacity: 0.8 },
      ],
    };

    const putResponse = await PUT(put(body), params());

    expect(putResponse.status).toBe(200);
    expect((await putResponse.json()).data.logos).toHaveLength(2);
    expect(mocks.authorize).toHaveBeenCalledWith(expect.anything(), chapterId, "ppt.edit");
    expect(mocks.updateAssets).toHaveBeenCalledWith({
      where: { id: "asset-1", chapterId, publishingScope: "PRIVATE_PPT" },
      data: { publishingScope: "PUBLIC_CHAPTER_BRANDING" },
    });

    const getResponse = await GET(new NextRequest(`http://fixture.test/api/chapters/${chapterId}/theme`), params());

    expect(getResponse.status).toBe(200);
    expect((await getResponse.json()).data.logos).toHaveLength(2);
    expect(mocks.authorize).toHaveBeenLastCalledWith(expect.anything(), chapterId, "ppt.read");
  });

  it("round-trips timerFontFamily without a database or cached-session dependency", async () => {
    const putResponse = await PUT(put({ timerFontFamily: "Poppins" }), params());

    expect(putResponse.status).toBe(200);
    expect((await putResponse.json()).data.timerFontFamily).toBe("Poppins");

    const getResponse = await GET(new NextRequest(`http://fixture.test/api/chapters/${chapterId}/theme`), params());

    expect(getResponse.status).toBe(200);
    expect((await getResponse.json()).data.timerFontFamily).toBe("Poppins");
    expect(mocks.findAssets).not.toHaveBeenCalled();
  });
});
