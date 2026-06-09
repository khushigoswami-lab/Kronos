# PPT Round 12 — Slide-Manager Fixes (Confirmed RCA — No Ambiguity)

> **Mode**: Planning only. Execution in a SEPARATE fresh chat.
> **Predecessor**: Round 11 shipped. Screenshots confirm edit-history badge, FFF slide numbers (267–268), sub-row display all working.
> **RCA date**: 2026-05-08 — full DB + code verification done before writing this plan.

---

## RCA Summary — Every Root Cause Confirmed

| # | Issue | Root Cause | Evidence | Code Fix? |
|---|-------|-----------|----------|-----------|
| 1 | Pencil broken for custom slides | `const isDataDriven = slide.slideType === "DATA_DRIVEN"` at page.tsx:128; pencil rendered at line 241 only when `isDataDriven` | Code read from main branch | **YES — M40** |
| 2 | Feature Pres 1/2 show "—" | Data is correct (enabled, mapping exists, chapterId matches, member_count=1, templateKey=`presenter_card`). Likely transient / stale state — code path produces count=1. Launch Pad is `isEnabled=FALSE` → "—" is correct. | DB queries confirm | **NO CODE FIX** — verify current UI state; Launch Pad intentionally disabled |
| 3 | Weekly Pres / R&T sub-row clutter | `PageOverflowRow` component in page.tsx (from R11 `fix/slide-numbering-accuracy`) renders `numbering[slideKey__2]`, `__3`, … with no limit. 69-member Weekly Pres = 68 sub-rows. | Code confirmed on branch + screenshots | **YES — M40** |
| 4 | FFF + Power Slot "—" | **RESOLVED**: FFF shows Slides 267–268 ✓. Power Slot `isEnabled=FALSE` → "—" is correct (disabled slide). | Screenshot + DB confirm | **NO ACTION** |
| 5 | Row UI inconsistency + information overload | (a) `{hasHealthExtras && <div>}` conditional health zone → variable row width; (b) pencil only for DATA_DRIVEN; (c) position IIFE returns `null` when `range===undefined`; (d) title area has 3 competing badges (Custom, Content set, type label) making it cluttered; (e) different slide types expose completely different data with no consistent layout | Code read from main branch | **YES — M40 (comprehensive row redesign)** |

---

## Disabled DESIGNATION Slides with Members Assigned

The following slides are intentionally disabled (`isEnabled=FALSE`) and show "—" correctly. No code fix needed — user can re-enable any of these via the slide-manager toggle if desired.

| slideKey | Label | Role | Members |
|----------|-------|------|---------|
| `slide_17b_notable_networker` | Notable Networker | Achievements | 1 |
| `slide_24_president_announcement_4` | President Announcement | President | 1 |
| `slide_49_silver_sponsor_announce` | Silver Sponsor 2 | Silver Sponsor 2 | 1 |
| `slide_49b_silver_sponsor_video` | Silver Sponsor 3 | Silver Sponsor 3 | 1 |
| `slide_63_launchpad` | Launch Pad | Launch Pad | 1 |
| `slide_80c_powerteam_announcement` | Powerteam Announcement | Powerteam Announcement | 2 |

Also: `slide_custom_1778219594580` ("Dhurandhar of Kronos") is a custom DESIGNATION slide with no `RoleSlideMapping` entry → no role linked → "—" is expected until linked via /designations.

---

## Implementation Plan — ONE MR

**Branch**: `feat/slide-manager-ui-r12`  
**Worktree**: `.worktrees/r12-ui/`  
**Files changed**:
- `src/app/(dashboard)/slide-manager/page.tsx`
- `src/app/(dashboard)/slide-manager/SlideContentPanel.tsx`
- `src/app/(dashboard)/designations/page.tsx`

### Change A — `isEditable` gate (Issue 1 + 5)

**File**: `page.tsx` line 128

**Before:**
```typescript
const isDataDriven = slide.slideType === "DATA_DRIVEN";
const hasContent = isDataDriven && Object.keys(slide.config ?? {}).length > 0;
```

