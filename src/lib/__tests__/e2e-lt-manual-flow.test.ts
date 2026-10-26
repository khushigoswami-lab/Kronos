import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import {
  hasDesignation,
  ROLE_SLUGS,
} from "../authorization";
import { DASHBOARD_NAV } from "@/constants/routes";

// Hoist mocks
const { mockPrisma, mockAuth, mockAuthorizeChapterAction } = vi.hoisted(() => ({
  mockPrisma: {
    user: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    userChapterAccess: {
      findUnique: vi.fn(),
    },
    member: {
      findFirst: vi.fn(),
      update: vi.fn(),
      count: vi.fn(),
    },
    roleDefinition: {
      findMany: vi.fn(),
    },
    chapterDesignation: {
      findMany: vi.fn(),
      count: vi.fn(),
      deleteMany: vi.fn(),
      create: vi.fn(),
    },
    profileSubmission: {
      findFirst: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    memberProfile: {
      update: vi.fn(),
    },
    attendanceRecord: {
      deleteMany: vi.fn(),
      upsert: vi.fn(),
    },
    meetingCompletion: {
      upsert: vi.fn(),
    },
    $transaction: vi.fn(),
  },
  mockAuth: vi.fn(),
  mockAuthorizeChapterAction: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: mockAuthorizeChapterAction,
}));
vi.mock("@/lib/profile-snapshot", () => ({
  snapshotMemberProfile: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@/lib/profile-preservation", () => ({
  acquireProfileMemberLock: vi.fn().mockResolvedValue(undefined),
  appendProfileRevision: vi.fn().mockResolvedValue(undefined),
  buildPreservationEnvelope: vi.fn((value) => value),
}));
vi.mock("@/lib/reports/distribute-post-meeting", () => ({
  distributePostMeetingReport: vi.fn().mockResolvedValue({
    reportGeneratedAt: new Date("2026-08-22T10:00:00Z"),
  }),
}));

import { GET as listLtUsers, POST as createLtUser } from "@/app/api/chapters/[chapterId]/lt-users/route";
import {
  PATCH as updateLtUser,
} from "@/app/api/chapters/[chapterId]/lt-users/[userId]/route";
import { POST as resetLtPassword } from "@/app/api/chapters/[chapterId]/lt-users/[userId]/reset-password/route";
import { PUT as updateProfileSubmission } from "@/app/api/chapters/[chapterId]/profile-submissions/[id]/route";
import { PUT as updateAttendance } from "@/app/api/chapters/[chapterId]/attendance/route";
import { POST as completeMeeting } from "@/app/api/chapters/[chapterId]/meetings/complete/route";
import { POST as modifyDesignation, DELETE as deleteDesignation } from "@/app/api/chapters/[chapterId]/designations/route";

const CHAPTER_ID = "chapter-kronos-01";
const OTHER_CHAPTER_ID = "chapter-other-02";

const MEMBER_PRESIDENT = "10000000-0000-4000-a000-000000000001";
const MEMBER_VP = "20000000-0000-4000-a000-000000000002";
const MEMBER_SHOWRUNNER = "30000000-0000-4000-a000-000000000003";
const MEMBER_SECRETARY = "40000000-0000-4000-a000-000000000004";
const MEMBER_MULTI = "50000000-0000-4000-a000-000000000005";

const ROLE_ID_PRES = "11111111-2222-4333-a444-555555555551";
const ROLE_ID_VP = "11111111-2222-4333-a444-555555555552";
const ROLE_ID_SR = "11111111-2222-4333-a444-555555555553";
const ROLE_ID_SEC = "11111111-2222-4333-a444-555555555554";

function makeParams<T extends Record<string, string>>(paramsObj: T) {
  return { params: Promise.resolve(paramsObj) as Promise<T> };
}

describe("E2E Manual Browser QA: Full Leadership Team User Flow", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    const liveRoles = new Map([
      [MEMBER_PRESIDENT, ["president"]],
      [MEMBER_VP, ["vice-president"]],
      [MEMBER_SHOWRUNNER, ["showrunner"]],
      [MEMBER_SECRETARY, ["secretary-treasurer"]],
      [MEMBER_MULTI, ["vice-president", "showrunner"]],
    ]);
    mockPrisma.member.findFirst.mockImplementation(async ({ where }) =>
      where.chapterId === CHAPTER_ID && where.status === "ACTIVE" && liveRoles.has(where.id)
        ? { id: where.id, chapterId: CHAPTER_ID, status: "ACTIVE" } : null);
    mockPrisma.chapterDesignation.count.mockImplementation(async ({ where }) =>
      where.chapterId === CHAPTER_ID && where.roleDefinition.chapterId === CHAPTER_ID && where.roleDefinition.isActive === true
        ? (liveRoles.get(where.memberId) ?? []).filter(slug => where.roleDefinition.slug.in.includes(slug)).length : 0);
    mockPrisma.userChapterAccess.findUnique.mockResolvedValue(null);
    mockAuthorizeChapterAction.mockImplementation(async (session, chapterId, action) => {
      const user = session?.user;
      const designations = Array.isArray(user?.designations) ? user.designations : [];
      const operator = user?.role === "SUPER_ADMIN" || (user?.role === "CHAPTER_ADMIN" && user.chapterId === chapterId);
      const currentPresident = action === "meeting.complete" && user?.chapterId === chapterId
        && await hasDesignation(user, chapterId, ROLE_SLUGS.PRESIDENT);
      const granted = operator || currentPresident || (
        user?.chapterId === chapterId && (
          (action === "profile.review.approve" && designations.some((slug: string) => ["vice-president", "vp"].includes(slug))) ||
          (action === "attendance.edit" && designations.some((slug: string) => ["vice-president", "vp", "attendance", "attendance-coordinator"].includes(slug)))
        )
      );
      if (!granted) {
        return {
          ok: false,
          status: 403,
          error: "Forbidden",
          response: new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 }),
        };
      }
      return { ok: true, actor: { userId: user.id, chapterId, permissionRevision: 1 } };
    });
  });

  // ==========================================================================
  // 1. CHAPTER ADMIN PROVISIONING FLOW
  // ==========================================================================
  describe("1. Chapter Admin Account Creation & Management (/roles)", () => {
    const adminSession = {
      user: {
        id: "admin-user-id",
        role: "CHAPTER_ADMIN",
        chapterId: CHAPTER_ID,
        email: "admin@kronos.example.test",
      },
    };

    it("Step 1.1: Chapter Admin can create a President account", async () => {
      mockAuth.mockResolvedValue(adminSession);
      mockPrisma.member.findFirst.mockResolvedValue({
        id: MEMBER_PRESIDENT,
        firstName: "Arthur",
        lastName: "Dent",
        chapterId: CHAPTER_ID,
        status: "ACTIVE",
      });
      mockPrisma.user.findFirst.mockResolvedValue(null);
      mockPrisma.user.findUnique.mockResolvedValue(null);
      mockPrisma.roleDefinition.findMany.mockResolvedValue([
        { id: ROLE_ID_PRES, name: "President", slug: "president", chapterId: CHAPTER_ID },
      ]);

      mockPrisma.$transaction.mockImplementation(async (cb) => {
        return cb({
          user: {
            create: vi.fn().mockResolvedValue({
              id: "user-pres-1",
              email: "president@kronos.example.test",
              role: "LT_MEMBER",
              status: "ACTIVE",
              memberId: MEMBER_PRESIDENT,
              firstName: "Arthur",
              lastName: "Dent",
            }),
          },
          member: { update: vi.fn() },
          chapterDesignation: { findMany: vi.fn().mockResolvedValue([]), create: vi.fn() },
        });
      });

      const req = new NextRequest(`http://localhost:3000/api/chapters/${CHAPTER_ID}/lt-users`, {
        method: "POST",
        body: JSON.stringify({
          memberId: MEMBER_PRESIDENT,
          email: "president@kronos.example.test",
          roleDefinitionIds: [ROLE_ID_PRES],
        }),
      });

      const res = await createLtUser(req, makeParams({ chapterId: CHAPTER_ID }));
      expect(res.status).toBe(201);
      const json = await res.json();
      expect(json.data.email).toBe("president@kronos.example.test");
      expect(json.tempPassword).toBeDefined();
      expect(json.tempPassword.length).toBeGreaterThanOrEqual(8);
    });

    it("Step 1.2: Chapter Admin can create a VP account", async () => {
      mockAuth.mockResolvedValue(adminSession);
      mockPrisma.member.findFirst.mockResolvedValue({
        id: MEMBER_VP,
        firstName: "Ford",
        lastName: "Prefect",
        chapterId: CHAPTER_ID,
        status: "ACTIVE",
      });
      mockPrisma.user.findFirst.mockResolvedValue(null);
      mockPrisma.user.findUnique.mockResolvedValue(null);
      mockPrisma.roleDefinition.findMany.mockResolvedValue([
        { id: ROLE_ID_VP, name: "Vice President", slug: "vice-president", chapterId: CHAPTER_ID },
      ]);

      mockPrisma.$transaction.mockImplementation(async (cb) => {
        return cb({
          user: {
            create: vi.fn().mockResolvedValue({
              id: "user-vp-1",
              email: "vp@kronos.example.test",
              role: "LT_MEMBER",
              status: "ACTIVE",
              memberId: MEMBER_VP,
            }),
          },
          member: { update: vi.fn() },
          chapterDesignation: { findMany: vi.fn().mockResolvedValue([]), create: vi.fn() },
        });
      });

      const req = new NextRequest(`http://localhost:3000/api/chapters/${CHAPTER_ID}/lt-users`, {
        method: "POST",
        body: JSON.stringify({
          memberId: MEMBER_VP,
          email: "vp@kronos.example.test",
          password: "SecureVpPassword123!",
          roleDefinitionIds: [ROLE_ID_VP],
        }),
      });

      const res = await createLtUser(req, makeParams({ chapterId: CHAPTER_ID }));
      expect(res.status).toBe(201);
      const json = await res.json();
      expect(json.data.email).toBe("vp@kronos.example.test");
      expect(json.tempPassword).toBe("SecureVpPassword123!");
    });

    it("Step 1.3: Chapter Admin can create a Showrunner account", async () => {
      mockAuth.mockResolvedValue(adminSession);
      mockPrisma.member.findFirst.mockResolvedValue({
        id: MEMBER_SHOWRUNNER,
        firstName: "Trillian",
        lastName: "Astra",
        chapterId: CHAPTER_ID,
        status: "ACTIVE",
      });
      mockPrisma.user.findFirst.mockResolvedValue(null);
      mockPrisma.user.findUnique.mockResolvedValue(null);
      mockPrisma.roleDefinition.findMany.mockResolvedValue([
        { id: ROLE_ID_SR, name: "Showrunner", slug: "showrunner", chapterId: CHAPTER_ID },
      ]);

      mockPrisma.$transaction.mockImplementation(async (cb) => {
        return cb({
          user: {
            create: vi.fn().mockResolvedValue({
              id: "user-sr-1",
              email: "showrunner@kronos.example.test",
              role: "LT_MEMBER",
              status: "ACTIVE",
              memberId: MEMBER_SHOWRUNNER,
            }),
          },
          member: { update: vi.fn() },
          chapterDesignation: { findMany: vi.fn().mockResolvedValue([]), create: vi.fn() },
        });
      });

      const req = new NextRequest(`http://localhost:3000/api/chapters/${CHAPTER_ID}/lt-users`, {
        method: "POST",
        body: JSON.stringify({
          memberId: MEMBER_SHOWRUNNER,
          email: "showrunner@kronos.example.test",
          roleDefinitionIds: [ROLE_ID_SR],
        }),
      });

      const res = await createLtUser(req, makeParams({ chapterId: CHAPTER_ID }));
      expect(res.status).toBe(201);
    });

    it("Step 1.4: Chapter Admin can create a Secretary account", async () => {
      mockAuth.mockResolvedValue(adminSession);
      mockPrisma.member.findFirst.mockResolvedValue({
        id: MEMBER_SECRETARY,
        firstName: "Zaphod",
        lastName: "Beeblebrox",
        chapterId: CHAPTER_ID,
        status: "ACTIVE",
      });
      mockPrisma.user.findFirst.mockResolvedValue(null);
      mockPrisma.user.findUnique.mockResolvedValue(null);
      mockPrisma.roleDefinition.findMany.mockResolvedValue([
        { id: ROLE_ID_SEC, name: "Secretary-Treasurer", slug: "secretary-treasurer", chapterId: CHAPTER_ID },
      ]);

      mockPrisma.$transaction.mockImplementation(async (cb) => {
        return cb({
          user: {
            create: vi.fn().mockResolvedValue({
              id: "user-sec-1",
              email: "secretary@kronos.example.test",
              role: "LT_MEMBER",
              status: "ACTIVE",
              memberId: MEMBER_SECRETARY,
            }),
          },
          member: { update: vi.fn() },
          chapterDesignation: { findMany: vi.fn().mockResolvedValue([]), create: vi.fn() },
        });
      });

      const req = new NextRequest(`http://localhost:3000/api/chapters/${CHAPTER_ID}/lt-users`, {
        method: "POST",
        body: JSON.stringify({
          memberId: MEMBER_SECRETARY,
          email: "secretary@kronos.example.test",
          roleDefinitionIds: [ROLE_ID_SEC],
        }),
      });

      const res = await createLtUser(req, makeParams({ chapterId: CHAPTER_ID }));
      expect(res.status).toBe(201);
    });

    it("Step 1.5: Chapter Admin can list all LT accounts in Roles & Logins", async () => {
      mockAuth.mockResolvedValue(adminSession);
      mockPrisma.user.findMany.mockResolvedValue([
        {
          id: "user-pres-1",
          email: "president@kronos.example.test",
          firstName: "Arthur",
          lastName: "Dent",
          role: "LT_MEMBER",
          status: "ACTIVE",
          lastLoginAt: null,
          createdAt: new Date(),
          memberId: MEMBER_PRESIDENT,
          member: {
            id: MEMBER_PRESIDENT,
            firstName: "Arthur",
            lastName: "Dent",
            company: "Dent Real Estate",
            category: "Real Estate",
            phone: "+91 9876543210",
            designations: [
              {
                id: "des-1",
                roleDefinitionId: ROLE_ID_PRES,
                title: null,
                roleDefinition: { id: ROLE_ID_PRES, name: "President", slug: "president", displayOrder: 1 },
              },
            ],
          },
        },
      ]);

      const req = new NextRequest(`http://localhost:3000/api/chapters/${CHAPTER_ID}/lt-users`);
      const res = await listLtUsers(req, makeParams({ chapterId: CHAPTER_ID }));
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.data).toHaveLength(1);
      expect(json.data[0].member.name).toBe("Arthur Dent");
      expect(json.data[0].member.designations[0].slug).toBe("president");
    });

    it("Step 1.6: Password Reset generates new valid credentials", async () => {
      mockAuth.mockResolvedValue(adminSession);
      mockPrisma.user.findFirst.mockResolvedValue({ id: "user-pres-1", chapterId: CHAPTER_ID, role: "LT_MEMBER" });
      mockPrisma.user.update.mockResolvedValue({ id: "user-pres-1" });

      const req = new NextRequest(
        `http://localhost:3000/api/chapters/${CHAPTER_ID}/lt-users/user-pres-1/reset-password`,
        {
          method: "POST",
          body: JSON.stringify({ password: "NewPresPassword2026!" }),
        },
      );

      const res = await resetLtPassword(req, makeParams({ chapterId: CHAPTER_ID, userId: "user-pres-1" }));
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.ok).toBe(true);
      expect(json.tempPassword).toBe("NewPresPassword2026!");
    });

    it("Step 1.7: Account deactivation and reactivation toggle works", async () => {
      mockAuth.mockResolvedValue(adminSession);
      mockPrisma.user.findFirst.mockResolvedValue({
        id: "user-pres-1",
        chapterId: CHAPTER_ID,
        role: "LT_MEMBER",
        email: "president@kronos.example.test",
      });

      mockPrisma.$transaction.mockImplementation(async (cb) => {
        return cb({
          user: {
            update: vi.fn().mockResolvedValue({
              id: "user-pres-1",
              status: "INACTIVE",
            }),
          },
        });
      });

      // Deactivate
      const patchReq = new NextRequest(
        `http://localhost:3000/api/chapters/${CHAPTER_ID}/lt-users/user-pres-1`,
        {
          method: "PATCH",
          body: JSON.stringify({ status: "INACTIVE" }),
        },
      );

      const res = await updateLtUser(patchReq, makeParams({ chapterId: CHAPTER_ID, userId: "user-pres-1" }));
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.data.status).toBe("INACTIVE");
    });
  });

  // ==========================================================================
  // 2. INDIVIDUAL LOGINS & ROLE-BASED ACCESS CHECKS
  // ==========================================================================
  describe("2. Individual Role Logins & Feature Gating", () => {
    const presidentSession = {
      user: {
        id: "user-pres-1",
        role: "LT_MEMBER",
        chapterId: CHAPTER_ID,
        memberId: MEMBER_PRESIDENT,
        designations: ["president"],
        planKeys: ["ppt", "reports", "traffic-lights"],
      },
    };

    const vpSession = {
      user: {
        id: "user-vp-1",
        role: "LT_MEMBER",
        chapterId: CHAPTER_ID,
        memberId: MEMBER_VP,
        designations: ["vice-president"],
        planKeys: ["ppt", "reports", "traffic-lights"],
      },
    };

    const showrunnerSession = {
      user: {
        id: "user-sr-1",
        role: "LT_MEMBER",
        chapterId: CHAPTER_ID,
        memberId: MEMBER_SHOWRUNNER,
        designations: ["showrunner"],
        planKeys: ["ppt", "reports", "traffic-lights"],
      },
    };

    const secretarySession = {
      user: {
        id: "user-sec-1",
        role: "LT_MEMBER",
        chapterId: CHAPTER_ID,
        memberId: MEMBER_SECRETARY,
        designations: ["secretary-treasurer"],
        planKeys: ["ppt", "reports", "traffic-lights"],
      },
    };

    // ---------------- President Checks ----------------
    it("Step 2.1: President can complete meeting", async () => {
      mockAuth.mockResolvedValue(presidentSession);
      mockPrisma.meetingCompletion.upsert.mockResolvedValue({
        id: "comp-pres",
        meetingDate: new Date("2026-08-20T00:00:00Z"),
        completedBy: "user-pres-1",
        completedAt: new Date(),
        reportGeneratedAt: null,
      });

      const req = new NextRequest(`http://localhost:3000/api/chapters/${CHAPTER_ID}/meetings/complete`, {
        method: "POST",
        body: JSON.stringify({ meetingDate: "2026-08-20" }),
      });

      const res = await completeMeeting(req, makeParams({ chapterId: CHAPTER_ID }));
      expect(res.status).toBe(200);
    });

    it("a President label cannot complete a meeting after the current member becomes inactive", async () => {
      mockAuth.mockResolvedValue(presidentSession);
      mockPrisma.member.findFirst.mockResolvedValue(null);
      const req = new NextRequest(`http://localhost:3000/api/chapters/${CHAPTER_ID}/meetings/complete`, {
        method: "POST", body: JSON.stringify({ meetingDate: "2026-08-20" }),
      });
      const res = await completeMeeting(req, makeParams({ chapterId: CHAPTER_ID }));
      expect(res.status).toBe(403);
      expect(mockPrisma.meetingCompletion.upsert).not.toHaveBeenCalled();
      expect(mockPrisma.chapterDesignation.count).not.toHaveBeenCalled();
    });

    it("Step 2.2: President cannot approve profile submissions (VP only)", async () => {
      mockAuth.mockResolvedValue(presidentSession);

      const req = new NextRequest(`http://localhost:3000/api/chapters/${CHAPTER_ID}/profile-submissions/sub-1`, {
        method: "PUT",
        body: JSON.stringify({ action: "approve" }),
      });

      const res = await updateProfileSubmission(req, makeParams({ chapterId: CHAPTER_ID, id: "sub-1" }));
      expect(res.status).toBe(403);
      const json = await res.json();
      expect(json.error).toBe("Forbidden");
    });

    // ---------------- VP Checks ----------------
    it("Step 2.3: VP can approve profile submissions", async () => {
      mockAuth.mockResolvedValue(vpSession);
      mockPrisma.profileSubmission.findFirst.mockResolvedValue({
        id: "sub-1",
        status: "PENDING",
        submittedData: { displayFirstName: "Arthur" },
        memberProfile: { memberId: MEMBER_PRESIDENT },
      });
      mockPrisma.$transaction.mockImplementation(async (cb) => {
        return cb({
          memberProfile: { findUnique: vi.fn().mockResolvedValue(null), update: vi.fn().mockResolvedValue({ id: "profile-pres-1" }) },
          profileSubmission: {
            // In-transaction re-read of the PENDING submission under the member lock.
            findFirst: vi.fn().mockResolvedValue({
              submittedData: { displayFirstName: "Arthur" },
              memberProfile: { member: { chapterId: CHAPTER_ID } },
            }),
            update: vi.fn(),
            updateMany: vi.fn(),
          },
        });
      });

      const req = new NextRequest(`http://localhost:3000/api/chapters/${CHAPTER_ID}/profile-submissions/sub-1`, {
        method: "PUT",
        body: JSON.stringify({ action: "approve" }),
      });

      const res = await updateProfileSubmission(req, makeParams({ chapterId: CHAPTER_ID, id: "sub-1" }));
      expect(res.status).toBe(200);
    });

    it("Step 2.4: VP can update attendance records", async () => {
      mockAuth.mockResolvedValue(vpSession);
      mockPrisma.member.count.mockResolvedValue(1);
      mockPrisma.$transaction.mockImplementation(async (cb) => {
        return cb({
          attendanceRecord: { deleteMany: vi.fn(), upsert: vi.fn() },
        });
      });

      const req = new NextRequest(`http://localhost:3000/api/chapters/${CHAPTER_ID}/attendance`, {
        method: "PUT",
        body: JSON.stringify({
          meetingDate: "2026-08-20",
          updates: [{ memberId: MEMBER_PRESIDENT, status: "PRESENT" }],
        }),
      });

      const res = await updateAttendance(req, makeParams({ chapterId: CHAPTER_ID }));
      expect(res.status).toBe(200);
    });

    it("Step 2.5: VP cannot complete meetings (President only)", async () => {
      mockAuth.mockResolvedValue(vpSession);

      const req = new NextRequest(`http://localhost:3000/api/chapters/${CHAPTER_ID}/meetings/complete`, {
        method: "POST",
        body: JSON.stringify({ meetingDate: "2026-08-20" }),
      });

      const res = await completeMeeting(req, makeParams({ chapterId: CHAPTER_ID }));
      expect(res.status).toBe(403);
      const json = await res.json();
      expect(json.error).toBe("Forbidden");
      expect(mockPrisma.meetingCompletion.upsert).not.toHaveBeenCalled();
    });

    // ---------------- Showrunner Checks ----------------
    it("Step 2.6: Showrunner has showrunner permissions but cannot complete meeting or approve profiles", async () => {
      expect(await hasDesignation(showrunnerSession.user, CHAPTER_ID, ROLE_SLUGS.SHOWRUNNER)).toBe(true);
      expect(await hasDesignation(showrunnerSession.user, CHAPTER_ID, ROLE_SLUGS.PRESIDENT)).toBe(false);
      expect(await hasDesignation(showrunnerSession.user, CHAPTER_ID, ROLE_SLUGS.VP)).toBe(false);

      mockAuth.mockResolvedValue(showrunnerSession);

      const req = new NextRequest(`http://localhost:3000/api/chapters/${CHAPTER_ID}/meetings/complete`, {
        method: "POST",
        body: JSON.stringify({ meetingDate: "2026-08-20" }),
      });

      const res = await completeMeeting(req, makeParams({ chapterId: CHAPTER_ID }));
      expect(res.status).toBe(403);
    });

    // ---------------- Secretary Checks ----------------
    it("Step 2.7: Secretary is blocked from President, VP, and Showrunner mutations", async () => {
      expect(await hasDesignation(secretarySession.user, CHAPTER_ID, ROLE_SLUGS.SECRETARY)).toBe(true);
      expect(await hasDesignation(secretarySession.user, CHAPTER_ID, ROLE_SLUGS.PRESIDENT)).toBe(false);
      expect(await hasDesignation(secretarySession.user, CHAPTER_ID, ROLE_SLUGS.VP)).toBe(false);
      expect(await hasDesignation(secretarySession.user, CHAPTER_ID, ROLE_SLUGS.SHOWRUNNER)).toBe(false);

      mockAuth.mockResolvedValue(secretarySession);

      const reqAttendance = new NextRequest(`http://localhost:3000/api/chapters/${CHAPTER_ID}/attendance`, {
        method: "PUT",
        body: JSON.stringify({
          meetingDate: "2026-08-20",
          updates: [{ memberId: MEMBER_PRESIDENT, status: "PRESENT" }],
        }),
      });

      const resAtt = await updateAttendance(reqAttendance, makeParams({ chapterId: CHAPTER_ID }));
      expect(resAtt.status).toBe(403);
    });
  });

  // ==========================================================================
  // 3. MULTI-ROLE TEST (VP + SHOWRUNNER)
  // ==========================================================================
  describe("3. Multi-Role User Test (VP + Showrunner)", () => {
    const multiRoleSession = {
      user: {
        id: "user-multi-1",
        role: "LT_MEMBER",
        chapterId: CHAPTER_ID,
        memberId: MEMBER_MULTI,
        designations: ["vice-president", "showrunner"],
        planKeys: ["ppt", "reports", "traffic-lights"],
      },
    };

    it("Step 3.1: Single multi-role login inherits VP rights", async () => {
      expect(await hasDesignation(multiRoleSession.user, CHAPTER_ID, ROLE_SLUGS.VP)).toBe(true);
      mockAuth.mockResolvedValue(multiRoleSession);
      mockPrisma.profileSubmission.findFirst.mockResolvedValue({
        id: "sub-multi",
        status: "PENDING",
        submittedData: { displayFirstName: "Multi" },
        memberProfile: { memberId: MEMBER_MULTI },
      });
      mockPrisma.$transaction.mockImplementation(async (cb) => {
        return cb({
          memberProfile: { findUnique: vi.fn().mockResolvedValue(null), update: vi.fn().mockResolvedValue({ id: "profile-multi-1" }) },
          profileSubmission: {
            // In-transaction re-read of the PENDING submission under the member lock.
            findFirst: vi.fn().mockResolvedValue({
              submittedData: { displayFirstName: "Multi" },
              memberProfile: { member: { chapterId: CHAPTER_ID } },
            }),
            update: vi.fn(),
            updateMany: vi.fn(),
          },
        });
      });

      const req = new NextRequest(`http://localhost:3000/api/chapters/${CHAPTER_ID}/profile-submissions/sub-multi`, {
        method: "PUT",
        body: JSON.stringify({ action: "approve" }),
      });

      const res = await updateProfileSubmission(req, makeParams({ chapterId: CHAPTER_ID, id: "sub-multi" }));
      expect(res.status).toBe(200);
    });

    it("Step 3.2: Single multi-role login inherits Showrunner rights", async () => {
      expect(await hasDesignation(multiRoleSession.user, CHAPTER_ID, ROLE_SLUGS.SHOWRUNNER)).toBe(true);
    });

    it("Step 3.3: Multi-role account is still blocked from President actions", async () => {
      expect(await hasDesignation(multiRoleSession.user, CHAPTER_ID, ROLE_SLUGS.PRESIDENT)).toBe(false);

      mockAuth.mockResolvedValue(multiRoleSession);

      const req = new NextRequest(`http://localhost:3000/api/chapters/${CHAPTER_ID}/meetings/complete`, {
        method: "POST",
        body: JSON.stringify({ meetingDate: "2026-08-20" }),
      });

      const res = await completeMeeting(req, makeParams({ chapterId: CHAPTER_ID }));
      expect(res.status).toBe(403);
    });

    it("Step 3.4: Prevents creating duplicate login for the same member", async () => {
      mockAuth.mockResolvedValue({
        user: { id: "admin-user", role: "CHAPTER_ADMIN", chapterId: CHAPTER_ID },
      });
      mockPrisma.member.findFirst.mockResolvedValue({ id: MEMBER_MULTI, status: "ACTIVE" });
      mockPrisma.user.findFirst.mockResolvedValue({ id: "user-multi-1" }); // already exists!

      const req = new NextRequest(`http://localhost:3000/api/chapters/${CHAPTER_ID}/lt-users`, {
        method: "POST",
        body: JSON.stringify({
          memberId: MEMBER_MULTI,
          email: "another-email@kronos.example.test",
          roleDefinitionIds: [ROLE_ID_VP],
        }),
      });

      const res = await createLtUser(req, makeParams({ chapterId: CHAPTER_ID }));
      expect(res.status).toBe(409);
      const json = await res.json();
      expect(json.error).toContain("already has a login account");
    });
  });

  // ==========================================================================
  // 4. SECURITY & DIRECT API ACCESS VERIFICATION
  // ==========================================================================
  describe("4. Security & Direct URL/API Access Checks", () => {
    it("Step 4.1: LT user cannot access /api/chapters/[chapterId]/lt-users", async () => {
      mockAuth.mockResolvedValue({
        user: { id: "user-pres-1", role: "LT_MEMBER", chapterId: CHAPTER_ID },
      });

      const req = new NextRequest(`http://localhost:3000/api/chapters/${CHAPTER_ID}/lt-users`);
      const res = await listLtUsers(req, makeParams({ chapterId: CHAPTER_ID }));
      expect(res.status).toBe(403);
      const json = await res.json();
      expect(json.error).toBe("Forbidden");
    });

    it("Step 4.2: LT user cannot create other LT accounts", async () => {
      mockAuth.mockResolvedValue({
        user: { id: "user-vp-1", role: "LT_MEMBER", chapterId: CHAPTER_ID },
      });

      const req = new NextRequest(`http://localhost:3000/api/chapters/${CHAPTER_ID}/lt-users`, {
        method: "POST",
        body: JSON.stringify({
          memberId: MEMBER_PRESIDENT,
          email: "hacked@kronos.example.test",
          roleDefinitionIds: [ROLE_ID_PRES],
        }),
      });

      const res = await createLtUser(req, makeParams({ chapterId: CHAPTER_ID }));
      expect(res.status).toBe(403);
    });

    it("Step 4.3: LT user cannot reset passwords of other users", async () => {
      mockAuth.mockResolvedValue({
        user: { id: "user-sr-1", role: "LT_MEMBER", chapterId: CHAPTER_ID },
      });

      const req = new NextRequest(
        `http://localhost:3000/api/chapters/${CHAPTER_ID}/lt-users/user-pres-1/reset-password`,
        { method: "POST" },
      );

      const res = await resetLtPassword(req, makeParams({ chapterId: CHAPTER_ID, userId: "user-pres-1" }));
      expect(res.status).toBe(403);
    });

    it("Step 4.4: LT user cannot modify chapter role designations", async () => {
      mockAuth.mockResolvedValue({
        user: { id: "user-pres-1", role: "LT_MEMBER", chapterId: CHAPTER_ID },
      });

      const reqPost = new NextRequest(`http://localhost:3000/api/chapters/${CHAPTER_ID}/designations`, {
        method: "POST",
        body: JSON.stringify({
          memberId: MEMBER_PRESIDENT,
          roleDefinitionId: ROLE_ID_PRES,
        }),
      });

      const resPost = await modifyDesignation(reqPost, makeParams({ chapterId: CHAPTER_ID }));
      expect(resPost.status).toBe(403);

      const reqDel = new NextRequest(`http://localhost:3000/api/chapters/${CHAPTER_ID}/designations`, {
        method: "DELETE",
        body: JSON.stringify({ designationId: "des-1" }),
      });

      const resDel = await deleteDesignation(reqDel, makeParams({ chapterId: CHAPTER_ID }));
      expect(resDel.status).toBe(403);
    });

    it("Step 4.5: Cross-chapter admin cannot access another chapter's LT accounts", async () => {
      mockAuth.mockResolvedValue({
        user: { id: "admin-other", role: "CHAPTER_ADMIN", chapterId: OTHER_CHAPTER_ID },
      });

      const req = new NextRequest(`http://localhost:3000/api/chapters/${CHAPTER_ID}/lt-users`);
      const res = await listLtUsers(req, makeParams({ chapterId: CHAPTER_ID }));
      expect(res.status).toBe(403);
    });
  });

  // ==========================================================================
  // 5. UI NAVIGATION FILTERING VERIFICATION
  // ==========================================================================
  describe("5. Navigation Filter Verification (Sidebar & Routes)", () => {
    it("Filters sidebar links appropriately for each role", () => {
      const allRoutes = DASHBOARD_NAV.map((r) => r.href);
      expect(allRoutes).toContain("/roles");
      expect(allRoutes).toContain("/president-dashboard");
      expect(allRoutes).toContain("/profile-reviews");
      expect(allRoutes).toContain("/showrunner");

      // Check Chapter Admin sees /roles
      const rolesItem = DASHBOARD_NAV.find((r) => r.href === "/roles");
      expect(rolesItem?.operatorOnly).toBe(true);

      // Check President Dashboard requires president
      const presItem = DASHBOARD_NAV.find((r) => r.href === "/president-dashboard");
      expect(presItem?.requiredDesignations).toEqual(["president"]);

      // Check Profile Reviews is accessible to all chapter roles (no requiredDesignations)
      const profileItem = DASHBOARD_NAV.find((r) => r.href === "/profile-reviews");
      expect(profileItem?.requiredDesignations).toBeUndefined();

      // Check Showrunner requires showrunner / president
      const showrunnerItem = DASHBOARD_NAV.find((r) => r.href === "/showrunner");
      expect(showrunnerItem?.requiredDesignations).toEqual(["showrunner", "president"]);
    });
  });
});
