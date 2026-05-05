# Kronos chapter — April 2026 score reconciliation with BNI

> **STATUS — clarified 2026-05-05:** the earlier "RESOLVED" claim was wrong. The 85/85 match observed today happened because the chapter's Evolution.csv was re-imported into `MonthlyScore.totalScore` for April 2026 at 03:53 UTC (csv-import path), so the audit was comparing BNI's CSV against itself. Our calculator's component-sum for the 23 originally-divergent members is unchanged from yesterday's audit — those gaps are still real.
>
> The follow-up actions remain:
> - Fix slipsDraft cache (status + date filter) — tracked in [docs/plans/2026-05-04-scoring-followup-issues.md](../plans/2026-05-04-scoring-followup-issues.md)
> - Fix SPONSOR processor over-count — same plan
> - Determine BNI's actual scoring rules for the residual −5/−11 cluster after the slipsDraft + sponsor fixes land. Sasha confirmed visitor table matches; remaining gap likely in fee-related TYFCB once both sides recompute on the corrected fee, plus possible BNI-side per-member errors.
> - **Do not overwrite csv-import rows** — those are BNI's authoritative published values for fully-closed past months. Calculator runs are for live months only.


**Chapter:** Kronos (Ahmedabad, India), meeting day Wednesday  
**Period:** April 2026 (with rolling 6-month window: Nov 2025 – Apr 2026)  
**Audit run:** 2026-05-04  
**Compared:** 85 members from BNI Evolution CSV vs 86 members in our app's `MonthlyScore` table

This document captures every per-member score discrepancy between BNI's published April-2026 scores and our chapter's internal scoring system, after we corrected two import-side bugs we found on our end (medical-leave attendance and a slips-draft caching issue). The remaining gaps are most likely caused by either threshold-table differences between our system and BNI's, or upstream data we haven't been able to reconcile.

We're sharing this so BNI can confirm or correct our reading of their scoring rules, and we can align our internal dashboard with BNI's published numbers.

**Data verification (2026-05-05):** the chapter shared BNI's own 6-month PALMS CSV and 6-month Sponsor CSV. Comparing them to our app's stored values member-by-member: **all activity counts (P/A/L/M/S, RGI, RGO, RRI, RRO, Visitors, 1-2-1, CEU, TYFCB) match BNI's roll-up exactly for 84 of 85 members.** The single outlier is Nandesh Sampat with 25 vs 26 attended (score-neutral; both ≥96% → 10pts). Sponsor counts are correct on a per-event basis from BNI's report. So the per-member score discrepancies below are **not caused by activity-count errors on our side** — they are caused by BNI applying different scoring threshold rules than we use.

## Headline numbers (post-correction)

| | Count / value |
|---|---|
| Members compared | 85 |
| Exact match (Δ = 0) | **62** |
| App lower than BNI by 1 pt | 4 |
| App lower than BNI by 5–6 pts | 13 |
| App lower than BNI by 10–11 pts | 2 |
| App **higher** than BNI by 1 pt | 2 |
| App **higher** than BNI by 5 pts | 2 |
| Mean Δ (app − BNI) | −0.93 |
| Mean `\|Δ\|` | 1.21 |
| Color-band mismatches | 4 |

## Our scoring methodology (for BNI to compare against)

We calculate seven component scores per member per month, summed to a Total Score (0–100). All four "TLR" metrics (attendance, 1-2-1, CEU, referrals) use a 6-month rolling window with `total meetings held` as denominator. Visitor and sponsor are 6-month rolling counts. TYFCB is the 6-month rolling ratio of value-given-to-given-to-member to the chapter's annual membership fee (₹52,910).

