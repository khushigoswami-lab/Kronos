# Seating Page — Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.
> **Prerequisite:** Read [AGENT_EXECUTION_GUIDE.md](../AGENT_EXECUTION_GUIDE.md) first — environment, worktree, pre-commit gates, MR flow, deploy watching, memory updates. This plan only covers what's specific to the seating feature.

**Goal:** Replace the manual CSV/Excel upload flow with a UI-driven `/seating` page that lets the chapter admin draft, randomize, lock, swap, and publish the monthly Kronos seating order. PPT generation (Weekly Presentation + Referrals & Testimonials slides) reads the published order each meeting and applies the per-meeting C-shape layout. Decisions captured during brainstorming 2026-04-24.

**Architecture:** Three concerns are decoupled by design:
1. **Seating Order** (the WHO): draft → published lifecycle, monthly cadence. One published order is "current"; PPT reads it. Drafts are working copies.
2. **Layout** (the SHAPE): per-meeting input — head-table count, inner-per-side, middle-per-side, outer-per-side. Mirrored L/R, free-form numbers. NOT stored long-term; defaults remembered per chapter.
3. **Per-meeting Showrunner**: a weekly tag on whichever LT member is playing the PPT this week. Doesn't change seating; surfaces in the venue bar + PPT footer.

**Tech stack:** Prisma 5 + Postgres, Next.js 16 App Router + React 19, Tailwind 4 + shadcn/ui, `@dnd-kit/core` (already in deps) for drag-drop, Python Flask `ppt-service` for slide rendering.

**Design reference:** [`docs/design/2026-04-24-seating-page-mockup.html`](../design/2026-04-24-seating-page-mockup.html) — open in browser. Minor UI iteration expected during implementation per Sasha 2026-04-24.

---

## Locked-in design decisions

| Concern | Decision |
|---------|----------|
| Lifecycle | **Draft → Published.** One published order per chapter at a time. Editing creates/updates a draft; explicit Publish promotes to published. |
| Cadence | Monthly (typical). Re-publishing is allowed any time — the most-recent published is current. |
| Layout | C-shape with **head table (LT) + 2 mirrored sides × N rings (inner / optional middle / outer)**. Per-meeting input. Not saved as templates. |
| Layout symmetry | Left and right ALWAYS mirror — same seat count per ring on each side. Middle ring optional (set to 0 to omit). |
| LT placement | Always at the head (closed end of C). 3 fixed positions. Cannot be repositioned by the layout config. |
| Showrunner | Weekly tag on one of the LT members. NOT a seat assignment; just metadata for "who's playing the PPT today." |
| Person-lock | Specific member pinned to a specific seat number. Survives randomization. |
| Role-lock | Seat bound to a `RoleDefinition` (e.g. Membership Committee, Visitor Host, LT). Renders the current holder of that role. Multi-holder roles get N adjacent seats. |
| Visitor anchors | User clicks specific seats to mark/unmark as visitor. Visitor count per meeting is a separate runtime input. **Visitors are EXCLUDED from Weekly Presentation + R&T slides.** |
| Avoidance pairs | List of `(memberA, memberB)` exclusions per chapter. Randomize retries until no avoidance pair is adjacent. |
| Seat numbering | Continuous BNI convention: head 1/2/3, then odd-left + even-right inner aisles low-to-high (5, 7, ... vs 4, 6, ...), then outer wall continuation. Stable across layouts. |
| Re-randomize | Creates a new draft (does NOT overwrite published). |
| Start-from-previous-month | "Apply previous month" copies the currently-published order into the draft. |
| Mobile | View-only chart + visitor count adjustment. Full editing is desktop-only. |
| Permissions | Single admin for v1; deferred to a follow-up MR. |

## Scope boundaries

- ✅ The data model, API, UI page, randomize algorithm with constraints, role-locking via existing `RoleDefinition`, person-locking, visitor anchors, avoidance pairs, draft/publish lifecycle, drag-and-drop swap, "apply previous month", PPT integration changes.
- ✅ Migrate the existing `SeatingArrangement` data into the new `SeatingOrder` so nothing is lost.
- ❌ History view + diff (deferred to follow-up MR).
- ❌ Calendar awareness / "seating is N weeks stale" warning at PPT-gen time (deferred).
- ❌ Mobile editing (read-only chart only — full edit is desktop).
- ❌ Smart constraints beyond avoidance pairs ("no same neighbor as last month", "alternate categories") — deferred.
- ❌ Conflict warnings UI (member in 2 seats, etc.) — defer to v2 once basic flow works.
- ❌ Print-friendly view + PDF export — deferred.
- ❌ Granular permissions / approval workflow — deferred.

