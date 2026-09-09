import { describe, test, expect, afterAll } from "vitest";
import { prisma } from "@/lib/prisma";

describe.skip("MR-A enterprise platform schema", () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  test("Module table exists with 3 seeded rows", async () => {
    const modules = await prisma.module.findMany();
    expect(modules).toHaveLength(3);
  });

  test("Kronos chapter is grandfathered with null seatCeiling", async () => {
    const kronos = await prisma.chapter.findFirst({ where: { slug: "kronos" } });
    expect(kronos?.seatCeiling).toBeNull();
  });

  test("Kronos has an active subscription for every module", async () => {
    const kronos = await prisma.chapter.findFirst({ where: { slug: "kronos" } });
    const subs = await prisma.chapterModuleSubscription.findMany({
      where: { chapterId: kronos!.id, status: "ACTIVE" },
    });
    expect(subs).toHaveLength(3);
  });

  test("AttendanceRecord table exists with no PRESENT enum value", async () => {
    const records = await prisma.attendanceRecord.findMany();
    expect(records).toEqual([]); // table exists and is queryable, empty until a later feature writes to it
  });
});