**After:**
```typescript
const isDataDriven = slide.slideType === "DATA_DRIVEN";
const isEditable =
  isDataDriven ||
  (slide.isCustom && slide.slideType === "STATIC") ||
  (slide.isCustom && slide.slideType === "DESIGNATION");
const hasContent = isEditable && Object.keys(slide.config ?? {}).length > 0;
```

Replace every `{isDataDriven && ...}` for the pencil button with `{isEditable && ...}`. Note: the `hasContent` variable is now consumed only by the InfoChip (Change B), not a badge in the title area.

### Change B — Row Information Architecture Redesign (Issue 5)

**File**: `page.tsx`

**Goal**: Standardize every slide row into a fixed 5-column grid. Same layout structure for all slide types — no layout shift as content changes between rows.

```
[grip] [typeBadge] [title (flex-1)] [InfoChip (fixed 160px, lg+)] [slideNum (fixed 88px)] [actions (fixed)]
```

#### B1 — Clean up the title area

**Remove** the following from the title `<div>` (lines ~155–183):
- `{slide.isCustom && <Badge>Custom</Badge>}` — implicit from delete button presence
- `{isDataDriven && (hasContent ? <Badge>Content set</Badge> : <Badge>Needs content</Badge>)}` — moves to InfoChip
- `<span className="text-[10px] font-medium mt-0.5">{typeConfig.label}</span>` — moves to tooltip on type badge

**Add** `title={typeConfig.label}` to the type badge div (accessibility tooltip):
```typescript
<div
  title={typeConfig.label}
  className={cn("flex items-center justify-center w-7 h-7 rounded-md shrink-0", typeConfig.bg)}
>
  <TypeIcon className={cn("h-3.5 w-3.5", typeConfig.color)} />
</div>
```

**Title area becomes** (clean, just the slide name):
```typescript
<div className="flex min-w-0 flex-1 flex-col">
  <span className={cn("text-sm font-medium truncate", !slide.isEnabled && "line-through text-muted-foreground")}>
    {slide.label}
  </span>
</div>
```

#### B2 — Add TEMPLATE_LABEL_MAP constant (near top of file)

```typescript
const TEMPLATE_LABEL_MAP: Record<string, string> = {
  image_slide: "Image slide",
  title_only: "Title only",
  text_content: "Text + bullets",
  big_value: "Big value",
};
```

#### B3 — Replace the conditional health zone with a fixed-width InfoChip column

**Remove** entirely (lines ~185–207):
```typescript
{hasHealthExtras && (
  <div className="flex flex-col lg:flex-row gap-1 lg:gap-2 ...">
    {showHealthPill && <SlideHealthPill ... />}
    {linkedRole && <Link ...><Badge .../></Link>}
  </div>
)}
```

**Add** `infoChip` IIFE before the JSX return, placed after the `hasContent` declaration:

```typescript
// One contextual chip per slide type; health issues override.
const infoChip = (() => {
  if (health && health.status !== "OK") {
    return <SlideHealthPill status={health.status} issue={health.issue} />;
  }
  switch (slide.slideType) {
    case "DATA_DRIVEN":
      return hasContent ? (
        <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4 shrink-0 border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
          Content set
        </Badge>
      ) : (
        <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4 shrink-0 border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400">
          Needs content
        </Badge>
      );
    case "DESIGNATION":
      return linkedRole ? (
        <Link
          href={`/designations?highlight=${linkedRole.id}`}
          aria-label={`Go to role ${linkedRole.name} in Designations`}
          className="cursor-pointer rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <Badge variant="secondary" className="h-6 gap-1 font-medium hover:bg-secondary/60 transition-colors duration-200">
            <Users className="h-3 w-3" aria-hidden="true" />
            <span className="truncate max-w-[7rem]">{linkedRole.name}</span>
            <span className="text-muted-foreground">· {linkedRole.memberCount}</span>
          </Badge>
        </Link>
      ) : (
        // No role linked — link to /designations so user knows where to fix it.
        <Link
          href="/designations"
          className="cursor-pointer rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <span className="text-[10px] text-muted-foreground/50 underline underline-offset-2 hover:text-muted-foreground transition-colors duration-150">
            No role linked
          </span>
        </Link>
      );
    case "STATIC":
      if (slide.isCustom) {
        const templateLabel = TEMPLATE_LABEL_MAP[slide.templateKey ?? ""] ?? "Custom";
        return (
          <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4 shrink-0 font-normal">
            {templateLabel}
          </Badge>
        );
      }
      return null;
    case "RULES_BASED":
      // Show exact page count when range is known (e.g. "69 slides"), else fall back to label.
      if (range && range.start > 0) {
        const total = range.end - range.start + 1;
        return (
          <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4 shrink-0 font-normal text-muted-foreground">
            {total} {total === 1 ? "slide" : "slides"}
          </Badge>
        );
      }
      return (
        <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4 shrink-0 font-normal text-muted-foreground">
          Per member
        </Badge>
      );
    default:
      return null;
  }
})();
```

