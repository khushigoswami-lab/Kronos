// Unit tests for the ProfileDraft autosave endpoint.
//
// These cover GET (read latest draft) and PUT (upsert with non-consuming OTP).
// Important: PUT must NOT consume the OTP (`verifyOtp` would mark it used) —
// drafts are saved many times per session, so we use `checkOtp` instead.

import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    member: { findFirst: vi.fn() },
    profileDraft: {
      findUnique: vi.fn(),
      upsert: vi.fn(),
    },
  },
}));

vi.mock("@/lib/public-token", () => ({
  resolveChapterByToken: vi.fn(),
}));

vi.mock("@/lib/otp", () => ({
  checkOtp: vi.fn(),
  verifyOtp: vi.fn(),
}));

import { prisma } from "@/lib/prisma";
import { resolveChapterByToken } from "@/lib/public-token";
import { checkOtp, verifyOtp } from "@/lib/otp";
import { GET, PUT } from "./route";

const TOKEN = "valid-token-1234567890";
const CHAPTER_ID = "chapter-aaaaa";
const MEMBER_ID = "member-bbbbb";
const OTP = "123456";

function makeRequest(method: string, body?: unknown): NextRequest {
  return new NextRequest(
    `http://localhost/api/public/${TOKEN}/members/${MEMBER_ID}/profile/draft`,
    {
      method,
      headers: { "content-type": "application/json" },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }
  );
}

const params = { params: Promise.resolve({ token: TOKEN, memberId: MEMBER_ID }) };

const mockChapter = { id: CHAPTER_ID, name: "Kronos" } as never;
const mockMember = { id: MEMBER_ID, chapterId: CHAPTER_ID, status: "ACTIVE" } as never;

beforeEach(() => {
  vi.clearAllMocks();
});

describe("GET /api/public/:token/members/:memberId/profile/draft", () => {
  it("returns 404 when token does not resolve to a chapter", async () => {
    vi.mocked(resolveChapterByToken).mockResolvedValue(null);

    const res = await GET(makeRequest("GET"), params);
    expect(res.status).toBe(404);
  });

  it("returns 404 when member is not active in chapter", async () => {
    vi.mocked(resolveChapterByToken).mockResolvedValue(mockChapter);
    vi.mocked(prisma.member.findFirst).mockResolvedValue(null);

    const res = await GET(makeRequest("GET"), params);
    expect(res.status).toBe(404);
  });

  it("returns null draft when nothing has been saved", async () => {
    vi.mocked(resolveChapterByToken).mockResolvedValue(mockChapter);
    vi.mocked(prisma.member.findFirst).mockResolvedValue(mockMember);
    vi.mocked(prisma.profileDraft.findUnique).mockResolvedValue(null);

    const res = await GET(makeRequest("GET"), params);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json).toEqual({ data: null, updatedAt: null });
  });

  it("returns saved draft data plus updatedAt", async () => {
    const updatedAt = new Date("2026-04-27T10:00:00Z");
    vi.mocked(resolveChapterByToken).mockResolvedValue(mockChapter);
    vi.mocked(prisma.member.findFirst).mockResolvedValue(mockMember);
    vi.mocked(prisma.profileDraft.findUnique).mockResolvedValue({
      id: "draft-1",
      memberId: MEMBER_ID,
      draftData: { displayFirstName: "Sasha" },
      updatedAt,
      createdAt: new Date("2026-04-27T09:00:00Z"),
    } as never);

    const res = await GET(makeRequest("GET"), params);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.data).toEqual({ displayFirstName: "Sasha" });
    expect(json.updatedAt).toBe(updatedAt.toISOString());
  });

  it("does NOT require OTP for GET", async () => {
    vi.mocked(resolveChapterByToken).mockResolvedValue(mockChapter);
    vi.mocked(prisma.member.findFirst).mockResolvedValue(mockMember);
    vi.mocked(prisma.profileDraft.findUnique).mockResolvedValue(null);

    const res = await GET(makeRequest("GET"), params);
    expect(res.status).toBe(200);
    expect(checkOtp).not.toHaveBeenCalled();
    expect(verifyOtp).not.toHaveBeenCalled();
  });
});

