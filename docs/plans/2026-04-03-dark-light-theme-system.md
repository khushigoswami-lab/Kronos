# Dark/Light Theme System Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Replace all hardcoded colors across the entire Kronos app with CSS variable tokens, enabling seamless dark/light theme switching on every page, modal, popover, and component.

**Architecture:** Rewrite `globals.css` with BNI-official color tokens (light + corporate dark). Replace every hardcoded Tailwind color class and `dark:` prefix across 66 files with semantic token classes (`bg-card`, `text-foreground`, `text-muted-foreground`, `border-border`, etc.). Move theme toggle to header. Public pages follow the global theme. Charts use a runtime CSS var helper.

**Tech Stack:** Next.js 16, Tailwind CSS 4, shadcn/ui (new-york), next-themes, Recharts, Lucide icons

**Key decisions:**
- BNI Red updated from `#CC0000` to official `#CF202E`
- Dark mode: corporate dark with cool blue-gray tones
- Traffic light colors are theme-independent (same hex in both modes)
- Public pages (scores, profile) follow the global theme toggle
- PDF/email export files (`pdf.ts`, `email.ts`) are EXCLUDED — they need hardcoded hex

---

## Token Reference

Every component file should ONLY use these semantic classes. No raw color values.

### Text
| Semantic Class | Light | Dark | Use For |
|---|---|---|---|
| `text-foreground` | `#202124` | `#F0F0F2` | Primary text, headings |
| `text-muted-foreground` | `#656565` | `#9A9BA3` | Secondary text, labels, placeholders |
| `text-primary` | `#CF202E` | `#CF202E` | Brand accent text, links |
| `text-destructive` | (red) | (lighter red) | Error text |
| `text-card-foreground` | `#202124` | `#F0F0F2` | Text inside cards |

### Backgrounds
| Semantic Class | Light | Dark | Use For |
|---|---|---|---|
| `bg-background` | `#FFFFFF` | `#0F1117` | Page background |
| `bg-card` | `#FFFFFF` | `#1A1D27` | Cards, containers |
| `bg-muted` | `#F7F7F7` | `#242836` | Subtle backgrounds, table headers |
| `bg-accent` | `#F7F7F7` | `#242836` | Hover states |
| `bg-primary` | `#CF202E` | `#CF202E` | Primary buttons, active nav |
| `bg-primary-foreground` | `#FFFFFF` | `#FFFFFF` | Text on primary bg |
| `bg-popover` | `#FFFFFF` | `#1A1D27` | Dropdowns, popovers, modals |
| `bg-secondary` | `#F1F1F1` | `#2A2E3B` | Secondary buttons |

### Borders
| Semantic Class | Light | Dark | Use For |
|---|---|---|---|
| `border-border` | `#EEEEEE` | `rgba(255,255,255,0.1)` | All borders, dividers |
| `border-primary` | `#CF202E` | `#CF202E` | Focus rings, active borders |
| `ring-ring` | `#CF202E` | `#CF202E` | Focus rings |

### Status Colors (theme-independent, same in both modes)
These stay as Tailwind traffic-light utilities: `bg-traffic-green`, `bg-traffic-red`, `bg-traffic-orange`, `bg-traffic-grey`

### Status Semantic Colors (for info/warning/success/error badges)
Use new CSS variables for status feedback that adapts to theme:
| Token | Light | Dark | Use For |
|---|---|---|---|
| `--status-info-bg` | `#EFF6FF` (blue-50) | `#172554` (blue-950) | Info banners |
| `--status-info-text` | `#1E40AF` (blue-800) | `#93C5FD` (blue-300) | Info text |
| `--status-info-border` | `#BFDBFE` (blue-200) | `#1E3A5F` (blue-800) | Info borders |
| `--status-success-bg` | `#F0FDF4` (green-50) | `#052E16` (green-950) | Success banners |
| `--status-success-text` | `#166534` (green-800) | `#86EFAC` (green-300) | Success text |
| `--status-warning-bg` | `#FFFBEB` (amber-50) | `#451A03` (amber-950) | Warning banners |
| `--status-warning-text` | `#92400E` (amber-800) | `#FCD34D` (amber-300) | Warning text |
| `--status-error-bg` | `#FEF2F2` (red-50) | `#450A0A` (red-950) | Error banners |
| `--status-error-text` | `#991B1B` (red-800) | `#FCA5A5` (red-300) | Error text |

---

## Translation Cheat Sheet

Quick reference for replacing hardcoded classes:

