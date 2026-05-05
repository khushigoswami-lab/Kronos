# Kronos chapter — April 2026 delta tracking

> **STATUS — clarified 2026-05-05:** the earlier "RESOLVED" claim was wrong. The audit showed 85/85 match because BNI's Evolution.csv was re-imported into `MonthlyScore.totalScore` at 03:53 UTC (csv-import path), so the audit script was effectively comparing BNI's CSV against itself. Our calculator's actual per-component output is unchanged — the 23 deltas below are still real. The fee update (52,910 → 45,795) does affect TYFCB scoring going forward, but its impact on the listed members is unverified because their `MonthlyScore` rows hold BNI's csv-import values, not our calculator's recalculated values.

**Generated:** 2026-05-04 (post MR !157 + 6-month PALMS re-fetch + recalc)

This file lists every member where our app's calculated April 2026 score does not match BNI's published Evolution score. Each entry has:

- BNI vs App scores and the delta
- Per-component breakdown (our scoring math)
- 6-month rolling raw activity from PALMS (Nov-2025 to Apr-2026)
- Member meta: tenure, lifetime sponsorships, scoring sponsor sum
- A **Status** line for tracking discussion outcome

## Headline

| | Count |
|---|---|
| Total members compared | 85 |
| Exact match (Δ=0) | 62 |
| Non-zero delta | 23 |
| App lower than BNI | 19 |
| App higher than BNI | 4 |

## Data verification (2026-05-05) — our data matches BNI's

After receiving BNI's 6-month PALMS CSV and 6-month Sponsor CSV from Sasha:

- **PALMS counts match for 84 of 85 members.** P/A/L/M/S, RGI, RGO, RRI, RRO, V, 1-2-1, CEU, TYFCB all align with BNI's own roll-up. The PALMS scrape + parser + medical-fix are correct.
  - One outlier: **Nandesh Sampat** — BNI 26 attended vs our 25 attended (April's 4 of 5 vs BNI's 5 of 5). Score-neutral (both 96–100% land in 10pt bucket). Likely a retro-correction on BNI's side after our scrape.
- **Sponsor counts inflated by exactly 1 for 9 members** (Anuj, Deep Patel, Dr. Riddhi Mehta, Kaumil Patel, Mit Patel, Prashant Jani, Shaileen Parikh, Stavan Pandya, Viral Shah). All show DB=2 vs BNI=1. Score-neutral (≥1 → 5pts) but the count is wrong. Bug in SPONSOR processor — tracked in [2026-05-04-scoring-followup-issues.md](../plans/2026-05-04-scoring-followup-issues.md).
- **`T` column** in PALMS CSV = Testimonials, no scoring impact (confirmed by Sasha).
- **slipsDraft cache** still inflates stored aggregates for April rows but is score-neutral for max-metric members; tracked in the same follow-up plan.

**Conclusion:** the 23 non-zero deltas below are NOT caused by data errors on our side. The gap lives in the scoring threshold tables — specifically how BNI maps activity counts to points. Most likely: visitor curve and attendance/per-week rounding edges.

## Sort order

App-high first (we may be over-scoring → likely our bug), then app-low by magnitude descending.

---

## Diya Shah  ·  BNI 46 → App 51  ·  Δ +5 [color flip: RED → AMBER]

**Status:** open

**Meta:** joinDate 2025-10-01  ·  status ACTIVE  ·  lifetimeSponsorships 0  ·  scored-sponsor-sum (6mo) 0  ·  data months 6 / 6

### Component scores (app)

| Metric | Score / Cap | Underlying value | App rule applied |
|---|---|---|---|
| Attendance | 5 / 10 | 92.6% (25/27 meetings 6mo) | 88–96% → 5 |
| 1-2-1 | 20 / 20 | 1.93/wk | bucket → 20 |
| CEU | 5 / 10 | 0.15/wk | bucket → 5 |
| Referral | 20 / 25 | 1.00/wk | bucket → 20 |
| TYFCB | 1 / 5 | ratio 0.90 | bucket → 1 |
| Visitor | 0 / 25 | 0 visitors 6mo | bucket → 0 |
| Sponsor | 0 / 5 | 0 sponsorships (scored sum 6mo) | <1 → 0 |
| **Total** | **51** | | |

### 6-month raw activity (per stored `RawActivityData`)

| Month | Att/Total | RefG | RefR | 1-2-1 | CEU | Visitors | TYFCB | Sponsor |
|---|---|---|---|---|---|---|---|---|
| 2025-11 | 3/4 | 3 | 7 | 9 | 0 | 0 | 4,104 | 0 |
| 2025-12 | 4/5 | 6 | 6 | 13 | 0 | 0 | 9,000 | 0 |
| 2026-01 | 4/4 | 0 | 5 | 4 | 0 | 0 | 0 | 0 |
| 2026-02 | 4/4 | 5 | 7 | 11 | 0 | 0 | 14,200 | 0 |
| 2026-03 | 4/4 | 3 | 8 | 3 | 1 | 0 | 0 | 0 |
| 2026-04 | 6/6 | 10 | 13 | 12 | 3 | 0 | 20,510 | 0 |
| **6mo sum** | **25/27** | **27** | **46** | **52** | **4** | **0** | **47,814** | **0** |

### Observations

- Color band differs: BNI RED vs App AMBER
- Attendance 92.6% in 88-96 bucket (5 pts) — boundary effect possible at 96%

### BNI's per-component breakdown (to be filled in)

| Metric | BNI score | BNI underlying value | Notes |
|---|---|---|---|
| Attendance | ? | ? | |
| 1-2-1 | ? | ? | |
| CEU | ? | ? | |
| Referral | ? | ? | |
| TYFCB | ? | ? | |
| Visitor | ? | ? | |
| Sponsor | ? | ? | |
| **Total** | **46** | | |

### Decision / next action

_TBD — fill in once BNI breakdown is shared._

---

## Mansi Gupta  ·  BNI 72 → App 77  ·  Δ +5

**Status:** open

**Meta:** joinDate 2026-04-01  ·  status ACTIVE  ·  lifetimeSponsorships 0  ·  scored-sponsor-sum (6mo) 0  ·  data months 1 / 6

### Component scores (app)

| Metric | Score / Cap | Underlying value | App rule applied |
|---|---|---|---|
| Attendance | 10 / 10 | 100.0% (6/6 meetings 6mo) | ≥96% → 10 |
| 1-2-1 | 20 / 20 | 3.50/wk | bucket → 20 |
| CEU | 10 / 10 | 1.00/wk | bucket → 10 |
| Referral | 25 / 25 | 1.33/wk | bucket → 25 |
| TYFCB | 2 / 5 | ratio 4.16 | bucket → 2 |
| Visitor | 10 / 25 | 2 visitors 6mo | bucket → 10 |
| Sponsor | 0 / 5 | 0 sponsorships (scored sum 6mo) | <1 → 0 |
| **Total** | **77** | | |

### 6-month raw activity (per stored `RawActivityData`)

| Month | Att/Total | RefG | RefR | 1-2-1 | CEU | Visitors | TYFCB | Sponsor |
|---|---|---|---|---|---|---|---|---|
| 2026-04 | 6/6 | 8 | 2 | 21 | 6 | 2 | 2,20,000 | 0 |
| **6mo sum** | **6/6** | **8** | **2** | **21** | **6** | **2** | **2,20,000** | **0** |

### Observations

- Only 1/6 months of data — partial tenure

### BNI's per-component breakdown (to be filled in)

| Metric | BNI score | BNI underlying value | Notes |
|---|---|---|---|
| Attendance | ? | ? | |
| 1-2-1 | ? | ? | |
| CEU | ? | ? | |
| Referral | ? | ? | |
| TYFCB | ? | ? | |
| Visitor | ? | ? | |
| Sponsor | ? | ? | |
| **Total** | **72** | | |

### Decision / next action

_TBD — fill in once BNI breakdown is shared._

---

## Bhavita Dave  ·  BNI 48 → App 49  ·  Δ +1

**Status:** open

