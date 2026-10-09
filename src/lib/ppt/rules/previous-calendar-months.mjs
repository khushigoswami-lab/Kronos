/**
 * Return the exact calendar window before a period, newest month first.
 * Data availability must never change this window.
 * @param {string} currentMonth YYYY-MM
 * @param {number} count Integer number of prior months
 * @returns {string[]}
 */
export function previousCalendarMonths(currentMonth, count) {
  if (typeof currentMonth !== "string" || currentMonth.length !== 7 || !/^\d{4}-(0[1-9]|1[0-2])$/.test(currentMonth)) {
    throw new Error("Invalid month: expected YYYY-MM");
  }
  if (!Number.isSafeInteger(count)) {
    throw new RangeError("Invalid month count: expected an integer");
  }
  if (count <= 0) return [];

  let [year, month] = currentMonth.split("-").map(Number);
  const months = [];
  for (let index = 0; index < count; index += 1) {
    month -= 1;
    if (month === 0) {
      month = 12;
      year -= 1;
    }
    months.push(`${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}`);
  }
  return months;
}
