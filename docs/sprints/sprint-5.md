# Sprint 5: Excel Import System

**Duration:** Weeks 9-10
**Sprint Goal:** Build the complete Excel import system for BNI Connect reports with column mapping, validation, and preview functionality.
**Status:** COMPLETED

---

## Sprint Overview

| Metric | Value |
|--------|-------|
| Total Work Packages | 6 |
| Estimated Hours | 27 |
| Priority Focus | Data Import Pipeline |

---

## Report Types Identified

Based on analysis of actual BNI Connect exports:

### 1. PALMS Report (Primary Monthly Data)
**File:** `Chapter_Summary_PALMS_Report_*.xls`
**Format:** XLS (Excel 97-2003)
**Header Row:** 8 (0-indexed)
**Data Start:** Row 9

| Column | System Field | Notes |
|--------|--------------|-------|
| First Name | firstName | Combined with lastName for matching |
| Last Name | lastName | |
| P | presentCount | Meetings attended |
| A | absentCount | For calculating attendance % |
| L, M, S | (other codes) | Late, Medical, etc. |
| RGI | referralsGivenInside | |
| RGO | referralsGivenOutside | |
| RRI | referralsReceivedInside | Not used for scoring |
| RRO | referralsReceivedOutside | Not used for scoring |
| V | visitors | Visitors invited |
| 1-2-1 | oneToOnes | |
| TYFCB | tyfcbValue | Currency value |
| CEU | ceus | |

### 2. Slips Audit Report (Current Week Supplement)
**File:** `Slips_Audit_Report_*.xls`
**Format:** XLS (Excel 97-2003)
**Header Row:** 3
**Data Start:** Row 4

| Column | Purpose |
|--------|---------|
| From | Giver name (for referrals, 1-2-1s) |
| To | Receiver name (for TYFCB) |
| Slip Type | "Referral", "One-to-One", "CEU" |
| Inside/Outside | Tier classification |
| TYFCB Amount | Value when applicable |
| CEU Credits | Credits when applicable |

**Aggregation:** Count by "From" member for referrals/1-2-1s, sum TYFCB by "To" member.

### 3. Sponsor Report (Sponsorship Data)
**File:** `Chapter-Sponsor-Report_*.xls`
**Format:** XLS (Excel 97-2003)
**Header Row:** 7
**Data Start:** Row 8

| Column | Purpose |
|--------|---------|
| Sponsor First Name | |
| Sponsor Last Name | Sponsor member |
| Total Members Sponsored | Count (may include other chapters) |
| Application Date | Filter by date range |

**Usage:** Count sponsors by member within the reporting period.

---

## Work Packages

### WP-5.1: Excel Parser Implementation
**Type:** Technical Task
**Priority:** P0 (Blocker)
**Estimate:** 4 hours

**Description:**
Create Excel parsing utilities using xlsx library.

**Tasks:**
- [x] Create `src/lib/import/excel-parser.ts`
- [x] Implement report type detection:
  - PALMS Report: Detect "Chapter ► Summary PALMS" in row 0
  - Slips Audit: Detect "Slips Audit Report" in row 0
  - Sponsor Report: Detect "Chapter ► Sponsor Report" in row 0
- [x] Parse PALMS report structure:
  - Extract chapter name from metadata
  - Extract date range (From/To in rows 5-6)
  - Parse member data starting at row 9
- [x] Parse Slips Audit structure:
  - Parse transactions starting at row 4
  - Aggregate by member name
- [x] Parse Sponsor report structure:
  - Parse sponsorship records starting at row 8
  - Filter by date range
- [x] Handle Excel date serial numbers (convert to YYYY-MM format)

**Acceptance Criteria:**
- [x] Detects report type automatically
- [x] Parses all three report types correctly
- [x] Handles Excel date format conversion
- [x] Returns structured data with member names normalized

**Files to Create:**
- `src/lib/import/excel-parser.ts`
- `src/lib/import/report-types.ts`
- `src/types/import.ts`

