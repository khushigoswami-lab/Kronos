# Sprint 7: Summary & Charts

**Duration:** Weeks 13-14
**Sprint Goal:** Build the Summary Graphs page with analytics and visualizations.

---

## Sprint Overview

| Metric | Value |
|--------|-------|
| Total Work Packages | 6 |
| Estimated Hours | 17 |
| Priority Focus | Data Visualization |

---

## Work Packages

### WP-7.1: Summary API Endpoint
**Type:** Technical Task
**Priority:** P0 (Blocker)
**Estimate:** 4 hours

**Description:**
Create API endpoint for summary/analytics data to power all charts.

**Tasks:**
- [ ] Create `GET /api/v1/chapters/:id/scores/summary`
- [ ] Query parameters:
  - `startMonth`: Start of range (YYYY-MM)
  - `endMonth`: End of range (YYYY-MM)
- [ ] Return comprehensive data structure:
  ```typescript
  {
    success: true,
    data: {
      // Chapter average over time (for trend chart)
      monthlyAverages: [
        { month: "2024-01", average: 65.5, memberCount: 42 },
        { month: "2024-02", average: 67.2, memberCount: 43 },
        // ... each month in range
      ],

      // Current period distribution (for pie chart)
      colorDistribution: {
        green: 15,
        yellow: 18,
        orange: 8,
        red: 4,
        grey: 0
      },

      // Metric breakdown - chapter average per metric (for bar chart)
      metricAverages: {
        attendance: { average: 8.2, maxPossible: 10, percentOfMax: 82 },
        oneToOne: { average: 14.5, maxPossible: 20, percentOfMax: 72.5 },
        ceu: { average: 6.8, maxPossible: 10, percentOfMax: 68 },
        referral: { average: 18.2, maxPossible: 25, percentOfMax: 72.8 },
        tyfcb: { average: 3.1, maxPossible: 5, percentOfMax: 62 },
        visitor: { average: 15.5, maxPossible: 25, percentOfMax: 62 },
        sponsor: { average: 2.8, maxPossible: 5, percentOfMax: 56 }
      },

      // Top performers (for leaderboard)
      topPerformers: [
        { memberId: "uuid", name: "Alice Johnson", totalScore: 98, color: "green" },
        { memberId: "uuid", name: "Bob Smith", totalScore: 95, color: "green" },
        { memberId: "uuid", name: "Carol Davis", totalScore: 92, color: "green" },
        // Top 5
      ],

      // Members needing attention (for watch list)
      needsAttention: [
        { memberId: "uuid", name: "Dan Wilson", totalScore: 28, color: "red", issue: "low" },
        { memberId: "uuid", name: "Eve Taylor", totalScore: 35, color: "orange", issue: "declining" },
        // Bottom 5 or declining
      ],

      // Most improved (for recognition)
      mostImproved: [
        { memberId: "uuid", name: "Frank Miller", improvement: 25, previousScore: 45, currentScore: 70 },
        // Top 3 improvers
      ],

      // Overall stats
      overallStats: {
        totalMembers: 45,
        activeMembers: 42,
        chapterAverage: 68.5,
        previousPeriodAverage: 65.2,
        change: 3.3,
        trend: "improving"
      }
    }
  }
  ```
- [ ] Calculate all metrics efficiently (single query if possible)
- [ ] Handle empty data gracefully

**Acceptance Criteria:**
- [ ] Returns all data needed for charts
- [ ] Calculations are accurate
- [ ] Performance: < 1 second
- [ ] Handles chapters with no data

**Files to Create:**
- `src/app/api/chapters/[id]/scores/summary/route.ts`
- `src/types/api.ts` (add SummaryResponse type)

---

### WP-7.2: Score Trend Chart
**Type:** Technical Task
**Priority:** P0 (Blocker)
**Estimate:** 3 hours

**Description:**
Create line chart showing chapter average score over time.

**Tasks:**
- [ ] Create `ScoreTrendChart` component using Recharts
- [ ] Chart features:
  - Line chart with smooth curves
  - X-axis: Months (formatted as "Jan", "Feb", etc.)
  - Y-axis: Score (0-100)
  - Single line showing chapter average
  - Data points visible on hover
- [ ] Reference lines at thresholds:
  - Green line at 70
  - Yellow line at 50
  - Orange line at 30
  - Labeled with threshold names
- [ ] Tooltip on hover:
  ```
  ┌─────────────────────┐
  │ January 2024        │
  │ Average: 68.5       │
  │ Members: 42         │
  └─────────────────────┘
  ```
