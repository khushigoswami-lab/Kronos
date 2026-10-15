import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { computeScheduledLockTime, validatePptxUploadBytes } from "../rnt-public";
import { readFileSync } from "node:fs";
import { mkdir, writeFile, unlink, utimes } from "node:fs/promises";
import crypto from "node:crypto";
import { NextRequest } from "next/server";
vi.mock("@/lib/prisma", () => ({ prisma: { rntUploadLog: { findFirst: vi.fn() } } }));
vi.mock("@/lib/public-token", () => ({ resolveChapterByToken: vi.fn() }));
import { prisma } from "../prisma";
import { resolveChapterByToken } from "../public-token";
import { createSignedPublicPinCookie, getPublicPinCookieName } from "../public-pin";
import { GET } from "@/app/api/public/[token]/rnt/download/[id]/route";
beforeEach(() => {
  vi.stubEnv("APP_SECRET", "synthetic-k4-only-0123456789abcdef0123456789");
  vi.mocked(resolveChapterByToken).mockResolvedValue({ id: "synthetic-a", slug: "synthetic", settings: { publicPin: "1234" } } as never);
});
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });
it("rejects a ZIP signature with no actual ZIP package", () => {
  expect(validatePptxUploadBytes(Buffer.concat([Buffer.from("PK\x03\x04"), Buffer.alloc(8000)]), "deck.pptx").ok).toBe(false);
});
it("validates the actual generated private fixture without revealing its contents", () => {
  expect(validatePptxUploadBytes(readFileSync("artifacts/pathway-K/K4-TAKEOVER/private/source-staging-5b71c396.pptx"), "deck.pptx").ok).toBe(true);
});
it.each(["traversal", "duplicate", "bomb", "missing-part", "doctype", "external-file", "corrupt"])("rejects unsafe package %s", (name) => {
  expect(validatePptxUploadBytes(readFileSync(`tests/fixtures/k4/${name}.pptx`), "deck.pptx").ok).toBe(false);
});
it("Tuesday 21:30 Asia/Kolkata means 16:00Z", () => {
  expect(computeScheduledLockTime("2026-10-14", { timezone: "Asia/Kolkata", slipCutoffTimeOfDay: "21:30", slipCutoffDayOffset: -1 }).scheduledIso).toBe("2026-10-13T16:00:00.000Z");
});
it.each(["2026-02-30", "not-a-date", "2026-13-01"])("rejects invalid meeting date %s", (date) => {
  expect(() => computeScheduledLockTime(date, { timezone: "Asia/Kolkata" })).toThrow();
});
it("rejects invalid timezone rather than guessing", () => {
  expect(() => computeScheduledLockTime("2026-10-14", { timezone: "Bad/Zone" })).toThrow();
});
it("download checks authorized chapter ownership before touching a file", async () => {
  vi.mocked(prisma.rntUploadLog.findFirst).mockResolvedValue(null);
  const id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const request = new NextRequest("http://localhost/download", { headers: { cookie: `${getPublicPinCookieName("synthetic-a")}=${createSignedPublicPinCookie("synthetic-a")}` } });
  const response = await GET(request, { params: Promise.resolve({ token: "synthetic", id }) });
  expect(response.status).toBe(404);
  expect(prisma.rntUploadLog.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { chapterId: "synthetic-a", downloadId: id } }));
});
it("download binds expiry to the log, ignores fresh file timestamps, and serves valid ownership", async () => {
  const id = crypto.randomUUID();
  const filename = `uploads/rnt-swap/${id}.pptx`;
  await mkdir("uploads/rnt-swap", { recursive: true });
  const bytes = readFileSync("tests/fixtures/k4/valid.pptx");
  await writeFile(filename, bytes, { flag: "wx" });
  try {
    const request = () => new NextRequest("http://localhost/download", { headers: { cookie: `${getPublicPinCookieName("synthetic-a")}=${createSignedPublicPinCookie("synthetic-a")}` } });
    const context = { params: Promise.resolve({ token: "synthetic", id }) };
    vi.mocked(prisma.rntUploadLog.findFirst).mockResolvedValue({ createdAt: new Date() } as never);
    const good = await GET(request(), context);
    expect(good.status).toBe(200);
    expect(Buffer.from(await good.arrayBuffer()).equals(bytes)).toBe(true);
    for (const createdAt of [new Date(Date.now() - 86400000), new Date(Date.now() + 100000)]) {
      await utimes(filename, new Date(), new Date());
      vi.mocked(prisma.rntUploadLog.findFirst).mockResolvedValue({ createdAt } as never);
      expect((await GET(request(), context)).status).toBe(410);
    }
  } finally { await unlink(filename); }
});
it.each(["../private", "%2e%2e%2fprivate", "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/../private"])("rejects traversal ID %s", async (id) => {
  const request = new NextRequest("http://localhost/download", { headers: { cookie: `${getPublicPinCookieName("synthetic-a")}=${createSignedPublicPinCookie("synthetic-a")}` } });
  expect((await GET(request, { params: Promise.resolve({ token: "synthetic", id }) })).status).toBe(400);
});
