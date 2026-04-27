// Unit tests for the OTP send endpoint, focused on the BYPASS_PROFILE_OTP
// escape hatch. We don't re-test the happy path here (that's covered by
// integration); we only test that bypass mode short-circuits the email send
// while keeping the response shape stable.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    member: { findFirst: vi.fn() },
  },
}));

vi.mock("@/lib/public-token", () => ({
  resolveChapterByToken: vi.fn(),
}));

vi.mock("@/lib/otp", () => ({
  sendOtp: vi.fn(),
}));

import { prisma } from "@/lib/prisma";
import { resolveChapterByToken } from "@/lib/public-token";
import { sendOtp } from "@/lib/otp";
import { POST } from "./route";

const TOKEN = "valid-token-1234567890";
const CHAPTER_ID = "chapter-aaaaa";
const MEMBER_ID = "member-bbbbb";

function makeRequest(body: unknown): NextRequest {
  return new NextRequest(
    `http://localhost/api/public/${TOKEN}/otp/send`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    },
  );
}

const params = { params: Promise.resolve({ token: TOKEN }) };

const mockChapter = { id: CHAPTER_ID, name: "Kronos" } as never;
const mockMember = {
  id: MEMBER_ID,
  chapterId: CHAPTER_ID,
  status: "ACTIVE",
  email: "real@example.com",
  firstName: "Sasha",
  lastName: "Goyal",
} as never;

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("POST /api/public/:token/otp/send — bypass mode", () => {
  beforeEach(() => {
    vi.mocked(resolveChapterByToken).mockResolvedValue(mockChapter);
    vi.mocked(prisma.member.findFirst).mockResolvedValue(mockMember);
  });

  it("returns 200 with a maskedEmail and does NOT send email when BYPASS_PROFILE_OTP=true", async () => {
    vi.stubEnv("BYPASS_PROFILE_OTP", "true");
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    const res = await POST(makeRequest({ memberId: MEMBER_ID }), params);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(typeof json.maskedEmail).toBe("string");
    expect(json.maskedEmail.length).toBeGreaterThan(0);
    expect(sendOtp).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining("[otp.bypass]"),
      expect.objectContaining({ memberId: MEMBER_ID }),
    );
  });

  it("calls sendOtp normally when env var is unset", async () => {
    vi.unstubAllEnvs();
    vi.mocked(sendOtp).mockResolvedValue(undefined);

    const res = await POST(makeRequest({ memberId: MEMBER_ID }), params);

    expect(res.status).toBe(200);
    expect(sendOtp).toHaveBeenCalledTimes(1);
  });

  it("still validates token and member existence when bypass is active", async () => {
    vi.stubEnv("BYPASS_PROFILE_OTP", "true");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.mocked(resolveChapterByToken).mockResolvedValue(null);

    const res = await POST(makeRequest({ memberId: MEMBER_ID }), params);

    expect(res.status).toBe(404);
    expect(sendOtp).not.toHaveBeenCalled();
  });
});