```
bg-white                    → bg-card (inside cards) or bg-background (page level)
bg-gray-50                  → bg-muted
bg-gray-100                 → bg-muted
bg-gray-800                 → bg-card (in dark context) — but now just bg-card everywhere
bg-gray-900                 → bg-background or bg-card
bg-gray-950                 → bg-background
text-white                  → text-primary-foreground (on primary bg) or text-foreground (in dark)
text-gray-900               → text-foreground
text-gray-700               → text-foreground
text-gray-600               → text-muted-foreground
text-gray-500               → text-muted-foreground
text-gray-400               → text-muted-foreground
text-gray-300               → text-muted-foreground
border-gray-200             → border-border
border-gray-300             → border-border
border-gray-700             → border-border
border-gray-800             → border-border
hover:bg-gray-100           → hover:bg-accent
dark:bg-gray-*              → DELETE (CSS vars handle it)
dark:text-gray-*            → DELETE
dark:border-gray-*          → DELETE
dark:text-white             → DELETE
bg-bni-red                  → bg-primary
text-[#cc0000]              → text-primary
bg-[#cc0000]                → bg-primary
hover:bg-[#b30000]          → hover:bg-primary/85
focus:ring-[#cc0000]/30     → focus:ring-ring/30
focus:border-[#cc0000]/50   → focus:border-primary/50
bg-[#cc0000]/10             → bg-primary/10
bg-[#cc0000]/5              → bg-primary/5

Status badges (info/warning/success/error):
bg-blue-50 dark:bg-blue-950           → bg-status-info
text-blue-800 dark:text-blue-200      → text-status-info
border-blue-200 dark:border-blue-800  → border-status-info
bg-green-50 dark:bg-green-950         → bg-status-success
text-green-800 dark:text-green-200    → text-status-success
bg-amber-50 dark:bg-amber-950        → bg-status-warning
text-amber-800 dark:text-amber-200   → text-status-warning
bg-red-50 dark:bg-red-950            → bg-status-error
text-red-800 dark:text-red-200       → text-status-error
bg-yellow-50 dark:bg-yellow-950      → bg-status-warning
text-yellow-800 dark:text-yellow-200 → text-status-warning

Status text (standalone, not in badges):
text-green-600 dark:text-green-400   → text-status-success
text-red-600 dark:text-red-400       → text-status-error
text-amber-600 dark:text-amber-400   → text-status-warning
text-blue-600 dark:text-blue-400     → text-status-info
text-purple-600 dark:text-purple-400 → text-status-info (purple maps to info)
text-orange-600 dark:text-orange-400 → text-status-warning

Small colored dots (traffic light summary dots):
bg-emerald-500              → bg-traffic-green
bg-amber-500                → bg-traffic-orange
bg-red-500                  → bg-traffic-red
bg-gray-500                 → bg-traffic-grey
```

---

## Task 1: Rewrite globals.css — Foundation

**Files:**
- Modify: `src/app/globals.css`

**Step 1: Replace the entire `:root` block**

```css
:root {
  /* BNI Brand Colors (official) */
  --bni-red: #CF202E;
  --bni-red-dark: #A5101C;
  --bni-grey: #333333;

  /* Traffic Light Colors (theme-independent) */
  --traffic-green: #4caf50;
  --traffic-yellow: #ffeb3b;
  --traffic-orange: #ff9800;
  --traffic-red: #f44336;
  --traffic-grey: #9e9e9e;

  /* Core Tokens — Light */
  --background: #FFFFFF;
  --foreground: #202124;
  --card: #FFFFFF;
  --card-foreground: #202124;
  --popover: #FFFFFF;
  --popover-foreground: #202124;
  --primary: #CF202E;
  --primary-foreground: #FFFFFF;
  --secondary: #F1F1F1;
  --secondary-foreground: #202124;
  --muted: #F7F7F7;
  --muted-foreground: #656565;
  --accent: #F7F7F7;
  --accent-foreground: #202124;
  --destructive: #DC2626;
  --destructive-foreground: #FFFFFF;
  --border: #EEEEEE;
  --input: #EEEEEE;
  --ring: #CF202E;
  --radius: 0.5rem;

  /* Status Feedback */
  --status-info-bg: #EFF6FF;
  --status-info-text: #1E40AF;
  --status-info-border: #BFDBFE;
  --status-success-bg: #F0FDF4;
  --status-success-text: #166534;
  --status-success-border: #BBF7D0;
  --status-warning-bg: #FFFBEB;
  --status-warning-text: #92400E;
  --status-warning-border: #FDE68A;
  --status-error-bg: #FEF2F2;
  --status-error-text: #991B1B;
  --status-error-border: #FECACA;

  /* Chart Colors */
  --chart-1: #CF202E;
  --chart-2: #237DBD;
  --chart-3: #4caf50;
  --chart-4: #ff9800;
  --chart-5: #9C27B0;
  --chart-line: #237DBD;
  --chart-grid: #EEEEEE;
  --chart-text: #656565;

  /* Sidebar */
  --sidebar: #FFFFFF;
  --sidebar-foreground: #202124;
  --sidebar-primary: #CF202E;
  --sidebar-primary-foreground: #FFFFFF;
  --sidebar-accent: #F7F7F7;
  --sidebar-accent-foreground: #202124;
  --sidebar-border: #EEEEEE;
  --sidebar-ring: #CF202E;

  /* Ranking Colors */
  --rank-gold: #FFD700;
  --rank-silver: #C0C0C0;
  --rank-bronze: #CD7F32;
}
```

**Step 2: Replace the `.dark` block**

