# Sprint 6: Evolution Report

**Duration:** Weeks 11-12
**Sprint Goal:** Build the Evolution Report showing member score trends over time with month-by-month tracking.

---

## Sprint Overview

| Metric | Value |
|--------|-------|
| Total Work Packages | 4 |
| Estimated Hours | 17 |
| Priority Focus | Trend Analysis |

---

## Work Packages

### WP-6.1: Evolution Report API
**Type:** Technical Task
**Priority:** P0 (Blocker)
**Estimate:** 4 hours

**Description:**
Create API endpoint for Evolution Report data (month-over-month scores).

**Tasks:**
- [ ] Create `GET /api/v1/chapters/:id/scores/evolution`
- [ ] Query parameters:
  - `year`: Full year (e.g., 2024) - returns Jan-Dec
  - OR `startMonth` + `endMonth`: Custom range (max 12 months)
  - `sortBy`: "name" | "average" (default: average)
  - `sortOrder`: "asc" | "desc" (default: desc)
- [ ] Return response structure:
  ```typescript
  {
    success: true,
    data: {
      year: 2024,
      months: ["2024-01", "2024-02", ..., "2024-12"],
      members: [
        {
          memberId: "uuid",
          memberName: "Alice Johnson",
          company: "ABC Consulting",
          scores: {
            "2024-01": { totalScore: 100, color: "green" },
            "2024-02": { totalScore: 95, color: "green" },
            "2024-03": { totalScore: 98, color: "green" },
            // ... for each month
            "2024-12": { totalScore: 92, color: "green" }
          },
          average: 96.5,
          averageColor: "green",
          trend: "stable",
          trendData: {
            firstHalfAvg: 97.2,
            secondHalfAvg: 95.8,
            change: -1.4
          }
        }
      ],
      summary: {
        chapterAverage: 68.5,
        improvingCount: 12,
        decliningCount: 8,
        stableCount: 25
      }
    }
  }
  ```
- [ ] Calculate 12-month rolling average for each member
- [ ] Determine trend:
  - Compare first 6 months avg vs last 6 months avg
  - "improving": increase > 5%
  - "declining": decrease > 5%
  - "stable": within 5%
- [ ] Handle missing months (null score, grey status)
- [ ] Optimize query for performance

**Acceptance Criteria:**
- [ ] Returns correct data structure
- [ ] Handles members with partial data
- [ ] Trend calculation is accurate
- [ ] Average calculation excludes null months
- [ ] Performance: < 500ms for 100 members

**Files to Create:**
- `src/app/api/chapters/[id]/scores/evolution/route.ts`
- `src/types/api.ts` (add EvolutionResponse type)

---

### WP-6.2: Evolution Grid Component
**Type:** Technical Task
**Priority:** P0 (Blocker)
**Estimate:** 5 hours

**Description:**
Create the month-over-month grid table component.

**Tasks:**
- [ ] Create `EvolutionGrid` component
- [ ] Table structure:
  ```
  ┌────────────────┬─────┬─────┬─────┬ ... ┬─────┬───────┬───────┐
  │ Member Name    │ Jan │ Feb │ Mar │ ... │ Dec │  Avg  │ Trend │
  ├────────────────┼─────┼─────┼─────┼ ... ┼─────┼───────┼───────┤
  │ Alice Johnson  │[100]│ [95]│ [98]│ ... │ [92]│[96.5]G│  →    │
  │ Bob Smith      │ [85]│ [88]│ [90]│ ... │ [95]│[89.2]G│  ↑    │
  │ Carol Davis    │ [75]│ [70]│ [68]│ ... │ [60]│[68.5]Y│  ↓    │
  └────────────────┴─────┴─────┴─────┴ ... ┴─────┴───────┴───────┘
  ```
- [ ] Cell design:
  - Score value displayed
  - Background color based on score threshold
  - Compact cell size for 12+ columns
- [ ] Average column:
  - Highlighted with border/different background
  - Color-coded based on average score
