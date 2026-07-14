# Plan Management (Admin) + Purchase Page Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the super admin manage plans (name, price, status) and each plan's
sub-feature list from a new admin page without a code deploy, and redesign the
public purchase page into plan cards backed by that same live data — per the
approved design at `docs/superpowers/specs/2026-07-14-plan-management-purchase-page-design.md`.

**Architecture:** One new child table (`ModuleSubFeature`) off the existing `Module`
table, a new set of admin-only CRUD API routes following this codebase's existing
inline-auth-check convention (no `/api/admin` prefix precedent exists — routes live
directly under `/api/modules`), a new admin page following the existing
table/dialog/React-Query-hook pattern, and two consumer-side updates (purchase page,
welcome page) that read the same live data instead of hardcoded arrays.

**Tech Stack:** Next.js 16 (App Router), Prisma 5 (Postgres), Zod, TanStack React
Query, shadcn/ui, Vitest + `@testing-library/react`.

## Global Constraints

- Only Traffic Light (`traffic-lights`) and PPT Suite (`ppt`) are purchasable today;
  Reports stays `INACTIVE` and does not appear anywhere — confirmed with the user,
  not a bug.
- All mutating admin routes require `session.user.role === "SUPER_ADMIN"` (401 if no
  session, 403 if not super admin) — matches the existing convention in
  `src/app/api/users/route.ts` and `src/app/api/users/[id]/route.ts` exactly (no new
  `requireSuperAdmin()` helper — this codebase has none today, don't introduce one as
  a side effect).
- Response shape matches existing API conventions: `{ data: ... }` success,
  `{ error: "message" }` failure, `{ error: "Validation error", details }` on
  `ZodError`, try/catch with `console.error` + 500 fallback.
- Deleting a module that has any `ChapterModuleSubscription` rows (active or
  historical) must be blocked with a 409 and a clear error message — never silently
  orphan subscription/payment history.
- The purchase page keeps multi-select behavior: a chapter can select more than one
  plan in a single purchase (existing `POST /api/public/signup/activate` behavior,
  unchanged).
- This is dev-only work: commit locally, do not push/deploy/seed against a remote
  database.

---

## User Flow (Gate 1)

**The job in one sentence:** A chapter admin, right after signup, picks which paid
modules (Traffic Light, PPT Suite) to switch on for their chapter, in under a minute,
without being confused into thinking they're being charged right now.

**The straight-line path:**

1. Admin lands on `/onboarding/purchase?chapterId=...` after completing signup. —
   **Default**: chapterId is already known from the signup redirect; never re-ask for it.
2. Admin sees plan cards (Traffic Light, PPT Suite) with name, price, and sub-feature
   bullets, each with a selectable/toggleable state. — **Keep**: this is the core
   decision surface.
3. Admin toggles one or more cards on. — **Keep**, but **Automate** the cost math: a
   sticky summary bar computes and displays a live per-module and grand total as
   selections change (chapter's member count is already known server-side via
   `chapterId` — never make the admin do the multiplication).
4. Admin reads a "no payment required yet" reassurance line. — **Default**: promote
   this to a bold banner above the cards, not a trailing sentence after the CTA, so it
   lands before any payment-shaped anxiety does.
5. Admin clicks "Activate selected modules" (renamed from "Activate & subscribe to N
   modules" to avoid commerce-language false alarm). — **Keep**, **Automate** button
   label/state entirely from current selection (no separate confirm step).
6. System POSTs to `/api/public/signup/activate`, admin sees a confirmation state. —
   **Automate**: instant visible feedback (spinner/disabled state during the request,
   success view after), no unexplained delay.

**Unhappy paths:**
- **First-run/empty** (nothing selected): CTA must not silently become an implicit
  "skip" — Task 8 makes skip an explicit, separate, clearly-labeled secondary action
  ("Skip for now — add modules later from Billing"), never an inferred zero-selection
  state.
- **Zero results** (`GET /api/public/modules` returns nothing purchasable): show an
  explicit empty state ("No modules available yet — contact support") rather than a
  blank card grid.
- **Error** (activation POST fails): show an inline error with a retry action; do not
  lose the admin's current selection.
- **No permission / bad chapterId**: existing missing-chapterId error card stays
  (already implemented); this plan does not change chapterId ownership validation
  (see UX Council note below — tracked as a separate follow-up, out of scope here).

**UX Council (member/public-facing screen — required):** Five critics (First-Timer,
Distracted User, Power User, Error Magnet, Accessibility Auditor) reviewed the
purchase-page flow independently; a Judge subagent synthesized and ranked the top 5
findings by impact vs. effort (tie-break: First-Timer wins ties on this public
surface). Ranked findings, each folded into the tasks below:

1. **No live cost total for per-member, multi-select pricing** (raised by 3/5
   critics — highest convergence). Fix: sticky summary bar with live line-item
   breakdown and running grand total, sourced from the chapter's known member count.
   → Folded into Task 8.
2. **"No payment required yet" reassurance buried under a payment-shaped CTA**
   (3/5). Fix: promote to a bold top-of-list banner; reword CTA to
   "Activate selected modules". → Folded into Task 8.
3. **Jargon module names/features with no plain-language explanation** (3/5). Fix:
   one-sentence plain-language subtitle per card + benefit-framed feature lines,
   always visible (not collapsed — First-Timer wins the tie over Power User's
   "reading tax" concern). → Folded into Task 8 (and Task 9's welcome-page copy,
   where the same cards render).
4. **Accidental one-tap skip + weak selection state, especially on mobile** (2/5).
   Fix: whole-card tap target with strong selected state (border + checkmark + tint,
   not color alone); split "Activate selected modules" and "Skip for now" into two
   explicit, separately-labeled actions. → Folded into Task 8.
5. **Screen-reader users can't tell what they're buying, and get no submit feedback**
   (Accessibility Auditor; statutory-severity, cheap fix). Fix: `aria-labelledby`
   tying each card's accessible name to its visible name+price+subtitle,
   `aria-describedby` linking the feature list, an `aria-live="polite"` region for
   submit status, `aria-busy` during the request, and focus moved to the confirmation
   heading on success. → Folded into Task 8.

**Explicitly excluded from this plan** (Error Magnet's findings — real, but scoped to
a separate backend follow-up ticket, not this card-redesign plan): double-submit
races, two-tab/idempotency conflicts, bfcache re-submit, no on-load "already
activated?" pre-flight check, and the chapterId ownership/tamper gap (flagged as the
priority item in that follow-up ticket — it's a correctness/security issue, not
polish). Also excluded: Power User's select-all/bulk-toggle and pre-checked
owned-plan diffing — premature for a two-module screen.

---

## Task 1: Schema — `ModuleSubFeature` model + seed data

**Files:**
- Modify: `prisma/schema.prisma` (add `ModuleSubFeature` model, add `subFeatures` relation to `Module`)
- Create: `prisma/migrations/<timestamp>_add_module_sub_feature/migration.sql`
- Modify: `prisma/seed-modules.ts` (seed initial sub-features)

**Interfaces:**
- Produces: `ModuleSubFeature` Prisma model — `{ id: string, moduleId: string, name: string, displayOrder: number, isActive: boolean, createdAt: Date, updatedAt: Date }`, consumed by Tasks 2-9 via `prisma.moduleSubFeature`.

- [ ] **Step 1: Add the model to `prisma/schema.prisma`**

Find the existing `Module` model (currently at line 1066) and add the new relation
field, then add the new model directly after it:

```prisma
model Module {
  id                      String       @id @default(uuid())
  key                     String       @unique // "scoring-system" | "profile-reviews" | "assignments" | "seating" | "slide-manager" | "layouts" | "ppt-builder" | "attendance"
  name                    String
  description             String?
  pricePerMemberPerTenure Decimal      @default(0) // rate for one 6-month tenure, per member
  currency                String       @default("INR")
  status                  ModuleStatus @default(ACTIVE)
  displayOrder            Int          @default(0)
  createdAt               DateTime     @default(now())
  updatedAt               DateTime     @updatedAt

  subscriptions ChapterModuleSubscription[]
  subFeatures   ModuleSubFeature[]

  @@index([status])
}

model ModuleSubFeature {
  id           String   @id @default(uuid())
  moduleId     String
  module       Module   @relation(fields: [moduleId], references: [id], onDelete: Cascade)
  name         String
  displayOrder Int      @default(0)
  isActive     Boolean  @default(true)
  createdAt    DateTime @default(now())
  updatedAt    DateTime @updatedAt

  @@index([moduleId])
}
```

- [ ] **Step 2: Attempt to generate the migration**

Run: `npx prisma migrate dev --name add_module_sub_feature --create-only`

If this succeeds (it needs a reachable `DATABASE_URL`), skip to Step 4 and use the
migration file it generated (it should match the SQL in Step 3 below — diff them to
confirm, and use whichever is authoritative from the tool).

If it fails with a connection error (`Can't reach database server` or similar — a
known environmental limitation in worktrees without a copied `.env`), proceed to
Step 3 to author the migration manually.

- [ ] **Step 3: Manually author the migration (only if Step 2 couldn't reach a database)**

Create `prisma/migrations/20260714120000_add_module_sub_feature/migration.sql`
(directory + file), matching this repo's existing migration SQL style (see e.g.
`prisma/migrations/20260713101752_add_chaptertheme_text_position/migration.sql` for
the convention):

```sql
-- CreateTable
CREATE TABLE "ModuleSubFeature" (
    "id" TEXT NOT NULL,
    "moduleId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ModuleSubFeature_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ModuleSubFeature_moduleId_idx" ON "ModuleSubFeature"("moduleId");

-- AddForeignKey
ALTER TABLE "ModuleSubFeature" ADD CONSTRAINT "ModuleSubFeature_moduleId_fkey" FOREIGN KEY ("moduleId") REFERENCES "Module"("id") ON DELETE CASCADE ON UPDATE CASCADE;
```

Do NOT run this SQL against any database yourself — per project convention, actual
migration application happens separately (via the VM), not from this environment.
This step only creates the migration file so `prisma generate` (next step) and the
eventual real migration run stay in sync.