## Phases at a glance — 5 sequential MRs

| # | Phase | Surface | Scope |
|---|-------|---------|-------|
| 1 | Data model + migration | DB | New tables, migrate existing seating data, retire old table |
| 2 | Core API | Server | CRUD for SeatingOrder, publish, avoidance pairs, randomize |
| 3 | UI — page + chart | Frontend | `/seating` route, C-shape rendering, side panel, basic interactions |
| 4 | UI — smart features | Frontend | Drag-drop swap, role/person lock UI, avoidance pair manager, randomize |
| 5 | PPT integration | Server + Python | Update Weekly + R&T generators to read new model, exclude visitors, apply layout |

Each phase is one MR. **Sequential** — Phase 2 depends on Phase 1, etc. Dispatch each phase to a fresh subagent in a new session per [AGENT_EXECUTION_GUIDE §2a](../AGENT_EXECUTION_GUIDE.md#2a-required-execution-skills-the-full-stack). For Phases 3 + 4 (UI), the subagent MUST also invoke `frontend-design:frontend-design` and `ui-ux-pro-max` per the standing rule.

---

# Phase 1 — Data model + migration

**MR title:** `feat(db): seating order tables + migrate from legacy SeatingArrangement`

### Task 0: Worktree + branch setup

Per [AGENT_EXECUTION_GUIDE §2](../AGENT_EXECUTION_GUIDE.md#2-starting-a-plan-worktree-setup), worktree `.worktrees/seating-data-model/`, branch `feat/seating-data-model`:

```bash
git worktree add .worktrees/seating-data-model -b feat/seating-data-model
cd .worktrees/seating-data-model
npm ci
docker compose up -d db
```

Backend-only phase — skip frontend skills. Use `superpowers:test-driven-development` + `superpowers:verification-before-completion`.

---

### Task 1.1: Add new Prisma models

**Files:**
- Modify: [`prisma/schema.prisma`](../../prisma/schema.prisma) — append new models near the existing `SeatingArrangement` (line ~614)

**Step 1: Add new enums + models**

Insert after the existing `SeatingArrangement` block (which stays for the migration window). Use Prisma 5 syntax matching the rest of the file.

```prisma
enum SeatingOrderStatus {
  DRAFT
  PUBLISHED
}

enum SeatAssignmentType {
  PERSON_LOCKED   // memberId pinned to this exact seat
  ROLE_LOCKED     // roleDefinitionId — member resolved at render time
  FREE            // came from randomization or "apply previous month"
  EMPTY           // no member, no role
}

// One row per draft + one row per most-recent published per chapter.
// Older published orders are retained for history (status stays PUBLISHED, but only one row has the latest publishedAt).
model SeatingOrder {
  id          String              @id @default(uuid())
  chapterId   String
  chapter     Chapter             @relation(fields: [chapterId], references: [id], onDelete: Cascade)
  status      SeatingOrderStatus
  monthLabel  String?             // human label, e.g. "May 2026" — optional
  publishedAt DateTime?
  publishedBy String?             // userId — single admin for v1
  createdAt   DateTime            @default(now())
  updatedAt   DateTime            @updatedAt

  assignments SeatingAssignment[]

  @@index([chapterId, status, publishedAt])
}

model SeatingAssignment {
  id               String              @id @default(uuid())
  orderId          String
  order            SeatingOrder        @relation(fields: [orderId], references: [id], onDelete: Cascade)
  seatNumber       Int                 // 1, 2, 3 = head; 4+ following BNI numbering convention
  assignmentType   SeatAssignmentType
  memberId         String?
  member           Member?             @relation(fields: [memberId], references: [id], onDelete: SetNull)
  roleDefinitionId String?
  roleDefinition   RoleDefinition?     @relation(fields: [roleDefinitionId], references: [id], onDelete: SetNull)
  isVisitorAnchor  Boolean             @default(false)

  @@unique([orderId, seatNumber])
  @@index([orderId, seatNumber])
}

model SeatingAvoidancePair {
  id         String   @id @default(uuid())
  chapterId  String
  chapter    Chapter  @relation(fields: [chapterId], references: [id], onDelete: Cascade)
  memberAId  String
  memberA    Member   @relation("SeatingAvoidanceA", fields: [memberAId], references: [id], onDelete: Cascade)
  memberBId  String
  memberB    Member   @relation("SeatingAvoidanceB", fields: [memberBId], references: [id], onDelete: Cascade)
  reason     String?  // optional note for the admin
  createdAt  DateTime @default(now())

  @@unique([chapterId, memberAId, memberBId])
  @@index([chapterId])
}

model SeatingLayoutDefaults {
  id              String   @id @default(uuid())
  chapterId       String   @unique
  chapter         Chapter  @relation(fields: [chapterId], references: [id], onDelete: Cascade)
  ltSeats         Int      @default(3)
  innerPerSide    Int      @default(26)
  middlePerSide   Int      @default(0)
  outerPerSide    Int      @default(27)
  showrunnerMemberId String? // who's the rotating Showrunner this period
  showrunnerMember   Member? @relation("SeatingShowrunner", fields: [showrunnerMemberId], references: [id], onDelete: SetNull)
  updatedAt       DateTime @updatedAt
}
```

**Step 2: Add reverse relations on existing models**

Edit `Member` model (around line 175-200) to add the back-references:

```prisma
model Member {
  // ... existing fields ...
  seatingAssignments      SeatingAssignment[]
  seatingAvoidanceA       SeatingAvoidancePair[] @relation("SeatingAvoidanceA")
  seatingAvoidanceB       SeatingAvoidancePair[] @relation("SeatingAvoidanceB")
  seatingShowrunnerOf     SeatingLayoutDefaults[] @relation("SeatingShowrunner")
}
```

Edit `Chapter` model to add:

```prisma
model Chapter {
  // ... existing fields ...
  seatingOrders         SeatingOrder[]
  seatingAvoidancePairs SeatingAvoidancePair[]
  seatingLayoutDefaults SeatingLayoutDefaults?
}
```

Edit `RoleDefinition` model to add:

```prisma
model RoleDefinition {
  // ... existing fields ...
  seatingAssignments SeatingAssignment[]
}
```

**Step 3: Validate the schema**

```bash
npx prisma validate
npx prisma format
```

Expected: PASS, file reformatted.

**Step 4: Commit (no migration generated yet)**

```bash
git add prisma/schema.prisma
git commit -m "$(cat <<'EOF'
feat(db): add seating order + assignment + avoidance + layout defaults models

Prepares for the UI-driven seating page. Schema only — migration generated
in next commit. Old SeatingArrangement table is left in place for the
migration window and removed in a later commit once data is migrated.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

### Task 1.2: Generate the additive migration

**Files:**
- Create: `prisma/migrations/20260424_seating_order/migration.sql`

**Step 1: Generate migration (create-only first to inspect)**

```bash
npx prisma migrate dev --name seating_order --create-only
```

**Step 2: Inspect SQL**

The generated SQL should:
- Create 4 new tables: `SeatingOrder`, `SeatingAssignment`, `SeatingAvoidancePair`, `SeatingLayoutDefaults`
- Create 2 new enums: `SeatingOrderStatus`, `SeatAssignmentType`
- Create indexes per the `@@index` directives
- NOT touch the existing `SeatingArrangement` table

**Step 3: Rename the migration folder to match repo convention**

If Prisma generated `20260424<HHMMSS>_seating_order/`, rename to `20260424_seating_order/` per the convention used by other migrations.

**Step 4: Apply locally**

```bash
npx prisma migrate dev
```

**Step 5: Verify in psql**

```bash
docker compose exec db psql -U bni_user -d bni_tlr -c '\dt "Seating*"'
# Expect: 5 tables — old SeatingArrangement + 4 new ones.
```

**Step 6: Commit**

```bash
git add prisma/migrations/
git commit -m "$(cat <<'EOF'
feat(db): migration for seating order tables (additive — old table intact)

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

### Task 1.3: Data migration — copy SeatingArrangement → SeatingOrder

**Files:**
- Create: `scripts/migrate-seating-data.ts` — one-shot script

**Step 1: Write the migration script**

```typescript
// scripts/migrate-seating-data.ts
//
// Copies the existing flat SeatingArrangement rows into a single
// PUBLISHED SeatingOrder + SeatingAssignment rows per chapter.
// Idempotent: skips if a PUBLISHED order already exists for the chapter.
//
// Run once, post-migration: `npx ts-node scripts/migrate-seating-data.ts`

import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const chapters = await prisma.chapter.findMany({ select: { id: true, name: true } });

  for (const chapter of chapters) {
    const existing = await prisma.seatingOrder.findFirst({
      where: { chapterId: chapter.id, status: "PUBLISHED" },
    });
    if (existing) {
      console.log(`[skip] ${chapter.name}: already has a published SeatingOrder`);
      continue;
    }

    const oldSeats = await prisma.seatingArrangement.findMany({
      where: { chapterId: chapter.id },
      orderBy: { seat: "asc" },
    });
    if (oldSeats.length === 0) {
      console.log(`[skip] ${chapter.name}: no legacy SeatingArrangement rows`);
      continue;
    }

    // Match memberName to Member via existing normalize logic
    const members = await prisma.member.findMany({
      where: { chapterId: chapter.id },
      select: { id: true, firstName: true, lastName: true },
    });
    const normalize = (s: string) => s.trim().replace(/\./g, " ").replace(/\s+/g, " ").toLowerCase();
    const nameMap = new Map(members.map(m => [normalize(`${m.firstName} ${m.lastName}`), m.id]));

    const order = await prisma.seatingOrder.create({
      data: {
        chapterId: chapter.id,
        status: "PUBLISHED",
        monthLabel: "Migrated from CSV",
        publishedAt: new Date(),
      },
    });

    let matched = 0, unmatched = 0;
    for (const row of oldSeats) {
      const memberId = nameMap.get(normalize(row.memberName));
      await prisma.seatingAssignment.create({
        data: {
          orderId: order.id,
          seatNumber: row.seat,
          assignmentType: memberId ? "FREE" : "EMPTY",
          memberId: memberId ?? null,
          isVisitorAnchor: row.memberName.toLowerCase().includes("visitor"),
        },
      });
      memberId ? matched++ : unmatched++;
    }
    console.log(`[ok] ${chapter.name}: ${matched} matched, ${unmatched} unmatched (kept as EMPTY/visitor)`);
  }

  // Initialize SeatingLayoutDefaults per chapter if missing
  for (const chapter of chapters) {
    await prisma.seatingLayoutDefaults.upsert({
      where: { chapterId: chapter.id },
      create: { chapterId: chapter.id },
      update: {},
    });
  }
}

main()
  .catch(e => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
```

**Step 2: Add npm script**

In `package.json` under `scripts`:

```json
"migrate-seating-data": "ts-node -O \"{\\\"module\\\":\\\"commonjs\\\"}\" scripts/migrate-seating-data.ts"
```

**Step 3: Run locally**

```bash
npm run migrate-seating-data
# Expect: per-chapter line "[ok] Kronos: N matched, M unmatched"
```

**Step 4: Verify**

```bash
docker compose exec db psql -U bni_user -d bni_tlr -c \
  'SELECT s.id, s.status, s."monthLabel", count(a.*) AS seats
   FROM "SeatingOrder" s LEFT JOIN "SeatingAssignment" a ON a."orderId" = s.id
   GROUP BY s.id;'
# Expect: one row per chapter, status PUBLISHED, seats matching old SeatingArrangement count.
```

**Step 5: Commit**

```bash
git add scripts/migrate-seating-data.ts package.json
git commit -m "$(cat <<'EOF'
feat(scripts): one-shot migration from legacy SeatingArrangement to SeatingOrder

Idempotent — safe to re-run. Initializes SeatingLayoutDefaults per chapter.
Members matched by normalized name; unmatched seats become EMPTY (or visitor anchor if name contains "visitor").

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

### Task 1.4: Vitest unit tests for the data model invariants

**Files:**
- Create: `tests/unit/seating-data-model.test.ts`

**Step 1: Write tests**

Cover:
- Cannot create two PUBLISHED orders that overlap by `publishedAt` (Application-level rule, since DB doesn't enforce. Document this expectation as a test that the create flow respects.)
- `@@unique([orderId, seatNumber])` prevents duplicate seat numbers in one order
- Avoidance pair uniqueness is symmetric-aware (insert (A, B) then (B, A) — second should fail at the application level even though DB allows; use a normalize-then-insert helper)
- Cascade delete: deleting a SeatingOrder cascades to its assignments

**Step 2: Run tests**

```bash
npm run test:unit -- seating-data-model
```

Expected: all pass.

**Step 3: Commit**

```bash
git add tests/unit/seating-data-model.test.ts
git commit -m "test(seating): unit tests for data model invariants

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

### Task 1.5: Phase 1 MR

Pre-commit gate per [AGENT_EXECUTION_GUIDE §3](../AGENT_EXECUTION_GUIDE.md#3-per-task-pre-commit-gate): `npm run lint && npx tsc --noEmit && npm run test:unit && npm run build`.

MR per [AGENT_EXECUTION_GUIDE §4](../AGENT_EXECUTION_GUIDE.md#4-mr-creation). MR body:

```markdown
## Why
Phase 1 of the seating-page rollout. Adds the data model that Phase 2 (API) and beyond will consume. Old `SeatingArrangement` table preserved + data migrated.

## What
- 4 new Prisma models: SeatingOrder, SeatingAssignment, SeatingAvoidancePair, SeatingLayoutDefaults
- 2 new enums: SeatingOrderStatus, SeatAssignmentType
- One additive migration (no destructive changes)
- One-shot script `npm run migrate-seating-data` to copy legacy data
- Unit tests for invariants

## Verification
- [x] `npx prisma validate` passes
- [x] Migration applies cleanly to local DB
- [x] `npm run migrate-seating-data` populates SeatingOrder rows from legacy data
- [x] Unit tests pass
- [ ] CI green
- [ ] On post-deploy, run the migration script on prod (manual step):
  `ssh bni@192.168.2.25 && cd ~/bni-tlr && docker compose exec app npm run migrate-seating-data`
```

**Post-merge step (manual on prod):**

After deploy lands, SSH to prod and run the data migration once:

```bash
ssh bni@192.168.2.25
cd ~/bni-tlr
docker compose exec app npm run migrate-seating-data
# Confirm: line "[ok] Kronos: N matched, M unmatched"
```

The script is idempotent so re-running is safe.

---

# Phase 2 — Core API

**MR title:** `feat(api): seating order CRUD + publish + randomize endpoints`

### Task 0: Worktree

Branch `feat/seating-api`, worktree `.worktrees/seating-api/`. Backend-only.

---

### Task 2.1: GET / POST / PUT for SeatingOrder draft

**Files:**
- Create: `src/app/api/chapters/[chapterId]/seating/route.ts`
- Create: `src/app/api/chapters/[chapterId]/seating/[orderId]/route.ts`
- Create: `src/lib/validations/seating.ts` — zod schemas

**Endpoints:**

| Method | Path | Purpose |
|--------|------|---------|
| `GET /api/chapters/:id/seating` | List orders for a chapter | Returns latest published + current draft |
| `GET /api/chapters/:id/seating/:orderId` | Get one order with assignments | Includes resolved members + roles |
| `POST /api/chapters/:id/seating` | Create new draft | Optionally seed from `?from=published` (apply previous) |
| `PUT /api/chapters/:id/seating/:orderId` | Update draft | Replace assignments wholesale (simpler than per-seat) |
| `DELETE /api/chapters/:id/seating/:orderId` | Delete draft | Only DRAFT status; PUBLISHED is protected |

**Step 1: Define zod schemas**

```typescript
// src/lib/validations/seating.ts
import { z } from "zod";

export const seatAssignmentSchema = z.object({
  seatNumber: z.number().int().min(1),
  assignmentType: z.enum(["PERSON_LOCKED", "ROLE_LOCKED", "FREE", "EMPTY"]),
  memberId: z.string().uuid().nullable().optional(),
  roleDefinitionId: z.string().uuid().nullable().optional(),
  isVisitorAnchor: z.boolean().default(false),
});

export const seatingOrderUpdateSchema = z.object({
  monthLabel: z.string().max(40).nullable().optional(),
  assignments: z.array(seatAssignmentSchema),
});

export type SeatAssignmentInput = z.infer<typeof seatAssignmentSchema>;
```

**Step 2: Implement the routes**

Standard Next.js App Router patterns matching the existing `src/app/api/chapters/[chapterId]/members/route.ts` style. Key behaviours:
- `POST` with `?from=published` reads current published assignments and copies them into the new draft
- `PUT` replaces all assignments atomically in a transaction (delete all + create all)
- `DELETE` checks `status === DRAFT` first, 403s otherwise

**Step 3: Tests for each endpoint**

Create `src/app/api/chapters/[chapterId]/seating/__tests__/route.test.ts`. Cover:
- POST with empty body → creates empty DRAFT
- POST with `from=published` → draft has same assignments as current published
- PUT replaces assignments (verify count after = count in input)
- DELETE on PUBLISHED returns 403
- GET returns the right structure

**Step 4: Run + commit**

```bash
npm run lint && npx tsc --noEmit && npm run test:unit
git add src/app/api/chapters/ src/lib/validations/seating.ts
git commit -m "feat(api): seating draft CRUD endpoints

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>"
```

---

### Task 2.2: Publish + unpublish endpoint

**Files:**
- Create: `src/app/api/chapters/[chapterId]/seating/[orderId]/publish/route.ts`

**Logic:**

POST `/publish`:
1. Find the order by ID
2. Confirm `status === DRAFT`
3. In a transaction:
   - Set this order's `status = PUBLISHED, publishedAt = now()`
   - (Older PUBLISHED rows for this chapter remain — they're history)
4. Return the updated order

There's no "unpublish" — once published, that's the historical record. Re-randomizing is a fresh DRAFT → PUBLISH cycle.

**Step 1: Implement + test**

```typescript
// src/app/api/chapters/[chapterId]/seating/[orderId]/publish/route.ts
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function POST(
  _req: NextRequest,
  { params }: { params: { chapterId: string; orderId: string } }
) {
  const { orderId, chapterId } = params;
  const order = await prisma.seatingOrder.findUnique({ where: { id: orderId } });
  if (!order || order.chapterId !== chapterId) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  if (order.status !== "DRAFT") {
    return NextResponse.json({ error: "Only DRAFT orders can be published" }, { status: 400 });
  }
  const published = await prisma.seatingOrder.update({
    where: { id: orderId },
    data: { status: "PUBLISHED", publishedAt: new Date() },
  });
  return NextResponse.json(published);
}
```

Tests cover: happy path, draft already published rejected, wrong chapter rejected.

**Step 2: Commit.**

---

### Task 2.3: Avoidance pairs CRUD

**Files:**
- Create: `src/app/api/chapters/[chapterId]/avoidance-pairs/route.ts`
- Create: `src/app/api/chapters/[chapterId]/avoidance-pairs/[pairId]/route.ts`

GET (list), POST (create with normalization), DELETE (remove). Pair normalization: always store with `memberAId < memberBId` lexicographically — guarantees uniqueness regardless of insertion order.

Test: insert (B, A) twice → second is rejected as duplicate (the storage normalizes to (A, B)).

---

### Task 2.4: Randomize algorithm + endpoint

**Files:**
- Create: `src/lib/seating/randomize.ts` — pure algorithm, testable in isolation
- Create: `src/app/api/chapters/[chapterId]/seating/[orderId]/randomize/route.ts`

**Algorithm:**

```
inputs:
  - assignments: current draft assignments (with locks preserved)
  - members: list of active members in this chapter
  - avoidancePairs: list of (A, B) pairs that must not be adjacent
  - layoutAdjacency: function(seatN, seatM) -> bool — is seat N adjacent to seat M in the C-shape?

steps:
  1. Identify FREE seats (not LOCKED, not ROLE_LOCKED, not EMPTY-visitor)
  2. Identify members already on LOCKED/ROLE_LOCKED seats
  3. Pool of "free" members = active members - locked members
  4. Shuffle the free pool
  5. Assign shuffled members to FREE seats in order
  6. Check adjacency: for each avoidance pair, check if any pair is adjacent
  7. If violation: pick one of the violating pair, swap with a random non-violating free member, re-check
  8. Cap at 100 retries; if still violating, throw "Cannot satisfy constraints" (caller gets a friendly error)
  9. Return new assignments
```

Adjacency in the C-shape: seat N is adjacent to N-1 and N+1 in the same column, plus the cell across the aisle if applicable. For v1, treat "adjacent" = consecutive seat numbers in the same physical column. (Stricter cross-aisle adjacency is deferred.)

**Endpoint:** `POST /api/chapters/:id/seating/:orderId/randomize`

Body: optionally `{ "preserveLocked": true }` (default true).

Returns: updated draft with new assignments.

**Step 1: Implement the pure function with extensive unit tests**

Tests cover:
- All FREE → assigned with no avoidance pairs (trivial)
- One avoidance pair, FREE seats include both → result has them non-adjacent
- All seats LOCKED → no-op
- More avoidance pairs than satisfiable → throws after retries

**Step 2: Implement the route**

Loads draft, calls `randomize()`, persists via the same PUT path. Returns the updated draft.

**Step 3: Commit.**

---

### Task 2.5: Layout defaults endpoint

**Files:**
- Create: `src/app/api/chapters/[chapterId]/seating/layout-defaults/route.ts`

GET (read), PUT (update). Stores the per-chapter defaults that the UI panel pre-fills with each meeting.

---

### Task 2.6: Phase 2 MR

Same pattern as Phase 1 close-out. MR body summarizes the 5 endpoint groups.

Pre-commit gate, push, MR, watch deploy. Smoke-test post-deploy with a curl against the new endpoints (no UI yet — just confirm they respond):

```bash
curl -s -H "Cookie: <session-cookie>" https://kronos.letsdoitsmartly.com/api/chapters/<chapterId>/seating | jq
```

---

# Phase 3 — UI page + chart (basic)

**MR title:** `feat(seating): /seating page with C-shape chart + side panel`

### Task 0: Worktree + REQUIRED frontend skills

Branch `feat/seating-ui-base`, worktree `.worktrees/seating-ui-base/`.

This phase touches UI. Per [AGENT_EXECUTION_GUIDE §2a](../AGENT_EXECUTION_GUIDE.md#2a-required-execution-skills-the-full-stack):
- Invoke `frontend-design:frontend-design` before writing any component code
- Invoke `ui-ux-pro-max` for pattern references during component builds
- Reference [`docs/design/2026-04-24-seating-page-mockup.html`](../design/2026-04-24-seating-page-mockup.html) as the visual ground truth

---

### Task 3.1: Page route + layout

**Files:**
- Create: `src/app/(dashboard)/seating/page.tsx` — the page
- Create: `src/app/(dashboard)/seating/layout.tsx` — if needed for sidebar nav active state

Match the existing dashboard pages' shell (sidebar, header). Use the existing CSS variable theme tokens — NO new color tokens. The mockup's "BNI red", "sand", "steel" map to:
- BNI red → existing `--primary` token (already #CF202E)
- Sand for locked → use existing `--warning` token
- Steel for visitor → use existing `--info` token

If those aren't sufficient, add the minimum needed CSS vars to `globals.css` rather than inventing per-component colors.

---

### Task 3.2: SeatingChart component (the C-shape)

**Files:**
- Create: `src/components/seating/SeatingChart.tsx`
- Create: `src/components/seating/SeatCell.tsx`
- Create: `src/components/seating/HeadTable.tsx`

**Props:**

```typescript
type SeatingChartProps = {
  layout: { ltSeats: number; innerPerSide: number; middlePerSide: number; outerPerSide: number };
  assignments: ResolvedAssignment[]; // from API, includes resolved member/role names
  onSeatClick?: (seatNumber: number) => void;
};

type ResolvedAssignment = {
  seatNumber: number;
  type: "PERSON_LOCKED" | "ROLE_LOCKED" | "FREE" | "EMPTY";
  member: { id: string; firstName: string; lastName: string } | null;
  role: { id: string; name: string; slug: string } | null;
  isVisitorAnchor: boolean;
};
```

**Layout responsibility:** map seat numbers to grid positions per the BNI C-shape numbering convention. Pure function `seatToGridPosition(seatNumber, layout)` returns `{ column: 'outerLeft' | 'innerLeft' | 'head' | 'innerRight' | 'outerRight'; row: number }`.

Reuse the `SeatingChart.layout` logic from the mockup's JS but in TypeScript. Tests required for the seatToGrid mapping (it's the trickiest part).

---

### Task 3.3: SidePanel — layout config + visitor count + actions

**Files:**
- Create: `src/components/seating/SidePanel.tsx`
- Create: `src/components/seating/LayoutConfig.tsx` — the All-same / Per-ring toggle + inputs
- Create: `src/components/seating/AtAGlance.tsx` — stats

Match the mockup's compact aesthetic. Use shadcn/ui components: `Toggle`, `Input` for numbers, `Button`. Don't reinvent.

---

### Task 3.4: Wire to API — fetch + save

**Files:**
- Create: `src/hooks/useSeating.ts` — TanStack Query hooks for orders + layout defaults

Pattern after the existing `useMembers.ts`. Provide:
- `useCurrentDraft(chapterId)` — returns the current draft if any
- `useCurrentPublished(chapterId)` — returns the latest published
- `useLayoutDefaults(chapterId)` — read/update per-chapter layout defaults
- Mutations: `useSaveDraft`, `usePublishDraft`, `useApplyPrevious`, `useRandomize`

---

### Task 3.5: Page integration + interactions

Wire the page together. Top-level state lives in the page component. Interactions implemented:
- Click a seat → opens a popover with "Lock to person | Lock to role | Mark visitor anchor | Clear" actions
- Layout config inputs → debounced PUT to layout-defaults
- "Randomize free seats" button → calls randomize endpoint, updates draft
- "Apply previous month" → POST `/seating?from=published`
- "Reset draft" → DELETE current draft (with confirm dialog)
- "Publish" button → POST `/publish` (with confirm)

---

### Task 3.6: Phase 3 MR

Pre-commit gate, MR per guide. Post-deploy smoke test (operator runs):
1. Navigate to `/seating` — page loads
2. Layout panel shows defaults
3. Chart renders the migrated published seating

Drag-and-drop NOT implemented yet — that's Phase 4. Cells are click-only for now.

---

# Phase 4 — UI smart features

**MR title:** `feat(seating): drag-drop swap + lock UI + avoidance pair manager`

Frontend skills required again.

### Task 4.1: Drag-and-drop swap with @dnd-kit

Replace the click-popover swap with drag-and-drop. Use `@dnd-kit/core` (already in `package.json`). Two seats swap their member assignments when one is dragged onto another. Locked seats accept incoming drops only if the drop is a manual operator action (not randomization).

### Task 4.2: Lock dialog (person / role / clear)

Click a seat → modal opens with:
- "Pin a member" — searchable member picker
- "Bind to role" — RoleDefinition picker (existing)
- "Mark as visitor anchor" — toggle
- "Clear locks" — back to FREE

### Task 4.3: Avoidance pair manager

Separate route or modal: `/seating/avoidance` or as a side-drawer. List existing pairs, add/remove via member pickers.

### Task 4.4: Constraint toggles popover

When clicking Randomize, a popover offers toggles:
- Don't keep anyone in same seat as previous published
- Avoidance pairs (always on, can't disable — show as enabled chip)
- Future: "alternate categories" deferred

---

# Phase 5 — PPT integration

**MR title:** `feat(ppt): Weekly + R&T slides read from new SeatingOrder model`

### Task 5.1: Update `/api/ppt/members` to use new model

**Files:**
- Modify: [`src/app/api/ppt/members/route.ts`](../../src/app/api/ppt/members/route.ts) (the existing seating-aware members endpoint)

Change the seating data source from `prisma.seatingArrangement` to `prisma.seatingOrder` + `prisma.seatingAssignment`. Read the current PUBLISHED order, walk seats by number, resolve member identities (including ROLE_LOCKED at render time), exclude visitor anchors, return the ordered `names` array.

LT seats render their assigned member (head table = LT in our model). The Showrunner-of-the-week is read from `SeatingLayoutDefaults.showrunnerMemberId` — surfaced as a separate metadata field, not as a positional change.

### Task 5.2: Update Weekly Presentation generator

**Files:**
- Modify: `src/lib/ppt/generators/weekly-presentation.ts` (or wherever the weekly slide builds its member list)

Walk seats in order. Skip `EMPTY` and `isVisitorAnchor === true`. Resolve `ROLE_LOCKED` to the current role-holder per ChapterDesignation.

### Task 5.3: Update Referrals & Testimonials generator

Same pattern as Weekly. Both slides should use the same shared helper to walk the seating order — DRY.

### Task 5.4: Layout-aware ordering for PPT

The PPT generator needs to know the per-meeting layout (rows + per-side counts) to render members in the correct visual order. Two paths:

**Path A (simpler v1):** PPT just walks the linear seating order, ignores layout. Layout only affects the seating-page chart, not the PPT slides. The slides show members as a flat sequence per their seat numbers.

**Path B (truer to user's request):** PPT auto-generate dialog includes the layout inputs (mirroring the seating-page side panel). Generator passes layout to ppt-service (Python). Python renders members in row-major order based on the layout.

Recommendation: **Path A for v1, Path B as a follow-up.** Path A unblocks the rest; Path B is a polish iteration.

### Task 5.5: Update auto-generate route

The auto-generate route already accepts member ordering. Confirm it now reads from the new SeatingOrder via the updated `/api/ppt/members`. No structural change beyond Tasks 5.1-5.3.

### Task 5.6: Retire the old `SeatingArrangement` table

Once Phase 5 ships and is verified in prod for ~1 week with the new model, follow up with a separate small MR:
- Delete `model SeatingArrangement` from `schema.prisma`
- Delete `src/app/api/ppt/seating-arrangement/route.ts`
- Drop the table via destructive migration
- Delete `scripts/migrate-seating-data.ts`

NOT part of Phase 5 — separate retirement MR after confidence.

---

## Final memory + docs updates (after Phase 5)

Per [AGENT_EXECUTION_GUIDE §8](../AGENT_EXECUTION_GUIDE.md#8-memory-update-on-success):

1. Update `memory/project_pending_features.md` — remove the Seating Arrangement Page entry; it's done.
2. If a new memory entry makes sense for "how seating data is structured", add it (likely overkill — the schema + this plan are the source of truth).
3. Add a `docs/architecture/seating.md` with the data model overview + key invariants — analogous to `docs/architecture/ppt-service.md`.

---

## Out-of-scope follow-ups

1. **History view** — list of past published orders, click to view, "diff vs current" overlay
2. **Calendar awareness / staleness warning** at PPT-gen time
3. **Conflict warnings UI** — same member in 2 seats, EMPTY non-visitor seats, INACTIVE member assigned, etc.
4. **Smart constraints beyond avoidance** — "no same neighbor as last month", "alternate professional categories"
5. **Mobile editing** — currently read-only chart + visitor count adjust; full editing is desktop
6. **Print-friendly view + PDF export**
7. **Granular permissions** — who can create drafts, who can publish (currently single-admin assumption)
8. **Path B for PPT layout-aware rendering** (Task 5.4 follow-up)
9. **Retire legacy `SeatingArrangement` table** (Task 5.6 follow-up — separate MR after confidence window)
10. **Multi-chapter awareness** — currently single-chapter (Kronos); generalize when second chapter onboards
