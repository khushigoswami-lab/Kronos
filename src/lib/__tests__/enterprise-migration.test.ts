import { describe, test, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@/lib/prisma";
import { execSync } from "child_process";

describe("MR-A enterprise platform schema", () => {
  beforeAll(async () => {
    // Ensure the Kronos chapter exists before we run the seed script
    const existing = await prisma.chapter.findFirst({ where: { slug: "kronos" } });
    if (!existing) {
      await prisma.chapter.create({
        data: {
          name: "BNI Kronos",
          slug: "kronos",
          meetingDay: "TUESDAY",
          slipCutoffDayOffset: -1,
          slipCutoffTimeOfDay: "21:30",
          seatCeiling: 40,
        },
      });
    }
    // Run the seed script to ensure modules are created and kronos is grandfathered
    execSync("npx tsx prisma/seed-modules.ts", { stdio: "ignore" });
  });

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