```css
.dark {
  --background: #0F1117;
  --foreground: #F0F0F2;
  --card: #1A1D27;
  --card-foreground: #F0F0F2;
  --popover: #1A1D27;
  --popover-foreground: #F0F0F2;
  --primary: #CF202E;
  --primary-foreground: #FFFFFF;
  --secondary: #2A2E3B;
  --secondary-foreground: #F0F0F2;
  --muted: #242836;
  --muted-foreground: #9A9BA3;
  --accent: #242836;
  --accent-foreground: #F0F0F2;
  --destructive: #EF4444;
  --destructive-foreground: #FFFFFF;
  --border: rgba(255, 255, 255, 0.1);
  --input: rgba(255, 255, 255, 0.15);
  --ring: #CF202E;

  /* Status Feedback — Dark */
  --status-info-bg: #172554;
  --status-info-text: #93C5FD;
  --status-info-border: #1E3A5F;
  --status-success-bg: #052E16;
  --status-success-text: #86EFAC;
  --status-success-border: #14532D;
  --status-warning-bg: #451A03;
  --status-warning-text: #FCD34D;
  --status-warning-border: #78350F;
  --status-error-bg: #450A0A;
  --status-error-text: #FCA5A5;
  --status-error-border: #7F1D1D;

  /* Chart Colors — Dark */
  --chart-1: #E8303E;
  --chart-2: #5BA8E0;
  --chart-3: #66BB6A;
  --chart-4: #FFB74D;
  --chart-5: #CE93D8;
  --chart-line: #5BA8E0;
  --chart-grid: rgba(255, 255, 255, 0.08);
  --chart-text: #9A9BA3;

  /* Sidebar — Dark */
  --sidebar: #1A1D27;
  --sidebar-foreground: #F0F0F2;
  --sidebar-primary: #CF202E;
  --sidebar-primary-foreground: #FFFFFF;
  --sidebar-accent: #242836;
  --sidebar-accent-foreground: #F0F0F2;
  --sidebar-border: rgba(255, 255, 255, 0.1);
  --sidebar-ring: #CF202E;
}
```

**Step 3: Update the `@theme inline` block**

Add the new tokens to the Tailwind theme. Keep existing traffic-light and sidebar mappings. Add:

```css
@theme inline {
  /* ... keep existing structure, update values ... */

  /* Status colors for Tailwind utilities */
  --color-status-info: var(--status-info-bg);
  --color-status-info-text: var(--status-info-text);
  --color-status-info-border: var(--status-info-border);
  --color-status-success: var(--status-success-bg);
  --color-status-success-text: var(--status-success-text);
  --color-status-success-border: var(--status-success-border);
  --color-status-warning: var(--status-warning-bg);
  --color-status-warning-text: var(--status-warning-text);
  --color-status-warning-border: var(--status-warning-border);
  --color-status-error: var(--status-error-bg);
  --color-status-error-text: var(--status-error-text);
  --color-status-error-border: var(--status-error-border);

  /* Chart colors */
  --color-chart-line: var(--chart-line);
  --color-chart-grid: var(--chart-grid);
  --color-chart-text: var(--chart-text);

  /* Ranking */
  --color-rank-gold: var(--rank-gold);
  --color-rank-silver: var(--rank-silver);
  --color-rank-bronze: var(--rank-bronze);
}
```

**Step 4: Remove the comment "Disable dark mode"**

Delete: `/* Disable dark mode - BNI uses light theme */`

**Step 5: Verify build**

Run: `npx next build` (or `npm run build`)
Expected: Builds without CSS errors

**Step 6: Commit**

```bash
git add src/app/globals.css
git commit -m "feat: rewrite CSS token system with BNI-official colors and corporate dark theme"
```

---

## Task 2: Update colors.ts — Add CSS Variable Helper

**Files:**
- Modify: `src/lib/constants/colors.ts`

**Step 1: Add a helper function for Recharts**

Recharts can't use CSS variables directly. Add a helper that reads computed CSS var values at runtime:

```typescript
/**
 * Read a CSS variable value at runtime (for chart libraries that need hex values).
 * Falls back to the provided default if the var isn't available (SSR).
 */
export function getCssVar(name: string, fallback: string): string {
  if (typeof window === "undefined") return fallback;
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

// Chart color getters
export function getChartColors() {
  return {
    line: getCssVar("--chart-line", "#237DBD"),
    grid: getCssVar("--chart-grid", "#EEEEEE"),
    text: getCssVar("--chart-text", "#656565"),
  };
}
```

Keep `TRAFFIC_LIGHT_COLORS`, `COLOR_STATUS_HEX`, and `TOTAL_SCORE_COLORS` unchanged — they're used in PDF/email exports and their hex values are theme-independent.

**Step 2: Commit**

```bash
git add src/lib/constants/colors.ts
git commit -m "feat: add getCssVar helper for chart libraries to read theme colors"
```

---

## Task 3: Move Theme Toggle to Header

**Files:**
- Modify: `src/components/layout/Header.tsx`
- Modify: `src/components/layout/Sidebar.tsx`

**Step 1: Update Header.tsx**

Add ThemeToggle to the right side of the header:

```tsx
import { ThemeToggle } from "./ThemeToggle";

// In the header JSX, add to the right side:
<div className="flex items-center gap-4 flex-1">
  {/* Mobile menu button - existing */}
  ...
  {title && <h1 ...>{title}</h1>}
</div>
<div className="flex items-center gap-2">
  <ThemeToggle />
</div>
```

Replace all hardcoded colors:
- `bg-gray-50 dark:bg-gray-800` → `bg-muted`
- `border-gray-200 dark:border-gray-700` → `border-border`
- `text-gray-900 dark:text-white` → `text-foreground`

**Step 2: Update Sidebar.tsx**

Remove the ThemeToggle from the footer section. Replace all hardcoded colors:
- `bg-white dark:bg-gray-900` → `bg-sidebar`
- `dark:border-gray-800` → `border-sidebar-border`
- `text-gray-900 dark:text-gray-100` → `text-sidebar-foreground`
- `text-gray-500 dark:text-gray-400` → `text-muted-foreground`
- `text-gray-700 dark:text-gray-300` → `text-sidebar-foreground`
- `hover:bg-gray-100 dark:hover:bg-gray-800` → `hover:bg-sidebar-accent`
- `bg-bni-red text-white` → `bg-primary text-primary-foreground`
- `text-white` (on BNI logo) → `text-primary-foreground`

