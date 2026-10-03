import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PptJobStatus } from "@/lib/ppt/jobs/types";

const JOB_ID = "11111111-1111-4111-8111-111111111111";
const CHAPTER_A = "chapter-1";
const CHAPTER_B = "chapter-2";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  authorizePptChapterAction: vi.fn(),
  getPptJob: vi.fn(),
  fetchPptJobDownload: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/ppt/jobs/authorization", () => ({
  isValidPptJobId: (value: string) => value === JOB_ID,
  authorizePptChapterAction: mocks.authorizePptChapterAction,
}));
vi.mock("@/lib/ppt/jobs/client", () => ({
  getPptJob: mocks.getPptJob,
  fetchPptJobDownload: mocks.fetchPptJobDownload,
}));

import { GET } from "../route";

function session(chapterId: string, role = "CHAPTER_ADMIN") {
  return {
    user: { id: "user-1", role, chapterId, email: "admin@example.test" },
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
    slidesCount: 1,
    slideKeys: ["opening"],
    filename: "weekly-meeting.zip",
    artifactSize: 8,
    etag: "etag-value",
    createdAt: "2026-08-26T08:30:00.000Z",
    startedAt: "2026-08-26T08:30:01.000Z",
    completedAt: "2026-08-26T08:30:02.000Z",
    expiresAt: "2026-08-27T08:30:02.000Z",
    error: null,
    ...overrides,
  };
}

function callRoute(
  jobId = JOB_ID,
  headers?: HeadersInit,
  chapterId: string | null = CHAPTER_A,
) {
  const query = chapterId === null ? "" : `?chapterId=${encodeURIComponent(chapterId)}`;
  return GET(
    new Request(`http://localhost/api/ppt/jobs/${jobId}/download${query}`, { headers }),
    { params: Promise.resolve({ jobId }) },
  );
}

