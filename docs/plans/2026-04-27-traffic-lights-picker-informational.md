# Traffic Lights date-picker → informational text

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to execute this plan task-by-task. Implementer should also use frontend-design + ui-ux-pro-max for the JSX edit (Task 2).

**Goal:** Remove the misleading date-range picker from `/traffic-lights` (start month was changeable but the API ignores it; the period is always rolling-6-months ending at the latest data month). Replace with a static "Score as of: [Month]" label so users know which window they're viewing.

**Architecture:**
- Source of truth for "what month to score" is `useDataRange().latestMonth` (already in use as `dataRangeInfo.latestMonth`).
- Compute `endMonth = latestMonth ?? currentCalendarMonth` and `startMonth = endMonth − 5 months` inline. Pass to `useTrafficLights` unchanged.
- Header inline label changes from `Nov 2025 — Apr 2026` to `Score as of Apr 2026`.
- Delete the entire `DateRangeFilter` button + modal element from JSX.
- Delete `src/components/dashboard/DateRangeFilter.tsx` and `src/hooks/useDateRange.ts` since neither has any other consumer (verified by grep).

**Tech Stack:** React 19, Next.js 16, TypeScript. UI work — implementer should use frontend-design + ui-ux-pro-max skills for the JSX edit to keep the visual rhythm of the header.

**Out of scope:** any visual restyling beyond removing the picker and changing the inline label text. Live toggle stays. AutofetchBadge stays. SummaryCards / Table / Pagination unchanged.

---

## Task 1: Verify no other consumers of `useDateRange` / `DateRangeFilter`

**Command:**
```bash
grep -rn "DateRangeFilter\|useDateRange\b" src --include='*.ts' --include='*.tsx'
```

Expected: matches only in
- `src/app/(dashboard)/traffic-lights/page.tsx` (consumer — to be edited in Task 2)
- `src/components/dashboard/DateRangeFilter.tsx` (definition — to be deleted in Task 4)
- `src/hooks/useDateRange.ts` (definition — to be deleted in Task 4)

If any other consumer exists, STOP and ask before proceeding.

No commit — verification only.

---

## Task 2: Edit `src/app/(dashboard)/traffic-lights/page.tsx`

**File:** `src/app/(dashboard)/traffic-lights/page.tsx`

**Goals:**
1. Remove imports: `useDateRange`, `formatDateRange`, `DateRangeFilter`.
2. Remove the `useDateRange(...)` hook call and the `hasAppliedSmartDefaults` `useEffect`.
3. Compute `dateRange` from `dataRangeInfo.latestMonth` with a fallback to current calendar month, plus 5-month-back start.
4. In the header, replace the inline `<span>{formatDateRange(dateRange)}</span>` with `<span>Score as of {formatMonth(endMonth)}</span>`.
5. Remove the `<DateRangeFilter ... />` element from the action row.
6. Inline a tiny `formatMonth(yyyymm)` helper at the top of the file (since the source is being deleted in Task 4).

**Concrete diff (read carefully — uses Edit tool, preserve all unrelated code):**

### 2a — Imports (remove 3)

Delete these import lines:
```ts
import { useDateRange, formatDateRange } from "@/hooks/useDateRange";
import { DateRangeFilter } from "@/components/dashboard/DateRangeFilter";
```

(Note: the existing import is `import { useDateRange, formatDateRange } from "@/hooks/useDateRange";` — confirm exact text by reading the file before editing.)

### 2b — Add a tiny module-scope helper just below the imports

```ts
function formatMonth(yyyyMm: string): string {
  const [y, m] = yyyyMm.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("en-US", { month: "short", year: "numeric" });
}

function currentMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function monthMinus(yyyyMm: string, months: number): string {
  const [y, m] = yyyyMm.split("-").map(Number);
  const d = new Date(y, m - 1 - months, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
```

### 2c — Replace the date hook call and effect

