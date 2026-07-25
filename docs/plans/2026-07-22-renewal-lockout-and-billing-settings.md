# Renewal Grace Period + Lockout Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A chapter whose subscription renewal fails sees an "Overdue" banner for a configurable grace period, then gets locked out of the entire app (redirected to a renew page) until they renew — with a Sasha-only stub renewal (no real charge) standing in for a future payment gateway.

**Architecture:** One new singleton `PlatformSettings` table holds the two configurable knobs (tenure length, grace-period days). A daily internal cron route marks overdue chapters. Lockout status is computed once per sign-in (mirroring the existing `planKeys` pattern in `src/lib/auth.ts`) as a plain timestamp (`renewalLockoutAt`) on the JWT/session, so the edge-compatible `auth.config.ts` middleware can do pure date-math to decide whether to redirect — no Prisma calls at request time. A stub `/account/renew` page + endpoint extends the renewal date with no real charge, exactly like the existing `/onboarding/purchase` → `/api/public/signup/activate` stub already does for first purchase.

**Tech Stack:** Next.js 16 App Router, Prisma 5/Postgres, NextAuth 5 (Credentials, JWT sessions), Vitest, date-fns 4.1.0 (already a pinned dependency — use it for all date math, don't hand-roll).

## Global Constraints

- Schema-additive only — no DROP, no RENAME on existing columns/tables.
- `npm run lint && npx tsc --noEmit && npm run test:unit && npm run build` must pass before every commit.
- No `--no-verify`, no skipped hooks, no skipped tests.
- `Chapter.subscriptionRenewalDate` and `Chapter.renewalPaymentFailedAt` already exist in the schema (landed in migration `enterprise_platform_schema` / commit `84670e5`) — reuse them, do not add new Chapter columns.
- This plan is deliberately scoped to renewal-failure lockout only. It does **not** build: seat-overflow lockout, reminder emails, proration-rounding config, tax/currency settings, or a real payment gateway. Those are separate, undecided pieces (see `docs/plans/2026-07-22-renewal-lockout-and-billing-settings.md`'s Open Items) — do not build them speculatively here (YAGNI).
- `SUPER_ADMIN` is always exempt from lockout.

---

## File Structure

| File | Responsibility |
|---|---|
| `prisma/schema.prisma` | New `PlatformSettings` singleton model |
| `src/lib/billing-settings.ts` | `getPlatformSettings()` — fetch-or-create the singleton row |
| `src/lib/validations/billing-settings.ts` | zod schema for the PATCH body |
| `src/app/api/admin/billing-settings/route.ts` | `GET`/`PATCH`, `SUPER_ADMIN` only |
| `src/hooks/useBillingSettings.ts` | react-query hook, mirrors `useModules.ts` |
| `src/app/admin/billing-settings/page.tsx` | Sasha's settings form |
| `src/lib/auth.ts` | `jwt()` callback gains `renewalLockoutAt` computation |
| `src/lib/auth.config.ts` | `authorized()` callback gains the lockout redirect |
| `src/types/next-auth.d.ts` | `renewalLockoutAt` added to Session/User/JWT |
| `src/app/api/chapters/[chapterId]/renew/route.ts` | Stub renew endpoint (no charge) |
| `src/app/account/renew/page.tsx` | The lockout landing page |
| `src/components/dashboard/OverdueBanner.tsx` | Grace-period banner |
| `src/app/(dashboard)/layout.tsx` | Renders `OverdueBanner` |
| `src/app/api/internal/subscription-renewals/route.ts` | Daily cron: marks chapters overdue |

---

## Task 1: `PlatformSettings` schema + singleton getter

**Files:**
- Modify: `prisma/schema.prisma`
- Create: `src/lib/billing-settings.ts`
- Test: `src/lib/__tests__/billing-settings.test.ts`

**Interfaces:**
- Produces: `getPlatformSettings(): Promise<{ id: string; tenureMonths: number; gracePeriodDays: number; updatedAt: Date; updatedBy: string | null }>`

- [ ] **Step 1: Add the schema block**

Add to `prisma/schema.prisma` (near the `Module` model):

```prisma
model PlatformSettings {
  id               String   @id @default("singleton")
  tenureMonths     Int      @default(6)
  gracePeriodDays  Int      @default(2)
  updatedAt        DateTime @updatedAt
  updatedBy        String?
}
```

- [ ] **Step 2: Generate the migration**

```bash
npx prisma migrate dev --name add_platform_settings
```
Expected: a new folder under `prisma/migrations/` containing `CREATE TABLE "PlatformSettings"`. Prepend a DOWN SQL comment block per house convention:
```sql
-- DOWN (manual rollback, not run by Prisma):
-- DROP TABLE "PlatformSettings";
```

- [ ] **Step 3: Write the failing test**

```ts
// src/lib/__tests__/billing-settings.test.ts
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/prisma", () => ({
  prisma: { platformSettings: { upsert: vi.fn() } },
}));

import { prisma } from "@/lib/prisma";
import { getPlatformSettings } from "../billing-settings";

beforeEach(() => vi.clearAllMocks());

describe("getPlatformSettings", () => {
  it("upserts the singleton row and returns it", async () => {
    const row = {
      id: "singleton",
      tenureMonths: 6,
      gracePeriodDays: 2,
      updatedAt: new Date("2026-01-01"),
      updatedBy: null,
    };
    (prisma.platformSettings.upsert as ReturnType<typeof vi.fn>).mockResolvedValue(row);

    const result = await getPlatformSettings();

    expect(result).toEqual(row);
    expect(prisma.platformSettings.upsert).toHaveBeenCalledWith({
      where: { id: "singleton" },
      create: { id: "singleton" },
      update: {},
    });
  });
});
```

Run: `npm run test:unit -- billing-settings` → expect FAIL ("Cannot find module '../billing-settings'").

- [ ] **Step 4: Implement**

```ts
// src/lib/billing-settings.ts
import { prisma } from "@/lib/prisma";

export async function getPlatformSettings() {
  return prisma.platformSettings.upsert({
    where: { id: "singleton" },
    create: { id: "singleton" },
    update: {},
  });
}
```

- [ ] **Step 5: Run test, verify PASS**

Run: `npm run test:unit -- billing-settings` → expect PASS.

- [ ] **Step 6: Pre-commit gate + commit**

```bash
npx prisma validate && npx prisma format
npm run lint && npx tsc --noEmit && npm run test:unit && npm run build
git add prisma/ src/lib/billing-settings.ts src/lib/__tests__/billing-settings.test.ts
git commit -m "feat(billing): add PlatformSettings singleton model + getPlatformSettings()"
```

---

## Task 2: Billing-settings validation schema

**Files:**
- Create: `src/lib/validations/billing-settings.ts`
- Test: `src/lib/validations/__tests__/billing-settings.test.ts`

**Interfaces:**
- Produces: `updateBillingSettingsSchema: ZodSchema`, `type UpdateBillingSettingsInput`

- [ ] **Step 1: Write the failing test**

```ts
// src/lib/validations/__tests__/billing-settings.test.ts
import { describe, it, expect } from "vitest";
import { updateBillingSettingsSchema } from "../billing-settings";

describe("updateBillingSettingsSchema", () => {
  it("accepts a valid partial update", () => {
    const result = updateBillingSettingsSchema.safeParse({ gracePeriodDays: 5 });
    expect(result.success).toBe(true);
  });

  it("rejects a negative gracePeriodDays", () => {
    const result = updateBillingSettingsSchema.safeParse({ gracePeriodDays: -1 });
    expect(result.success).toBe(false);
  });

  it("rejects tenureMonths of 0", () => {
    const result = updateBillingSettingsSchema.safeParse({ tenureMonths: 0 });
    expect(result.success).toBe(false);
  });

  it("accepts an empty object (no fields changed)", () => {
    const result = updateBillingSettingsSchema.safeParse({});
    expect(result.success).toBe(true);
  });
});
```

Run: `npm run test:unit -- validations/billing-settings` → expect FAIL.

- [ ] **Step 2: Implement**

```ts
// src/lib/validations/billing-settings.ts
import { z } from "zod";

export const updateBillingSettingsSchema = z.object({
  tenureMonths: z.number().int().min(1, "Tenure must be at least 1 month").optional(),
  gracePeriodDays: z.number().int().min(0, "Grace period cannot be negative").optional(),
});

export type UpdateBillingSettingsInput = z.infer<typeof updateBillingSettingsSchema>;
```

- [ ] **Step 3: Run test, verify PASS**

Run: `npm run test:unit -- validations/billing-settings` → expect PASS.

- [ ] **Step 4: Commit**

```bash
npm run lint && npx tsc --noEmit && npm run test:unit
git add src/lib/validations/billing-settings.ts src/lib/validations/__tests__/billing-settings.test.ts
git commit -m "feat(billing): add billing-settings validation schema"
```

---

## Task 3: `GET`/`PATCH /api/admin/billing-settings`

**Files:**
- Create: `src/app/api/admin/billing-settings/route.ts`
- Test: `src/app/api/admin/billing-settings/__tests__/route.test.ts`

**Interfaces:**
- Consumes: `getPlatformSettings()` from Task 1, `updateBillingSettingsSchema` from Task 2
- Produces: `GET` → `{ data: PlatformSettings }`; `PATCH` → `{ data: PlatformSettings }`

- [ ] **Step 1: Write the failing test**

```ts
// src/app/api/admin/billing-settings/__tests__/route.test.ts
import { describe, test, expect, vi, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { GET, PATCH } from "../route";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: { platformSettings: { upsert: vi.fn() } },
}));

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const FIXTURE = {
  id: "singleton",
  tenureMonths: 6,
  gracePeriodDays: 2,
  updatedAt: new Date("2026-01-01"),
  updatedBy: null,
};

function patchRequest(body: unknown): NextRequest {
  return new NextRequest("http://localhost/api/admin/billing-settings", {
    method: "PATCH",
    body: JSON.stringify(body),
    headers: { "content-type": "application/json" },
  });
}

describe("GET /api/admin/billing-settings", () => {
  afterEach(() => vi.restoreAllMocks());

  test("returns 401 when not authenticated", async () => {
    vi.mocked(auth).mockResolvedValue(null as never);
    const response = await GET();
    expect(response.status).toBe(401);
  });

  test("returns 403 when not SUPER_ADMIN", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { role: "CHAPTER_ADMIN" } } as never);
    const response = await GET();
    expect(response.status).toBe(403);
  });

  test("returns the settings row for a SUPER_ADMIN", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { role: "SUPER_ADMIN" } } as never);
    (prisma.platformSettings.upsert as ReturnType<typeof vi.fn>).mockResolvedValue(FIXTURE);
    const response = await GET();
    expect(response.status).toBe(200);
    expect((await response.json()).data).toEqual(FIXTURE);
  });
});

describe("PATCH /api/admin/billing-settings", () => {
  afterEach(() => vi.restoreAllMocks());

  test("returns 403 when not SUPER_ADMIN", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { role: "CHAPTER_ADMIN" } } as never);
    const response = await PATCH(patchRequest({ gracePeriodDays: 5 }));
    expect(response.status).toBe(403);
  });

  test("rejects an invalid body", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { role: "SUPER_ADMIN", id: "u1" } } as never);
    const response = await PATCH(patchRequest({ gracePeriodDays: -1 }));
    expect(response.status).toBe(400);
  });

  test("updates and returns the settings row", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { role: "SUPER_ADMIN", id: "u1" } } as never);
    (prisma.platformSettings.upsert as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...FIXTURE,
      gracePeriodDays: 5,
      updatedBy: "u1",
    });
    const response = await PATCH(patchRequest({ gracePeriodDays: 5 }));
    expect(response.status).toBe(200);
    expect((await response.json()).data.gracePeriodDays).toBe(5);
    expect(prisma.platformSettings.upsert).toHaveBeenCalledWith({
      where: { id: "singleton" },
      create: { id: "singleton", gracePeriodDays: 5, updatedBy: "u1" },
      update: { gracePeriodDays: 5, updatedBy: "u1" },
    });
  });
});
```

Run: `npm run test:unit -- admin/billing-settings` → expect FAIL (route doesn't exist).

- [ ] **Step 2: Implement**

```ts
// src/app/api/admin/billing-settings/route.ts
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getPlatformSettings } from "@/lib/billing-settings";
import { updateBillingSettingsSchema } from "@/lib/validations/billing-settings";

export async function GET() {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (session.user.role !== "SUPER_ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const settings = await getPlatformSettings();
  return NextResponse.json({ data: settings });
}

export async function PATCH(request: NextRequest) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (session.user.role !== "SUPER_ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await request.json();
  const parsed = updateBillingSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation error", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const data = { ...parsed.data, updatedBy: session.user.id };
  const settings = await prisma.platformSettings.upsert({
    where: { id: "singleton" },
    create: { id: "singleton", ...data },
    update: data,
  });

  return NextResponse.json({ data: settings });
}
```

- [ ] **Step 3: Run test, verify PASS**

Run: `npm run test:unit -- admin/billing-settings` → expect PASS.

- [ ] **Step 4: Commit**

```bash
npm run lint && npx tsc --noEmit && npm run test:unit && npm run build
git add src/app/api/admin/billing-settings
git commit -m "feat(billing): add GET/PATCH /api/admin/billing-settings"
```

---

## Task 4: `useBillingSettings` hook

**Files:**
- Create: `src/hooks/useBillingSettings.ts`

**Interfaces:**
- Consumes: `GET`/`PATCH /api/admin/billing-settings` from Task 3
- Produces: `useBillingSettings()`, `useUpdateBillingSettings()`

- [ ] **Step 1: Implement (mirrors `src/hooks/useModules.ts` exactly)**

```ts
// src/hooks/useBillingSettings.ts
"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { UpdateBillingSettingsInput } from "@/lib/validations/billing-settings";

export interface BillingSettings {
  id: string;
  tenureMonths: number;
  gracePeriodDays: number;
  updatedAt: string;
  updatedBy: string | null;
}

async function fetchBillingSettings(): Promise<{ data: BillingSettings }> {
  const response = await fetch("/api/admin/billing-settings");
  if (!response.ok) throw new Error("Failed to fetch billing settings");
  return response.json();
}

async function updateBillingSettings(
  data: UpdateBillingSettingsInput
): Promise<{ data: BillingSettings }> {
  const response = await fetch("/api/admin/billing-settings", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || "Failed to update billing settings");
  }
  return response.json();
}

export function useBillingSettings() {
  return useQuery({
    queryKey: ["billing-settings"],
    queryFn: fetchBillingSettings,
  });
}

export function useUpdateBillingSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: updateBillingSettings,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["billing-settings"] });
    },
  });
}
```

- [ ] **Step 2: Commit**

```bash
npm run lint && npx tsc --noEmit
git add src/hooks/useBillingSettings.ts
git commit -m "feat(billing): add useBillingSettings hook"
```

---

## Task 5: `/admin/billing-settings` page

**Files:**
- Create: `src/app/admin/billing-settings/page.tsx`
- Test: `src/app/admin/billing-settings/page.test.tsx`

**Interfaces:**
- Consumes: `useBillingSettings`, `useUpdateBillingSettings` from Task 4

- [ ] **Step 1: Write the failing render test**

```tsx
// src/app/admin/billing-settings/page.test.tsx
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AdminBillingSettingsPage from "./page";

vi.mock("@/hooks/useBillingSettings", () => ({
  useBillingSettings: () => ({
    data: {
      data: {
        id: "singleton",
        tenureMonths: 6,
        gracePeriodDays: 2,
        updatedAt: "2026-01-01T00:00:00.000Z",
        updatedBy: null,
      },
    },
    isLoading: false,
    error: null,
  }),
  useUpdateBillingSettings: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

function renderWithClient(ui: React.ReactElement) {
  const client = new QueryClient();
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe("AdminBillingSettingsPage", () => {
  it("renders the current grace period and tenure length", () => {
    renderWithClient(<AdminBillingSettingsPage />);
    expect(screen.getByDisplayValue("2")).toBeInTheDocument();
    expect(screen.getByDisplayValue("6")).toBeInTheDocument();
  });
});
```

Run: `npm run test:unit -- admin/billing-settings/page` → expect FAIL (page doesn't exist).

- [ ] **Step 2: Implement**

```tsx
// src/app/admin/billing-settings/page.tsx
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useBillingSettings, useUpdateBillingSettings } from "@/hooks/useBillingSettings";

export default function AdminBillingSettingsPage() {
  const { data, isLoading, error } = useBillingSettings();
  const updateSettings = useUpdateBillingSettings();
  const [tenureMonths, setTenureMonths] = useState(6);
  const [gracePeriodDays, setGracePeriodDays] = useState(2);

  useEffect(() => {
    if (data?.data) {
      setTenureMonths(data.data.tenureMonths);
      setGracePeriodDays(data.data.gracePeriodDays);
    }
  }, [data]);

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
          <p className="text-destructive text-center">Failed to load billing settings</p>
        </CardContent>
      </Card>
    );
  }

  async function handleSave() {
    try {
      await updateSettings.mutateAsync({ tenureMonths, gracePeriodDays });
      toast.success("Billing settings saved");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save settings");
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-4">
        <Link href="/admin">
          <Button variant="ghost" size="sm">
            <ArrowLeft className="h-4 w-4 mr-2" aria-hidden="true" />
            Back
          </Button>
        </Link>
        <div>
          <h1 className="text-2xl font-bold text-foreground">Billing Settings</h1>
          <p className="text-muted-foreground">
            Controls the renewal cycle and the overdue-lockout grace window for every chapter
          </p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Renewal</CardTitle>
          <CardDescription>
            Applies platform-wide — there are no per-chapter overrides
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-end gap-4">
          <div>
            <Label htmlFor="tenure-months">Subscription tenure (months)</Label>
            <Input
              id="tenure-months"
              type="number"
              min={1}
              value={tenureMonths}
              onChange={(e) => setTenureMonths(Number(e.target.value))}
              className="w-24"
            />
          </div>
          <div>
            <Label htmlFor="grace-period-days">Grace period (days)</Label>
            <Input
              id="grace-period-days"
              type="number"
              min={0}
              value={gracePeriodDays}
              onChange={(e) => setGracePeriodDays(Number(e.target.value))}
              className="w-24"
            />
          </div>
          <Button onClick={handleSave} disabled={updateSettings.isPending}>
            {updateSettings.isPending ? (
              <Loader2 className="h-4 w-4 mr-2 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="h-4 w-4 mr-2" aria-hidden="true" />
            )}
            Save
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
```

- [ ] **Step 3: Run test, verify PASS**

Run: `npm run test:unit -- admin/billing-settings/page` → expect PASS.

- [ ] **Step 4: Commit**

```bash
npm run lint && npx tsc --noEmit && npm run test:unit && npm run build
git add src/app/admin/billing-settings
git commit -m "feat(billing): add /admin/billing-settings page"
```

---

## Task 6: `renewalLockoutAt` on session/JWT

**Files:**
- Modify: `src/lib/auth.ts:jwt()` callback
- Modify: `src/lib/auth.config.ts:jwt()`/`session()` callbacks (edge mirror)
- Modify: `src/types/next-auth.d.ts`
- Test: `src/lib/__tests__/auth-renewal-lockout.test.ts`

**Interfaces:**
- Consumes: `getPlatformSettings()` (Task 1)
- Produces: `session.user.renewalLockoutAt: string | null` — an ISO timestamp after which the user is locked out, or `null` if not overdue / `SUPER_ADMIN`

- [ ] **Step 1: Write the failing test**

```ts
// src/lib/__tests__/auth-renewal-lockout.test.ts
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findUnique: vi.fn(), update: vi.fn() },
    chapterModuleSubscription: { findMany: vi.fn() },
    chapter: { findUnique: vi.fn() },
    platformSettings: { upsert: vi.fn() },
  },
}));

vi.mock("@/lib/auth-utils", () => ({ verifyPassword: vi.fn() }));

let capturedConfig: any;
vi.mock("next-auth", () => ({
  default: vi.fn((config: any) => {
    capturedConfig = config;
    return { handlers: {}, signIn: vi.fn(), signOut: vi.fn(), auth: vi.fn() };
  }),
  CredentialsSignin: class CredentialsSignin extends Error {},
}));

vi.mock("next-auth/providers/credentials", () => ({ default: vi.fn(() => ({})) }));

import { prisma } from "@/lib/prisma";

beforeEach(() => vi.clearAllMocks());

describe("auth.ts jwt callback — renewalLockoutAt", () => {
  it("is null when the chapter has no renewalPaymentFailedAt", async () => {
    await import("../auth");
    (prisma.chapterModuleSubscription.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([]);
    (prisma.chapter.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({
      renewalPaymentFailedAt: null,
    });
    (prisma.platformSettings.upsert as ReturnType<typeof vi.fn>).mockResolvedValue({
      gracePeriodDays: 2,
    });

    const user = { id: "u1", role: "CHAPTER_ADMIN", chapterId: "chapter-1", firstName: "A", lastName: "B" };
    const result = await capturedConfig.callbacks.jwt({ token: {}, user });

    expect(result.renewalLockoutAt).toBeNull();
  });

  it("is renewalPaymentFailedAt + gracePeriodDays when overdue", async () => {
    await import("../auth");
    (prisma.chapterModuleSubscription.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([]);
    (prisma.chapter.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({
      renewalPaymentFailedAt: new Date("2026-07-20T00:00:00.000Z"),
    });
    (prisma.platformSettings.upsert as ReturnType<typeof vi.fn>).mockResolvedValue({
      gracePeriodDays: 2,
    });

    const user = { id: "u1", role: "CHAPTER_ADMIN", chapterId: "chapter-1", firstName: "A", lastName: "B" };
    const result = await capturedConfig.callbacks.jwt({ token: {}, user });

    expect(result.renewalLockoutAt).toBe("2026-07-22T00:00:00.000Z");
  });

  it("is always null for SUPER_ADMIN, without querying the chapter", async () => {
    await import("../auth");

    const user = { id: "u2", role: "SUPER_ADMIN", chapterId: null, firstName: "Super", lastName: "Admin" };
    const result = await capturedConfig.callbacks.jwt({ token: {}, user });

    expect(result.renewalLockoutAt).toBeNull();
    expect(prisma.chapter.findUnique).not.toHaveBeenCalled();
  });
});

describe("auth.ts session callback — renewalLockoutAt", () => {
  it("copies renewalLockoutAt from the token onto session.user", async () => {
    await import("../auth");
    const session: any = { user: {} };
    const token: any = {
      id: "u1",
      role: "CHAPTER_ADMIN",
      chapterId: "chapter-1",
      firstName: "A",
      lastName: "B",
      planKeys: [],
      renewalLockoutAt: "2026-07-22T00:00:00.000Z",
    };
    const result = await capturedConfig.callbacks.session({ session, token });
    expect(result.user.renewalLockoutAt).toBe("2026-07-22T00:00:00.000Z");
  });
});
```

Run: `npm run test:unit -- auth-renewal-lockout` → expect FAIL (`renewalLockoutAt` is `undefined`).

- [ ] **Step 2: Update `src/types/next-auth.d.ts`**

Add `renewalLockoutAt: string | null;` to the `Session.user`, `User`, and `JWT` interfaces (same three spots `planKeys` already appears — `User`'s is optional like `planKeys?`, the other two are required):

```ts
// Session.user gains:
      renewalLockoutAt: string | null;
// User gains (optional, mirrors planKeys?):
    renewalLockoutAt?: string | null;
// JWT gains:
    renewalLockoutAt: string | null;
```

- [ ] **Step 3: Update `src/lib/auth.ts`**

```ts
// add near the top, alongside the existing PLAN_KEYS import
import { getPlatformSettings } from "@/lib/billing-settings";
```

In the `jwt()` callback, extend the existing `if (user) { ... }` block:

```ts
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.role = user.role;
        token.chapterId = user.chapterId;
        token.firstName = user.firstName;
        token.lastName = user.lastName;

        // SUPER_ADMIN must never be gated out of any plan-based page.
        if (user.role === "SUPER_ADMIN") {
          token.planKeys = [...PLAN_KEYS];
          token.renewalLockoutAt = null;
        } else if (user.chapterId) {
          const activeSubs = await prisma.chapterModuleSubscription.findMany({
            where: { chapterId: user.chapterId, status: "ACTIVE" },
            include: { module: true },
          });
          token.planKeys = activeSubs.map((s) => s.module.key);

          const chapter = await prisma.chapter.findUnique({
            where: { id: user.chapterId },
            select: { renewalPaymentFailedAt: true },
          });
          if (chapter?.renewalPaymentFailedAt) {
            const settings = await getPlatformSettings();
            const lockoutAt = new Date(chapter.renewalPaymentFailedAt);
            lockoutAt.setDate(lockoutAt.getDate() + settings.gracePeriodDays);
            token.renewalLockoutAt = lockoutAt.toISOString();
          } else {
            token.renewalLockoutAt = null;
          }
        } else {
          token.planKeys = [];
          token.renewalLockoutAt = null;
        }
      }
      return token;
    },
```

In the `session()` callback, add one line next to the existing `session.user.planKeys` assignment:

```ts
        session.user.planKeys = (token.planKeys as string[]) ?? [];
        session.user.renewalLockoutAt = (token.renewalLockoutAt as string | null) ?? null;
```

- [ ] **Step 4: Update `src/lib/auth.config.ts`** (edge mirror — no Prisma access, just copies whatever came from `user`/`token`)

In its `jwt()` callback, next to the existing `token.planKeys = user.planKeys ?? [];`:

```ts
        token.renewalLockoutAt = user.renewalLockoutAt ?? null;
```

In its `session()` callback, next to `session.user.planKeys = ...`:

```ts
        session.user.renewalLockoutAt = (token.renewalLockoutAt as string | null) ?? null;
```

- [ ] **Step 5: Run test, verify PASS**

Run: `npm run test:unit -- auth-renewal-lockout` → expect PASS. Also re-run `npm run test:unit -- auth-plan-keys` to confirm no regression.

- [ ] **Step 6: Commit**

```bash
npm run lint && npx tsc --noEmit && npm run test:unit && npm run build
git add src/lib/auth.ts src/lib/auth.config.ts src/types/next-auth.d.ts src/lib/__tests__/auth-renewal-lockout.test.ts
git commit -m "feat(billing): compute renewalLockoutAt on sign-in, mirror through edge session"
```

---

## Task 7: Lockout redirect in middleware + `/account/renew` page shell

**Files:**
- Modify: `src/lib/auth.config.ts:authorized()` callback
- Create: `src/app/account/renew/page.tsx`
- Test: `src/lib/__tests__/auth-config-lockout.test.ts`

**Interfaces:**
- Consumes: `session.user.renewalLockoutAt` (Task 6)

- [ ] **Step 1: Write the failing test**

```ts
// src/lib/__tests__/auth-config-lockout.test.ts
import { describe, it, expect } from "vitest";
import { authConfig } from "../auth.config";

function makeRequest(pathname: string) {
  return { nextUrl: new URL(`http://localhost${pathname}`) } as any;
}

describe("auth.config authorized() — renewal lockout", () => {
  it("redirects a locked-out CHAPTER_ADMIN to /account/renew", async () => {
    const auth = {
      user: {
        role: "CHAPTER_ADMIN",
        renewalLockoutAt: new Date(Date.now() - 1000).toISOString(), // already past
        planKeys: [],
      },
    } as any;
    const result: any = await authConfig.callbacks!.authorized!({
      auth,
      request: makeRequest("/traffic-lights"),
    } as any);
    expect(result.status).toBe(307);
    expect(result.headers.get("location")).toContain("/account/renew");
  });

  it("does not redirect while still inside the grace period", async () => {
    const auth = {
      user: {
        role: "CHAPTER_ADMIN",
        renewalLockoutAt: new Date(Date.now() + 1000 * 60 * 60).toISOString(), // 1h from now
        planKeys: [],
      },
    } as any;
    const result = await authConfig.callbacks!.authorized!({
      auth,
      request: makeRequest("/members"),
    } as any);
    expect(result).toBe(true);
  });

  it("never redirects SUPER_ADMIN even with a past renewalLockoutAt", async () => {
    const auth = {
      user: {
        role: "SUPER_ADMIN",
        renewalLockoutAt: new Date(Date.now() - 1000).toISOString(),
        planKeys: [],
      },
    } as any;
    const result = await authConfig.callbacks!.authorized!({
      auth,
      request: makeRequest("/traffic-lights"),
    } as any);
    expect(result).toBe(true);
  });

  it("does not redirect a request already going to /account/renew", async () => {
    const auth = {
      user: {
        role: "CHAPTER_ADMIN",
        renewalLockoutAt: new Date(Date.now() - 1000).toISOString(),
        planKeys: [],
      },
    } as any;
    const result = await authConfig.callbacks!.authorized!({
      auth,
      request: makeRequest("/account/renew"),
    } as any);
    expect(result).toBe(true);
  });
});
```

Run: `npm run test:unit -- auth-config-lockout` → expect FAIL (no redirect happens yet — every case returns `true`).

- [ ] **Step 2: Implement**

In `src/lib/auth.config.ts`'s `authorized()` callback, insert this block right after the `admin routes` check and before the existing `planForPath` check:

```ts
      // Renewal lockout: overrides even core/plan-gated access, but never
      // for SUPER_ADMIN and never for the renew page itself (avoid a
      // redirect loop).
      const renewalLockoutAt = auth?.user?.renewalLockoutAt;
      if (
        renewalLockoutAt &&
        auth?.user?.role !== "SUPER_ADMIN" &&
        pathname !== "/account/renew" &&
        Date.now() > new Date(renewalLockoutAt).getTime()
      ) {
        return Response.redirect(new URL("/account/renew", request.nextUrl));
      }
```

- [ ] **Step 3: Create the page shell**

```tsx
// src/app/account/renew/page.tsx
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { RenewButton } from "./RenewButton";

export default async function RenewPage() {
  const session = await auth();
  if (!session?.user) {
    redirect("/login");
  }
  if (!session.user.chapterId) {
    redirect("/traffic-lights");
  }

  const chapter = await prisma.chapter.findUnique({
    where: { id: session.user.chapterId },
    select: { name: true, renewalPaymentFailedAt: true },
  });

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <div className="w-full max-w-md space-y-4 rounded-lg border border-border bg-card p-8 text-center">
        <h1 className="text-xl font-bold text-foreground">Subscription overdue</h1>
        <p className="text-muted-foreground">
          {chapter?.name ?? "Your chapter"}&apos;s subscription renewal is overdue and the grace
          period has ended. Renew now to restore access.
        </p>
        <RenewButton chapterId={session.user.chapterId} />
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Run test, verify PASS**

Run: `npm run test:unit -- auth-config-lockout` → expect PASS.

- [ ] **Step 5: Commit**

```bash
npm run lint && npx tsc --noEmit && npm run test:unit
git add src/lib/auth.config.ts src/app/account/renew/page.tsx src/lib/__tests__/auth-config-lockout.test.ts
git commit -m "feat(billing): redirect locked-out chapters to /account/renew"
```

(`RenewButton` is created in Task 8 — this task will not typecheck standalone until then; that's expected and resolved by the next commit in the same PR/session, not a separate broken merge.)

---

## Task 8: Stub renew endpoint + `RenewButton`

**Files:**
- Create: `src/app/api/chapters/[chapterId]/renew/route.ts`
- Create: `src/app/account/renew/RenewButton.tsx`
- Test: `src/app/api/chapters/[chapterId]/renew/__tests__/route.test.ts`

**Interfaces:**
- Consumes: `getPlatformSettings()` (Task 1)
- Produces: `POST /api/chapters/:chapterId/renew` → `{ data: { subscriptionRenewalDate: string } }`

- [ ] **Step 1: Write the failing test**

```ts
// src/app/api/chapters/[chapterId]/renew/__tests__/route.test.ts
import { describe, test, expect, vi, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "../route";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    platformSettings: { upsert: vi.fn() },
    chapter: { update: vi.fn() },
    chapterModuleSubscription: { updateMany: vi.fn() },
  },
}));

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

function makeRequest(): NextRequest {
  return new NextRequest("http://localhost/api/chapters/chapter-1/renew", { method: "POST" });
}

describe("POST /api/chapters/[chapterId]/renew", () => {
  afterEach(() => vi.restoreAllMocks());

  test("returns 401 when not authenticated", async () => {
    vi.mocked(auth).mockResolvedValue(null as never);
    const response = await POST(makeRequest(), { params: Promise.resolve({ chapterId: "chapter-1" }) });
    expect(response.status).toBe(401);
  });

  test("returns 403 for a CHAPTER_ADMIN of a different chapter", async () => {
    vi.mocked(auth).mockResolvedValue({
      user: { role: "CHAPTER_ADMIN", chapterId: "chapter-2" },
    } as never);
    const response = await POST(makeRequest(), { params: Promise.resolve({ chapterId: "chapter-1" }) });
    expect(response.status).toBe(403);
  });

  test("extends subscriptionRenewalDate and clears renewalPaymentFailedAt", async () => {
    vi.mocked(auth).mockResolvedValue({
      user: { role: "CHAPTER_ADMIN", chapterId: "chapter-1" },
    } as never);
    (prisma.platformSettings.upsert as ReturnType<typeof vi.fn>).mockResolvedValue({
      tenureMonths: 6,
    });
    (prisma.chapter.update as ReturnType<typeof vi.fn>).mockImplementation(({ data }: any) =>
      Promise.resolve({ id: "chapter-1", ...data })
    );

    const response = await POST(makeRequest(), { params: Promise.resolve({ chapterId: "chapter-1" }) });
    expect(response.status).toBe(200);

    const updateCall = (prisma.chapter.update as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(updateCall.where).toEqual({ id: "chapter-1" });
    expect(updateCall.data.renewalPaymentFailedAt).toBeNull();
    expect(updateCall.data.subscriptionRenewalDate).toBeInstanceOf(Date);
    expect(prisma.chapterModuleSubscription.updateMany).toHaveBeenCalledWith({
      where: { chapterId: "chapter-1", status: "ACTIVE" },
      data: { currentPeriodEnd: updateCall.data.subscriptionRenewalDate },
    });
  });

  test("SUPER_ADMIN can renew any chapter", async () => {
    vi.mocked(auth).mockResolvedValue({
      user: { role: "SUPER_ADMIN", chapterId: null },
    } as never);
    (prisma.platformSettings.upsert as ReturnType<typeof vi.fn>).mockResolvedValue({
      tenureMonths: 6,
    });
    (prisma.chapter.update as ReturnType<typeof vi.fn>).mockResolvedValue({ id: "chapter-9" });

    const response = await POST(makeRequest(), { params: Promise.resolve({ chapterId: "chapter-9" }) });
    expect(response.status).toBe(200);
  });
});
```

Run: `npm run test:unit -- chapters/.*renew` → expect FAIL (route doesn't exist).

- [ ] **Step 2: Implement the route**

```ts
// src/app/api/chapters/[chapterId]/renew/route.ts
import { NextRequest, NextResponse } from "next/server";
import { addMonths } from "date-fns";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getPlatformSettings } from "@/lib/billing-settings";

// STUB — no real charge happens here, mirroring the existing
// /api/public/signup/activate stub. Replace with a real payment-gateway
// charge once one exists.
export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ chapterId: string }> }
) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { chapterId } = await params;
  if (session.user.role !== "SUPER_ADMIN" && session.user.chapterId !== chapterId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const settings = await getPlatformSettings();
  const subscriptionRenewalDate = addMonths(new Date(), settings.tenureMonths);

  const chapter = await prisma.chapter.update({
    where: { id: chapterId },
    data: { subscriptionRenewalDate, renewalPaymentFailedAt: null },
  });

  await prisma.chapterModuleSubscription.updateMany({
    where: { chapterId, status: "ACTIVE" },
    data: { currentPeriodEnd: subscriptionRenewalDate },
  });

  return NextResponse.json({ data: { subscriptionRenewalDate: chapter.subscriptionRenewalDate } });
}
```

- [ ] **Step 3: Implement `RenewButton`**

```tsx
// src/app/account/renew/RenewButton.tsx
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

export function RenewButton({ chapterId }: { chapterId: string }) {
  const router = useRouter();
  const [isPending, setIsPending] = useState(false);

  async function handleRenew() {
    setIsPending(true);
    try {
      const response = await fetch(`/api/chapters/${chapterId}/renew`, { method: "POST" });
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || "Failed to renew");
      }
      toast.success("Subscription renewed");
      router.push("/traffic-lights");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to renew");
    } finally {
      setIsPending(false);
    }
  }

  return (
    <Button onClick={handleRenew} disabled={isPending} className="w-full">
      {isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" aria-hidden="true" />}
      Renew now
    </Button>
  );
}
```

- [ ] **Step 4: Run test, verify PASS**

Run: `npm run test:unit -- chapters/.*renew` → expect PASS.

- [ ] **Step 5: Commit**

```bash
npm run lint && npx tsc --noEmit && npm run test:unit && npm run build
git add src/app/api/chapters/\[chapterId\]/renew src/app/account/renew/RenewButton.tsx
git commit -m "feat(billing): stub renew endpoint + RenewButton (no charge, mirrors activate stub)"
```

**Note**: after this commit, an existing chapter that renews will NOT have a new session until they next sign in (the JWT's `renewalLockoutAt` is only recomputed at sign-in, same known tradeoff `planKeys` already has). For this stub, `router.refresh()` re-runs Server Components but does not refresh the JWT — the middleware's `authorized()` check will still see the old (locked) `renewalLockoutAt` until next sign-in. **Flag this in the task's completion report; do not silently "fix" it by adding a session `update()` call — that's a larger change out of this task's scope.**

---

## Task 9: `OverdueBanner` (grace-period warning)

**Files:**
- Create: `src/components/dashboard/OverdueBanner.tsx`
- Modify: `src/app/(dashboard)/layout.tsx`
- Test: `src/components/dashboard/OverdueBanner.test.tsx`

**Interfaces:**
- Consumes: `session.user.renewalLockoutAt` via `useSession()`

- [ ] **Step 1: Write the failing test**

```tsx
// src/components/dashboard/OverdueBanner.test.tsx
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { OverdueBanner } from "./OverdueBanner";

vi.mock("next-auth/react", () => ({ useSession: vi.fn() }));
import { useSession } from "next-auth/react";

describe("OverdueBanner", () => {
  it("renders nothing when renewalLockoutAt is null", () => {
    vi.mocked(useSession).mockReturnValue({
      data: { user: { renewalLockoutAt: null } },
    } as any);
    const { container } = render(<OverdueBanner />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows an overdue message with days remaining when inside the grace period", () => {
    const lockoutAt = new Date(Date.now() + 1000 * 60 * 60 * 24 * 2).toISOString(); // ~2 days out
    vi.mocked(useSession).mockReturnValue({
      data: { user: { renewalLockoutAt: lockoutAt } },
    } as any);
    render(<OverdueBanner />);
    expect(screen.getByText(/overdue/i)).toBeInTheDocument();
  });
});
```

Run: `npm run test:unit -- OverdueBanner` → expect FAIL (component doesn't exist).

- [ ] **Step 2: Implement**

```tsx
// src/components/dashboard/OverdueBanner.tsx
"use client";

import { useSession } from "next-auth/react";
import { differenceInCalendarDays } from "date-fns";
import { AlertTriangle } from "lucide-react";
import Link from "next/link";

export function OverdueBanner() {
  const { data: session } = useSession();
  const renewalLockoutAt = session?.user?.renewalLockoutAt;

  if (!renewalLockoutAt) {
    return null;
  }

  const daysLeft = Math.max(
    0,
    differenceInCalendarDays(new Date(renewalLockoutAt), new Date())
  );

  return (
    <div className="flex items-center gap-3 rounded-md border border-status-warning bg-status-warning px-4 py-3 text-status-warning-text">
      <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
      <p className="text-sm">
        Subscription renewal overdue — {daysLeft} day{daysLeft === 1 ? "" : "s"} left before access
        is locked.{" "}
        <Link href="/account/renew" className="font-medium underline">
          Renew now
        </Link>
      </p>
    </div>
  );
}
```

If `status-warning`/`status-warning-text` semantic tokens don't exist in `tailwind.config`/theme, use whatever the codebase's existing warning-tone tokens are instead — check `src/components/dashboard/ColorBadge.tsx` (already in this file's history from the earlier grep) or `BniConnectBanner` for the house warning-banner color pattern before inventing new tokens.

- [ ] **Step 3: Wire into the dashboard layout**

In `src/app/(dashboard)/layout.tsx`, import and render it above `BniConnectBanner`:

```tsx
import { OverdueBanner } from "@/components/dashboard/OverdueBanner";
// ...
        <main className="flex-1 overflow-y-auto p-4 lg:p-6 space-y-4">
          <OverdueBanner />
          <BniConnectBanner chapterId={selectedChapterId} />
          {children}
        </main>
```

- [ ] **Step 4: Run test, verify PASS**

Run: `npm run test:unit -- OverdueBanner` → expect PASS.

- [ ] **Step 5: Commit**

```bash
npm run lint && npx tsc --noEmit && npm run test:unit && npm run build
git add src/components/dashboard/OverdueBanner.tsx "src/app/(dashboard)/layout.tsx" src/components/dashboard/OverdueBanner.test.tsx
git commit -m "feat(billing): show OverdueBanner during the renewal grace period"
```

---

## Task 10: Renewal-check cron route

**Files:**
- Create: `src/app/api/internal/subscription-renewals/route.ts`
- Test: `src/app/api/internal/subscription-renewals/__tests__/route.test.ts`

**Interfaces:**
- Produces: `POST /api/internal/subscription-renewals` → `{ data: { markedOverdue: number } }`, auth via `x-api-key` header against `WORKER_API_KEY` (same pattern as `src/app/api/internal/recalculate-scores/route.ts`)

- [ ] **Step 1: Write the failing test**

```ts
// src/app/api/internal/subscription-renewals/__tests__/route.test.ts
import { describe, test, expect, vi, afterEach, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/prisma", () => ({
  prisma: { chapter: { updateMany: vi.fn() } },
}));

import { prisma } from "@/lib/prisma";

function makeRequest(apiKey?: string): NextRequest {
  return new NextRequest("http://localhost/api/internal/subscription-renewals", {
    method: "POST",
    headers: apiKey ? { "x-api-key": apiKey } : {},
  });
}

describe("POST /api/internal/subscription-renewals", () => {
  beforeEach(() => {
    vi.stubEnv("WORKER_API_KEY", "test-key");
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  test("rejects requests without the correct api key", async () => {
    const { POST } = await import("../route");
    const response = await POST(makeRequest("wrong-key"));
    expect(response.status).toBe(401);
  });

  test("marks chapters past their renewal date as overdue, idempotently", async () => {
    (prisma.chapter.updateMany as ReturnType<typeof vi.fn>).mockResolvedValue({ count: 3 });
    const { POST } = await import("../route");
    const response = await POST(makeRequest("test-key"));
    expect(response.status).toBe(200);
    expect((await response.json()).data.markedOverdue).toBe(3);

    const callArgs = (prisma.chapter.updateMany as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(callArgs.where.renewalPaymentFailedAt).toBeNull();
    expect(callArgs.where.subscriptionRenewalDate.lt).toBeInstanceOf(Date);
    expect(callArgs.data.renewalPaymentFailedAt).toBeInstanceOf(Date);
  });
});
```

Run: `npm run test:unit -- subscription-renewals` → expect FAIL (route doesn't exist).

- [ ] **Step 2: Implement**

```ts
// src/app/api/internal/subscription-renewals/route.ts
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// Daily cron target — STUB renewal check: no real charge is attempted (no
// payment gateway exists yet). It only starts the grace clock by setting
// renewalPaymentFailedAt for chapters whose subscriptionRenewalDate has
// passed. Idempotent: the `renewalPaymentFailedAt: null` filter means a
// chapter is only marked once; the actual renewal path (currently the stub
// "Renew now" button, later a real gateway charge) is what clears it.
export async function POST(request: NextRequest) {
  const apiKey = request.headers.get("x-api-key");
  const workerApiKey = process.env.WORKER_API_KEY;
  if (!workerApiKey || apiKey !== workerApiKey) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const now = new Date();
  const result = await prisma.chapter.updateMany({
    where: {
      subscriptionRenewalDate: { lt: now },
      renewalPaymentFailedAt: null,
    },
    data: { renewalPaymentFailedAt: now },
  });

  return NextResponse.json({ data: { markedOverdue: result.count } });
}
```

- [ ] **Step 3: Run test, verify PASS**

Run: `npm run test:unit -- subscription-renewals` → expect PASS.

- [ ] **Step 4: Commit**

```bash
npm run lint && npx tsc --noEmit && npm run test:unit && npm run build
git add src/app/api/internal/subscription-renewals
git commit -m "feat(billing): add daily subscription-renewal cron route (stub, no real charge)"
```

---

## Manual verification (after all tasks land)

1. `npx prisma migrate status` — new `PlatformSettings` migration applied, no drift.
2. As `SUPER_ADMIN`: visit `/admin/billing-settings`, change grace period to `0`, save, confirm it persists on reload.
3. In a local DB, pick a test chapter with an active subscription; set `subscriptionRenewalDate` to yesterday manually via `psql`/Prisma Studio.
4. `curl -X POST http://localhost:3000/api/internal/subscription-renewals -H "x-api-key: $WORKER_API_KEY"` — confirm the test chapter's `renewalPaymentFailedAt` gets set.
5. Log in as that chapter's `CHAPTER_ADMIN` — confirm `OverdueBanner` shows on every dashboard page (since grace period is 0, this may already be past lockout — set grace period to 2 first via step 2 if you want to see the banner state distinctly from the lockout state).
6. Manually set `renewalPaymentFailedAt` to 3 days ago (past a 2-day grace period) → log in fresh (JWT recomputes only at sign-in) → confirm every dashboard URL redirects to `/account/renew`, and that URL itself is reachable.
7. Click "Renew now" → confirm the DB row updates (`subscriptionRenewalDate` extended, `renewalPaymentFailedAt` cleared) → sign out and back in → confirm dashboard access is restored.
8. Log in as `SUPER_ADMIN` with a chapter in locked-out state selected via the chapter selector — confirm SUPER_ADMIN is never redirected.
9. `npm run build` succeeds.

## Deferred / not in this plan

- Wiring the cron into `.gitlab-ci.yml`'s scheduled pipelines — needs the existing CI file structure verified first (per `AGENT_EXECUTION_GUIDE.md` caution); do as a fast-follow once this lands, triggered manually via `curl` until then.
- Real payment gateway swap-in for both `/api/chapters/[chapterId]/renew` and the cron's actual charge attempt.
- Session refresh on renewal without requiring re-login (flagged in Task 8).
- Seat-overflow lockout, reminder-lead-time notices, proration-rounding/tax/currency settings — all explicitly out of scope per Global Constraints.