**Meta:** joinDate 2023-10-01  ·  status ACTIVE  ·  lifetimeSponsorships 0  ·  scored-sponsor-sum (6mo) 0  ·  data months 6 / 6

### Component scores (app)

| Metric | Score / Cap | Underlying value | App rule applied |
|---|---|---|---|
| Attendance | 10 / 10 | 96.3% (26/27 meetings 6mo) | ≥96% → 10 |
| 1-2-1 | 20 / 20 | 1.56/wk | bucket → 20 |
| CEU | 0 / 10 | 0.00/wk | bucket → 0 |
| Referral | 10 / 25 | 0.67/wk | bucket → 10 |
| TYFCB | 4 / 5 | ratio 15.28 | bucket → 4 |
| Visitor | 5 / 25 | 1 visitors 6mo | bucket → 5 |
| Sponsor | 0 / 5 | 0 sponsorships (scored sum 6mo) | <1 → 0 |
| **Total** | **49** | | |

### 6-month raw activity (per stored `RawActivityData`)

| Month | Att/Total | RefG | RefR | 1-2-1 | CEU | Visitors | TYFCB | Sponsor |
|---|---|---|---|---|---|---|---|---|
| 2025-11 | 4/4 | 4 | 0 | 3 | 0 | 0 | 70,800 | 0 |
| 2025-12 | 4/5 | 0 | 3 | 7 | 0 | 0 | 23,000 | 0 |
| 2026-01 | 4/4 | 4 | 4 | 4 | 0 | 0 | 0 | 0 |
| 2026-02 | 4/4 | 6 | 2 | 4 | 0 | 1 | 2,07,555 | 0 |
| 2026-03 | 4/4 | 0 | 2 | 7 | 0 | 0 | 78,600 | 0 |
| 2026-04 | 6/6 | 4 | 3 | 17 | 0 | 0 | 4,28,500 | 0 |
| **6mo sum** | **26/27** | **18** | **14** | **42** | **0** | **1** | **8,08,455** | **0** |

### Observations

- (no obvious flags — likely threshold-table difference)

### BNI's per-component breakdown (to be filled in)

| Metric | BNI score | BNI underlying value | Notes |
|---|---|---|---|
| Attendance | ? | ? | |
| 1-2-1 | ? | ? | |
| CEU | ? | ? | |
| Referral | ? | ? | |
| TYFCB | ? | ? | |
| Visitor | ? | ? | |
| Sponsor | ? | ? | |
| **Total** | **48** | | |

### Decision / next action

_TBD — fill in once BNI breakdown is shared._

---

## Lalitkumar Panchal  ·  BNI 69 → App 70  ·  Δ +1 [color flip: AMBER → GREEN]

**Status:** open

**Meta:** joinDate 2025-12-01  ·  status ACTIVE  ·  lifetimeSponsorships 0  ·  scored-sponsor-sum (6mo) 0  ·  data months 5 / 6

### Component scores (app)

| Metric | Score / Cap | Underlying value | App rule applied |
|---|---|---|---|
| Attendance | 10 / 10 | 100.0% (22/22 meetings 6mo) | ≥96% → 10 |
| 1-2-1 | 20 / 20 | 4.27/wk | bucket → 20 |
| CEU | 10 / 10 | 1.41/wk | bucket → 10 |
| Referral | 25 / 25 | 1.59/wk | bucket → 25 |
| TYFCB | 5 / 5 | ratio 31.99 | bucket → 5 |
| Visitor | 0 / 25 | 0 visitors 6mo | bucket → 0 |
| Sponsor | 0 / 5 | 0 sponsorships (scored sum 6mo) | <1 → 0 |
| **Total** | **70** | | |

### 6-month raw activity (per stored `RawActivityData`)

| Month | Att/Total | RefG | RefR | 1-2-1 | CEU | Visitors | TYFCB | Sponsor |
|---|---|---|---|---|---|---|---|---|
| 2025-12 | 4/4 | 6 | 2 | 19 | 17 | 0 | 1,715 | 0 |
| 2026-01 | 4/4 | 7 | 0 | 19 | 3 | 0 | 0 | 0 |
| 2026-02 | 4/4 | 5 | 3 | 20 | 2 | 0 | 38,605 | 0 |
| 2026-03 | 4/4 | 5 | 3 | 15 | 0 | 0 | 0 | 0 |
| 2026-04 | 6/6 | 12 | 4 | 21 | 9 | 0 | 16,52,300 | 0 |
| **6mo sum** | **22/22** | **35** | **12** | **94** | **31** | **0** | **16,92,620** | **0** |

### Observations

- Only 5/6 months of data — partial tenure
- Color band differs: BNI AMBER vs App GREEN

### BNI's per-component breakdown (to be filled in)

| Metric | BNI score | BNI underlying value | Notes |
|---|---|---|---|
| Attendance | ? | ? | |
| 1-2-1 | ? | ? | |
| CEU | ? | ? | |
| Referral | ? | ? | |
| TYFCB | ? | ? | |
| Visitor | ? | ? | |
| Sponsor | ? | ? | |
| **Total** | **69** | | |

### Decision / next action

_TBD — fill in once BNI breakdown is shared._

---

## Abhishek Mandhania  ·  BNI 89 → App 78  ·  Δ -11

**Status:** open

**Meta:** joinDate 2024-09-01  ·  status ACTIVE  ·  lifetimeSponsorships 1  ·  scored-sponsor-sum (6mo) 0  ·  data months 6 / 6

### Component scores (app)

| Metric | Score / Cap | Underlying value | App rule applied |
|---|---|---|---|
| Attendance | 10 / 10 | 100.0% (27/27 meetings 6mo) | ≥96% → 10 |
| 1-2-1 | 20 / 20 | 3.44/wk | bucket → 20 |
| CEU | 10 / 10 | 1.74/wk | bucket → 10 |
| Referral | 25 / 25 | 1.85/wk | bucket → 25 |
| TYFCB | 3 / 5 | ratio 13.82 | bucket → 3 |
| Visitor | 10 / 25 | 2 visitors 6mo | bucket → 10 |
| Sponsor | 0 / 5 | 0 sponsorships (scored sum 6mo) | <1 → 0 |
| **Total** | **78** | | |

### 6-month raw activity (per stored `RawActivityData`)

| Month | Att/Total | RefG | RefR | 1-2-1 | CEU | Visitors | TYFCB | Sponsor |
|---|---|---|---|---|---|---|---|---|
| 2025-11 | 4/4 | 9 | 2 | 14 | 0 | 0 | 37,496 | 0 |
| 2025-12 | 5/5 | 6 | 1 | 9 | 0 | 1 | 1,91,166 | 0 |
| 2026-01 | 4/4 | 6 | 6 | 16 | 1 | 0 | 3,500 | 0 |
| 2026-02 | 4/4 | 6 | 4 | 17 | 0 | 1 | 64,442 | 0 |
| 2026-03 | 4/4 | 7 | 3 | 13 | 0 | 0 | 1,57,935 | 0 |
| 2026-04 | 6/6 | 16 | 3 | 24 | 46 | 0 | 2,76,830 | 0 |
| **6mo sum** | **27/27** | **50** | **19** | **93** | **47** | **2** | **7,31,369** | **0** |

### Observations

- Sponsor mismatch: lifetimeSponsorships=1, scored sum=0
- Threshold edge: TYFCB ratio just below 15

### BNI's per-component breakdown (to be filled in)

| Metric | BNI score | BNI underlying value | Notes |
|---|---|---|---|
| Attendance | ? | ? | |
| 1-2-1 | ? | ? | |
| CEU | ? | ? | |
| Referral | ? | ? | |
| TYFCB | ? | ? | |
| Visitor | ? | ? | |
| Sponsor | ? | ? | |
| **Total** | **89** | | |

### Decision / next action

_TBD — fill in once BNI breakdown is shared._

---

## Dhaiwat Shukla  ·  BNI 85 → App 75  ·  Δ -10

**Status:** open

