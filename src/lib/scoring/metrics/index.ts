// Legacy single-month metric calculators (kept for backward compatibility)
export {
  calculateAttendanceScore,
  type AttendanceInput,
  type AttendanceScore,
} from "./attendance";

export {
  calculateOneToOneScore,
  type OneToOneInput,
  type OneToOneScore,
} from "./oneToOne";

export {
  calculateCEUScore,
  type CEUInput,
  type CEUScore,
} from "./ceu";

export {
  calculateReferralScore,
  type ReferralInput,
  type ReferralScore,
} from "./referral";

export {
  calculateTYFCBScore,
  type TYFCBInput,
  type TYFCBScore,
} from "./tyfcb";

export {
  calculateVisitorScore,
  type VisitorInput,
  type VisitorScore,
} from "./visitor";

export {
  calculateSponsorScore,
  type SponsorInput,
  type SponsorScore,
} from "./sponsor";

// Unified rolling 6-month metric calculator
export {
  calculateRollingMetricScore,
  calculateRollingDenominator,
  calculateRollingNumerator,
  getMetricMode,
  getMetricOutputType,
  type MetricType,
} from "./rolling-calculator";
