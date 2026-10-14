import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  order: vi.fn(), legacy: vi.fn(), members: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({ prisma: {
  seatingOrder: { findFirst: mocks.order },
  seatingArrangement: { findMany: mocks.legacy },
  member: { findMany: mocks.members },
} }));
import { loadPublishedSeatingMembers, loadMemberCardRosterPreflight } from "../seating-members";

const removed = { id: "removed", firstName: "Removed", lastName: "Fixture", company: "Fixture", category: "Test",
  status: "INACTIVE", profile: null, removedByAdminAt: new Date("2026-10-14T00:00:00Z") };
const active = { ...removed, id: "active", firstName: "Active", status: "ACTIVE", removedByAdminAt: null };
const inactive = { ...removed, id: "inactive", firstName: "Inactive", removedByAdminAt: null };
type FixtureMember = Omit<typeof removed, "removedByAdminAt"> & { removedByAdminAt: Date | null };

// Model the Prisma projection so omitting the override from SELECT breaks the
// real loader behavior; missing memberId in a mock must not hide a seat.
function arrangeOrder(status: "PUBLISHED" | "DRAFT", members: FixtureMember[]) {
  mocks.order.mockImplementation(async (query: {
    where: { status: string }; include: { assignments: { include: { member: { select: Record<string, unknown> } } } };
  }) => query.where.status === status ? { assignments: members.map((member, index) => ({
    memberId: member.id, seatNumber: index + 1,
    member: Object.fromEntries(Object.entries(member).filter(([key]) => query.include.assignments.include.member.select[key])),
  })) } : null);
}

describe("S2.2 removal-aware raw seating roster", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.legacy.mockResolvedValue([]);
    mocks.members.mockResolvedValue([active]);
  });
  it.each(["PUBLISHED", "DRAFT"] as const)("excludes flagged members from %s previews while preserving other inactive members", async status => {
    arrangeOrder(status, [removed, inactive, active]);
    expect((await loadPublishedSeatingMembers("chapter"))?.map(member => member.id)).toEqual(["inactive", "active"]);
  });
  it.each(["PUBLISHED", "DRAFT"] as const)("keeps an explicitly empty %s roster when every seated member is removed", async status => {
    arrangeOrder(status, [removed]);
    mocks.legacy.mockResolvedValue([{ memberName: "Active Fixture" }]);
    expect(await loadPublishedSeatingMembers("chapter")).toEqual([]);
    expect(await loadMemberCardRosterPreflight("chapter")).toMatchObject({
      source: "SEATING", memberIds: [], plannedCount: 0,
    });
  });
  it("preserves raw unflagged member fixtures that omit the optional override", async () => {
    mocks.order.mockResolvedValue({ assignments: [{ memberId: active.id, member: {
      id: active.id, firstName: "Active", lastName: "Fixture", company: "Fixture", category: "Test", profile: null,
    } }] });
    expect((await loadPublishedSeatingMembers("chapter"))?.map(member => member.id)).toEqual(["active"]);
  });
  it("fails closed for a legacy name belonging to a flagged member even if their status is inconsistent", async () => {
    mocks.order.mockResolvedValue(null);
    mocks.legacy.mockResolvedValue([{ memberName: "Removed Fixture" }]);
    mocks.members.mockResolvedValue([{ ...removed, status: "ACTIVE" }, active]);
    expect(await loadPublishedSeatingMembers("chapter")).toEqual([]);
  });
  it("preserves legacy fixtures whose unflagged members omit the new nullable field", async () => {
    mocks.order.mockResolvedValue(null);
    mocks.legacy.mockResolvedValue([{ memberName: "Active Fixture" }]);
    const member = { id: "active", firstName: "Active", lastName: "Fixture", company: "Fixture", category: "Test",
      status: "ACTIVE", profile: null };
    mocks.members.mockImplementation(async ({ where }: { where: Record<string, unknown> }) =>
      "removedByAdminAt" in where ? [] : [member]);
    expect((await loadPublishedSeatingMembers("chapter"))?.map(row => row.id)).toEqual(["active"]);
  });
});
