import { describe, it, expect } from "vitest";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

describe("Chapter active layout fields", () => {
  it("stores and resolves activeMasterLayoutId + activeLayoutSnapshot", async () => {
    const chapter = await prisma.chapter.create({
      data: { name: "Test Chapter A", slug: `test-chapter-a-${Date.now()}`, meetingDay: "WEDNESDAY" },
    });
    const layout = await prisma.masterLayout.create({
      data: {
        chapterId: chapter.id,
        name: "Test Layout",
        document: { version: 1, size: { w: 13.333, h: 7.5, unit: "in" }, background: { type: "color", value: "#000000" }, elements: [], slots: [] },
      },
    });
    const snapshot = { version: 1, background: { type: "color", value: "#000000" }, elements: [] };
    const updated = await prisma.chapter.update({
      where: { id: chapter.id },
      data: { activeMasterLayoutId: layout.id, activeLayoutSnapshot: snapshot, activeLayoutAppliedAt: new Date() },
    });
    expect(updated.activeMasterLayoutId).toBe(layout.id);
    expect(updated.activeLayoutSnapshot).toEqual(snapshot);
    expect(updated.activeLayoutAppliedAt).not.toBeNull();

    await prisma.chapter.delete({ where: { id: chapter.id } });
  });
});
