/**
 * Map MonthlyScore.colorStatus → hex color for the main-photo ring on
 * Weekly Presentation and Referrals & Testimonials slides.
 */
const COLOR_STATUS_HEX = {
  GREEN: "#4caf50",
  AMBER: "#ff9800",
  RED: "#f44336",
  GREY: "#9e9e9e",
};

export function colorStatusToHex(colorStatus) {
  if (!colorStatus) return null;
  return COLOR_STATUS_HEX[colorStatus] ?? null;
}

const MONTH_NAME_TO_INDEX = {
  january: 0, february: 1, march: 2, april: 3, may: 4, june: 5,
  july: 6, august: 7, september: 8, october: 9, november: 10, december: 11,
};

/**
 * Parse a meetingDate string into a Date. Supports:
 *  - "20 April 2026"
 *  - "20 - April - 2026"
 *  - ISO "2026-04-20"
 * Returns null when unparseable.
 */
function parseMeetingDate(meetingDate) {
  if (!meetingDate || typeof meetingDate !== "string") return null;
  const trimmed = meetingDate.trim();

  // ISO first: YYYY-MM-DD
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]) - 1;
    const d = Number(isoMatch[3]);
    if (y > 0 && m >= 0 && m < 12 && d > 0) return new Date(Date.UTC(y, m, d));
  }

  // "20 April 2026" or "20 - April - 2026" — extract day, month name, year
  const cleaned = trimmed.replace(/\s*-\s*/g, " ").replace(/\s+/g, " ");
  const parts = cleaned.split(" ");
  if (parts.length >= 3) {
    const day = Number(parts[0]);
    const monthIdx = MONTH_NAME_TO_INDEX[parts[1].toLowerCase()];
    const year = Number(parts[2]);
    if (Number.isFinite(day) && Number.isFinite(year) && monthIdx !== undefined) {
      return new Date(Date.UTC(year, monthIdx, day));
    }
  }

  return null;
}

/**
 * Compute YYYY-MM key for (meetingDate - 1 month). Handles year rollover
 * (January → December of prior year). Falls back to referenceNow - 1 month
 * when meetingDate is absent or unparseable.
 *
 * @param {string | undefined | null} meetingDate
 * @param {Date} [referenceNow]
 * @returns {string} "YYYY-MM"
 */
export function prevMonthKeyFromMeetingDate(meetingDate, referenceNow = new Date()) {
  const parsed = parseMeetingDate(meetingDate);
  const base = parsed ?? referenceNow;
  const d = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() - 1, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
