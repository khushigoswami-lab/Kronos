import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { mockWithClaimedSubmission, mockAppendRevision, mockBuildEnvelope, mockTx } = vi.hoisted(() => {
  const mockTx = {
    member: { findMany: vi.fn(), update: vi.fn() },
    memberProfile: { findUnique: vi.fn(), upsert: vi.fn() },
    bniFetchHistory: { create: vi.fn() },
    profileDraft: { findUnique: vi.fn(), update: vi.fn() },
    profileSubmission: { findFirst: vi.fn(), update: vi.fn() },
  };
  return {
    mockWithClaimedSubmission: vi.fn(),
    mockAppendRevision: vi.fn(),
    mockBuildEnvelope: vi.fn((input: unknown) => input),
    mockTx,
  };
});

vi.mock("@/lib/internal-bni-fetch-job-claim", () => ({
  withClaimedBniSubmission: mockWithClaimedSubmission,
  isInternalBniSubmissionError: (error: unknown) =>
    Boolean(error && typeof error === "object" && "status" in error),
}));
vi.mock("@/lib/profile-preservation", () => ({
  appendProfileRevision: mockAppendRevision,
  buildPreservationEnvelope: mockBuildEnvelope,
}));

let POST: typeof import("../route").POST;
beforeAll(async () => {
  process.env.WORKER_API_KEY = "test-worker-key";
  ({ POST } = await import("../route"));
});

const JOB_ID = "11111111-1111-4111-8111-111111111111";
const CHAPTER_ID = "22222222-2222-4222-8222-222222222222";

function buildRequest(body: Record<string, unknown>) {
  return new NextRequest("http://localhost/api/internal/bni-fetch/submit-profile", {
    method: "POST",
    headers: { "x-api-key": "test-worker-key", "content-type": "application/json" },
    body: JSON.stringify({
      jobId: JOB_ID,
      chapterId: CHAPTER_ID,
      workerId: "worker-one",
      ...body,
    }),
  });
}

const ROSTER_HTML = `
<table><tr valign="top" align="left">
<td colspan="2"><a href="#">Nikunj Trivedi</a></td>
<td>IT Consultant</td>
<td>TechnoDoc Solutions</td>
<td>9876543210</td>
</tr></table>
`;

const TRAINING_HTML = `
<table><tr valign="top" align="left">
<td colspan="2">Nikunj Trivedi</td>
<td>x</td><td>x</td><td>x</td>
<td>01/06/20</td><td>9876543210</td>
<td><a href="mailto:nikunj@example.com">Email</a></td>
</tr></table>
`;

beforeEach(() => {
  vi.clearAllMocks();
  mockWithClaimedSubmission.mockImplementation(async (_input: unknown, apply: (context: unknown) => Promise<unknown>) => ({
    chapterId: CHAPTER_ID,
    replayed: false,
    result: await apply({
      tx: mockTx,
      job: {
        id: JOB_ID,
        chapterId: CHAPTER_ID,
        reportTypes: ["CHAPTER_ROSTER", "MEMBER_TRAINING"],
        reportMonth: "2026-10",
        triggeredBy: "BNI_WORKER",
      },
    }),
  }));
  mockTx.member.findMany.mockResolvedValue([]);
  mockTx.memberProfile.findUnique.mockResolvedValue({
    id: "profile-existing",
    displayFirstName: "Nikunj",
    displayLastName: "Trivedi",
    companyName: "Old Company",
    phoneNumber: "111",
    email: "old@example.com",
    bniCategory: "Old Category",
    joinDate: new Date("2020-01-01T00:00:00.000Z"),
    updatedAt: new Date("2026-10-01T00:00:00.000Z"),
  });
  mockTx.memberProfile.upsert.mockResolvedValue({
    id: "profile-existing",
    displayFirstName: "Nikunj",
    displayLastName: "Trivedi",
    companyName: "TechnoDoc Solutions",
    phoneNumber: "9876543210",
    email: "nikunj@example.com",
    bniCategory: "IT Consultant",
    joinDate: new Date("2020-06-01T00:00:00.000Z"),
    updatedAt: new Date("2026-10-03T00:00:00.000Z"),
  });
  mockTx.bniFetchHistory.create.mockResolvedValue({});
});

