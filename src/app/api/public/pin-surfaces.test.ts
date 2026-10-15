/// <reference types="vite/client" />
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
const state = vi.hoisted(() => ({ dataRead: vi.fn(() => { throw new Error("PIN BOUNDARY DATA ACCESS"); }) }));
vi.mock("@/lib/prisma", () => ({ prisma: new Proxy({}, { get: () => new Proxy(state.dataRead, { get: () => state.dataRead }) }) }));
vi.mock("@/lib/public-token", () => ({ resolveChapterByToken: vi.fn() }));
import { resolveChapterByToken } from "@/lib/public-token";
import { createSignedPublicPinCookie, encryptPin, getPublicPinCookieName } from "@/lib/public-pin";

const modules = import.meta.glob("./*/**/route.ts");
const surfaces = Object.entries(modules).filter(([path]) => path.startsWith("./[token]/") && !path.includes("/verify-pin/"));
beforeEach(() => {
  vi.stubEnv("APP_SECRET", "synthetic-k4-only-0123456789abcdef0123456789");
  vi.clearAllMocks();
});
afterEach(() => vi.unstubAllEnvs());

it.each(surfaces)("every exported data method refuses absent, tampered and cross-chapter cookie: %s", async (_path, load) => {
  const route = await load() as Record<string, (request: NextRequest, context: { params: Promise<Record<string, string>> }) => Promise<Response>>;
  const chapter = { id: "synthetic-a", settings: { publicPin: encryptPin("1234") } };
  vi.mocked(resolveChapterByToken).mockResolvedValue(chapter as never);
  for (const method of ["GET", "POST", "PUT", "PATCH", "DELETE"]) {
    if (typeof route[method] !== "function") continue;
    for (const cookie of ["", `${getPublicPinCookieName(chapter.id)}=tampered`, `${getPublicPinCookieName(chapter.id)}=${createSignedPublicPinCookie("synthetic-b")}`]) {
      const request = new NextRequest("http://localhost/api/public/synthetic?meetingDate=2026-10-21&memberId=synthetic-member&sourceUrl=%2Fuploads%2Fsynthetic.mp4", {
        method, headers: { cookie, "content-type": "application/json" },
        ...(method !== "GET" ? { body: JSON.stringify({ meetingDate: "2026-10-21", response: "ATTENDING" }) } : {}),
      });
      const result = await route[method](request, { params: Promise.resolve({ token: "synthetic", memberId: "synthetic-member", jobId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", submissionId: "synthetic-submission", id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }) });
      expect(result.status).toBe(401);
      expect(state.dataRead).not.toHaveBeenCalled();
    }
  }
});

it("keeps the route inventory explicit so newly added routes require review", () => {
  expect(surfaces.length).toBe(16);
});
