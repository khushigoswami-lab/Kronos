# Sprint 4: Traffic Lights Report

**Duration:** Weeks 7-8
**Sprint Goal:** Build the primary Traffic Lights Report dashboard view with color-coded member rankings.
**Status:** COMPLETED

---

## Sprint Overview

| Metric | Value |
|--------|-------|
| Total Work Packages | 6 |
| Estimated Hours | 22 |
| Priority Focus | Main Dashboard View |

---

## Work Packages

### WP-4.1: Traffic Lights API Endpoint
**Type:** Technical Task
**Priority:** P0 (Blocker)
**Estimate:** 4 hours
**Status:** COMPLETED

**Description:**
Create the API endpoint that returns formatted Traffic Lights data for display.

**Tasks:**
- [x] Create `GET /api/chapters/:chapterId/scores/traffic-lights`
- [x] Implement query parameters:
  - `startMonth` (required): Start of date range (YYYY-MM)
  - `endMonth` (required): End of date range (YYYY-MM)
  - `sortBy`: Column to sort (default: totalScore)
  - `sortOrder`: asc | desc (default: desc)
  - `page`: Page number (default: 1)
  - `limit`: Items per page (default: 25, max: 100)
- [x] Return response structure with reportPeriod, members, summary, pagination
- [x] Calculate aggregate scores for the period
- [x] Implement sorting by any column
- [x] Optimize query for performance

**Acceptance Criteria:**
- [x] API returns correct structure
- [x] Sorting works on all sortable columns
- [x] Pagination works correctly
- [x] Summary counts are accurate

**Files Created:**
- `src/app/api/chapters/[chapterId]/scores/traffic-lights/route.ts`

---

### WP-4.2: Score Cell Component
**Type:** Technical Task
**Priority:** P0 (Blocker)
**Estimate:** 2 hours
**Status:** COMPLETED

**Description:**
Create reusable component for displaying metric scores with color coding.

**Tasks:**
- [x] Create `ScoreCell` component with rawValue, score, maxScore, color props
- [x] Layout with raw value on top and colored score badge below
- [x] Style the score badge with dynamic background color
- [x] Handle "grey" state for no data (N/A display)
- [x] Make component responsive (smaller on mobile)
- [x] Add hover tooltip showing "Score: X/Y"

**Acceptance Criteria:**
- [x] Colors match threshold colors exactly
- [x] Layout matches design specification
- [x] Grey state displays "N/A" appropriately
- [x] Component is reusable across reports

**Files Created:**
- `src/components/dashboard/ScoreCell.tsx`
- `src/components/dashboard/ColorBadge.tsx`
- `src/components/ui/tooltip.tsx` (added via shadcn)

---

### WP-4.3: Traffic Lights Table Component
**Type:** Technical Task
**Priority:** P0 (Blocker)
**Estimate:** 6 hours
**Status:** COMPLETED

**Description:**
Create the main Traffic Lights data table with all features.

**Tasks:**
- [x] Create `TrafficLightsTable` component using shadcn Table
- [x] Implement all columns: Rank, Member, Total, Attendance, 1-2-1s, CEUs, Referrals, TYFCB, Visitors, Sponsors
- [x] Implement column sorting with click-to-sort headers
- [x] Make header row sticky (fixed while scrolling)
- [x] Add row hover highlight
- [x] Click row to open member detail modal
- [x] Color-code the Total column based on score
- [x] Add responsive behavior with horizontal scroll

**Acceptance Criteria:**
- [x] All columns display correctly
- [x] Sorting works on all sortable columns
- [x] Table scrolls horizontally on small screens
- [x] Row click triggers detail view

**Files Created:**
- `src/components/dashboard/TrafficLightsTable.tsx`
- `src/components/dashboard/MemberDetailModal.tsx`
- `src/components/dashboard/TableSortHeader.tsx`

---

### WP-4.4: Date Range Filter
**Type:** Technical Task
**Priority:** P1 (High)
**Estimate:** 3 hours
**Status:** COMPLETED

**Description:**
Create date range filter for selecting reporting period.

**Tasks:**
- [x] Create `DateRangeFilter` component
- [x] Preset options: "Last 6 months", "Last 12 months", "Year to Date", "Custom"
- [x] Custom range mode with start/end month dropdowns
- [x] Display selected range as text
- [x] Update URL query params on change
- [x] Store last used preference in localStorage
- [x] Trigger data refresh when filter changes

**Acceptance Criteria:**
- [x] Default shows rolling 6 months
- [x] Preset buttons work instantly
- [x] Custom range validation works
- [x] URL updates with filter params
- [x] Preference persists across sessions

**Files Created:**
- `src/components/dashboard/DateRangeFilter.tsx`
- `src/hooks/useDateRange.ts`

---

### WP-4.5: Traffic Lights Page Integration
**Type:** User Story
**Priority:** P0 (Blocker)
**Estimate:** 4 hours
**Status:** COMPLETED

**User Story:**
*As a chapter admin, I want to view a Traffic Lights report showing all member scores ranked by total so that I can identify top performers and members needing support.*