- [ ] **Step 4: Regenerate the Prisma Client (does not require a live DB connection)**

Run: `npx prisma generate`
Expected: Completes successfully, regenerating TypeScript types including
`prisma.moduleSubFeature` and `Module.subFeatures`.

- [ ] **Step 5: Update the seed script**

In `prisma/seed-modules.ts`, add sub-feature seeding after the existing module
upsert loop (after the `for (const m of MODULES)` block, before the `kronos` chapter
lookup):

```typescript
const SUB_FEATURES: Record<string, string[]> = {
  "traffic-lights": ["Evolution", "Scoring System", "Members"],
  ppt: ["Seating Arrangement", "Profile Form & Profile Reviews", "Layouts", "Slide Manager"],
};

for (const [moduleKey, features] of Object.entries(SUB_FEATURES)) {
  const module = await prisma.module.findUnique({ where: { key: moduleKey } });
  if (!module) continue;
  for (const [index, name] of features.entries()) {
    const existing = await prisma.moduleSubFeature.findFirst({
      where: { moduleId: module.id, name },
    });
    if (!existing) {
      await prisma.moduleSubFeature.create({
        data: { moduleId: module.id, name, displayOrder: index },
      });
    }
  }
}
```

Do not run this seed script against any database — per project convention, seeding
happens separately via the VM.

- [ ] **Step 6: Verify TypeScript compiles**

