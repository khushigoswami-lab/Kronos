import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockPrisma } = vi.hoisted(() => ({
  mockPrisma: {
    presidentTodo: {
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      findUnique: vi.fn(),
    },
    meetingScript: {
      create: vi.fn(),
      update: vi.fn(),
      findUnique: vi.fn(),
    },
  },
}));

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));

import {
  validateChangeForTarget,
  applyApprovedChange,
  assertTargetInChapter,
} from "../proposal-apply";

const db = mockPrisma as unknown as Parameters<typeof applyApprovedChange>[0];

const CHAPTER_ID = "chapter-1";
const REVIEWER = "u-president";

describe("validateChangeForTarget", () => {
  it("accepts create for PRESIDENT_TODO without a targetId", () => {
    expect(
      validateChangeForTarget("PRESIDENT_TODO", { action: "create", title: "X" }, null),
    ).toEqual({ action: "create", title: "X" });
  });

  it("rejects create with a targetId", () => {
    expect(() =>
      validateChangeForTarget("PRESIDENT_TODO", { action: "create", title: "X" }, "t1"),
    ).toThrow("must not carry a targetId");
  });

  it("rejects update without a targetId", () => {
    expect(() =>
      validateChangeForTarget("PRESIDENT_TODO", { action: "update", title: "X" }, null),
    ).toThrow("requires a targetId");
  });

  it("rejects complete/uncomplete for MEETING_SCRIPT", () => {
    expect(() =>
      validateChangeForTarget("MEETING_SCRIPT", { action: "complete" }, "s1"),
    ).toThrow('Action "complete" is not supported');
  });

  it("rejects meeting-script create without content", () => {
    expect(() =>
      validateChangeForTarget("MEETING_SCRIPT", { action: "create", title: "X" }, null),
    ).toThrow("requires title and content");
  });

  it("accepts meeting-script create with title and content", () => {
    expect(
      validateChangeForTarget(
        "MEETING_SCRIPT",
        { action: "create", title: "X", content: "body" },
        null,
      ),
    ).toEqual({ action: "create", title: "X", content: "body" });
  });
});

describe("applyApprovedChange", () => {
  beforeEach(() => vi.clearAllMocks());

  it("creates a to-do at the end of the list", async () => {
    mockPrisma.presidentTodo.findFirst.mockResolvedValue({ displayOrder: 3 });
    await applyApprovedChange(
      db,
      "PRESIDENT_TODO",
      null,
      { action: "create", title: "New", notes: "n", visibility: "ROLE_HOLDERS" },
      CHAPTER_ID,
      REVIEWER,
    );
    expect(mockPrisma.presidentTodo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          chapterId: CHAPTER_ID,
          title: "New",
          visibility: "ROLE_HOLDERS",
          displayOrder: 4,
        }),
      }),
    );
  });

  it("completes a to-do stamped with the approving user", async () => {
    await applyApprovedChange(
      db,
      "PRESIDENT_TODO",
      "t1",
      { action: "complete" },
      CHAPTER_ID,
      REVIEWER,
    );
    expect(mockPrisma.presidentTodo.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "t1" },
        data: expect.objectContaining({ isCompleted: true, completedBy: REVIEWER }),
      }),
    );
  });

  it("clears completion stamps on uncomplete", async () => {
    await applyApprovedChange(
      db,
      "PRESIDENT_TODO",
      "t1",
      { action: "uncomplete" },
      CHAPTER_ID,
      REVIEWER,
    );
    expect(mockPrisma.presidentTodo.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ isCompleted: false, completedAt: null }),
      }),
    );
  });

  it("creates a meeting script stamped with the approving user", async () => {
    await applyApprovedChange(
      db,
      "MEETING_SCRIPT",
      null,
      { action: "create", title: "S", content: "body" },
      CHAPTER_ID,
      REVIEWER,
    );
    expect(mockPrisma.meetingScript.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          chapterId: CHAPTER_ID,
          title: "S",
          content: "body",
          createdBy: REVIEWER,
        }),
      }),
    );
  });

  it("updates a meeting script", async () => {
    await applyApprovedChange(
      db,
      "MEETING_SCRIPT",
      "s1",
      { action: "update", content: "new body" },
      CHAPTER_ID,
      REVIEWER,
    );
    expect(mockPrisma.meetingScript.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "s1" },
        data: expect.objectContaining({ content: "new body", updatedBy: REVIEWER }),
      }),
    );
  });
});

describe("assertTargetInChapter", () => {
  it("throws when the target belongs to another chapter", async () => {
    mockPrisma.presidentTodo.findUnique.mockResolvedValue({ chapterId: "other" });
    await expect(
      assertTargetInChapter(db, "PRESIDENT_TODO", "t1", CHAPTER_ID),
    ).rejects.toThrow("Target not found in this chapter");
  });

  it("throws when the target does not exist", async () => {
    mockPrisma.presidentTodo.findUnique.mockResolvedValue(null);
    await expect(
      assertTargetInChapter(db, "PRESIDENT_TODO", "t1", CHAPTER_ID),
    ).rejects.toThrow("Target not found in this chapter");
  });

  it("passes when the target belongs to the chapter", async () => {
    mockPrisma.presidentTodo.findUnique.mockResolvedValue({ chapterId: CHAPTER_ID });
    await expect(
      assertTargetInChapter(db, "PRESIDENT_TODO", "t1", CHAPTER_ID),
    ).resolves.toBeUndefined();
  });
});