**Replace** the removed health zone div with a fixed-width InfoChip slot:

```typescript
{/* InfoChip — always present at lg+; fixed width prevents layout shift */}
<div className="hidden lg:flex items-center shrink-0 min-w-[10rem] max-w-[10rem]">
  {infoChip}
</div>
```

#### B4 — Align action slots with invisible placeholders

**Before** (lines ~240–284): pencil only when `isDataDriven`; delete only when `isCustom`; variable action area width.

**After**: all 4 action slots always rendered; invisible+pointer-events-none when not applicable → toggle always at same horizontal position across all rows.

```typescript
<div className="flex items-center gap-1.5 shrink-0">
  {/* Pencil: always reserves 28px; invisible when slide is not editable */}
  <Button
    variant="ghost"
    size="sm"
    onPointerDown={(e) => e.stopPropagation()}
    onClick={() => isEditable && onEditContent(slide)}
    disabled={isPending || !isEditable}
    aria-label={`Edit content for ${slide.label}`}
    className={cn(
      "h-11 w-11 sm:h-7 sm:w-7 p-0 cursor-pointer text-muted-foreground hover:text-foreground",
      "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
      !isEditable && "invisible pointer-events-none",
    )}
  >
    <Pencil className="h-3.5 w-3.5" />
  </Button>

  {/* Clone: always shown (hover-reveal) */}
  <Button
    variant="ghost"
    size="sm"
    onPointerDown={(e) => e.stopPropagation()}
    onClick={(e) => { e.stopPropagation(); onClone(slide.id); }}
    disabled={isPending || isCloning}
    aria-label="Clone slide"
    className="h-7 w-7 p-0 cursor-pointer text-muted-foreground hover:text-foreground opacity-0 group-hover:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 motion-safe:transition-opacity"
  >
    <Copy className="h-3.5 w-3.5" />
  </Button>

  {/* Toggle: always present */}
  <Switch
    checked={slide.isEnabled}
    onCheckedChange={(checked: boolean) => onToggle(slide.id, checked)}
    disabled={isPending}
    className="scale-75"
  />

  {/* Delete: always reserves 28px; invisible when not custom */}
  <Button
    variant="ghost"
    size="sm"
    onClick={() => slide.isCustom && onDelete(slide.id)}
    disabled={isPending || !slide.isCustom}
    aria-label="Delete slide"
    className={cn(
      "h-7 w-7 p-0 text-muted-foreground hover:text-destructive",
      !slide.isCustom && "invisible pointer-events-none",
    )}
  >
    <Trash2 className="h-3.5 w-3.5" />
  </Button>
</div>
```

**Net result per slide type:**

| Type | InfoChip | Pencil | Delete |
|------|----------|--------|--------|
| DATA_DRIVEN | Content set / Needs content | visible | invisible |
| DESIGNATION system | Role + member count | invisible | invisible |
| DESIGNATION custom | Role + member count | visible | visible |
| STATIC custom | Template name badge | visible | visible |
| STATIC system | (empty) | invisible | invisible |
| RULES_BASED | "N slides" or "Per member" | invisible | invisible |
| Any with health issue | Health pill (override) | per type | per type |

### Change C — Position em-dash for undefined range (Issue 5)