**Step 3: Commit**

```bash
git add src/components/layout/Header.tsx src/components/layout/Sidebar.tsx
git commit -m "feat: move theme toggle to header, replace hardcoded colors in layout shell"
```

---

## Task 4: Update Remaining Layout Components

**Files:**
- Modify: `src/components/layout/UserMenu.tsx`
- Modify: `src/components/layout/ChapterSelector.tsx`
- Modify: `src/components/layout/ThemeToggle.tsx`
- Modify: `src/app/(dashboard)/layout.tsx`
- Modify: `src/app/admin/layout-client.tsx`

**Step 1: UserMenu.tsx**

- `hover:bg-gray-100 dark:hover:bg-gray-800` → `hover:bg-accent`
- `bg-bni-red` → `bg-primary`
- `text-white` → `text-primary-foreground`
- `text-gray-900 dark:text-gray-100` → `text-foreground`
- `text-gray-500 dark:text-gray-400` → `text-muted-foreground`

**Step 2: ChapterSelector.tsx**

- `text-gray-500` → `text-muted-foreground`
- `text-gray-400` → `text-muted-foreground`

**Step 3: ThemeToggle.tsx**

- `hover:bg-gray-100 dark:hover:bg-gray-800` → `hover:bg-accent`

**Step 4: Dashboard layout.tsx**

- `bg-gray-50 dark:bg-gray-950` → `bg-background`
- `bg-white dark:bg-gray-800` → `bg-card`
- `border-gray-200 dark:border-gray-700` → `border-border`
- `text-gray-900 dark:text-white` → `text-foreground`

**Step 5: Admin layout-client.tsx**

Same replacements as dashboard layout.

**Step 6: Commit**

```bash
git add src/components/layout/ src/app/(dashboard)/layout.tsx src/app/admin/layout-client.tsx
git commit -m "feat: theme tokens in all layout components"
```

---

## Task 5: Dashboard Pages — Traffic Lights & Summary

**Files:**
- Modify: `src/app/(dashboard)/traffic-lights/page.tsx`
- Modify: `src/app/(dashboard)/summary/page.tsx`
- Modify: `src/components/dashboard/TrafficLightsTable.tsx`
- Modify: `src/components/dashboard/ScoreCell.tsx`
- Modify: `src/components/dashboard/ColorBadge.tsx`
- Modify: `src/components/dashboard/TableSortHeader.tsx`
- Modify: `src/components/dashboard/SummaryCards.tsx`
- Modify: `src/components/dashboard/StatCard.tsx`
- Modify: `src/components/dashboard/TrendIndicator.tsx`

Apply the Translation Cheat Sheet to every file. Key specifics:

- `TrafficLightsTable.tsx`: The inline `SUMMARY_COLORS` object with hex values (`#4caf50`, etc.) — replace with CSS var references: `var(--traffic-green)`, or use the existing Tailwind classes `bg-traffic-green`.
- `ScoreCell.tsx`: References to `#9e9e9e` → use `var(--traffic-grey)` or conditional class.
- `summary/page.tsx`: Inline hex colors (`#16a34a`, `#dc2626`, `#2563eb`) in chart config → use `getCssVar()` helper or `var(--chart-*)` tokens.
- All `text-gray-900 dark:text-white` → `text-foreground`

**Commit:**
```bash
git commit -m "feat: theme tokens in traffic lights table and summary dashboard"
```

---

## Task 6: Dashboard Pages — Evolution & Members

**Files:**
- Modify: `src/app/(dashboard)/evolution/page.tsx`
- Modify: `src/components/dashboard/EvolutionGrid.tsx`
- Modify: `src/components/dashboard/EvolutionCell.tsx`
- Modify: `src/components/dashboard/MemberEvolutionMini.tsx`
- Modify: `src/components/dashboard/MemberDetailModal.tsx`
- Modify: `src/components/dashboard/MemberImprovementModal.tsx`
- Modify: `src/app/(dashboard)/members/page.tsx`
- Modify: `src/app/(dashboard)/members/[id]/page.tsx`

Key specifics:
- `MemberEvolutionMini.tsx`: Has its own `EVOLUTION_COLORS` object with hex values — replace with CSS var references.
- `MemberDetailModal.tsx`: Has `COLOR_MAP` with hex values — same treatment.
- `EvolutionGrid.tsx`: `#9e9e9e` reference → `var(--traffic-grey)`.
- `bg-card dark:bg-gray-800` → `bg-card`

**Commit:**
```bash
git commit -m "feat: theme tokens in evolution grid, member modals, and member pages"
```

---

## Task 7: Dashboard Pages — Lists, Cards & Filters

**Files:**
- Modify: `src/components/dashboard/TopPerformersList.tsx`
- Modify: `src/components/dashboard/NeedsAttentionList.tsx`
- Modify: `src/components/dashboard/MostImprovedCard.tsx`
- Modify: `src/components/dashboard/DateRangeFilter.tsx`
- Modify: `src/components/dashboard/ExportMenu.tsx`
- Modify: `src/components/dashboard/ScoringRulesDisplay.tsx`
- Modify: `src/components/dashboard/ScoringRuleCard.tsx`

