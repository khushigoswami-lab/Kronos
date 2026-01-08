# BNI TLR Scoring System

## Definitions

**Meeting Day**: The day of the week when the chapter meets (e.g., Wednesday for Kronos chapter). Configured per chapter in Admin settings.

**Week**: One occurrence of the meeting day. If a chapter meets on Wednesday, then "1 week" = 1 Wednesday.

**Weeks in Period**: The count of meeting days within a date range.
- Example: January 2026 has 5 Wednesdays (Jan 1, 8, 15, 22, 29) = 5 weeks

**Rolling 6 Months**: The current month plus the previous 5 months.
- Example: If current month is January 2026, rolling 6 months = August 2025 to January 2026
- Used for ALL 7 metrics

**Optimistic Denominator**: Total meeting days in the entire 6-month rolling period.
- Used as denominator for: Attendance, One-to-One, CEUs, Referrals
- Counts all meetings in all 6 months (including future meetings in current month)
- Example: 6 months × ~4.3 weeks = ~26 weeks

**Optimistic Numerator** (Attendance only):
- Past 5 months: Actual attendance counts
- Current month: Attended + remaining meetings (assumed)
- Reason: Assumes member will attend all remaining meetings

**Pessimistic Numerator** (One-to-One, CEUs, Referrals):
- Sum of actual activities across all 6 months
- Reason: Can only count what has happened

---

## Color System

| Color | Hex Code | Meaning |
|-------|----------|---------|
| Green | #4caf50 | Excellent / Target Met |
| Amber | #ff9800 | Acceptable / Needs Attention |
| Red | #f44336 | Critical / Below Standard |
| Grey | #9e9e9e | No Data / Insufficient Data |

---

## Overall Score Color

| Total Score (0-100) | Color |
|---------------------|-------|
| >= 70 | Green |
| >= 50 | Amber |
| >= 30 | Red |
| < 30 | Grey |

---

## All 7 Metrics

| # | Metric | Max Points | Data Period | Numerator | Denominator |
|---|--------|------------|-------------|-----------|-------------|
| 1 | Attendance | 10 | Rolling 6 Months | Optimistic | Optimistic |
| 2 | One-to-One Meetings | 20 | Rolling 6 Months | Pessimistic | Optimistic |
| 3 | CEUs | 10 | Rolling 6 Months | Pessimistic | Optimistic |
| 4 | Referrals Given | 25 | Rolling 6 Months | Pessimistic | Optimistic |
| 5 | Visitors Invited | 25 | Rolling 6 Months | Total Count | N/A |
| 6 | Sponsorships | 5 | Rolling 6 Months | Total Count | N/A |
| 7 | TYFCB | 5 | Rolling 6 Months | Total Value | Membership Fee |

**Total Maximum Score: 100 points**

### Unified TLR Metrics

Metrics 1-4 (Attendance, One-to-One, CEU, Referrals) all use:
- **Same Denominator**: Total meetings in 6-month rolling period (optimistic)
- **Same Function**: `calculateRollingMetricScore()` with config-driven behavior

---

## Metric 1: Attendance (Max 10 Points)

### What It Measures
Percentage of chapter meetings attended over a rolling 6-month period, with optimistic projection for remaining meetings in current month.

### Input Data
- 6 months of attendance data (past 5 months + current month)
- Total meetings in the 6-month period (optimistic count)

### Formula
```
# Numerator (optimistic)
past_5_months_attended = sum of actual attendance from months -5 to -1
current_month_projected = current_month_attended + remaining_meetings_in_current_month

numerator = past_5_months_attended + current_month_projected

# Denominator (optimistic)
denominator = total_meetings_in_6_month_period

attendance_rate = (numerator / denominator) × 100
```

### Why This Formula?
- Uses 6-month rolling period for consistent evaluation
- Assumes member will attend ALL remaining meetings in current month (optimistic)
- Past months use actual attendance (what happened)

### Thresholds
| Attendance Rate | Points | Color |
|-----------------|--------|-------|
| >= 96% | 10 | Green |
| >= 88% | 5 | Amber |
| < 88% | 0 | Red |

### Example
**Scenario**: January 2026, chapter meets Wednesday, today is January 6
- Rolling period: Aug 2025 - Jan 2026 (~26 Wednesdays total)
- Past 5 months (Aug-Dec): Attended 20 out of 21 meetings
- Current month (Jan): Attended 1 out of 1 so far, 4 remaining

**Calculation**:
```
numerator = 20 + (1 + 4) = 25
denominator = 26
attendance_rate = (25 / 26) × 100 = 96.15%
```
**Result**: 96.15% = **10 points (Green)**

---

## Metric 2: One-to-One Meetings (Max 20 Points)

### What It Measures
Average number of one-to-one meetings conducted per week over a rolling 6-month period.

### Input Data
- 6 months of one-to-one data
- Total meetings in the 6-month period (optimistic count for denominator)