Run: `npx tsc --noEmit`
Expected: No errors (this only checks type correctness against the regenerated
Prisma Client, doesn't need a database).

- [ ] **Step 7: Commit**

```bash
git add prisma/schema.prisma prisma/migrations prisma/seed-modules.ts
git commit -m "feat(plans): add ModuleSubFeature model and seed initial sub-features"
```

---

## Task 2: Validation schemas

**Files:**
- Create: `src/lib/validations/module.ts`
- Test: `src/lib/validations/module.test.ts`

**Interfaces:**
- Produces: `createModuleSchema`, `updateModuleSchema`, `createSubFeatureSchema`,
  `updateSubFeatureSchema` (Zod schemas), and inferred types `CreateModuleInput`,
  `UpdateModuleInput`, `CreateSubFeatureInput`, `UpdateSubFeatureInput` — consumed by
  Tasks 3 and 4's API routes.

- [ ] **Step 1: Write the failing test**

Create `src/lib/validations/module.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import {
  createModuleSchema,
  updateModuleSchema,
  createSubFeatureSchema,
  updateSubFeatureSchema,
} from "./module";

describe("createModuleSchema", () => {
  it("accepts a valid module payload", () => {
    const result = createModuleSchema.safeParse({
      key: "traffic-lights",
      name: "Traffic Lights",
      description: "Weekly scoring",
      pricePerMemberPerTenure: 20,
      currency: "INR",
      status: "ACTIVE",
      displayOrder: 1,
    });
    expect(result.success).toBe(true);
  });

  it("rejects a missing key", () => {
    const result = createModuleSchema.safeParse({ name: "Traffic Lights", pricePerMemberPerTenure: 20 });
    expect(result.success).toBe(false);
  });

  it("rejects a negative price", () => {
    const result = createModuleSchema.safeParse({
      key: "traffic-lights",
      name: "Traffic Lights",
      pricePerMemberPerTenure: -5,
    });
    expect(result.success).toBe(false);
  });
});

describe("updateModuleSchema", () => {
  it("accepts a partial update", () => {
    const result = updateModuleSchema.safeParse({ pricePerMemberPerTenure: 25 });
    expect(result.success).toBe(true);
  });

  it("rejects an invalid status", () => {
    const result = updateModuleSchema.safeParse({ status: "PAUSED" });
    expect(result.success).toBe(false);
  });
});

describe("createSubFeatureSchema", () => {
  it("accepts a valid sub-feature payload", () => {
    const result = createSubFeatureSchema.safeParse({ name: "Evolution", displayOrder: 0 });
    expect(result.success).toBe(true);
  });

  it("rejects an empty name", () => {
    const result = createSubFeatureSchema.safeParse({ name: "" });
    expect(result.success).toBe(false);
  });
});

describe("updateSubFeatureSchema", () => {
  it("accepts a partial update", () => {
    const result = updateSubFeatureSchema.safeParse({ isActive: false });
    expect(result.success).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/lib/validations/module.test.ts`
Expected: FAIL — `./module` doesn't exist yet.

- [ ] **Step 3: Create the schemas**

Create `src/lib/validations/module.ts`:

```typescript
import { z } from "zod";

export const createModuleSchema = z.object({
  key: z.string().min(1, "Key is required"),
  name: z.string().min(1, "Name is required"),
  description: z.string().optional(),
  pricePerMemberPerTenure: z.number().min(0, "Price cannot be negative"),
  currency: z.string().default("INR"),
  status: z.enum(["ACTIVE", "INACTIVE"]).default("ACTIVE"),
  displayOrder: z.number().int().default(0),
});

export const updateModuleSchema = z.object({
  name: z.string().min(1, "Name is required").optional(),
  description: z.string().optional(),
  pricePerMemberPerTenure: z.number().min(0, "Price cannot be negative").optional(),
  currency: z.string().optional(),
  status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
  displayOrder: z.number().int().optional(),
});

export const createSubFeatureSchema = z.object({
  name: z.string().min(1, "Name is required"),
  displayOrder: z.number().int().default(0),
});

export const updateSubFeatureSchema = z.object({
  name: z.string().min(1, "Name is required").optional(),
  displayOrder: z.number().int().optional(),
  isActive: z.boolean().optional(),
});

export type CreateModuleInput = z.input<typeof createModuleSchema>;
export type UpdateModuleInput = z.input<typeof updateModuleSchema>;
export type CreateSubFeatureInput = z.input<typeof createSubFeatureSchema>;
export type UpdateSubFeatureInput = z.input<typeof updateSubFeatureSchema>;
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/lib/validations/module.test.ts`
Expected: PASS (7/7)

- [ ] **Step 5: Commit**

```bash
git add src/lib/validations/module.ts src/lib/validations/module.test.ts
git commit -m "feat(plans): add module and sub-feature validation schemas"
```

---

## Task 3: Admin API — module CRUD

**Files:**
- Create: `src/app/api/modules/route.ts`
- Create: `src/app/api/modules/[id]/route.ts`
- Test: `src/app/api/modules/__tests__/route.test.ts`
- Test: `src/app/api/modules/[id]/__tests__/route.test.ts`

**Interfaces:**
- Consumes: `createModuleSchema`, `updateModuleSchema` from Task 2
  (`@/lib/validations/module`).
- Produces: `GET /api/modules` → `{ data: Module[] }` (all statuses, ordered by
  `displayOrder`); `POST /api/modules` → `{ data: Module }` (201); `GET
  /api/modules/:id` → `{ data: Module }`; `PUT /api/modules/:id` → `{ data: Module }`;
  `DELETE /api/modules/:id` → `{ data: Module }` or `409 { error }` if subscriptions
  exist. Consumed by Task 5's hooks.

- [ ] **Step 1: Write the failing test for the collection route**

Create `src/app/api/modules/__tests__/route.test.ts`:

```typescript
import { describe, test, expect, vi, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { GET, POST } from "../route";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    module: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
    },
  },
}));
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

function makeRequest(body?: unknown): NextRequest {
  return new NextRequest("http://localhost/api/modules", {
    method: body ? "POST" : "GET",
    body: body ? JSON.stringify(body) : undefined,
    headers: { "content-type": "application/json" },
  });
}

const FIXTURE_MODULE = {
  id: "mod-1",
  key: "traffic-lights",
  name: "Traffic Lights",
  description: null,
  pricePerMemberPerTenure: 20,
  currency: "INR",
  status: "ACTIVE",
  displayOrder: 1,
  subFeatures: [],
};

describe("GET /api/modules", () => {
  afterEach(() => vi.restoreAllMocks());

  test("returns 401 when not authenticated", async () => {
    vi.mocked(auth).mockResolvedValue(null);
    const response = await GET();
    expect(response.status).toBe(401);
  });

  test("returns 403 when not super admin", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { role: "CHAPTER_ADMIN" } } as never);
    const response = await GET();
    expect(response.status).toBe(403);
  });

  test("returns all modules for a super admin", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { role: "SUPER_ADMIN" } } as never);
    vi.mocked(prisma.module.findMany).mockResolvedValue([FIXTURE_MODULE] as never);
    const response = await GET();
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.data).toEqual([{ ...FIXTURE_MODULE, pricePerMemberPerTenure: 20 }]);
  });
});

describe("POST /api/modules", () => {
  afterEach(() => vi.restoreAllMocks());

  test("returns 401 when not authenticated", async () => {
    vi.mocked(auth).mockResolvedValue(null);
    const response = await POST(makeRequest({ key: "test-module-key", name: "Test", pricePerMemberPerTenure: 10 }));
    expect(response.status).toBe(401);
  });

  test("creates a module for a super admin", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { role: "SUPER_ADMIN" } } as never);
    vi.mocked(prisma.module.findUnique).mockResolvedValue(null);
    vi.mocked(prisma.module.create).mockResolvedValue({
      ...FIXTURE_MODULE,
      key: "test-module-key",
      name: "Test Module",
      pricePerMemberPerTenure: 10,
    } as never);
    const response = await POST(
      makeRequest({ key: "test-module-key", name: "Test Module", pricePerMemberPerTenure: 10 })
    );
    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body.data.key).toBe("test-module-key");
  });

  test("returns 400 when the key already exists", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { role: "SUPER_ADMIN" } } as never);
    vi.mocked(prisma.module.findUnique).mockResolvedValue(FIXTURE_MODULE as never);
    const response = await POST(
      makeRequest({ key: "traffic-lights", name: "Dup", pricePerMemberPerTenure: 10 })
    );
    expect(response.status).toBe(400);
  });

  test("returns 400 on invalid payload", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { role: "SUPER_ADMIN" } } as never);
    const response = await POST(makeRequest({ name: "No key" }));
    expect(response.status).toBe(400);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/app/api/modules/__tests__/route.test.ts`
Expected: FAIL — `../route` doesn't exist yet.

- [ ] **Step 3: Create the collection route**

Create `src/app/api/modules/route.ts`:

```typescript
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createModuleSchema } from "@/lib/validations/module";

// GET /api/modules - List all modules regardless of status (super admin only)
export async function GET() {
  try {
    const session = await auth();

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (session.user.role !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const modules = await prisma.module.findMany({
      orderBy: { displayOrder: "asc" },
      include: {
        subFeatures: { orderBy: { displayOrder: "asc" } },
      },
    });

    return NextResponse.json({
      data: modules.map((m) => ({
        ...m,
        pricePerMemberPerTenure: Number(m.pricePerMemberPerTenure),
      })),
    });
  } catch (error) {
    console.error("Error fetching modules:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// POST /api/modules - Create a new module (super admin only)
export async function POST(request: NextRequest) {
  try {
    const session = await auth();

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (session.user.role !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json();
    const data = createModuleSchema.parse(body);

    const existing = await prisma.module.findUnique({ where: { key: data.key } });
    if (existing) {
      return NextResponse.json(
        { error: "A module with this key already exists" },
        { status: 400 }
      );
    }

    const module = await prisma.module.create({ data });

    return NextResponse.json(
      { data: { ...module, pricePerMemberPerTenure: Number(module.pricePerMemberPerTenure) } },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json({ error: "Validation error", details: error }, { status: 400 });
    }

    console.error("Error creating module:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/app/api/modules/__tests__/route.test.ts`
Expected: PASS (7/7)

- [ ] **Step 5: Write the failing test for the item route**

Create `src/app/api/modules/[id]/__tests__/route.test.ts`:

```typescript
import { describe, test, expect, vi, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { GET, PUT, DELETE } from "../route";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    module: { findUnique: vi.fn(), update: vi.fn(), delete: vi.fn() },
    chapterModuleSubscription: { count: vi.fn() },
  },
}));
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

function makeRequest(method: string, body?: unknown): NextRequest {
  return new NextRequest("http://localhost/api/modules/test-id", {
    method,
    body: body ? JSON.stringify(body) : undefined,
    headers: { "content-type": "application/json" },
  });
}

function makeParams(id: string) {
  return { params: Promise.resolve({ id }) };
}

const FIXTURE_MODULE = {
  id: "mod-1",
  key: "traffic-lights",
  name: "Traffic Lights",
  description: null,
  pricePerMemberPerTenure: 10,
  currency: "INR",
  status: "ACTIVE",
  displayOrder: 1,
};

describe("/api/modules/:id", () => {
  afterEach(() => vi.restoreAllMocks());

  test("PUT returns 401 when not authenticated", async () => {
    vi.mocked(auth).mockResolvedValue(null);
    const response = await PUT(makeRequest("PUT", { name: "New" }), makeParams("mod-1"));
    expect(response.status).toBe(401);
  });

  test("PUT updates a module's price for a super admin", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { role: "SUPER_ADMIN" } } as never);
    vi.mocked(prisma.module.findUnique).mockResolvedValue(FIXTURE_MODULE as never);
    vi.mocked(prisma.module.update).mockResolvedValue({
      ...FIXTURE_MODULE,
      pricePerMemberPerTenure: 25,
    } as never);
    const response = await PUT(
      makeRequest("PUT", { pricePerMemberPerTenure: 25 }),
      makeParams("mod-1")
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.data.pricePerMemberPerTenure).toBe(25);
  });

  test("GET returns 404 for a missing module", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { role: "SUPER_ADMIN" } } as never);
    vi.mocked(prisma.module.findUnique).mockResolvedValue(null);
    const response = await GET(makeRequest("GET"), makeParams("00000000-0000-0000-0000-000000000000"));
    expect(response.status).toBe(404);
  });

  test("DELETE blocks deletion when the module has a subscription", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { role: "SUPER_ADMIN" } } as never);
    vi.mocked(prisma.module.findUnique).mockResolvedValue(FIXTURE_MODULE as never);
    vi.mocked(prisma.chapterModuleSubscription.count).mockResolvedValue(1);
    const response = await DELETE(makeRequest("DELETE"), makeParams("mod-1"));
    expect(response.status).toBe(409);
  });

  test("DELETE succeeds when the module has no subscriptions", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { role: "SUPER_ADMIN" } } as never);
    vi.mocked(prisma.module.findUnique).mockResolvedValue(FIXTURE_MODULE as never);
    vi.mocked(prisma.chapterModuleSubscription.count).mockResolvedValue(0);
    vi.mocked(prisma.module.delete).mockResolvedValue(FIXTURE_MODULE as never);
    const response = await DELETE(makeRequest("DELETE"), makeParams("mod-1"));
    expect(response.status).toBe(200);
  });
});
```

- [ ] **Step 6: Run test to verify it fails**

Run: `npx vitest run "src/app/api/modules/[id]/__tests__/route.test.ts"`
Expected: FAIL — `../route` doesn't exist yet.

- [ ] **Step 7: Create the item route**

Create `src/app/api/modules/[id]/route.ts`:

```typescript
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { updateModuleSchema } from "@/lib/validations/module";

type RouteParams = { params: Promise<{ id: string }> };

// GET /api/modules/:id - Get a single module with its sub-features (super admin only)
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { id } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (session.user.role !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const module = await prisma.module.findUnique({
      where: { id },
      include: { subFeatures: { orderBy: { displayOrder: "asc" } } },
    });

    if (!module) {
      return NextResponse.json({ error: "Module not found" }, { status: 404 });
    }

    return NextResponse.json({
      data: { ...module, pricePerMemberPerTenure: Number(module.pricePerMemberPerTenure) },
    });
  } catch (error) {
    console.error("Error fetching module:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// PUT /api/modules/:id - Update a module (super admin only)
export async function PUT(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { id } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (session.user.role !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const existing = await prisma.module.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Module not found" }, { status: 404 });
    }

    const body = await request.json();
    const data = updateModuleSchema.parse(body);

    const module = await prisma.module.update({ where: { id }, data });

    return NextResponse.json({
      data: { ...module, pricePerMemberPerTenure: Number(module.pricePerMemberPerTenure) },
    });
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json({ error: "Validation error", details: error }, { status: 400 });
    }

    console.error("Error updating module:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// DELETE /api/modules/:id - Delete a module (super admin only, blocked if subscriptions exist)
export async function DELETE(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { id } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (session.user.role !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const existing = await prisma.module.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Module not found" }, { status: 404 });
    }

    const subscriptionCount = await prisma.chapterModuleSubscription.count({
      where: { moduleId: id },
    });

    if (subscriptionCount > 0) {
      return NextResponse.json(
        { error: "Cannot delete a module with existing chapter subscriptions" },
        { status: 409 }
      );
    }

    const module = await prisma.module.delete({ where: { id } });

    return NextResponse.json({
      data: { ...module, pricePerMemberPerTenure: Number(module.pricePerMemberPerTenure) },
    });
  } catch (error) {
    console.error("Error deleting module:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
```

- [ ] **Step 8: Run test to verify it passes**

Run: `npx vitest run "src/app/api/modules/[id]/__tests__/route.test.ts"`
Expected: PASS (5/5)

- [ ] **Step 9: Commit**

```bash
git add src/app/api/modules
git commit -m "feat(plans): add admin CRUD API for modules"
```

---

## Task 4: Admin API — sub-feature CRUD

**Files:**
- Create: `src/app/api/modules/[id]/sub-features/route.ts`
- Create: `src/app/api/modules/[id]/sub-features/[subFeatureId]/route.ts`
- Test: `src/app/api/modules/[id]/sub-features/__tests__/route.test.ts`
- Test: `src/app/api/modules/[id]/sub-features/[subFeatureId]/__tests__/route.test.ts`

**Interfaces:**
- Consumes: `createSubFeatureSchema`, `updateSubFeatureSchema` from Task 2.
- Produces: `POST /api/modules/:id/sub-features` → `{ data: ModuleSubFeature }` (201);
  `PUT /api/modules/:id/sub-features/:subFeatureId` → `{ data: ModuleSubFeature }`;
  `DELETE /api/modules/:id/sub-features/:subFeatureId` → `{ data: ModuleSubFeature }`.
  Consumed by Task 5's hooks.

- [ ] **Step 1: Write the failing test for the sub-feature collection route**

Create `src/app/api/modules/[id]/sub-features/__tests__/route.test.ts`:

```typescript
import { describe, test, expect, vi, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "../route";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    module: { findUnique: vi.fn() },
    moduleSubFeature: { create: vi.fn() },
  },
}));
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

function makeRequest(body?: unknown): NextRequest {
  return new NextRequest("http://localhost/api/modules/test-id/sub-features", {
    method: "POST",
    body: body ? JSON.stringify(body) : undefined,
    headers: { "content-type": "application/json" },
  });
}

function makeParams(id: string) {
  return { params: Promise.resolve({ id }) };
}

const FIXTURE_MODULE = {
  id: "mod-1",
  key: "traffic-lights",
  name: "Traffic Lights",
  pricePerMemberPerTenure: 10,
};

describe("POST /api/modules/:id/sub-features", () => {
  afterEach(() => vi.restoreAllMocks());

  test("returns 401 when not authenticated", async () => {
    vi.mocked(auth).mockResolvedValue(null);
    const response = await POST(makeRequest({ name: "Evolution" }), makeParams("mod-1"));
    expect(response.status).toBe(401);
  });

  test("returns 404 for a missing module", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { role: "SUPER_ADMIN" } } as never);
    vi.mocked(prisma.module.findUnique).mockResolvedValue(null);
    const response = await POST(
      makeRequest({ name: "Evolution" }),
      makeParams("00000000-0000-0000-0000-000000000000")
    );
    expect(response.status).toBe(404);
  });

  test("creates a sub-feature for a super admin", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { role: "SUPER_ADMIN" } } as never);
    vi.mocked(prisma.module.findUnique).mockResolvedValue(FIXTURE_MODULE as never);
    vi.mocked(prisma.moduleSubFeature.create).mockResolvedValue({
      id: "sf-1",
      moduleId: "mod-1",
      name: "Evolution",
      displayOrder: 0,
      isActive: true,
    } as never);
    const response = await POST(makeRequest({ name: "Evolution", displayOrder: 0 }), makeParams("mod-1"));
    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body.data.name).toBe("Evolution");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run "src/app/api/modules/[id]/sub-features/__tests__/route.test.ts"`
Expected: FAIL — `../route` doesn't exist yet.

- [ ] **Step 3: Create the sub-feature collection route**

Create `src/app/api/modules/[id]/sub-features/route.ts`:

```typescript
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createSubFeatureSchema } from "@/lib/validations/module";

type RouteParams = { params: Promise<{ id: string }> };

// POST /api/modules/:id/sub-features - Add a sub-feature to a module (super admin only)
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { id } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (session.user.role !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const module = await prisma.module.findUnique({ where: { id } });
    if (!module) {
      return NextResponse.json({ error: "Module not found" }, { status: 404 });
    }

    const body = await request.json();
    const data = createSubFeatureSchema.parse(body);

    const subFeature = await prisma.moduleSubFeature.create({
      data: { ...data, moduleId: id },
    });

    return NextResponse.json({ data: subFeature }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json({ error: "Validation error", details: error }, { status: 400 });
    }

    console.error("Error creating sub-feature:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run "src/app/api/modules/[id]/sub-features/__tests__/route.test.ts"`
Expected: PASS (3/3)

- [ ] **Step 5: Write the failing test for the sub-feature item route**

Create `src/app/api/modules/[id]/sub-features/[subFeatureId]/__tests__/route.test.ts`:

```typescript
import { describe, test, expect, vi, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { PUT, DELETE } from "../route";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    moduleSubFeature: { findUnique: vi.fn(), update: vi.fn(), delete: vi.fn() },
  },
}));
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

function makeRequest(method: string, body?: unknown): NextRequest {
  return new NextRequest("http://localhost/api/modules/test-id/sub-features/test-sf-id", {
    method,
    body: body ? JSON.stringify(body) : undefined,
    headers: { "content-type": "application/json" },
  });
}

function makeParams(id: string, subFeatureId: string) {
  return { params: Promise.resolve({ id, subFeatureId }) };
}

const FIXTURE_SUB_FEATURE = {
  id: "sf-1",
  moduleId: "mod-1",
  name: "Old Name",
  displayOrder: 0,
  isActive: true,
};

describe("/api/modules/:id/sub-features/:subFeatureId", () => {
  afterEach(() => vi.restoreAllMocks());

  test("PUT updates a sub-feature's name for a super admin", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { role: "SUPER_ADMIN" } } as never);
    vi.mocked(prisma.moduleSubFeature.findUnique).mockResolvedValue(FIXTURE_SUB_FEATURE as never);
    vi.mocked(prisma.moduleSubFeature.update).mockResolvedValue({
      ...FIXTURE_SUB_FEATURE,
      name: "New Name",
    } as never);
    const response = await PUT(
      makeRequest("PUT", { name: "New Name" }),
      makeParams("mod-1", "sf-1")
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.data.name).toBe("New Name");
  });

  test("DELETE removes a sub-feature for a super admin", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { role: "SUPER_ADMIN" } } as never);
    vi.mocked(prisma.moduleSubFeature.findUnique).mockResolvedValue(FIXTURE_SUB_FEATURE as never);
    vi.mocked(prisma.moduleSubFeature.delete).mockResolvedValue(FIXTURE_SUB_FEATURE as never);
    const response = await DELETE(makeRequest("DELETE"), makeParams("mod-1", "sf-1"));
    expect(response.status).toBe(200);
  });

  test("PUT returns 401 when not authenticated", async () => {
    vi.mocked(auth).mockResolvedValue(null);
    const response = await PUT(makeRequest("PUT", { name: "X" }), makeParams("mod-id", "sf-id"));
    expect(response.status).toBe(401);
  });

  test("PUT returns 404 for a missing sub-feature", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { role: "SUPER_ADMIN" } } as never);
    vi.mocked(prisma.moduleSubFeature.findUnique).mockResolvedValue(null);
    const response = await PUT(makeRequest("PUT", { name: "X" }), makeParams("mod-1", "missing-sf"));
    expect(response.status).toBe(404);
  });
});
```

- [ ] **Step 6: Run test to verify it fails**

Run: `npx vitest run "src/app/api/modules/[id]/sub-features/[subFeatureId]/__tests__/route.test.ts"`
Expected: FAIL — `../route` doesn't exist yet.

- [ ] **Step 7: Create the sub-feature item route**

Create `src/app/api/modules/[id]/sub-features/[subFeatureId]/route.ts`:

```typescript
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { updateSubFeatureSchema } from "@/lib/validations/module";

type RouteParams = { params: Promise<{ id: string; subFeatureId: string }> };

// PUT /api/modules/:id/sub-features/:subFeatureId - Update a sub-feature (super admin only)
export async function PUT(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { subFeatureId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (session.user.role !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const existing = await prisma.moduleSubFeature.findUnique({ where: { id: subFeatureId } });
    if (!existing) {
      return NextResponse.json({ error: "Sub-feature not found" }, { status: 404 });
    }

    const body = await request.json();
    const data = updateSubFeatureSchema.parse(body);

    const subFeature = await prisma.moduleSubFeature.update({
      where: { id: subFeatureId },
      data,
    });

    return NextResponse.json({ data: subFeature });
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json({ error: "Validation error", details: error }, { status: 400 });
    }

    console.error("Error updating sub-feature:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// DELETE /api/modules/:id/sub-features/:subFeatureId - Remove a sub-feature (super admin only)
export async function DELETE(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { subFeatureId } = await params;

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (session.user.role !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const existing = await prisma.moduleSubFeature.findUnique({ where: { id: subFeatureId } });
    if (!existing) {
      return NextResponse.json({ error: "Sub-feature not found" }, { status: 404 });
    }

    const subFeature = await prisma.moduleSubFeature.delete({ where: { id: subFeatureId } });

    return NextResponse.json({ data: subFeature });
  } catch (error) {
    console.error("Error deleting sub-feature:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
```

- [ ] **Step 8: Run test to verify it passes**

Run: `npx vitest run "src/app/api/modules/[id]/sub-features/[subFeatureId]/__tests__/route.test.ts"`
Expected: PASS (4/4)

- [ ] **Step 9: Commit**

```bash
git add "src/app/api/modules/[id]/sub-features"
git commit -m "feat(plans): add admin CRUD API for module sub-features"
```

---

## Task 5: React Query hooks

**Files:**
- Create: `src/hooks/useModules.ts`

**Interfaces:**
- Consumes: API routes from Tasks 3 and 4.
- Produces: `useModules()`, `useCreateModule()`, `useUpdateModule()`,
  `useDeleteModule()`, `useAddSubFeature()`, `useUpdateSubFeature()`,
  `useDeleteSubFeature()` — consumed by Task 6's admin page. Also exports the
  `Module` and `ModuleSubFeature` TypeScript interfaces used there.

- [ ] **Step 1: Create the hooks file**

Create `src/hooks/useModules.ts`:

```typescript
"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type {
  CreateModuleInput,
  UpdateModuleInput,
  CreateSubFeatureInput,
  UpdateSubFeatureInput,
} from "@/lib/validations/module";

export interface ModuleSubFeature {
  id: string;
  moduleId: string;
  name: string;
  displayOrder: number;
  isActive: boolean;
}

export interface Module {
  id: string;
  key: string;
  name: string;
  description: string | null;
  pricePerMemberPerTenure: number;
  currency: string;
  status: "ACTIVE" | "INACTIVE";
  displayOrder: number;
  subFeatures: ModuleSubFeature[];
}

async function fetchModules(): Promise<{ data: Module[] }> {
  const response = await fetch("/api/modules");
  if (!response.ok) throw new Error("Failed to fetch modules");
  return response.json();
}

async function createModule(data: CreateModuleInput): Promise<{ data: Module }> {
  const response = await fetch("/api/modules", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || "Failed to create module");
  }
  return response.json();
}

async function updateModule({
  id,
  data,
}: {
  id: string;
  data: UpdateModuleInput;
}): Promise<{ data: Module }> {
  const response = await fetch(`/api/modules/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || "Failed to update module");
  }
  return response.json();
}