**Meta:** joinDate 2025-08-01  ·  status ACTIVE  ·  lifetimeSponsorships 0  ·  scored-sponsor-sum (6mo) 0  ·  data months 6 / 6

### Component scores (app)

| Metric | Score / Cap | Underlying value | App rule applied |
|---|---|---|---|
| Attendance | 10 / 10 | 96.3% (26/27 meetings 6mo) | ≥96% → 10 |
| 1-2-1 | 20 / 20 | 4.04/wk | bucket → 20 |
| CEU | 10 / 10 | 1.07/wk | bucket → 10 |
| Referral | 25 / 25 | 2.48/wk | bucket → 25 |
| TYFCB | 5 / 5 | ratio 78.73 | bucket → 5 |
| Visitor | 5 / 25 | 1 visitors 6mo | bucket → 5 |
| Sponsor | 0 / 5 | 0 sponsorships (scored sum 6mo) | <1 → 0 |
| **Total** | **75** | | |

### 6-month raw activity (per stored `RawActivityData`)

| Month | Att/Total | RefG | RefR | 1-2-1 | CEU | Visitors | TYFCB | Sponsor |
|---|---|---|---|---|---|---|---|---|
| 2025-11 | 4/4 | 12 | 18 | 39 | 0 | 0 | 10,57,750 | 0 |
| 2025-12 | 5/5 | 11 | 5 | 15 | 6 | 0 | 10,26,500 | 0 |
| 2026-01 | 4/4 | 20 | 3 | 17 | 8 | 0 | 6,64,900 | 0 |
| 2026-02 | 4/4 | 8 | 6 | 12 | 0 | 1 | 78,500 | 0 |
| 2026-03 | 3/4 | 0 | 13 | 11 | 4 | 0 | 21,200 | 0 |
| 2026-04 | 6/6 | 16 | 8 | 15 | 11 | 0 | 13,17,000 | 0 |
| **6mo sum** | **26/27** | **67** | **53** | **109** | **29** | **1** | **41,65,850** | **0** |

### Observations

- (no obvious flags — likely threshold-table difference)

### BNI's per-component breakdown (to be filled in)

| Metric | BNI score | BNI underlying value | Notes |
|---|---|---|---|
| Attendance | ? | ? | |
| 1-2-1 | ? | ? | |
| CEU | ? | ? | |
| Referral | ? | ? | |
| TYFCB | ? | ? | |
| Visitor | ? | ? | |
| Sponsor | ? | ? | |
| **Total** | **85** | | |

### Decision / next action

_TBD — fill in once BNI breakdown is shared._

---

## Niti Singhal  ·  BNI 32 → App 26  ·  Δ -6 [color flip: RED → GREY]

**Status:** open

**Meta:** joinDate 2026-01-01  ·  status ACTIVE  ·  lifetimeSponsorships 0  ·  scored-sponsor-sum (6mo) 0  ·  data months 5 / 6

### Component scores (app)

| Metric | Score / Cap | Underlying value | App rule applied |
|---|---|---|---|
| Attendance | 5 / 10 | 89.5% (17/19 meetings 6mo) | 88–96% → 5 |
| 1-2-1 | 20 / 20 | 1.05/wk | bucket → 20 |
| CEU | 0 / 10 | 0.00/wk | bucket → 0 |
| Referral | 0 / 25 | 0.05/wk | bucket → 0 |
| TYFCB | 1 / 5 | ratio 1.78 | bucket → 1 |
| Visitor | 0 / 25 | 0 visitors 6mo | bucket → 0 |
| Sponsor | 0 / 5 | 0 sponsorships (scored sum 6mo) | <1 → 0 |
| **Total** | **26** | | |

### 6-month raw activity (per stored `RawActivityData`)

| Month | Att/Total | RefG | RefR | 1-2-1 | CEU | Visitors | TYFCB | Sponsor |
|---|---|---|---|---|---|---|---|---|
| 2025-12 | 1/1 | 0 | 1 | 1 | 0 | 0 | 0 | 0 |
| 2026-01 | 3/4 | 0 | 0 | 6 | 0 | 0 | 1,300 | 0 |
| 2026-02 | 3/4 | 0 | 3 | 7 | 0 | 0 | 93,000 | 0 |
| 2026-03 | 4/4 | 0 | 1 | 3 | 0 | 0 | 0 | 0 |
| 2026-04 | 6/6 | 1 | 1 | 3 | 0 | 0 | 0 | 0 |
| **6mo sum** | **17/19** | **1** | **6** | **20** | **0** | **0** | **94,300** | **0** |

### Observations

- Only 5/6 months of data — partial tenure
- Color band differs: BNI RED vs App GREY
- Attendance 89.5% in 88-96 bucket (5 pts) — boundary effect possible at 96%

### BNI's per-component breakdown (to be filled in)

| Metric | BNI score | BNI underlying value | Notes |
|---|---|---|---|
| Attendance | ? | ? | |
| 1-2-1 | ? | ? | |
| CEU | ? | ? | |
| Referral | ? | ? | |
| TYFCB | ? | ? | |
| Visitor | ? | ? | |
| Sponsor | ? | ? | |
| **Total** | **32** | | |

### Decision / next action

_TBD — fill in once BNI breakdown is shared._

---

## Aditya Dubey  ·  BNI 45 → App 40  ·  Δ -5

**Status:** open

**Meta:** joinDate 2026-01-01  ·  status ACTIVE  ·  lifetimeSponsorships 0  ·  scored-sponsor-sum (6mo) 0  ·  data months 4 / 6

### Component scores (app)

| Metric | Score / Cap | Underlying value | App rule applied |
|---|---|---|---|
| Attendance | 10 / 10 | 100.0% (15/15 meetings 6mo) | ≥96% → 10 |
| 1-2-1 | 20 / 20 | 2.40/wk | bucket → 20 |
| CEU | 0 / 10 | 0.00/wk | bucket → 0 |
| Referral | 5 / 25 | 0.47/wk | bucket → 5 |
| TYFCB | 5 / 5 | ratio 294.59 | bucket → 5 |
| Visitor | 0 / 25 | 0 visitors 6mo | bucket → 0 |
| Sponsor | 0 / 5 | 0 sponsorships (scored sum 6mo) | <1 → 0 |
| **Total** | **40** | | |

### 6-month raw activity (per stored `RawActivityData`)

| Month | Att/Total | RefG | RefR | 1-2-1 | CEU | Visitors | TYFCB | Sponsor |
|---|---|---|---|---|---|---|---|---|
| 2026-01 | 1/1 | 2 | 4 | 4 | 0 | 0 | 500 | 0 |
| 2026-02 | 4/4 | 0 | 2 | 5 | 0 | 0 | 61,64,229 | 0 |
| 2026-03 | 4/4 | 2 | 3 | 7 | 0 | 0 | 12,22,150 | 0 |
| 2026-04 | 6/6 | 3 | 9 | 20 | 0 | 0 | 81,99,760 | 0 |
| **6mo sum** | **15/15** | **7** | **18** | **36** | **0** | **0** | **1,55,86,639** | **0** |

### Observations

- Only 4/6 months of data — partial tenure

### BNI's per-component breakdown (to be filled in)

| Metric | BNI score | BNI underlying value | Notes |
|---|---|---|---|
| Attendance | ? | ? | |
| 1-2-1 | ? | ? | |
| CEU | ? | ? | |
| Referral | ? | ? | |
| TYFCB | ? | ? | |
| Visitor | ? | ? | |
| Sponsor | ? | ? | |
| **Total** | **45** | | |

### Decision / next action

_TBD — fill in once BNI breakdown is shared._

---

## Anuj Anjaria  ·  BNI 93 → App 88  ·  Δ -5

**Status:** open

**Meta:** joinDate 2025-10-01  ·  status ACTIVE  ·  lifetimeSponsorships 1  ·  scored-sponsor-sum (6mo) 2  ·  data months 6 / 6

### Component scores (app)