Key specifics:
- `TopPerformersList.tsx`: Ranking colors (`#ffd700`, `#c0c0c0`, `#cd7f32`, `#e5e7eb`, `#1f2937`, `#6b7280`) → use `var(--rank-gold)`, `var(--rank-silver)`, `var(--rank-bronze)` for medals. For non-medal ranks use `var(--border)` and `var(--foreground)` / `var(--muted-foreground)`.
- `MostImprovedCard.tsx`: `bg-green-50 dark:bg-green-950` etc. → `bg-status-success` / `text-status-success-text`

**Commit:**
```bash
git commit -m "feat: theme tokens in dashboard lists, cards, and filters"
```

---

## Task 8: Charts

**Files:**
- Modify: `src/components/charts/ScoreTrendChart.tsx`
- Modify: `src/components/charts/ColorDistributionChart.tsx`
- Modify: `src/components/charts/MetricBreakdownChart.tsx`

Recharts uses inline hex values. Strategy:
1. Import `getChartColors` and `getCssVar` from `@/lib/constants/colors`
2. Call them inside the component (client component, so `window` is available)
3. Replace hardcoded hex with the helper:

```tsx
// Before:
<CartesianGrid stroke="#e5e7eb" />

// After:
const { grid, line, text } = getChartColors();
<CartesianGrid stroke={grid} />
```

Key replacements:
- `#3b82f6` → `getCssVar("--chart-line", "#237DBD")`
- `#e5e7eb` → `getCssVar("--chart-grid", "#EEEEEE")`
- `#374151` → `getCssVar("--chart-text", "#656565")`
- `#fff` (pie label fill) → `getCssVar("--foreground", "#202124")`

Note: Charts need to re-render when theme changes. Use `useTheme()` from next-themes and include `resolvedTheme` in the dependency that triggers color recalculation.

**Commit:**
```bash
git commit -m "feat: theme-aware chart colors using CSS variable helper"
```

---

## Task 9: Scoring & Settings Pages

**Files:**
- Modify: `src/app/(dashboard)/scoring-system/page.tsx`
- Modify: `src/app/(dashboard)/settings/page.tsx`
- Modify: `src/app/(dashboard)/upload/page.tsx`
- Modify: `src/components/settings/ProfileTab.tsx`
- Modify: `src/components/settings/ChapterInfoTab.tsx`
- Modify: `src/components/settings/ImportMappingsTab.tsx`
- Modify: `src/components/settings/ScoringRulesTab.tsx`
- Modify: `src/components/settings/BniAutomationTab.tsx` (if colors exist)

Apply Translation Cheat Sheet throughout:
- `bg-blue-50 dark:bg-blue-950 border-blue-200 dark:border-blue-800` → `bg-status-info border-status-info-border`
- `text-blue-800 dark:text-blue-200` → `text-status-info-text`
- `bg-purple-100` → `bg-status-info` (purple maps to info category)
- `text-purple-600` → `text-status-info-text`
- `bg-gray-100 dark:bg-gray-800` → `bg-muted`
- `text-gray-600 dark:text-gray-400` → `text-muted-foreground`
- `text-gray-500 dark:text-gray-400` → `text-muted-foreground`
- `text-gray-900 dark:text-white` → `text-foreground`
- `bg-orange-100 dark:bg-orange-900` → `bg-status-warning`
- `text-orange-600 dark:text-orange-400` → `text-status-warning-text`

**Commit:**
```bash
git commit -m "feat: theme tokens in scoring, settings, and upload pages"
```

---

## Task 10: Import Components

**Files:**
- Modify: `src/components/import/SmartUploadArea.tsx`
- Modify: `src/components/import/MemberMatchPreview.tsx`
- Modify: `src/components/import/ReportStatusDashboard.tsx`
- Modify: `src/components/import/FileDropzone.tsx` (if colors exist)
- Modify: `src/components/import/ImportWizard.tsx` (if colors exist)
- Modify: `src/components/import/ImportHistory.tsx` (if colors exist)
- Modify: `src/components/import/ImportResults.tsx` (if colors exist)

Key specifics:
- `SmartUploadArea.tsx`: Has report-type color map (`PALMS: "bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200"`) → replace with `"bg-status-info text-status-info-text"`
- `MemberMatchPreview.tsx`: Status badges (`bg-green-100 text-green-800`, `bg-yellow-100 text-yellow-800`, `bg-red-100 text-red-800`) → `bg-status-success text-status-success-text`, etc.
- `ReportStatusDashboard.tsx`: Status indicators with `text-green-500`, `border-green-500` etc. → use traffic light colors for these (they represent scoring status).
- `bg-white` → `bg-card`

**Commit:**
```bash
git commit -m "feat: theme tokens in import and upload components"
```

---

## Task 11: BNI Automation Components

**Files:**
- Modify: `src/components/bni-automation/AutofetchBadge.tsx`
- Modify: `src/components/bni-automation/FetchStatusCard.tsx`
- Modify: `src/components/bni-automation/AutofetchStatusCard.tsx`
- Modify: `src/components/bni-automation/CredentialForm.tsx`
- Modify: `src/components/bni-automation/FetchButton.tsx` (if colors exist)
- Modify: `src/components/bni-automation/BniAutomationSection.tsx` (if colors exist)

Key specifics:
- `AutofetchBadge.tsx`: Heavy use of status colors. Each status maps to a status token:
  - `bg-red-50 border-red-200 text-red-700 dark:...` → `bg-status-error border-status-error-border text-status-error-text`
  - `bg-yellow-50 border-yellow-200 text-yellow-700 dark:...` → `bg-status-warning border-status-warning-border text-status-warning-text`
  - `bg-green-50 border-green-200 text-green-700 dark:...` → `bg-status-success border-status-success-border text-status-success-text`
  - `bg-blue-50 border-blue-200 text-blue-700 dark:...` → `bg-status-info border-status-info-border text-status-info-text`
  - `bg-gray-100 border-gray-200 text-gray-600 dark:...` → `bg-muted border-border text-muted-foreground`