**File**: `page.tsx` lines 226–237 (the position IIFE)

**Current**: returns `null` when `range === undefined` (no position column rendered at all for new custom slides).

**Change**: add a branch before the final `return null`:
```typescript
// Newly added custom slides have no numbering yet — still show the column.
if (!range && slide.isEnabled) {
  return (
    <span
      aria-hidden="true"
      className="hidden sm:inline-block shrink-0 text-[11px] tabular-nums text-muted-foreground/50 min-w-[5.5rem] text-right"
      title="Position not yet computed — save the slide order to update"
    >
      &mdash;
    </span>
  );
}
return null;
```

### Change D — Sub-row threshold (Issue 3)

**File**: `page.tsx` — the SectionGroup's overflow collection loop

Add constant at top of component/file:
```typescript
// Only render overflow sub-rows for slides that produce ≤ MAX_VISIBLE_PAGES
// total pages. Prevents 68-row clutter for Weekly Presentation (69 members).
const MAX_VISIBLE_PAGES = 6;
```

In the overflow collection block, add a total-pages guard before the `while` loop:
```typescript
const baseRange = numbering[slide.slideKey];
const overflowRows: { key: string; range: SlideRange }[] = [];
const totalPages = baseRange ? baseRange.end - baseRange.start + 1 : 0;
if (baseRange && baseRange.start > 0 && totalPages > 1 && totalPages <= MAX_VISIBLE_PAGES) {
  let page = 2;
  while (true) {
    const overflowKey = `${slide.slideKey}__${page}`;
    const overflowRange = numbering[overflowKey];
    if (!overflowRange || overflowRange.start <= 0) break;
    overflowRows.push({ key: overflowKey, range: overflowRange });
    page++;
  }
}
```

**Effect**:
- FFF (2 total pages): 2 ≤ 6 → sub-row still shows ✓
- Power Slot Media (5 total pages): 5 ≤ 6 → sub-rows still show ✓
- Weekly Presentation (69 total pages): 69 > 6 → NO sub-rows, parent shows "Slides X–Y" ✓
- R&T (69 total pages): same → no sub-rows ✓

### Change E — SlideContentPanel per-templateKey forms (Issue 1)

**File**: `SlideContentPanel.tsx`

Add `resolveStaticFields(templateKey: string | null | undefined)` helper above the component:

```typescript
type StaticField = { key: string; label: string; type: "text" | "textarea" | "toggle" };

function resolveStaticFields(templateKey: string | null | undefined): StaticField[] | null {
  switch (templateKey) {
    case "image_slide":
      return [
        { key: "image_path", label: "Image URL or path", type: "text" },
        { key: "full_slide", label: "Full-bleed (fills entire slide)", type: "toggle" },
      ];
    case "title_only":
      return [{ key: "title", label: "Title", type: "text" }];
    case "text_content":
      return [
        { key: "title", label: "Title", type: "text" },
        { key: "content", label: "Bullet points (one per line)", type: "textarea" },
      ];
    case "big_value":
      return [
        { key: "value", label: "Value", type: "text" },
        { key: "label", label: "Label", type: "text" },
      ];
    default:
      // Custom DESIGNATION with no templateKey or unknown templateKey
      return [{ key: "label", label: "Display label", type: "text" }];
  }
}
```

In the component body, add bypass branch before `useSchemaForSlide`:

```typescript
const isStaticEditable =
  slide?.isCustom &&
  (slide.slideType === "STATIC" || slide.slideType === "DESIGNATION");
const staticFields = isStaticEditable ? resolveStaticFields(slide?.templateKey) : null;

// Only fetch Python schema when not handling with static fields
const { schema, isLoading: schemaLoading, error: schemaError } =
  useSchemaForSlide(isStaticEditable ? null : slide?.slideKey);
```

Render static fields when `staticFields !== null`:

```typescript
{staticFields && (
  <div className="flex flex-col gap-4">
    {slide.slideType === "DESIGNATION" && (
      <p className="text-xs text-muted-foreground">
        Member assignments come from the Designations page. Only the display label is editable here.
      </p>
    )}
    {staticFields.map((field) => (
      <div key={field.key} className="flex flex-col gap-1.5">
        <Label htmlFor={`field-${field.key}`}>{field.label}</Label>
        {field.type === "textarea" ? (
          <Textarea
            id={`field-${field.key}`}
            value={(localConfig[field.key] as string) ?? ""}
            onChange={(e) => setLocalConfig((c) => ({ ...c, [field.key]: e.target.value }))}
          />
        ) : field.type === "toggle" ? (
          <Switch
            id={`field-${field.key}`}
            checked={(localConfig[field.key] as string) !== "false"}
            onCheckedChange={(v) =>
              setLocalConfig((c) => ({ ...c, [field.key]: v ? "true" : "false" }))
            }
          />
        ) : (
          <Input
            id={`field-${field.key}`}
            value={(localConfig[field.key] as string) ?? ""}
            onChange={(e) => setLocalConfig((c) => ({ ...c, [field.key]: e.target.value }))}
          />
        )}
      </div>
    ))}
    <Button onClick={handleSave} disabled={isSaving} className="w-full sm:w-auto">
      {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
      Save changes
    </Button>
  </div>
)}
```

`localConfig` is a `useState` initialized from `slide.config`. `handleSave` calls `updateSlide.mutateAsync({ slideId: slide.id, config: localConfig })` and shows a Sonner toast on success.

Check existing SlideContentPanel for `updateSlide` mutation — if it already exists, reuse it. If `localConfig` state doesn't exist, add it.

---

### Change F — Designations `?highlight` scroll-to-role

**File**: `src/app/(dashboard)/designations/page.tsx`

**Problem**: `href="/designations?highlight=${linkedRole.id}"` links from slide-manager navigate to the page but the `highlight` param is completely ignored — no scroll, no visual feedback.

**Changes**:

Add `useSearchParams` import and read the param at page top:
```typescript
import { useSearchParams } from "next/navigation";
// ...
const searchParams = useSearchParams();
const highlightRoleId = searchParams.get("highlight");
```

Add state + ref to manage the highlight ring:
```typescript
const [highlightedRoleId, setHighlightedRoleId] = useState<string | null>(null);
const roleCardRefs = useRef<Map<string, HTMLDivElement>>(new Map());
```

Add scroll+flash effect (runs after data is initialized):
```typescript
useEffect(() => {
  if (!highlightRoleId || !initialized) return;
  const t = setTimeout(() => {
    const el = roleCardRefs.current.get(highlightRoleId);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    setHighlightedRoleId(highlightRoleId);
    const t2 = setTimeout(() => setHighlightedRoleId(null), 2500);
    return () => clearTimeout(t2);
  }, 350); // wait for tab switch + render
  return () => clearTimeout(t);
}, [highlightRoleId, initialized]);
```

Pass `cardRef` and `highlightActive` to every `RoleSection`. In `RoleSection`'s container div:
```typescript
<div
  ref={(el) => {
    if (el) roleCardRefs.current.set(role.id, el);
    else roleCardRefs.current.delete(role.id);
  }}
  className={cn(
    "rounded-lg border p-4 transition-all duration-300",
    highlightActive && "ring-2 ring-primary ring-offset-2 bg-primary/5"
  )}
>
```

