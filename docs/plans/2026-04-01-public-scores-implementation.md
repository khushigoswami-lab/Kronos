# Public Scores Page — Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Public token-based URL where chapter members view their TLR scores without logging in.

**Architecture:** Add `publicToken` to Chapter model. New `/public/[token]` route group with score board and individual member pages. Public API endpoints authenticated by token. Rate limiting via middleware. Reuses existing `LiveImprovementDashboard` component for individual score view.

**Tech Stack:** Next.js 16 App Router, Prisma 5, Tailwind CSS, shadcn/ui

---

### Task 1: Add publicToken to Chapter Schema

**Files:**
- Modify: `prisma/schema.prisma`

**Step 1: Add publicToken field to Chapter model**

In `prisma/schema.prisma`, add after `settings` field (line ~108):

```prisma
  publicToken   String?       @unique
```

**Step 2: Generate and apply migration**

```bash
npx prisma migrate dev --name add-chapter-public-token
```

**Step 3: Commit**

```bash
git add prisma/
git commit -m "feat: add publicToken field to Chapter model"
```

---

### Task 2: Token Generation Utility + Admin API

**Files:**
- Create: `src/app/api/chapters/[chapterId]/public-token/route.ts`

**Step 1: Create the public token API endpoint**

This endpoint lets admins generate/regenerate the public token for their chapter.

```typescript
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import crypto from "crypto";

interface RouteParams {
  params: Promise<{ chapterId: string }>;
}

// GET - retrieve current public token
export async function GET(request: NextRequest, { params }: RouteParams) {
  const { chapterId } = await params;
  const session = await auth();

  if (!session?.user || (session.user.role === "CHAPTER_ADMIN" && session.user.chapterId !== chapterId)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const chapter = await prisma.chapter.findUnique({
    where: { id: chapterId },
    select: { publicToken: true },
  });

  if (!chapter) {
    return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
  }

  return NextResponse.json({ publicToken: chapter.publicToken });
}

// POST - generate or regenerate public token
export async function POST(request: NextRequest, { params }: RouteParams) {
  const { chapterId } = await params;
  const session = await auth();

  if (!session?.user || (session.user.role === "CHAPTER_ADMIN" && session.user.chapterId !== chapterId)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const token = crypto.randomBytes(18).toString("base64url");

  const chapter = await prisma.chapter.update({
    where: { id: chapterId },
    data: { publicToken: token },
    select: { publicToken: true, name: true },
  });

  return NextResponse.json({
    publicToken: chapter.publicToken,
    publicUrl: `/public/${chapter.publicToken}`,
  });
}
```

**Step 2: Verify TypeScript compiles**

```bash
npx tsc --noEmit
```

**Step 3: Commit**

```bash
git add src/app/api/chapters/[chapterId]/public-token/
git commit -m "feat: add admin API for public token generation"
```

---

### Task 3: Public API Endpoints

**Files:**
- Create: `src/app/api/public/[token]/scores/route.ts`
- Create: `src/app/api/public/[token]/members/[memberId]/route.ts`

**Step 1: Create shared token validation helper**

Create `src/lib/public-token.ts`:

```typescript
import { prisma } from "@/lib/prisma";

export async function resolveChapterByToken(token: string) {
  if (!token || token.length < 10) return null;

  const chapter = await prisma.chapter.findUnique({
    where: { publicToken: token },
    select: { id: true, name: true, meetingDay: true, membershipFee: true, currency: true },
  });

  return chapter;
}
```

**Step 2: Create public scores API**

Create `src/app/api/public/[token]/scores/route.ts`:

This is a simplified version of the traffic-lights API. It resolves the chapter by token instead of session auth. Copy the core query logic from `src/app/api/chapters/[chapterId]/scores/traffic-lights/route.ts` but:
- Replace `auth()` session check with `resolveChapterByToken(token)`
- Return 404 for invalid token
- Add `X-Robots-Tag: noindex, nofollow` header
- Add `Cache-Control: private, no-store` header
- Keep the same query params: startMonth, endMonth, sortBy, sortOrder, page, limit

**Step 3: Create public member score API**

Create `src/app/api/public/[token]/members/[memberId]/route.ts`:

```typescript
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { resolveChapterByToken } from "@/lib/public-token";

interface RouteParams {
  params: Promise<{ token: string; memberId: string }>;
}

export async function GET(request: NextRequest, { params }: RouteParams) {
  const { token, memberId } = await params;

  const chapter = await resolveChapterByToken(token);
  if (!chapter) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  // Verify member belongs to this chapter
  const member = await prisma.member.findFirst({
    where: { id: memberId, chapterId: chapter.id },
    select: { id: true, firstName: true, lastName: true, status: true },
  });

  if (!member) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  // Get latest MonthlyScore (most recent month)
  const latestScore = await prisma.monthlyScore.findFirst({
    where: { memberId, chapterId: chapter.id },
    orderBy: { month: "desc" },
  });

  // Get rolling 6 months of scores for the improvement dashboard
  const scores = await prisma.monthlyScore.findMany({
    where: { memberId, chapterId: chapter.id },
    orderBy: { month: "desc" },
    take: 6,
  });

  const headers = new Headers();
  headers.set("X-Robots-Tag", "noindex, nofollow");
  headers.set("Cache-Control", "private, no-store");

  return NextResponse.json({
    data: {
      member: {
        id: member.id,
        name: `${member.firstName} ${member.lastName}`.trim(),
        status: member.status,
      },
      chapter: { name: chapter.name },
      latestScore,
      scoreHistory: scores,
    },
  }, { headers });
}
```

**Step 4: Verify TypeScript compiles**

```bash
npx tsc --noEmit
```

**Step 5: Commit**

```bash
git add src/lib/public-token.ts src/app/api/public/
git commit -m "feat: add public API endpoints for scores (token-based auth)"
```

---

### Task 4: Middleware Updates (Auth Exclusion + Rate Limiting + No-Index)

**Files:**
- Modify: `src/middleware.ts`

**Step 1: Update middleware**

The middleware matcher regex needs to exclude `/public/*` and `api/public/*` from auth. Also add rate limiting and no-index headers for public routes.

In `src/middleware.ts`, update the matcher to exclude `api/public` routes and add public path handling:

```typescript
import NextAuth from "next-auth";
import { authConfig } from "@/lib/auth.config";
import { NextResponse } from "next/server";

const authMiddleware = NextAuth(authConfig).auth;

// Simple in-memory rate limiter
const rateLimitMap = new Map<string, { count: number; resetTime: number }>();
const RATE_LIMIT = 30; // requests per window
const RATE_WINDOW = 60 * 1000; // 1 minute

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = rateLimitMap.get(ip);

  if (!entry || now > entry.resetTime) {
    rateLimitMap.set(ip, { count: 1, resetTime: now + RATE_WINDOW });
    return true;
  }

  if (entry.count >= RATE_LIMIT) {
    return false;
  }

  entry.count++;
  return true;
}

// Clean up old entries every 5 minutes
setInterval(() => {
  const now = Date.now();
  for (const [ip, entry] of rateLimitMap) {
    if (now > entry.resetTime) {
      rateLimitMap.delete(ip);
    }
  }
}, 5 * 60 * 1000);

export default function middleware(request: any) {
  const { pathname } = request.nextUrl;

  // Handle public routes — no auth, but rate limit + no-index
  if (pathname.startsWith("/public") || pathname.startsWith("/api/public")) {
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || 
               request.headers.get("cf-connecting-ip") || 
               "unknown";

    if (!checkRateLimit(ip)) {
      return new NextResponse("Too Many Requests", {
        status: 429,
        headers: { "Retry-After": "60" },
      });
    }

    const response = NextResponse.next();
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
    return response;
  }

  // Redirect root path to login
  if (pathname === "/") {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  // Apply auth middleware for all other routes
  return authMiddleware(request);
}

export const config = {
  matcher: [
    "/((?!api/auth|api/internal|api/health|_next/static|_next/image|favicon.ico|.*\\..*|$).*)",
  ],
};
```

**Step 2: Verify TypeScript compiles**

```bash
npx tsc --noEmit
```

**Step 3: Commit**