- `CredentialForm.tsx`: `text-blue-600`, `text-green-600`, `text-red-600` → `text-status-info-text`, `text-status-success-text`, `text-status-error-text`

**Commit:**
```bash
git commit -m "feat: theme tokens in BNI automation components"
```

---

## Task 12: Member Detail Components

**Files:**
- Modify: `src/components/members/LiveImprovementDashboard.tsx`
- Modify: `src/components/members/ImprovementSuggestions.tsx`
- Modify: `src/components/members/CEUMethodsDialog.tsx`

Key specifics:
- These files have the heaviest color usage (25+ occurrences in LiveImprovementDashboard alone)
- Status gradient backgrounds like `bg-gradient-to-br from-green-50 to-emerald-50 dark:from-green-950 dark:to-emerald-950` → simplify to `bg-status-success`
- Icon backgrounds like `bg-green-100 dark:bg-green-900` → `bg-status-success`
- Icon text like `text-green-600 dark:text-green-400` → `text-status-success-text`
- Color legend items (`bg-green-500`, `bg-amber-500`, `bg-red-500`, `bg-gray-400`) → traffic light utilities
- `CEUMethodsDialog.tsx`: Category color maps → replace with status token equivalents

**Commit:**
```bash
git commit -m "feat: theme tokens in member improvement and CEU components"
```

---

## Task 13: Profile Reviews

**Files:**
- Modify: `src/app/(dashboard)/profile-reviews/page.tsx`
- Modify: `src/app/(dashboard)/profile-reviews/[id]/SubmissionReview.tsx`

Key specifics:
- `SubmissionReview.tsx` has 19 color occurrences including diff display colors:
  - `bg-emerald-50 dark:bg-emerald-900/20 text-emerald-800 dark:text-emerald-300` (additions) → `bg-status-success text-status-success-text`
  - `bg-red-50 dark:bg-red-900/20 text-red-800 dark:text-red-300` (removals) → `bg-status-error text-status-error-text`
  - `bg-amber-50 dark:bg-amber-900/10` (pending) → `bg-status-warning`
  - `bg-gray-50 dark:bg-gray-800/50` → `bg-muted`
  - Reject button: `border-red-300 text-red-600 dark:...` → `border-destructive/30 text-destructive`
  - Dialog: `dark:bg-gray-800 dark:border-gray-700 dark:text-white` → remove all `dark:` prefixes, use `bg-card border-border text-foreground`

**Commit:**
```bash
git commit -m "feat: theme tokens in profile review pages and submission diffs"
```

---

## Task 14: Public Scores Page

**Files:**
- Modify: `src/app/public/[token]/layout.tsx`
- Modify: `src/app/public/[token]/PublicScoreBoard.tsx`
- Modify: `src/app/public/[token]/[memberId]/page.tsx`

The public scores page currently has a forced dark theme. We're making it follow the global theme.

**Step 1: Update layout.tsx**

```tsx
// Before:
<div className="min-h-screen bg-gradient-to-b from-gray-950 via-gray-950 to-gray-900">

// After:
<div className="min-h-screen bg-background">
```

**Step 2: Update PublicScoreBoard.tsx**

Replace the dark-only color scheme:
- `STATUS_CONFIG` object: Replace Tailwind color classes with theme-aware versions
  - `bg-emerald-500` → `bg-traffic-green`
  - `ring-emerald-500/30` → `ring-traffic-green/30`
  - `text-emerald-400` → `text-traffic-green`
  - Same pattern for amber, red, grey
- Header: `bg-gray-950/95` → `bg-card/95`
- `text-white` → `text-foreground`
- `text-gray-400` → `text-muted-foreground`
- `text-gray-500` → `text-muted-foreground`
- `text-gray-600` → `text-muted-foreground`
- `text-gray-700` → `text-muted-foreground`
- `text-gray-800` (circle track) → `text-border`
- `border-gray-800/50` → `border-border`
- `bg-gray-900` (search input) → `bg-muted`
- `bg-gray-900/60` (card) → `bg-card`
- `bg-gray-800/80` (hover) → `hover:bg-accent`
- `focus:ring-red-600/50` → `focus:ring-ring/50`
- `bg-amber-500/20 text-amber-400` (rank 1) → `bg-rank-gold/20 text-rank-gold`
- `bg-gray-800 text-amber-300` (rank 2-3) → `bg-muted text-rank-gold`

**Step 3: Add floating ThemeToggle**

Add to the public layout a floating theme toggle positioned top-right:

```tsx
import { ThemeToggle } from "@/components/layout/ThemeToggle";

// In the layout JSX:
<div className="min-h-screen bg-background">
  <div className="fixed top-4 right-4 z-50">
    <ThemeToggle />
  </div>
  <main ...>{children}</main>
</div>
```

**Commit:**
```bash
git commit -m "feat: public scores page follows global theme with floating toggle"
```

---

## Task 15: Profile Form (Public)