### Formula
```
# Numerator (pessimistic - actual activities only)
numerator = sum of one-to-ones across all 6 months

# Denominator (optimistic - all meetings in period)
denominator = total_meetings_in_6_month_period

per_week_average = numerator / denominator
```

### Why This Formula?
- Uses 6-month rolling period for consistent evaluation
- Numerator is pessimistic: only counts actual one-to-ones conducted
- Denominator is optimistic: total meetings provides the baseline for comparison

### Thresholds
| Per Week Average | Points | Color |
|------------------|--------|-------|
| >= 1.0 | 20 | Green |
| >= 0.75 | 15 | Amber |
| >= 0.5 | 10 | Amber |
| >= 0.25 | 5 | Red |
| < 0.25 | 0 | Grey |

### Example
**Scenario**: January 2026, chapter meets Wednesday
- Rolling period: Aug 2025 - Jan 2026 (~26 Wednesdays total)
- Total one-to-ones across 6 months: 30

**Calculation**:
```
per_week_average = 30 / 26 = 1.15
```
**Result**: 1.15 per week = **20 points (Green)**

---

## Metric 3: CEUs - Continuing Education Units (Max 10 Points)

### What It Measures
Average number of education credits earned per week over a rolling 6-month period.

### Input Data
- 6 months of CEU data
- Total meetings in the 6-month period (optimistic count for denominator)

### Formula
```
# Numerator (pessimistic - actual CEUs only)
numerator = sum of CEUs across all 6 months

# Denominator (optimistic - all meetings in period)
denominator = total_meetings_in_6_month_period

per_week_average = numerator / denominator
```

### Thresholds
| Per Week Average | Points | Color |
|------------------|--------|-------|
| > 0.5 | 10 | Green |
| > 0 | 5 | Amber |
| = 0 | 0 | Red |

### Example
**Scenario**: January 2026, chapter meets Wednesday
- Rolling period: Aug 2025 - Jan 2026 (~26 Wednesdays total)
- Total CEUs across 6 months: 15

**Calculation**:
```
per_week_average = 15 / 26 = 0.58
```
**Result**: 0.58 per week = **10 points (Green)**

---

## Metric 4: Referrals Given (Max 25 Points)

### What It Measures
Average number of referrals given per week over a rolling 6-month period.

### Input Data
- 6 months of referral data
- Total meetings in the 6-month period (optimistic count for denominator)

### Formula
```
# Numerator (pessimistic - actual referrals only)
numerator = sum of referrals across all 6 months

# Denominator (optimistic - all meetings in period)
denominator = total_meetings_in_6_month_period

per_week_average = numerator / denominator
```

### Thresholds
| Per Week Average | Points | Color |
|------------------|--------|-------|
| >= 1.25 | 25 | Green |
| >= 1.0 | 20 | Green |
| >= 0.75 | 15 | Amber |
| >= 0.5 | 10 | Amber |
| >= 0.25 | 5 | Red |
| < 0.25 | 0 | Grey |

### Example
**Scenario**: January 2026, chapter meets Wednesday
- Rolling period: Aug 2025 - Jan 2026 (~26 Wednesdays total)
- Total referrals across 6 months: 28

**Calculation**:
```
per_week_average = 28 / 26 = 1.08
```
**Result**: 1.08 per week = **20 points (Green)**

---

## Metric 5: Visitors Invited (Max 25 Points)

### What It Measures
Total number of visitors invited over the rolling 6-month period.

### Input Data
- `visitorsInvited`: Sum of all visitors invited from month -5 to current month

### Formula
```
score = based on total count (NO division by weeks)
```

### Thresholds
| Total Visitors (6 months) | Points | Color |
|---------------------------|--------|-------|
| >= 5 | 25 | Green |
| = 4 | 20 | Green |
| = 3 | 15 | Amber |
| = 2 | 10 | Amber |
| = 1 | 5 | Red |
| = 0 | 0 | Grey |

### Example
**Scenario**: Rolling 6 months (Aug 2025 - Jan 2026)
- Total visitors invited: 3

**Result**: 3 visitors = **15 points (Amber)**

---

## Metric 6: Sponsorships (Max 5 Points)

### What It Measures
Total number of new members sponsored over the rolling 6-month period.

### Input Data
- `sponsorships`: Sum of all sponsorships from month -5 to current month

### Formula
```
score = based on total count (NO division by weeks)
```

### Thresholds
| Total Sponsorships (6 months) | Points | Color |
|-------------------------------|--------|-------|
| >= 1 | 5 | Green |
| = 0 | 0 | Red |

### Example
**Scenario**: Rolling 6 months (Aug 2025 - Jan 2026)
- Total sponsorships: 0

**Result**: 0 sponsorships = **0 points (Red)**

---

## Metric 7: TYFCB - Thank You For Closed Business (Max 5 Points)

### What It Measures
Ratio of closed business value to the chapter's annual membership fee.