async function deleteModule(id: string): Promise<{ data: Module }> {
  const response = await fetch(`/api/modules/${id}`, { method: "DELETE" });
  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || "Failed to delete module");
  }
  return response.json();
}

async function addSubFeature({
  moduleId,
  data,
}: {
  moduleId: string;
  data: CreateSubFeatureInput;
}): Promise<{ data: ModuleSubFeature }> {
  const response = await fetch(`/api/modules/${moduleId}/sub-features`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || "Failed to add sub-feature");
  }
  return response.json();
}

async function updateSubFeature({
  moduleId,
  subFeatureId,
  data,
}: {
  moduleId: string;
  subFeatureId: string;
  data: UpdateSubFeatureInput;
}): Promise<{ data: ModuleSubFeature }> {
  const response = await fetch(`/api/modules/${moduleId}/sub-features/${subFeatureId}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || "Failed to update sub-feature");
  }
  return response.json();
}

async function deleteSubFeature({
  moduleId,
  subFeatureId,
}: {
  moduleId: string;
  subFeatureId: string;
}): Promise<{ data: ModuleSubFeature }> {
  const response = await fetch(`/api/modules/${moduleId}/sub-features/${subFeatureId}`, {
    method: "DELETE",
  });
  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || "Failed to delete sub-feature");
  }
  return response.json();
}

export function useModules() {
  return useQuery({ queryKey: ["modules"], queryFn: fetchModules });
}

export function useCreateModule() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createModule,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["modules"] }),
  });
}

export function useUpdateModule() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: updateModule,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["modules"] }),
  });
}

export function useDeleteModule() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteModule,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["modules"] }),
  });
}

export function useAddSubFeature() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: addSubFeature,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["modules"] }),
  });
}

export function useUpdateSubFeature() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: updateSubFeature,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["modules"] }),
  });
}

export function useDeleteSubFeature() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteSubFeature,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["modules"] }),
  });
}
```

This file has no dedicated unit test — it's a thin fetch/React-Query wrapper with no
branching logic of its own (matching `src/hooks/useUsers.ts`, which also has none);
its correctness is exercised through Task 6's admin page usage and the API route
tests from Tasks 3-4.

- [ ] **Step 2: Verify TypeScript compiles**

Run: `npx tsc --noEmit`
Expected: No errors.

- [ ] **Step 3: Commit**

```bash
git add src/hooks/useModules.ts
git commit -m "feat(plans): add React Query hooks for module and sub-feature CRUD"
```

---

## Task 6: Admin "Plan Management" page

**Files:**
- Create: `src/app/admin/plan-management/page.tsx`
- Modify: `src/constants/routes.ts` (add nav entry to `ADMIN_NAV`)
- Test: `src/app/admin/plan-management/page.test.tsx`

**Interfaces:**
- Consumes: hooks from Task 5 (`@/hooks/useModules`).
- Produces: `AdminPlanManagementPage` default export, no props (App Router page).

- [ ] **Step 1: Add the nav entry**

In `src/constants/routes.ts`, add `SlidersHorizontal` is already imported — instead
import a new icon `Tag` from `lucide-react` (add to the existing import block at the
top of the file) and add this object to the `ADMIN_NAV` array (after the "Global
Settings" entry, before the closing `];`):

```typescript
  {
    title: "Plan Management",
    href: "/admin/plan-management",
    icon: Tag,
    description: "Manage purchasable plans and their features",
    superAdminOnly: true,
  },
```

- [ ] **Step 2: Write the failing test**

Create `src/app/admin/plan-management/page.test.tsx`:

```tsx
import { describe, it, expect, vi, beforeEach } from "vitest";
import type { ReactElement } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AdminPlanManagementPage from "./page";

function renderWithClient(ui: ReactElement) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

describe("AdminPlanManagementPage", () => {
  beforeEach(() => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          data: [
            {
              id: "mod-1",
              key: "traffic-lights",
              name: "Traffic Lights",
              description: null,
              pricePerMemberPerTenure: 20,
              currency: "INR",
              status: "ACTIVE",
              displayOrder: 1,
              subFeatures: [{ id: "sf-1", moduleId: "mod-1", name: "Evolution", displayOrder: 0, isActive: true }],
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );
  });

  it("renders the module list with its sub-features", async () => {
    renderWithClient(<AdminPlanManagementPage />);
    await waitFor(() => expect(screen.getByText("Traffic Lights")).toBeInTheDocument());
    expect(screen.getByText("Evolution")).toBeInTheDocument();
  });

  it("shows an Add Plan button", async () => {
    renderWithClient(<AdminPlanManagementPage />);
    await waitFor(() => expect(screen.getByText("Traffic Lights")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: /add plan/i })).toBeInTheDocument();
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npx vitest run src/app/admin/plan-management/page.test.tsx`
Expected: FAIL — `./page` doesn't exist yet.

- [ ] **Step 4: Create the admin page**

Create `src/app/admin/plan-management/page.tsx`. This follows the simpler
single-list-with-inline-edit pattern already used by
`src/app/admin/global-settings/page.tsx` (no pagination/search needed — this list is
always small, 2-5 plans):

```tsx
"use client";

import { useState } from "react";
import { Loader2, Plus, Pencil, Trash2, Tag } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  useModules,
  useCreateModule,
  useUpdateModule,
  useDeleteModule,
  useAddSubFeature,
  useUpdateSubFeature,
  useDeleteSubFeature,
  type Module,
} from "@/hooks/useModules";
import { formatCurrency } from "@/lib/utils";

export default function AdminPlanManagementPage() {
  const { data, isLoading, error } = useModules();
  const createModule = useCreateModule();
  const updateModule = useUpdateModule();
  const deleteModule = useDeleteModule();
  const addSubFeature = useAddSubFeature();
  const updateSubFeature = useUpdateSubFeature();
  const deleteSubFeature = useDeleteSubFeature();

  const [editingModuleId, setEditingModuleId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<{ name: string; price: string; status: "ACTIVE" | "INACTIVE" }>({
    name: "",
    price: "",
    status: "ACTIVE",
  });
  const [newFeatureName, setNewFeatureName] = useState<Record<string, string>>({});
  const [isCreating, setIsCreating] = useState(false);
  const [createForm, setCreateForm] = useState({ key: "", name: "", price: "" });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" aria-hidden="true" />
      </div>
    );
  }

  if (error || !data?.data) {
    return (
      <Card>
        <CardContent className="py-8">
          <p className="text-center text-destructive">Failed to load plans</p>
        </CardContent>
      </Card>
    );
  }

  function startEditing(module: Module) {
    setEditingModuleId(module.id);
    setEditForm({
      name: module.name,
      price: String(module.pricePerMemberPerTenure),
      status: module.status,
    });
  }

  async function saveEdit(moduleId: string) {
    try {
      await updateModule.mutateAsync({
        id: moduleId,
        data: {
          name: editForm.name,
          pricePerMemberPerTenure: Number(editForm.price),
          status: editForm.status,
        },
      });
      toast.success("Plan updated");
      setEditingModuleId(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update plan");
    }
  }

  async function handleDeleteModule(moduleId: string) {
    try {
      await deleteModule.mutateAsync(moduleId);
      toast.success("Plan deleted");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete plan");
    }
  }

  async function handleAddFeature(moduleId: string) {
    const name = newFeatureName[moduleId]?.trim();
    if (!name) return;
    try {
      await addSubFeature.mutateAsync({ moduleId, data: { name } });
      setNewFeatureName((prev) => ({ ...prev, [moduleId]: "" }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to add feature");
    }
  }

  async function handleDeleteFeature(moduleId: string, subFeatureId: string) {
    try {
      await deleteSubFeature.mutateAsync({ moduleId, subFeatureId });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to remove feature");
    }
  }

  async function handleCreateModule() {
    try {
      await createModule.mutateAsync({
        key: createForm.key,
        name: createForm.name,
        pricePerMemberPerTenure: Number(createForm.price),
      });
      toast.success("Plan created");
      setIsCreating(false);
      setCreateForm({ key: "", name: "", price: "" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create plan");
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Plan Management</h1>
          <p className="text-muted-foreground">Manage purchasable plans and their features</p>
        </div>
        <Button onClick={() => setIsCreating((v) => !v)}>
          <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
          Add Plan
        </Button>
      </div>

      {isCreating && (
        <Card>
          <CardContent className="flex flex-wrap items-end gap-3 py-4">
            <div>
              <Label htmlFor="new-plan-key">Key</Label>
              <Input
                id="new-plan-key"
                value={createForm.key}
                onChange={(e) => setCreateForm((f) => ({ ...f, key: e.target.value }))}
              />
            </div>
            <div>
              <Label htmlFor="new-plan-name">Name</Label>
              <Input
                id="new-plan-name"
                value={createForm.name}
                onChange={(e) => setCreateForm((f) => ({ ...f, name: e.target.value }))}
              />
            </div>
            <div>
              <Label htmlFor="new-plan-price">Price (INR / member / 6mo)</Label>
              <Input
                id="new-plan-price"
                type="number"
                value={createForm.price}
                onChange={(e) => setCreateForm((f) => ({ ...f, price: e.target.value }))}
              />
            </div>
            <Button onClick={handleCreateModule} disabled={createModule.isPending}>
              Save
            </Button>
          </CardContent>
        </Card>
      )}

      {data.data.map((module) => (
        <Card key={module.id}>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="rounded-lg bg-muted p-2">
                  <Tag className="h-5 w-5 text-primary" aria-hidden="true" />
                </div>
                <div>
                  <CardTitle>{module.name}</CardTitle>
                  <p className="text-sm text-muted-foreground">
                    {module.pricePerMemberPerTenure === 0
                      ? "Free"
                      : `${formatCurrency(module.pricePerMemberPerTenure, module.currency)} / member / 6 mo`}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant={module.status === "ACTIVE" ? "default" : "secondary"}>
                  {module.status}
                </Badge>
                <Button size="sm" variant="outline" onClick={() => startEditing(module)}>
                  <Pencil className="h-4 w-4" aria-hidden="true" />
                </Button>
                <Button size="sm" variant="outline" onClick={() => handleDeleteModule(module.id)}>
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {editingModuleId === module.id && (
              <div className="flex flex-wrap items-end gap-3 rounded-md border border-border p-3">
                <div>
                  <Label htmlFor={`edit-name-${module.id}`}>Name</Label>
                  <Input
                    id={`edit-name-${module.id}`}
                    value={editForm.name}
                    onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))}
                  />
                </div>
                <div>
                  <Label htmlFor={`edit-price-${module.id}`}>Price</Label>
                  <Input
                    id={`edit-price-${module.id}`}
                    type="number"
                    value={editForm.price}
                    onChange={(e) => setEditForm((f) => ({ ...f, price: e.target.value }))}
                  />
                </div>
                <Button
                  size="sm"
                  onClick={() =>
                    setEditForm((f) => ({ ...f, status: f.status === "ACTIVE" ? "INACTIVE" : "ACTIVE" }))
                  }
                  variant="outline"
                >
                  Toggle status ({editForm.status})
                </Button>
                <Button size="sm" onClick={() => saveEdit(module.id)} disabled={updateModule.isPending}>
                  Save
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setEditingModuleId(null)}>
                  Cancel
                </Button>
              </div>
            )}

            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Sub-features
              </p>
              <ul className="mt-2 space-y-1">
                {module.subFeatures.map((feature) => (
                  <li key={feature.id} className="flex items-center justify-between text-sm">
                    <span>{feature.name}</span>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => handleDeleteFeature(module.id, feature.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex items-center gap-2">
                <Input
                  placeholder="New feature name"
                  value={newFeatureName[module.id] ?? ""}
                  onChange={(e) =>
                    setNewFeatureName((prev) => ({ ...prev, [module.id]: e.target.value }))
                  }
                  className="max-w-xs"
                />
                <Button size="sm" onClick={() => handleAddFeature(module.id)}>
                  Add feature
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
```

Note: `useUpdateSubFeature` is imported but not directly called by name in this first
cut of the page (only add/delete are wired to buttons) — this matches YAGNI (inline
rename-in-place editing of a sub-feature name is a reasonable future enhancement, not
required by the approved spec, which only calls out add/remove as the primary
workflow). Remove the unused import if `tsc`/lint flags it as unused; keep the hook
itself in `useModules.ts` since Task 5 already specified it as part of that file's
interface.

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run src/app/admin/plan-management/page.test.tsx`
Expected: PASS (2/2)

- [ ] **Step 6: Commit**

```bash
git add src/app/admin/plan-management src/constants/routes.ts
git commit -m "feat(admin): add Plan Management page for modules and sub-features"
```

---

## Task 7: Public API — include sub-features + chapter seat ceiling

**Files:**
- Modify: `src/app/api/public/modules/route.ts`
- Test: `src/app/api/public/modules/route.test.ts`

**Interfaces:**
- Produces: `GET /api/public/modules?chapterId=<id>` (chapterId optional) →
  `{ data: { key, name, description, pricePerMemberPerTenure, currency,
  subFeatures: string[] }[], chapterSeatCeiling: number | null }` — additive change,
  consumed by Tasks 8 and 9. `chapterSeatCeiling` is `Chapter.seatCeiling` (the
  member-band upper bound captured at signup — see
  `src/app/api/public/signup/checkout/route.ts:49`) when `chapterId` is present and
  resolves to a real chapter, otherwise `null`. This is the UX Council's "estimated
  at N members" fallback (Gate 1, finding 1) — there's no exact live member count at
  purchase time since `Member` rows aren't created until after activation.

- [ ] **Step 1: Write the failing test**

Create `src/app/api/public/modules/route.test.ts`:

```typescript
import { describe, test, expect, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    module: { findMany: vi.fn() },
    chapter: { findUnique: vi.fn() },
  },
}));
import { prisma } from "@/lib/prisma";
import { GET } from "./route";

