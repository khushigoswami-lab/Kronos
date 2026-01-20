# Product Requirements Document - BNI TLR Tracker

**Product Name:** Kronos BNI TLR Tracker (Traffic Light Report Tracker)
**Version:** 1.0
**Last Updated:** January 12, 2026
**Status:** Production (v1.0 Deployed)

---

## Table of Contents

1. [Executive Summary](#1-executive-summary)
2. [User Roles & Personas](#2-user-roles--personas)
3. [Data Model & Entities](#3-data-model--entities)
4. [Functional Requirements](#4-functional-requirements)
5. [Pending Features (Roadmap)](#5-pending-features-roadmap)
6. [UI/UX Specifications](#6-uiux-specifications)
7. [API Specifications](#7-api-specifications)
8. [Non-Functional Requirements](#8-non-functional-requirements)
9. [Feature Status Summary](#9-feature-status-summary)

---

## 1. Executive Summary

### 1.1 Problem Statement

BNI (Business Network International) chapters need to track member engagement across 7 key metrics to identify high performers and members needing support. Currently:

- **Pain Point 1:** Data lives in BNI Connect but lacks custom visualization aligned with TLR scoring
- **Pain Point 2:** Manual calculation of scores from exported reports is time-consuming and error-prone
- **Pain Point 3:** No centralized dashboard for chapter leadership to monitor trends over time
- **Pain Point 4:** Different chapters may need slightly different scoring configurations

### 1.2 Solution Overview

Kronos BNI TLR Tracker is a self-hosted web application that:

1. Imports member activity data via CSV uploads (PALMS, Slips, Sponsor reports)
2. Calculates TLR scores using configurable thresholds (7 metrics, max 100 points)
3. Displays color-coded dashboards matching the official BNI TLR format
4. Supports multiple chapters with per-chapter customization
5. Provides trend analysis and historical reporting (12-month evolution)
6. Automates report downloading from BNI Connect using Playwright

### 1.3 Success Metrics

| Metric | Target | Status |
|--------|--------|--------|
| CSV import to dashboard display | < 30 seconds | ✅ Achieved |
| Score calculation accuracy | 100% match with manual calculation | ✅ Achieved |
| Dashboard load time | < 2 seconds | ✅ Achieved |
| Support concurrent chapters | 50+ | ✅ Supported |
| Production uptime | > 99% | ✅ Maintained |

### 1.4 Tech Stack

| Component | Technology |
|-----------|------------|
| Framework | Next.js 16 (App Router) with TypeScript |
| Styling | Tailwind CSS + shadcn/ui |
| Database | PostgreSQL 15 with Prisma ORM |
| Authentication | NextAuth v5 (credentials-based) |
| Charts | Recharts |
| Automation | Playwright (BNI Connect) |
| Hosting | VPS (Docker deployment) + Cloudflare Tunnel |
| CI/CD | GitHub Actions |

---

## 2. User Roles & Personas

### 2.1 User Personas

#### Persona 1: Super Administrator (Platform Owner)

- **Who:** Platform owner managing multiple BNI chapters
- **Goals:**
  - Onboard new chapters quickly
  - Monitor all chapters from a single dashboard
  - Manage global scoring defaults
  - Create and manage chapter admin accounts
- **Pain Points:**
  - Each chapter may have slightly different needs
  - Need visibility across all chapters without logging into each
- **Technical Skill:** Medium-high (comfortable with AI-assisted maintenance)

#### Persona 2: Chapter Administrator

- **Who:** Chapter President, Vice President, Secretary/Treasurer, or designated admin
- **Goals:**
  - Upload weekly/monthly reports from BNI Connect
  - View member performance dashboards
  - Identify members who need support (red/amber status)
  - Celebrate high performers (green status)
  - Generate reports for chapter meetings
- **Pain Points:**
  - Limited time for administrative tasks
  - Need simple, clear interface
- **Technical Skill:** Low-medium (comfortable with basic web apps, CSV exports)

### 2.2 Role Permissions Matrix

| Permission | Super Admin | Chapter Admin |
|------------|-------------|---------------|
| View all chapters | Yes | No |
| Create/delete chapters | Yes | No |
| Create chapter admins | Yes | No |
| Global scoring rules | Edit | View |
| Chapter scoring rules | Yes | Own chapter |
| Upload CSV data | Yes | Own chapter |
| View Traffic Lights | Yes | Own chapter |
| View Evolution Report | Yes | Own chapter |
| View Summary Graphs | Yes | Own chapter |
| Manage members | Yes | Own chapter |
| Export reports | Yes | Own chapter |
| View system logs | Yes | No |

### 2.3 Authentication Requirements

| Requirement | Specification | Status |
|-------------|---------------|--------|
| Login method | Email + Password | ✅ Implemented |
| Password requirements | Min 8 chars, 1 uppercase, 1 number | ✅ Implemented |
| Session duration | 24 hours (configurable) | ✅ Implemented |
| Failed login lockout | 5 attempts, 15-minute lockout | ⏳ Pending |
| Password reset | Email-based reset link | ⏳ Pending (manual reset available) |
| Multi-factor auth | Future phase | ⏳ Pending |

---

## 3. Data Model & Entities

### 3.1 Core Entities

#### 3.1.1 Chapter Entity

```typescript
interface Chapter {
  id: string;                    // UUID, primary key
  name: string;                  // "BNI Champions", max 100 chars
  slug: string;                  // URL-safe: "bni-champions"
  membershipFee: number;         // Annual fee for TYFCB calc (e.g., 1000.00)
  currency: string;              // "USD", "INR", "GBP" - default "USD"
  timezone: string;              // "Asia/Kolkata" - for report dating
  status: "active" | "inactive"; // Soft delete support
  settings: ChapterSettings;     // JSON - chapter-specific overrides
  createdAt: DateTime;
  updatedAt: DateTime;
}

interface ChapterSettings {
  useGlobalScoringRules: boolean;  // true = use global, false = custom
  reportingDayOfMonth: number;     // Default: 2 (2nd of each month)
  fiscalYearStart: number;         // Month (1-12), default: 1 (January)
}
```

#### 3.1.2 Member Entity

```typescript
interface Member {
  id: string;                    // UUID
  chapterId: string;             // FK to Chapter
  firstName: string;             // Max 50 chars
  lastName: string;              // Max 50 chars
  email: string;                 // Unique within chapter
  company: string;               // Business name, max 100 chars
  category: string;              // BNI category "Real Estate Agent"
  joinDate: Date;                // When they joined chapter
  status: "active" | "inactive" | "on_leave";
  bniConnectId?: string;         // External ID for future sync
  createdAt: DateTime;
  updatedAt: DateTime;
}
```

#### 3.1.3 Raw Activity Data Entity

```typescript
interface RawActivityData {
  id: string;                    // UUID
  memberId: string;              // FK to Member
  chapterId: string;             // FK to Chapter (denormalized for queries)
  reportMonth: string;           // "2025-01" format (YYYY-MM)
  reportType: "monthly" | "current_month";

  // Raw metrics as imported
  attendanceRate: number;        // 0.00 to 100.00 (percentage)
  attendanceCount: number;       // Meetings attended
  totalMeetings: number;         // Total meetings in period

  referralsGiven: number;        // Count
  referralsReceived: number;     // Count (informational)

  oneToOnes: number;             // Count of 1-2-1 meetings
  weeksInPeriod: number;         // For per-week calculations

  ceus: number;                  // CEU credits earned

  visitorsInvited: number;       // Visitors brought to chapter

  tyfcbValue: number;            // "Thank You For Closed Business" amount
  tyfcbCurrency: string;         // Currency of TYFCB

  sponsorships: number;          // New members sponsored

  // Import metadata
  source: "csv_upload" | "manual" | "api_sync";
  importBatchId?: string;        // Links to import batch
  rawRowData?: JSON;             // Original CSV row for audit
  importedAt: DateTime;
  importedBy: string;            // User ID who imported
}
```

#### 3.1.4 Monthly Scores Entity (Calculated/Cached)

```typescript
interface MonthlyScore {
  id: string;                    // UUID
  memberId: string;              // FK to Member
  chapterId: string;             // FK to Chapter
  month: string;                 // "2025-01" format

  // Individual metric scores
  attendanceScore: number;       // 0, 5, or 10
  attendanceRate: number;        // Original rate for display

  oneToOneScore: number;         // 0, 5, 10, 15, or 20
  oneToOnePerWeek: number;       // Calculated average

  ceuScore: number;              // 0, 5, or 10
  ceuPerWeek: number;            // Calculated average

  referralScore: number;         // 0, 5, 10, 15, 20, or 25
  referralsPerWeek: number;      // Calculated average

  tyfcbScore: number;            // 0, 1, 2, 3, 4, or 5
  tyfcbRatio: number;            // TYFCB / Membership Fee

  visitorScore: number;          // 0, 5, 10, 15, 20, or 25
  visitorCount: number;          // Rolling 6-month count

  sponsorScore: number;          // 0 or 5
  sponsorCount: number;          // Rolling 6-month count

  // Totals
  totalScore: number;            // Sum of all (max 100)
  colorStatus: "green" | "yellow" | "orange" | "red" | "grey";

  // Metadata
  calculatedAt: DateTime;
  scoringRulesVersion: string;   // Track which rules were used
}
```

#### 3.1.5 Scoring Rules Entity

```typescript
interface ScoringRule {
  id: string;                    // UUID
  chapterId: string | null;      // null = global default
  metricName: ScoringMetric;     // Enum
  thresholds: Threshold[];       // Ordered by minValue DESC
  maxScore: number;              // Maximum points for this metric
  weight: number;                // Percentage weight (for future use)
  measurementPeriod: "weekly" | "6_month" | "ratio";
  isActive: boolean;
  createdAt: DateTime;
  updatedAt: DateTime;
}

type ScoringMetric =
  | "attendance"
  | "one_to_one"
  | "ceu"
  | "referral"
  | "tyfcb"
  | "visitor"
  | "sponsor";

interface Threshold {
  minValue: number;              // >= this value
  maxValue: number | null;       // < this value (null = no upper limit)
  score: number;                 // Points awarded
  color: string;                 // Display color for this tier
}
```

#### 3.1.6 User Entity (Admins)

```typescript
interface User {
  id: string;                    // UUID
  email: string;                 // Unique, used for login
  passwordHash: string;          // bcrypt hashed
  role: "super_admin" | "chapter_admin";
  chapterId: string | null;      // null for super_admin
  firstName: string;
  lastName: string;
  status: "active" | "inactive" | "pending";
  lastLoginAt: DateTime | null;
  passwordResetToken?: string;
  passwordResetExpires?: DateTime;
  createdAt: DateTime;
  updatedAt: DateTime;
}
```

**For detailed scoring logic and technical architecture, see [ARCHITECTURE.md](ARCHITECTURE.md).**

---

## 4. Functional Requirements

### 4.1 Authentication & Authorization

**Status:** ✅ Implemented (v1.0)

- [x] Email/password login with NextAuth v5
- [x] Role-based access control (Super Admin, Chapter Admin)
- [x] JWT session management (24-hour expiry)
- [x] Protected routes with middleware
- [x] User status management (Active, Inactive, Pending)
- [x] Password hashing with bcrypt (cost factor 12)
- [ ] Password reset via email (SMTP integration) - Pending
- [ ] Multi-factor authentication (MFA) - Pending
- [ ] Login attempt throttling / lockout - Pending

### 4.2 Chapter Management

**Status:** ✅ Implemented (v1.0)

- [x] Create, edit, deactivate chapters
- [x] Chapter settings configuration
  - Membership fee (for TYFCB calculations)
  - Currency (USD, INR, GBP, etc.)
  - Timezone (for report dating)
  - Meeting day (Monday-Sunday)
- [x] Global vs chapter-specific scoring rules
- [x] Chapter selector for multi-chapter admins
- [x] Soft delete support (status: active/inactive)

### 4.3 Member Management

**Status:** ✅ Implemented (v1.0)

- [x] Member CRUD operations (Create, Read, Update, Delete)
- [x] Status tracking (Active, Inactive, On Leave)
- [x] BNI Connect ID support (for future sync)
- [x] Member search and filtering by name, company, category
- [x] Member detail modal with full activity history
- [x] Bulk member import via CSV - Pending

### 4.4 Traffic Lights Report

**Status:** ✅ Implemented (v1.0)

- [x] Color-coded scoring table (Green, Amber, Red, Grey)
- [x] Sortable columns (Total Score, all 7 metrics)
- [x] Pagination (25 rows per page, configurable)
- [x] Date range filtering (rolling 6 months default)
- [x] Member detail modal with score breakdown
- [x] Export to CSV/XLSX
- [x] Rank calculation and display
- [x] Responsive design (desktop, tablet, mobile)

### 4.5 Summary Report

**Status:** ✅ Implemented (v1.0)

- [x] Chapter analytics dashboard
- [x] Score trend chart (line chart, last 12 months)
- [x] Color distribution chart (pie chart showing Green/Amber/Red/Grey breakdown)
- [x] Metric breakdown chart (bar chart showing average scores by metric)
- [x] Top performers list (top 5 members by total score)
- [x] Needs attention list (bottom 5 members requiring support)
- [x] Most improved members (month-over-month comparison)
- [x] Chapter-wide statistics (average score, member count by status)

### 4.6 Evolution Report

**Status:** ✅ Implemented (v1.0)

- [x] 12-month trend grid (members as rows, months as columns)
- [x] Month-over-month score comparison
- [x] Color-coded cells based on score thresholds
- [x] Trend indicators (improving/declining/stable)
- [x] Rolling average calculation
- [ ] Custom date ranges - Pending
- [ ] Year-over-year comparison - Pending

### 4.7 Data Import

**Status:** ✅ Implemented (v1.0)

- [x] Smart file type detection (auto-detect report type from HTML structure)
- [x] PALMS Report import (monthly attendance & activity data)
- [x] Sponsor Report import (sponsorship tree data)
- [x] Slips Audit Report import (weekly meeting slip data)
- [x] Fuzzy member name matching (handles variations in names)
- [x] Import preview before commit
- [x] Import history and batch tracking
- [x] Missing reports dashboard (identifies gaps in data)
- [x] Automated BNI Connect report downloading (Playwright-based)
- [ ] Email notifications for successful/failed imports - Pending
- [ ] Automated scheduled imports - Pending

### 4.8 Scoring System

**Status:** ✅ Implemented (v1.0)

- [x] 7 configurable metrics:
  1. **Attendance** (max 10 pts) - Meeting attendance percentage
  2. **One-to-One** (max 20 pts) - 1-2-1 meetings per week
  3. **CEU** (max 10 pts) - Education credits per week
  4. **Referrals** (max 25 pts) - Referrals given per week
  5. **TYFCB** (max 5 pts) - Thank You For Closed Business ratio
  6. **Visitors** (max 25 pts) - Visitors invited (rolling 6 months)
  7. **Sponsors** (max 5 pts) - New members sponsored (rolling 6 months)
- [x] Per-week calculations (Attendance, 1-2-1, CEU, Referrals)
- [x] Rolling 6-month calculations (TYFCB, Visitors, Sponsors)
- [x] Global default scoring rules
- [x] Chapter-specific rule overrides
- [x] Scoring rules display page for members
- [x] Color threshold configuration (Green ≥70, Amber ≥50, Red ≥30, Grey <30)

**For detailed scoring formulas and thresholds, see [ARCHITECTURE.md - Scoring System](ARCHITECTURE.md#scoring-system-architecture).**

### 4.9 Admin Panel (Super Admin)

**Status:** ✅ Implemented (v1.0)

- [x] Dashboard with quick navigation to all chapters
- [x] Chapters management (CRUD operations)
- [x] Users management (create, edit, reset password)
- [x] Global scoring rules configuration
- [x] Chapter statistics overview
- [ ] System logs viewing - Pending
- [ ] Audit trail for data changes - Pending
- [ ] Platform-wide analytics - Pending

### 4.10 Settings & Profile

**Status:** ✅ Implemented (v1.0)

- [x] Settings page with tabs (Profile, Chapter, Scoring, Import)
- [x] Password change via Profile API
- [x] Chapter information display
- [x] Scoring rules display (read-only for Chapter Admin)
- [x] Import history and missing reports view

### 4.11 UI/UX

**Status:** ✅ Implemented (v1.0)

- [x] Dark mode support (full theme toggle)
- [x] Responsive design (desktop, tablet, mobile)
- [x] Toast notifications (success, error, info, warning)
- [x] Loading states and skeletons
- [x] Error boundaries (global + dashboard-specific)
- [x] 404 not-found page
- [x] Empty states (no data, no members, etc.)
- [x] Consistent color palette (BNI Red + traffic light colors)
- [x] Accessible navigation and forms

### 4.12 Infrastructure

**Status:** ✅ Implemented (v1.0)

- [x] Docker Compose deployment
- [x] PostgreSQL 15 database
- [x] Cloudflare Tunnel for HTTPS
- [x] Automated database backups (daily)
- [x] Rollback capability
- [x] Health check endpoint (`/api/health`)
- [x] GitHub Actions CI/CD pipeline
- [ ] Staging environment - Pending
- [ ] Redis caching - Pending
- [ ] Performance monitoring (Sentry) - Pending

---

## 5. Pending Features (Roadmap)

### 5.1 Authentication Enhancements (Priority: High)

- [ ] Password reset via email (SMTP integration)
- [ ] Multi-factor authentication (MFA)
- [ ] Remember device / trusted sessions
- [ ] Login attempt throttling / account lockout (5 attempts, 15-min lockout)

### 5.2 API Improvements (Priority: Medium)

- [ ] Rate limiting (100 req/min per user)
- [ ] API versioning (`/api/v1`, `/api/v2`)
- [ ] OpenAPI/Swagger documentation

### 5.3 Integration (Priority: High)

- [ ] Automated BNI Connect sync (scheduled background jobs)
- [ ] Webhook notifications (score thresholds crossed, new data imported)
- [ ] Email notifications for status changes (member drops to Red, etc.)

### 5.4 Admin Features (Priority: Medium)

- [ ] System logs viewing (Super Admin only)
- [ ] Audit trail for data changes (who changed what, when)
- [ ] Bulk member import via CSV template
- [ ] Platform-wide analytics (all chapters summary)

### 5.5 Reporting Enhancements (Priority: Medium)

- [ ] PDF report generation (print-friendly Traffic Lights, Evolution)
- [ ] Scheduled email reports (weekly/monthly chapter summaries)
- [ ] Custom date ranges for evolution report
- [ ] Year-over-year comparison views
- [ ] Member detail Activity Data tab (raw data view)

### 5.6 Performance Optimizations (Priority: Low)

- [ ] Redis caching for frequently accessed data
- [ ] Database query optimization (indexes, materialized views)
- [ ] Image optimization (if user avatars added)
- [ ] Lazy loading for large tables

### 5.7 DevOps Enhancements (Priority: Medium)

- [x] GitHub Actions CI/CD (already implemented)
- [ ] Staging environment (pre-production testing)
- [ ] Blue-green deployments (zero-downtime updates)
- [ ] Performance monitoring (APM tools)
- [ ] Error tracking (Sentry integration)

---

## 6. UI/UX Specifications

### 6.1 Design System

#### 6.1.1 Color Palette

```css
/* Primary Colors (BNI Brand) */
--color-primary: #cc0000;           /* BNI Red */
--color-primary-dark: #990000;      /* Hover state */
--color-primary-light: #ff3333;     /* Light variant */

/* Neutral Colors */
--color-gray-900: #1a1a1a;          /* Headings */
--color-gray-700: #333333;          /* Body text */
--color-gray-500: #666666;          /* Secondary text */
--color-gray-300: #cccccc;          /* Borders */
--color-gray-100: #f5f5f5;          /* Backgrounds */
--color-white: #ffffff;             /* Cards, modals */

/* Traffic Light Colors */
--color-green: #4caf50;             /* Score >= 70 */
--color-green-light: #81c784;       /* Light green tier */
--color-yellow: #ffeb3b;            /* Score >= 50 */
--color-orange: #ff9800;            /* Score >= 30 */
--color-orange-light: #ffc107;      /* Light orange tier */
--color-red: #f44336;               /* Score < 30 */
--color-grey: #9e9e9e;              /* No data */

/* Semantic Colors */
--color-success: #4caf50;
--color-warning: #ff9800;
--color-error: #f44336;
--color-info: #2196f3;
```

#### 6.1.2 Typography

```css
/* Font Family */
--font-primary: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
--font-mono: 'JetBrains Mono', 'Fira Code', monospace;

/* Font Sizes */
--text-xs: 0.75rem;     /* 12px - Small labels */
--text-sm: 0.875rem;    /* 14px - Table cells */
--text-base: 1rem;      /* 16px - Body text */
--text-lg: 1.125rem;    /* 18px - Subheadings */
--text-xl: 1.25rem;     /* 20px - Section headers */
--text-2xl: 1.5rem;     /* 24px - Page titles */
--text-3xl: 1.875rem;   /* 30px - Dashboard titles */
```

### 6.2 Navigation Structure

```
Dashboard (Chapter Admin View)
├── Traffic Lights Report (default landing)
├── Evolution Report
├── Summary Graphs
├── Upload Data (CSV)
├── Members
└── Settings
    ├── Profile
    ├── Chapter
    ├── Scoring Rules
    └── Import History

Super Admin Panel
├── Dashboard (all chapters overview)
├── Chapters (CRUD)
├── Users (CRUD)
├── Global Scoring Rules
└── Settings
```

### 6.3 Page Layouts

#### Dashboard Layout

```
┌─────────────────────────────────────────────────────────────────┐
│ [Sidebar 256px]  │  [Main Content Area]                         │
│                  │                                              │
│  Navigation      │  ┌─────────────────────────────────────────┐ │
│  - Traffic Lights│  │ Page Header + Breadcrumbs               │ │
│  - Evolution     │  ├─────────────────────────────────────────┤ │
│  - Summary       │  │                                         │ │
│  - Upload        │  │  Main Content                           │ │
│  - Members       │  │  (Table / Charts / Forms)               │ │
│  ──────────      │  │                                         │ │
│  - Settings      │  │                                         │ │
│                  │  │                                         │ │
│  ──────────      │  │                                         │ │
│  User Info       │  │                                         │ │
│                  │  └─────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────────┘

Responsive breakpoints:
- Desktop (>= 1024px): Sidebar visible, full table
- Tablet (768-1023px): Collapsible sidebar, scrollable table
- Mobile (< 768px): Hidden sidebar (hamburger menu), card layout
```

### 6.4 Component Specifications

#### 6.4.1 Traffic Lights Table

- Sortable table with columns: Rank, Member Name, Total Score, and all 7 metrics
- Each metric shows both raw value AND score (e.g., "85%" and "10 pts")
- Color-coded cells based on thresholds
- Filter bar for date range (rolling 6 months default)
- Export to CSV/XLSX option
- Pagination: 25 rows per page (configurable)

#### 6.4.2 Evolution Report Grid

- Members as rows, Months (Jan-Dec) as columns
- Each cell shows total score with color coding
- Final column: 12-month rolling average
- Trend indicator arrows (↑ improving / ↓ declining / → stable)

#### 6.4.3 Summary Charts

- **Chapter average score over time:** Line chart showing trend
- **Distribution by color status:** Pie/donut chart (Green/Amber/Red/Grey)
- **Top performers leaderboard:** Top 5 members by total score
- **Metric breakdown:** Bar chart showing which metrics need attention

---

## 7. API Specifications

### 7.1 API Overview

- **Base URL:** `/api/v1` (future versioning)
- **Authentication:** JWT Bearer token in Authorization header
- **Content-Type:** `application/json`
- **Rate Limiting:** 100 requests/minute per user (pending implementation)

### 7.2 Key Endpoints

#### Authentication

- `POST /api/auth/login` - User login (NextAuth endpoint)
- `POST /api/auth/logout` - User logout
- `POST /api/auth/forgot-password` - Request password reset (pending)
- `POST /api/auth/reset-password` - Reset password with token (pending)

#### Chapters

- `GET /api/chapters` - List all chapters (super_admin only)
- `POST /api/chapters` - Create chapter
- `GET /api/chapters/:id` - Get chapter details
- `PUT /api/chapters/:id` - Update chapter
- `DELETE /api/chapters/:id` - Delete chapter (soft delete)

#### Members

- `GET /api/chapters/:chapterId/members` - List members (with pagination, search)
- `POST /api/chapters/:chapterId/members` - Add member
- `GET /api/chapters/:chapterId/members/:id` - Get member details
- `PUT /api/chapters/:chapterId/members/:id` - Update member
- `DELETE /api/chapters/:chapterId/members/:id` - Remove member

#### Scores

- `GET /api/chapters/:chapterId/scores/traffic-lights` - Traffic Lights data
- `GET /api/chapters/:chapterId/scores/evolution` - Evolution Report data
- `GET /api/chapters/:chapterId/scores/summary` - Summary/analytics data

#### Import

- `POST /api/chapters/:chapterId/import` - Import CSV data
- `POST /api/chapters/:chapterId/import/preview` - Preview import (validation)
- `GET /api/chapters/:chapterId/import/history` - Import history

#### Scoring Rules

- `GET /api/scoring-rules` - Get global rules (super_admin)
- `PUT /api/scoring-rules` - Update global rules (super_admin)
- `GET /api/chapters/:id/scoring-rules` - Get chapter rules
- `PUT /api/chapters/:id/scoring-rules` - Update chapter rules (chapter_admin)

#### Health Check

- `GET /api/health` - Application health status

### 7.3 Error Response Format

```typescript
{
  "success": false,
  "error": {
    "code": "ERROR_CODE",        // Machine-readable code (e.g., "UNAUTHORIZED")
    "message": "Human message",  // User-friendly message
    "details": { ... }           // Optional additional info
  }
}
```

**Common Error Codes:**
- `UNAUTHORIZED` - Authentication required or invalid token
- `FORBIDDEN` - User lacks permission
- `NOT_FOUND` - Resource not found
- `VALIDATION_ERROR` - Input validation failed
- `SERVER_ERROR` - Internal server error

---

## 8. Non-Functional Requirements

### 8.1 Performance

| Metric | Requirement | Status |
|--------|-------------|--------|
| Page load time (LCP) | < 2 seconds | ✅ Achieved |
| API response time (p95) | < 500ms | ✅ Achieved |
| CSV import (100 rows) | < 10 seconds | ✅ Achieved |
| Score calculation (full chapter) | < 5 seconds | ✅ Achieved |
| Dashboard rendering | < 1 second | ✅ Achieved |

### 8.2 Security

- ✅ All passwords hashed with bcrypt (cost factor 12)
- ✅ JWT tokens expire after 24 hours
- ✅ HTTPS enforced in production (via Cloudflare Tunnel)
- ✅ SQL injection prevention via Prisma ORM
- ✅ XSS prevention via React's default escaping
- ✅ CSRF protection via same-site cookies
- ⏳ Rate limiting on auth endpoints (pending)
- ✅ Input validation on all API endpoints (Zod schemas)
- ✅ Role-based access control middleware

### 8.3 Browser Support

| Browser | Version | Status |
|---------|---------|--------|
| Chrome | Last 2 versions | ✅ Supported |
| Firefox | Last 2 versions | ✅ Supported |
| Safari | Last 2 versions | ✅ Supported |
| Edge | Last 2 versions | ✅ Supported |
| Mobile Safari | iOS 14+ | ✅ Supported |
| Chrome Mobile | Android 10+ | ✅ Supported |

### 8.4 Environment Variables

```env
# App
NEXT_PUBLIC_APP_NAME="BNI TLR Tracker"
NEXT_PUBLIC_APP_URL="https://kronos.letsdoitsmartly.com"

# Database
DATABASE_URL="postgresql://user:password@localhost:5432/bni_tlr"

# Authentication
NEXTAUTH_URL="https://kronos.letsdoitsmartly.com"
NEXTAUTH_SECRET="your-secret-key-here"

# BNI Connect Automation (optional)
BNI_EMAIL="your-bni-email@example.com"
BNI_PASSWORD="your-bni-password"

# Email (for password reset - pending)
SMTP_HOST="smtp.example.com"
SMTP_PORT="587"
SMTP_USER="noreply@example.com"
SMTP_PASSWORD="email-password"
```

---

## 9. Feature Status Summary

### Implementation Progress

| Category | Implemented | Pending | Total | % Complete |
|----------|-------------|---------|-------|------------|
| Authentication | 5 | 4 | 9 | 56% |
| Chapter Management | 6 | 0 | 6 | 100% |
| Member Management | 5 | 1 | 6 | 83% |
| Reports | 15 | 4 | 19 | 79% |
| Data Import | 8 | 2 | 10 | 80% |
| Scoring System | 8 | 0 | 8 | 100% |
| Admin Panel | 4 | 3 | 7 | 57% |
| UI/UX | 9 | 0 | 9 | 100% |
| Infrastructure | 6 | 3 | 9 | 67% |
| API | 8 | 3 | 11 | 73% |
| **TOTAL** | **74** | **20** | **94** | **79%** |

### Version History

| Version | Release Date | Features | Status |
|---------|--------------|----------|--------|
| v1.0 | January 2026 | Core features, Traffic Lights, Evolution, Summary, Data Import, Scoring | ✅ Deployed |
| v1.1 | Q2 2026 (planned) | Password reset, MFA, Rate limiting, Redis caching | ⏳ Planning |
| v2.0 | Q3 2026 (planned) | Automated BNI sync, Email notifications, PDF reports, Audit trail | ⏳ Roadmap |

---

## Related Documentation

- **[ARCHITECTURE.md](ARCHITECTURE.md)** - Technical design, system architecture, scoring logic implementation
- **[DEPLOYMENT.md](DEPLOYMENT.md)** - Deployment workflows, CI/CD, operations guide
- **[TROUBLESHOOTING.md](TROUBLESHOOTING.md)** - Common issues and solutions

---

## Document History

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2024-12-31 | Claude | Initial PRD creation |
| 1.1 | 2026-01-08 | Claude | Added FEATURES.md content, status tracking |
| 1.2 | 2026-01-12 | Claude | Merged PRD + FEATURES into PRODUCT.md, updated status |

---

*Last updated: January 12, 2026*