describe("GET /api/ppt/jobs/[jobId]/download", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue(session("chapter-1"));
    mocks.authorizePptChapterAction.mockResolvedValue({ ok: true, chapterId: CHAPTER_A });
    mocks.getPptJob.mockResolvedValue(readyJob());
    mocks.fetchPptJobDownload.mockResolvedValue(
      new Response("zip-body", {
        status: 200,
        headers: { "Content-Type": "application/zip" },
      }),
    );
  });

  it("rejects an unauthenticated request before job or content lookup", async () => {
    mocks.auth.mockResolvedValue(null);

    const response = await callRoute();

    expect(response.status).toBe(401);
    expect(mocks.getPptJob).not.toHaveBeenCalled();
    expect(mocks.fetchPptJobDownload).not.toHaveBeenCalled();
  });

  it("rejects a malformed job UUID before constructing an upstream path", async () => {
    const response = await callRoute("..%2F..%2Fhealth");

    expect(response.status).toBe(400);
    expect(mocks.getPptJob).not.toHaveBeenCalled();
    expect(mocks.fetchPptJobDownload).not.toHaveBeenCalled();
  });

  it("requires explicit context before any job or content lookup", async () => {
    mocks.authorizePptChapterAction.mockResolvedValue({
      ok: false,
      status: 400,
      error: "An explicit chapter context is required",
    });

    const response = await callRoute(JOB_ID, undefined, null);

    expect(response.status).toBe(400);
    expect(mocks.authorizePptChapterAction).toHaveBeenCalledWith(
      session("chapter-1"),
      null,
      "ppt.read",
    );
    expect(mocks.getPptJob).not.toHaveBeenCalled();
    expect(mocks.fetchPptJobDownload).not.toHaveBeenCalled();
  });

  it("denies a stale or foreign actor before any job or content lookup", async () => {
    mocks.authorizePptChapterAction.mockResolvedValue({
      ok: false,
      status: 403,
      error: "Forbidden",
    });

    const response = await callRoute(JOB_ID, undefined, CHAPTER_B);

    expect(response.status).toBe(403);
    expect(mocks.getPptJob).not.toHaveBeenCalled();
    expect(mocks.fetchPptJobDownload).not.toHaveBeenCalled();
  });

  it("does not use a returned foreign job as caller context", async () => {
    mocks.getPptJob.mockResolvedValue(readyJob({ chapterId: CHAPTER_B }));

    const response = await callRoute();

    expect(response.status).toBe(404);
    expect(mocks.fetchPptJobDownload).not.toHaveBeenCalled();
  });

  it.each([200, 206] as const)(
    "forwards a %s artifact stream by identity without buffering",
    async (status) => {
      const upstream = new Response("zip-body", {
        status,
        headers: {
          "Content-Type": "application/zip",
          "Content-Disposition": 'attachment; filename="meeting.zip"',
          "Content-Length": "8",
          "Content-Range": "bytes 0-7/8",
          "Accept-Ranges": "bytes",
          ETag: '"etag-value"',
          "Cache-Control": "private, no-store",
          "Set-Cookie": "secret=1",
          "X-Internal-Path": "/app/static/downloads/private.zip",
        },
      });
      const arrayBufferSpy = vi.spyOn(upstream, "arrayBuffer");
      const blobSpy = vi.spyOn(upstream, "blob");
      mocks.fetchPptJobDownload.mockResolvedValue(upstream);

      const response = await callRoute(JOB_ID, {
        Range: "bytes=0-7",
        "If-Range": '"etag-value"',
        Authorization: "Bearer secret",
        Cookie: "session=secret",
      });

      expect(response.status).toBe(status);
      expect(response.body).toBe(upstream.body);
      expect(arrayBufferSpy).not.toHaveBeenCalled();
      expect(blobSpy).not.toHaveBeenCalled();
      expect(mocks.fetchPptJobDownload).toHaveBeenCalledWith(JOB_ID, {
        range: "bytes=0-7",
        "if-range": '"etag-value"',
      });
      expect(Object.fromEntries(response.headers)).toEqual({
        "accept-ranges": "bytes",
        "cache-control": "private, no-store",
        "content-disposition": 'attachment; filename="meeting.zip"',
        "content-length": "8",
        "content-range": "bytes 0-7/8",
        "content-type": "application/zip",
        etag: '"etag-value"',
      });
    },
  );

  it.each([409, 410, 416] as const)(
    "forwards a bounded small %s error",
    async (status) => {
      mocks.fetchPptJobDownload.mockResolvedValue(
        new Response(JSON.stringify({ error: "Unavailable" }), {
          status,
          headers: { "Content-Type": "application/json" },
        }),
      );

      const response = await callRoute();

      expect(response.status).toBe(status);
      expect(await response.json()).toEqual({ error: "Unavailable" });
    },
  );

  it("replaces an oversized upstream error with sanitized small JSON", async () => {
    const privateBody = `private-job-data:${"x".repeat(5000)}`;
    mocks.fetchPptJobDownload.mockResolvedValue(
      new Response(privateBody, {
        status: 409,
        headers: {
          "Content-Type": "text/plain",
          "Content-Length": String(privateBody.length),
          "X-Internal-Path": "/app/static/downloads/private.zip",
        },
      }),
    );

    const response = await callRoute();
    const text = await response.text();

    expect(response.status).toBe(409);
    expect(new TextEncoder().encode(text).byteLength).toBeLessThanOrEqual(4096);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(response.headers.get("content-length")).not.toBe(String(privateBody.length));
    expect(text).not.toContain("private-job-data");
    expect(JSON.parse(text)).toEqual({ error: "PPT download unavailable" });
  });

  it("does not forward an unexpected upstream status", async () => {
    mocks.fetchPptJobDownload.mockResolvedValue(
      new Response("private traceback", { status: 500 }),
    );

    const response = await callRoute();

    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: "PPT download unavailable" });
  });

  it("sanitizes an upstream error stream failure", async () => {
    mocks.fetchPptJobDownload.mockResolvedValue(
      new Response(
        new ReadableStream({
          start(controller) {
            controller.error(new Error(`private ${JOB_ID} traceback`));
          },
        }),
        { status: 409, headers: { "Content-Type": "text/plain" } },
      ),
    );

    const response = await callRoute();

    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: "PPT download unavailable" });
  });
});
