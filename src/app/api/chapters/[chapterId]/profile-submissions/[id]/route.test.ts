// Regression tests for the profile-submissions approval/rejection endpoint.
//
// Specifically guards against the data-loss bug where a field on the form
// (e.g. spouseDetails) is collected, validated, stored in submittedData, but
// silently NOT written to MemberProfile on approval because allowedFields
// is missing the entry.

import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import type { Session } from "next-auth";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    profileSubmission: {
      findFirst: vi.fn(),
      update: vi.fn(),
      // Auto-reject sibling pending rows on approval (added 2026-05-01).
      updateMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
    memberProfile: {
      update: vi.fn(),
    },
    $transaction: vi.fn(),
  },
}));

vi.mock("@/lib/profile-snapshot", () => ({
  snapshotMemberProfile: vi.fn().mockResolvedValue(null),
}));

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(),
}));

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { PUT } from "./route";

const CHAPTER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const SUBMISSION_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const MEMBER_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

function adminSession(chapterId = CHAPTER_ID): Session {
  return {
    user: {
      id: "user-1",
      role: "CHAPTER_ADMIN",
      chapterId,
      email: "test@test.com",
      firstName: "Test",
      lastName: "User",
    },
    expires: "2099-01-01",
  } as unknown as Session;
}

function makeRequest(body: unknown): NextRequest {
  return new NextRequest(
    `http://localhost/api/chapters/${CHAPTER_ID}/profile-submissions/${SUBMISSION_ID}`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
  );
}

const params = Promise.resolve({ chapterId: CHAPTER_ID, id: SUBMISSION_ID });

describe("PUT approve — allowedFields whitelist coverage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(auth as any).mockResolvedValue(adminSession());
    // Invoke the transaction callback with the mocked prisma client so the
    // assertions on prisma.memberProfile.update / profileSubmission.update
    // see the calls made inside the callback.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.$transaction).mockImplementation(async (cb: any) => {
      if (typeof cb === "function") return cb(prisma);
      return [];
    });
  });

  it("writes spouseDetails to MemberProfile when present in submittedData", async () => {
    // The bug we're guarding against: spouseDetails was added to the schema
    // and the form submits it, but the admin approval previously dropped it
    // because allowedFields didn't include it.
    vi.mocked(prisma.profileSubmission.findFirst).mockResolvedValue({
      id: SUBMISSION_ID,
      memberProfile: { memberId: MEMBER_ID },
      submittedData: {
        displayFirstName: "Asha",
        displayLastName: "Patel",
        spouseDetails: JSON.stringify({
          name: "Ravi Patel",
          dob: "1985-06-15",
          anniversary: "2010-12-01",
        }),
        childrenDetails: JSON.stringify([{ name: "Ria", dob: "2012-03-10" }]),
        parentsDetails: JSON.stringify({ motherName: "Meena" }),
      },
    } as unknown as Awaited<ReturnType<typeof prisma.profileSubmission.findFirst>>);

    const res = await PUT(makeRequest({ action: "approve" }), { params });

    expect(res.status).toBe(200);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);

    // The first arg to $transaction is an array of pending Prisma operations.
    // We don't get the resolved data here — we just need to verify
    // memberProfile.update was called with the right `data` field.
    expect(prisma.memberProfile.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { memberId: MEMBER_ID },
        data: expect.objectContaining({
          spouseDetails: expect.stringContaining("Ravi Patel"),
          childrenDetails: expect.stringContaining("Ria"),
          parentsDetails: expect.stringContaining("Meena"),
        }),
      }),
    );
  });

  it("does not include fields outside the allowedFields whitelist", async () => {
    vi.mocked(prisma.profileSubmission.findFirst).mockResolvedValue({
      id: SUBMISSION_ID,
      memberProfile: { memberId: MEMBER_ID },
      submittedData: {
        displayFirstName: "Test",
        // Junk fields a future client might accidentally send
        otpCode: "123456",
        randomEvilField: "x",
      },
    } as unknown as Awaited<ReturnType<typeof prisma.profileSubmission.findFirst>>);

    await PUT(makeRequest({ action: "approve" }), { params });

    const updateCall = vi.mocked(prisma.memberProfile.update).mock.calls[0][0];
    expect(updateCall.data).not.toHaveProperty("otpCode");
    expect(updateCall.data).not.toHaveProperty("randomEvilField");
  });

  it("writes specificAsk, generalAsk, specificGive when present in submittedData", async () => {
    // Same bug class as spouseDetails: if allowedFields doesn't include
    // these new one-liners, the admin approval silently drops them.
    vi.mocked(prisma.profileSubmission.findFirst).mockResolvedValue({
      id: SUBMISSION_ID,
      memberProfile: { memberId: MEMBER_ID },
      submittedData: {
        displayFirstName: "Asha",
        displayLastName: "Patel",
        specificAsk: "Intro to a CFO at a Series-B SaaS company in Ahmedabad",
        generalAsk: "More referrals from healthcare professionals",
        specificGive: "Free 30-min ops review for any chapter member this week",
      },
    } as unknown as Awaited<ReturnType<typeof prisma.profileSubmission.findFirst>>);

    const res = await PUT(makeRequest({ action: "approve" }), { params });

    expect(res.status).toBe(200);
    expect(prisma.memberProfile.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { memberId: MEMBER_ID },
        data: expect.objectContaining({
          specificAsk: "Intro to a CFO at a Series-B SaaS company in Ahmedabad",
          generalAsk: "More referrals from healthcare professionals",
          specificGive: "Free 30-min ops review for any chapter member this week",
        }),
      }),
    );
  });
});