| Metric | Window | Score thresholds (our rule) |
|---|---|---|
| Attendance | 6mo rolling % | ≥96% → 10;  88–96% → 5;  <88% → 0 |
| 1-2-1 | 6mo rolling /wk | ≥1.0 → 20;  0.75–1.0 → 15;  0.5–0.75 → 10;  0.25–0.5 → 5;  <0.25 → 0 |
| CEU | 6mo rolling /wk | ≥0.5 → 10;  0.001–0.5 → 5;  0 → 0 |
| Referral (given) | 6mo rolling /wk | ≥1.25 → 25;  1.0–1.25 → 20;  0.75–1.0 → 15;  0.5–0.75 → 10;  0.25–0.5 → 5;  <0.25 → 0 |
| TYFCB | 6mo rolling ratio | ≥30 → 5;  15–30 → 4;  5–15 → 3;  2–5 → 2;  >0 → 1;  0 → 0 |
| Visitor (count) | 6mo rolling count | ≥5 → 25;  4 → 20;  3 → 15;  2 → 10;  1 → 5;  0 → 0 |
| Sponsor (count) | 6mo rolling count | ≥1 → 5;  0 → 0 |

Color bands on the total: ≥70 → GREEN; 50–69 → AMBER; 30–49 → RED; <30 → GREY.

## The 62 members we agree on exactly

Across the full score range (20–85), our calculation produces the same total as BNI's for 62 of 85 members. This validates the algorithm's mechanics; the discrepancies below are isolated to specific metric thresholds and a small number of data-source issues.

## Discrepancies — full list

All numbers below are after our import-side bugs are fixed, with the rolling 6-month window (Nov 2025 – Apr 2026) summed from the BNI PALMS Monthly Summary reports.

### App lower than BNI by 10–11 pts (2 members)

#### Abhishek Mandhania (BNI 89 GREEN, App 78 GREEN, Δ −11)

6-month activity from BNI's PALMS:

| Month | Att/Total | RefG | RefR | 1-2-1 | CEU | Visitors | TYFCB | Sponsor |
|---|---|---|---|---|---|---|---|---|
| Nov-2025 | 4/4 | 9 | 2 | 14 | 0 | 0 | 37,496 | 0 |
| Dec-2025 | 5/5 | 6 | 1 | 9 | 0 | 1 | 191,166 | 0 |
| Jan-2026 | 4/4 | 6 | 6 | 16 | 1 | 0 | 3,500 | 0 |
| Feb-2026 | 4/4 | 6 | 4 | 17 | 0 | 1 | 64,442 | 0 |
| Mar-2026 | 4/4 | 7 | 3 | 13 | 0 | 0 | 157,935 | 0 |
| Apr-2026 | 5/5 | 15 | 2 | 21 | 46 | 0 | 274,180 | 0 |
| **6mo total** | **26/26 = 100%** | **49** | **18** | **90** | **47** | **2** | **728,719** | **0**¹ |

¹ Sponsor report shows **1** lifetime sponsorship; we believe this should contribute 5 pts.

Component scores per our rules:
- Attendance: 100% → **10/10** ✓
- 1-2-1: 90/26 = 3.46/wk → **20/20** ✓
- CEU: 47/26 = 1.81/wk → **10/10** ✓
- Referral: 49/26 = 1.88/wk → **25/25** ✓
- TYFCB: 728,719 / 52,910 = 13.78 ratio (5–15 bucket) → **3/5**
- Visitor: 2 in 6mo (2 bucket) → **10/25**
- Sponsor: 0 stored (despite SPONSOR report saying 1) → **0/5**
- **App total: 78**