Inside `TrafficLightsContent`, replace:
```tsx
const {
  dateRange,
  preset,
  setPreset,
  setCustomRange,
  getAvailableMonths,
} = useDateRange({
  defaultPreset: "last_6_months",
  persistToUrl: true,
  persistToLocalStorage: true,
  localStorageKey: `tlr-date-range-${selectedChapterId}`,
});

// Apply smart defaults when date range is stale or extends past available data
useEffect(() => {
  if (
    dataRangeInfo?.recommended?.startMonth &&
    dataRangeInfo?.recommended?.endMonth &&
    !hasAppliedSmartDefaults
  ) {
    const latestDataMonth = dataRangeInfo.latestMonth;
    if (latestDataMonth && dateRange.endMonth !== latestDataMonth) {
      setCustomRange(
        dataRangeInfo.recommended.startMonth,
        dataRangeInfo.recommended.endMonth
      );
    }
    setHasAppliedSmartDefaults(true);
  }
}, [dataRangeInfo, dateRange.endMonth, hasAppliedSmartDefaults, setCustomRange]);
```

With:
```tsx
const endMonth = dataRangeInfo?.latestMonth ?? currentMonth();
const startMonth = monthMinus(endMonth, 5);
const dateRange = { startMonth, endMonth };
```

Also remove the now-unused `hasAppliedSmartDefaults` state declaration (was around `useState(false)`).

### 2d — Replace the inline date span (in the header section)

Old:
```tsx
<span className="text-sm text-muted-foreground hidden sm:inline">
  {formatDateRange(dateRange)}
</span>
```

New:
```tsx
<span className="text-sm text-muted-foreground hidden sm:inline">
  Score as of {formatMonth(endMonth)}
</span>
```

### 2e — Remove the `<DateRangeFilter ... />` element

Remove the entire JSX block:
```tsx
<DateRangeFilter
  dateRange={dateRange}
  preset={preset}
  onPresetChange={setPreset}
  onCustomRangeChange={setCustomRange}
  availableMonths={getAvailableMonths(24)}
  showInlineDateRange={false}
/>
```

The remaining action-row content is just the `<Button>` Live toggle. Keep the parent flex container.

### 2f — Drop the `useEffect` import if it's no longer needed elsewhere in the file

The countdown timer also uses `useEffect`, so the import probably stays. Confirm before removing — only remove the `useEffect` import if `useEffect` no longer appears anywhere in the file. Same for `useState` (still used for sortBy / sortOrder / page / etc.). Don't blindly delete — verify usage first.

**Verification:**
```bash
npx tsc --noEmit
```
Expected: clean.

```bash
npm run lint
```
Expected: no new errors. (Pre-existing warnings are fine.)

**Commit:**
```bash
git add src/app/(dashboard)/traffic-lights/page.tsx
git commit -m "fix(ui): remove misleading date-range picker from /traffic-lights

The picker let users change a start month that the API silently ignored —
the score is always computed off a rolling-6-months window ending at the
latest data month. Replace with static 'Score as of <Month>' text."
```

---

## Task 3: Delete `DateRangeFilter` and `useDateRange`

**Files:**
- Delete: `src/components/dashboard/DateRangeFilter.tsx`
- Delete: `src/hooks/useDateRange.ts`

**Step 1: Delete via git**

```bash
git rm src/components/dashboard/DateRangeFilter.tsx src/hooks/useDateRange.ts
```

**Step 2: Verify nothing imports them anywhere**

```bash
grep -rn "DateRangeFilter\|useDateRange\|formatDateRange\|formatMonth" src --include='*.ts' --include='*.tsx'
```

Expected matches:
- `src/app/(dashboard)/traffic-lights/page.tsx` for the local `formatMonth` helper added in Task 2
- Nothing else

If any unexpected match shows up (e.g. `formatMonth` is imported elsewhere), STOP and report — we'd need to keep `useDateRange` alive or salvage helpers into a shared util.

**Step 3: tsc**
```bash
npx tsc --noEmit
```
Expected: clean.

**Step 4: Tests**
```bash
npm run test:unit -- --run
```
Expected: 187 passing (no regressions; no tests cover the deleted files).

**Step 5: Commit**
```bash
git add -A
git commit -m "chore(ui): delete unused DateRangeFilter + useDateRange hook"
```

---

## Task 4: Pre-commit gate

**Step 1: Lint**
```bash
npm run lint
```
Expected: no new errors. Paste any warnings introduced/removed.

**Step 2: tsc**
```bash
npx tsc --noEmit
```
Expected: clean.

**Step 3: Unit tests**
```bash
npm run test:unit -- --run
```
Expected: 187 passing.

**Step 4: Build**
```bash
npm run build
```
Expected: success, exit 0.

**Step 5: Sanity-check diff**