describe("POST /api/internal/bni-fetch/submit-profile — claimed canonical profile refresh", () => {
  it("derives the chapter from the persisted claim and rejects a mismatched body before profile queries", async () => {
    mockWithClaimedSubmission.mockRejectedValue({ status: 409, message: "chapter mismatch" });

    const response = await POST(buildRequest({
      chapterId: "33333333-3333-4333-8333-333333333333",
      rosterHtml: ROSTER_HTML,
    }));

    expect(response.status).toBe(409);
    expect(mockTx.member.findMany).not.toHaveBeenCalled();
  });

  it("uses an exact current email match, preserves pending/draft state, and archives before and after approved refresh", async () => {
    mockTx.member.findMany.mockResolvedValue([
      {
        id: "member-1",
        firstName: "Different",
        lastName: "Display Name",
        email: "nikunj@example.com",
        bniConnectId: null,
      },
    ]);

    const response = await POST(buildRequest({ rosterHtml: ROSTER_HTML, trainingHtml: TRAINING_HTML }));
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(mockWithClaimedSubmission).toHaveBeenCalledWith(
      expect.objectContaining({
        jobId: JOB_ID,
        workerId: "worker-one",
        reportType: "PROFILE_SYNC",
        requestedChapterId: CHAPTER_ID,
        expectedReportTypes: ["CHAPTER_ROSTER", "MEMBER_TRAINING"],
      }),
      expect.any(Function),
    );
    expect(mockTx.memberProfile.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { memberId: "member-1" },
      update: expect.objectContaining({
        companyName: "TechnoDoc Solutions",
        email: "nikunj@example.com",
        bniCategory: "IT Consultant",
      }),
    }));
    expect(mockAppendRevision).toHaveBeenCalledTimes(2);
    expect(mockAppendRevision).toHaveBeenNthCalledWith(1, mockTx, expect.objectContaining({
      sourceEvent: "worker.bni_profile_refresh.before",
      memberId: "member-1",
    }));
    expect(mockAppendRevision).toHaveBeenNthCalledWith(2, mockTx, expect.objectContaining({
      sourceEvent: "worker.bni_profile_refresh.after",
      memberId: "member-1",
    }));
    expect(mockTx.profileDraft.findUnique).not.toHaveBeenCalled();
    expect(mockTx.profileDraft.update).not.toHaveBeenCalled();
    expect(mockTx.profileSubmission.findFirst).not.toHaveBeenCalled();
    expect(mockTx.profileSubmission.update).not.toHaveBeenCalled();
    expect(json).toMatchObject({ success: true, refreshed: 1, skippedUnknown: 0, skippedAmbiguous: 0 });
  });

  it("does not create a member or profile update for an unknown roster identity", async () => {
    const response = await POST(buildRequest({ rosterHtml: ROSTER_HTML }));
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(mockTx.memberProfile.upsert).not.toHaveBeenCalled();
    expect(json).toMatchObject({ success: true, refreshed: 0, skippedUnknown: 1 });
  });

  it("skips an ambiguous exact-name match instead of choosing a member", async () => {
    mockTx.member.findMany.mockResolvedValue([
      { id: "member-1", firstName: "Nikunj", lastName: "Trivedi", email: "one@example.com", bniConnectId: null },
      { id: "member-2", firstName: "Nikunj", lastName: "Trivedi", email: "two@example.com", bniConnectId: null },
    ]);

    const response = await POST(buildRequest({ rosterHtml: ROSTER_HTML }));
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(mockTx.memberProfile.upsert).not.toHaveBeenCalled();
    expect(json).toMatchObject({ success: true, refreshed: 0, skippedAmbiguous: 1 });
  });

  it("updates the ACTIVE member when an ACTIVE and an INACTIVE/ARCHIVED record share a name or email, never writing to the inactive one", async () => {
    mockTx.member.findMany.mockResolvedValue([
      {
        id: "inactive-duplicate",
        firstName: "Nikunj",
        lastName: "Trivedi",
        email: "nikunj@example.com",
        bniConnectId: null,
        status: "INACTIVE",
        isArchived: true,
        company: "Stale Inactive Co",
        category: "Stale Category",
        phone: "0000000000",
        joinDate: new Date("2015-01-01Z"),
        bniTotalMonths: null,
      },
      {
        id: "active-member",
        firstName: "Nikunj",
        lastName: "Trivedi",
        email: "nikunj@example.com",
        bniConnectId: null,
        status: "ACTIVE",
        isArchived: false,
        company: "TBD",
        category: "TBD",
        phone: "1111111111",
        joinDate: new Date("2020-01-01Z"),
        bniTotalMonths: null,
      },
    ]);

    const response = await POST(buildRequest({ rosterHtml: ROSTER_HTML, trainingHtml: TRAINING_HTML }));
    const json = await response.json();

    expect(response.status).toBe(200);
    // Profile updated for the active member only
    expect(mockTx.memberProfile.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { memberId: "active-member" },
      update: expect.objectContaining({
        companyName: "TechnoDoc Solutions",
        bniCategory: "IT Consultant",
      }),
    }));
    // Member table updated for the active member only: TBD filled, phone never written
    expect(mockTx.member.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "active-member" },
      data: expect.objectContaining({
        company: "TechnoDoc Solutions",
        category: "IT Consultant",
        bniTotalMonths: expect.any(Number),
      }),
    }));
    expect(mockTx.member.update.mock.calls[0][0].data).not.toHaveProperty("phone");
    // Inactive duplicate is never targeted
    expect(mockTx.memberProfile.upsert).not.toHaveBeenCalledWith(expect.objectContaining({
      where: { memberId: "inactive-duplicate" },
    }));
    expect(mockTx.member.update).not.toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "inactive-duplicate" },
    }));
    expect(json).toMatchObject({ success: true, refreshed: 1, skippedAmbiguous: 0, skippedUnknown: 0 });
  });

  const baseMember = {
    firstName: "Nikunj", lastName: "Trivedi", email: "nikunj@example.com", bniConnectId: null,
    isArchived: false, company: "TBD", category: "TBD", phone: "1", joinDate: new Date("2020-01-01Z"), bniTotalMonths: null,
  };

  it("still refreshes an ON_LEAVE member (only INACTIVE or archived records are excluded)", async () => {
    mockTx.member.findMany.mockResolvedValue([{ ...baseMember, id: "leave-member", status: "ON_LEAVE" }]);
    const response = await POST(buildRequest({ rosterHtml: ROSTER_HTML, trainingHtml: TRAINING_HTML }));
    expect(response.status).toBe(200);
    expect(mockTx.memberProfile.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { memberId: "leave-member" },
    }));
  });

  it("prefers the single ACTIVE record over an ON_LEAVE record that shares the name", async () => {
    mockTx.member.findMany.mockResolvedValue([
      { ...baseMember, id: "leave-member", status: "ON_LEAVE", email: null },
      { ...baseMember, id: "active-member", status: "ACTIVE", email: null },
    ]);
    const response = await POST(buildRequest({ rosterHtml: ROSTER_HTML, trainingHtml: TRAINING_HTML }));
    expect(response.status).toBe(200);
    expect(mockTx.memberProfile.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { memberId: "active-member" },
    }));
    expect(mockTx.memberProfile.upsert).not.toHaveBeenCalledWith(expect.objectContaining({
      where: { memberId: "leave-member" },
    }));
  });

  it("does not overwrite a real company or category on the Member record", async () => {
    mockTx.member.findMany.mockResolvedValue([
      { ...baseMember, id: "active-member", status: "ACTIVE", company: "My Real Co", category: "My Real Category", bniTotalMonths: 12 },
    ]);
    await POST(buildRequest({ rosterHtml: ROSTER_HTML, trainingHtml: TRAINING_HTML }));
    const updates = mockTx.member.update.mock.calls.map((c: unknown[]) => (c[0] as { data: Record<string, unknown> }).data);
    for (const data of updates) {
      expect(data).not.toHaveProperty("company");
      expect(data).not.toHaveProperty("category");
      expect(data).not.toHaveProperty("phone");
    }
  });

  describe("calculateTenureMonths", () => {
    it("calculates tenure months correctly against a reportMonth", async () => {
      const { calculateTenureMonths } = await import("../route");
      // 2020-06-01 to 2026-10 => 6 years and 4 months = 76 months
      expect(calculateTenureMonths(new Date("2020-06-01T00:00:00Z"), "2026-10")).toBe(76);
      // 2025-10-15 to 2026-10 => 12 months
      expect(calculateTenureMonths(new Date("2025-10-15T00:00:00Z"), "2026-10")).toBe(12);
      // Future join date returns 0
      expect(calculateTenureMonths(new Date("2027-01-01T00:00:00Z"), "2026-10")).toBe(0);
    });
  });
});