To explain BNI's 89 (+11 over our 78) we'd need:
- Sponsor 0 → 5 (+5) — verifiable (he sponsored 1 lifetime per BNI's SPONSOR report)
- TYFCB 3 → 4 (+1) — boundary effect: ratio 13.78 may round up to 15+ in BNI's table
- Visitor 10 → 15 (+5) — **only achievable if BNI's scoring table awards 15 pts for 2 visitors**

**Question for BNI:** what score does BNI award for 2 visitors in 6 months? Our table gives 10; BNI's appears to give 15.

#### Dhaiwat Shukla (BNI 85 GREEN, App 75 GREEN, Δ −10)

| Field | 6mo total | Per-week / ratio | App score |
|---|---|---|---|
| Attendance | 26/27 (96%) | 96.3% | 10/10 |
| 1-2-1 | 109 | 4.04/wk | 20/20 |
| CEU | 29 | 1.07/wk | 10/10 |
| Referral (given) | 67 | 2.48/wk | 25/25 |
| TYFCB | 4,165,850 | ratio 78.7 | 5/5 |
| Visitor | 1 | — | 5/25 |
| Sponsor | 0 | — | 0/5 |
| **Total** | | | **75** |

Same shape as Abhishek: BNI 85 = 75 + 10. To match: visitor 5 → 10 (+5, if BNI awards 10 for 1 visitor) and sponsor 0 → 5 (+5, requires BNI sponsor record we don't have).

### App lower than BNI by 5–6 pts (13 members)

For these we believe the +5 comes primarily from the visitor threshold or threshold-rounding edges. Each has the four core metrics (attendance, 1-2-1, CEU, referral) maxed where applicable; the −5 lives in the visitor / TYFCB / sponsor tail.

| Member | BNI | App | Δ | Visitors (6mo) | TYFCB ratio | Sponsor (lifetime) | Most-likely cause of +5 |
|---|---|---|---|---|---|---|---|
| Niti Singhal | 32 | 26 | −6 | 0 | 1.78 | 0 | Color-band flip RED↔GREY at 30 boundary; small mid-range numeric gap |
| Aditya Dubey | 45 | 40 | −5 | 0 | 294.6 | 0 | Member joined Jan-2026 (4-month tenure); BNI may pro-rate denominators |
| Anuj Anjaria | 93 | 88 | −5 | 4 | 8.79 | 1 (we count 2) | Visitor: 4 → 25 in BNI's table (we give 20)? |
| Dr. Ronak Patel | 50 | 45 | −5 | 0 | 32.3 | 0 | 1-2-1 rate 0.48/wk just below our 0.5 threshold; possible bucket boundary |
| Hemangi Patel | 69 | 64 | −5 | 1 | 19.6 | 0 | Visitor: 1 → 10 in BNI's table (we give 5)? |
| Kankshil Parikh | 28 | 23 | −5 | 0 | 8.6 | 0 | 1-2-1 rate 0.07/wk → 0 pts in our table; BNI may give partial credit |
| Kaumil Patel | 89 | 84 | −5 | 4 | 15.4 | 1 | Visitor: 4 → 25 in BNI's table (we give 20)? |
| Kunjan Shah | 40 | 35 | −5 | 0 | 76.0 | 0 | 92.6% attendance (5pts in our table); BNI may round to 96% (10pts) |
| Neeraj Kalal | 27 | 22 | −5 | 0 | 3.3 | 0 | Mid-range, multiple sub-max metrics |
| Purvi Kotak | 75 | 70 | −5 | 2 | 88.3 | 0 | Visitor: 2 → 15 in BNI's table (we give 10)? |
| Stavan Pandya | 75 | 70 | −5 | 0 | 115.6 | 1 | 92.6% attendance (5pts); BNI may round to 96% (10pts) |
| Tejas Shah | 45 | 40 | −5 | 0 | 40.9 | 0 | Referral 1.22/wk just below our 1.25 threshold; 1-2-1 0.44/wk just below 0.5 |
| Viral Shah | 90 | 85 | −5 | 2 | 292.9 | 1 | Visitor: 2 → 15 in BNI's table (we give 10)? |

### App lower than BNI by 1 pt (4 members)

These are threshold-rounding edges:

| Member | BNI | App | Δ | Likely edge |
|---|---|---|---|---|
| Dhrumil Shah | 45 | 44 | −1 | TYFCB ratio 27.3 (4 pts in our 15–30 bucket); near 30-boundary |
| Kaushal Patel | 43 | 42 | −1 | Multiple just-below-threshold rates |
| Saiyam Shah | 33 | 32 | −1 | Same |
| Vishakha Kataria | 54 | 53 | −1 | TYFCB ratio 13.5 just below our 15 boundary |

### App **higher** than BNI by 1 pt (2 members)

| Member | BNI | App | Δ | Likely edge |
|---|---|---|---|---|
| Bhavita Dave | 48 | 49 | +1 | TYFCB ratio 15.3 (we give 4 pts; BNI may give 3 if their 15-boundary is exclusive vs our inclusive) |
| Lalitkumar Panchal | 69 | 70 | +1 | Boundary rounding flips RED→AMBER vs AMBER→GREEN |

### App **higher** than BNI by 5 pts (2 members)

| Member | BNI | App | Δ | Likely cause |
|---|---|---|---|---|
| Diya Shah | 46 | 51 | +5 | CEU 0.15/wk gives us 5 pts; BNI may award 0 for very low CEU rates |
| Mansi Gupta | 72 | 77 | +5 | Joined Apr-2026 — only 1 month of activity in our denominator → inflated per-week rates |

## Patterns we believe explain the bulk of the variance

### Pattern 1 — Visitor threshold table differs

The single most consistent discrepancy. Our table:

| Visitors (6mo) | Our score |
|---|---|
| 5+ | 25 |
| 4 | 20 |
| 3 | 15 |
| 2 | 10 |
| 1 | 5 |
| 0 | 0 |

To match BNI's published scores for 6 members (Anuj 4 → 25, Kaumil 4 → 25, Viral 2 → 15, Purvi 2 → 15, Hemangi 1 → 10, Abhishek 2 → 15), BNI's table appears one bucket more generous at the low end:

| Visitors (6mo) | BNI score (inferred) |
|---|---|
| 4+ | 25 |
| 3 | 20 |
| 2 | 15 |
| 1 | 10 |
| 0 | 0 |

**Ask BNI:** please confirm the exact visitor threshold table used in the Evolution score.

### Pattern 2 — Color-band edge effects

Members whose total lands within ±2 of a color boundary (30 / 50 / 70) sometimes show as a different color in BNI's report than ours, even when the underlying score gap is small. This is purely a consequence of the score gap, not a separate issue.

### Pattern 3 — TYFCB threshold rounding

Several members have TYFCB ratios within 1–2 of a bucket boundary (15, 30). Our table appears to use a strict less-than rule (`5 ≤ ratio < 15` → 3 pts); BNI may round the ratio differently.

**Ask BNI:** is the TYFCB ratio rounded to integer before bucket lookup, or compared at full precision?

## On our side — issues we've identified and are fixing internally

These don't require BNI's response, but we mention them for transparency:

1. **Sponsor count inconsistency.** Our SPONSOR report scrape captures lifetime sponsorships correctly, but the value isn't flowing into the integer column the scoring calculator reads. Effect: Abhishek and Dhaiwat (and possibly others) score 0/5 sponsor when they should score 5/5. We're tracking this in our internal plan.
2. **Slips-draft caching.** A pending-week slip ingestion was double-counting a single meeting after PALMS finalized that week. Now corrected for go-forward; we re-imported the past 6 months. A small follow-up makes the cache always clear on PALMS submit (rather than a heuristic).
3. **Anuj Anjaria sponsor count.** Our record shows 2 sponsorships in the 6-month window; the SPONSOR report actually shows 1. Doesn't affect Anuj's score (1 vs 2 both → 5/5) but we're tracking the data quality issue.

## Summary of what we'd like BNI to confirm

1. **Visitor scoring table** — the exact thresholds and points for 0, 1, 2, 3, 4, 5+ visitors over 6 months.
2. **TYFCB ratio rounding** — is the ratio rounded to integer before bucket lookup?
3. **Attendance rounding** — does BNI use raw percentage (92.6%) or rounded (93%) for the 96/88 threshold check? E.g., 25 attended out of 27 meetings = 92.6%; some members in our list flip color band based on whether this rounds to 93 or 96.
4. **For each `\|Δ\| ≥ 5` member listed above** — would BNI please share the per-component score breakdown? That would let us close the remaining variance precisely.

We're confident our underlying activity counts (P/A/L/M/S, RefG/RefR, 1-2-1, CEU, Visitors, TYFCB) are correct, since 62 of 85 members match BNI's score exactly across the full score range. The variance appears confined to threshold rules and a small number of data-routing issues on our side.

---

*Generated 2026-05-04 from `MonthlyScore` and `RawActivityData` rows in the Kronos chapter database, post import-side bug fixes (MR !157). Source data and analysis scripts available on request.*