function makeRequest(url: string) {
  return new Request(url) as unknown as Parameters<typeof GET>[0];
}

describe("GET /api/public/modules", () => {
  test("returns active modules with their active sub-feature names flattened to strings, and null seat ceiling with no chapterId", async () => {
    vi.mocked(prisma.module.findMany).mockResolvedValue([
      {
        key: "traffic-lights",
        name: "Traffic Light",
        description: null,
        pricePerMemberPerTenure: 20,
        currency: "INR",
        subFeatures: [{ name: "Evolution" }, { name: "Scoring System" }],
      },
    ] as never);

    const response = await GET(makeRequest("https://x.test/api/public/modules"));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.data).toEqual([
      {
        key: "traffic-lights",
        name: "Traffic Light",
        description: null,
        pricePerMemberPerTenure: 20,
        currency: "INR",
        subFeatures: ["Evolution", "Scoring System"],
      },
    ]);
    expect(body.chapterSeatCeiling).toBeNull();
    expect(prisma.chapter.findUnique).not.toHaveBeenCalled();
  });

  test("returns the chapter's seat ceiling when chapterId is given and resolves", async () => {
    vi.mocked(prisma.module.findMany).mockResolvedValue([]);
    vi.mocked(prisma.chapter.findUnique).mockResolvedValue({ seatCeiling: 60 } as never);

    const response = await GET(
      makeRequest("https://x.test/api/public/modules?chapterId=chapter-1")
    );
    const body = await response.json();
    expect(body.chapterSeatCeiling).toBe(60);
    expect(prisma.chapter.findUnique).toHaveBeenCalledWith({
      where: { id: "chapter-1" },
      select: { seatCeiling: true },
    });
  });

  test("returns null seat ceiling when chapterId doesn't resolve to a chapter", async () => {
    vi.mocked(prisma.module.findMany).mockResolvedValue([]);
    vi.mocked(prisma.chapter.findUnique).mockResolvedValue(null);

    const response = await GET(
      makeRequest("https://x.test/api/public/modules?chapterId=missing")
    );
    const body = await response.json();
    expect(body.chapterSeatCeiling).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/app/api/public/modules/route.test.ts`
Expected: FAIL — `GET` currently takes no arguments and the response has no
`chapterSeatCeiling` field.

- [ ] **Step 3: Update the route**

Replace the full contents of `src/app/api/public/modules/route.ts`:

```typescript
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// GET /api/public/modules — active module catalog for public display
// (pricing preview on /welcome, informational panel on /onboarding/purchase).
// Optional ?chapterId= resolves the chapter's seat ceiling (member-band upper
// bound from signup) so the purchase page can show an estimated cost total
// before any Member rows exist.
export async function GET(request: NextRequest) {
  const chapterId = request.nextUrl.searchParams.get("chapterId");

  const [modules, chapter] = await Promise.all([
    prisma.module.findMany({
      where: { status: "ACTIVE" },
      orderBy: { displayOrder: "asc" },
      select: {
        key: true,
        name: true,
        description: true,
        pricePerMemberPerTenure: true,
        currency: true,
        subFeatures: {
          where: { isActive: true },
          orderBy: { displayOrder: "asc" },
          select: { name: true },
        },
      },
    }),
    chapterId
      ? prisma.chapter.findUnique({ where: { id: chapterId }, select: { seatCeiling: true } })
      : Promise.resolve(null),
  ]);

  return NextResponse.json({
    data: modules.map((m) => ({
      ...m,
      pricePerMemberPerTenure: Number(m.pricePerMemberPerTenure),
      subFeatures: m.subFeatures.map((f) => f.name),
    })),
    chapterSeatCeiling: chapter?.seatCeiling ?? null,
  });
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/app/api/public/modules/route.test.ts`
Expected: PASS (3/3)

- [ ] **Step 5: Commit**

```bash
git add src/app/api/public/modules/route.ts src/app/api/public/modules/route.test.ts
git commit -m "feat(plans): include sub-features and chapter seat ceiling in the public modules API"
```

---

## Task 8: Purchase page redesign

**Files:**
- Modify: `src/components/onboarding/PurchaseStub.tsx`
- Modify: `prisma/seed-modules.ts` (add plain-language `description` per module —
  UX Council Gate 1 finding 3)
- Test: `src/components/onboarding/PurchaseStub.test.tsx`

**Interfaces:**
- Consumes: `GET /api/public/modules?chapterId=...` response shape from Task 7
  (`{ data: [...with subFeatures], chapterSeatCeiling: number | null }`).
- Produces: `PurchaseStub()` — same no-props signature. `handleActivate` gains an
  optional `overrideKeys?: string[]` parameter (defaults to the current selection)
  so the new "Skip for now" action can force an empty-selection activation without
  first mutating checkbox state; the `POST /api/public/signup/activate` request
  body/shape (`{ chapterId, moduleKeys[] }`) is unchanged.

This task folds in all 5 UX Council Gate 1 findings (see the plan's User Flow
section above) — each step below is tagged with which finding it satisfies.

- [ ] **Step 1: Add plain-language descriptions to the seed data (Finding 3)**

Edit `prisma/seed-modules.ts` — add a `description` field to each entry in the
`MODULES` array (this only changes the seed *script*; per this plan's Global
Constraints, nothing here is executed against a real database from this
environment):

```typescript
const MODULES = [
  {
    key: "traffic-lights",
    name: "Traffic Lights",
    description: "Weekly red/amber/green performance scoring for every member.",
    pricePerMemberPerTenure: 20,
    displayOrder: 1,
    status: "ACTIVE" as const,
  },
  {
    key: "ppt",
    name: "Presentation Suite",
    description: "Builds the weekly meeting slide deck — seating, profiles, and layouts included.",
    pricePerMemberPerTenure: 30,
    displayOrder: 2,
    status: "ACTIVE" as const,
  },
  {
    key: "reports",
    name: "Reports",
    description: "Chapter performance reports and exports.",
    pricePerMemberPerTenure: 0,
    displayOrder: 3,
    status: "INACTIVE" as const,
  },
];
```

- [ ] **Step 2: Write the failing test**

Create `src/components/onboarding/PurchaseStub.test.tsx`:

```tsx
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams("chapterId=test-chapter-id"),
}));

import { PurchaseStub } from "./PurchaseStub";

function mockModulesFetch(chapterSeatCeiling: number | null = 24) {
  return vi.spyOn(globalThis, "fetch").mockImplementation((url) => {
    const urlString = String(url);
    if (urlString.includes("/api/public/modules")) {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            data: [
              {
                key: "traffic-lights",
                name: "Traffic Light",
                description: "Weekly red/amber/green performance scoring for every member.",
                pricePerMemberPerTenure: 20,
                currency: "INR",
                subFeatures: ["Evolution", "Scoring System", "Members"],
              },
              {
                key: "ppt",
                name: "PPT Suite",
                description: "Builds the weekly meeting slide deck — seating, profiles, and layouts included.",
                pricePerMemberPerTenure: 30,
                currency: "INR",
                subFeatures: ["Seating Arrangement", "Layouts"],
              },
            ],
            chapterSeatCeiling,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      );
    }
    if (urlString.includes("/api/public/signup/activate")) {
      return Promise.resolve(
        new Response(JSON.stringify({ data: { subscribedModules: [] } }), { status: 200 })
      );
    }
    return Promise.resolve(new Response(JSON.stringify({ data: {} }), { status: 200 }));
  });
}