| Metric | Score / Cap | Underlying value | App rule applied |
|---|---|---|---|
| Attendance | 10 / 10 | 100.0% (27/27 meetings 6mo) | ≥96% → 10 |
| 1-2-1 | 20 / 20 | 2.52/wk | bucket → 20 |
| CEU | 5 / 10 | 0.07/wk | bucket → 5 |
| Referral | 25 / 25 | 2.11/wk | bucket → 25 |
| TYFCB | 3 / 5 | ratio 8.79 | bucket → 3 |
| Visitor | 20 / 25 | 4 visitors 6mo | bucket → 20 |
| Sponsor | 5 / 5 | 2 sponsorships (scored sum 6mo) | ≥1 → 5 |
| **Total** | **88** | | |

### 6-month raw activity (per stored `RawActivityData`)

| Month | Att/Total | RefG | RefR | 1-2-1 | CEU | Visitors | TYFCB | Sponsor |
|---|---|---|---|---|---|---|---|---|
| 2025-11 | 4/4 | 13 | 0 | 10 | 0 | 1 | 13,700 | 0 |
| 2025-12 | 5/5 | 6 | 3 | 9 | 0 | 1 | 1,58,300 | 1 |
| 2026-01 | 4/4 | 6 | 5 | 12 | 0 | 0 | 10,000 | 0 |
| 2026-02 | 4/4 | 16 | 6 | 13 | 0 | 1 | 22,000 | 0 |
| 2026-03 | 4/4 | 9 | 7 | 10 | 0 | 0 | 1,06,000 | 0 |
| 2026-04 | 6/6 | 7 | 3 | 14 | 2 | 1 | 1,55,300 | 1 |
| **6mo sum** | **27/27** | **57** | **24** | **68** | **2** | **4** | **4,65,300** | **2** |

### Observations

- Sponsor mismatch: lifetimeSponsorships=1, scored sum=2

### BNI's per-component breakdown (to be filled in)

| Metric | BNI score | BNI underlying value | Notes |
|---|---|---|---|
| Attendance | ? | ? | |
| 1-2-1 | ? | ? | |
| CEU | ? | ? | |
| Referral | ? | ? | |
| TYFCB | ? | ? | |
| Visitor | ? | ? | |
| Sponsor | ? | ? | |
| **Total** | **93** | | |

### Decision / next action

_TBD — fill in once BNI breakdown is shared._

---

## Dr. Ronak Patel  ·  BNI 50 → App 45  ·  Δ -5 [color flip: AMBER → RED]

**Status:** open

**Meta:** joinDate 2026-04-01  ·  status ACTIVE  ·  lifetimeSponsorships 0  ·  scored-sponsor-sum (6mo) 0  ·  data months 6 / 6

### Component scores (app)

| Metric | Score / Cap | Underlying value | App rule applied |
|---|---|---|---|
| Attendance | 10 / 10 | 96.3% (26/27 meetings 6mo) | ≥96% → 10 |
| 1-2-1 | 5 / 20 | 0.48/wk | bucket → 5 |
| CEU | 0 / 10 | 0.00/wk | bucket → 0 |
| Referral | 25 / 25 | 1.52/wk | bucket → 25 |
| TYFCB | 5 / 5 | ratio 32.28 | bucket → 5 |
| Visitor | 0 / 25 | 0 visitors 6mo | bucket → 0 |
| Sponsor | 0 / 5 | 0 sponsorships (scored sum 6mo) | <1 → 0 |
| **Total** | **45** | | |

### 6-month raw activity (per stored `RawActivityData`)

| Month | Att/Total | RefG | RefR | 1-2-1 | CEU | Visitors | TYFCB | Sponsor |
|---|---|---|---|---|---|---|---|---|
| 2025-11 | 4/4 | 9 | 1 | 4 | 0 | 0 | 3,41,300 | 0 |
| 2025-12 | 5/5 | 8 | 5 | 3 | 0 | 0 | 1,80,850 | 0 |
| 2026-01 | 4/4 | 9 | 7 | 3 | 0 | 0 | 37,474 | 0 |
| 2026-02 | 4/4 | 6 | 9 | 2 | 0 | 0 | 5,55,050 | 0 |
| 2026-03 | 3/4 | 7 | 3 | 0 | 0 | 0 | 2,14,675 | 0 |
| 2026-04 | 6/6 | 2 | 9 | 1 | 0 | 0 | 3,78,375 | 0 |
| **6mo sum** | **26/27** | **41** | **34** | **13** | **0** | **0** | **17,07,724** | **0** |

### Observations

- Color band differs: BNI AMBER vs App RED
- Threshold edge: 1-2-1 just below 0.5/wk

### BNI's per-component breakdown (to be filled in)

| Metric | BNI score | BNI underlying value | Notes |
|---|---|---|---|
| Attendance | ? | ? | |
| 1-2-1 | ? | ? | |
| CEU | ? | ? | |
| Referral | ? | ? | |
| TYFCB | ? | ? | |
| Visitor | ? | ? | |
| Sponsor | ? | ? | |
| **Total** | **50** | | |

### Decision / next action

_TBD — fill in once BNI breakdown is shared._

---

## Hemangi Patel  ·  BNI 69 → App 64  ·  Δ -5

**Status:** open

**Meta:** joinDate 2024-01-01  ·  status ACTIVE  ·  lifetimeSponsorships 0  ·  scored-sponsor-sum (6mo) 0  ·  data months 6 / 6

### Component scores (app)

| Metric | Score / Cap | Underlying value | App rule applied |
|---|---|---|---|
| Attendance | 10 / 10 | 100.0% (27/27 meetings 6mo) | ≥96% → 10 |
| 1-2-1 | 20 / 20 | 1.22/wk | bucket → 20 |
| CEU | 0 / 10 | 0.00/wk | bucket → 0 |
| Referral | 25 / 25 | 1.52/wk | bucket → 25 |
| TYFCB | 4 / 5 | ratio 19.59 | bucket → 4 |
| Visitor | 5 / 25 | 1 visitors 6mo | bucket → 5 |
| Sponsor | 0 / 5 | 0 sponsorships (scored sum 6mo) | <1 → 0 |
| **Total** | **64** | | |

### 6-month raw activity (per stored `RawActivityData`)

| Month | Att/Total | RefG | RefR | 1-2-1 | CEU | Visitors | TYFCB | Sponsor |
|---|---|---|---|---|---|---|---|---|
| 2025-11 | 4/4 | 2 | 9 | 2 | 0 | 0 | 20,430 | 0 |
| 2025-12 | 5/5 | 8 | 16 | 5 | 0 | 1 | 2,52,000 | 0 |
| 2026-01 | 4/4 | 8 | 6 | 7 | 0 | 0 | 2,01,900 | 0 |
| 2026-02 | 4/4 | 4 | 17 | 7 | 0 | 0 | 2,02,990 | 0 |
| 2026-03 | 4/4 | 5 | 12 | 4 | 0 | 0 | 3,800 | 0 |
| 2026-04 | 6/6 | 14 | 29 | 8 | 0 | 0 | 3,55,564 | 0 |
| **6mo sum** | **27/27** | **41** | **89** | **33** | **0** | **1** | **10,36,684** | **0** |

### Observations

- (no obvious flags — likely threshold-table difference)

### BNI's per-component breakdown (to be filled in)

| Metric | BNI score | BNI underlying value | Notes |
|---|---|---|---|
| Attendance | ? | ? | |
| 1-2-1 | ? | ? | |
| CEU | ? | ? | |
| Referral | ? | ? | |
| TYFCB | ? | ? | |
| Visitor | ? | ? | |
| Sponsor | ? | ? | |
| **Total** | **69** | | |

### Decision / next action

_TBD — fill in once BNI breakdown is shared._

---

## Kankshil Parikh  ·  BNI 28 → App 23  ·  Δ -5

**Status:** open

**Meta:** joinDate 2020-11-01  ·  status ACTIVE  ·  lifetimeSponsorships 1  ·  scored-sponsor-sum (6mo) 0  ·  data months 6 / 6

### Component scores (app)