---

### WP-5.2: Member Matching System
**Type:** Technical Task
**Priority:** P0 (Blocker)
**Estimate:** 4 hours

**Description:**
Match imported names to existing members in the database.

**Tasks:**
- [x] Create `src/lib/import/member-matcher.ts`
- [x] Implement name normalization:
  - Trim whitespace
  - Normalize case
  - Handle multiple spaces
- [x] Implement matching strategies:
  1. Exact match on normalized name
  2. First + Last name match separately
  3. Fuzzy match with Levenshtein distance threshold
- [x] Track match confidence: exact, fuzzy, no-match
- [x] For no-matches, suggest closest options
- [x] Filter to only chapter members (ignore external names in Slips)

**Acceptance Criteria:**
- [x] Matches 90%+ of names automatically
- [x] Case-insensitive matching
- [x] Handles name variations (extra spaces, etc.)
- [x] Reports unmatched names clearly

**Files to Create:**
- `src/lib/import/member-matcher.ts`
- `src/lib/import/fuzzy-match.ts`

---

### WP-5.3: Import API Endpoint
**Type:** Technical Task
**Priority:** P0 (Blocker)
**Estimate:** 5 hours

**Description:**
Create API endpoint for processing Excel imports.

**Tasks:**
- [x] Create `POST /api/chapters/:chapterId/import`
- [x] Accept multipart form data:
  - `palmsFile`: PALMS report (required)
  - `slipsFile`: Slips Audit report (optional, for current month)
  - `sponsorFile`: Sponsor report (optional)
  - `reportMonth`: "2024-12" format (required)
  - `weeksInPeriod`: Number of weeks in reporting period (required)
- [x] Process flow:
  1. Parse PALMS file → Extract member data
  2. If Slips file provided → Parse and aggregate
  3. If Sponsor file provided → Parse and count
  4. Match members to database
  5. Calculate derived values (attendance %, per-week metrics)
  6. Upsert raw_activity_data
  7. Trigger score recalculation
  8. Return results summary
- [x] Handle partial success with detailed error reporting

**Response:**
```typescript
{
  success: true,
  data: {
    importId: "uuid",
    reportMonth: "2024-12",
    membersProcessed: 77,
    membersMatched: 75,
    membersUnmatched: 2,
    unmatchedNames: ["John Unknown", "Jane Doe"],
    dataImported: {
      fromPalms: 75,
      fromSlips: 45,
      sponsorsUpdated: 12
    },
    scoresRecalculated: 75
  }
}
```

**Files to Create:**
- `src/app/api/chapters/[chapterId]/import/route.ts`
- `src/lib/import/processor.ts`
- `src/lib/import/validator.ts`

---

### WP-5.4: Import Preview API
**Type:** Technical Task
**Priority:** P1 (High)
**Estimate:** 2 hours

**Description:**
Create preview endpoint that validates without committing.

**Tasks:**
- [x] Create `POST /api/chapters/:chapterId/import/preview`
- [x] Same input as main import
- [x] Return preview data without saving:
  - Member matches/mismatches
  - Validation errors
  - Sample of parsed data
  - Expected changes summary

**Acceptance Criteria:**
- [x] Shows all potential issues before import
- [x] No database changes during preview
- [x] Fast response (read-only)

**Files to Create:**
- `src/app/api/chapters/[chapterId]/import/preview/route.ts`

---

### WP-5.5: Import Wizard UI
**Type:** User Story
**Priority:** P0 (Blocker)
**Estimate:** 9 hours

**User Story:**
*As a chapter admin, I want to upload BNI Connect reports so that member activity data is imported into the system.*

**Tasks:**
- [x] Update upload page: `src/app/(dashboard)/upload/page.tsx`
- [x] Implement multi-step wizard:

**Step 1: Report Period Selection**
- Month/Year picker
- Number of weeks in period input
- "Is this current month?" toggle (shows Slips upload option)

