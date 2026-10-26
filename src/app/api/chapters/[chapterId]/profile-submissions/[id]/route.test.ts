// Regression tests for the profile-submissions GET + PUT endpoint.
//
// GET tests guard the "currentProfile source by status" contract:
//   APPROVED  → pre_approval snapshot (so the before/after diff is preserved)
//   PENDING   → live memberProfile
//   REJECTED  → live memberProfile
//
// PUT tests guard the allowedFields whitelist so submitted data is not silently
// dropped when approve writes to MemberProfile.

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
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    profileSnapshot: {
      findFirst: vi.fn(),
    },
    $transaction: vi.fn(),
  },
}));

vi.mock("@/lib/profile-snapshot", () => ({
  snapshotMemberProfile: vi.fn().mockResolvedValue(null),
}));

vi.mock("@/lib/profile-submission-media", () => ({
  validateSubmittedProfileMedia: vi.fn(async (profile) => ({ profile, warnings: [] })),
}));

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/chapter-api-access", () => ({
  userMayAccessChapterRoute: vi.fn().mockResolvedValue(true),
}));

vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: vi.fn(),
}));

vi.mock("@/lib/profile-preservation", () => ({
  acquireProfileMemberLock: vi.fn().mockResolvedValue(undefined),
  appendProfileRevision: vi.fn().mockResolvedValue({ snapshotId: "preserved" }),
  buildPreservationEnvelope: vi.fn((input) => input),
}));

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { appendProfileRevision, buildPreservationEnvelope } from "@/lib/profile-preservation";
import { snapshotMemberProfile } from "@/lib/profile-snapshot";
import { GET, PUT } from "./route";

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

function makeGetRequest(): NextRequest {
  return new NextRequest(
    `http://localhost/api/chapters/${CHAPTER_ID}/profile-submissions/${SUBMISSION_ID}`,
    { method: "GET" },
  );
}