| Metric | Score / Cap | Underlying value | App rule applied |
|---|---|---|---|
| Attendance | 10 / 10 | 96.3% (26/27 meetings 6mo) | ≥96% → 10 |
| 1-2-1 | 0 / 20 | 0.07/wk | bucket → 0 |
| CEU | 0 / 10 | 0.00/wk | bucket → 0 |
| Referral | 10 / 25 | 0.74/wk | bucket → 10 |
| TYFCB | 3 / 5 | ratio 8.56 | bucket → 3 |
| Visitor | 0 / 25 | 0 visitors 6mo | bucket → 0 |
| Sponsor | 0 / 5 | 0 sponsorships (scored sum 6mo) | <1 → 0 |
| **Total** | **23** | | |

### 6-month raw activity (per stored `RawActivityData`)

| Month | Att/Total | RefG | RefR | 1-2-1 | CEU | Visitors | TYFCB | Sponsor |
|---|---|---|---|---|---|---|---|---|
| 2025-11 | 4/4 | 4 | 4 | 0 | 0 | 0 | 0 | 0 |
| 2025-12 | 5/5 | 2 | 9 | 0 | 0 | 0 | 18,500 | 0 |
| 2026-01 | 3/4 | 1 | 2 | 1 | 0 | 0 | 3,31,459 | 0 |
| 2026-02 | 4/4 | 4 | 5 | 0 | 0 | 0 | 0 | 0 |
| 2026-03 | 4/4 | 6 | 7 | 0 | 0 | 0 | 51,580 | 0 |
| 2026-04 | 6/6 | 3 | 4 | 1 | 0 | 0 | 51,272 | 0 |
| **6mo sum** | **26/27** | **20** | **31** | **2** | **0** | **0** | **4,52,811** | **0** |

### Observations

- Sponsor mismatch: lifetimeSponsorships=1, scored sum=0

### BNI's per-component breakdown (to be filled in)

| Metric | BNI score | BNI underlying value | Notes |
|---|---|---|---|
| Attendance | ? | ? | |
| 1-2-1 | ? | ? | |
| CEU | ? | ? | |
| Referral | ? | ? | |
| TYFCB | ? | ? | |
| Visitor | ? | ? | |
| Sponsor | ? | ? | |
| **Total** | **28** | | |

### Decision / next action

_TBD — fill in once BNI breakdown is shared._

---

## Kaumil Patel  ·  BNI 89 → App 84  ·  Δ -5

**Status:** open

**Meta:** joinDate 2025-11-01  ·  status ACTIVE  ·  lifetimeSponsorships 1  ·  scored-sponsor-sum (6mo) 2  ·  data months 6 / 6

### Component scores (app)

| Metric | Score / Cap | Underlying value | App rule applied |
|---|---|---|---|
| Attendance | 10 / 10 | 100.0% (25/25 meetings 6mo) | ≥96% → 10 |
| 1-2-1 | 20 / 20 | 1.04/wk | bucket → 20 |
| CEU | 0 / 10 | 0.00/wk | bucket → 0 |
| Referral | 25 / 25 | 1.32/wk | bucket → 25 |
| TYFCB | 4 / 5 | ratio 15.42 | bucket → 4 |
| Visitor | 20 / 25 | 4 visitors 6mo | bucket → 20 |
| Sponsor | 5 / 5 | 2 sponsorships (scored sum 6mo) | ≥1 → 5 |
| **Total** | **84** | | |

### 6-month raw activity (per stored `RawActivityData`)

| Month | Att/Total | RefG | RefR | 1-2-1 | CEU | Visitors | TYFCB | Sponsor |
|---|---|---|---|---|---|---|---|---|
| 2025-11 | 2/2 | 1 | 0 | 2 | 0 | 0 | 0 | 0 |
| 2025-12 | 5/5 | 11 | 1 | 6 | 0 | 1 | 1,09,000 | 0 |
| 2026-01 | 4/4 | 4 | 2 | 2 | 0 | 1 | 78,515 | 0 |
| 2026-02 | 4/4 | 0 | 1 | 2 | 0 | 2 | 0 | 1 |
| 2026-03 | 4/4 | 12 | 2 | 8 | 0 | 0 | 6,000 | 0 |
| 2026-04 | 6/6 | 5 | 0 | 6 | 0 | 0 | 6,22,500 | 1 |
| **6mo sum** | **25/25** | **33** | **6** | **26** | **0** | **4** | **8,16,015** | **2** |

### Observations

- Sponsor mismatch: lifetimeSponsorships=1, scored sum=2

### BNI's per-component breakdown (to be filled in)

| Metric | BNI score | BNI underlying value | Notes |
|---|---|---|---|
| Attendance | ? | ? | |
| 1-2-1 | ? | ? | |
| CEU | ? | ? | |
| Referral | ? | ? | |
| TYFCB | ? | ? | |
| Visitor | ? | ? | |
| Sponsor | ? | ? | |
| **Total** | **89** | | |

### Decision / next action

_TBD — fill in once BNI breakdown is shared._

---

## Kunjan Shah  ·  BNI 40 → App 35  ·  Δ -5

**Status:** open

**Meta:** joinDate 2018-10-01  ·  status ACTIVE  ·  lifetimeSponsorships 1  ·  scored-sponsor-sum (6mo) 0  ·  data months 6 / 6

### Component scores (app)

| Metric | Score / Cap | Underlying value | App rule applied |
|---|---|---|---|
| Attendance | 5 / 10 | 92.6% (25/27 meetings 6mo) | 88–96% → 5 |
| 1-2-1 | 20 / 20 | 1.56/wk | bucket → 20 |
| CEU | 0 / 10 | 0.00/wk | bucket → 0 |
| Referral | 5 / 25 | 0.48/wk | bucket → 5 |
| TYFCB | 5 / 5 | ratio 75.99 | bucket → 5 |
| Visitor | 0 / 25 | 0 visitors 6mo | bucket → 0 |
| Sponsor | 0 / 5 | 0 sponsorships (scored sum 6mo) | <1 → 0 |
| **Total** | **35** | | |

### 6-month raw activity (per stored `RawActivityData`)

| Month | Att/Total | RefG | RefR | 1-2-1 | CEU | Visitors | TYFCB | Sponsor |
|---|---|---|---|---|---|---|---|---|
| 2025-11 | 3/4 | 3 | 6 | 3 | 0 | 0 | 18,76,995 | 0 |
| 2025-12 | 5/5 | 4 | 6 | 8 | 0 | 0 | 41,060 | 0 |
| 2026-01 | 3/4 | 2 | 6 | 4 | 0 | 0 | 19,79,028 | 0 |
| 2026-02 | 4/4 | 2 | 6 | 4 | 0 | 0 | 2,000 | 0 |
| 2026-03 | 4/4 | 1 | 4 | 4 | 0 | 0 | 5,900 | 0 |
| 2026-04 | 6/6 | 1 | 26 | 19 | 0 | 0 | 1,15,500 | 0 |
| **6mo sum** | **25/27** | **13** | **54** | **42** | **0** | **0** | **40,20,483** | **0** |

### Observations

- Sponsor mismatch: lifetimeSponsorships=1, scored sum=0
- Attendance 92.6% in 88-96 bucket (5 pts) — boundary effect possible at 96%

### BNI's per-component breakdown (to be filled in)

| Metric | BNI score | BNI underlying value | Notes |
|---|---|---|---|
| Attendance | ? | ? | |
| 1-2-1 | ? | ? | |
| CEU | ? | ? | |
| Referral | ? | ? | |
| TYFCB | ? | ? | |
| Visitor | ? | ? | |
| Sponsor | ? | ? | |
| **Total** | **40** | | |

### Decision / next action

_TBD — fill in once BNI breakdown is shared._

---

## Neeraj Kalal  ·  BNI 27 → App 22  ·  Δ -5

**Status:** open

**Meta:** joinDate 2024-04-01  ·  status ACTIVE  ·  lifetimeSponsorships 0  ·  scored-sponsor-sum (6mo) 0  ·  data months 6 / 6

### Component scores (app)

