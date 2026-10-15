import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { unlink } from "node:fs/promises";
import { NextRequest } from "next/server";
import { GET as getStatus } from "../status/route";
import { POST as uploadRnt } from "../upload/route";
import { GET as downloadRnt } from "../download/[id]/route";
import { prisma } from "@/lib/prisma";
import * as publicPin from "@/lib/public-pin";
import * as rtLock from "@/lib/bni-automation/rt-lock";
import * as rntPublic from "@/lib/rnt-public";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    chapter: { findUnique: vi.fn(), findFirst: vi.fn() },
    bniFetchJob: { findMany: vi.fn() },
    rawActivityData: { findFirst: vi.fn(), findMany: vi.fn() },
    rntUploadLog: { create: vi.fn(), findFirst: vi.fn() },
  },
}));

vi.mock("@/lib/public-token", () => ({
  resolveChapterByToken: vi.fn(),
}));

import { resolveChapterByToken } from "@/lib/public-token";

describe("R&T Public Routes (K4.3)", () => {
  const token = "titans-test-token";
  const mockChapter = {
    id: "chap-titans-1",
    name: "BNI Titans",
    slug: "titans",
    timezone: "Asia/Kolkata",
    meetingDay: "WEDNESDAY",
    slipCutoffDayOffset: -1,
    slipCutoffTimeOfDay: "21:30",
    settings: { publicPin: "1234" },
  };

  const createdDownloads: string[] = [];
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-13T16:05:00Z"));
    vi.stubEnv("PUBLIC_PIN_IP_HEADER", "x-real-ip");
    vi.clearAllMocks();
    vi.mocked(resolveChapterByToken).mockResolvedValue(mockChapter as any);
    vi.spyOn(publicPin, "requirePublicPin").mockResolvedValue(null); // allow by default
  });

  afterEach(async () => {
    vi.restoreAllMocks(); vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals();
    for (const id of createdDownloads.splice(0)) await unlink(`uploads/rnt-swap/${id}.pptx`);
  });

  describe("PIN Protection", () => {
    test("blocks unauthenticated requests when PIN is required", async () => {
      vi.spyOn(publicPin, "requirePublicPin").mockResolvedValue(
        new Response(JSON.stringify({ error: "PIN authentication required" }), {
          status: 401,
        }) as any,
      );

      const req = new NextRequest("http://localhost/api/public/token/rnt/status");
      const res = await getStatus(req, { params: Promise.resolve({ token }) });
      expect(res.status).toBe(401);
      const data = await res.json();
      expect(data.error).toBe("PIN authentication required");
    });
  });

  describe("SC1: Status & Before Lock 409", () => {
    test("returns isLocked: false with scheduled opening time when lock is pending", async () => {
      vi.spyOn(rtLock, "findEffectiveRtLock").mockResolvedValue(null);

      const req = new NextRequest("http://localhost/api/public/token/rnt/status");
      const res = await getStatus(req, { params: Promise.resolve({ token }) });
      expect(res.status).toBe(200);

      const data = await res.json();
      expect(data.isLocked).toBe(false);
      expect(data.lockedAt).toBeNull();
      expect(data.scheduledLockIso).toBeDefined();
      expect(data.scheduledLockFormatted).toBeDefined();
    });

    test("SC1: upload refuses requests with 409 and opening time before lock completes", async () => {
      vi.spyOn(rtLock, "findEffectiveRtLock").mockResolvedValue(null);

      const req = new NextRequest("http://localhost/api/public/token/rnt/upload", {
        method: "POST",
      });

      const res = await uploadRnt(req, { params: Promise.resolve({ token }) });
      expect(res.status).toBe(409);

      const data = await res.json();
      expect(data.error).toContain("R&T editing is locked until the meeting lock finishes");
      expect(data.opensAt).toBeDefined();
      expect(data.meetingDate).toBeDefined();
    });
  });

  describe("SC3: Input Validation & Renamed PDF rejection", () => {
    test("refuses an oversized declared body before reading multipart or calling the engine", async () => {
      vi.spyOn(rtLock, "findEffectiveRtLock").mockResolvedValue({ id: "synthetic-lock", completedAt: new Date("2026-10-13T16:00:00Z"), triggerType: "RT_LOCK" });
      const req = new NextRequest("http://localhost/api/public/token/rnt/upload", { method: "POST", headers: { "content-length": String(102 * 1024 * 1024) } });
      expect((await uploadRnt(req, { params: Promise.resolve({ token }) })).status).toBe(413);
      expect(prisma.rawActivityData.findMany).not.toHaveBeenCalled();
      expect(prisma.rntUploadLog.create).not.toHaveBeenCalled();
    });
    test("refuses malformed multipart after authorization and effective lock", async () => {
      vi.spyOn(rtLock, "findEffectiveRtLock").mockResolvedValue({ id: "synthetic-lock", completedAt: new Date("2026-10-13T16:00:00Z"), triggerType: "RT_LOCK" });
      const req = new NextRequest("http://localhost/api/public/token/rnt/upload", { method: "POST", headers: { "content-type": "multipart/form-data; boundary=synthetic" }, body: "malformed" });
      expect((await uploadRnt(req, { params: Promise.resolve({ token }) })).status).toBe(400);
    });
    test("SC3: rejects renamed PDF file with clear message", async () => {
      vi.spyOn(rtLock, "findEffectiveRtLock").mockResolvedValue({
        id: "lock-job-1",
        completedAt: new Date("2026-10-13T16:00:00Z"),
        triggerType: "RT_LOCK",
      });

      const pdfBytes = Buffer.concat([
        Buffer.from("%PDF-1.4\n", "ascii"),
        Buffer.alloc(8000),
      ]);
      const blob = new Blob([pdfBytes], {
        type: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      });
      const formData = new FormData();
      formData.append("file", blob, "renamed.pptx");

      const req = new NextRequest("http://localhost/api/public/token/rnt/upload", {
        method: "POST",
        body: formData,
      });

      const res = await uploadRnt(req, { params: Promise.resolve({ token }) });
      expect(res.status).toBe(400);

      const data = await res.json();
      expect(data.error).toBe(
        "This is a PDF file renamed to .pptx, not a real PowerPoint presentation.",
      );
    });
  });

  describe("SC2, SC4, SC5, SC6: Successful Swap Flow", () => {
    test("reports an incomplete locked report and never calls the renderer or writes a log", async () => {
      vi.spyOn(rtLock, "findEffectiveRtLock").mockResolvedValue({
        id: "synthetic-lock", completedAt: new Date("2026-10-13T16:00:00Z"), triggerType: "RT_LOCK",
      });
      vi.mocked(prisma.rawActivityData.findFirst).mockResolvedValue({ reportMonth: "2026-10" } as never);
      vi.mocked(prisma.rawActivityData.findMany).mockResolvedValue([
        { member: { firstName: "Synthetic", lastName: "Member" }, rawRowData: { slipsDraft: { ceus: 2 } } },
      ] as never);
      const renderer = vi.fn(() => { throw new Error("Renderer must not be called"); });
      vi.stubGlobal("fetch", renderer);
      const form = new FormData();
      form.set("file", new Blob([readFileSync("tests/fixtures/k4/valid.pptx")]), "deck.pptx");
      const response = await uploadRnt(new NextRequest("http://localhost/api/public/token/rnt/upload", { method: "POST", body: form }), { params: Promise.resolve({ token }) });
      expect(response.status).toBe(409);
      expect((await response.json()).error).toMatch(/incomplete or invalid.*metrics/i);
      expect(renderer).not.toHaveBeenCalled();
      expect(prisma.rntUploadLog.create).not.toHaveBeenCalled();
    });
    test("swaps numbers, records log row, and returns results summary with meeting date and lock time", async () => {
      const lockCompletedAt = new Date("2026-10-13T16:00:00Z");
      vi.spyOn(rtLock, "findEffectiveRtLock").mockResolvedValue({
        id: "lock-job-1",
        completedAt: lockCompletedAt,
        triggerType: "RT_LOCK",
      });

      vi.spyOn(rntPublic, "loadLockedMemberStats").mockResolvedValue({
        "Amit Verma": { oneToOnes: 5, referrals: 7, ceus: 1 },
      });

      const validZip = readFileSync("tests/fixtures/k4/valid.pptx");
      const blob = new Blob([validZip]);
      const formData = new FormData();
      formData.append("file", blob, "meeting_deck.pptx");

      const mockSwapResponse = {
        status: "ok",
        url: "/static/downloads/Rnt_Swapped_test123.pptx",
        filename: "Rnt_Swapped_test123.pptx",
        swapped: ["Amit Verma"],
        notFound: ["Unknown Member"],
        unchanged: [],
        duplicates: [],
        slidesSkipped: [],
      };

      vi.stubGlobal("fetch", vi.fn(async () => new Response(new Uint8Array(validZip), {
        status: 200,
        headers: { "content-type": "application/vnd.openxmlformats-officedocument.presentationml.presentation", "x-rnt-swap-summary": JSON.stringify(mockSwapResponse) },
      })));

      const req = new NextRequest("http://localhost/api/public/token/rnt/upload", {
        method: "POST",
        body: formData,
        headers: { "x-real-ip": "203.0.113.195" },
      });

      const res = await uploadRnt(req, { params: Promise.resolve({ token }) });
      expect(res.status).toBe(200);

      const data = await res.json();
      // SC2 & SC6 assertions:
      expect(data.status).toBe("ok");
      expect(data.downloadId).toBeDefined();
      createdDownloads.push(data.downloadId);
      expect(data.meetingDate).toBeDefined();
      expect(data.lockedAt).toBe(lockCompletedAt.toISOString());
      expect(data.swapped).toEqual(["Amit Verma"]);
      expect(data.notFound).toEqual(["Unknown Member"]);

      // SC4: check that RntUploadLog row was created
      expect(prisma.rntUploadLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          chapterId: mockChapter.id,
          ip: "203.0.113.195",
          fileName: "presentation.pptx",
          swappedCount: 1,
          notFoundCount: 1,
          meetingDate: expect.any(String),
          lockedAt: lockCompletedAt,
        }),
      });

      // SC5: verify loadLockedMemberStats was called with the lock's completedAt
      expect(rntPublic.loadLockedMemberStats).toHaveBeenCalledWith(
        mockChapter.id,
        lockCompletedAt,
      );
    });
  });

  describe("Download Route", () => {
    test("rejects invalid download UUID with 400", async () => {
      const req = new NextRequest("http://localhost/api/public/token/rnt/download/bad-id");
      const res = await downloadRnt(req, {
        params: Promise.resolve({ token, id: "bad-id" }),
      });
      expect(res.status).toBe(400);
    });

    test("returns 404 for non-existent presentation file", async () => {
      vi.mocked(prisma.rntUploadLog.findFirst).mockResolvedValue(null);
      const req = new NextRequest(
        "http://localhost/api/public/token/rnt/download/11111111-1111-1111-1111-111111111111",
      );
      const res = await downloadRnt(req, {
        params: Promise.resolve({
          token,
          id: "11111111-1111-1111-1111-111111111111",
        }),
      });
      expect(res.status).toBe(404);
    });
  });
});