describe("PurchaseStub", () => {
  afterEach(() => vi.restoreAllMocks());

  it("renders each plan as a card with its plain-language subtitle, sub-features, and price", async () => {
    mockModulesFetch();
    render(<PurchaseStub />);
    await waitFor(() => expect(screen.getByText("Traffic Light")).toBeInTheDocument());
    expect(screen.getByText("PPT Suite")).toBeInTheDocument();
    expect(
      screen.getByText("Weekly red/amber/green performance scoring for every member.")
    ).toBeInTheDocument();
    expect(screen.getByText("Evolution")).toBeInTheDocument();
    expect(screen.getByText("Seating Arrangement")).toBeInTheDocument();
  });

  it("shows the no-payment reassurance banner above the cards", async () => {
    mockModulesFetch();
    render(<PurchaseStub />);
    await waitFor(() => expect(screen.getByText("Traffic Light")).toBeInTheDocument());
    expect(screen.getByText(/free right now/i)).toBeInTheDocument();
  });

  it("shows a live estimated cost total that updates as plans are selected (Finding 1)", async () => {
    mockModulesFetch(24);
    render(<PurchaseStub />);
    await waitFor(() => expect(screen.getByText("Traffic Light")).toBeInTheDocument());

    expect(screen.getByText(/estimated at 24 members/i)).toBeInTheDocument();
    expect(screen.getByTestId("purchase-total")).toHaveTextContent(formatCurrency(0, "INR"));

    fireEvent.click(screen.getByRole("checkbox", { name: /traffic light/i }));
    expect(screen.getByTestId("purchase-total")).toHaveTextContent(formatCurrency(480, "INR"));

    fireEvent.click(screen.getByRole("checkbox", { name: /ppt suite/i }));
    expect(screen.getByTestId("purchase-total")).toHaveTextContent(formatCurrency(1200, "INR"));
  });

  it("allows selecting more than one plan at once and labels the primary CTA without commerce language (Finding 2)", async () => {
    mockModulesFetch();
    render(<PurchaseStub />);
    await waitFor(() => expect(screen.getByText("Traffic Light")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("checkbox", { name: /traffic light/i }));
    fireEvent.click(screen.getByRole("checkbox", { name: /ppt suite/i }));

    expect(
      screen.getByRole("button", { name: /activate 2 selected modules/i })
    ).toBeInTheDocument();
  });

  it("disables the primary CTA with nothing selected and offers a separate explicit Skip action (Finding 4)", async () => {
    mockModulesFetch();
    render(<PurchaseStub />);
    await waitFor(() => expect(screen.getByText("Traffic Light")).toBeInTheDocument());

    expect(screen.getByRole("button", { name: /activate.*selected modules/i })).toBeDisabled();
    expect(
      screen.getByRole("button", { name: /skip for now.*add modules later from billing/i })
    ).toBeEnabled();
  });

  it("gives each plan card an accessible name including its price and subtitle, and announces submit status via a live region (Finding 5)", async () => {
    mockModulesFetch();
    render(<PurchaseStub />);
    await waitFor(() => expect(screen.getByText("Traffic Light")).toBeInTheDocument());

    const checkbox = screen.getByRole("checkbox", { name: /traffic light/i });
    expect(checkbox.getAttribute("aria-labelledby")).toBeTruthy();
    expect(checkbox.getAttribute("aria-describedby")).toBeTruthy();

    fireEvent.click(checkbox);
    fireEvent.click(screen.getByRole("button", { name: /activate 1 selected module/i }));

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(/activating/i)
    );
    await waitFor(() =>
      expect(screen.getByText("Account activated")).toBeInTheDocument()
    );
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npx vitest run src/components/onboarding/PurchaseStub.test.tsx`
Expected: FAIL — current component fetches `/api/public/modules` with no
`chapterId`, has no cost total, no reassurance banner, no separate Skip button, and
no `aria-labelledby`/`aria-describedby`/live-region wiring.

- [ ] **Step 4: Redesign the component**

Replace the full contents of `src/components/onboarding/PurchaseStub.tsx`:

```tsx
"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2, CheckCircle2, PartyPopper, Check } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { formatCurrency } from "@/lib/utils";

interface ModuleRow {
  key: string;
  name: string;
  description: string | null;
  pricePerMemberPerTenure: number;
  currency: string;
  subFeatures: string[];
}

type Status = "idle" | "activating" | "done" | "error";

export function PurchaseStub() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const chapterId = searchParams.get("chapterId");

  const [modules, setModules] = useState<ModuleRow[]>([]);
  const [chapterSeatCeiling, setChapterSeatCeiling] = useState<number | null>(null);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [status, setStatus] = useState<Status>("idle");
  const [statusMessage, setStatusMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activatedModules, setActivatedModules] = useState<string[]>([]);
  const confirmationHeadingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const query = chapterId ? `?chapterId=${encodeURIComponent(chapterId)}` : "";
    fetch(`/api/public/modules${query}`)
      .then((res) => res.json())
      .then((body) => {
        setModules(body.data ?? []);
        setChapterSeatCeiling(body.chapterSeatCeiling ?? null);
      })
      .catch(() => setModules([]));
  }, [chapterId]);

  useEffect(() => {
    if (status === "done") {
      confirmationHeadingRef.current?.focus();
    }
  }, [status]);

  function toggleModule(key: string) {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  }

  async function handleActivate(overrideKeys?: string[]) {
    if (!chapterId) return;
    const moduleKeys = overrideKeys ?? Array.from(selectedKeys);
    setStatus("activating");
    setStatusMessage("Activating…");
    setErrorMessage(null);
    try {
      const response = await fetch("/api/public/signup/activate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chapterId, moduleKeys }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        setStatus("error");
        setStatusMessage("");
        setErrorMessage(body.error || "Something went wrong. Please try again.");
        return;
      }
      const body = await response.json();
      setActivatedModules(body.data?.subscribedModules ?? []);
      setStatus("done");
      setStatusMessage("Account activated");
    } catch {
      setStatus("error");
      setStatusMessage("");
      setErrorMessage("Something went wrong. Please try again.");
    }
  }

  if (!chapterId) {
    return (
      <Card className="mx-auto w-full max-w-lg">
        <CardHeader>
          <CardTitle className="text-2xl">We couldn&apos;t find your signup</CardTitle>
          <CardDescription>
            This link is missing some information. Please start the signup process again.
          </CardDescription>
        </CardHeader>
        <CardFooter>
          <Button asChild>
            <a href="/signup">Back to signup</a>
          </Button>
        </CardFooter>
      </Card>
    );
  }

  if (status === "done") {
    return (
      <Card className="mx-auto w-full max-w-lg">
        <CardHeader>
          <div className="flex items-center gap-2 text-status-success-text">
            <PartyPopper className="h-5 w-5" aria-hidden="true" />
            <CardTitle tabIndex={-1} ref={confirmationHeadingRef} className="text-2xl outline-none">
              Account activated
            </CardTitle>
          </div>
          <CardDescription>
            {activatedModules.length > 0
              ? `Your chapter is ready with ${activatedModules.length} module${
                  activatedModules.length === 1 ? "" : "s"
                } added. Log in with the email and password you just created.`
              : "Your chapter is ready. Log in with the email and password you just created."}
          </CardDescription>
        </CardHeader>
        <CardFooter>
          <Button onClick={() => router.push("/login")}>Go to login</Button>
        </CardFooter>
      </Card>
    );
  }

  const seatCount = chapterSeatCeiling ?? 0;
  const lineItems = modules
    .filter((m) => selectedKeys.has(m.key))
    .map((m) => ({
      key: m.key,
      name: m.name,
      cost: m.pricePerMemberPerTenure * seatCount,
    }));
  const grandTotal = lineItems.reduce((sum, item) => sum + item.cost, 0);

  return (
    <Card className="mx-auto w-full max-w-2xl">
      <CardHeader>
        <CardTitle className="text-2xl">Choose your plan</CardTitle>
        <CardDescription className="rounded-md border border-status-success-border bg-status-success px-3 py-2 font-medium text-status-success-text">
          Free right now — no card needed. You&apos;re just choosing which
          modules to switch on; billing starts later from the Billing page.
        </CardDescription>
      </CardHeader>

      {modules.length > 0 && (
        <CardContent>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Available plans
          </p>
          <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {modules.map((m) => {
              const checked = selectedKeys.has(m.key);
              const nameId = `module-${m.key}-name`;
              const featuresId = `module-${m.key}-features`;
              return (
                <label
                  key={m.key}
                  htmlFor={`module-${m.key}`}
                  className={`flex cursor-pointer flex-col gap-3 rounded-md border p-4 transition-colors duration-150 ${
                    checked
                      ? "border-primary bg-primary/5"
                      : "border-border hover:border-primary/40"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="flex items-center gap-2.5 font-semibold">
                      <Checkbox
                        id={`module-${m.key}`}
                        checked={checked}
                        onCheckedChange={() => toggleModule(m.key)}
                        aria-labelledby={nameId}
                        aria-describedby={featuresId}
                      />
                      <span id={nameId}>
                        {m.name}
                        {" — "}
                        {formatCurrency(m.pricePerMemberPerTenure, m.currency)} / member / 6 mo
                      </span>
                    </span>
                    {checked && (
                      <Check
                        className="h-4 w-4 shrink-0 text-primary"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                  {m.description && (
                    <p className="text-sm text-muted-foreground">{m.description}</p>
                  )}
                  <ul id={featuresId} className="space-y-1 text-sm text-muted-foreground">
                    {m.subFeatures.map((feature) => (
                      <li key={feature}>{feature}</li>
                    ))}
                  </ul>
                </label>
              );
            })}
          </div>
        </CardContent>
      )}

      {modules.length > 0 && (
        <CardContent className="sticky bottom-0 space-y-2 border-t border-border bg-card pt-4">
          <p className="text-xs text-muted-foreground">
            {chapterSeatCeiling !== null
              ? `Estimated at ${chapterSeatCeiling} members`
              : "Member count not yet known — total shown per module"}
          </p>
          {lineItems.map((item) => (
            <div key={item.key} className="flex items-center justify-between text-sm">
              <span>{item.name}</span>
              <span style={{ fontFamily: "var(--font-mono)" }}>
                {formatCurrency(item.cost, "INR")}
              </span>
            </div>
          ))}
          <div className="flex items-center justify-between border-t border-border pt-2 font-semibold">
            <span>Total</span>
            <span data-testid="purchase-total" style={{ fontFamily: "var(--font-mono)" }}>
              {formatCurrency(grandTotal, "INR")}
            </span>
          </div>
        </CardContent>
      )}

      <CardContent className="space-y-3">
        {errorMessage && (
          <p role="alert" className="text-sm text-destructive">
            {errorMessage}
          </p>
        )}
        <div role="status" aria-live="polite" className="sr-only">
          {statusMessage}
        </div>
      </CardContent>

      <CardFooter className="flex flex-col gap-2 sm:flex-row">
        <Button
          onClick={() => handleActivate()}
          disabled={status === "activating" || selectedKeys.size === 0}
          aria-busy={status === "activating"}
        >
          {status === "activating" ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="mr-2 h-4 w-4" aria-hidden="true" />
          )}
          {selectedKeys.size > 0
            ? `Activate ${selectedKeys.size} selected module${selectedKeys.size === 1 ? "" : "s"}`
            : "Activate selected modules"}
        </Button>
        <Button
          variant="ghost"
          onClick={() => handleActivate([])}
          disabled={status === "activating"}
        >
          Skip for now — I&apos;ll explore first, add modules later from Billing
        </Button>
      </CardFooter>
    </Card>
  );
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run src/components/onboarding/PurchaseStub.test.tsx`
Expected: PASS (6/6)

- [ ] **Step 6: Commit**

```bash
git add src/components/onboarding/PurchaseStub.tsx src/components/onboarding/PurchaseStub.test.tsx prisma/seed-modules.ts
git commit -m "feat(onboarding): redesign purchase page as accessible plan cards with live cost total

Folds in the UX Council Gate 1 findings: live per-member cost total, promoted
no-payment banner, plain-language subtitles, explicit Skip action separate from
the primary CTA, and full aria-labelledby/describedby + live-region wiring."
```

---

## Task 9: Welcome page — wire ModuleShowcase to live data

**Files:**
- Modify: `src/components/welcome/ModuleShowcase.tsx`
- Test: `src/components/welcome/ModuleShowcase.test.tsx`

**Interfaces:**
- Consumes: `prisma.module.findMany` (same query shape as Task 7's public API route)
  — queries Prisma directly since this is a server component, rather than making an
  HTTP round-trip to its own app.
- Produces: `ModuleShowcase()` — becomes an `async` server component, same no-props
  signature, same `id="modules"` section anchor. Also renders each module's plain
  -language `description` (seeded in Task 8, Step 1) as a subtitle — UX Council Gate
  1 finding 3 applies to this surface too, since it shows the same plan copy as the
  purchase page.

- [ ] **Step 1: Update the failing test**

Replace the full contents of `src/components/welcome/ModuleShowcase.test.tsx` (the
existing tests assumed a hardcoded array; this component now needs its Prisma call
mocked):

```tsx
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    module: {
      findMany: vi.fn().mockResolvedValue([
        {
          key: "traffic-lights",
          name: "Traffic Light",
          description: "Weekly red/amber/green performance scoring for every member.",
          pricePerMemberPerTenure: { toNumber: () => 20 },
          subFeatures: [{ name: "Evolution" }, { name: "Scoring System" }, { name: "Members" }],
        },
        {
          key: "ppt",
          name: "PPT Suite",
          description: "Builds the weekly meeting slide deck — seating, profiles, and layouts included.",
          pricePerMemberPerTenure: { toNumber: () => 30 },
          subFeatures: [{ name: "Seating Arrangement" }, { name: "Layouts" }],
        },
      ]),
    },
  },
}));

import { ModuleShowcase } from "./ModuleShowcase";

describe("ModuleShowcase", () => {
  it("renders modules, their plain-language subtitle, and sub-features fetched live from the database", async () => {
    const ui = await ModuleShowcase();
    render(ui);

    expect(screen.getByText("Traffic Light")).toBeInTheDocument();
    expect(screen.getByText("₹20.00")).toBeInTheDocument();
    expect(screen.getByText("Evolution")).toBeInTheDocument();
    expect(
      screen.getByText("Weekly red/amber/green performance scoring for every member.")
    ).toBeInTheDocument();

    expect(screen.getByText("PPT Suite")).toBeInTheDocument();
    expect(screen.getByText("Seating Arrangement")).toBeInTheDocument();
  });
});
```

(Async server components can't be rendered directly by `@testing-library/react`'s
`render()` — the fix is to `await` the component function first to get its returned
element tree, then render that. This is the standard pattern for testing Next.js
async server components with Vitest.)

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/components/welcome/ModuleShowcase.test.tsx`
Expected: FAIL — `ModuleShowcase` is not currently `async` and doesn't call
`prisma.module.findMany`.

- [ ] **Step 3: Convert the component to fetch live data**

Replace the full contents of `src/components/welcome/ModuleShowcase.tsx`:

```tsx
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { formatCurrency } from "@/lib/utils";
import { prisma } from "@/lib/prisma";
import { BarChart3, Presentation, ClipboardList, type LucideIcon } from "lucide-react";

const ICONS: Record<string, LucideIcon> = {
  "traffic-lights": BarChart3,
  ppt: Presentation,
  reports: ClipboardList,
};

export async function ModuleShowcase() {
  const modules = await prisma.module.findMany({
    where: { status: "ACTIVE" },
    orderBy: { displayOrder: "asc" },
    select: {
      key: true,
      name: true,
      description: true,
      pricePerMemberPerTenure: true,
      subFeatures: {
        where: { isActive: true },
        orderBy: { displayOrder: "asc" },
        select: { name: true },
      },
    },
  });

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
          {modules.map((module) => {
            const price = Number(module.pricePerMemberPerTenure);
            const Icon = ICONS[module.key] ?? BarChart3;
            return (
              <Card
                key={module.key}
                className="flex h-full flex-col transition-all duration-150 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md"
              >
                <CardHeader>
                  <div className="flex items-start justify-between">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-muted">
                      <Icon className="h-5 w-5 text-primary" aria-hidden="true" />
                    </div>
                    {price === 0 && (
                      <span className="rounded-full bg-traffic-green-surface px-2.5 py-1 text-[11px] font-semibold text-traffic-green-surface-text">
                        Free
                      </span>
                    )}
                  </div>
                  <CardTitle className="mt-4">{module.name}</CardTitle>
                </CardHeader>
                <CardContent className="flex flex-1 flex-col gap-4 pt-0">
                  {module.description && (
                    <p className="text-sm text-muted-foreground">{module.description}</p>
                  )}
                  <ul className="space-y-1.5 text-sm text-muted-foreground">
                    {module.subFeatures.map((feature) => (
                      <li key={feature.name}>{feature.name}</li>
                    ))}
                  </ul>
                  <div className="mt-auto flex items-baseline gap-1.5 pt-2">
                    {price === 0 ? (
                      <span className="text-sm text-muted-foreground">
                        Included with every chapter
                      </span>
                    ) : (
                      <>
                        <span
                          style={{ fontFamily: "var(--font-mono)" }}
                          className="text-2xl font-semibold"
                        >
                          {formatCurrency(price, "INR")}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          / member / 6 mo
                        </span>
                      </>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>
    </section>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/components/welcome/ModuleShowcase.test.tsx`
Expected: PASS (1/1)

- [ ] **Step 5: Update the consuming page**

`src/app/welcome/page.tsx` already renders `<ModuleShowcase />` with no props and
`WelcomePage` itself is not `async` — but since `ModuleShowcase` is now an async
server component, this works unmodified in Next.js's App Router (async server
components can be rendered as children of non-async ones). No change needed to
`src/app/welcome/page.tsx` itself. Confirm this by running the existing whole-page
test:

Run: `npx vitest run src/app/welcome/page.test.tsx`
Expected: PASS (may need the same Prisma mock added if this test renders the full
tree — if it fails with "cannot find module `@/lib/prisma`" or similar, add the same
`vi.mock("@/lib/prisma", ...)` block from Step 1 to the top of
`src/app/welcome/page.test.tsx`, adjusted to return both Traffic Light and PPT Suite
so the existing assertions in that file keep passing).

- [ ] **Step 6: Commit**

```bash
git add src/components/welcome/ModuleShowcase.tsx src/components/welcome/ModuleShowcase.test.tsx src/app/welcome/page.test.tsx
git commit -m "feat(welcome): wire ModuleShowcase to live plan data from the database"
```

---

## Task 10: Full verification pass

**Files:** none (verification only)

- [ ] **Step 1: Run the entire unit test suite**

Run: `npm run test:unit`
Expected: All tests pass. Any failures on tests hitting a real database via Prisma
with a `DATABASE_URL` connection error (not an assertion failure) are the known
pre-existing environmental limitation in worktrees — confirm they're not new
assertion-level failures before treating them as acceptable.

- [ ] **Step 2: Type-check**

Run: `npx tsc --noEmit`
Expected: No errors.

- [ ] **Step 3: Lint**

Run: `npm run lint`
Expected: No errors.

- [ ] **Step 4: Manual grep sweep for the deleted checkbox-list markup**

Run: `grep -n "Available add-ons" src/components/onboarding/PurchaseStub.tsx`
Expected: No output — confirms the old label was fully replaced by "Available
plans" in Task 8.

- [ ] **Step 5: Start the dev server and manually verify**

Run: `npm run dev` (background, pick a free port if 3000 is in use), then:
- Visit `/welcome` — confirm the Module Showcase still shows Traffic Light and PPT
  Suite with correct prices and sub-features (now server-rendered from the
  database instead of a hardcoded array).
- Log in as a super admin and visit `/admin/plan-management` — confirm the plan
  list renders, editing a price persists after refresh, adding/removing a
  sub-feature persists after refresh, and the nav shows "Plan Management" under
  Administration.
- Visit `/onboarding/purchase?chapterId=<a real inactive chapter id>` — confirm
  Traffic Light and PPT Suite render as cards with sub-feature bullets, multiple
  cards can be checked at once, and "Activate & subscribe to N modules" updates
  correctly.

- [ ] **Step 6: Final commit if any cleanup was needed**

If steps 1-5 required any fixes, commit them:
```bash
git add -A
git commit -m "fix: address verification findings from plan management work"
```

(If nothing needed fixing, skip this step — don't create an empty commit.)