| Metric | Score / Cap | Underlying value | App rule applied |
|---|---|---|---|
| Attendance | 5 / 10 | 92.6% (25/27 meetings 6mo) | 88–96% → 5 |
| 1-2-1 | 5 / 20 | 0.48/wk | bucket → 5 |
| CEU | 0 / 10 | 0.00/wk | bucket → 0 |
| Referral | 10 / 25 | 0.67/wk | bucket → 10 |
| TYFCB | 2 / 5 | ratio 3.33 | bucket → 2 |
| Visitor | 0 / 25 | 0 visitors 6mo | bucket → 0 |
| Sponsor | 0 / 5 | 0 sponsorships (scored sum 6mo) | <1 → 0 |
| **Total** | **22** | | |

### 6-month raw activity (per stored `RawActivityData`)

| Month | Att/Total | RefG | RefR | 1-2-1 | CEU | Visitors | TYFCB | Sponsor |
|---|---|---|---|---|---|---|---|---|
| 2025-11 | 4/4 | 2 | 6 | 6 | 0 | 0 | 2,594 | 0 |
| 2025-12 | 5/5 | 4 | 1 | 1 | 0 | 0 | 25,000 | 0 |
| 2026-01 | 4/4 | 1 | 2 | 0 | 0 | 0 | 0 | 0 |
| 2026-02 | 4/4 | 2 | 2 | 3 | 0 | 0 | 1,40,000 | 0 |
| 2026-03 | 2/4 | 2 | 1 | 1 | 0 | 0 | 1,000 | 0 |
| 2026-04 | 6/6 | 7 | 4 | 2 | 0 | 0 | 7,700 | 0 |
| **6mo sum** | **25/27** | **18** | **16** | **13** | **0** | **0** | **1,76,294** | **0** |

### Observations

- Attendance 92.6% in 88-96 bucket (5 pts) — boundary effect possible at 96%
- Threshold edge: 1-2-1 just below 0.5/wk

### BNI's per-component breakdown (to be filled in)

| Metric | BNI score | BNI underlying value | Notes |
|---|---|---|---|
| Attendance | ? | ? | |
| 1-2-1 | ? | ? | |
| CEU | ? | ? | |
| Referral | ? | ? | |
| TYFCB | ? | ? | |
| Visitor | ? | ? | |
| Sponsor | ? | ? | |
| **Total** | **27** | | |

### Decision / next action

_TBD — fill in once BNI breakdown is shared._

---

## Purvi Kotak  ·  BNI 75 → App 70  ·  Δ -5

**Status:** open

**Meta:** joinDate 2017-04-01  ·  status ACTIVE  ·  lifetimeSponsorships 13  ·  scored-sponsor-sum (6mo) 0  ·  data months 6 / 6

### Component scores (app)

| Metric | Score / Cap | Underlying value | App rule applied |
|---|---|---|---|
| Attendance | 10 / 10 | 100.0% (27/27 meetings 6mo) | ≥96% → 10 |
| 1-2-1 | 20 / 20 | 1.37/wk | bucket → 20 |
| CEU | 0 / 10 | 0.00/wk | bucket → 0 |
| Referral | 25 / 25 | 2.59/wk | bucket → 25 |
| TYFCB | 5 / 5 | ratio 88.29 | bucket → 5 |
| Visitor | 10 / 25 | 2 visitors 6mo | bucket → 10 |
| Sponsor | 0 / 5 | 0 sponsorships (scored sum 6mo) | <1 → 0 |
| **Total** | **70** | | |

### 6-month raw activity (per stored `RawActivityData`)

| Month | Att/Total | RefG | RefR | 1-2-1 | CEU | Visitors | TYFCB | Sponsor |
|---|---|---|---|---|---|---|---|---|
| 2025-11 | 4/4 | 12 | 3 | 5 | 0 | 0 | 60,430 | 0 |
| 2025-12 | 5/5 | 21 | 3 | 13 | 0 | 1 | 6,99,669 | 0 |
| 2026-01 | 4/4 | 14 | 6 | 7 | 0 | 1 | 16,07,155 | 0 |
| 2026-02 | 4/4 | 4 | 5 | 2 | 0 | 0 | 13,30,418 | 0 |
| 2026-03 | 4/4 | 7 | 4 | 4 | 0 | 0 | 1,45,201 | 0 |
| 2026-04 | 6/6 | 12 | 7 | 6 | 0 | 0 | 8,28,298 | 0 |
| **6mo sum** | **27/27** | **70** | **28** | **37** | **0** | **2** | **46,71,171** | **0** |

### Observations

- Sponsor mismatch: lifetimeSponsorships=13, scored sum=0

### BNI's per-component breakdown (to be filled in)

| Metric | BNI score | BNI underlying value | Notes |
|---|---|---|---|
| Attendance | ? | ? | |
| 1-2-1 | ? | ? | |
| CEU | ? | ? | |
| Referral | ? | ? | |
| TYFCB | ? | ? | |
| Visitor | ? | ? | |
| Sponsor | ? | ? | |
| **Total** | **75** | | |

### Decision / next action

_TBD — fill in once BNI breakdown is shared._

---

## Stavan Pandya  ·  BNI 75 → App 70  ·  Δ -5

**Status:** open

**Meta:** joinDate 2024-06-01  ·  status ACTIVE  ·  lifetimeSponsorships 5  ·  scored-sponsor-sum (6mo) 2  ·  data months 6 / 6

### Component scores (app)

| Metric | Score / Cap | Underlying value | App rule applied |
|---|---|---|---|
| Attendance | 5 / 10 | 92.6% (25/27 meetings 6mo) | 88–96% → 5 |
| 1-2-1 | 20 / 20 | 1.37/wk | bucket → 20 |
| CEU | 10 / 10 | 4.67/wk | bucket → 10 |
| Referral | 25 / 25 | 2.15/wk | bucket → 25 |
| TYFCB | 5 / 5 | ratio 115.62 | bucket → 5 |
| Visitor | 0 / 25 | 0 visitors 6mo | bucket → 0 |
| Sponsor | 5 / 5 | 2 sponsorships (scored sum 6mo) | ≥1 → 5 |
| **Total** | **70** | | |

### 6-month raw activity (per stored `RawActivityData`)

| Month | Att/Total | RefG | RefR | 1-2-1 | CEU | Visitors | TYFCB | Sponsor |
|---|---|---|---|---|---|---|---|---|
| 2025-11 | 3/4 | 7 | 11 | 5 | 0 | 0 | 0 | 0 |
| 2025-12 | 5/5 | 10 | 3 | 12 | 0 | 0 | 22,600 | 0 |
| 2026-01 | 3/4 | 6 | 3 | 3 | 0 | 0 | 1,23,500 | 1 |
| 2026-02 | 4/4 | 6 | 6 | 6 | 0 | 0 | 7,37,880 | 0 |
| 2026-03 | 4/4 | 12 | 2 | 4 | 0 | 0 | 3,88,316 | 0 |
| 2026-04 | 6/6 | 17 | 8 | 7 | 126 | 0 | 48,45,220 | 1 |
| **6mo sum** | **25/27** | **58** | **33** | **37** | **126** | **0** | **61,17,516** | **2** |

### Observations

- Sponsor mismatch: lifetimeSponsorships=5, scored sum=2
- Attendance 92.6% in 88-96 bucket (5 pts) — boundary effect possible at 96%

### BNI's per-component breakdown (to be filled in)

| Metric | BNI score | BNI underlying value | Notes |
|---|---|---|---|
| Attendance | ? | ? | |
| 1-2-1 | ? | ? | |
| CEU | ? | ? | |
| Referral | ? | ? | |
| TYFCB | ? | ? | |
| Visitor | ? | ? | |
| Sponsor | ? | ? | |
| **Total** | **75** | | |

### Decision / next action

_TBD — fill in once BNI breakdown is shared._

---

## Tejas Shah  ·  BNI 45 → App 40  ·  Δ -5

**Status:** open

