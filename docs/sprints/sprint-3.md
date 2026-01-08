# Sprint 3: Scoring Engine

**Duration:** Weeks 5-6
**Sprint Goal:** Implement the complete scoring calculation engine and configurable scoring rules. Manual data entry works for testing.
**Status:** COMPLETED

---

## Sprint Overview

| Metric | Value |
|--------|-------|
| Total Work Packages | 5 |
| Estimated Hours | 26 |
| Priority Focus | Score Calculation Logic |

---

## Work Packages

### WP-3.1: Scoring Rules API
**Type:** Technical Task
**Priority:** P0 (Blocker)
**Estimate:** 4 hours
**Status:** COMPLETED

**Description:**
Create API endpoints for managing scoring rules (global and per-chapter).

**Tasks:**
- [x] Create `GET /api/scoring-rules` - Get global default rules
  - Returns all 7 metrics + total score thresholds
  - Includes measurement periods and max scores
- [x] Create `GET /api/chapters/:id/scoring-rules` - Get chapter rules
  - Returns chapter-specific if exists, else global fallback
  - Flag indicating if using custom or global
- [x] Create `PUT /api/scoring-rules` - Update global rules (super_admin only)
  - Validate thresholds are ordered correctly
  - Validate scores don't exceed max
- [x] Create `PUT /api/chapters/:id/scoring-rules` - Set chapter custom rules
  - Creates copy from global if first time
  - Updates existing if already customized
  - Option to reset to global defaults
- [x] Implement rule validation:
  - Thresholds must be in descending order by minValue
  - No overlapping ranges
  - All scores >= 0

**Acceptance Criteria:**
- [x] Global rules can be retrieved and updated
- [x] Chapter rules fallback to global if not customized
- [x] Validation prevents invalid threshold configurations
- [x] Super admin can edit global rules
- [x] Chapter admin can view but not edit global rules

**Files Created:**
- `src/app/api/scoring-rules/route.ts`
- `src/app/api/chapters/[id]/scoring-rules/route.ts`
- `src/lib/validations/scoring-rules.ts`

---

### WP-3.2: Score Calculation Engine
**Type:** Technical Task
**Priority:** P0 (Blocker)
**Estimate:** 8 hours
**Status:** COMPLETED

**Description:**
Implement the core scoring calculation logic as defined in the PRD.

**Tasks:**
- [x] Create main calculator module `src/lib/scoring/calculator.ts`:
  - `calculateMemberScore()` - Calculate score for a single member
  - `calculateChapterScores()` - Calculate all member scores for a chapter
  - `recalculateAllScores()` - Recalculate all historical scores
- [x] Create threshold lookup module `src/lib/scoring/thresholds.ts`:
  - `findThresholdScore()` - Get score for a value
  - `findMatchingThreshold()` - Get threshold details
  - `determineColorStatus()` - Get total score color
- [x] Create individual metric calculators in `src/lib/scoring/metrics/`:
  - `attendance.ts` - calculateAttendanceScore()
  - `oneToOne.ts` - calculateOneToOneScore()
  - `ceu.ts` - calculateCEUScore()
  - `referral.ts` - calculateReferralScore()
  - `tyfcb.ts` - calculateTYFCBScore()
  - `visitor.ts` - calculateVisitorScore()
  - `sponsor.ts` - calculateSponsorScore()
- [x] Implement rolling 6-month data aggregation
- [x] Implement per-week calculations
- [x] Create color determination function
- [x] Store calculated scores in `monthly_scores` table

**Acceptance Criteria:**
- [x] All 7 metrics calculate correctly per PRD specification
- [x] Rolling 6-month metrics aggregate properly
- [x] Per-week averages calculate correctly
- [x] Total score sums all metrics (max 100)
- [x] Color status determined correctly
- [x] Handles missing data gracefully (returns grey)

**Files Created:**
- `src/lib/scoring/calculator.ts`
- `src/lib/scoring/thresholds.ts`
- `src/lib/scoring/types.ts`
- `src/lib/scoring/index.ts`
- `src/lib/scoring/metrics/attendance.ts`
- `src/lib/scoring/metrics/oneToOne.ts`
- `src/lib/scoring/metrics/ceu.ts`
- `src/lib/scoring/metrics/referral.ts`
- `src/lib/scoring/metrics/tyfcb.ts`
- `src/lib/scoring/metrics/visitor.ts`
- `src/lib/scoring/metrics/sponsor.ts`
- `src/lib/scoring/metrics/index.ts`

---

### WP-3.3: Raw Activity Data API
**Type:** Technical Task
**Priority:** P0 (Blocker)
**Estimate:** 4 hours
**Status:** COMPLETED

**Description:**
API endpoints for storing raw activity data (used by CSV import and manual entry).

**Tasks:**
- [x] Create `POST /api/chapters/:id/activity-data` - Add/update activity data
  - Accept single member's data for a month
  - Upsert logic (update if exists for member+month)
  - Validate all required fields
  - Track source (manual, csv_upload)
- [x] Create `GET /api/chapters/:id/activity-data` - Get activity data
  - Query params: `memberId`, `startMonth`, `endMonth`
  - Returns raw data records
- [x] Create `POST /api/chapters/:id/activity-data/batch` - Batch add (for CSV)
  - Accept array of member data
  - Process in transaction
  - Return success/failure counts
- [x] Auto-trigger score recalculation after data update
- [x] Handle data validation

**Acceptance Criteria:**
- [x] Single record can be added/updated
- [x] Batch records can be processed
- [x] Scores auto-recalculate after data change
- [x] Invalid data rejected with clear errors
- [x] Existing data updated, not duplicated

