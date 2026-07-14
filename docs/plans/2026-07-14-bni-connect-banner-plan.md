# BNI Connect Banner Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show a persistent notice banner on every dashboard page telling a chapter to connect its BNI credentials, until `BniCredential.isValidated` becomes `true`, at which point it disappears on its own.

**Architecture:** One new presentational component, `BniConnectBanner`, that takes `chapterId` as a prop (matching the existing `AutofetchBadge` pattern — see `src/components/bni-automation/AutofetchBadge.tsx:45-47`) and fetches the existing `GET /api/chapters/{chapterId}/bni-credentials/status` route. `src/app/(dashboard)/layout.tsx` (already a client component, already inside `ChapterProvider` via `src/app/providers.tsx:36`) reads `selectedChapterId` from `useChapterContext()` and passes it down. No new API routes, no schema changes.

**Tech Stack:** Next.js 16 client component, Vitest + React Testing Library (existing project test stack), `@/lib/utils` `cn()` helper, `lucide-react` icons — all already in use by sibling components (`PeriodTransitionBanner`, `AutofetchBadge`).

## Global Constraints

- No new API routes, no Prisma schema changes (per design doc — this only reads the existing `GET /api/chapters/{chapterId}/bni-credentials/status`).
- No dismiss/snooze behavior — the banner must persist until the chapter is actually connected (`isValidated: true`), not until a user closes it.
- Banner renders nothing during the initial status fetch (avoid a flash of the banner before status is known) — same pattern `AutofetchBadge.tsx:92-94` already uses (`if (isLoading || error) return null;`).
- Treat both "404 no credential row" and "200 with `isValidated: false`" as "not connected" (banner visible). Only "200 with `isValidated: true`" hides it.

---

### Task 1: `BniConnectBanner` component + tests

**Files:**
- Create: `src/components/bni-automation/BniConnectBanner.tsx`
- Create: `src/components/bni-automation/BniConnectBanner.test.tsx`
- Modify: `src/components/bni-automation/index.ts` (add barrel export)

**Interfaces:**
- Produces: `export function BniConnectBanner({ chapterId }: { chapterId: string | null }): JSX.Element | null`
- Consumes: global `fetch` (mocked in tests), `cn` from `@/lib/utils`, `Link` from `next/link`, `AlertCircle` icon from `lucide-react`.

- [ ] **Step 1: Write the failing tests**

Create `src/components/bni-automation/BniConnectBanner.test.tsx`:

```tsx
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { BniConnectBanner } from "./BniConnectBanner";

describe("BniConnectBanner", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders nothing while the status fetch is in flight", () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockReturnValue(new Promise(() => {}));
    const { container } = render(<BniConnectBanner chapterId="chapter-1" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing when chapterId is null", () => {
    const { container } = render(<BniConnectBanner chapterId={null} />);
    expect(container).toBeEmptyDOMElement();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("renders nothing once credentials are validated", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ isValidated: true }),
    });
    const { container } = render(<BniConnectBanner chapterId="chapter-1" />);
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  it("shows the connect notice when no credential row exists (404)", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      status: 404,
      json: async () => ({ error: "No credentials found for this chapter" }),
    });
    render(<BniConnectBanner chapterId="chapter-1" />);
    expect(
      await screen.findByText("Connect your BNI account to start pulling your chapter's data"),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Connect Now" })).toHaveAttribute("href", "/settings");
  });

  it("shows the connect notice when credentials exist but are not validated", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ isValidated: false }),
    });
    render(<BniConnectBanner chapterId="chapter-1" />);
    expect(
      await screen.findByText("Connect your BNI account to start pulling your chapter's data"),
    ).toBeInTheDocument();
  });

  it("fetches the status endpoint for the given chapter", () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ isValidated: true }),
    });
    render(<BniConnectBanner chapterId="chapter-42" />);
    expect(global.fetch).toHaveBeenCalledWith("/api/chapters/chapter-42/bni-credentials/status");
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/components/bni-automation/BniConnectBanner.test.tsx`
Expected: FAIL — `Cannot find module './BniConnectBanner'` (the component doesn't exist yet).

- [ ] **Step 3: Write the component**

Create `src/components/bni-automation/BniConnectBanner.tsx`:

```tsx
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";

interface BniConnectBannerProps {
  chapterId: string | null;
}

type Status = "loading" | "connected" | "not-connected";

export function BniConnectBanner({ chapterId }: BniConnectBannerProps) {
  const [status, setStatus] = useState<Status>("loading");

  useEffect(() => {
    if (!chapterId) {
      setStatus("loading");
      return;
    }

    let cancelled = false;
    setStatus("loading");

    fetch(`/api/chapters/${chapterId}/bni-credentials/status`)
      .then(async (response) => {
        if (cancelled) return;
        if (!response.ok) {
          // 404 (no credential row) or any other error — treat as not connected.
          setStatus("not-connected");
          return;
        }
        const data = await response.json();
        setStatus(data.isValidated === true ? "connected" : "not-connected");
      })
      .catch(() => {
        if (!cancelled) setStatus("not-connected");
      });

    return () => {
      cancelled = true;
    };
  }, [chapterId]);

  if (!chapterId || status === "loading" || status === "connected") {
    return null;
  }

  return (
    <div
      role="status"
      data-testid="bni-connect-banner"
      className={cn(
        "relative w-full rounded-lg border border-status-warning/20 bg-status-warning/10 px-4 py-3 text-sm text-status-warning-text shadow-sm",
        "flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4",
      )}
    >
      <div className="flex items-start gap-2 sm:items-center">
        <AlertCircle className="h-4 w-4 flex-shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
        <p className="leading-snug">Connect your BNI account to start pulling your chapter&apos;s data</p>
      </div>
      <Link
        href="/settings"
        className="shrink-0 self-end rounded-md border border-status-warning-text/30 px-3 py-1 text-xs font-medium text-status-warning-text hover:bg-status-warning/20 transition-colors sm:self-auto"
      >
        Connect Now
      </Link>
    </div>
  );
}

export default BniConnectBanner;
```

Note: the test asserts the notice text via `screen.findByText("Connect your BNI account to start pulling your chapter's data")` — the `&apos;` in JSX renders as a literal `'` character, so the rendered text matches the test string exactly (both use a plain apostrophe).

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/components/bni-automation/BniConnectBanner.test.tsx`
Expected: PASS — all 6 tests green.

- [ ] **Step 5: Add the barrel export**

Modify `src/components/bni-automation/index.ts` — add one line:

```ts
export { BniConnectBanner } from "./BniConnectBanner";
```

- [ ] **Step 6: Commit**

```bash
git add src/components/bni-automation/BniConnectBanner.tsx src/components/bni-automation/BniConnectBanner.test.tsx src/components/bni-automation/index.ts
git commit -m "feat(bni-automation): add BniConnectBanner component"
```

---

### Task 2: Wire the banner into the dashboard layout

**Files:**
- Modify: `src/app/(dashboard)/layout.tsx`

**Interfaces:**
- Consumes: `BniConnectBanner` from Task 1 (`src/components/bni-automation/BniConnectBanner.tsx`, prop `chapterId: string | null`), `useChapterContext` from `src/contexts/ChapterContext.tsx` (already exports `selectedChapterId: string | null`).

- [ ] **Step 1: Confirm there is no existing test for this layout file**

Run: `find "src/app/(dashboard)" -maxdepth 1 -iname "*test*"`
Expected: no output (no existing layout test to break) — confirmed during planning; if this has changed, read whatever test exists before proceeding and update it instead of skipping this step.

- [ ] **Step 2: Wire the banner into the layout**

Modify `src/app/(dashboard)/layout.tsx`. Current relevant lines:

```tsx
"use client";

import { useState } from "react";
import { Sidebar } from "@/components/layout/Sidebar";
import { cn } from "@/lib/utils";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
```

Change the imports and add the `useChapterContext` call:

```tsx
"use client";

import { useState } from "react";
import { Sidebar } from "@/components/layout/Sidebar";
import { BniConnectBanner } from "@/components/bni-automation";
import { useChapterContext } from "@/contexts/ChapterContext";
import { cn } from "@/lib/utils";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { selectedChapterId } = useChapterContext();
```

Then, in the JSX, the current main-content block is:

```tsx
      {/* Main Content */}
      <div className="flex flex-col flex-1 lg:pl-64">
        <main className="flex-1 overflow-y-auto p-4 lg:p-6">{children}</main>
      </div>
```

Change it to render the banner above `{children}`, inside the `<main>` so it shares the same padding/scroll region as the page content:

```tsx
      {/* Main Content */}
      <div className="flex flex-col flex-1 lg:pl-64">
        <main className="flex-1 overflow-y-auto p-4 lg:p-6 space-y-4">
          <BniConnectBanner chapterId={selectedChapterId} />
          {children}
        </main>
      </div>
```

(The `space-y-4` on `<main>` adds spacing between the banner and the page content below it; individual pages already manage their own internal spacing via their own top-level `space-y-*` wrapper, e.g. `src/app/(dashboard)/traffic-lights/page.tsx:153`, so this doesn't conflict.)

- [ ] **Step 3: Type-check**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 4: Manually verify in the dev server**

Run: `npm run dev`, log in as a chapter with no `BniCredential` row (or one with `isValidated: false`), and confirm the banner appears above the page content on at least two different dashboard routes (e.g. `/traffic-lights` and `/members`). Then confirm it does NOT appear for a chapter whose credentials are validated (e.g. the Kronos chapter, which is already connected).

- [ ] **Step 5: Run the full test suite to confirm nothing else broke**

Run: `npx vitest run`
Expected: same pass count as before this task, plus the 6 new `BniConnectBanner` tests from Task 1.

- [ ] **Step 6: Commit**

```bash
git add "src/app/(dashboard)/layout.tsx"
git commit -m "feat(bni-automation): show BniConnectBanner on every dashboard page"
```

---

## Self-Review Notes

- **Spec coverage:** Design doc's two requirements — (1) component + gating logic, (2) wiring into the shared layout — map 1:1 to Task 1 and Task 2. The "not connected" = 404-or-`isValidated:false` rule from the design doc is directly tested in Task 1's Step 1 tests.
- **No placeholders:** every step has complete, runnable code.
- **Type consistency:** `chapterId: string | null` is used identically in the component prop (Task 1), the `useChapterContext` return type (`selectedChapterId: string | null`, confirmed in `src/contexts/ChapterContext.tsx:9`), and the wiring in Task 2 — no mismatch.