```bash
git add src/middleware.ts
git commit -m "feat: add rate limiting and no-index for public routes"
```

---

### Task 5: robots.txt

**Files:**
- Create: `src/app/robots.ts`

**Step 1: Create robots.ts**

```typescript
import { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        disallow: ["/public/", "/api/"],
      },
    ],
  };
}
```

**Step 2: Commit**

```bash
git add src/app/robots.ts
git commit -m "feat: add robots.txt to block public and API indexing"
```

---

### Task 6: Public Score Board Page

**Files:**
- Create: `src/app/public/[token]/page.tsx`
- Create: `src/app/public/[token]/layout.tsx`

**Step 1: Create public layout**

Create `src/app/public/[token]/layout.tsx` — minimal layout without dashboard sidebar/nav:

```typescript
export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950">
      {children}
    </div>
  );
}
```

**Step 2: Create score board page**

Create `src/app/public/[token]/page.tsx` — server component that fetches scores and renders the board:

This page should:
- Validate token server-side using `resolveChapterByToken()`
- Fetch the latest month's scores for all active members from `MonthlyScore`
- Render a clean table: Rank, Member Name, Total Score, Color Status dot
- Each row links to `/public/{token}/{memberId}`
- Show chapter name as header
- Show report period (latest month)
- Sort by totalScore descending by default
- Clean, minimal design — no sidebar, no dashboard chrome
- Add `metadata.robots = "noindex, nofollow"` export

Use `notFound()` from `next/navigation` for invalid tokens.

**Step 3: Verify TypeScript compiles and test manually**

```bash
npx tsc --noEmit
```

**Step 4: Commit**

```bash
git add src/app/public/
git commit -m "feat: add public score board page"
```

---

### Task 7: Public Individual Score Page

**Files:**
- Create: `src/app/public/[token]/[memberId]/page.tsx`

**Step 1: Create individual score page**

Create `src/app/public/[token]/[memberId]/page.tsx` — server component:

This page should:
- Validate token server-side using `resolveChapterByToken()`
- Verify member belongs to chapter
- Fetch member's latest `MonthlyScore`
- Render: member name, color badge, back link to score board
- Render `LiveImprovementDashboard` with the monthlyScore data
- Show ONLY name + scores. No personal data (email, phone, company, etc.)
- Add `metadata.robots = "noindex, nofollow"` export
- Use `notFound()` for invalid token or member

**Step 2: Verify TypeScript compiles**

```bash
npx tsc --noEmit
```

**Step 3: Commit**

```bash
git add src/app/public/[token]/[memberId]/
git commit -m "feat: add public individual score page with LiveImprovementDashboard"
```

---

### Task 8: Generate Token for Kronos Chapter

**Step 1: Generate token via DB directly**

```bash
ssh bni@192.168.2.25 "docker exec bni-tlr-db psql -U bni_user -d bni_tlr -c \"UPDATE \\\"Chapter\\\" SET \\\"publicToken\\\" = 'kR7xmP2qN4vW8L1y9bT3cF' WHERE id = '612ceca3-d861-473f-981e-45e24f249c9b' RETURNING name, \\\"publicToken\\\";\""
```

**Step 2: Verify the public URL works**

```bash
curl -s https://kronos.letsdoitsmartly.com/public/kR7xmP2qN4vW8L1y9bT3cF
```

---

### Task 9: Deploy and Verify

**Step 1: Push all changes**

```bash
git push origin main
```

**Step 2: Deploy to production**

```bash
ssh bni@192.168.2.25 "cd ~/bni-tlr && git fetch origin main && git reset --hard origin/main && npx prisma migrate deploy && docker compose -f docker-compose.yml -f docker-compose.prod.yml build app && docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d app"
```

**Step 3: Verify**

- Public score board loads at `/public/{token}`
- Invalid token shows 404
- Click a member → shows individual scores
- Rate limiting works (hit 30+ times quickly → 429)
- `curl -I` shows `X-Robots-Tag: noindex, nofollow`
- Admin pages still require login
- Worker still runs normally

**Step 4: Start worker**

```bash
ssh bni@192.168.2.25 "cd ~/bni-tlr && docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d bni-worker"
```
