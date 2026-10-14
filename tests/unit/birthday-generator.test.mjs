/**
 * TDD tests for the birthday announcement generator.
 * Tests pure window logic + pagination + card format.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  generateBirthdaySlides,
  nextMeetingDay,
  birthdayInWindow,
  formatDobDdMmm,
} from "../../src/lib/ppt/generators/birthdays.mjs";

// ── Helper: build a mock prisma that returns fixed chapter + members ─────────
function makePrisma({ meetingDay = "WEDNESDAY", members = [] } = {}) {
  return {
    chapter: {
      findUnique: async () => ({ meetingDay }),
    },
    member: {
      findMany: async () => members,
    },
  };
}

// ── Helper: build a member with a DOB ────────────────────────────────────────
function makeMember(firstName, lastName, dobIso, crop = {}) {
  return {
    id: `${firstName}-${lastName}`,
    firstName,
    lastName,
    status: "ACTIVE",
    profile: {
      dateOfBirth: dobIso ? new Date(dobIso) : null,
      memberPhotoUrl: crop.memberPhotoUrl ?? null,
      photoCropX: crop.photoCropX ?? null,
      photoCropY: crop.photoCropY ?? null,
      photoCropZoom: crop.photoCropZoom ?? null,
    },
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. 0 qualifying members → returns null
// ─────────────────────────────────────────────────────────────────────────────
test("0 qualifying members → returns null", async () => {
  // anchorDate = 2026-05-06 (Wednesday), window = Thu 05-07 to Wed 05-13
  const prisma = makePrisma({
    members: [
      makeMember("Alice", "Smith", "1990-05-06"), // anchor day — EXCLUDED
      makeMember("Bob", "Jones", "1990-05-14"),   // day after window — EXCLUDED
      makeMember("Carol", "Lee", null),            // no DOB — EXCLUDED
    ],
  });
  const result = await generateBirthdaySlides({
    chapterId: "c1",
    anchorDate: "2026-05-06",
    prisma,
  });
  assert.equal(result, null);
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. 5 qualifying → returns 1 page with 5 cards, title = "Birthday Announcement"
// ─────────────────────────────────────────────────────────────────────────────
test("5 qualifying → 1 page, 5 cards, title=Birthday Announcement", async () => {
  const prisma = makePrisma({
    members: [
      makeMember("M1", "A", "1990-05-07"),
      makeMember("M2", "B", "1991-05-08"),
      makeMember("M3", "C", "1992-05-09"),
      makeMember("M4", "D", "1993-05-10"),
      makeMember("M5", "E", "1994-05-13"), // Wed 05-13 — INCLUDED
    ],
  });
  const result = await generateBirthdaySlides({
    chapterId: "c1",
    anchorDate: "2026-05-06",
    prisma,
  });
  assert.ok(result, "should return pages");
  assert.equal(result.length, 1, "should return 1 page");
  assert.equal(result[0].title, "Birthday Announcement");
  assert.equal(result[0].people.length, 5);
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. 12 qualifying → returns 2 pages (8 + 4)
// ─────────────────────────────────────────────────────────────────────────────
test("12 qualifying → 2 pages (8 + 4)", async () => {
  const members = Array.from({ length: 12 }, (_, i) =>
    makeMember(`M${i}`, "X", `1990-05-0${7 + (i % 7)}`)
  );
  const prisma = makePrisma({ members });
  const result = await generateBirthdaySlides({
    chapterId: "c1",
    anchorDate: "2026-05-06",
    prisma,
  });
  assert.ok(result, "should return pages");
  assert.equal(result.length, 2, "should return 2 pages");
  assert.equal(result[0].people.length, 8);
  assert.equal(result[1].people.length, 4);
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. Window: generate Wed 2026-05-06 → Thu 05-07 through Wed 05-13
// ─────────────────────────────────────────────────────────────────────────────
test("generate Wed 2026-05-06: anchor excluded, Thu included, Wed 05-13 included, Thu 05-14 excluded", async () => {
  const prisma = makePrisma({
    members: [
      makeMember("AnchorDay", "X", "1990-05-06"),   // anchor — EXCLUDED
      makeMember("ThursdayOK", "X", "1990-05-07"),  // +1 — INCLUDED
      makeMember("WedOK", "X", "1990-05-13"),        // next Wed — INCLUDED
      makeMember("ThurNextOut", "X", "1990-05-14"), // +1 after end — EXCLUDED
    ],
  });

  const result = await generateBirthdaySlides({
    chapterId: "c1",
    anchorDate: "2026-05-06",
    prisma,
  });

  const names = result ? result.flatMap(p => p.people.map(c => c.name)) : [];
  assert.ok(names.includes("ThursdayOK X"), `Expected ThursdayOK X in ${JSON.stringify(names)}`);
  assert.ok(names.includes("WedOK X"), `Expected WedOK X in ${JSON.stringify(names)}`);
  assert.ok(!names.includes("AnchorDay X"), `Should exclude anchor day: ${JSON.stringify(names)}`);
  assert.ok(!names.includes("ThurNextOut X"), `Should exclude day after window: ${JSON.stringify(names)}`);
});

// ─────────────────────────────────────────────────────────────────────────────
// 5. Generate Mon 2026-05-04 → window Tue 05-05 through Wed 05-06
// ─────────────────────────────────────────────────────────────────────────────
test("generate Mon 2026-05-04: Tue included, Wed included, Mon anchor excluded, Thu excluded", async () => {
  const prisma = makePrisma({
    members: [
      makeMember("MonAnchor", "X", "1990-05-04"),  // anchor Mon — EXCLUDED
      makeMember("TueStar", "X", "1990-05-05"),    // Tue — INCLUDED
      makeMember("WedStar", "X", "1990-05-06"),    // Wed (next meeting) — INCLUDED
      makeMember("ThuOut", "X", "1990-05-07"),     // Thu after window — EXCLUDED
    ],
  });

  const result = await generateBirthdaySlides({
    chapterId: "c1",
    anchorDate: "2026-05-04",
    prisma,
  });

  const names = result ? result.flatMap(p => p.people.map(c => c.name)) : [];
  assert.ok(names.includes("TueStar X"), `Expected TueStar X in ${JSON.stringify(names)}`);
  assert.ok(names.includes("WedStar X"), `Expected WedStar X in ${JSON.stringify(names)}`);
  assert.ok(!names.includes("MonAnchor X"), `Should exclude anchor: ${JSON.stringify(names)}`);
  assert.ok(!names.includes("ThuOut X"), `Should exclude post-window: ${JSON.stringify(names)}`);
});

// ─────────────────────────────────────────────────────────────────────────────
// 6. dd-MMM format: dateOfBirth = 1990-05-12 → role = "12-May"
// ─────────────────────────────────────────────────────────────────────────────
test("dateOfBirth 1990-05-12 → role = '12-May'", async () => {
  const prisma = makePrisma({
    members: [
      makeMember("Ravi", "Patel", "1990-05-12"),
    ],
  });

  const result = await generateBirthdaySlides({
    chapterId: "c1",
    anchorDate: "2026-05-06",
    prisma,
  });

  assert.ok(result, "should return pages");
  const card = result[0].people[0];
  assert.equal(card.role, "12-May", `Expected '12-May', got '${card.role}'`);
});

test("birthday date also travels as assignment, and pages select ROLE_TITLE for paired masters", async () => {
  const prisma = makePrisma({
    members: [makeMember("Ravi", "Patel", "1990-05-12")],
  });

  const result = await generateBirthdaySlides({
    chapterId: "c1",
    anchorDate: "2026-05-06",
    prisma,
  });

  assert.ok(result, "should return pages");
  assert.equal(result[0].roleDisplayMode, "ROLE_TITLE");
  const card = result[0].people[0];
  assert.equal(card.assignment, "12-May");
  // The legacy master-less builder still reads `role`.
  assert.equal(card.role, "12-May");
});

// ─────────────────────────────────────────────────────────────────────────────
// 7. nextMeetingDay helper: given Wednesday (3), next day after Mon = Wed
// ─────────────────────────────────────────────────────────────────────────────
test("nextMeetingDay: after Mon 2026-05-04 → Wed 2026-05-06", () => {
  const anchor = new Date("2026-05-04T00:00:00Z");
  const next = nextMeetingDay(anchor, 3); // 3 = Wednesday
  assert.equal(next.getDay(), 3, "Should be Wednesday");
  assert.equal(next.getDate(), 6, "Should be the 6th");
});

// ─────────────────────────────────────────────────────────────────────────────
// 8. nextMeetingDay: anchor IS a Wednesday → returns NEXT Wednesday
// ─────────────────────────────────────────────────────────────────────────────
test("nextMeetingDay: anchor is Wed → returns next Wed (7 days later)", () => {
  const anchor = new Date("2026-05-06T00:00:00Z"); // Wednesday
  const next = nextMeetingDay(anchor, 3);
  assert.equal(next.getDay(), 3, "Should be Wednesday");
  assert.equal(next.getDate(), 13, "Should be May 13");
});

// ─────────────────────────────────────────────────────────────────────────────
// 9. formatDobDdMmm
// ─────────────────────────────────────────────────────────────────────────────
test("formatDobDdMmm: Jan 01 → '01-Jan'", () => {
  const dob = new Date("1990-01-01T00:00:00Z");
  assert.equal(formatDobDdMmm(dob), "01-Jan");
});

test("formatDobDdMmm: Dec 25 → '25-Dec'", () => {
  const dob = new Date("1985-12-25T00:00:00Z");
  assert.equal(formatDobDdMmm(dob), "25-Dec");
});

// ─────────────────────────────────────────────────────────────────────────────
// 10. K2.3: member with photo crop coordinates passes them to the birthday card
// ─────────────────────────────────────────────────────────────────────────────
test("K2.3: birthday card includes member photo crop coordinates (SC1, SC2)", async () => {
  const prisma = makePrisma({
    members: [
      makeMember("Cropped", "Member", "1992-05-08", {
        memberPhotoUrl: "https://example.com/photo.jpg",
        photoCropX: 0.45,
        photoCropY: 0.35,
        photoCropZoom: 1.5,
      }),
      makeMember("Default", "Member", "1994-05-09"),
    ],
  });

  const result = await generateBirthdaySlides({
    chapterId: "c1",
    anchorDate: "2026-05-06",
    prisma,
  });

  assert.ok(result, "should return slides");
  const people = result[0].people;
  assert.equal(people.length, 2);

  const cropped = people.find((p) => p.name === "Cropped Member");
  assert.ok(cropped, "Cropped Member should be in card list");
  assert.equal(cropped.photo, "https://example.com/photo.jpg");
  assert.equal(cropped.photo_crop_x, 0.45);
  assert.equal(cropped.photo_crop_y, 0.35);
  assert.equal(cropped.photo_crop_zoom, 1.5);

  const def = people.find((p) => p.name === "Default Member");
  assert.ok(def, "Default Member should be in card list");
  assert.equal(def.photo_crop_x, null);
  assert.equal(def.photo_crop_y, null);
  assert.equal(def.photo_crop_zoom, null);
});