function makePutRequest(body: unknown): NextRequest {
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

// Shared shape for a full submission returned by the findFirst include.
function makeSubmission(status: "APPROVED" | "PENDING" | "REJECTED") {
  return {
    id: SUBMISSION_ID,
    status,
    submittedData: { displayFirstName: "New Name", displayLastName: "New Last" },
    memberProfile: {
      memberId: MEMBER_ID,
      displayFirstName: "Live Name",
      displayLastName: "Live Last",
      member: {
        id: MEMBER_ID,
        firstName: "Live",
        lastName: "Name",
        company: "Acme",
        chapterId: CHAPTER_ID,
      },
    },
    reviewer: null,
  };
}

describe("GET submission detail — currentProfile source by status", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(auth as any).mockResolvedValue(adminSession());
    vi.mocked(authorizeChapterAction).mockResolvedValue({
      ok: true,
      actor: { userId: "live-admin", capabilities: ["profile.review.approve"] },
    } as never);
    vi.mocked(prisma.memberProfile.findUnique).mockResolvedValue({
      id: "profile-target",
      memberId: MEMBER_ID,
      displayFirstName: "Before",
    } as never);
    vi.mocked(prisma.memberProfile.update).mockResolvedValue({
      id: "profile-target",
      memberId: MEMBER_ID,
      displayFirstName: "After",
    } as never);
  });

  it("APPROVED submission returns pre_approval snapshot snapshotJson as currentProfile", async () => {
    const preApprovalSnapshot = {
      id: "snap-1",
      snapshotJson: { displayFirstName: "Old Name", displayLastName: "Old Last" },
      source: "pre_approval",
      submissionId: SUBMISSION_ID,
    };

    vi.mocked(prisma.profileSubmission.findFirst).mockResolvedValue(
      makeSubmission("APPROVED") as unknown as Awaited<ReturnType<typeof prisma.profileSubmission.findFirst>>,
    );
    vi.mocked(prisma.profileSnapshot.findFirst).mockResolvedValue(
      preApprovalSnapshot as unknown as Awaited<ReturnType<typeof prisma.profileSnapshot.findFirst>>,
    );

    const res = await GET(makeGetRequest(), { params });
    const body = await res.json();

    expect(res.status).toBe(200);
    // currentProfile must come from the snapshot, not the live memberProfile
    expect(body.currentProfile).toEqual(preApprovalSnapshot.snapshotJson);
    // The live memberProfile name ("Live Name") must NOT appear as currentProfile
    expect(body.currentProfile.displayFirstName).toBe("Old Name");
  });

  it("APPROVED submission with no snapshot falls back to live memberProfile", async () => {
    vi.mocked(prisma.profileSubmission.findFirst).mockResolvedValue(
      makeSubmission("APPROVED") as unknown as Awaited<ReturnType<typeof prisma.profileSubmission.findFirst>>,
    );
    // No snapshot exists (first-ever profile created via approval)
    vi.mocked(prisma.profileSnapshot.findFirst).mockResolvedValue(null);

    const res = await GET(makeGetRequest(), { params });
    const body = await res.json();

    expect(res.status).toBe(200);
    // Falls back to the live memberProfile
    expect(body.currentProfile.displayFirstName).toBe("Live Name");
  });

  it("PENDING submission returns live memberProfile without querying snapshot", async () => {
    vi.mocked(prisma.profileSubmission.findFirst).mockResolvedValue(
      makeSubmission("PENDING") as unknown as Awaited<ReturnType<typeof prisma.profileSubmission.findFirst>>,
    );
    vi.mocked(prisma.profileSnapshot.findFirst).mockResolvedValue(null);

    const res = await GET(makeGetRequest(), { params });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.currentProfile.displayFirstName).toBe("Live Name");
    // Snapshot should not be queried for PENDING
    expect(prisma.profileSnapshot.findFirst).not.toHaveBeenCalled();
  });

  it("REJECTED submission returns live memberProfile without querying snapshot", async () => {
    vi.mocked(prisma.profileSubmission.findFirst).mockResolvedValue(
      makeSubmission("REJECTED") as unknown as Awaited<ReturnType<typeof prisma.profileSubmission.findFirst>>,
    );
    vi.mocked(prisma.profileSnapshot.findFirst).mockResolvedValue(null);

    const res = await GET(makeGetRequest(), { params });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.currentProfile.displayFirstName).toBe("Live Name");
    // Snapshot should not be queried for REJECTED
    expect(prisma.profileSnapshot.findFirst).not.toHaveBeenCalled();
  });
});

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
      },
    } as unknown as Awaited<ReturnType<typeof prisma.profileSubmission.findFirst>>);

    const res = await PUT(makePutRequest({ action: "approve" }), { params });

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
        }),
      }),
    );
  });

  it("writes bloodGroup to MemberProfile when present in submittedData", async () => {
    // Same bug class as spouseDetails/specificAsk: if allowedFields doesn't
    // include bloodGroup, the admin approval silently drops it.
    vi.mocked(prisma.profileSubmission.findFirst).mockResolvedValue({
      id: SUBMISSION_ID,
      memberProfile: { memberId: MEMBER_ID },
      submittedData: {
        displayFirstName: "Asha",
        displayLastName: "Patel",
        bloodGroup: "B+",
      },
    } as unknown as Awaited<ReturnType<typeof prisma.profileSubmission.findFirst>>);

    const res = await PUT(makePutRequest({ action: "approve" }), { params });

    expect(res.status).toBe(200);
    expect(prisma.memberProfile.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { memberId: MEMBER_ID },
        data: expect.objectContaining({ bloodGroup: "B+" }),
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

    await PUT(makePutRequest({ action: "approve" }), { params });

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

    const res = await PUT(makePutRequest({ action: "approve" }), { params });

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

  it("normalizes Dolly's title-case marital status while retaining her eight product photos", async () => {
    vi.mocked(prisma.profileSubmission.findFirst).mockResolvedValue({
      id: SUBMISSION_ID,
      revision: 7,
      memberProfile: { memberId: MEMBER_ID },
      submittedData: {
        displayFirstName: "Dolly",
        displayLastName: "Makwana",
        maritalStatus: "Married",
        productServiceVideo: null,
        productPhotos: Array.from({ length: 8 }, (_, index) => `/uploads/products/product-v${index + 1}.jpg`),
      },
    } as never);

    const res = await PUT(makePutRequest({ action: "approve" }), { params });

    expect(res.status).toBe(200);
    expect(prisma.memberProfile.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { memberId: MEMBER_ID },
      data: expect.objectContaining({
        maritalStatus: "MARRIED",
        productServiceVideo: null,
        productPhotos: Array.from({ length: 8 }, (_, index) => `/uploads/products/product-v${index + 1}.jpg`),
      }),
    }));
  });

  it("approves Dolly's normalized profile without writing BNI-owned member records", async () => {
    const memberUpdate = vi.fn();
    const memberUpdateMany = vi.fn();
    vi.mocked(authorizeChapterAction).mockResolvedValue({
      ok: true,
      actor: { userId: "live-admin", capabilities: ["profile.review.approve"] },
    } as never);
    vi.mocked(prisma.memberProfile.findUnique).mockResolvedValueOnce(null);
    vi.mocked(prisma.memberProfile.update).mockResolvedValueOnce({
      id: "profile-target",
      memberId: MEMBER_ID,
    } as never);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.$transaction).mockImplementationOnce(async (callback: any) => callback({
      ...prisma,
      member: { update: memberUpdate, updateMany: memberUpdateMany },
    }));
    vi.mocked(prisma.profileSubmission.findFirst).mockResolvedValue({
      id: SUBMISSION_ID,
      revision: 7,
      memberProfile: { memberId: MEMBER_ID },
      submittedData: {
        displayFirstName: "Dolly Different",
        displayLastName: "Submission",
        maritalStatus: " married ",
        productServiceVideo: null,
        productPhotos: Array.from({ length: 8 }, (_, index) => `/uploads/products/dolly-${index + 1}.jpg`),
      },
    } as never);

    const res = await PUT(makePutRequest({ action: "approve" }), { params });

    expect(res.status).toBe(200);
    expect(prisma.memberProfile.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { memberId: MEMBER_ID },
      data: expect.objectContaining({
        displayFirstName: "Dolly Different",
        displayLastName: "Submission",
        maritalStatus: "MARRIED",
        productServiceVideo: null,
        productPhotos: Array.from({ length: 8 }, (_, index) => `/uploads/products/dolly-${index + 1}.jpg`),
      }),
    }));
    expect(memberUpdate).not.toHaveBeenCalled();
    expect(memberUpdateMany).not.toHaveBeenCalled();
  });

  it("approves valid fields and returns reviewer-visible warnings for invalid submitted values", async () => {
    vi.mocked(prisma.profileSubmission.findFirst).mockResolvedValue({
      id: SUBMISSION_ID,
      revision: 7,
      memberProfile: { memberId: MEMBER_ID },
      submittedData: {
        displayFirstName: "Asha",
        displayLastName: "Patel",
        companyName: "Example Co",
        joinDate: "not-a-date",
        maritalStatus: "Single",
        photoCropZoom: "not-a-number",
        unknownClientField: "ignore me",
      },
    } as never);

    const res = await PUT(makePutRequest({ action: "approve" }), { params });

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      data: {
        status: "APPROVED",
        warnings: [
          { field: "joinDate", reason: "invalid date" },
          { field: "photoCropZoom", reason: "invalid number" },
        ],
      },
    });
    expect(prisma.memberProfile.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { memberId: MEMBER_ID },
      data: expect.objectContaining({ maritalStatus: "UNMARRIED" }),
    }));
  });

  it("returns JSON when approval persistence fails", async () => {
    vi.mocked(prisma.profileSubmission.findFirst).mockResolvedValue({
      id: SUBMISSION_ID,
      revision: 7,
      memberProfile: { memberId: MEMBER_ID },
      submittedData: { maritalStatus: "Married" },
    } as never);
    vi.mocked(prisma.$transaction).mockRejectedValueOnce(new Error("database write failed"));

    const res = await PUT(makePutRequest({ action: "approve" }), { params });

    expect(res.status).toBe(500);
    expect(res.headers.get("content-type")).toContain("application/json");
    await expect(res.json()).resolves.toEqual({
      error: "Unable to review profile submission. Please retry.",
    });
  });

  it("preserves immutable before and after envelopes around the established approval write", async () => {
    vi.mocked(prisma.profileSubmission.findFirst).mockResolvedValue({
      id: SUBMISSION_ID,
      revision: 7,
      memberProfile: { memberId: MEMBER_ID },
      submittedData: { displayFirstName: "After" },
    } as never);

    const res = await PUT(makePutRequest({ action: "approve" }), { params });

    expect(res.status).toBe(200);
    expect(buildPreservationEnvelope).toHaveBeenCalledWith(expect.objectContaining({
      entityKind: "PROFILE",
      entityId: "profile-target",
      revision: 7,
      requestId: `profile-review:${SUBMISSION_ID}:before`,
      payload: expect.objectContaining({ displayFirstName: "Before" }),
    }));
    expect(buildPreservationEnvelope).toHaveBeenCalledWith(expect.objectContaining({
      entityKind: "PROFILE",
      entityId: "profile-target",
      revision: 7,
      requestId: `profile-review:${SUBMISSION_ID}:after`,
      payload: expect.objectContaining({ displayFirstName: "After" }),
    }));
    expect(appendProfileRevision).toHaveBeenCalledTimes(2);
    expect(appendProfileRevision).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      chapterId: CHAPTER_ID,
      memberId: MEMBER_ID,
      submissionId: SUBMISSION_ID,
      triggeredBy: "live-admin",
    }));
  });
});

