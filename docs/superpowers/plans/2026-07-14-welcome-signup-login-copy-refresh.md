# Welcome / Signup / Login Copy Refresh Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace "Kronos"/Wednesday-specific branding and stale content on `/welcome`, `/signup`, and `/login` with generic BNI-chapter copy, a real FAQ section, corrected 3-module pricing, and non-overlapping signup member bands — per the approved design at `docs/superpowers/specs/2026-07-14-welcome-signup-login-copy-refresh-design.md`.

**Architecture:** Pure content/copy changes to existing React Server Components (`src/app/welcome/page.tsx`, `src/components/welcome/*`, `src/app/(auth)/*`) plus one shared constant (`src/lib/validations/signup.ts`) and one seed script (`prisma/seed-modules.ts`). No new API routes, no schema migration, no admin tooling (that's Phase 2, a separate future plan). Each welcome-page component gets a smoke test asserting the new copy renders; the constant and seed data get their own assertions.

**Tech Stack:** Next.js 16 (App Router, React Server Components), Vitest + `@testing-library/react` + jsdom for component tests, Zod for the signup schema, Prisma for the `Module` seed data.

## Global Constraints

- No Kronos-specific or Wednesday-specific text remains on `/welcome`, `/signup`, or the `/login` title/subtitle (per spec §1, §4, §6).
- Traffic Light = ₹20/member/6mo, PPT Suite = ₹30/member/6mo, Reports = free (per spec §3) — must match in both the UI copy and `prisma/seed-modules.ts`.
- Signup member bands become non-overlapping: `51-60, 61-70, 71-80, 81-90, 91-100, 101-110, 111-120, 121-130, 131-140, 141-150, 151-200` (per spec §5); `upperBound` values (60, 70, ... 200) are unchanged.
- FAQ nav item links to a real new `#faq` section — never reuse the `#modules` anchor as a fake link (per spec §2, explicit user requirement).
- Reports module lists Events, MC Reports, Kitty (Finance Management), EduSlots Management, Feature Slots, 30 sec, Custom Achievements, Specific Ask as sub-features even though most aren't built features yet — this is a deliberate, approved choice, not a bug to "fix" (per spec §3).
- Do not touch other "TLR Tracker" mentions outside the `(auth)` login layout/metadata (root layout, admin pages, sidebar, PDF export) — explicitly out of scope (per spec §6).
- This is dev-only work: commit locally, do not push/deploy/seed against any remote database.

---

## Task 1: Signup member bands — non-overlapping ranges

**Files:**
- Modify: `src/lib/validations/signup.ts:4-16`
- Modify: `src/app/api/public/signup/__tests__/checkout.test.ts:17`
- Test: `src/lib/validations/signup.test.ts` (new)

**Interfaces:**
- Produces: `MEMBER_BANDS` (unchanged shape: `{ id: string; label: string; upperBound: number }[]`, still exported `as const` from `src/lib/validations/signup.ts`) — consumed as-is by `src/components/signup/SignupWizard.tsx` (no changes needed there, it imports the constant directly).

- [ ] **Step 1: Write the failing test**

Create `src/lib/validations/signup.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import { MEMBER_BANDS, memberBandUpperBound } from "./signup";

describe("MEMBER_BANDS", () => {
  it("defines 11 non-overlapping bands from 51-60 through 151-200", () => {
    expect(MEMBER_BANDS.map((b) => b.id)).toEqual([
      "51-60",
      "61-70",
      "71-80",
      "81-90",
      "91-100",
      "101-110",
      "111-120",
      "121-130",
      "131-140",
      "141-150",
      "151-200",
    ]);
  });

  it("keeps upperBound values unchanged (60, 70, ... 200)", () => {
    expect(MEMBER_BANDS.map((b) => b.upperBound)).toEqual([
      60, 70, 80, 90, 100, 110, 120, 130, 140, 150, 200,
    ]);
  });

  it("labels use an en dash and match the id range", () => {
    expect(MEMBER_BANDS[0].label).toBe("51–60 members");
    expect(MEMBER_BANDS[10].label).toBe("151–200 members");
  });

  it("memberBandUpperBound resolves a known id", () => {
    expect(memberBandUpperBound("61-70")).toBe(70);
  });

  it("memberBandUpperBound throws for the old, now-removed id", () => {
    expect(() => memberBandUpperBound("50-60")).toThrow(/Unknown member band/);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/lib/validations/signup.test.ts`
Expected: FAIL — `MEMBER_BANDS` still has the old overlapping ids (`"50-60"`, etc.), so the first three assertions fail.

- [ ] **Step 3: Update MEMBER_BANDS**

Replace lines 4-16 of `src/lib/validations/signup.ts`:

```typescript
export const MEMBER_BANDS = [
  { id: "51-60", label: "51–60 members", upperBound: 60 },
  { id: "61-70", label: "61–70 members", upperBound: 70 },
  { id: "71-80", label: "71–80 members", upperBound: 80 },
  { id: "81-90", label: "81–90 members", upperBound: 90 },
  { id: "91-100", label: "91–100 members", upperBound: 100 },
  { id: "101-110", label: "101–110 members", upperBound: 110 },
  { id: "111-120", label: "111–120 members", upperBound: 120 },
  { id: "121-130", label: "121–130 members", upperBound: 130 },
  { id: "131-140", label: "131–140 members", upperBound: 140 },
  { id: "141-150", label: "141–150 members", upperBound: 150 },
  { id: "151-200", label: "151–200 members", upperBound: 200 },
] as const;
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/lib/validations/signup.test.ts`
Expected: PASS (all 5 assertions)

- [ ] **Step 5: Fix the now-stale fixture in checkout.test.ts**

In `src/app/api/public/signup/__tests__/checkout.test.ts`, line 17, change:
```typescript
    memberBandId: "50-60",
```
to:
```typescript
    memberBandId: "51-60",
```

(Note: `memberBandId` is never persisted to the database directly — only the resolved `upperBound` is stored on `Chapter.seatCeiling` — so this is a test-fixture fix only, not a data migration. Confirmed via `grep memberBandId prisma/schema.prisma` returning no matches.)

- [ ] **Step 6: Run the full signup test suite**

Run: `npx vitest run src/lib/validations/signup.test.ts src/app/api/public/signup/__tests__/checkout.test.ts`
Expected: PASS. (The checkout test hits a real database via Prisma — if it fails with a connection/`DATABASE_URL` error rather than an assertion error, that's a pre-existing environmental issue unrelated to this change; note it and move on.)

- [ ] **Step 7: Commit**

```bash
git add src/lib/validations/signup.ts src/lib/validations/signup.test.ts src/app/api/public/signup/__tests__/checkout.test.ts
git commit -m "feat(signup): use non-overlapping member band ranges (51-60 ... 151-200)"
```

---

## Task 2: Login page — replace "TLR Tracker" branding

**Files:**
- Modify: `src/app/(auth)/layout.tsx:15-18`
- Modify: `src/app/(auth)/login/page.tsx:5-6`
- Test: `src/app/(auth)/layout.test.tsx` (new)

**Interfaces:**
- None — `AuthLayout` keeps its existing `{ children: React.ReactNode }` prop signature.

- [ ] **Step 1: Write the failing test**

Create `src/app/(auth)/layout.test.tsx`:

```tsx
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import AuthLayout from "./layout";

describe("AuthLayout", () => {
  it("shows the BNI Chapter Management title and subtitle, not TLR Tracker", () => {
    render(
      <AuthLayout>
        <div>child content</div>
      </AuthLayout>,
    );
    expect(screen.getByRole("heading", { name: "BNI Chapter Management" })).toBeInTheDocument();
    expect(
      screen.getByText("Meeting, Scoring & Slide Management for BNI Chapters"),
    ).toBeInTheDocument();
    expect(screen.queryByText("TLR Tracker")).not.toBeInTheDocument();
    expect(screen.queryByText("Traffic Light Report Management System")).not.toBeInTheDocument();
  });

  it("still renders the BNI badge and children", () => {
    render(
      <AuthLayout>
        <div>child content</div>
      </AuthLayout>,
    );
    expect(screen.getByText("BNI")).toBeInTheDocument();
    expect(screen.getByText("child content")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/app/(auth)/layout.test.tsx`
Expected: FAIL — current heading text is "TLR Tracker".

- [ ] **Step 3: Update AuthLayout**

Replace lines 15-18 of `src/app/(auth)/layout.tsx`:

```tsx
          <h1 className="mt-4 text-3xl font-bold text-foreground">BNI Chapter Management</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Meeting, Scoring &amp; Slide Management for BNI Chapters
          </p>
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/app/(auth)/layout.test.tsx`
Expected: PASS

- [ ] **Step 5: Update login page metadata**

Replace lines 5-6 of `src/app/(auth)/login/page.tsx`:

```typescript
  title: "Sign In | BNI Chapter Management",
  description: "Sign in to your BNI Chapter Management account",
```

- [ ] **Step 6: Commit**

```bash
git add "src/app/(auth)/layout.tsx" "src/app/(auth)/layout.test.tsx" "src/app/(auth)/login/page.tsx"
git commit -m "feat(auth): rename login branding from TLR Tracker to BNI Chapter Management"
```

---

## Task 3: HowItWorks — remove Kronos/Wednesday wording

**Files:**
- Modify: `src/components/welcome/HowItWorks.tsx:52-53`
- Test: `src/components/welcome/HowItWorks.test.tsx` (new)

**Interfaces:**
- None — `HowItWorks()` keeps its existing no-props signature and `id="how-it-works"` section anchor.

- [ ] **Step 1: Write the failing test**

Create `src/components/welcome/HowItWorks.test.tsx`:

```tsx
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { HowItWorks } from "./HowItWorks";

describe("HowItWorks", () => {
  it("describes the week generically, without Kronos or Wednesday", () => {
    render(<HowItWorks />);
    expect(
      screen.getByText(
        "From pre-meeting prep to post-meeting wrap-up, this carries your chapter through every step.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Kronos/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Wednesday/)).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/components/welcome/HowItWorks.test.tsx`
Expected: FAIL — current text mentions "Tuesday prep to Wednesday wrap-up, Kronos carries...".

- [ ] **Step 3: Update the copy**

Replace lines 51-54 of `src/components/welcome/HowItWorks.tsx`:

```tsx
          <p className="mt-4 text-muted-foreground">
            From pre-meeting prep to post-meeting wrap-up, this carries your
            chapter through every step.
          </p>
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/components/welcome/HowItWorks.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/components/welcome/HowItWorks.tsx src/components/welcome/HowItWorks.test.tsx
git commit -m "feat(welcome): remove Kronos/Wednesday wording from HowItWorks"
```

---

## Task 4: TrustStrip — remove Kronos/Wednesday wording, fix module count

**Files:**
- Modify: `src/components/welcome/TrustStrip.tsx:9-28`
- Test: `src/components/welcome/TrustStrip.test.tsx` (new)

**Interfaces:**
- None — `TrustStrip()` keeps its existing no-props signature.

- [ ] **Step 1: Write the failing test**

Create `src/components/welcome/TrustStrip.test.tsx`:

```tsx
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { TrustStrip } from "./TrustStrip";

describe("TrustStrip", () => {
  it("describes the product generically and cites three modules", () => {
    render(<TrustStrip />);
    expect(
      screen.getByText(
        "TechnoDoc Solutions built this to run real BNI chapter meetings — not as a generic template.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("Proven every meeting")).toBeInTheDocument();
    expect(
      screen.getByText(
        "The same weekly scoring shown above runs live, week after week, for a real BNI chapter in Ahmedabad.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Three modules, priced individually per member. Start with one, add more as your chapter grows.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Kronos/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Wednesday/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Seven modules/)).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/components/welcome/TrustStrip.test.tsx`
Expected: FAIL — current copy says "Kronos", "every Wednesday", and "Seven modules".

- [ ] **Step 3: Update the copy**

Replace lines 9-28 of `src/components/welcome/TrustStrip.tsx`:

```typescript
const POINTS: TrustPoint[] = [
  {
    title: "Built by chapter operators",
    description:
      "TechnoDoc Solutions built this to run real BNI chapter meetings — not as a generic template.",
    icon: Building2,
  },
  {
    title: "Proven every meeting",
    description:
      "The same weekly scoring shown above runs live, week after week, for a real BNI chapter in Ahmedabad.",
    icon: ShieldCheck,
  },
  {
    title: "Pay for what you run",
    description:
      "Three modules, priced individually per member. Start with one, add more as your chapter grows.",
    icon: Layers,
  },
];
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/components/welcome/TrustStrip.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/components/welcome/TrustStrip.tsx src/components/welcome/TrustStrip.test.tsx
git commit -m "feat(welcome): remove Kronos/Wednesday wording from TrustStrip, fix module count"
```

---

## Task 5: ModuleShowcase — restructure into 3 modules, correct pricing

**Files:**
- Modify: `src/components/welcome/ModuleShowcase.tsx` (full rewrite of the `CATEGORIES` data and render body)
- Modify: `prisma/seed-modules.ts:9-10`
- Test: `src/components/welcome/ModuleShowcase.test.tsx` (new)

**Interfaces:**
- Produces: `ModuleShowcase()` — same no-props signature, same `id="modules"` section anchor (still linked from the footer's "Modules" link — unchanged, only the header nav link moves to FAQ in Task 7).

- [ ] **Step 1: Write the failing test**

Create `src/components/welcome/ModuleShowcase.test.tsx`:

```tsx
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { ModuleShowcase } from "./ModuleShowcase";

describe("ModuleShowcase", () => {
  it("shows exactly 3 modules with corrected pricing", () => {
    render(<ModuleShowcase />);

    expect(screen.getByText("Traffic Light")).toBeInTheDocument();
    expect(screen.getByText("$20.00")).toBeInTheDocument(); // formatCurrency("INR") uses $ symbol placeholder per Intl "en-US" formatting for INR is actually "₹" — see step 3 note

    expect(screen.getByText("PPT Suite")).toBeInTheDocument();
    expect(screen.getByText("Reports")).toBeInTheDocument();
    expect(screen.getByText("Free")).toBeInTheDocument();
  });

  it("lists the Reports sub-features exactly as approved", () => {
    render(<ModuleShowcase />);
    for (const label of [
      "Events",
      "MC Reports",
      "Kitty (Finance Management)",
      "EduSlots Management",
      "Feature Slots",
      "30 sec",
      "Custom Achievements",
      "Specific Ask",
    ]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
  });

  it("lists the Traffic Light and PPT Suite sub-features", () => {
    render(<ModuleShowcase />);
    for (const label of ["Evolution", "Scoring System", "Members"]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
    for (const label of [
      "Seating Arrangement",
      "Profile Form & Profile Reviews",
      "Layouts",
      "Slide Manager",
    ]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/components/welcome/ModuleShowcase.test.tsx`
Expected: FAIL — current component renders the old 8-module/3-category catalog, not "Traffic Light"/"PPT Suite" cards.

(Note before implementing: check what `formatCurrency(20, "INR")` actually renders — `Intl.NumberFormat("en-US", { style: "currency", currency: "INR" })` renders `"₹20.00"` in Node/jsdom with full ICU data, since the currency symbol comes from the `currency` code, not the locale. Adjust the first assertion in this test to `screen.getByText("₹20.00")` if a quick manual check shows the `$` guess above is wrong — run `node -e "console.log(new Intl.NumberFormat('en-US',{style:'currency',currency:'INR'}).format(20))"` to confirm before finalizing the test.)

- [ ] **Step 3: Confirm the currency format, fix the test if needed**

Run: `node -e "console.log(new Intl.NumberFormat('en-US',{style:'currency',currency:'INR'}).format(20))"`
Expected output: `₹20.00`

If that's what prints, edit the test's first `expect` line to:
```typescript
    expect(screen.getByText("₹20.00")).toBeInTheDocument();
```

- [ ] **Step 4: Rewrite ModuleShowcase.tsx**

Replace the entire contents of `src/components/welcome/ModuleShowcase.tsx`:

```tsx
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { formatCurrency } from "@/lib/utils";
import { BarChart3, Presentation, ClipboardList, type LucideIcon } from "lucide-react";

interface ModuleListing {
  name: string;
  /** null = free; otherwise price per member per 6-month term (INR) */
  price: number | null;
  icon: LucideIcon;
  subFeatures: string[];
}

const MODULES: ModuleListing[] = [
  {
    name: "Traffic Light",
    price: 20,
    icon: BarChart3,
    subFeatures: ["Evolution", "Scoring System", "Members"],
  },
  {
    name: "PPT Suite",
    price: 30,
    icon: Presentation,
    subFeatures: [
      "Seating Arrangement",
      "Profile Form & Profile Reviews",
      "Layouts",
      "Slide Manager",
    ],
  },
  {
    name: "Reports",
    price: null,
    icon: ClipboardList,
    subFeatures: [
      "Events",
      "MC Reports",
      "Kitty (Finance Management)",
      "EduSlots Management",
      "Feature Slots",
      "30 sec",
      "Custom Achievements",
      "Specific Ask",
    ],
  },
];

export function ModuleShowcase() {
  return (
    <section id="modules" className="border-t border-border">
      <div className="w-full px-6 py-16 sm:px-8 sm:py-24 lg:px-12">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">
            Modules
          </p>
          <h2
            style={{ fontFamily: "var(--font-display, 'Fraunces', serif)" }}
            className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl"
          >
            Three modules, priced where it counts.
          </h2>
          <p className="mt-4 text-muted-foreground">
            Reports is free with every chapter. Traffic Light and PPT Suite
            are priced per member — add them when you&apos;re ready.
          </p>
        </div>

        <div className="mt-14 grid grid-cols-1 gap-6 sm:grid-cols-3">
          {MODULES.map((module) => (
            <Card
              key={module.name}
              className="flex h-full flex-col transition-all duration-150 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md"
            >
              <CardHeader>
                <div className="flex items-start justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-muted">
                    <module.icon className="h-5 w-5 text-primary" aria-hidden="true" />
                  </div>
                  {module.price === null && (
                    <span className="rounded-full bg-traffic-green-surface px-2.5 py-1 text-[11px] font-semibold text-traffic-green-surface-text">
                      Free
                    </span>
                  )}
                </div>
                <CardTitle className="mt-4">{module.name}</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-1 flex-col gap-4 pt-0">
                <ul className="space-y-1.5 text-sm text-muted-foreground">
                  {module.subFeatures.map((feature) => (
                    <li key={feature}>{feature}</li>
                  ))}
                </ul>
                <div className="mt-auto flex items-baseline gap-1.5 pt-2">
                  {module.price === null ? (
                    <span className="text-sm text-muted-foreground">
                      Included with every chapter
                    </span>
                  ) : (
                    <>
                      <span
                        style={{ fontFamily: "var(--font-mono)" }}
                        className="text-2xl font-semibold"
                      >
                        {formatCurrency(module.price, "INR")}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        / member / 6 mo
                      </span>
                    </>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </section>
  );
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run src/components/welcome/ModuleShowcase.test.tsx`
Expected: PASS

- [ ] **Step 6: Sync seed data pricing**

In `prisma/seed-modules.ts`, replace lines 9-10:
```typescript
  { key: "traffic-lights", name: "Traffic Lights", pricePerMemberPerTenure: 20, displayOrder: 1, status: "ACTIVE" as const },
  { key: "ppt", name: "Presentation Suite", pricePerMemberPerTenure: 30, displayOrder: 2, status: "ACTIVE" as const },
```
(line 11, the `reports` entry at `pricePerMemberPerTenure: 0`, is already correct — leave unchanged.)

Also update the comment above (lines 13-14) since prices are no longer placeholders:
```typescript
// Prices confirmed by chapter owner 2026-07-14: Traffic Light ₹20/member/6mo,
// PPT Suite ₹30/member/6mo, Reports free. Still editable later via a
// lightweight admin edit surface (Phase 2, not built in this task).
```

This is a source-code-only change — per project convention, do not run this seed script against any database (local or remote) as part of this task; seeding happens separately via the VM.

- [ ] **Step 7: Commit**

```bash
git add src/components/welcome/ModuleShowcase.tsx src/components/welcome/ModuleShowcase.test.tsx prisma/seed-modules.ts
git commit -m "feat(welcome): restructure ModuleShowcase into 3 priced modules, sync seed pricing"
```

---

## Task 6: FAQ section — new component, wired into the welcome page

**Files:**
- Create: `src/components/welcome/FaqSection.tsx`
- Modify: `src/app/welcome/page.tsx` (import + insert `<FaqSection />`)
- Test: `src/components/welcome/FaqSection.test.tsx` (new)

**Interfaces:**
- Produces: `FaqSection()` — no-props component, renders `<section id="faq">`. Consumed by `src/app/welcome/page.tsx` (Task 8 also touches this file, but this task only adds the import/render line — no conflict since Task 8 edits the hero/CTA/footer JSX, not this insertion point).

- [ ] **Step 1: Write the failing test**

Create `src/components/welcome/FaqSection.test.tsx`:

```tsx
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { FaqSection } from "./FaqSection";

describe("FaqSection", () => {
  it("renders a #faq section with all 5 questions and answers", () => {
    const { container } = render(<FaqSection />);
    expect(container.querySelector("#faq")).not.toBeNull();

    expect(screen.getByText("How much does it cost?")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Traffic Light Scoring is ₹20/member per 6 months, PPT Suite is ₹30/member per 6 months, and Reports is free.",
      ),
    ).toBeInTheDocument();

    expect(screen.getByText("How long does setup take?")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Setup typically takes a few days, not same-day — most chapters finish between Monday and Thursday, ahead of their weekly meeting.",
      ),
    ).toBeInTheDocument();

    expect(screen.getByText("Do members need to install anything?")).toBeInTheDocument();
    expect(
      screen.getByText(
        "No — members fill in their profile and photo through a link, no app or account required for them.",
      ),
    ).toBeInTheDocument();

    expect(
      screen.getByText("Can we start with just one module and add more later?"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Yes — each module is independent, so you can start with what you need and add the others anytime.",
      ),
    ).toBeInTheDocument();

    expect(screen.getByText("Is our chapter's data private to us?")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Yes — each chapter's members, scores, and reports are isolated from other chapters. The platform's super admin can access any chapter's data for support purposes.",
      ),
    ).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/components/welcome/FaqSection.test.tsx`
Expected: FAIL — `FaqSection` doesn't exist yet (module not found).

- [ ] **Step 3: Create FaqSection.tsx**

```tsx
interface Faq {
  question: string;
  answer: string;
}

const FAQS: Faq[] = [
  {
    question: "How much does it cost?",
    answer:
      "Traffic Light Scoring is ₹20/member per 6 months, PPT Suite is ₹30/member per 6 months, and Reports is free.",
  },
  {
    question: "How long does setup take?",
    answer:
      "Setup typically takes a few days, not same-day — most chapters finish between Monday and Thursday, ahead of their weekly meeting.",
  },
  {
    question: "Do members need to install anything?",
    answer:
      "No — members fill in their profile and photo through a link, no app or account required for them.",
  },
  {
    question: "Can we start with just one module and add more later?",
    answer:
      "Yes — each module is independent, so you can start with what you need and add the others anytime.",
  },
  {
    question: "Is our chapter's data private to us?",
    answer:
      "Yes — each chapter's members, scores, and reports are isolated from other chapters. The platform's super admin can access any chapter's data for support purposes.",
  },
];

const FONT_DISPLAY = "var(--font-display, 'Fraunces', serif)";

export function FaqSection() {
  return (
    <section id="faq" className="border-t border-border">
      <div className="w-full px-6 py-16 sm:px-8 sm:py-24 lg:px-12">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">
            FAQ&apos;s
          </p>
          <h2
            style={{ fontFamily: FONT_DISPLAY }}
            className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl"
          >
            Questions chapters ask before signing up
          </h2>
        </div>

        <div className="mx-auto mt-12 max-w-2xl divide-y divide-border">
          {FAQS.map((faq) => (
            <details key={faq.question} className="group py-5">
              <summary className="cursor-pointer list-none text-base font-semibold marker:content-none">
                {faq.question}
              </summary>
              <p className="mt-2 text-sm text-muted-foreground">{faq.answer}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/components/welcome/FaqSection.test.tsx`
Expected: PASS

- [ ] **Step 5: Wire FaqSection into the welcome page**

In `src/app/welcome/page.tsx`, add the import alongside the other welcome component imports (after line 7):
```typescript
import { FaqSection } from "@/components/welcome/FaqSection";
```

Then insert `<FaqSection />` between `<TrustStrip />` and the closing CTA `<section>` (i.e. right after the existing `<TrustStrip />` line, before the `<section className="bg-primary ...">` block).

- [ ] **Step 6: Commit**

```bash
git add src/components/welcome/FaqSection.tsx src/components/welcome/FaqSection.test.tsx src/app/welcome/page.tsx
git commit -m "feat(welcome): add real FAQ section between TrustStrip and closing CTA"
```

---

## Task 7: WelcomeHeader — BNI branding, FAQ nav link

**Files:**
- Modify: `src/components/welcome/WelcomeHeader.tsx:10-27`
- Test: `src/components/welcome/WelcomeHeader.test.tsx` (new)

**Interfaces:**
- None — `WelcomeHeader()` keeps its existing no-props signature. Depends on Task 6's `#faq` anchor already existing on the page (order matters: this task must land after Task 6).

- [ ] **Step 1: Write the failing test**

Create `src/components/welcome/WelcomeHeader.test.tsx`:

```tsx
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { WelcomeHeader } from "./WelcomeHeader";

describe("WelcomeHeader", () => {
  it("shows a BNI badge and 'Chapter Management' wordmark, not Kronos", () => {
    render(<WelcomeHeader />);
    expect(screen.getByText("BNI")).toBeInTheDocument();
    expect(screen.getByText("Chapter Management")).toBeInTheDocument();
    expect(screen.queryByText("Kronos")).not.toBeInTheDocument();
  });

  it("links the nav to FAQ'S -> #faq instead of Modules -> #modules", () => {
    render(<WelcomeHeader />);
    const faqLink = screen.getByRole("link", { name: "FAQ'S" });
    expect(faqLink).toHaveAttribute("href", "#faq");
    expect(screen.queryByRole("link", { name: "Modules" })).not.toBeInTheDocument();
  });

  it("keeps the How it works nav link unchanged", () => {
    render(<WelcomeHeader />);
    const howItWorksLink = screen.getByRole("link", { name: "How it works" });
    expect(howItWorksLink).toHaveAttribute("href", "#how-it-works");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/components/welcome/WelcomeHeader.test.tsx`
Expected: FAIL — current badge shows "K"/"Kronos" and nav shows "Modules" linking to `#modules`.

- [ ] **Step 3: Update WelcomeHeader.tsx**

Replace lines 10-27 of `src/components/welcome/WelcomeHeader.tsx`:

```tsx
        <Link href="/welcome" className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <span style={{ fontFamily: FONT_DISPLAY }} className="text-base font-semibold">
              BNI
            </span>
          </span>
          <span style={{ fontFamily: FONT_DISPLAY }} className="text-lg font-semibold">
            Chapter Management
          </span>
        </Link>

        <nav className="hidden items-center gap-6 text-sm text-muted-foreground sm:flex">
          <a href="#how-it-works" className="transition-colors duration-150 hover:text-foreground">
            How it works
          </a>
          <a href="#faq" className="transition-colors duration-150 hover:text-foreground">
            FAQ&apos;S
          </a>
        </nav>
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/components/welcome/WelcomeHeader.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/components/welcome/WelcomeHeader.tsx src/components/welcome/WelcomeHeader.test.tsx
git commit -m "feat(welcome): rebrand header to BNI, point nav at new FAQ section"
```

---

## Task 8: welcome/page.tsx — hero/CTA/footer wording + metadata

**Files:**
- Modify: `src/app/welcome/page.tsx:9-13` (metadata), `:64-67` (CTA band text), `:86-93` (footer badge/wordmark), `:112-115` (footer "Modules" link → "FAQ'S"), `:132` (copyright line)
- Test: `src/app/welcome/page.test.tsx` (new)

**Note on line numbers:** these line numbers are from the file's state *before* Task 6 ran. Task 6 added an import line and a `<FaqSection />` line, shifting everything below it down. Locate each block below by its exact current text (shown in the code fences), not by these line numbers.

**Interfaces:**
- None — `WelcomePage()` default export, no props.

- [ ] **Step 1: Write the failing test**

Create `src/app/welcome/page.test.tsx`:

```tsx
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import WelcomePage from "./page";

describe("WelcomePage", () => {
  it("has no Kronos or Wednesday text anywhere on the page", () => {
    const { container } = render(<WelcomePage />);
    expect(container.textContent).not.toMatch(/Kronos/);
    expect(container.textContent).not.toMatch(/Wednesday/);
  });

  it("shows the generic closing CTA copy", () => {
    render(<WelcomePage />);
    expect(
      screen.getByText(
        "Set up scoring, seating, and slide decks the same way real BNI chapters run their meetings.",
      ),
    ).toBeInTheDocument();
  });

  it("shows the generic footer copyright line", () => {
    render(<WelcomePage />);
    expect(
      screen.getByText(`© ${new Date().getFullYear()} BNI Chapter Management.`),
    ).toBeInTheDocument();
  });

  it("footer 'Product' column links to #faq labeled FAQ'S, not #modules labeled Modules", () => {
    render(<WelcomePage />);
    const faqLink = screen.getByRole("link", { name: "FAQ'S" });
    expect(faqLink).toHaveAttribute("href", "#faq");
    expect(screen.queryByRole("link", { name: "Modules" })).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/app/welcome/page.test.tsx`
Expected: FAIL — page still says "Kronos", "every Wednesday", and footer links to "Modules"/`#modules`.

(Note: this test renders the whole page tree including `ModuleShowcase`, `HowItWorks`, `TrustStrip`, `FaqSection`, `WelcomeHeader` — run Tasks 3, 4, 5, 6, 7 first so their Kronos/Wednesday text is already gone; otherwise the first assertion here fails for reasons outside this task's own edits. This task's steps below only touch `page.tsx`'s own JSX.)

- [ ] **Step 3: Update page metadata**

Replace lines 9-13 of `src/app/welcome/page.tsx`:
```typescript
export const metadata: Metadata = {
  title: "BNI Chapter Management | Scoring, Seating, Slides & Members",
  description:
    "Scoring, seating, slide decks, and member profiles — everything a BNI chapter runs on, in one place.",
};
```

- [ ] **Step 4: Update the closing CTA band copy**

Replace lines 64-67:
```tsx
          <p className="mx-auto mt-4 max-w-xl text-primary-foreground/85">
            Set up scoring, seating, and slide decks the same way real BNI
            chapters run their meetings.
          </p>
```

- [ ] **Step 5: Update the footer badge/wordmark**

Replace lines 86-93:
```tsx
                <span className="flex h-7 w-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
                  <span style={{ fontFamily: FONT_DISPLAY }} className="text-sm font-semibold">
                    BNI
                  </span>
                </span>
                <span style={{ fontFamily: FONT_DISPLAY }} className="text-base font-semibold">
                  Chapter Management
                </span>
```

- [ ] **Step 6: Update the footer "Product" column link**

Replace lines 111-115:
```tsx
                <li>
                  <a href="#faq" className="text-muted-foreground transition-colors duration-150 hover:text-foreground">
                    FAQ&apos;S
                  </a>
                </li>
```

- [ ] **Step 7: Update the copyright line**

Replace line 132:
```tsx
            © {new Date().getFullYear()} BNI Chapter Management.
```

- [ ] **Step 8: Run test to verify it passes**

Run: `npx vitest run src/app/welcome/page.test.tsx`
Expected: PASS

- [ ] **Step 9: Commit**

```bash
git add src/app/welcome/page.tsx src/app/welcome/page.test.tsx
git commit -m "feat(welcome): rebrand hero/CTA/footer copy, drop Kronos and Wednesday references"
```

---

## Task 9: Full verification pass

**Files:** none (verification only)

- [ ] **Step 1: Run the entire unit test suite**

Run: `npm run test:unit`
Expected: All tests pass, including the new tests from Tasks 1-8. (If `checkout.test.ts` fails on a DB connection error rather than an assertion, that's the pre-existing environmental `DATABASE_URL` issue in worktrees — confirm it's not a new failure introduced by this plan, then note it rather than treating it as a blocker.)

- [ ] **Step 2: Type-check**

Run: `npx tsc --noEmit`
Expected: No errors.

- [ ] **Step 3: Lint**

Run: `npm run lint`
Expected: No errors.

- [ ] **Step 4: Manual grep sweep for any remaining Kronos/Wednesday/TLR Tracker text on the touched pages**

Run:
```bash
grep -rn "Kronos\|Wednesday" src/app/welcome/page.tsx src/components/welcome/
grep -n "TLR Tracker" "src/app/(auth)/layout.tsx" "src/app/(auth)/login/page.tsx"
```
Expected: No output from either command (zero matches).

- [ ] **Step 5: Start the dev server and manually click through /welcome, /signup, /login**

Run: `npm run dev` (background), then visit `http://localhost:3000/welcome`, `http://localhost:3000/signup`, `http://localhost:3000/login`. Confirm:
- Header/footer show "BNI" / "Chapter Management", no Kronos
- Header nav "FAQ'S" scrolls to the new FAQ section (not the modules section)
- Module Showcase shows 3 cards: Traffic Light ₹20, PPT Suite ₹30, Reports Free, each with the correct sub-feature list
- Signup wizard's member-band dropdown shows 51–60 through 151–200, no overlapping ranges
- Login page shows "BNI Chapter Management" title and the new subtitle, not "TLR Tracker"

- [ ] **Step 6: Final commit if any cleanup was needed**

If steps 1-5 required any fixes, commit them:
```bash
git add -A
git commit -m "fix: address verification findings from copy refresh pass"
```

(If nothing needed fixing, skip this step — don't create an empty commit.)
