// @vitest-environment node
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";

const mocks = vi.hoisted(() => ({
  authorizeChapterAction: vi.fn(),
  auth: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: mocks.authorizeChapterAction,
}));

import { POST } from "../route";

const fixtureUrl = process.env.LAYOUT_ASSET_TEST_DATABASE_URL;

function ownedLoopbackFixture(url: string): string {
  const address = new URL(url);
  if (address.protocol !== "postgresql:" || address.hostname !== "127.0.0.1" || address.pathname !== "/attempt_fixture") {
    throw new Error("LAYOUT_ASSET_TEST_DATABASE_URL must be the owned loopback attempt_fixture database");
  }
  if (process.env.DATABASE_URL !== url) {
    throw new Error("DATABASE_URL must exactly match LAYOUT_ASSET_TEST_DATABASE_URL for this fixture");
  }
  return address.toString();
}

const prisma = fixtureUrl
  ? new PrismaClient({ datasources: { db: { url: ownedLoopbackFixture(fixtureUrl) } } })
  : null;
const ownedChapterIds = new Set<string>();
let uploadRoot = "";

function makePngBuffer(width: number, height: number): Buffer {
  const buf = Buffer.alloc(24);
  buf.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  return buf;
}

function buildUploadRequest(url: string, filename = "logo.png"): NextRequest {
  const form = new FormData();
  const bytes = makePngBuffer(400, 200);
  form.append("file", new File([new Uint8Array(bytes)], filename, { type: "image/png" }));
  return new NextRequest(url, { method: "POST", body: form });
}

function allowChapter(chapterId: string, userId = "layout-asset-fixture-user") {
  mocks.authorizeChapterAction.mockResolvedValue({
    ok: true,
    actor: { chapterId, userId, permissionRevision: 1 },
  });
}

describe.skipIf(!fixtureUrl)("POST /api/uploads/layout-asset on owned PostgreSQL", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    uploadRoot = path.join(os.tmpdir(), `bni-layout-asset-fixture-${process.pid}-${randomUUID()}`);
    process.env.UPLOAD_DIR = uploadRoot;
    mocks.auth.mockResolvedValue({ user: { id: "layout-asset-fixture-user" } });
  });

  afterEach(async () => {
    const chapterIds = [...ownedChapterIds];
    if (chapterIds.length) {
      await prisma!.layoutAsset.deleteMany({ where: { chapterId: { in: chapterIds } } });
      await prisma!.chapter.deleteMany({ where: { id: { in: chapterIds } } });
    }
    ownedChapterIds.clear();
    await rm(uploadRoot, { recursive: true, force: true });
    delete process.env.UPLOAD_DIR;
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it("writes a private managed asset for the explicit authorized chapter", async () => {
    const marker = randomUUID();
    const chapter = await prisma!.chapter.create({
      data: {
        id: `layout-asset-chapter-${marker}`,
        name: `Layout asset fixture ${marker}`,
        slug: `layout-asset-${marker}`,
        meetingDay: "WEDNESDAY",
      },
    });
    ownedChapterIds.add(chapter.id);
    allowChapter(chapter.id);

    const response = await POST(buildUploadRequest(
      `http://x/api/uploads/layout-asset?chapterId=${chapter.id}`,
    ));

    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body.asset.chapterId).toBe(chapter.id);
    expect(body.asset.url).toMatch(new RegExp(`/api/chapters/${chapter.id}/ppt-assets/`));
    expect(mocks.authorizeChapterAction).toHaveBeenCalledWith(
      expect.anything(),
      chapter.id,
      "ppt.edit",
    );

    const stored = await prisma!.layoutAsset.findUnique({
      where: { chapterId_sha256: { chapterId: chapter.id, sha256: body.asset.sha256 } },
    });
    expect(stored?.sizeBytes).toBe(24);
    await expect(
      import("node:fs/promises").then(({ readFile }) => readFile(path.join(uploadRoot, "private-layouts", chapter.id, body.asset.filename))),
    ).resolves.toEqual(makePngBuffer(400, 200));
  });

  it("does not create an asset when authorization denies a foreign chapter", async () => {
    mocks.authorizeChapterAction.mockResolvedValue({
      ok: false,
      status: 403,
      error: "Forbidden",
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    });

    const response = await POST(buildUploadRequest(
      "http://x/api/uploads/layout-asset?chapterId=foreign-chapter",
    ));

    expect(response.status).toBe(403);
    expect(await prisma!.layoutAsset.count()).toBe(0);
  });

  it("uses the authorized actor chapter when no query chapter is supplied", async () => {
    const marker = randomUUID();
    const chapter = await prisma!.chapter.create({
      data: {
        id: `layout-asset-chapter-${marker}`,
        name: `Layout asset fallback fixture ${marker}`,
        slug: `layout-asset-fallback-${marker}`,
        meetingDay: "WEDNESDAY",
      },
    });
    ownedChapterIds.add(chapter.id);
    allowChapter(chapter.id);

    const response = await POST(buildUploadRequest("http://x/api/uploads/layout-asset"));

    expect(response.status).toBe(201);
    expect((await response.json()).asset.chapterId).toBe(chapter.id);
    expect(mocks.authorizeChapterAction).toHaveBeenCalledWith(
      expect.anything(),
      null,
      "ppt.edit",
    );
  });
});