- [ ] Trend column:
  - ↑ (green arrow) for improving
  - ↓ (red arrow) for declining
  - → (grey arrow) for stable
- [ ] Features:
  - Sortable by member name or average
  - Click cell to see month breakdown modal
  - Hover shows exact score value
  - Sticky first column (member name)
  - Horizontal scroll for months
- [ ] Handle missing data:
  - Display "—" or grey cell for null months
  - Exclude from average calculation

**Acceptance Criteria:**
- [ ] Grid displays all 12 months correctly
- [ ] Colors match score thresholds
- [ ] Average calculates correctly
- [ ] Trend arrows display appropriately
- [ ] Clicking cell shows details
- [ ] Responsive with horizontal scroll

**Files to Create:**
- `src/components/dashboard/EvolutionGrid.tsx`
- `src/components/dashboard/EvolutionCell.tsx`
- `src/components/dashboard/TrendIndicator.tsx`
- `src/components/dashboard/MonthBreakdownModal.tsx`

---

### WP-6.3: Evolution Report Page
**Type:** User Story
**Priority:** P0 (Blocker)
**Estimate:** 4 hours

**User Story:**
*As a chapter admin, I want to view member progress month-by-month so that I can identify trends and recognize improvements.*

**Tasks:**
- [ ] Update `src/app/(dashboard)/evolution/page.tsx`
- [ ] Page layout:
  ```
  ┌─────────────────────────────────────────────────────────────┐
  │ Member Evolution Report              [Year: 2024 ▼] [Export]│
  ├─────────────────────────────────────────────────────────────┤
  │ Trend Summary:                                              │
  │ ┌───────────┐ ┌───────────┐ ┌───────────┐                  │
  │ │ Improving │ │  Stable   │ │ Declining │                  │
  │ │     12    │ │    25     │ │     8     │                  │
  │ └───────────┘ └───────────┘ └───────────┘                  │
  ├─────────────────────────────────────────────────────────────┤
  │                                                             │
  │                [Evolution Grid Table]                       │
  │                                                             │
  └─────────────────────────────────────────────────────────────┘
  ```
- [ ] Add year selector dropdown:
  - Show available years based on data
  - Default to current year
- [ ] Add summary cards:
  - Improving members count
  - Stable members count
  - Declining members count
- [ ] Add highlights section:
  - Most improved member (largest positive change)
  - Most consistent member (lowest variance)
  - Members to watch (declining trend)
- [ ] Implement data fetching with TanStack Query
- [ ] Add loading skeleton
- [ ] Add export functionality (CSV/PDF)

**Acceptance Criteria:**
- [ ] Displays full year of data correctly
- [ ] Year selector works
- [ ] Color coding accurate
- [ ] Trend indicators show correctly
- [ ] Summary stats accurate
- [ ] Export works

**Files to Create/Modify:**
- `src/app/(dashboard)/evolution/page.tsx`
- `src/components/dashboard/EvolutionSummary.tsx`
- `src/components/dashboard/EvolutionHighlights.tsx`
- `src/hooks/useEvolution.ts`

---

### WP-6.4: Member Detail View Enhancement
**Type:** User Story
**Priority:** P1 (High)
**Estimate:** 4 hours

**User Story:**
*As a chapter admin, I want to view detailed history for a single member so that I can understand their performance patterns.*

**Tasks:**
- [ ] Enhance member detail page: `src/app/(dashboard)/members/[id]/page.tsx`
- [ ] Add tabs: "Overview" | "Score History" | "Activity Data"
- [ ] **Overview Tab:**
  - Member info (name, company, category, join date, status)
  - Current score summary card with all 7 metrics
  - Quick stats: Average score, Trend, Months active
- [ ] **Score History Tab:**
  - Line chart showing total score over time (12+ months)
  - X-axis: Months
  - Y-axis: Score (0-100)
  - Reference lines at thresholds (70, 50, 30)
  - Hover shows score + color for that month
  - Table below with monthly breakdown
