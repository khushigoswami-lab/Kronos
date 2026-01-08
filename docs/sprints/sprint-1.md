# Sprint 1: Project Foundation

**Duration:** Weeks 1-2
**Sprint Goal:** Set up the complete development environment, authentication system, and database schema. By end of sprint, a user can log in as super admin.
**Status:** COMPLETED

---

## Sprint Overview

| Metric | Value |
|--------|-------|
| Total Work Packages | 7 |
| Estimated Hours | 26 |
| Priority Focus | Infrastructure & Auth |

---

## Work Packages

### WP-1.1: Project Initialization
**Type:** Technical Task
**Priority:** P0 (Blocker)
**Estimate:** 4 hours
**Status:** COMPLETED

**Description:**
Initialize the Next.js 14 project with all required dependencies and configuration.

**Tasks:**
- [x] Create Next.js 14 project with TypeScript, Tailwind, ESLint
- [x] Configure `tsconfig.json` with strict mode
- [x] Set up path aliases (`@/components`, `@/lib`, etc.)
- [x] Install core dependencies:
  ```bash
  npm install prisma @prisma/client next-auth bcrypt jsonwebtoken
  npm install @tanstack/react-query zod react-hook-form
  npm install date-fns papaparse recharts
  npm install -D @types/bcrypt @types/jsonwebtoken
  ```
- [x] Create `.env.example` with all required variables
- [x] Set up `.gitignore` properly
- [x] Create initial folder structure per PRD

**Acceptance Criteria:**
- [x] Project runs with `npm run dev`
- [x] No TypeScript or ESLint errors
- [x] Path aliases work (`@/lib/utils`)

**Files Created:**
- `package.json` (modified)
- `tsconfig.json` (modified)
- `.env.example`
- `src/app/layout.tsx`
- `src/app/page.tsx`
- `src/lib/utils.ts`

**Implementation Notes:**
- Used Next.js 16.1.1 (latest) with Tailwind v4
- npm naming restriction required lowercase project name

---

### WP-1.2: shadcn/ui Setup
**Type:** Technical Task
**Priority:** P0 (Blocker)
**Estimate:** 2 hours
**Status:** COMPLETED

**Description:**
Install and configure shadcn/ui component library with BNI theme colors.

**Tasks:**
- [x] Initialize shadcn/ui: `npx shadcn-ui@latest init`
- [x] Configure `components.json` for project structure
- [x] Install core components:
  ```bash
  npx shadcn-ui@latest add button input label card table
  npx shadcn-ui@latest add dialog dropdown-menu select tabs
  npx shadcn-ui@latest add form toast avatar badge separator
  ```
- [x] Update `tailwind.config.ts` with BNI colors (via globals.css CSS variables for Tailwind v4)
- [x] Update `globals.css` with CSS variables

**Acceptance Criteria:**
- [x] All shadcn components render without errors
- [x] BNI colors available via Tailwind classes
- [x] Dark mode disabled (BNI uses light theme)

**Files Created/Modified:**
- `components.json`
- `src/app/globals.css`
- `src/components/ui/*.tsx` (shadcn components)

**Implementation Notes:**
- Due to network issues with shadcn registry, components were manually created
- Tailwind v4 uses @theme inline syntax in globals.css instead of tailwind.config.ts

---

### WP-1.3: Database Schema Setup
**Type:** Technical Task
**Priority:** P0 (Blocker)
**Estimate:** 4 hours
**Status:** COMPLETED

**Description:**
Create complete Prisma schema with all entities defined in PRD.

**Tasks:**
- [x] Initialize Prisma: `npx prisma init`
- [x] Create complete schema in `prisma/schema.prisma`
- [x] Add indexes for common queries
- [x] Create Prisma client singleton (`src/lib/prisma.ts`)

**Acceptance Criteria:**
- [x] `npx prisma generate` succeeds
- [x] `npx prisma db push` creates tables
- [x] Prisma client imports work

**Files Created:**
- `prisma/schema.prisma`
- `src/lib/prisma.ts`

**Implementation Notes:**
- Used Prisma 5.22.0 (Prisma 7 had breaking changes with datasource URL)
- Schema includes all 7 models: User, Chapter, Member, RawActivityData, MonthlyScore, ScoringRule, ImportBatch
- All enums defined: UserRole, UserStatus, ChapterStatus, MemberStatus, ReportType, ImportSource, ColorStatus