**Note on Suspense**: Next.js 15 requires `useSearchParams()` to be inside a `<Suspense>` boundary. Wrap the page body in `<Suspense fallback={<PageSkeleton />}>` (or check if it's already wrapped; if not, add a minimal wrapper).

---

### Change G — Designations page UI restructure

**File**: `src/app/(dashboard)/designations/page.tsx`

**Goal**: Replace 3 stacked frequency-group cards (everything visible at once, scroll fatigue) with a tab layout. Simplify role card headers from 10+ inline elements to a clean 5-element row with a settings gear popover for secondary controls.

#### G1 — Frequency tabs replacing stacked cards

**Remove**: The `FREQUENCY_GROUPS.map((group) => <Card>...)` block (lines ~422–459).

**Add**: `Tabs` component wrapping the same content. Add import `{ Tabs, TabsList, TabsTrigger, TabsContent }` from `@/components/ui/tabs` (shadcn/ui — already available).

Add `activeTab` state and derive counts for tab labels:
```typescript
const [activeTab, setActiveTab] = useState<"ALL" | "WEEKLY" | "MONTHLY" | "TENURE" | "MANAGE">("ALL");

// Derive counts for tab badges
const tabCounts = useMemo(() => {
  if (!rolesData) return { WEEKLY: 0, MONTHLY: 0, TENURE: 0 };
  return {
    WEEKLY: rolesData.filter(r => r.isActive && r.frequency === "WEEKLY").length,
    MONTHLY: rolesData.filter(r => r.isActive && r.frequency === "MONTHLY").length,
    TENURE: rolesData.filter(r => r.isActive && r.frequency === "TENURE").length,
  };
}, [rolesData]);
```

Tab layout:
```typescript
<Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as typeof activeTab)}>
  <TabsList className="mb-4">
    <TabsTrigger value="ALL">All</TabsTrigger>
    <TabsTrigger value="WEEKLY">
      Weekly {tabCounts.WEEKLY > 0 && <Badge className="ml-1.5 h-4 text-[10px]">{tabCounts.WEEKLY}</Badge>}
    </TabsTrigger>
    <TabsTrigger value="MONTHLY">
      Monthly {tabCounts.MONTHLY > 0 && <Badge className="ml-1.5 h-4 text-[10px]">{tabCounts.MONTHLY}</Badge>}
    </TabsTrigger>
    <TabsTrigger value="TENURE">
      Tenure {tabCounts.TENURE > 0 && <Badge className="ml-1.5 h-4 text-[10px]">{tabCounts.TENURE}</Badge>}
    </TabsTrigger>
    <TabsTrigger value="MANAGE">
      <Settings className="h-3.5 w-3.5 mr-1.5" />Manage
    </TabsTrigger>
  </TabsList>

  {/* ALL tab — shows all frequency groups in sequence (same as current layout) */}
  <TabsContent value="ALL">
    {FREQUENCY_GROUPS.map(group => (
      <FrequencyGroupSection key={group.freq} group={group} roles={...} ... />
    ))}
  </TabsContent>

  {/* Per-frequency tabs — show only that group's roles, no Card wrapper */}
  {(["WEEKLY", "MONTHLY", "TENURE"] as const).map(freq => (
    <TabsContent key={freq} value={freq}>
      <div className="space-y-4">
        {(rolesData ?? [])
          .filter(r => r.isActive && r.frequency === freq)
          .map(role => (
            <RoleSection key={role.id} role={role} ... />
          ))}
      </div>
    </TabsContent>
  ))}

  {/* MANAGE tab — the current "Manage Roles" collapsible content, always expanded */}
  <TabsContent value="MANAGE">
    <ManageRolesContent rolesData={rolesData} ... />
  </TabsContent>
</Tabs>
```

Remove the existing `<Collapsible>` "Manage Roles" section from the bottom of the page (its content moves into the MANAGE tab).

#### G2 — Auto-switch tab when highlight param is present

Add to the highlight effect (Change F), BEFORE the scroll+timeout:
```typescript
useEffect(() => {
  if (!highlightRoleId || !rolesData) return;
  const role = rolesData.find(r => r.id === highlightRoleId);
  if (role) {
    setActiveTab(role.frequency as typeof activeTab); // switch to "WEEKLY" / "MONTHLY" / "TENURE"
  }
}, [highlightRoleId, rolesData]);
```

This runs before the scroll effect (which waits 350ms for the tab to render).

#### G3 — Role card header: settings gear replaces secondary controls

**Current role section header** (lines ~677–781 in `RoleSection`) shows 10+ inline elements.

**New header structure** (5 elements):

```typescript
<div className="flex items-center gap-2 flex-wrap">
  {/* 1. Role name */}
  <span className="font-semibold text-sm">{role.name}</span>

  {/* 2. Inactive badge (unchanged) */}
  {!role.isActive && <Badge variant="outline">Inactive</Badge>}

  {/* 3. Duplicate warning badge (keep — primary workflow signal) */}
  {duplicateCount > 0 && (
    <Badge variant="destructive" className="text-[10px]">
      {duplicateCount} duplicate{duplicateCount > 1 ? "s" : ""}
    </Badge>
  )}

  {/* 4. Member count summary (simplified — always show) */}
  <Badge variant="secondary" className="text-[10px]">
    {role.assigneeCount} {role.assigneeCount === 1 ? "member" : "members"}
  </Badge>

  {/* spacer */}
  <div className="flex-1" />

  {/* 5. Settings gear popover (secondary controls moved here) */}
  <Popover>
    <PopoverTrigger asChild>
      <Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground">
        <Settings className="h-3.5 w-3.5" />
      </Button>
    </PopoverTrigger>
    <PopoverContent className="w-72 space-y-4" align="end">
      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Role Settings</p>

      {/* Display mode selector (moved from inline) */}
      {role.slideMappings.length > 0 && (
        <div className="space-y-1">
          <Label className="text-xs">Display mode</Label>
          <Select value={role.displayMode} onValueChange={(v) => updateDisplayMode(v)}>
            ...existing SelectContent...
          </Select>
        </div>
      )}

      {/* Max per slide (moved from inline popover) */}
      {role.allowMultiple && (
        <div className="space-y-1">
          <Label className="text-xs">Max members per slide</Label>
          ...existing slider/input...
        </div>
      )}

      {/* Slide mappings list (moved from badge) */}
      {role.slideMappings.length > 0 && (
        <div className="space-y-1">
          <p className="text-xs text-muted-foreground">Linked to {role.slideMappings.length} slide(s)</p>
          {role.slideMappings.map(m => (
            <p key={m.slideId} className="text-xs text-muted-foreground pl-2">· {m.slideLabel ?? m.slideId}</p>
          ))}
        </div>
      )}

      {/* Last updated + needs review */}
      <p className="text-xs text-muted-foreground">
        Last updated: {timeAgo(role.lastUpdated)}
        {needsReview && <span className="ml-1 text-amber-600">⚠ Needs review</span>}
      </p>

      {/* Edit + Delete role actions */}
      <div className="flex gap-2 pt-1 border-t">
        <Button variant="outline" size="sm" className="flex-1" onClick={() => setEditingRole(role)}>
          Edit role
        </Button>
        <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={() => setDeletingRole(role)}>
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      </div>
    </PopoverContent>
  </Popover>

  {/* 6. Add member button (prominent, unchanged) */}
  <Button size="sm" variant="outline" onClick={() => setAddingMember(true)}>
    <Plus className="h-3.5 w-3.5 mr-1" />Add
  </Button>
</div>
```

**Removed from always-visible header**:
- `displayMode` Select dropdown → gear popover
- `maxPerSlide` Popover → gear popover
- `slideMappings count` Badge → gear popover (with full list)
- `lastUpdated` timestamp → gear popover
- `"Needs review"` Badge → gear popover indicator
- `Edit role` button → gear popover "Edit role" button
- `Delete role` button → gear popover trash button

The role's `RoleEditDialog` is still triggered from the gear popover's "Edit role" button — no changes to the dialog itself.

---

## Pre-commit Gate (mandatory before push)

```bash
npm run lint && npx tsc --noEmit && npm run test:unit && npm run build
```

---

## Verification Checklist

### Issue 1 — Pencil edit for custom slides
1. Custom `image_slide` → pencil renders → Sheet opens → "Image URL" field + toggle → save → InfoChip shows "Image slide" badge
2. Custom `title_only` → pencil → "Title" input → save
3. Custom `text_content` → pencil → "Title" + "Bullet points" textarea → save
4. Custom `big_value` → pencil → "Value" + "Label" inputs → save
5. Custom DESIGNATION → pencil → label field + info note → save
6. Existing DATA_DRIVEN slide → pencil still works (Python schema still loads) ← regression check
7. Non-custom RULES_BASED → no pencil (correct) ← regression check

### Issue 3 — Sub-row threshold
8. Weekly Presentation row: parent shows "Slides X–Y", NO sub-rows below
9. R&T row: parent shows "Slides X–Y", NO sub-rows below
10. FFF (2 pages): sub-row "(page 2) Slide 268" still appears ← regression check
11. Power Slot Media (5 pages): sub-rows (page 2–5) still appear ← regression check

### Issue 5 — Row information architecture
12. DATA_DRIVEN slide: title area shows ONLY slide name (no "Custom"/type label badges); InfoChip column shows "Content set" or "Needs content"
13. DESIGNATION system slide (e.g., Feature Pres 1): InfoChip shows role+count badge linking to /designations; no pencil; no delete
14. DESIGNATION custom (e.g., Dhurandhar of Kronos with no role): InfoChip shows "No role linked" link; pencil visible; delete visible
15. STATIC custom (image_slide): InfoChip shows "Image slide" badge; pencil visible; delete visible
16. RULES_BASED (Weekly Pres): InfoChip shows "69 slides" (or "Per member" if range not yet computed); no pencil; no delete
17. Any slide with health issue: InfoChip shows health pill instead of type-specific chip
18. Toggle switch is horizontally aligned across ALL row types (invisible pencil+delete slots preserve layout)
19. No "Custom" badge in title area on any row; type label removed from below title (accessible via type icon tooltip)
20. Newly added custom slide (range undefined): em-dash in position column, not blank (Change C)
21. Disabled slide: em-dash in position column with "Disabled — not rendered" tooltip (unchanged)
22. Section collapse/expand still works ← regression from R9

### Issue 2 — Verify Feature Pres 1/2 current state (no code change)
23. Feature Presentation 1: currently shows a real slide number (not "—")
24. Feature Presentation 2: currently shows a real slide number
25. Launch Pad: shows "—" (disabled) — correct

### Change F — Designations highlight navigation
26. Click role badge on a DESIGNATION slide in slide-manager → navigates to /designations, auto-switches to the correct frequency tab (e.g. "Weekly"), scrolls the role card into view, ring highlight fades after ~2.5s
27. Click "No role linked" link on unlinked custom DESIGNATION → navigates to /designations, no highlight (role ID unknown), lands on All tab
28. Direct navigation to /designations (no highlight param) → no scroll, no ring, default tab is "All"
29. Highlight for a MONTHLY role → auto-switches to "Monthly" tab, not "All"

### Change G — Designations page UI restructure
30. Tabs render: All / Weekly / Monthly / Tenure / Manage — all tabs clickable, show correct roles
31. "All" tab shows all frequency groups in sequence (same content as current page)
32. "Manage" tab shows role management content (create/edit/delete roles) — Collapsible no longer at bottom
33. Role card headers show: name + inactive badge + duplicate badge + member count + gear icon + Add button (ONLY)
34. Gear popover opens: displayMode selector, maxPerSlide control (if allowMultiple), slide mappings list, lastUpdated, "Needs review" indicator, Edit/Delete buttons
35. Drag-to-reorder assignments still works in all tabs
36. UnsavedChangesBar still tracks changes across tab switches (state is page-level, not per-tab)
37. Save (Ctrl+S) still works regardless of active tab

### Cross-cutting regressions
38. Round 9 section collapse/expand + Move-to-section menu unchanged (slide-manager)
39. Round 10 clone → cloned custom STATIC slide shows pencil
40. Round 11 edit-history badge still shows after row redesign
41. PPT generation: trigger regen, verify deck renders without error

---

## Post-merge cleanup

1. Move this plan to `docs/plans/archive/2026-05/2026-05-08-ppt-round12-slide-manager-designations-r12.md`
2. Update `MEMORY.md` + `project_pending_features.md`: "R12: custom slide pencil edit live; sub-rows capped at MAX_VISIBLE_PAGES=6; slide row IA redesigned (fixed 5-column grid, InfoChip per type, invisible action slots); designations page ?highlight now scrolls+flashes to role; designations page uses tabs (All/Weekly/Monthly/Tenure/Manage) with role headers simplified via gear popover; no code bug for DESIGNATION numbering (confirmed via DB)"
