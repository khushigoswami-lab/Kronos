import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  fetchPptJobDownload,
  getPptJob,
  submitPptJob,
} from "../client";
import {
  addPublicPptJobUrls,
  parsePptJobAdmission,
  parsePptJobStatus,
  type PptJobRequest,
  type PptJobStatus,
} from "../types";

const JOB_ID = "11111111-1111-4111-8111-111111111111";

function validRequest(): PptJobRequest {
  return {
    fingerprint: "a".repeat(64),
    chapterId: "chapter-1",
    downloadFilename: "weekly-meeting.zip",
    payload: { slides: {}, enabled: { opening: true } },
    attachments: [
      {
        memberName: "presentations/opening.pptx",
        sourcePath: "/uploads/opening.pptx",
        size: 123,
        mtimeNs: "9007199254740993",
      },
    ],
    contractVersion: 1,
  };
}

function queuedStatus(): PptJobStatus {
  return {
    jobId: JOB_ID,
    chapterId: "chapter-1",
    status: "QUEUED",
    phase: "queued",
    queuePosition: 1,
    slidesCount: null,
    slideKeys: [],
    filename: null,
    artifactSize: null,
    etag: null,
    createdAt: "2026-08-26T08:30:00+00:00",
    startedAt: null,
    completedAt: null,
    expiresAt: null,
    error: null,
    warnings: [],
  };
}

function readyStatus(): PptJobStatus {
  return {
    ...queuedStatus(),
    status: "READY",
    phase: "ready",
    queuePosition: null,
    slidesCount: 2,
    slideKeys: ["opening", null],
    filename: "weekly-meeting.zip",
    artifactSize: 456,
    etag: "e".repeat(64),
    startedAt: "2026-08-26T08:30:01+00:00",
    completedAt: "2026-08-26T08:30:02+00:00",
    expiresAt: "2026-08-27T08:30:02+00:00",
  };
}

function jsonResponse(body: unknown, status = 200, headers?: HeadersInit) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

describe("PPT job runtime parsers", () => {
  it("accepts the exact status and admission contracts", () => {
    expect(parsePptJobStatus(queuedStatus())).toEqual(queuedStatus());
    expect(
      parsePptJobAdmission({ ...queuedStatus(), deduplicated: false }),
    ).toEqual({ ...queuedStatus(), deduplicated: false });
  });

  it("accepts legacy statuses without warnings as an empty warning list", () => {
    const legacyStatus = Object.fromEntries(
      Object.entries(queuedStatus()).filter(([key]) => key !== "warnings"),
    );

    expect(parsePptJobStatus(legacyStatus)).toEqual(queuedStatus());
    expect(
      parsePptJobAdmission({ ...legacyStatus, deduplicated: false }),
    ).toEqual({ ...queuedStatus(), deduplicated: false });
  });

  it("accepts typed champion warnings without relaxing their schema", () => {
    const status = {
      ...queuedStatus(),
      warnings: [
        {
          code: "CHAMPION_PAGE_CAP_EXCEEDED",
          slideKey: "slide_37_champions",
          configuredCap: 3,
          requiredPages: 4,
        },
      ],
    };

    expect(parsePptJobStatus(status)).toEqual(status);
  });

  it.each([
    ["non-UUID jobId", { ...queuedStatus(), jobId: "job-1" }],
    ["unknown status", { ...queuedStatus(), status: "WAITING" }],
    [
      "missing chapterId",
      Object.fromEntries(
        Object.entries(queuedStatus()).filter(([key]) => key !== "chapterId"),
      ),
    ],
    ["unsafe integer queue position", { ...queuedStatus(), queuePosition: Number.MAX_SAFE_INTEGER + 1 }],
    ["invalid slide key", { ...queuedStatus(), slideKeys: [false] }],
    ["non-ISO timestamp", { ...queuedStatus(), createdAt: "0" }],
    ["unexpected field", { ...queuedStatus(), privatePayload: {} }],
    [
      "unknown warning field",
      {
        ...queuedStatus(),
        warnings: [
          {
            code: "CHAMPION_PAGE_CAP_EXCEEDED",
            slideKey: "slide_37_champions",
            configuredCap: 3,
            requiredPages: 4,
            privatePayload: {},
          },
        ],
      },
    ],
    [
      "impossible warning page count",
      {
        ...queuedStatus(),
        warnings: [
          {
            code: "CHAMPION_PAGE_CAP_EXCEEDED",
            slideKey: "slide_37_champions",
            configuredCap: 4,
            requiredPages: 4,
          },
        ],
      },
    ],
  ])("rejects %s", (_name, response) => {
    expect(() => parsePptJobStatus(response)).toThrow(TypeError);
  });

  it.each(["filename", "artifactSize", "etag", "expiresAt"] as const)(
    "rejects READY without %s",
    (field) => {
      expect(() =>
        parsePptJobStatus({ ...readyStatus(), [field]: null }),
      ).toThrow(`READY PPT job is missing ${field}`);
    },
  );

  it("rejects an admission without the exact deduplication flag", () => {
    expect(() => parsePptJobAdmission(queuedStatus())).toThrow(TypeError);
    expect(() =>
      parsePptJobAdmission({ ...queuedStatus(), deduplicated: "false" }),
    ).toThrow(TypeError);
  });

  it("adds only job-derived public status and download URLs", () => {
    expect(addPublicPptJobUrls(queuedStatus())).toEqual({
      ...queuedStatus(),
      statusUrl: `/api/ppt/jobs/${JOB_ID}?chapterId=chapter-1`,
      downloadUrl: `/api/ppt/jobs/${JOB_ID}/download?chapterId=chapter-1`,
    });
  });
});

