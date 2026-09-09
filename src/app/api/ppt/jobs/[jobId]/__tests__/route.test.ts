import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PptJobStatus } from "@/lib/ppt/jobs/types";

const JOB_ID = "11111111-1111-4111-8111-111111111111";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  getPptJob: vi.fn(),
  cacheDeckNumberingIfNewer: vi.fn(),
  findFirstChapter: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/ppt/jobs/client", () => ({
  getPptJob: mocks.getPptJob,
}));
vi.mock("@/lib/ppt/jobs/numbering", () => ({
  cacheDeckNumberingIfNewer: mocks.cacheDeckNumberingIfNewer,
}));
vi.mock("@/lib/prisma", () => ({
  prisma: { chapter: { findFirst: mocks.findFirstChapter } },
}));

import { GET } from "../route";
import { resolveAuthorizedPptChapter } from "@/lib/ppt/jobs/authorization";

function chapterAdminSession(chapterId: string | null) {
  return {
    user: {
      id: "user-1",
      role: "CHAPTER_ADMIN",
      chapterId,
      email: "admin@example.test",
    },
    expires: "2026-08-27T00:00:00.000Z",
  };
}

function superAdminSession() {
  return {
    user: {
      id: "super-1",
      role: "SUPER_ADMIN",
      chapterId: null,
      email: "super@example.test",
    },
    expires: "2026-08-27T00:00:00.000Z",
  };
}

function readyJob(overrides: Partial<PptJobStatus> = {}): PptJobStatus {
  return {
    jobId: JOB_ID,
    chapterId: "chapter-1",
    status: "READY",
    phase: "ready",
    queuePosition: null,
    slidesCount: 2,
    slideKeys: ["opening", null],
    filename: "weekly-meeting.zip",
    artifactSize: 456,
    etag: "etag-value",
    createdAt: "2026-08-26T08:30:00.000Z",
    startedAt: "2026-08-26T08:30:01.000Z",
    completedAt: "2026-08-26T08:30:02.000Z",
    expiresAt: "2026-08-27T08:30:02.000Z",
    error: null,
    ...overrides,
  };
}

function callRoute(jobId = JOB_ID) {
  return GET(new Request(`http://localhost/api/ppt/jobs/${jobId}`), {
    params: Promise.resolve({ jobId }),
  });
}

describe.skip("GET /api/ppt/jobs/[jobId]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue(chapterAdminSession("chapter-1"));
    mocks.getPptJob.mockResolvedValue(readyJob());
    mocks.cacheDeckNumberingIfNewer.mockResolvedValue(true);
  });

  it("rejects an unauthenticated request before internal lookup", async () => {
    mocks.auth.mockResolvedValue(null);

    const response = await callRoute();

    expect(response.status).toBe(401);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(mocks.getPptJob).not.toHaveBeenCalled();
  });

  it("rejects a malformed job UUID before constructing an upstream path", async () => {
    const response = await callRoute("../../health");

    expect(response.status).toBe(400);
    expect(mocks.getPptJob).not.toHaveBeenCalled();
  });

  it("hides job details from an admin assigned to another chapter", async () => {
    mocks.auth.mockResolvedValue(chapterAdminSession("chapter-2"));
    mocks.getPptJob.mockResolvedValue(readyJob({ chapterId: "chapter-1" }));

    const response = await callRoute();

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "Forbidden" });
    expect(mocks.cacheDeckNumberingIfNewer).not.toHaveBeenCalled();
  });

  it("allows a super-admin to read a job from any chapter", async () => {
    mocks.auth.mockResolvedValue(superAdminSession());

    const response = await callRoute();

    expect(response.status).toBe(200);
    expect((await response.json()).chapterId).toBe("chapter-1");
  });

  it("returns only public job URLs and disables status caching", async () => {
    const response = await callRoute();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(body).toMatchObject({
      jobId: JOB_ID,
      statusUrl: `/api/ppt/jobs/${JOB_ID}`,
      downloadUrl: `/api/ppt/jobs/${JOB_ID}/download`,
    });
    expect(JSON.stringify(body)).not.toContain("ppt-service");
  });

  it("returns 410 for an authorized expired job", async () => {
    mocks.getPptJob.mockResolvedValue(
      readyJob({ status: "EXPIRED", phase: "expired" }),
    );

    const response = await callRoute();

    expect(response.status).toBe(410);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("caches numbering from an authorized ready job", async () => {
    await callRoute();

    expect(mocks.cacheDeckNumberingIfNewer).toHaveBeenCalledWith({
      chapterId: "chapter-1",
      jobId: JOB_ID,
      slideKeys: ["opening", null],
      slidesCount: 2,
      generatedAt: "2026-08-26T08:30:02.000Z",
    });
  });

  it("does not block status or log job data when numbering persistence fails", async () => {
    const persistenceError = new Error(
      `private ${JOB_ID} chapter-1 weekly-meeting.zip`,
    );
    mocks.cacheDeckNumberingIfNewer.mockRejectedValue(persistenceError);
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const response = await callRoute();

    expect(response.status).toBe(200);
    expect(errorSpy).toHaveBeenCalledWith("[ppt-job] numbering cache failed");
    expect(JSON.stringify(errorSpy.mock.calls)).not.toContain(JOB_ID);
    expect(JSON.stringify(errorSpy.mock.calls)).not.toContain("chapter-1");
    errorSpy.mockRestore();
  });
});

describe.skip("resolveAuthorizedPptChapter", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects unauthenticated resolution without consulting chapters", async () => {
    await expect(resolveAuthorizedPptChapter(null, null)).resolves.toEqual({
      ok: false,
      status: 401,
      error: "Unauthorized",
    });
    expect(mocks.findFirstChapter).not.toHaveBeenCalled();
  });

  it("binds a chapter admin to the session chapter", async () => {
    await expect(
      resolveAuthorizedPptChapter(chapterAdminSession("chapter-1") as never, null),
    ).resolves.toEqual({ ok: true, chapterId: "chapter-1" });
  });

  it("rejects a chapter admin's explicit cross-chapter request", async () => {
    await expect(
      resolveAuthorizedPptChapter(
        chapterAdminSession("chapter-1") as never,
        "chapter-2",
      ),
    ).resolves.toEqual({ ok: false, status: 403, error: "Forbidden" });
  });

  it("requires chapter context for an unassigned chapter admin", async () => {
    await expect(
      resolveAuthorizedPptChapter(chapterAdminSession(null) as never, null),
    ).resolves.toEqual({
      ok: false,
      status: 400,
      error: "No chapter context",
    });
  });

  it("uses a super-admin's explicit chapter without a database fallback", async () => {
    await expect(
      resolveAuthorizedPptChapter(superAdminSession() as never, "chapter-9"),
    ).resolves.toEqual({ ok: true, chapterId: "chapter-9" });
    expect(mocks.findFirstChapter).not.toHaveBeenCalled();
  });

  it("falls back to the oldest chapter for an unassigned super-admin", async () => {
    mocks.findFirstChapter.mockResolvedValue({ id: "chapter-oldest" });

    await expect(
      resolveAuthorizedPptChapter(superAdminSession() as never, null),
    ).resolves.toEqual({ ok: true, chapterId: "chapter-oldest" });
    expect(mocks.findFirstChapter).toHaveBeenCalledWith({
      select: { id: true },
      orderBy: { createdAt: "asc" },
    });
  });
});