- [ ] **Activity Data Tab:**
  - Table of raw activity data by month
  - Shows when data was imported
  - Edit button for each row (links to data entry)
- [ ] Add "View in Traffic Lights" quick link
- [ ] Add "View in Evolution" quick link

**Acceptance Criteria:**
- [ ] Shows complete member profile
- [ ] History chart is interactive
- [ ] Monthly breakdown is detailed
- [ ] Navigation between tabs smooth
- [ ] Links to other reports work

**Files to Create/Modify:**
- `src/app/(dashboard)/members/[id]/page.tsx`
- `src/components/dashboard/MemberOverview.tsx`
- `src/components/dashboard/MemberScoreHistory.tsx`
- `src/components/dashboard/MemberActivityData.tsx`
- `src/components/charts/MemberScoreChart.tsx`

---

## Sprint Deliverables Summary

| Work Package | Est. Hours | Deliverable |
|--------------|------------|-------------|
| WP-6.1 | 4h | Evolution Report API |
| WP-6.2 | 5h | Evolution Grid component |
| WP-6.3 | 4h | Evolution Report page |
| WP-6.4 | 4h | Member detail enhancement |
| **Total** | **17h** | |

---

## Sprint Definition of Done

- [ ] Evolution Report shows 12-month grid correctly
- [ ] Color coding matches score thresholds
- [ ] Rolling average calculates correctly
- [ ] Trend indicators display accurately
- [ ] Year selector works
- [ ] Member detail page shows history chart
- [ ] Export functionality works
- [ ] Handles missing data gracefully

---

## Visual Reference

Evolution Grid should look like:
```
┌────────────────┬─────┬─────┬─────┬─────┬─────┬─────┬─────┬─────┬─────┬─────┬─────┬─────┬───────┬───────┐
│ Member         │ Jan │ Feb │ Mar │ Apr │ May │ Jun │ Jul │ Aug │ Sep │ Oct │ Nov │ Dec │  Avg  │ Trend │
├────────────────┼─────┼─────┼─────┼─────┼─────┼─────┼─────┼─────┼─────┼─────┼─────┼─────┼───────┼───────┤
│ Alice Johnson  │ 100G│ 100G│  99G│  99G│ 100G│  95G│  95G│  95G│  95G│ 100G│ 100G│ 100G│ 98.2 G│   →   │
│ Bob Smith      │  85G│  88G│  90G│  89G│  92G│  90G│  93G│  95G│  94G│  96G│  98G│  95G│ 92.1 G│   ↑   │
│ Carol Davis    │  78G│  75G│  70Y│  68Y│  65Y│  60Y│  58Y│  55Y│  52Y│  50Y│  48O│  45O│ 60.3 Y│   ↓   │
│ David Brown    │  —  │  —  │  —  │  —  │  65Y│  68Y│  70G│  72G│  75G│  78G│  80G│  82G│ 73.8 G│   ↑   │
└────────────────┴─────┴─────┴─────┴─────┴─────┴─────┴─────┴─────┴─────┴─────┴─────┴─────┴───────┴───────┘

Legend: G=Green, Y=Yellow, O=Orange, R=Red, —=No data
Trend: ↑=Improving (green), →=Stable (grey), ↓=Declining (red)
```

Member Score History Chart:
```
100 ┤                               ╭─────╮
 90 ┤     ╭────────╮      ╭────────╯     ╰───
 80 ┤────╯        ╰──────╯
 70 ┼─────────────────────────────────────── (Green threshold)
 60 ┤
 50 ┼─────────────────────────────────────── (Yellow threshold)
 40 ┤
 30 ┼─────────────────────────────────────── (Orange threshold)
 20 ┤
 10 ┤
  0 ┼────┬────┬────┬────┬────┬────┬────┬────┬────┬────┬────┬────
    Jan  Feb  Mar  Apr  May  Jun  Jul  Aug  Sep  Oct  Nov  Dec
```
