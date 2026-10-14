import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { db } = vi.hoisted(() => ({ db: {
  chapter: { findUnique: vi.fn() },
  seatingOrder: { findFirst: vi.fn() },
  member: { findMany: vi.fn() },
  seatingArrangement: { findMany: vi.fn() },
} }));
vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/lib/auth", () => ({ auth: async () => ({ user: { id: "local-reader" } }) }));
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: async () => ({ ok: true }),
}));
import { GET } from "../route";
import { applyAssign } from "@/lib/seating/seat-editor-logic";

function order(status: "DRAFT" | "PUBLISHED") {
  return {
    id: `local-${status}`, chapterId: "local-chapter", status, monthLabel: null,
    publishedAt: status === "PUBLISHED" ? new Date("2026-10-14T00:00:00Z") : null,
    updatedAt: new Date("2026-10-14T00:00:00Z"),
    assignments: [
      { seatNumber: 1, assignmentType: "PERSON_LOCKED", memberId: "removed",
        roleDefinitionId: null, roleDefinition: null,
        member: { id: "removed", firstName: "Removed", lastName: "Fixture", status: "INACTIVE",
          removedByAdminAt: new Date("2026-10-14T00:00:00Z") } },
      { seatNumber: 2, assignmentType: "PERSON_LOCKED", memberId: "inactive",
        roleDefinitionId: null, roleDefinition: null,
        member: { id: "inactive", firstName: "Historical", lastName: "Fixture", status: "INACTIVE", removedByAdminAt: null } },
      { seatNumber: 3, assignmentType: "FREE", memberId: "active",
        roleDefinitionId: null, roleDefinition: null,
        member: { id: "active", firstName: "Active", lastName: "Fixture", status: "ACTIVE", removedByAdminAt: null } },
    ],
  };
}

describe("S2.2 seating output hides admin removals without rewriting historical rows", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.chapter.findUnique.mockResolvedValue({ id: "local-chapter" });
    db.member.findMany.mockResolvedValue([{ id: "active" }]);
  });
  it("returns no removed identity to either seating chart, while retaining other inactive holders", async () => {
    const draft = order("DRAFT");
    const published = order("PUBLISHED");
    db.seatingOrder.findFirst.mockImplementation(async ({ where }) => where.status === "DRAFT" ? draft : published);
    const response = await GET(new NextRequest("http://localhost/api/chapters/local-chapter/seating"),
      { params: Promise.resolve({ chapterId: "local-chapter" }) });
    expect(response.status).toBe(200);
    const data = await response.json();
    for (const displayed of [data.draft, data.published]) {
      expect(displayed.assignments[0]).toMatchObject({ seatNumber: 1, member: null });
      expect(displayed.assignments[1].member).toMatchObject({ id: "inactive", firstName: "Historical" });
      expect(displayed.assignments[2].member).toMatchObject({ id: "active" });
    }
    expect(draft.assignments[0].memberId).toBe("removed");
    expect(draft.assignments[0].member?.firstName).toBe("Removed");
    expect(published.assignments[0].memberId).toBe("removed");
    expect(data.deckImpact.droppedSeats).toContainEqual({ seatNumber: 1, memberId: "removed" });
  });
  it("displays the retained holder after Undo clears the flag", async () => {
    const published = order("PUBLISHED");
    published.assignments[0].member = { ...published.assignments[0].member!, removedByAdminAt: null };
    db.seatingOrder.findFirst.mockImplementation(async ({ where }) => where.status === "DRAFT" ? null : published);
    const response = await GET(new NextRequest("http://localhost/api/chapters/local-chapter/seating"),
      { params: Promise.resolve({ chapterId: "local-chapter" }) });
    expect((await response.json()).published.assignments[0].member).toMatchObject({ id: "removed" });
  });
  it("lets the real seat editor assign an active member to the hidden removed position", async () => {
    const published = order("PUBLISHED");
    db.seatingOrder.findFirst.mockImplementation(async ({ where }) => where.status === "DRAFT" ? null : published);
    const response = await GET(new NextRequest("http://localhost/api/chapters/local-chapter/seating"),
      { params: Promise.resolve({ chapterId: "local-chapter" }) });
    const displayed = (await response.json()).published;
    const next = applyAssign(displayed.assignments, 1, "active", [{ id: "active", firstName: "Active", lastName: "Fixture" }]);
    expect(next.find(a => a.seatNumber === 1)?.member?.id).toBe("active");
    expect(next.find(a => a.seatNumber === 3)?.member).toBeNull();
    expect(published.assignments[0].memberId).toBe("removed");
  });
});
