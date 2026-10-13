/** Completed years only; unknown and members under one year show nothing. */
export function formatMembershipTenure(months: number | null | undefined): string {
  if (months == null || !Number.isFinite(months) || months < 12) return "";
  const years = Math.floor(months / 12);
  return `${years} ${years === 1 ? "Year" : "Years"} In BNI`;
}