**Files:**
- Modify: `src/app/profile/[token]/layout.tsx`
- Modify: `src/app/profile/[token]/MemberSelector.tsx`
- Modify: `src/app/profile/[token]/[memberId]/ProfileForm.tsx`
- Modify: `src/app/profile/[token]/[memberId]/OtpModal.tsx`
- Modify: `src/app/profile/[token]/[memberId]/FileUpload.tsx`
- Modify: `src/app/profile/[token]/[memberId]/AddressField.tsx`

**Step 1: Update profile layout.tsx**

```tsx
// Before:
<div className="min-h-screen bg-gray-50">

// After:
<div className="min-h-screen bg-background">
  <div className="fixed top-4 right-4 z-50">
    <ThemeToggle />
  </div>
  {children}
</div>
```

**Step 2: ProfileForm.tsx (22 occurrences)**

This file has the most `#cc0000` hardcoded references. Bulk replacements:
- ALL `text-[#cc0000]` → `text-primary`
- ALL `bg-[#cc0000]` → `bg-primary`
- ALL `hover:bg-[#b30000]` → `hover:bg-primary/85`
- ALL `bg-[#cc0000]/10` → `bg-primary/10`
- ALL `bg-[#cc0000]/5` → `bg-primary/5`
- ALL `hover:border-[#cc0000]/40` → `hover:border-primary/40`
- ALL `hover:bg-[#cc0000]/5` → `hover:bg-primary/5`
- ALL `focus:ring-[#cc0000]/30` → `focus:ring-ring/30`
- ALL `focus:border-[#cc0000]/50` → `focus:border-primary/50`
- ALL `shadow-[#cc0000]/20` → `shadow-primary/20`
- ALL `hover:shadow-[#cc0000]/30` → `hover:shadow-primary/30`
- ALL `hover:text-[#b30000]` → `hover:text-primary/85`
- ALL `ring-[#cc0000]/20` → `ring-ring/20`
- `border-gray-200` → `border-border`
- `border-gray-300` → `border-border`
- `text-gray-900` → `text-foreground`
- `text-gray-400` → `text-muted-foreground`
- `placeholder:text-gray-400` → `placeholder:text-muted-foreground`
- `bg-white` → `bg-card`
- `text-white` (on primary buttons) → `text-primary-foreground`

**Step 3: OtpModal.tsx**

Same `#cc0000` → `primary` pattern. Plus:
- `border-gray-200` → `border-border`
- `text-gray-900` → `text-foreground`

**Step 4: FileUpload.tsx**

- `text-[#cc0000]` → `text-primary`
- `border-gray-300` → `border-border`
- `hover:border-[#cc0000]/40` → `hover:border-primary/40`
- `hover:bg-[#cc0000]/5` → `hover:bg-primary/5`

**Step 5: AddressField.tsx**

- `border-gray-200 dark:border-gray-700` → `border-border`
- `text-gray-900` → `text-foreground`
- `placeholder:text-gray-400` → `placeholder:text-muted-foreground`
- `focus:ring-[#cc0000]/30` → `focus:ring-ring/30`
- `focus:border-[#cc0000]/50` → `focus:border-primary/50`
- `text-[#cc0000]` → `text-primary`

**Step 6: MemberSelector.tsx**

- `bg-white` → `bg-card`
- `border-gray-200` → `border-border`
- `text-gray-900` → `text-foreground`
- `placeholder:text-gray-400` → `placeholder:text-muted-foreground`
- `focus:ring-[#cc0000]/30` → `focus:ring-ring/30`
- `focus:border-[#cc0000]/50` → `focus:border-primary/50`
- `hover:border-[#cc0000]/30` → `hover:border-primary/30`
- `bg-[#cc0000]/10 text-[#cc0000]` → `bg-primary/10 text-primary`
- `text-gray-400 group-hover:text-[#cc0000]` → `text-muted-foreground group-hover:text-primary`

**Commit:**
```bash
git commit -m "feat: theme tokens in public profile form, OTP modal, and file upload"
```

---

## Task 16: Auth & Admin Pages

**Files:**
- Modify: `src/app/(auth)/layout.tsx`
- Modify: `src/components/forms/LoginForm.tsx`
- Modify: `src/app/admin/page.tsx`
- Modify: `src/app/admin/users/page.tsx`
- Modify: `src/app/admin/chapters/page.tsx`
- Modify: `src/app/admin/chapters/[id]/page.tsx`
- Modify: `src/app/admin/analytics/page.tsx`
- Modify: `src/app/admin/global-settings/page.tsx`

Key specifics:
- Auth layout: `bg-gray-50 dark:bg-gray-900` → `bg-background`
- Admin page stat cards: `text-blue-600` / `bg-blue-100` → `text-status-info-text` / `bg-status-info`, same for green→success, purple→info, orange→warning
- Users page: `bg-yellow-50 border-yellow-200` → `bg-status-warning border-status-warning-border`; `text-green-500` / `text-yellow-700` → `text-status-success-text` / `text-status-warning-text`
- `bg-card dark:bg-gray-800` → `bg-card`
- `text-red-500` → `text-destructive`

**Commit:**
```bash
git commit -m "feat: theme tokens in auth and admin pages"
```

---

## Task 17: Forms

**Files:**
- Modify: `src/components/forms/MemberForm.tsx`
- Modify: `src/components/forms/UserForm.tsx`
- Modify: `src/components/forms/ChapterForm.tsx` (if colors exist)
- Modify: `src/components/forms/ChapterScoringRulesForm.tsx`

Key specifics:
- `text-red-500` (validation errors) → `text-destructive`
- `text-gray-400` → `text-muted-foreground`
- `bg-purple-100 text-purple-600` → `bg-status-info text-status-info-text`