describe("internal PPT job client", () => {
  beforeEach(() => {
    vi.stubEnv("PPT_SERVICE_URL", "http://ppt-service:5051/");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("submits the exact internal JSON contract without using a cache", async () => {
    let requestedUrl = "";
    let requestedInit: RequestInit | undefined;
    vi.stubGlobal("fetch", async (url: string | URL | Request, init?: RequestInit) => {
      requestedUrl = String(url);
      requestedInit = init;
      return jsonResponse({ ...queuedStatus(), deduplicated: false }, 202);
    });

    await expect(submitPptJob(validRequest())).resolves.toEqual({
      ...queuedStatus(),
      deduplicated: false,
    });
    expect(requestedUrl).toBe("http://ppt-service:5051/jobs");
    expect(requestedInit).toMatchObject({
      method: "POST",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
    });
    const rawBody = String(requestedInit?.body);
    expect(rawBody).toContain('"mtime_ns":9007199254740993');
    expect(JSON.parse(rawBody)).toMatchObject({
      fingerprint: "a".repeat(64),
      chapter_id: "chapter-1",
      download_filename: "weekly-meeting.zip",
      payload: { slides: {}, enabled: { opening: true } },
      attachments: [
        {
          member_name: "presentations/opening.pptx",
          source_path: "/uploads/opening.pptx",
          size: 123,
        },
      ],
      contract_version: 1,
    });
  });

  it("rejects a leading-zero mtime before emitting invalid JSON", async () => {
    vi.stubGlobal("fetch", async () =>
      jsonResponse({ ...queuedStatus(), deduplicated: false }, 202),
    );
    const request = validRequest();
    request.attachments[0].mtimeNs = "001";

    await expect(submitPptJob(request)).rejects.toThrow(
      "PPT attachment mtimeNs must be a canonical unsigned decimal integer",
    );
  });

  it.each([
    ["null", null],
    ["an array", []],
    ["a non-plain object", new Date("2026-08-26T00:00:00Z")],
  ])("rejects %s as the top-level payload", async (_name, payload) => {
    vi.stubGlobal("fetch", async () =>
      jsonResponse({ ...queuedStatus(), deduplicated: false }, 202),
    );

    await expect(
      submitPptJob({
        ...validRequest(),
        payload: payload as unknown as Record<string, unknown>,
      }),
    ).rejects.toThrow("PPT job payload must be a plain object");
  });

  it.each([
    ["undefined", undefined, "Unsupported PPT payload value: undefined"],
    ["a function", () => undefined, "Unsupported PPT payload value: function"],
    ["a symbol", Symbol("unsupported"), "Unsupported PPT payload value: symbol"],
    ["BigInt", BigInt(1), "Unsupported PPT payload value: bigint"],
    ["NaN", Number.NaN, "Non-finite number in PPT payload"],
    ["Infinity", Number.POSITIVE_INFINITY, "Non-finite number in PPT payload"],
  ])("rejects %s inside the payload", async (_name, value, message) => {
    vi.stubGlobal("fetch", async () =>
      jsonResponse({ ...queuedStatus(), deduplicated: false }, 202),
    );

    await expect(
      submitPptJob({
        ...validRequest(),
        payload: { value },
      }),
    ).rejects.toThrow(message as string);
  });

  it("rejects a cyclic payload through the shared canonical contract", async () => {
    vi.stubGlobal("fetch", async () =>
      jsonResponse({ ...queuedStatus(), deduplicated: false }, 202),
    );
    const payload: Record<string, unknown> = {};
    payload.self = payload;

    await expect(
      submitPptJob({ ...validRequest(), payload }),
    ).rejects.toThrow("Cyclic PPT payload");
  });

  it("gets and strictly parses a status without using a cache", async () => {
    let requestedUrl = "";
    let requestedInit: RequestInit | undefined;
    vi.stubGlobal("fetch", async (url: string | URL | Request, init?: RequestInit) => {
      requestedUrl = String(url);
      requestedInit = init;
      return jsonResponse(readyStatus());
    });

    await expect(getPptJob(JOB_ID)).resolves.toEqual(readyStatus());
    expect(requestedUrl).toBe(`http://ppt-service:5051/jobs/${JOB_ID}`);
    expect(requestedInit).toEqual({
      cache: "no-store",
      signal: expect.any(AbortSignal),
    });
  });

  it.each([[2000, 2000], [undefined, 60_000]])("cancels a stalled status transport within its requested budget %s", async (timeout, expectedMs) => {
    vi.useFakeTimers();
    const timeoutSpy = vi.spyOn(AbortSignal, "timeout").mockImplementation(ms => {
      const controller = new AbortController();
      setTimeout(() => controller.abort(new DOMException("Timed out", "TimeoutError")), ms);
      return controller.signal;
    });
    try {
      vi.stubGlobal("fetch", (_url: unknown, init: RequestInit) => new Promise((_resolve, reject) => {
        init.signal!.addEventListener("abort", () => reject(init.signal!.reason), { once: true });
      }));
      let settled = false;
      // The cast permits running RED against the previous one-argument client.
      const lookup = (getPptJob as (id: string, timeoutMs?: number) => Promise<PptJobStatus>)(JOB_ID, timeout)
        .catch(error => { settled = true; return error; });
      await vi.advanceTimersByTimeAsync(expectedMs! - 1);
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(settled).toBe(true);
      await expect(lookup).resolves.toMatchObject({ name: "PptJobTimeoutError" });
    } finally { timeoutSpy.mockRestore(); vi.useRealTimers(); }
  });

  it("rejects malformed successful JSON instead of trusting its shape", async () => {
    vi.stubGlobal("fetch", async () =>
      jsonResponse({ ...queuedStatus(), status: "WAITING" }),
    );

    await expect(getPptJob(JOB_ID)).rejects.toThrow("Invalid PPT job response");
  });

  it("maps queue responses without hiding Retry-After metadata", async () => {
    vi.stubGlobal("fetch", async () =>
      jsonResponse({ error: "Queue full" }, 429, { "Retry-After": "5" }),
    );

    await expect(submitPptJob(validRequest())).rejects.toMatchObject({
      name: "PptJobHttpError",
      message: "Queue full",
      status: 429,
      retryAfter: 5,
    });
  });

  it("maps storage responses with a null retry delay", async () => {
    vi.stubGlobal("fetch", async () =>
      jsonResponse({ error: "Storage pressure" }, 507),
    );

    await expect(submitPptJob(validRequest())).rejects.toMatchObject({
      name: "PptJobHttpError",
      message: "Storage pressure",
      status: 507,
      retryAfter: null,
    });
  });

  it("requires PPT_SERVICE_URL instead of silently selecting another service", async () => {
    vi.stubEnv("PPT_SERVICE_URL", "");
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    await expect(getPptJob(JOB_ID)).rejects.toThrow(
      "PPT_SERVICE_URL is not configured",
    );
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("forwards only Range and If-Range and returns the unconsumed response", async () => {
    const upstream = new Response("zip-body", {
      status: 206,
      headers: { "Content-Type": "application/zip" },
    });
    let requestedUrl = "";
    let requestedInit: RequestInit | undefined;
    vi.stubGlobal("fetch", async (url: string | URL | Request, init?: RequestInit) => {
      requestedUrl = String(url);
      requestedInit = init;
      return upstream;
    });

    const response = await fetchPptJobDownload(
      JOB_ID,
      new Headers({
        Range: "bytes=10-20",
        "If-Range": '"etag-value"',
        Authorization: "secret",
        "X-Forwarded-For": "127.0.0.1",
      }),
    );

    expect(response).toBe(upstream);
    expect(upstream.bodyUsed).toBe(false);
    expect(requestedUrl).toBe(
      `http://ppt-service:5051/jobs/${JOB_ID}/download`,
    );
    expect(requestedInit?.cache).toBe("no-store");
    expect(Object.fromEntries(new Headers(requestedInit?.headers))).toEqual({
      "if-range": '"etag-value"',
      range: "bytes=10-20",
    });
  });
});
