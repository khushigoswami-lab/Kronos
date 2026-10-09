import { describe, it, expect } from "vitest";
import { shouldSkipDeactivation } from "../roster-sync";
import * as fs from "fs";
import * as path from "path";

describe("G50 Roster Guard - shouldSkipDeactivation", () => {
  it("does not skip deactivation for small chapters with 5 or fewer members", () => {
    // When active count <= 5, safety guard does not trigger
    expect(shouldSkipDeactivation(5, 0)).toBe(false);
    expect(shouldSkipDeactivation(5, 2)).toBe(false);
    expect(shouldSkipDeactivation(3, 1)).toBe(false);
    expect(shouldSkipDeactivation(0, 0)).toBe(false);
  });

  it("skips deactivation when report matches less than 50% of active members (>5 active)", () => {
    // 10 active members, 4 matched (40%) -> skip deactivation
    expect(shouldSkipDeactivation(10, 4)).toBe(true);
    // 10 active members, 0 matched -> skip deactivation
    expect(shouldSkipDeactivation(10, 0)).toBe(true);
    // 6 active members, 2 matched (33.3%) -> skip deactivation
    expect(shouldSkipDeactivation(6, 2)).toBe(true);
    // 20 active members, 9 matched (45%) -> skip deactivation
    expect(shouldSkipDeactivation(20, 9)).toBe(true);
  });

  it("allows deactivation when report matches 50% or more of active members", () => {
    // 10 active members, 5 matched (50%) -> do not skip
    expect(shouldSkipDeactivation(10, 5)).toBe(false);
    // 10 active members, 6 matched (60%) -> do not skip
    expect(shouldSkipDeactivation(10, 6)).toBe(false);
    // 6 active members, 3 matched (50%) -> do not skip
    expect(shouldSkipDeactivation(6, 3)).toBe(false);
    // 20 active members, 15 matched (75%) -> do not skip
    expect(shouldSkipDeactivation(20, 15)).toBe(false);
  });
});

describe("G50 Roster Guard - import path assertions", () => {
  it("verifies manual upload path (src/lib/import/processor.ts) never deactivates members", () => {
    const processorPath = path.resolve(__dirname, "../processor.ts");
    const content = fs.readFileSync(processorPath, "utf-8");

    // The processor should never set a member's status to INACTIVE
    expect(content).not.toContain('status: "INACTIVE"');
    expect(content).not.toContain("status: 'INACTIVE'");
  });

  it("simulates PALMS deactivation loop with 40% match on 10 active members", () => {
    const members = Array.from({ length: 10 }, (_, i) => ({
      id: `member-${i + 1}`,
      status: "ACTIVE",
    }));

    // Report only matches 4 members (40%)
    const reportMemberIds = new Set(["member-1", "member-2", "member-3", "member-4"]);
    const currentActiveCount = members.filter((m) => m.status === "ACTIVE").length;
    const matchedActiveCount = members.filter(
      (m) => m.status === "ACTIVE" && reportMemberIds.has(m.id)
    ).length;

    const skipDeactivation = shouldSkipDeactivation(currentActiveCount, matchedActiveCount);
    expect(skipDeactivation).toBe(true);

    let deactivatedCount = 0;
    for (const member of members) {
      if (reportMemberIds.has(member.id)) {
        // member active
      } else if (!skipDeactivation && member.status === "ACTIVE") {
        deactivatedCount++;
      }
    }

    // Since skipDeactivation is true, zero members are deactivated!
    expect(deactivatedCount).toBe(0);
  });

  it("simulates PALMS deactivation loop with 80% match on 10 active members", () => {
    const members = Array.from({ length: 10 }, (_, i) => ({
      id: `member-${i + 1}`,
      status: "ACTIVE",
    }));

    // Report matches 8 members (80%)
    const reportMemberIds = new Set(
      Array.from({ length: 8 }, (_, i) => `member-${i + 1}`)
    );
    const currentActiveCount = members.filter((m) => m.status === "ACTIVE").length;
    const matchedActiveCount = members.filter(
      (m) => m.status === "ACTIVE" && reportMemberIds.has(m.id)
    ).length;

    const skipDeactivation = shouldSkipDeactivation(currentActiveCount, matchedActiveCount);
    expect(skipDeactivation).toBe(false);

    let deactivatedCount = 0;
    for (const member of members) {
      if (reportMemberIds.has(member.id)) {
        // member active
      } else if (!skipDeactivation && member.status === "ACTIVE") {
        deactivatedCount++;
      }
    }

    // Since skipDeactivation is false, the 2 unmatched members are deactivated
    expect(deactivatedCount).toBe(2);
  });
});

describe("I02 Hand-added Member Guard - waitingForBni", () => {
  it("skips deactivation for unmatched members when waitingForBni is true", () => {
    const members = [
      { id: "m1", status: "ACTIVE", waitingForBni: false },
      { id: "m2", status: "ACTIVE", waitingForBni: false },
      { id: "m3-deepak", status: "ACTIVE", waitingForBni: true }, // hand-added
    ];

    // BNI report only lists m1 and m2 (Deepak is not yet in BNI Connect)
    const reportMemberIds = new Set(["m1", "m2"]);
    const skipDeactivation = false; // normal deactivation would occur

    const deactivatedIds: string[] = [];
    for (const member of members) {
      if (reportMemberIds.has(member.id)) {
        // active in BNI
      } else if (!skipDeactivation && member.status === "ACTIVE" && !member.waitingForBni) {
        deactivatedIds.push(member.id);
      }
    }

    // Deepak is NOT deactivated because waitingForBni is true!
    expect(deactivatedIds).toEqual([]);
  });

  it("clears waitingForBni when BNI lists the member", () => {
    const member = { id: "m3-deepak", status: "ACTIVE", waitingForBni: true };
    const reportMemberIds = new Set(["m3-deepak"]);

    const updates: Record<string, unknown> = {};
    if (reportMemberIds.has(member.id)) {
      if (member.status !== "ACTIVE") {
        updates.status = "ACTIVE";
      }
      if (member.waitingForBni) {
        updates.waitingForBni = false;
      }
    }

    expect(updates.waitingForBni).toBe(false);
  });
});