**Commit:**
```bash
git commit -m "feat: theme tokens in form components"
```

---

## Task 18: shadcn/ui Component Overrides

**Files:**
- Modify: `src/components/ui/badge.tsx`
- Modify: `src/components/ui/calendar.tsx`
- Modify: `src/components/ui/date-picker.tsx`
- Verify: all other `src/components/ui/*.tsx` files for any hardcoded colors

**Step 1: badge.tsx**

Traffic light badge variants already use `bg-traffic-*` — these are fine. No changes needed.

**Step 2: calendar.tsx**

Replace all hardcoded colors:
- `hover:bg-gray-100` → `hover:bg-accent`
- `text-gray-600` → `text-muted-foreground`
- `text-gray-800` → `text-foreground`
- `border-gray-200` → `border-border`
- `hover:border-gray-300` → `hover:border-border`
- `focus:ring-[#cc0000]/30` → `focus:ring-ring/30`
- `text-gray-300` → `text-muted-foreground/50`
- `text-gray-700` → `text-foreground`
- `hover:bg-[#cc0000]/10` → `hover:bg-primary/10`
- `hover:text-[#cc0000]` → `hover:text-primary`
- `bg-[#cc0000] text-white` → `bg-primary text-primary-foreground`
- `text-[#cc0000] ring-[#cc0000]/20` → `text-primary ring-ring/20`

**Step 3: date-picker.tsx**

- `hover:border-gray-300` → `hover:border-border`
- `focus:ring-[#cc0000]/30 focus:border-[#cc0000]/50` → `focus:ring-ring/30 focus:border-primary/50`

**Step 4: Scan remaining UI components**

Check `loading-state.tsx`, `error-state.tsx`, `empty-state.tsx`, `skeleton.tsx` for any hardcoded colors.

**Commit:**
```bash
git commit -m "feat: theme tokens in shadcn/ui component overrides"
```

---

## Task 19: Final Sweep & Verification

**Step 1: Search for remaining hardcoded colors**

```bash
# Search for any remaining hardcoded Tailwind color classes
grep -rn "bg-gray-\|text-gray-\|border-gray-\|bg-red-\|bg-blue-\|bg-green-\|bg-amber-\|bg-yellow-\|bg-purple-\|bg-orange-\|bg-emerald-\|text-white\b\|bg-white\b" src/ --include="*.tsx" --include="*.ts" | grep -v "node_modules\|\.d\.ts\|pdf\.ts\|email\.ts"

# Search for remaining #cc0000 references
grep -rn "#cc0000\|#CC0000\|#b30000\|#990000" src/ --include="*.tsx" --include="*.ts" | grep -v "pdf\.ts\|email\.ts"

# Search for remaining dark: prefixes
grep -rn "dark:" src/ --include="*.tsx" | grep -v "node_modules\|globals\.css"
```

Expected: No results (or only in excluded files).

**Step 2: Visual verification**

1. Start dev server: `npm run dev`
2. Open browser, test theme toggle on every page:
   - `/traffic-lights` — table colors, badges, score cells
   - `/summary` — charts, stat cards
   - `/evolution` — evolution grid cells
   - `/members` — member list, member detail modal
   - `/upload` — file dropzone, import wizard
   - `/settings` — all tabs
   - `/scoring-system` — scoring rules cards
   - `/profile-reviews` — review list, submission diff view
   - `/public/{token}` — public scoreboard with floating toggle
   - `/profile/{token}` — member selector, profile form, OTP modal
   - `/login` — auth page
   - `/admin` — all admin pages
3. Check each page in both light and dark modes
4. Verify charts render correctly in both modes
5. Test modals, popovers, dropdowns, tooltips in both modes

**Step 3: Accessibility check**

Verify contrast ratios meet WCAG AA (4.5:1 for normal text):
- Light mode: `#202124` on `#FFFFFF` = 16.5:1 (pass)
- Light mode muted: `#656565` on `#FFFFFF` = 5.4:1 (pass)
- Dark mode: `#F0F0F2` on `#0F1117` = 16.8:1 (pass)
- Dark mode muted: `#9A9BA3` on `#0F1117` = 7.3:1 (pass)
- BNI Red on white: `#CF202E` on `#FFFFFF` = 5.2:1 (pass)
- BNI Red on dark: `#CF202E` on `#0F1117` = 3.5:1 (used only for accents/buttons with white text, not body text — acceptable)

**Step 4: Final commit**

```bash
git commit -m "feat: dark/light theme system complete — all pages and components themed"
```

---

## Parallelization Guide

For subagent-driven execution, these task groups are independent and can run in parallel:

**Parallel Group A (after Tasks 1-4 are done):**
- Task 5 (Traffic Lights & Summary)
- Task 6 (Evolution & Members)
- Task 7 (Lists, Cards & Filters)
- Task 8 (Charts)

**Parallel Group B (after Tasks 1-4 are done):**
- Task 9 (Scoring & Settings)
- Task 10 (Import Components)
- Task 11 (BNI Automation)
- Task 12 (Member Detail Components)

**Parallel Group C (after Tasks 1-4 are done):**
- Task 13 (Profile Reviews)
- Task 14 (Public Scores)
- Task 15 (Profile Form)
- Task 16 (Auth & Admin)
- Task 17 (Forms)
- Task 18 (shadcn/ui Components)

Task 19 (Final Sweep) must run last after everything else is complete.