**Step 2: File Upload**
- PALMS Report: Required file drop zone
- Slips Audit Report: Optional (only if current month)
- Sponsor Report: Optional checkbox to include
- File type validation (.xls, .xlsx)

**Step 3: Preview & Validation**
- Call preview API
- Show member matching summary
- Show unmatched members with name suggestions
- Show sample data preview
- Highlight any validation warnings

**Step 4: Import Confirmation**
- Show what will be imported
- "Import Data" button
- Progress indicator during import

**Step 5: Results**
- Success/error counts
- Unmatched members list
- "View Traffic Lights" button

**Files to Create:**
- `src/app/(dashboard)/upload/page.tsx` (update)
- `src/components/import/ImportWizard.tsx`
- `src/components/import/FileDropzone.tsx`
- `src/components/import/MemberMatchPreview.tsx`
- `src/components/import/ImportResults.tsx`
- `src/hooks/useImport.ts`

---

### WP-5.6: Import History
**Type:** User Story
**Priority:** P2 (Medium)
**Estimate:** 3 hours

**Description:**
Track and display import history.

**Tasks:**
- [x] Add import_batches table (if not exists)
- [x] Create `GET /api/chapters/:chapterId/import/history`
- [x] Display history table on upload page
- [x] Show: Date, Period, Members Imported, Status, User

**Files to Create:**
- `src/app/api/chapters/[chapterId]/import/history/route.ts`
- `src/components/import/ImportHistory.tsx`

---

## Sprint Deliverables Summary

| Work Package | Est. Hours | Deliverable |
|--------------|------------|-------------|
| WP-5.1 | 4h | Excel parser for 3 report types |
| WP-5.2 | 4h | Member matching system |
| WP-5.3 | 5h | Import API endpoint |
| WP-5.4 | 2h | Import preview API |
| WP-5.5 | 9h | Import wizard UI |
| WP-5.6 | 3h | Import history |
| **Total** | **27h** | |

---

## Sprint Definition of Done

- [x] Excel upload works for all 3 report types
- [x] PALMS Report imports correctly
- [x] Slips Audit supplements current month data
- [x] Sponsor Report updates sponsorship counts
- [x] Member matching handles name variations
- [x] Preview shows validation before import
- [x] Scores recalculate after import
- [x] Import history tracks all imports
- [x] Build passes with no errors

---

## Data Flow

```
┌─────────────────────────────────────────────────────────────────┐
│                         IMPORT FLOW                              │
├─────────────────────────────────────────────────────────────────┤
│                                                                   │
│  PALMS Report ──────┐                                            │
│  (Monthly data)     │                                            │
│                     ├───► Excel Parser ───► Member Matcher       │
│  Slips Audit ───────┤     (xlsx lib)        (fuzzy match)        │
│  (Current week)     │           │                 │              │
│                     │           ▼                 ▼              │
│  Sponsor Report ────┘    Aggregated Data    Matched Members      │
│  (Sponsorships)                  │                 │              │
│                                  ▼                 ▼              │
│                          ┌─────────────────────────────┐         │
│                          │    raw_activity_data       │         │
│                          │    (upsert per member)     │         │
│                          └─────────────┬───────────────┘         │
│                                        │                         │
│                                        ▼                         │
│                          ┌─────────────────────────────┐         │
│                          │   Score Recalculation      │         │
│                          │   (per member/month)       │         │
│                          └─────────────┬───────────────┘         │
│                                        │                         │
│                                        ▼                         │
│                          ┌─────────────────────────────┐         │
│                          │     monthly_scores         │         │
│                          └─────────────────────────────┘         │
└─────────────────────────────────────────────────────────────────┘
```

---

## Blockers Resolved

✅ CSV samples provided - Actually XLS (Excel) format
✅ Report structure analyzed - PALMS, Slips Audit, Sponsor Report
✅ Column mapping defined - Based on actual file structure
✅ Current month strategy decided - Option B (PALMS + Slips Audit)
