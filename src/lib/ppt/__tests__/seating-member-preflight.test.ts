import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  seatingOrderFindFirst: vi.fn(),
  legacySeatingFindMany: vi.fn(),
  memberFindMany: vi.fn(),
  memberCount: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    seatingOrder: { findFirst: mocks.seatingOrderFindFirst },
    seatingArrangement: { findMany: mocks.legacySeatingFindMany },
    member: { findMany: mocks.memberFindMany, count: mocks.memberCount },
  },
}));

import * as seatingMembers from "../seating-members";

const CHAPTER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const SEATED_MEMBER = {
  id: "member-seated",
  firstName: "Seated",
  lastName: "Member",
  company: "Seated Co",
  category: "IT",
  profile: null,
};
const UNSEATED_ACTIVE_MEMBER = {
  id: "member-unseated",
  firstName: "Unseated",
  lastName: "Member",
  company: "Unseated Co",
  category: "Design",
  profile: null,
};
const SAME_NAME_FOREIGN_MEMBER = {
  id: "member-foreign",
  firstName: "Same",
  lastName: "Name",
  company: "Other Chapter Co",
  category: "Finance",
  profile: null,
};
const SAME_NAME_CHAPTER_MEMBER = {
  id: "member-current-chapter",
  firstName: "Same",
  lastName: "Name",
  company: "Kronos Chapter Co",
  category: "Technology",
  profile: null,
};
const DUPLICATE_NORMALIZED_NAME_MEMBER = {
  id: "member-duplicate-normalized-name",
  firstName: "Same.",
  lastName: "Name",
  company: "Kronos Duplicate Co",
  category: "Technology",
  profile: null,
};

function publishedSeatingWith(member: typeof SEATED_MEMBER) {
  return {
    assignments: [{ member }],
  };
}