**Meta:** joinDate 2022-09-01  ·  status ACTIVE  ·  lifetimeSponsorships 0  ·  scored-sponsor-sum (6mo) 0  ·  data months 6 / 6

### Component scores (app)

| Metric | Score / Cap | Underlying value | App rule applied |
|---|---|---|---|
| Attendance | 10 / 10 | 96.3% (26/27 meetings 6mo) | ≥96% → 10 |
| 1-2-1 | 5 / 20 | 0.44/wk | bucket → 5 |
| CEU | 0 / 10 | 0.00/wk | bucket → 0 |
| Referral | 20 / 25 | 1.22/wk | bucket → 20 |
| TYFCB | 5 / 5 | ratio 40.86 | bucket → 5 |
| Visitor | 0 / 25 | 0 visitors 6mo | bucket → 0 |
| Sponsor | 0 / 5 | 0 sponsorships (scored sum 6mo) | <1 → 0 |
| **Total** | **40** | | |

### 6-month raw activity (per stored `RawActivityData`)

| Month | Att/Total | RefG | RefR | 1-2-1 | CEU | Visitors | TYFCB | Sponsor |
|---|---|---|---|---|---|---|---|---|
| 2025-11 | 4/4 | 4 | 3 | 0 | 0 | 0 | 10,21,257 | 0 |
| 2025-12 | 5/5 | 5 | 8 | 3 | 0 | 0 | 3,46,472 | 0 |
| 2026-01 | 3/4 | 4 | 5 | 2 | 0 | 0 | 2,41,388 | 0 |
| 2026-02 | 4/4 | 19 | 2 | 2 | 0 | 0 | 1,73,805 | 0 |
| 2026-03 | 4/4 | 0 | 4 | 1 | 0 | 0 | 1,28,150 | 0 |
| 2026-04 | 6/6 | 1 | 6 | 4 | 0 | 0 | 2,50,913 | 0 |
| **6mo sum** | **26/27** | **33** | **28** | **12** | **0** | **0** | **21,61,985** | **0** |

### Observations

- Threshold edge: Referral just below 1.25/wk

### BNI's per-component breakdown (to be filled in)

| Metric | BNI score | BNI underlying value | Notes |
|---|---|---|---|
| Attendance | ? | ? | |
| 1-2-1 | ? | ? | |
| CEU | ? | ? | |
| Referral | ? | ? | |
| TYFCB | ? | ? | |
| Visitor | ? | ? | |
| Sponsor | ? | ? | |
| **Total** | **45** | | |

### Decision / next action

_TBD — fill in once BNI breakdown is shared._

---

## Viral Shah  ·  BNI 90 → App 85  ·  Δ -5

**Status:** open

**Meta:** joinDate 2025-05-01  ·  status ACTIVE  ·  lifetimeSponsorships 12  ·  scored-sponsor-sum (6mo) 2  ·  data months 6 / 6

### Component scores (app)

| Metric | Score / Cap | Underlying value | App rule applied |
|---|---|---|---|
| Attendance | 10 / 10 | 100.0% (27/27 meetings 6mo) | ≥96% → 10 |
| 1-2-1 | 20 / 20 | 1.19/wk | bucket → 20 |
| CEU | 10 / 10 | 1.19/wk | bucket → 10 |
| Referral | 25 / 25 | 1.30/wk | bucket → 25 |
| TYFCB | 5 / 5 | ratio 292.87 | bucket → 5 |
| Visitor | 10 / 25 | 2 visitors 6mo | bucket → 10 |
| Sponsor | 5 / 5 | 2 sponsorships (scored sum 6mo) | ≥1 → 5 |
| **Total** | **85** | | |

### 6-month raw activity (per stored `RawActivityData`)

| Month | Att/Total | RefG | RefR | 1-2-1 | CEU | Visitors | TYFCB | Sponsor |
|---|---|---|---|---|---|---|---|---|
| 2025-11 | 4/4 | 4 | 16 | 1 | 0 | 0 | 1,02,931 | 0 |
| 2025-12 | 5/5 | 6 | 19 | 7 | 0 | 1 | 90,208 | 0 |
| 2026-01 | 4/4 | 6 | 20 | 5 | 0 | 1 | 1,03,439 | 0 |
| 2026-02 | 4/4 | 4 | 7 | 5 | 8 | 0 | 3,22,666 | 1 |
| 2026-03 | 4/4 | 5 | 11 | 3 | 0 | 0 | 8,80,340 | 0 |
| 2026-04 | 6/6 | 10 | 23 | 11 | 24 | 0 | 1,39,96,278 | 1 |
| **6mo sum** | **27/27** | **35** | **96** | **32** | **32** | **2** | **1,54,95,862** | **2** |

### Observations

- Sponsor mismatch: lifetimeSponsorships=12, scored sum=2

### BNI's per-component breakdown (to be filled in)

| Metric | BNI score | BNI underlying value | Notes |
|---|---|---|---|
| Attendance | ? | ? | |
| 1-2-1 | ? | ? | |
| CEU | ? | ? | |
| Referral | ? | ? | |
| TYFCB | ? | ? | |
| Visitor | ? | ? | |
| Sponsor | ? | ? | |
| **Total** | **90** | | |

### Decision / next action

_TBD — fill in once BNI breakdown is shared._

---

## Dhrumil Shah  ·  BNI 45 → App 44  ·  Δ -1

**Status:** open

**Meta:** joinDate 2019-12-01  ·  status ACTIVE  ·  lifetimeSponsorships 9  ·  scored-sponsor-sum (6mo) 0  ·  data months 6 / 6

### Component scores (app)

| Metric | Score / Cap | Underlying value | App rule applied |
|---|---|---|---|
| Attendance | 5 / 10 | 92.6% (25/27 meetings 6mo) | 88–96% → 5 |
| 1-2-1 | 5 / 20 | 0.41/wk | bucket → 5 |
| CEU | 0 / 10 | 0.00/wk | bucket → 0 |
| Referral | 25 / 25 | 1.41/wk | bucket → 25 |
| TYFCB | 4 / 5 | ratio 27.28 | bucket → 4 |
| Visitor | 5 / 25 | 1 visitors 6mo | bucket → 5 |
| Sponsor | 0 / 5 | 0 sponsorships (scored sum 6mo) | <1 → 0 |
| **Total** | **44** | | |

### 6-month raw activity (per stored `RawActivityData`)

| Month | Att/Total | RefG | RefR | 1-2-1 | CEU | Visitors | TYFCB | Sponsor |
|---|---|---|---|---|---|---|---|---|
| 2025-11 | 4/4 | 3 | 13 | 3 | 0 | 0 | 25,100 | 0 |
| 2025-12 | 5/5 | 3 | 8 | 1 | 0 | 0 | 1,90,000 | 0 |
| 2026-01 | 4/4 | 7 | 7 | 1 | 0 | 0 | 3,42,600 | 0 |
| 2026-02 | 3/4 | 6 | 9 | 1 | 0 | 1 | 54,391 | 0 |
| 2026-03 | 4/4 | 9 | 17 | 2 | 0 | 0 | 5,60,740 | 0 |
| 2026-04 | 5/6 | 10 | 10 | 3 | 0 | 0 | 2,70,400 | 0 |
| **6mo sum** | **25/27** | **38** | **64** | **11** | **0** | **1** | **14,43,231** | **0** |

### Observations

- Sponsor mismatch: lifetimeSponsorships=9, scored sum=0
- Attendance 92.6% in 88-96 bucket (5 pts) — boundary effect possible at 96%

### BNI's per-component breakdown (to be filled in)

| Metric | BNI score | BNI underlying value | Notes |
|---|---|---|---|
| Attendance | ? | ? | |
| 1-2-1 | ? | ? | |
| CEU | ? | ? | |
| Referral | ? | ? | |
| TYFCB | ? | ? | |
| Visitor | ? | ? | |
| Sponsor | ? | ? | |
| **Total** | **45** | | |

### Decision / next action

_TBD — fill in once BNI breakdown is shared._

---

## Kaushal Patel  ·  BNI 43 → App 42  ·  Δ -1

