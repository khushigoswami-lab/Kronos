/**
 * Built-in ₹1 checkout codes (dev / fallback when no DB Voucher row exists).
 * Always one-use per chapter.
 */
export const ONE_RUPEE_VOUCHERS = new Set([
  "TEST1RS",
  "1RS",
  "ONE",
  "VOUCHER1",
  "TEST1",
  "ONEINR",
]);

/**
 * Built-in ₹1 checkout codes that include Presentation Suite (ppt) as well
 * as Traffic Lights (demo chapter / Presentation ₹1 trial).
 */
export const ONE_RUPEE_PPT_VOUCHERS = new Set([
  "DEMO1RS",
  "PPT1RS",
  "1RSPPT",
  "TESTPPT1RS",
  "PRESENTATION1RS",
]);

export const ALL_ONE_RUPEE_VOUCHERS = new Set([
  ...ONE_RUPEE_VOUCHERS,
  ...ONE_RUPEE_PPT_VOUCHERS,
]);