describe("member-card roster preflight", () => {
  it("selects tenure from the published seating projection", async () => {
    const member = { ...SEATED_MEMBER, bniTotalMonths: 25 };
    mocks.seatingOrderFindFirst.mockImplementation(async (args: { include: { assignments: { include: { member: { select: Record<string, unknown> } } } } }) => {
      const projection = args.include.assignments.include.member.select;
      return { assignments: [{ member: Object.fromEntries(Object.entries(member).filter(([key]) => projection[key])) }] };
    });
    expect(await seatingMembers.loadPublishedSeatingMembers(CHAPTER_ID)).toEqual([member]);
  });
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.legacySeatingFindMany.mockResolvedValue([]);
    mocks.memberFindMany.mockResolvedValue([SEATED_MEMBER, UNSEATED_ACTIVE_MEMBER]);
    mocks.memberCount.mockResolvedValue(1);
  });

  it("plans exactly the seated roster that Weekly and Referrals generation uses (including unseated active members)", async () => {
    mocks.seatingOrderFindFirst.mockResolvedValue(publishedSeatingWith(SEATED_MEMBER));

    const preflight = seatingMembers.loadMemberCardRosterPreflight;
    expect(preflight).toBeTypeOf("function");

    const plan = await preflight!(CHAPTER_ID);

    expect(plan.memberIds).toEqual(["member-seated", "member-unseated"]);
    expect(plan.plannedCount).toBe(2);
    expect(plan.zeroReason).toBeNull();
    expect(plan.source).toBe("SEATING");
  });

  it("reports an actionable reason when no member-card roster can be resolved", async () => {
    mocks.seatingOrderFindFirst.mockResolvedValue(null);
    mocks.memberFindMany.mockResolvedValue([]);
    mocks.memberCount.mockResolvedValue(0);

    const preflight = seatingMembers.loadMemberCardRosterPreflight;
    expect(preflight).toBeTypeOf("function");

    const plan = await preflight!(CHAPTER_ID);

    expect(plan.plannedCount).toBe(0);
    expect(plan.zeroReason).toBe(
      "No active members or seated members are available for Weekly Presentation and Referrals & Testimonials."
    );
  });

  it("keeps the generator's display-name behavior for manual member selections", () => {
    const unselectedMember = {
      ...UNSEATED_ACTIVE_MEMBER,
      profile: null,
    };
    const memberWithDisplayName = {
      ...SEATED_MEMBER,
      profile: {
        displayFirstName: "Preferred",
        displayLastName: "Presenter",
      },
    };

    const plan = seatingMembers.resolveMemberCardRoster(
      [unselectedMember, memberWithDisplayName] as never,
      { weeklyMembers: ["Preferred Presenter"] },
      [unselectedMember] as never,
    );

    expect(plan.memberIds).toEqual(["member-seated", "member-unseated"]);
    expect(plan.source).toBe("MANUAL_SELECTION");
  });

  it("does not let a manual name select an arbitrary duplicate active identity", () => {
    const plan = seatingMembers.resolveMemberCardRoster(
      [
        UNSEATED_ACTIVE_MEMBER,
        SAME_NAME_CHAPTER_MEMBER,
        DUPLICATE_NORMALIZED_NAME_MEMBER,
      ] as never,
      { weeklyMembers: ["Same Name"] },
    );

    expect(plan.memberIds).toEqual([
      "member-unseated",
      "member-current-chapter",
      "member-duplicate-normalized-name",
    ]);
    expect(plan.source).toBe("MANUAL_SELECTION");
  });

  it("does not resolve a legacy seated name to an active member in another chapter", async () => {
    mocks.seatingOrderFindFirst.mockResolvedValue(null);
    mocks.legacySeatingFindMany.mockResolvedValue([{ memberName: "Same Name" }]);
    mocks.memberFindMany.mockImplementation(async ({ where }: { where: { chapterId?: string } }) =>
      where.chapterId === CHAPTER_ID
        ? [SAME_NAME_CHAPTER_MEMBER]
        : [SAME_NAME_FOREIGN_MEMBER],
    );

    const plan = await seatingMembers.loadMemberCardRosterPreflight(CHAPTER_ID);

    expect(plan.memberIds).toEqual(["member-current-chapter"]);
    expect(plan.source).toBe("SEATING");
    expect(mocks.memberFindMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ chapterId: CHAPTER_ID, status: "ACTIVE" }),
    }));
    expect(mocks.memberFindMany).not.toHaveBeenCalledWith(expect.objectContaining({
      where: expect.not.objectContaining({ chapterId: CHAPTER_ID }),
    }));
  });

  it("fails closed when a legacy seated name matches multiple active chapter members", async () => {
    mocks.seatingOrderFindFirst.mockResolvedValue(null);
    mocks.legacySeatingFindMany.mockResolvedValue([{ memberName: "Same Name" }]);
    mocks.memberFindMany.mockResolvedValue([
      SAME_NAME_CHAPTER_MEMBER,
      DUPLICATE_NORMALIZED_NAME_MEMBER,
    ]);

    const plan = await seatingMembers.loadMemberCardRosterPreflight(CHAPTER_ID);

    expect(plan.memberIds).toEqual([]);
    expect(plan.plannedCount).toBe(0);
    expect(plan.source).toBe("SEATING");
    expect(plan.zeroReason).toBe(
      "No unambiguous seated members are available for Weekly Presentation and Referrals & Testimonials.",
    );
  });

  it("fails the whole legacy roster closed when a valid row is mixed with ambiguous and unmatched rows", async () => {
    mocks.seatingOrderFindFirst.mockResolvedValue(null);
    mocks.legacySeatingFindMany.mockResolvedValue([
      { memberName: "Seated Member" },
      { memberName: "Same Name" },
      { memberName: "No Such Member" },
    ]);
    mocks.memberFindMany.mockResolvedValue([
      SEATED_MEMBER,
      SAME_NAME_CHAPTER_MEMBER,
      DUPLICATE_NORMALIZED_NAME_MEMBER,
    ]);

    const plan = await seatingMembers.loadMemberCardRosterPreflight(CHAPTER_ID);

    expect(plan.memberIds).toEqual([]);
    expect(plan.plannedCount).toBe(0);
    expect(plan.source).toBe("SEATING");
    expect(plan.zeroReason).toBe(
      "No unambiguous seated members are available for Weekly Presentation and Referrals & Testimonials.",
    );
  });

  describe("W5-A seating and hand-added member roster behavior", () => {
    const seat1 = { id: "m1", firstName: "Seat", lastName: "One", company: "C1", category: "Cat1", status: "ACTIVE", profile: null };
    const seat2 = { id: "m2", firstName: "Seat", lastName: "Two", company: "C2", category: "Cat2", status: "ACTIVE", profile: null };
    const seat3 = { id: "m3", firstName: "Seat", lastName: "Three", company: "C3", category: "Cat3", status: "ACTIVE", profile: null };
    const handAdded = {
      id: "m4-hand-added",
      firstName: "HandAdded",
      lastName: "Member",
      company: "C4",
      category: "Cat4",
      status: "ACTIVE",
      waitingForBni: true,
      createdAt: new Date("2026-10-09T08:00:00Z"),
      profile: null,
    };

    it("seating with 3 seats, 4 active members (one hand-added, flagged): roster is 3 + 1 in order", () => {
      const activeMembers = [seat1, seat2, seat3, handAdded];
      const seatingMembersList = [seat1, seat2, seat3];

      const plan = seatingMembers.resolveMemberCardRoster(
        activeMembers as never,
        {},
        seatingMembersList as never,
      );

      expect(plan.memberIds).toEqual(["m1", "m2", "m3", "m4-hand-added"]);
      expect(plan.plannedCount).toBe(4);
      expect(plan.source).toBe("SEATING");
    });

    it("drops an inactive seated member from the roster", () => {
      const inactiveSeated = { id: "m-inactive", firstName: "Old", lastName: "Member", company: "C0", category: "Cat0", status: "INACTIVE", profile: null };
      const activeMembers = [seat1, seat2];
      const seatingMembersList = [seat1, inactiveSeated, seat2];

      const plan = seatingMembers.resolveMemberCardRoster(
        activeMembers as never,
        {},
        seatingMembersList as never,
      );

      expect(plan.memberIds).toEqual(["m1", "m2"]);
      expect(plan.plannedCount).toBe(2);
      expect(plan.source).toBe("SEATING");
    });

    it("no seating at all keeps today's behaviour (ACTIVE_MEMBERS source)", () => {
      const activeMembers = [seat1, seat2, seat3, handAdded];

      const plan = seatingMembers.resolveMemberCardRoster(
        activeMembers as never,
        {},
        undefined,
      );

      expect(plan.memberIds).toEqual(["m1", "m2", "m3", "m4-hand-added"]);
      expect(plan.plannedCount).toBe(4);
      expect(plan.source).toBe("ACTIVE_MEMBERS");
    });
  });
});