### Input Data
- `tyfcbValue`: Total closed business value over rolling 6 months (in currency)
- `membershipFee`: Chapter's annual membership fee (in same currency)

### Formula
```
ratio = tyfcbValue / membershipFee
```

### Thresholds
| Ratio (times membership fee) | Points | Color |
|------------------------------|--------|-------|
| >= 30x | 5 | Green |
| >= 15x | 4 | Green |
| >= 5x | 3 | Amber |
| >= 2x | 2 | Amber |
| > 0x | 1 | Red |
| = 0 | 0 | Grey |

### Example
**Scenario**: Membership fee = $1,000
- TYFCB value over 6 months: $18,000

**Calculation**:
```
ratio = 18000 / 1000 = 18x
```
**Result**: 18x membership fee = **4 points (Green)**

---

## Unified Calculation: Optimistic vs Pessimistic

### All 4 TLR Metrics Use Same Approach

| Component | Type | Description |
|-----------|------|-------------|
| **Denominator** | Optimistic | Total meetings in 6-month period (all meetings including future) |
| **Numerator (Attendance)** | Optimistic | Past months actual + current month (attended + remaining assumed) |
| **Numerator (Others)** | Pessimistic | Sum of actual activities across all 6 months |

### Why Same Denominator?
- Provides consistent baseline for comparison across all metrics
- Total meetings in 6-month period is the same for all members in a chapter
- Simplifies calculation and understanding

### Example: January 6, 2026 (Chapter meets Wednesday)

| Period | Wednesdays | Count |
|--------|------------|-------|
| Rolling 6 months (Aug 2025 - Jan 2026) | All Wednesdays | ~26 |
| Past 5 months (Aug - Dec 2025) | All Wednesdays | ~21 |
| Current month (Jan 2026) total | All 5 Wednesdays | 5 |
| Current month held so far | Jan 1 only | 1 |

---

## Chapter Configuration

Each chapter must configure:

1. **Meeting Day**: Which day of the week the chapter meets
   - Options: Sunday, Monday, Tuesday, Wednesday, Thursday, Friday, Saturday
   - Default: Wednesday

2. **Membership Fee**: Annual fee for the chapter
   - Used for TYFCB calculation

### Where to Configure
Admin > Chapters > [Select Chapter] > Edit

---

## Summary Table

| Metric | Formula | Numerator | Denominator | Period |
|--------|---------|-----------|-------------|--------|
| Attendance | `numerator / denominator × 100` | Optimistic | Optimistic | Rolling 6 Months |
| One-to-One | `numerator / denominator` | Pessimistic | Optimistic | Rolling 6 Months |
| CEUs | `numerator / denominator` | Pessimistic | Optimistic | Rolling 6 Months |
| Referrals | `numerator / denominator` | Pessimistic | Optimistic | Rolling 6 Months |
| Visitors | `total count` | N/A | N/A | Rolling 6 Months |
| Sponsorships | `total count` | N/A | N/A | Rolling 6 Months |
| TYFCB | `value / membershipFee` | N/A | N/A | Rolling 6 Months |

---

## Key Files

| Purpose | File |
|---------|------|
| Main Calculator | `src/lib/scoring/calculator.ts` |
| **Unified Rolling Calculator** | `src/lib/scoring/metrics/rolling-calculator.ts` |
| Meeting Day Utils | `src/lib/scoring/meeting-days.ts` |
| Threshold Logic | `src/lib/scoring/thresholds.ts` |
| Type Definitions | `src/lib/scoring/types.ts` |
| Default Rules | `src/lib/validations/scoring-rules.ts` |
| Attendance (legacy) | `src/lib/scoring/metrics/attendance.ts` |
| One-to-One (legacy) | `src/lib/scoring/metrics/oneToOne.ts` |
| CEUs (legacy) | `src/lib/scoring/metrics/ceu.ts` |
| Referrals (legacy) | `src/lib/scoring/metrics/referral.ts` |
| Visitors | `src/lib/scoring/metrics/visitor.ts` |
| Sponsorships | `src/lib/scoring/metrics/sponsor.ts` |
| TYFCB | `src/lib/scoring/metrics/tyfcb.ts` |

---

## Change Log

| Date | Change |
|------|--------|
| 2026-01-06 | **Major Update**: All 4 TLR metrics now use 6-month rolling period |
| 2026-01-06 | Unified calculator: Same denominator (optimistic), different numerator logic |
| 2026-01-06 | Created `rolling-calculator.ts` with `calculateRollingMetricScore()` function |
| 2026-01-06 | Updated color mappings: One-to-One (1G-2A-1R-1Grey), Referrals (2G-2A-1R-1Grey) |
| 2026-01-06 | Complete rewrite with exact definitions and no assumptions |
| 2026-01-06 | Added chapter-specific meeting day configuration |
| 2026-01-06 | Implemented optimistic (attendance) vs pessimistic (others) week counting |
| 2026-01-06 | Simplified to 4-color system (Green, Amber, Red, Grey) |