describe("PUT /api/public/:token/members/:memberId/profile/draft", () => {
  beforeEach(() => {
    vi.mocked(resolveChapterByToken).mockResolvedValue(mockChapter);
    vi.mocked(prisma.member.findFirst).mockResolvedValue(mockMember);
  });

  it("returns 404 when token does not resolve", async () => {
    vi.mocked(resolveChapterByToken).mockResolvedValue(null);

    const res = await PUT(makeRequest("PUT", { otpCode: OTP, draftData: {} }), params);
    expect(res.status).toBe(404);
  });

  it("returns 404 when member is missing or inactive", async () => {
    vi.mocked(prisma.member.findFirst).mockResolvedValue(null);

    const res = await PUT(makeRequest("PUT", { otpCode: OTP, draftData: {} }), params);
    expect(res.status).toBe(404);
  });

  it("returns 400 when otpCode is missing from body", async () => {
    const res = await PUT(makeRequest("PUT", { draftData: {} }), params);
    expect(res.status).toBe(400);
  });

  it("returns 400 when draftData is not an object", async () => {
    const res = await PUT(
      makeRequest("PUT", { otpCode: OTP, draftData: "oops" }),
      params
    );
    expect(res.status).toBe(400);
  });

  it("returns 400 when draftData is missing entirely", async () => {
    const res = await PUT(makeRequest("PUT", { otpCode: OTP }), params);
    expect(res.status).toBe(400);
  });

  it("returns 401 when OTP is invalid", async () => {
    vi.mocked(checkOtp).mockResolvedValue(false);

    const res = await PUT(
      makeRequest("PUT", { otpCode: OTP, draftData: { foo: "bar" } }),
      params
    );
    expect(res.status).toBe(401);
    expect(prisma.profileDraft.upsert).not.toHaveBeenCalled();
  });

  it("upserts draft on valid OTP and returns metadata only", async () => {
    const updatedAt = new Date("2026-04-27T10:00:00Z");
    vi.mocked(checkOtp).mockResolvedValue(true);
    vi.mocked(prisma.profileDraft.upsert).mockResolvedValue({
      id: "draft-1",
      memberId: MEMBER_ID,
      draftData: { foo: "bar" },
      updatedAt,
      createdAt: new Date("2026-04-27T09:00:00Z"),
    } as never);

    const res = await PUT(
      makeRequest("PUT", { otpCode: OTP, draftData: { foo: "bar" } }),
      params
    );
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.data).toEqual({
      id: "draft-1",
      memberId: MEMBER_ID,
      updatedAt: updatedAt.toISOString(),
    });
    // Don't echo draftData
    expect(json.data.draftData).toBeUndefined();

    expect(prisma.profileDraft.upsert).toHaveBeenCalledWith({
      where: { memberId: MEMBER_ID },
      create: { memberId: MEMBER_ID, draftData: { foo: "bar" } },
      update: { draftData: { foo: "bar" } },
    });
  });

  it("must NOT consume the OTP — uses checkOtp not verifyOtp", async () => {
    vi.mocked(checkOtp).mockResolvedValue(true);
    vi.mocked(prisma.profileDraft.upsert).mockResolvedValue({
      id: "draft-1",
      memberId: MEMBER_ID,
      draftData: {},
      updatedAt: new Date(),
      createdAt: new Date(),
    } as never);

    await PUT(
      makeRequest("PUT", { otpCode: OTP, draftData: {} }),
      params
    );

    expect(checkOtp).toHaveBeenCalledWith(MEMBER_ID, OTP);
    expect(verifyOtp).not.toHaveBeenCalled();
  });

  it("is idempotent — calling twice upserts twice on the same row", async () => {
    vi.mocked(checkOtp).mockResolvedValue(true);
    vi.mocked(prisma.profileDraft.upsert).mockResolvedValue({
      id: "draft-1",
      memberId: MEMBER_ID,
      draftData: {},
      updatedAt: new Date(),
      createdAt: new Date(),
    } as never);

    await PUT(makeRequest("PUT", { otpCode: OTP, draftData: { v: 1 } }), params);
    await PUT(makeRequest("PUT", { otpCode: OTP, draftData: { v: 2 } }), params);

    expect(prisma.profileDraft.upsert).toHaveBeenCalledTimes(2);
    // Both calls hit the same memberId — Prisma's @unique guarantees one row.
    expect(prisma.profileDraft.upsert).toHaveBeenNthCalledWith(1, {
      where: { memberId: MEMBER_ID },
      create: { memberId: MEMBER_ID, draftData: { v: 1 } },
      update: { draftData: { v: 1 } },
    });
    expect(prisma.profileDraft.upsert).toHaveBeenNthCalledWith(2, {
      where: { memberId: MEMBER_ID },
      create: { memberId: MEMBER_ID, draftData: { v: 2 } },
      update: { draftData: { v: 2 } },
    });
  });
});