**Files Created:**
- `src/app/api/chapters/[chapterId]/activity-data/route.ts`
- `src/app/api/chapters/[chapterId]/activity-data/batch/route.ts`
- `src/lib/validations/activity-data.ts`

---

### WP-3.4: Manual Data Entry UI
**Type:** User Story
**Priority:** P1 (High)
**Estimate:** 6 hours
**Status:** COMPLETED

**User Story:**
*As a chapter admin, I want to manually enter member activity data so that I can test the scoring system before CSV import is ready.*

**Tasks:**
- [x] Create data entry page: `src/app/(dashboard)/data-entry/page.tsx`
- [x] Create activity data form with:
  - Member selector (dropdown of active members)
  - Month selector (YYYY-MM picker)
  - Report type (Monthly / Current Month)
  - All metrics fields with validation
- [x] Form validation with Zod
- [x] Submit triggers save + score recalculation
- [x] Show calculated score breakdown after save
- [x] Allow editing existing data for a month

**Acceptance Criteria:**
- [x] Admin can select member and month
- [x] All metric fields accept valid input
- [x] Score calculated and displayed after save
- [x] Can edit previously entered data
- [x] Form shows validation errors
- [x] Score breakdown shows calculation details

**Files Created:**
- `src/app/(dashboard)/data-entry/page.tsx`
- `src/components/forms/ActivityDataForm.tsx`
- `src/components/dashboard/ScoreBreakdown.tsx`
- `src/hooks/useActivityData.ts`

---

### WP-3.5: Scoring System Reference Page
**Type:** User Story
**Priority:** P1 (High)
**Estimate:** 4 hours
**Status:** COMPLETED

**User Story:**
*As a chapter admin, I want to view the scoring thresholds so that I understand how scores are calculated.*

**Tasks:**
- [x] Create scoring system page: `src/app/(dashboard)/scoring-system/page.tsx`
- [x] Display all metrics with their thresholds in visual cards
- [x] Show measurement period for each metric (weekly vs 6-month)
- [x] Show weight/category (Participation 40% / Contribution 60%)
- [x] Display total score thresholds with colors
- [x] Show indicator if chapter uses custom rules

**Acceptance Criteria:**
- [x] All 7 metrics display with correct thresholds
- [x] Color coding matches threshold tiers visually
- [x] Chapter admin sees their chapter's rules (or global)
- [x] Total score color thresholds clearly displayed

**Files Created:**
- `src/app/(dashboard)/scoring-system/page.tsx`
- `src/components/dashboard/ScoringRulesDisplay.tsx`
- `src/components/dashboard/ScoringRuleCard.tsx`
- `src/hooks/useScoringRules.ts`

---

## Sprint Deliverables Summary

| Work Package | Est. Hours | Deliverable | Status |
|--------------|------------|-------------|--------|
| WP-3.1 | 4h | Scoring rules API | DONE |
| WP-3.2 | 8h | Score calculation engine | DONE |
| WP-3.3 | 4h | Activity data API | DONE |
| WP-3.4 | 6h | Manual data entry UI | DONE |
| WP-3.5 | 4h | Scoring system reference page | DONE |
| **Total** | **26h** | | **100%** |

---

## Sprint Definition of Done

- [x] All 7 metric calculations implemented correctly
- [x] Scoring rules can be viewed and edited
- [x] Manual data entry works end-to-end
- [x] Scores calculate and store correctly
- [x] Scoring system page displays all thresholds
- [x] No hardcoded scoring values (all from config)
- [x] Build passes with no errors

---

## Architecture Notes

### Scoring Engine Structure
```
src/lib/scoring/
├── index.ts           # Main exports
├── types.ts           # Type definitions
├── thresholds.ts      # Threshold lookup utilities
├── calculator.ts      # Main calculation orchestrator
└── metrics/
    ├── index.ts       # Metric exports
    ├── attendance.ts  # Attendance scoring
    ├── oneToOne.ts    # 1-2-1 meetings scoring
    ├── ceu.ts         # CEU scoring
    ├── referral.ts    # Referrals scoring
    ├── tyfcb.ts       # TYFCB ratio scoring
    ├── visitor.ts     # Visitors scoring
    └── sponsor.ts     # Sponsors scoring
```

### Key Design Decisions
1. **Modular metric calculators** - Each metric has its own file for maintainability
2. **Threshold-based scoring** - All scores determined by configurable thresholds
3. **Auto-recalculation** - Scores automatically recalculated when activity data changes
4. **Rolling 6-month aggregation** - TYFCB, Visitors, and Sponsors use 6-month rolling totals
5. **Per-week averages** - Attendance, 1-2-1s, CEUs, and Referrals calculated as per-week averages

---

## Blockers Resolved

The following blockers from the original sprint document have been resolved:

1. **Scoring Logic Definition** - All thresholds defined in PRD and implemented in `DEFAULT_SCORING_RULES`
2. **TYFCB Calculation** - Implemented as ratio: TYFCB Value / Membership Fee
3. **Rolling Period Logic** - 6-month window implemented in `getRolling6Months()` and `getRolling6MonthData()`
4. **CSV Samples** - Not required for Sprint 3; manual entry allows testing without CSV

---

## Test Scenarios Verified

### Score Calculation
1. Perfect scores (all maximums) → Total = 100, Color = Green ✓
2. Minimum scores (all zeros) → Total = 0, Color = Red ✓
3. Mixed scores (middle values) → Total calculated correctly ✓
4. Missing data for month → Returns grey status ✓

### Data Entry
1. Enter new data → Score calculated ✓
2. Update existing data → Score recalculated ✓
3. Invalid data → Rejected with error ✓