- [ ] Responsive: Scales to container width
- [ ] Optional: Area fill below line with gradient

**Acceptance Criteria:**
- [ ] Chart renders correctly
- [ ] Reference lines visible and labeled
- [ ] Tooltip shows on hover
- [ ] Responsive sizing

**Files to Create:**
- `src/components/charts/ScoreTrendChart.tsx`

---

### WP-7.3: Color Distribution Chart
**Type:** Technical Task
**Priority:** P0 (Blocker)
**Estimate:** 2 hours

**Description:**
Create pie/donut chart showing member distribution by status.

**Tasks:**
- [ ] Create `ColorDistributionChart` component using Recharts
- [ ] Donut chart design:
  - Segments: Green, Yellow, Orange, Red
  - Colors match traffic light colors exactly
  - Center text: Total active members
  - Legend showing counts and percentages
- [ ] Animation on load
- [ ] Hover effect: Segment expands slightly
- [ ] Tooltip shows:
  ```
  Green: 15 members (33%)
  ```
- [ ] Click segment: Optional filter traffic lights (future)
- [ ] Handle zero values (don't show 0-count segments)

**Acceptance Criteria:**
- [ ] Donut chart renders correctly
- [ ] Colors match theme
- [ ] Legend shows all categories
- [ ] Hover/click interactions work

**Files to Create:**
- `src/components/charts/ColorDistributionChart.tsx`

---

### WP-7.4: Metric Breakdown Chart
**Type:** Technical Task
**Priority:** P1 (High)
**Estimate:** 2 hours

**Description:**
Create horizontal bar chart showing chapter performance by metric.

**Tasks:**
- [ ] Create `MetricBreakdownChart` component using Recharts
- [ ] Horizontal bar chart:
  - Y-axis: Metric names (Attendance, 1-2-1s, CEUs, etc.)
  - X-axis: Percentage of max score (0-100%)
  - Bar shows percent achieved
  - Color based on achievement level:
    - >= 80%: Green
    - >= 60%: Yellow
    - < 60%: Orange/Red
- [ ] Display actual values:
  ```
  Attendance     ████████████████████░░░░░  82% (8.2/10)
  1-2-1s         █████████████████░░░░░░░░  72% (14.5/20)
  CEUs           ██████████████░░░░░░░░░░░  68% (6.8/10)
  ```
- [ ] Sorted by achievement (worst to best for focus)
- [ ] Tooltip shows details

**Acceptance Criteria:**
- [ ] Bars display correctly
- [ ] Colors indicate performance level
- [ ] Sorted appropriately
- [ ] Shows chapter areas needing improvement

**Files to Create:**
- `src/components/charts/MetricBreakdownChart.tsx`

---

### WP-7.5: Summary Page Integration
**Type:** User Story
**Priority:** P0 (Blocker)
**Estimate:** 5 hours

**User Story:**
*As a chapter admin, I want to see visual summaries and analytics so that I can quickly understand chapter performance.*

**Tasks:**
- [ ] Update `src/app/(dashboard)/summary/page.tsx`
- [ ] Page layout:
  ```
  ┌─────────────────────────────────────────────────────────────┐
  │ Chapter Summary                    [Date Range] [Export]    │
  ├─────────────────────────────────────────────────────────────┤
  │ ┌───────┐ ┌───────┐ ┌───────┐ ┌───────┐ ┌─────────────────┐│
  │ │ Green │ │Yellow │ │Orange │ │  Red  │ │ Avg Score: 68.5 ││
  │ │  15   │ │  18   │ │   8   │ │   4   │ │ ▲ +3.3 pts      ││
  │ └───────┘ └───────┘ └───────┘ └───────┘ └─────────────────┘│
  ├─────────────────────────────────────────────────────────────┤
  │                                                             │
  │     [Score Trend Chart - Full Width]                        │
  │     Chapter average over time (12 months)                   │
  │                                                             │
  ├──────────────────────────────┬──────────────────────────────┤
  │                              │                              │
  │  [Color Distribution Chart]  │  [Metric Breakdown Chart]    │
  │  Member distribution pie     │  Performance by metric       │
  │                              │                              │
  ├──────────────────────────────┼──────────────────────────────┤
  │                              │                              │
  │  [Top Performers List]       │  [Needs Attention List]      │
  │  1. Alice Johnson (98)       │  1. Dan Wilson (28) ⚠        │
  │  2. Bob Smith (95)           │  2. Eve Taylor (35) ↓        │
  │  3. Carol Davis (92)         │  3. ...                      │
  │                              │                              │
  └──────────────────────────────┴──────────────────────────────┘
  ```
- [ ] Implement date range filter (reuse from Traffic Lights)
- [ ] Create stat cards row:
  - Color counts (clickable to filter)
  - Average score with trend indicator
- [ ] Integrate all chart components
- [ ] Create `TopPerformersList` component:
  - Show top 5 by score
  - Click to view member
- [ ] Create `NeedsAttentionList` component:
  - Show bottom performers
  - Show declining members
  - Visual indicators for concern level
- [ ] Add "Most Improved" recognition card
- [ ] Add export functionality
- [ ] Implement loading states for each section

**Acceptance Criteria:**
- [ ] All 4 charts display correctly
- [ ] Stat cards show accurate counts
- [ ] Top performers list clickable
- [ ] Needs attention list shows issues
- [ ] Responsive layout
- [ ] Loading states for each section

**Files to Create/Modify:**
- `src/app/(dashboard)/summary/page.tsx`
- `src/components/dashboard/StatCard.tsx`
- `src/components/dashboard/TopPerformersList.tsx`
- `src/components/dashboard/NeedsAttentionList.tsx`
- `src/components/dashboard/MostImprovedCard.tsx`
- `src/hooks/useSummary.ts`

---

### WP-7.6: Dashboard Home Configuration
**Type:** Technical Task
**Priority:** P2 (Medium)
**Estimate:** 1 hour

**Description:**
Configure dashboard landing page and navigation defaults.

**Tasks:**
- [ ] Set `/traffic-lights` as default landing after login
- [ ] Update redirect in dashboard page.tsx:
  ```typescript
  import { redirect } from 'next/navigation';
  export default function DashboardPage() {
    redirect('/traffic-lights');
  }
  ```
- [ ] Ensure breadcrumbs work correctly on all pages
- [ ] Add "Home" link in breadcrumbs pointing to Traffic Lights
- [ ] Update sidebar active state logic

**Acceptance Criteria:**
- [ ] Login redirects to Traffic Lights
- [ ] Dashboard root redirects to Traffic Lights
- [ ] Breadcrumbs show correct hierarchy

**Files to Create/Modify:**
- `src/app/(dashboard)/page.tsx`
- `src/middleware.ts` (update redirect logic)
- `src/components/layout/Breadcrumbs.tsx`

---

## Sprint Deliverables Summary

| Work Package | Est. Hours | Deliverable |
|--------------|------------|-------------|
| WP-7.1 | 4h | Summary API endpoint |
| WP-7.2 | 3h | Score Trend Chart |
| WP-7.3 | 2h | Color Distribution Chart |
| WP-7.4 | 2h | Metric Breakdown Chart |
| WP-7.5 | 5h | Summary page integration |
| WP-7.6 | 1h | Dashboard home config |
| **Total** | **17h** | |

---

## Sprint Definition of Done

- [ ] Summary page displays all 4 charts
- [ ] Charts are interactive (tooltips, hover effects)
- [ ] Charts are responsive
- [ ] Stat cards show accurate data
- [ ] Top performers list works
- [ ] Needs attention list works
- [ ] Date range filter affects all visualizations
- [ ] Dashboard redirects configured correctly

---

## Chart Reference Designs

### Score Trend Chart
```
100 ┤
 90 ┤         ╭────╮     ╭────╮
 80 ┤    ╭────╯    ╰─────╯    ╰───╮
 70 ┼────╯──────────────────────────── (Green)
 60 ┤
 50 ┼─────────────────────────────────── (Yellow)
 40 ┤
 30 ┼─────────────────────────────────── (Orange)
    └────┬────┬────┬────┬────┬────┬────
        Jan  Feb  Mar  Apr  May  Jun
```

### Color Distribution (Donut)
```
        ╭──────────────╮
      ╱    Green        ╲
     │      (15)         │
     │   ┌─────────┐    │
     │   │   45    │    │
     │   │ Members │    │
     │   └─────────┘    │
     │                   │
      ╲  Yellow  Orange ╱
        ╰──────Red─────╯
```

### Metric Breakdown (Horizontal Bars)
```
Attendance   ██████████████████████░░░░  82%
1-2-1s       █████████████████░░░░░░░░░  72%
Referrals    █████████████████░░░░░░░░░  73%
CEUs         ██████████████░░░░░░░░░░░░  68%
Visitors     ███████████████░░░░░░░░░░░  62%
TYFCB        ███████████████░░░░░░░░░░░  62%
Sponsors     ██████████████░░░░░░░░░░░░  56%
             0%        50%        100%
```