describe("PUT review - other members' media in a pending submission", () => {
  const OTHER_CHAPTER_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
  const OTHER_MEMBER_ID = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
  const FOREIGN_MESSAGE =
    "This submission contains media from another member or chapter. Ask the member to re-upload it, or reject the submission.";

  // The DB row as the route selects it: the member's chapterId comes from the
  // relation, never from the request URL.
  function pendingSubmission(submittedData: Record<string, unknown>) {
    return {
      id: SUBMISSION_ID,
      revision: 3,
      memberProfile: { memberId: MEMBER_ID, member: { chapterId: CHAPTER_ID } },
      submittedData,
    };
  }

  function expectNothingWritten() {
    expect(prisma.memberProfile.update).not.toHaveBeenCalled();
    expect(prisma.profileSubmission.update).not.toHaveBeenCalled();
    expect(prisma.profileSubmission.updateMany).not.toHaveBeenCalled();
    expect(snapshotMemberProfile).not.toHaveBeenCalled();
    expect(appendProfileRevision).not.toHaveBeenCalled();
  }

  beforeEach(() => {
    vi.clearAllMocks();
    // Drop queued mockResolvedValueOnce values so one test cannot leak into the next.
    vi.mocked(prisma.profileSubmission.findFirst).mockReset();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(auth as any).mockResolvedValue(adminSession());
    vi.mocked(authorizeChapterAction).mockResolvedValue({
      ok: true,
      actor: { userId: "live-admin", capabilities: ["profile.review.approve"] },
    } as never);
    vi.mocked(prisma.memberProfile.findUnique).mockResolvedValue({
      id: "profile-target",
      memberId: MEMBER_ID,
      displayFirstName: "Before",
    } as never);
    vi.mocked(prisma.memberProfile.update).mockResolvedValue({ id: "profile-target", memberId: MEMBER_ID } as never);
    vi.mocked(prisma.profileSubmission.updateMany).mockResolvedValue({ count: 0 } as never);
    vi.mocked(prisma.profileSubmission.update).mockResolvedValue({ id: SUBMISSION_ID } as never);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.$transaction).mockImplementation(async (cb: any) => cb(prisma));
  });

  it("refuses to approve a photo that lives under another chapter and writes nothing", async () => {
    vi.mocked(prisma.profileSubmission.findFirst).mockResolvedValue(pendingSubmission({
      displayFirstName: "Asha",
      memberPhotoUrl: `/uploads/${OTHER_CHAPTER_ID}/${MEMBER_ID}/photo-v1.jpg`,
    }) as never);

    const res = await PUT(makePutRequest({ action: "approve" }), { params });

    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toEqual({ error: FOREIGN_MESSAGE, fields: ["memberPhotoUrl"] });
    expectNothingWritten();
  });

  it("reports every affected media field, including another member's product photo and video", async () => {
    vi.mocked(prisma.profileSubmission.findFirst).mockResolvedValue(pendingSubmission({
      companyLogoUrl: `/uploads/${CHAPTER_ID}/${MEMBER_ID}/logo-v1.png`,
      productServiceVideo: `/uploads/${CHAPTER_ID}/${OTHER_MEMBER_ID}/video-v1.mp4`,
      productPhotos: [
        `/uploads/${CHAPTER_ID}/${MEMBER_ID}/products/p1.jpg`,
        `/uploads/${CHAPTER_ID}/${OTHER_MEMBER_ID}/products/p2.jpg`,
      ],
    }) as never);

    const res = await PUT(makePutRequest({ action: "approve" }), { params });

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.fields).toEqual(["productServiceVideo", "productPhotos"]);
    expectNothingWritten();
  });

  it("judges ownership by the chapter stored in the database, not the URL's chapterId", async () => {
    // The member really belongs to OTHER_CHAPTER_ID (the URL cannot change that).
    vi.mocked(prisma.profileSubmission.findFirst).mockResolvedValue({
      ...pendingSubmission({ memberPhotoUrl: `/uploads/${CHAPTER_ID}/${MEMBER_ID}/photo-v1.jpg` }),
      memberProfile: { memberId: MEMBER_ID, member: { chapterId: OTHER_CHAPTER_ID } },
    } as never);

    const res = await PUT(makePutRequest({ action: "approve" }), { params });

    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toMatchObject({ fields: ["memberPhotoUrl"] });
    expectNothingWritten();
  });

  it("re-checks the submission after the member lock so a change made meanwhile cannot slip past", async () => {
    vi.mocked(prisma.profileSubmission.findFirst)
      .mockResolvedValueOnce(pendingSubmission({ displayFirstName: "Asha" }) as never)
      .mockResolvedValueOnce(pendingSubmission({
        displayFirstName: "Asha",
        memberPhotoUrl: `/uploads/${OTHER_CHAPTER_ID}/${OTHER_MEMBER_ID}/photo-v1.jpg`,
      }) as never);

    const res = await PUT(makePutRequest({ action: "approve" }), { params });

    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toMatchObject({ fields: ["memberPhotoUrl"] });
    expectNothingWritten();
  });

  it("answers not found when the submission was reviewed while the approval waited for the lock", async () => {
    vi.mocked(prisma.profileSubmission.findFirst)
      .mockResolvedValueOnce(pendingSubmission({ displayFirstName: "Asha" }) as never)
      .mockResolvedValueOnce(null as never);

    const res = await PUT(makePutRequest({ action: "approve" }), { params });

    expect(res.status).toBe(404);
    await expect(res.json()).resolves.toEqual({ error: "Submission not found or already reviewed" });
    expectNothingWritten();
  });

  it("approves the member's own canonical media as before", async () => {
    const media = {
      memberPhotoUrl: `/uploads/${CHAPTER_ID}/${MEMBER_ID}/photo-v3.jpg`,
      companyLogoUrl: `/uploads/${CHAPTER_ID}/${MEMBER_ID}/logo-v2.png`,
      productServiceVideo: `/uploads/${CHAPTER_ID}/${MEMBER_ID}/video-v1.mp4`,
      productPhotos: [`/uploads/${CHAPTER_ID}/${MEMBER_ID}/products/p1.jpg`],
    };
    vi.mocked(prisma.profileSubmission.findFirst).mockResolvedValue(
      pendingSubmission({ displayFirstName: "Asha", ...media }) as never,
    );

    const res = await PUT(makePutRequest({ action: "approve" }), { params });

    expect(res.status).toBe(200);
    expect(prisma.memberProfile.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { memberId: MEMBER_ID },
      data: expect.objectContaining(media),
    }));
    expect(prisma.profileSubmission.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: SUBMISSION_ID },
      data: expect.objectContaining({ status: "APPROVED" }),
    }));
  });

  it("still lets the admin reject a submission that carries another member's media", async () => {
    vi.mocked(prisma.profileSubmission.findFirst).mockResolvedValue(pendingSubmission({
      memberPhotoUrl: `/uploads/${OTHER_CHAPTER_ID}/${OTHER_MEMBER_ID}/photo-v1.jpg`,
      productPhotos: [`/uploads/${OTHER_CHAPTER_ID}/${OTHER_MEMBER_ID}/products/p1.jpg`],
    }) as never);

    const res = await PUT(makePutRequest({ action: "reject", rejectReason: "Wrong photos" }), { params });

    expect(res.status).toBe(200);
    expect(prisma.profileSubmission.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: SUBMISSION_ID },
      data: expect.objectContaining({ status: "REJECTED", rejectReason: "Wrong photos" }),
    }));
    expect(prisma.memberProfile.update).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