**Tasks:**
- [x] Update `src/app/(dashboard)/traffic-lights/page.tsx`
- [x] Page layout with header, summary cards, table, and pagination
- [x] Implement data fetching with TanStack Query
- [x] Add loading state (skeleton table)
- [x] Add empty state for no data
- [x] Add error state with retry button

**Acceptance Criteria:**
- [x] Page loads with default 6-month range
- [x] Table displays all members with scores
- [x] Sorting and pagination work correctly
- [x] Summary cards show accurate counts
- [x] Loading skeleton displays during fetch
- [x] Empty state shows when no members
- [x] Responsive on tablet/mobile

**Files Created/Modified:**
- `src/app/(dashboard)/traffic-lights/page.tsx` (modified)
- `src/hooks/useTrafficLights.ts`
- `src/components/dashboard/SummaryCards.tsx`

---

### WP-4.6: Export Functionality
**Type:** User Story
**Priority:** P2 (Medium)
**Estimate:** 3 hours
**Status:** COMPLETED

**User Story:**
*As a chapter admin, I want to export the Traffic Lights report so that I can share it in meetings or print it.*

**Tasks:**
- [x] Create export dropdown menu: "Export as CSV", "Export as PDF"
- [x] Implement CSV export using Papa Parse
- [x] Implement PDF export using browser print dialog
- [x] Handle loading state during export generation

**Acceptance Criteria:**
- [x] CSV downloads with all data correctly
- [x] PDF generates with readable formatting
- [x] Colors visible in PDF
- [x] Export includes all filtered data
- [x] Filename includes date range

**Files Created:**
- `src/lib/export/csv.ts`
- `src/lib/export/pdf.ts`
- `src/components/dashboard/ExportMenu.tsx`

---

## Sprint Deliverables Summary

| Work Package | Est. Hours | Deliverable | Status |
|--------------|------------|-------------|--------|
| WP-4.1 | 4h | Traffic Lights API | DONE |
| WP-4.2 | 2h | Score Cell component | DONE |
| WP-4.3 | 6h | Traffic Lights Table | DONE |
| WP-4.4 | 3h | Date Range Filter | DONE |
| WP-4.5 | 4h | Page integration | DONE |
| WP-4.6 | 3h | Export functionality | DONE |
| **Total** | **22h** | | **100%** |

---

## Sprint Definition of Done

- [x] Traffic Lights page displays complete member rankings
- [x] All 7 metrics visible with color coding
- [x] Sorting works on all columns
- [x] Date range filter works
- [x] Pagination works correctly
- [x] Export to CSV works
- [x] Export to PDF works
- [x] Page is responsive
- [x] Loading and empty states display properly
- [x] Build passes with no errors

---

## Files Created in Sprint 4

### API Routes
- `src/app/api/chapters/[chapterId]/scores/traffic-lights/route.ts`

### Components
- `src/components/dashboard/ColorBadge.tsx`
- `src/components/dashboard/ScoreCell.tsx`
- `src/components/dashboard/TableSortHeader.tsx`
- `src/components/dashboard/TrafficLightsTable.tsx`
- `src/components/dashboard/MemberDetailModal.tsx`
- `src/components/dashboard/DateRangeFilter.tsx`
- `src/components/dashboard/SummaryCards.tsx`
- `src/components/dashboard/ExportMenu.tsx`
- `src/components/ui/tooltip.tsx`

### Hooks
- `src/hooks/useDateRange.ts`
- `src/hooks/useTrafficLights.ts`

### Utilities
- `src/lib/export/csv.ts`
- `src/lib/export/pdf.ts`

---

## Visual Reference

The Traffic Lights table should match this structure:
```
┌──────┬────────────────┬───────┬──────────┬──────────┬──────┬───────────┬───────┬──────────┬──────────┐
│ Rank │ Member         │ Total │ Attend   │ 1-2-1s   │ CEUs │ Referrals │ TYFCB │ Visitors │ Sponsors │
│      │                │       │ Rate│Sc  │ Avg │Sc  │Avg│Sc│ Avg │ Sc  │Ratio│Sc│ Cnt │Sc  │ Cnt │Sc  │
├──────┼────────────────┼───────┼──────────┼──────────┼──────┼───────────┼───────┼──────────┼──────────┤
│  1   │ Alice Johnson  │ [95]G │96% │[10]G│1.2 │[20]G│0.8│10│ 1.3 │[25]G│ 25 │[4]│  5  │[25]G│  1  │[5]G│
│  2   │ Bob Smith      │ [82]G │92% │[5]Y │1.0 │[20]G│0.6│10│ 1.1 │[20] │ 15 │[4]│  4  │[20] │  1  │[5] │
│  3   │ Carol Davis    │ [65]Y │88% │[5]  │0.6 │[10] │0.3│5 │ 0.8 │[15] │ 10 │[3]│  3  │[15] │  0  │[0] │
└──────┴────────────────┴───────┴──────────┴──────────┴──────┴───────────┴───────┴──────────┴──────────┘
```

G = Green, Y = Yellow, brackets [] indicate colored badge
