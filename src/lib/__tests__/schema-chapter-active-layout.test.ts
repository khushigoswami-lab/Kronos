import { afterAll, afterEach, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";

const fixtureUrl = process.env.ACTIVE_LAYOUT_TEST_DATABASE_URL;

function ownedLoopbackFixture(url: string): string {
  const address = new URL(url);
  if (address.protocol !== "postgresql:" || address.hostname !== "127.0.0.1" || address.pathname !== "/attempt_fixture") {
    throw new Error("ACTIVE_LAYOUT_TEST_DATABASE_URL must be the owned loopback attempt_fixture database");
  }
  if (process.env.DATABASE_URL !== url) {
    throw new Error("DATABASE_URL must exactly match ACTIVE_LAYOUT_TEST_DATABASE_URL for this fixture");
  }
  return address.toString();
}

const prisma = fixtureUrl
  ? new PrismaClient({ datasources: { db: { url: ownedLoopbackFixture(fixtureUrl) } } })
  : null;
const createdChapterIds = new Set<string>();

describe.skipIf(!fixtureUrl)("Chapter active layout fields on owned PostgreSQL", () => {
  afterEach(async () => {
    for (const chapterId of createdChapterIds) {
      // This test owns every recorded UUID. Deleting the chapter cascades its
      // MasterLayout; no prefix or broad fixture cleanup can touch other data.
      await prisma!.chapter.delete({ where: { id: chapterId } }).catch(() => undefined);
    }
    createdChapterIds.clear();
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it("stores and resolves activeMasterLayoutId, snapshot, and applied timestamp", async () => {
    const marker = randomUUID();
    const chapter = await prisma!.chapter.create({
      data: {
        id: `active-layout-chapter-${marker}`,
        name: `Active layout fixture ${marker}`,
        slug: `active-layout-${marker}`,
        meetingDay: "WEDNESDAY",
      },
    });
    createdChapterIds.add(chapter.id);

    const layout = await prisma!.masterLayout.create({
      data: {
        chapterId: chapter.id,
        name: `Active layout fixture ${marker}`,
        document: {
          version: 1,
          size: { w: 13.333, h: 7.5, unit: "in" },
          background: { type: "color", value: "#000000" },
          elements: [],
          slots: [],
        },
      },
    });
    const snapshot = { version: 1, background: { type: "color", value: "#000000" }, elements: [] };
    const updated = await prisma!.chapter.update({
      where: { id: chapter.id },
      data: { activeMasterLayoutId: layout.id, activeLayoutSnapshot: snapshot, activeLayoutAppliedAt: new Date() },
    });

    expect(updated.activeMasterLayoutId).toBe(layout.id);
    expect(updated.activeLayoutSnapshot).toEqual(snapshot);
    expect(updated.activeLayoutAppliedAt).not.toBeNull();
  });
});