**Status:** open

**Meta:** joinDate 2022-09-01  ·  status ACTIVE  ·  lifetimeSponsorships 0  ·  scored-sponsor-sum (6mo) 0  ·  data months 6 / 6

### Component scores (app)

| Metric | Score / Cap | Underlying value | App rule applied |
|---|---|---|---|
| Attendance | 10 / 10 | 100.0% (27/27 meetings 6mo) | ≥96% → 10 |
| 1-2-1 | 20 / 20 | 1.85/wk | bucket → 20 |
| CEU | 0 / 10 | 0.00/wk | bucket → 0 |
| Referral | 10 / 25 | 0.70/wk | bucket → 10 |
| TYFCB | 2 / 5 | ratio 4.41 | bucket → 2 |
| Visitor | 0 / 25 | 0 visitors 6mo | bucket → 0 |
| Sponsor | 0 / 5 | 0 sponsorships (scored sum 6mo) | <1 → 0 |
| **Total** | **42** | | |

### 6-month raw activity (per stored `RawActivityData`)

| Month | Att/Total | RefG | RefR | 1-2-1 | CEU | Visitors | TYFCB | Sponsor |
|---|---|---|---|---|---|---|---|---|
| 2025-11 | 4/4 | 2 | 3 | 5 | 0 | 0 | 0 | 0 |
| 2025-12 | 5/5 | 6 | 2 | 11 | 0 | 0 | 20,000 | 0 |
| 2026-01 | 4/4 | 1 | 3 | 5 | 0 | 0 | 0 | 0 |
| 2026-02 | 4/4 | 2 | 7 | 12 | 0 | 0 | 0 | 0 |
| 2026-03 | 4/4 | 3 | 1 | 6 | 0 | 0 | 2,01,500 | 0 |
| 2026-04 | 6/6 | 5 | 2 | 11 | 0 | 0 | 11,680 | 0 |
| **6mo sum** | **27/27** | **19** | **18** | **50** | **0** | **0** | **2,33,180** | **0** |

### Observations

- (no obvious flags — likely threshold-table difference)

### BNI's per-component breakdown (to be filled in)

| Metric | BNI score | BNI underlying value | Notes |
|---|---|---|---|
| Attendance | ? | ? | |
| 1-2-1 | ? | ? | |
| CEU | ? | ? | |
| Referral | ? | ? | |
| TYFCB | ? | ? | |
| Visitor | ? | ? | |
| Sponsor | ? | ? | |
| **Total** | **43** | | |

### Decision / next action

_TBD — fill in once BNI breakdown is shared._

---

## Saiyam Shah  ·  BNI 33 → App 32  ·  Δ -1

**Status:** open

**Meta:** joinDate 2024-08-01  ·  status ACTIVE  ·  lifetimeSponsorships 1  ·  scored-sponsor-sum (6mo) 0  ·  data months 6 / 6

### Component scores (app)

| Metric | Score / Cap | Underlying value | App rule applied |
|---|---|---|---|
| Attendance | 5 / 10 | 92.6% (25/27 meetings 6mo) | 88–96% → 5 |
| 1-2-1 | 15 / 20 | 0.93/wk | bucket → 15 |
| CEU | 0 / 10 | 0.00/wk | bucket → 0 |
| Referral | 10 / 25 | 0.70/wk | bucket → 10 |
| TYFCB | 2 / 5 | ratio 4.38 | bucket → 2 |
| Visitor | 0 / 25 | 0 visitors 6mo | bucket → 0 |
| Sponsor | 0 / 5 | 0 sponsorships (scored sum 6mo) | <1 → 0 |
| **Total** | **32** | | |

### 6-month raw activity (per stored `RawActivityData`)

| Month | Att/Total | RefG | RefR | 1-2-1 | CEU | Visitors | TYFCB | Sponsor |
|---|---|---|---|---|---|---|---|---|
| 2025-11 | 3/4 | 1 | 1 | 3 | 0 | 0 | 0 | 0 |
| 2025-12 | 5/5 | 5 | 0 | 0 | 0 | 0 | 3,500 | 0 |
| 2026-01 | 4/4 | 0 | 1 | 6 | 0 | 0 | 28,080 | 0 |
| 2026-02 | 4/4 | 7 | 4 | 4 | 0 | 0 | 0 | 0 |
| 2026-03 | 4/4 | 3 | 1 | 3 | 0 | 0 | 0 | 0 |
| 2026-04 | 5/6 | 3 | 4 | 9 | 0 | 0 | 2,00,000 | 0 |
| **6mo sum** | **25/27** | **19** | **11** | **25** | **0** | **0** | **2,31,580** | **0** |

### Observations

- Sponsor mismatch: lifetimeSponsorships=1, scored sum=0
- Attendance 92.6% in 88-96 bucket (5 pts) — boundary effect possible at 96%

### BNI's per-component breakdown (to be filled in)

| Metric | BNI score | BNI underlying value | Notes |
|---|---|---|---|
| Attendance | ? | ? | |
| 1-2-1 | ? | ? | |
| CEU | ? | ? | |
| Referral | ? | ? | |
| TYFCB | ? | ? | |
| Visitor | ? | ? | |
| Sponsor | ? | ? | |
| **Total** | **33** | | |

### Decision / next action

_TBD — fill in once BNI breakdown is shared._

---

## Vishakha Kataria  ·  BNI 54 → App 53  ·  Δ -1

**Status:** open

**Meta:** joinDate 2020-04-01  ·  status ACTIVE  ·  lifetimeSponsorships 4  ·  scored-sponsor-sum (6mo) 0  ·  data months 6 / 6

### Component scores (app)

| Metric | Score / Cap | Underlying value | App rule applied |
|---|---|---|---|
| Attendance | 10 / 10 | 100.0% (27/27 meetings 6mo) | ≥96% → 10 |
| 1-2-1 | 15 / 20 | 0.93/wk | bucket → 15 |
| CEU | 0 / 10 | 0.00/wk | bucket → 0 |
| Referral | 20 / 25 | 1.22/wk | bucket → 20 |
| TYFCB | 3 / 5 | ratio 13.52 | bucket → 3 |
| Visitor | 5 / 25 | 1 visitors 6mo | bucket → 5 |
| Sponsor | 0 / 5 | 0 sponsorships (scored sum 6mo) | <1 → 0 |
| **Total** | **53** | | |

### 6-month raw activity (per stored `RawActivityData`)

| Month | Att/Total | RefG | RefR | 1-2-1 | CEU | Visitors | TYFCB | Sponsor |
|---|---|---|---|---|---|---|---|---|
| 2025-11 | 4/4 | 4 | 4 | 9 | 0 | 0 | 3,34,931 | 0 |
| 2025-12 | 5/5 | 4 | 3 | 6 | 0 | 1 | 1,13,739 | 0 |
| 2026-01 | 4/4 | 5 | 3 | 0 | 0 | 0 | 1,37,711 | 0 |
| 2026-02 | 4/4 | 5 | 1 | 4 | 0 | 0 | 2,731 | 0 |
| 2026-03 | 4/4 | 7 | 2 | 3 | 0 | 0 | 82,911 | 0 |
| 2026-04 | 6/6 | 8 | 0 | 3 | 0 | 0 | 43,200 | 0 |
| **6mo sum** | **27/27** | **33** | **13** | **25** | **0** | **1** | **7,15,223** | **0** |

### Observations

- Sponsor mismatch: lifetimeSponsorships=4, scored sum=0
- Threshold edge: Referral just below 1.25/wk, TYFCB ratio just below 15

### BNI's per-component breakdown (to be filled in)

| Metric | BNI score | BNI underlying value | Notes |
|---|---|---|---|
| Attendance | ? | ? | |
| 1-2-1 | ? | ? | |
| CEU | ? | ? | |
| Referral | ? | ? | |
| TYFCB | ? | ? | |
| Visitor | ? | ? | |
| Sponsor | ? | ? | |
| **Total** | **54** | | |

### Decision / next action

_TBD — fill in once BNI breakdown is shared._

---