---

### WP-1.4: Authentication Configuration
**Type:** Technical Task
**Priority:** P0 (Blocker)
**Estimate:** 6 hours
**Status:** COMPLETED

**Description:**
Implement NextAuth.js with credentials provider for email/password login.

**Tasks:**
- [x] Create NextAuth configuration (`src/lib/auth.ts`)
- [x] Create API route: `src/app/api/auth/[...nextauth]/route.ts`
- [x] Create session provider wrapper: `src/app/providers.tsx`
- [x] Create auth utility functions:
  - `hashPassword(password: string)`
  - `verifyPassword(password: string, hash: string)`
- [x] Create auth middleware for protected routes

**Acceptance Criteria:**
- [x] Login API endpoint works (`POST /api/auth/callback/credentials`)
- [x] Session persists after page refresh
- [x] Protected routes redirect to login

**Files Created:**
- `src/lib/auth.ts`
- `src/app/api/auth/[...nextauth]/route.ts`
- `src/app/providers.tsx`
- `src/lib/auth-utils.ts`
- `src/middleware.ts`
- `src/types/next-auth.d.ts` (type declarations)

**Implementation Notes:**
- Used NextAuth v5 beta (5.0.0-beta.30) which has different API than v4
- v5 uses `export const { handlers, signIn, signOut, auth } = NextAuth({...})` pattern
- Middleware uses `export { auth as middleware }` syntax
- Note: Next.js 16 shows deprecation warning for middleware - will migrate to "proxy" in future sprint

---

### WP-1.5: Login Page UI
**Type:** User Story
**Priority:** P0 (Blocker)
**Estimate:** 4 hours
**Status:** COMPLETED

**User Story:**
*As a chapter admin, I want to log in with my email and password so that I can access the dashboard.*

**Tasks:**
- [x] Create auth layout: `src/app/(auth)/layout.tsx`
  - Centered card layout
  - BNI branding at top
  - No sidebar
- [x] Create login page: `src/app/(auth)/login/page.tsx`
- [x] Create `LoginForm` component with:
  - Email input (required, email validation)
  - Password input (required, min 8 chars)
  - "Remember me" checkbox
  - Submit button with loading state
  - Error message display
  - Link to "Forgot Password"
- [x] Implement form validation with Zod + React Hook Form
- [x] Handle login submission with NextAuth `signIn()`
- [x] Redirect to dashboard on success

**Acceptance Criteria:**
- [x] Form validates email format
- [x] Form shows error for invalid credentials
- [x] Loading spinner shows during submission
- [x] Successful login redirects to `/traffic-lights`
- [x] Page is responsive (mobile-friendly)

**Files Created:**
- `src/app/(auth)/layout.tsx`
- `src/app/(auth)/login/page.tsx`
- `src/components/forms/LoginForm.tsx`
- `src/lib/validations/auth.ts`

---

### WP-1.6: Dashboard Layout Shell
**Type:** Technical Task
**Priority:** P1 (High)
**Estimate:** 4 hours
**Status:** COMPLETED

**Description:**
Create the main dashboard layout with sidebar navigation.

**Tasks:**
- [x] Create dashboard layout: `src/app/(dashboard)/layout.tsx`
- [x] Create `Sidebar` component:
  - Logo at top
  - Navigation links with icons (using Lucide React)
  - Active state highlighting
  - Collapsible on mobile
- [x] Create `Header` component:
  - Page title (dynamic)
  - Breadcrumbs
  - Mobile menu toggle
- [x] Create `UserMenu` component:
  - Avatar with initials
  - Dropdown with: Profile, Settings, Logout
- [x] Create placeholder pages for each route:
  - `/traffic-lights` (redirected from `/`)
  - `/evolution`
  - `/summary`
  - `/scoring-system`
  - `/upload`
  - `/settings`
  - `/members`
  - `/data-entry`

**Acceptance Criteria:**
- [x] Sidebar shows all navigation items
- [x] Active page is highlighted
- [x] User can navigate between pages
- [x] Mobile: sidebar collapses to hamburger menu
- [x] Logout button works

