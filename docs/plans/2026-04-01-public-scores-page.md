# Public Scores Page — Design

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Let chapter members view their TLR scores without logging in, via a shareable link.

**Architecture:** Token-based public URL. Chapter gets a `publicToken` field — the token in the URL is the auth. New `/public/[token]` route group with its own API endpoints, rate limiting, and no-index headers. Completely separate from the admin `/members` page which will later have full profile data.

**Tech Stack:** Next.js App Router, Prisma, Tailwind, existing scoring components

---

## URL Structure

```
/public/{publicToken}              → Score board (names + color)
/public/{publicToken}/{memberId}   → Individual score breakdown
```

Invalid token → 404 (not 401).

---

## Schema Change

Add to Chapter model:
```prisma
publicToken  String?  @unique
```

Generate on first access from admin settings: 24-char random alphanumeric string via `crypto.randomBytes(18).toString('base64url')`.

Admin can view/regenerate token in chapter settings.

---

## Pages

### 1. Score Board (`/public/[token]/page.tsx`)

- Validates token → finds chapter
- Fetches latest MonthlyScore for all active members
- Renders: chapter name, report period, table with columns:
  - Rank
  - Member Name
  - Total Score
  - Color Status (GREEN/AMBER/RED/GREY dot)
- Sortable by rank/name/score
- Click row → navigates to `/public/{token}/{memberId}`
- No pagination needed (< 100 members)

### 2. Individual Score (`/public/[token]/[memberId]/page.tsx`)

- Validates token → finds chapter
- Fetches member's MonthlyScore for rolling 6 months
- Renders: member name, color badge, then `LiveImprovementDashboard` component
- Back link to score board
- Shows ONLY: name, scores, metrics, improvement tips
- Shows NOTHING personal: no email, phone, company, address, DOB

---

## API Endpoints

### `GET /api/public/[token]/scores`

- Validates token → resolves chapterId
- Returns same structure as traffic-lights API but without auth
- Query params: startMonth, endMonth, sortBy, sortOrder
- Headers: `Cache-Control: private, no-store`, `X-Robots-Tag: noindex`

### `GET /api/public/[token]/members/[memberId]`

- Validates token → resolves chapterId
- Verifies member belongs to chapter
- Returns member name + MonthlyScore data for rolling 6 months
- Same no-cache/no-index headers

---

## Security

### Rate Limiting (in-memory)
- 30 requests/minute per IP for `/public/*` routes
- 429 response with `Retry-After` header when exceeded
- Simple Map<string, {count, resetTime}> — no external deps needed at this scale

### Middleware
- Add `/public/*` to auth exclusion list in middleware.ts
- Add `X-Robots-Tag: noindex, nofollow` header via middleware for `/public/*`

### robots.txt
- Create `src/app/robots.ts` with `Disallow: /public/`

### Token Security
- 24-char base64url = ~144 bits of entropy (unguessable)
- Admin can regenerate to revoke access
- Token validated server-side on every request

---

## What This Does NOT Include

- Member profile data (company, phone, email, address, etc.) — that's the separate `/members/{id}` admin page
- Login/auth for members — token URL is the access control
- File uploads, photos, videos — member profile feature, not scores
- Score editing — read-only public view

---

## Cloudflare Dashboard (Manual Steps)

After deployment:
1. Security > Bots → Enable Bot Fight Mode
2. Security > WAF → Rate Limiting: URL contains `/public/` → 30 req/min → Block 10 min
