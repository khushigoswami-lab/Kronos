/**
 * C20: Birthday Announcement slide generator.
 *
 * Finds active members whose birthday (month+day) falls within the window:
 *   start = generationDate + 1 day (exclusive of generation date itself)
 *   end   = chapter's next meeting day (inclusive)
 *
 * Window logic (Kronos = WEDNESDAY):
 *   - Generate on Wed 2026-05-06 → window Thu 05-07 through Wed 05-13 (7 days)
 *   - Generate on Mon 2026-05-04 → window Tue 05-05 through Wed 05-06 (2 days)
 *
 * Returns an array of page objects (each page ≤ 8 cards) for multi_person render,
 * or null when no birthdays fall in the window.
 *
 * Comparison is month+day only (year-independent — celebrates the birthday
 * regardless of birth year). Handles Feb-29 birthdays by using Feb-28 in
 * non-leap years for window comparison.
 *
 * This module is authored as plain .mjs so node:test can consume it directly
 * without a TypeScript runtime. The prisma client is passed as a parameter
 * so the module can be unit-tested with mocks.
 */

const DAY_INDEX = {
  SUNDAY: 0, MONDAY: 1, TUESDAY: 2, WEDNESDAY: 3,
  THURSDAY: 4, FRIDAY: 5, SATURDAY: 6,
};

/**
 * Returns the NEXT occurrence of meetingDayIndex strictly AFTER anchorDate.
 * @param {Date} anchorDate
 * @param {number} meetingDayIndex  0=Sun … 6=Sat
 * @returns {Date}
 */
function nextMeetingDay(anchorDate, meetingDayIndex) {
  const d = new Date(anchorDate);
  d.setHours(0, 0, 0, 0);
  do { d.setDate(d.getDate() + 1); } while (d.getDay() !== meetingDayIndex);
  return d;
}

/**
 * Check whether a date-of-birth falls on any calendar day in [start, end].
 * Year is ignored — only month and day are compared.
 * Handles Feb-29 birthdays by also matching Feb-28 in non-leap window years.
 *
 * @param {Date} dob        The member's date of birth.
 * @param {Date} start      Window start (inclusive).
 * @param {Date} end        Window end (inclusive).
 * @returns {boolean}
 */
function birthdayInWindow(dob, start, end) {
  const dobMonth = dob.getUTCMonth(); // 0-based
  const dobDay   = dob.getUTCDate();

  // Walk every day in [start, end] and compare month+day
  const cursor = new Date(start);
  cursor.setHours(0, 0, 0, 0);
  const endNorm = new Date(end);
  endNorm.setHours(23, 59, 59, 999);

  while (cursor <= endNorm) {
    const curMonth = cursor.getMonth(); // local
    const curDay   = cursor.getDate();  // local

    if (curMonth === dobMonth && curDay === dobDay) return true;

    // Handle Feb-29 birthday: also match Feb-28 in non-leap years
    if (dobMonth === 1 && dobDay === 29) {
      // Feb-28 in this cursor year as a fallback
      if (curMonth === 1 && curDay === 28) return true;
    }

    cursor.setDate(cursor.getDate() + 1);
  }
  return false;
}

/**
 * Format a date-of-birth as "dd-MMM" (e.g. "12-May").
 * @param {Date} dob
 * @returns {string}
 */
function formatDobDdMmm(dob) {
  const day = String(dob.getUTCDate()).padStart(2, "0");
  const month = dob.toLocaleString("en-US", { month: "short", timeZone: "UTC" });
  return `${day}-${month}`;
}

/**
 * Generate birthday announcement slide data.
 *
 * @param {{ chapterId: string, anchorDate: string | Date, prisma: object }} opts
 * @returns {Promise<Array<{ people: Array, title: string }> | null>}
 *   Array of page objects (one per slide, max 8 people each), or null if none.
 */
export async function generateBirthdaySlides({ chapterId, anchorDate, prisma }) {
  const chapter = await prisma.chapter.findUnique({
    where: { id: chapterId },
    select: { meetingDay: true },
  });

  const meetingDayStr = chapter?.meetingDay ?? "WEDNESDAY";
  const dayIdx = DAY_INDEX[meetingDayStr] ?? 3; // default to Wednesday

  // Window: day AFTER anchor through next meeting day (inclusive)
  const anchor = new Date(anchorDate);
  if (Number.isNaN(anchor.getTime())) return null;
  anchor.setHours(0, 0, 0, 0);

  const start = new Date(anchor);
  start.setDate(start.getDate() + 1); // day after anchor
  start.setHours(0, 0, 0, 0);

  const end = nextMeetingDay(anchor, dayIdx);
  end.setHours(23, 59, 59, 999);

  const members = await prisma.member.findMany({
    where: { chapterId, status: "ACTIVE" },
    include: {
      profile: {
        select: {
          dateOfBirth: true,
          memberPhotoUrl: true,
          photoCropX: true,
          photoCropY: true,
          photoCropZoom: true,
        },
      },
    },
  });

  const matches = members.filter((m) => {
    const dob = m.profile?.dateOfBirth;
    if (!dob) return false;
    return birthdayInWindow(new Date(dob), start, end);
  });

  if (matches.length === 0) return null;

  const cards = matches.map((m) => {
    const dob = new Date(m.profile.dateOfBirth);
    const date = formatDobDdMmm(dob); // e.g. "12-May"
    return {
      name: `${m.firstName} ${m.lastName}`.trim(),
      photo: m.profile?.memberPhotoUrl ?? null,
      photo_crop_x: m.profile?.photoCropX ?? null,
      photo_crop_y: m.profile?.photoCropY ?? null,
      photo_crop_zoom: m.profile?.photoCropZoom ?? null,
      // Paired (atomic card) masters draw `assignment` under ROLE_TITLE;
      // the master-less legacy builder still reads `role`.
      assignment: date,
      role: date,
    };
  });

  const PAGE_SIZE = 8;
  const pages = [];
  for (let i = 0; i < cards.length; i += PAGE_SIZE) {
    pages.push(cards.slice(i, i + PAGE_SIZE));
  }

  // Emit standard multi_person shape: { title, people: [...] }
  // The `people` key matches what build_multi_person_slide() reads from data.
  return pages.map((pageCards) => ({
    title: "Birthday Announcement",
    // The date is the card's only caption; ROLE_TITLE makes paired masters
    // show it (other modes drop the assignment field).
    roleDisplayMode: "ROLE_TITLE",
    people: pageCards,
  }));
}

// Export helpers for unit testing
export { nextMeetingDay, birthdayInWindow, formatDobDdMmm };