**Files Created:**
- `src/app/(dashboard)/layout.tsx`
- `src/app/(dashboard)/page.tsx` (redirect to traffic-lights)
- `src/app/(dashboard)/traffic-lights/page.tsx` (placeholder)
- `src/app/(dashboard)/evolution/page.tsx` (placeholder)
- `src/app/(dashboard)/summary/page.tsx` (placeholder)
- `src/app/(dashboard)/scoring-system/page.tsx` (placeholder)
- `src/app/(dashboard)/upload/page.tsx` (placeholder)
- `src/app/(dashboard)/settings/page.tsx` (placeholder)
- `src/app/(dashboard)/members/page.tsx` (placeholder)
- `src/app/(dashboard)/data-entry/page.tsx` (placeholder)
- `src/components/layout/Sidebar.tsx`
- `src/components/layout/Header.tsx`
- `src/components/layout/UserMenu.tsx`
- `src/constants/routes.ts`

---

### WP-1.7: Database Seeding & Super Admin
**Type:** Technical Task
**Priority:** P1 (High)
**Estimate:** 2 hours
**Status:** COMPLETED

**Description:**
Create database seed script to initialize super admin account and default scoring rules.

**Tasks:**
- [x] Create seed script: `prisma/seed.ts`
- [x] Seed super admin user (configurable via env vars)
- [x] Seed default global scoring rules (all 7 metrics)
- [x] Add seed script to `package.json` prisma config
- [x] Optional demo data with `CREATE_DEMO_DATA=true`

**Acceptance Criteria:**
- [x] Super admin can log in with seeded credentials
- [x] Default scoring rules exist in database
- [x] Seed is idempotent (can run multiple times)

**Files Created:**
- `prisma/seed.ts`

**Default Credentials:**
- Email: `admin@bnitlr.local` (or `SUPER_ADMIN_EMAIL` env var)
- Password: `admin123` (or `SUPER_ADMIN_PASSWORD` env var)

**Scoring Rules Seeded:**
| Metric | Max Score | Weight | Period |
|--------|-----------|--------|--------|
| attendance | 10 | 10% | weekly |
| one_to_ones | 20 | 20% | weekly |
| ceus | 10 | 10% | weekly |
| referrals | 25 | 25% | weekly |
| tyfcb | 5 | 5% | rolling_6_months |
| visitors | 25 | 25% | rolling_6_months |
| sponsors | 5 | 5% | rolling_6_months |

---

## Sprint Deliverables Summary

| Work Package | Est. Hours | Status | Deliverable |
|--------------|------------|--------|-------------|
| WP-1.1 | 4h | DONE | Next.js project initialized |
| WP-1.2 | 2h | DONE | shadcn/ui with BNI theme |
| WP-1.3 | 4h | DONE | Complete Prisma schema |
| WP-1.4 | 6h | DONE | NextAuth authentication |
| WP-1.5 | 4h | DONE | Login page UI |
| WP-1.6 | 4h | DONE | Dashboard layout shell |
| WP-1.7 | 2h | DONE | DB seeding + super admin |
| **Total** | **26h** | **COMPLETE** | |

---

## Sprint Definition of Done

- [x] Super admin can log in with email/password
- [x] Dashboard layout displays with navigation
- [x] All placeholder pages accessible
- [x] Database has all tables created
- [x] Default scoring rules seeded
- [x] No TypeScript errors
- [x] No ESLint errors
- [x] App runs without console errors

---

## How to Run

```bash
# Install dependencies
npm install

# Generate Prisma client
npm run db:generate

# Push schema to database (requires PostgreSQL)
npm run db:push

# Seed the database
npm run db:seed

# Start development server
npm run dev
```

---

## Dependencies

- PostgreSQL database must be running
- Node.js 18+ installed
- npm or yarn package manager

---

## Known Issues / Tech Debt

1. **Next.js 16 middleware deprecation**: The "middleware" file convention is deprecated. Should migrate to "proxy" convention in a future sprint.
2. **shadcn components manually created**: Due to network issues during setup, components were created manually. Consider re-running shadcn CLI when network is stable to ensure latest versions.

---

## Risks & Mitigations

| Risk | Likelihood | Impact | Mitigation | Outcome |
|------|------------|--------|------------|---------|
| Database connection issues | Medium | High | Test connection early, document setup | Mitigated |
| Auth configuration complexity | Medium | Medium | Follow NextAuth docs closely | Resolved - adapted to v5 API |
| TypeScript strict mode issues | Low | Low | Fix as encountered | No issues |
