# Public Scoreboard Improvements Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Fix mobile layout issues and add score period info, attendance disclaimer, and month-over-month score trends to the public scoreboard.

**Architecture:** Server component fetches current + previous month scores, passes both to PublicScoreBoard client component. Trend arrows rendered inline on each member card. Theme toggle repositioned to not overlap stats. All changes responsive from 375px to 2560px.

**Tech Stack:** Next.js App Router, Tailwind CSS, Lucide icons, existing traffic light color system.

---

### Task 1: Fix Theme Toggle Overlap on Mobile

**Files:**
- Modify: `src/app/public/[token]/layout.tsx`
- Modify: `src/app/public/[token]/PublicScoreBoard.tsx`

**Problem:** `PublicThemeToggle` uses `fixed top-4 right-4 z-50` which overlaps the header stats on small screens.

**Step 1: Move theme toggle into the scoreboard header**

Remove `PublicThemeToggle` from layout. Instead, render the toggle inline in the header row of `PublicScoreBoard.tsx`, right-aligned next to the stats. This keeps it accessible but prevents overlap.

In `layout.tsx`, remove `<PublicThemeToggle />`:
```tsx
export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-background">
      <main className="mx-auto max-w-3xl xl:max-w-5xl 2xl:max-w-6xl">{children}</main>
    </div>
  );
}
```

In `PublicScoreBoard.tsx`, import `ThemeToggle` and add it to the header:
```tsx
import { ThemeToggle } from "@/components/layout/ThemeToggle";
```
Place it after the stats div, inside the header flex row.

**Step 2: Verify on 375px and 1440px**

Run dev server. Check that toggle doesn't overlap any text.

**Step 3: Commit**
```
fix: move theme toggle into scoreboard header to prevent mobile overlap
```

---

### Task 2: Show Score Period (Month Range)

**Files:**
- Modify: `src/app/public/[token]/page.tsx` (server component)
- Modify: `src/app/public/[token]/PublicScoreBoard.tsx`

**Problem:** Users can't see which months the scores cover.

**Step 1: Fetch earliest month from DB**

In `page.tsx`, add a query for the earliest month with scores:
```tsx
const earliestScore = await prisma.monthlyScore.findFirst({
  where: { chapterId: chapter.id },
  orderBy: { month: "asc" },
  select: { month: true },
});
```

Pass `earliestMonth={earliestScore?.month}` to `<PublicScoreBoard>`.

**Step 2: Display period in the header subtitle**

In `PublicScoreBoard.tsx`, update the subtitle line from:
```tsx
<p className="text-sm text-muted-foreground mt-0.5">{formatMonth(month)}</p>
```
To show the range:
```tsx
<p className="text-sm text-muted-foreground mt-0.5">
  {earliestMonth && earliestMonth !== month
    ? `${formatMonthShort(earliestMonth)} – ${formatMonthShort(month)}`
    : formatMonth(month)}
</p>
```

Where `formatMonthShort` produces "Nov '24" format (compact for mobile).

**Step 3: Commit**
```
feat: show score period date range on public scoreboard
```

---

### Task 3: Add Attendance Disclaimer Note

**Files:**
- Modify: `src/app/public/[token]/PublicScoreBoard.tsx`

**Problem:** Users don't know that scores assume optimistic attendance for upcoming meetings.

**Step 1: Add disclaimer below search, above member list**

```tsx
<div className="flex items-start gap-2 px-1 py-2 text-[11px] text-muted-foreground">
  <Info className="h-3.5 w-3.5 shrink-0 mt-0.5" />
  <span>
    Scores include projected attendance for the upcoming meeting. 
    Actual scores may vary based on attendance.
  </span>
</div>
```

Import `Info` from `lucide-react`. Place between search bar and member grid.

**Step 2: Commit**
```
feat: add attendance disclaimer note to public scoreboard
```

---

### Task 4: Add Score Trend (Previous Month → Current Month)