```bash
git log --oneline 9f7b878..HEAD
```
Expected: 2 commits in order:
1. `fix(ui): remove misleading date-range picker from /traffic-lights`
2. `chore(ui): delete unused DateRangeFilter + useDateRange hook`

```bash
git diff --stat 9f7b878..HEAD
```
Expected: 3 files changed: `traffic-lights/page.tsx` (modified), `DateRangeFilter.tsx` (deleted), `useDateRange.ts` (deleted). Insertion count small, deletion count large (~400+ lines deleted).

If any unexpected file appears, STOP.

---

## Task 5: Push + open MR

**Step 1: Push**
```bash
git push -u gitlab fix/traffic-lights-picker-informational
```

**Step 2: Open MR via GitLab REST API** (glab not installed; canonical fallback):

```bash
python -c "
import json, urllib.request, ssl, os
body = '''## Summary

Removes the misleading date-range picker from `/traffic-lights`. The picker let users change a start month that the API silently ignored — scores are always computed off a rolling-6-month window ending at the latest data month. Replaces it with static \"Score as of <Month>\" header text.

## Why now

Companion fix to MR !61 (which fixed the underlying scoring bug). With scores now correct, the misleading UX was the next thing to clean up.

## Diff

- `src/app/(dashboard)/traffic-lights/page.tsx`: drops `useDateRange` hook + smart-defaults effect + `<DateRangeFilter>` element. Inlines tiny `formatMonth` / `currentMonth` / `monthMinus` helpers. Computes `endMonth` from `dataRangeInfo.latestMonth` and derives `startMonth` as `endMonth - 5 months` for the API call.
- `src/components/dashboard/DateRangeFilter.tsx`: deleted (no other consumers).
- `src/hooks/useDateRange.ts`: deleted (no other consumers).

## Verification

- ESLint: clean
- TypeScript: clean
- Vitest: 187/187 passing (no test changes; no regressions)
- Next.js build: success
- Visual check: header shows \"Score as of <Month>\" + Live toggle, no picker button

## Test plan

- [x] Unit tests pass locally
- [x] Build succeeds
- [ ] Pipeline green (CI)
- [ ] Visual confirm on https://kronos.letsdoitsmartly.com/traffic-lights — picker gone, label reads \"Score as of <Month>\"
'''
payload = {
    'source_branch': 'fix/traffic-lights-picker-informational',
    'target_branch': 'main',
    'title': 'fix(ui): replace traffic-lights date picker with informational label',
    'description': body,
    'remove_source_branch': True,
    'squash': False,
}
data = json.dumps(payload).encode()
ctx = ssl._create_unverified_context()
req = urllib.request.Request(
    'https://192.168.2.30/api/v4/projects/tds%2Fkronos/merge_requests',
    data=data,
    headers={'PRIVATE-TOKEN': os.environ['GITLAB_TOKEN'], 'Content-Type': 'application/json'},
    method='POST',
)
out = json.loads(urllib.request.urlopen(req, context=ctx, timeout=30).read())
print('IID:', out.get('iid'))
print('URL:', out.get('web_url'))
"
```

**Step 3: Watch pipeline**

Poll `pipelines/<id>` every 30s until terminal. Once pipeline green and MR mergeable, merge via API (same pattern as MR !61).

---

## Task 6: Post-deploy visual confirmation

**Step 1: Confirm app container is on the new commit**

```bash
ssh bni@192.168.2.25 'docker ps --format "{{.Names}} {{.Image}}" | grep app'
```

Expected: image tag matches the new merge commit SHA.

**Step 2: Visual check (manual)**

Open https://kronos.letsdoitsmartly.com/traffic-lights and verify:

- [ ] Header shows "Traffic Lights Report" + Autofetch badge + "Score as of <Latest Month>" inline text
- [ ] No "Last 6 Months / Custom Range" dropdown button
- [ ] Live toggle still works
- [ ] Table rows still render correctly (Mit Patel = GREEN per MR !61)

**Step 3: Memory update**

Append a one-liner to `MEMORY.md` indicating the picker bug is resolved and the rolling-6-months window is now structural (not user-controlled).

---

## Verification checklist

- [ ] `npm run lint` clean
- [ ] `npx tsc --noEmit` clean
- [ ] `npm run test:unit -- --run` — 187 passing
- [ ] `npm run build` clean
- [ ] MR pipeline green
- [ ] Deploy succeeded
- [ ] Visual: header shows "Score as of <Month>", no picker button
- [ ] Live toggle still functions
