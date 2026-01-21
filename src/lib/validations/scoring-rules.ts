import { z } from "zod";
import { TRAFFIC_LIGHT_COLORS } from "@/lib/constants/colors";

// Threshold schema for individual scoring tiers
export const thresholdSchema = z.object({
  minValue: z.number(),
  maxValue: z.number().nullable(),
  score: z.number().min(0),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Must be a valid hex color"),
});

export type Threshold = z.infer<typeof thresholdSchema>;

// Schema for a single metric rule
export const scoringRuleSchema = z.object({
  metricName: z.enum([
    "attendance",
    "one_to_one",
    "ceu",
    "referral",
    "tyfcb",
    "visitor",
    "sponsor",
  ]),
  thresholds: z.array(thresholdSchema).min(1),
  maxScore: z.number().min(0),
  measurementPeriod: z.enum(["weekly", "rolling_6_months"]),
  isActive: z.boolean().default(true),
});

export type ScoringRuleInput = z.infer<typeof scoringRuleSchema>;

// Schema for total score color thresholds
export const totalScoreThresholdSchema = z.object({
  minValue: z.number(),
  maxValue: z.number().nullable(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Must be a valid hex color"),
  label: z.enum(["green", "amber", "red", "grey"]),
});

export type TotalScoreThreshold = z.infer<typeof totalScoreThresholdSchema>;

// Schema for updating all scoring rules at once
export const updateScoringRulesSchema = z.object({
  rules: z.array(scoringRuleSchema),
  totalScoreThresholds: z.array(totalScoreThresholdSchema).optional(),
});

export type UpdateScoringRulesInput = z.infer<typeof updateScoringRulesSchema>;

// Default scoring rules configuration
// Colors: Green (#4caf50), Amber (#ff9800), Red (#f44336)
export const DEFAULT_SCORING_RULES: Record<string, Omit<ScoringRuleInput, "metricName">> = {
  attendance: {
    maxScore: 10,
    measurementPeriod: "weekly",
    thresholds: [
      { minValue: 96, maxValue: null, score: 10, color: TRAFFIC_LIGHT_COLORS.GREEN },
      { minValue: 88, maxValue: 96, score: 5, color: TRAFFIC_LIGHT_COLORS.AMBER },
      { minValue: 0, maxValue: 88, score: 0, color: TRAFFIC_LIGHT_COLORS.GREY },
    ],
    isActive: true,
  },
  one_to_one: {
    maxScore: 20,
    measurementPeriod: "weekly",
    thresholds: [
      { minValue: 1.0, maxValue: null, score: 20, color: TRAFFIC_LIGHT_COLORS.GREEN },
      { minValue: 0.75, maxValue: 1.0, score: 15, color: TRAFFIC_LIGHT_COLORS.AMBER },
      { minValue: 0.5, maxValue: 0.75, score: 10, color: TRAFFIC_LIGHT_COLORS.AMBER },
      { minValue: 0.25, maxValue: 0.5, score: 5, color: TRAFFIC_LIGHT_COLORS.RED },
      { minValue: 0, maxValue: 0.25, score: 0, color: TRAFFIC_LIGHT_COLORS.GREY },
    ],
    isActive: true,
  },
  ceu: {
    maxScore: 10,
    measurementPeriod: "weekly",
    thresholds: [
      { minValue: 0.5, maxValue: null, score: 10, color: TRAFFIC_LIGHT_COLORS.GREEN },
      { minValue: 0.001, maxValue: 0.5, score: 5, color: TRAFFIC_LIGHT_COLORS.AMBER },
      { minValue: 0, maxValue: 0.001, score: 0, color: TRAFFIC_LIGHT_COLORS.GREY },
    ],
    isActive: true,
  },
  referral: {
    maxScore: 25,
    measurementPeriod: "weekly",
    thresholds: [
      { minValue: 1.25, maxValue: null, score: 25, color: TRAFFIC_LIGHT_COLORS.GREEN },
      { minValue: 1.0, maxValue: 1.25, score: 20, color: TRAFFIC_LIGHT_COLORS.GREEN },
      { minValue: 0.75, maxValue: 1.0, score: 15, color: TRAFFIC_LIGHT_COLORS.AMBER },
      { minValue: 0.5, maxValue: 0.75, score: 10, color: TRAFFIC_LIGHT_COLORS.AMBER },
      { minValue: 0.25, maxValue: 0.5, score: 5, color: TRAFFIC_LIGHT_COLORS.RED },
      { minValue: 0, maxValue: 0.25, score: 0, color: TRAFFIC_LIGHT_COLORS.GREY },
    ],
    isActive: true,
  },
  tyfcb: {
    maxScore: 5,
    measurementPeriod: "rolling_6_months",
    thresholds: [
      { minValue: 30, maxValue: null, score: 5, color: TRAFFIC_LIGHT_COLORS.GREEN },
      { minValue: 15, maxValue: 30, score: 4, color: TRAFFIC_LIGHT_COLORS.GREEN },
      { minValue: 5, maxValue: 15, score: 3, color: TRAFFIC_LIGHT_COLORS.AMBER },
      { minValue: 2, maxValue: 5, score: 2, color: TRAFFIC_LIGHT_COLORS.AMBER },
      { minValue: 0.001, maxValue: 2, score: 1, color: TRAFFIC_LIGHT_COLORS.RED },
      { minValue: 0, maxValue: 0.001, score: 0, color: TRAFFIC_LIGHT_COLORS.GREY },
    ],
    isActive: true,
  },
  visitor: {
    maxScore: 25,
    measurementPeriod: "rolling_6_months",
    thresholds: [
      { minValue: 5, maxValue: null, score: 25, color: TRAFFIC_LIGHT_COLORS.GREEN },
      { minValue: 4, maxValue: 5, score: 20, color: TRAFFIC_LIGHT_COLORS.GREEN },
      { minValue: 3, maxValue: 4, score: 15, color: TRAFFIC_LIGHT_COLORS.AMBER },
      { minValue: 2, maxValue: 3, score: 10, color: TRAFFIC_LIGHT_COLORS.AMBER },
      { minValue: 1, maxValue: 2, score: 5, color: TRAFFIC_LIGHT_COLORS.RED },
      { minValue: 0, maxValue: 1, score: 0, color: TRAFFIC_LIGHT_COLORS.GREY },
    ],
    isActive: true,
  },
  sponsor: {
    maxScore: 5,
    measurementPeriod: "rolling_6_months",
    thresholds: [
      { minValue: 1, maxValue: null, score: 5, color: TRAFFIC_LIGHT_COLORS.GREEN },
      { minValue: 0, maxValue: 1, score: 0, color: TRAFFIC_LIGHT_COLORS.GREY },
    ],
    isActive: true,
  },
};

export const DEFAULT_TOTAL_SCORE_THRESHOLDS: TotalScoreThreshold[] = [
  { minValue: 70, maxValue: null, color: TRAFFIC_LIGHT_COLORS.GREEN, label: "green" },
  { minValue: 50, maxValue: 70, color: TRAFFIC_LIGHT_COLORS.AMBER, label: "amber" },
  { minValue: 30, maxValue: 50, color: TRAFFIC_LIGHT_COLORS.RED, label: "red" },
  { minValue: 0, maxValue: 30, color: TRAFFIC_LIGHT_COLORS.GREY, label: "grey" },
];

// Metric names for iteration
export const METRIC_NAMES = [
  "attendance",
  "one_to_one",
  "ceu",
  "referral",
  "tyfcb",
  "visitor",
  "sponsor",
] as const;

export type MetricName = (typeof METRIC_NAMES)[number];

// Metric display info
export const METRIC_INFO: Record<MetricName, { label: string; description: string; category: string }> = {
  attendance: {
    label: "Attendance",
    description: "Percentage of meetings attended",
    category: "Participation",
  },
  one_to_one: {
    label: "1-2-1s",
    description: "One-to-one meetings per week",
    category: "Participation",
  },
  ceu: {
    label: "CEUs",
    description: "Continuing Education Units per week",
    category: "Participation",
  },
  referral: {
    label: "Referrals",
    description: "Referrals given per week",
    category: "Contribution",
  },
  tyfcb: {
    label: "TYFCB",
    description: "Thank You For Closed Business ratio",
    category: "Contribution",
  },
  visitor: {
    label: "Visitors",
    description: "Visitors invited (6-month rolling)",
    category: "Contribution",
  },
  sponsor: {
    label: "Sponsors",
    description: "New members sponsored (6-month rolling)",
    category: "Contribution",
  },
};