**Files:**
- Modify: `src/app/public/[token]/page.tsx` (fetch previous month data)
- Modify: `src/app/public/[token]/PublicScoreBoard.tsx` (render trend)

**Problem:** Members want to see if their score improved, declined, or stayed the same.

**Step 1: Fetch previous month scores in server component**

In `page.tsx`, after getting `latestScore.month`, fetch the second-latest month:
```tsx
const previousMonth = await prisma.monthlyScore.findFirst({
  where: { chapterId: chapter.id, month: { lt: latestScore.month } },
  orderBy: { month: "desc" },
  select: { month: true },
});

let previousScoreMap: Record<string, number> = {};
if (previousMonth) {
  const prevScores = await prisma.monthlyScore.findMany({
    where: { chapterId: chapter.id, month: previousMonth.month },
    select: { memberId: true, totalScore: true },
  });
  previousScoreMap = Object.fromEntries(prevScores.map(s => [s.memberId, s.totalScore]));
}
```

Extend the members array to include `previousScore`:
```tsx
const members = scores.map((score, index) => ({
  rank: index + 1,
  memberId: score.member.id,
  name: `${score.member.firstName} ${score.member.lastName}`.trim(),
  totalScore: score.totalScore,
  colorStatus: score.colorStatus,
  previousScore: previousScoreMap[score.member.id] ?? null,
}));
```

Pass to `PublicScoreBoard`.

**Step 2: Render trend indicator on each member card**

Add a `TrendIndicator` component:
```tsx
function TrendIndicator({ current, previous }: { current: number; previous: number | null }) {
  if (previous === null) return null;
  const diff = current - previous;
  
  if (diff > 0) {
    return (
      <span className="flex items-center gap-0.5 text-[10px] font-medium text-traffic-green">
        <TrendingUp className="w-3 h-3" />
        +{diff}
      </span>
    );
  }
  if (diff < 0) {
    return (
      <span className="flex items-center gap-0.5 text-[10px] font-medium text-traffic-red">
        <TrendingDown className="w-3 h-3" />
        {diff}
      </span>
    );
  }
  return (
    <span className="flex items-center gap-0.5 text-[10px] font-medium text-muted-foreground">
      <Minus className="w-3 h-3" />
      0
    </span>
  );
}
```

Place next to the score circle, between score and name:
```tsx
<ScoreCircle score={member.totalScore} colorStatus={member.colorStatus} />
<TrendIndicator current={member.totalScore} previous={member.previousScore} />
```

Import `TrendingUp`, `TrendingDown`, `Minus` from `lucide-react`.

**Step 3: Ensure responsive rendering**

On mobile (< md), the trend indicator sits between circle and name.
At md+, same layout but with more breathing room from lg:p-4.

**Step 4: Commit**
```
feat: show score trend arrows on public scoreboard member cards
```

---

### Task 5: Fix Phone Number Issue

**Files:**
- Investigate: `src/app/api/public/[token]/members/[memberId]/route.ts`
- Investigate: Profile form component

**Problem:** All members show phone as "9876543210" on profile pages.

This is likely a default/placeholder in the profile form or the public member API. Check if the API returns `MemberProfile.phoneNumber` (which has real data) or if the form has a fallback.

**Step 6: Commit**
```
fix: display actual phone numbers from MemberProfile
```

---

### Task 6: Verify All Changes

- Test on 375px (iPhone SE), 768px (iPad), 1024px (laptop), 1440px (desktop), 2560px (32" monitor)
- Check dark mode and light mode
- Verify trend arrows show correctly for members with and without previous month data
- Verify disclaimer is readable on all sizes
- Verify theme toggle doesn't overlap anything

---

## Execution Notes

- Server component (`page.tsx`) handles all DB queries — no client-side fetching needed
- Previous month data adds one extra DB query per page load (lightweight — indexed on month)
- All changes are additive — no breaking changes to existing functionality
- The public page has no auth — changes are immediately visible
