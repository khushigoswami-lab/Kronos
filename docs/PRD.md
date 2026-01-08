# BNI TLR Tracker - Product Requirements Document

**Product Name:** BNI TLR Tracker (Traffic Light Report Tracker)
**Version:** 1.0
**Last Updated:** December 31, 2024
**Status:** Approved for Implementation

---

## Table of Contents
1. [Executive Summary](#1-executive-summary)
2. [User Personas & Roles](#2-user-personas--roles)
3. [Functional Requirements - Data Model](#3-functional-requirements---data-model)
4. [Scoring Logic Specification](#4-scoring-logic-specification)
5. [UI/UX Specifications](#5-uiux-specifications)
6. [API Specifications](#6-api-specifications)
7. [Technical Architecture](#7-technical-architecture)
8. [Non-Functional Requirements](#8-non-functional-requirements)

---

## 1. Executive Summary

### 1.1 Problem Statement

BNI (Business Network International) chapters need to track member engagement across 7 key metrics to identify high performers and members needing support. Currently:

- **Pain Point 1:** Data lives in BNI Connect but lacks custom visualization aligned with TLR scoring
- **Pain Point 2:** Manual calculation of scores from exported reports is time-consuming and error-prone
- **Pain Point 3:** No centralized dashboard for chapter leadership to monitor trends over time
- **Pain Point 4:** Different chapters may need slightly different scoring configurations

### 1.2 Solution Overview

A self-hosted web application that:
1. Imports member activity data via CSV uploads (initially) and automated sync (future)
2. Calculates TLR scores using configurable thresholds
3. Displays color-coded dashboards matching the official BNI TLR format
4. Supports multiple chapters with per-chapter customization
5. Provides trend analysis and historical reporting

### 1.3 Success Metrics

| Metric | Target |
|--------|--------|
| CSV import to dashboard display | < 30 seconds |
| Score calculation accuracy | 100% match with manual calculation |
| Dashboard load time | < 2 seconds |
| Support concurrent chapters | 50+ |

### 1.4 Tech Stack

| Component | Technology |
|-----------|------------|
| Framework | Next.js 14 (App Router) with TypeScript |
| Styling | Tailwind CSS + shadcn/ui |
| Database | PostgreSQL with Prisma ORM |
| Authentication | NextAuth.js (credentials-based) |
| Charts | Recharts |
| Hosting | VPS (Docker deployment) |

---

## 2. User Personas & Roles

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
  - Identify members who need support (red/orange status)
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

| Requirement | Specification |
|-------------|---------------|
| Login method | Email + Password |
| Password requirements | Min 8 chars, 1 uppercase, 1 number |
| Session duration | 24 hours (configurable) |
| Failed login lockout | 5 attempts, 15-minute lockout |
| Password reset | Email-based reset link |
| Multi-factor auth | Future phase (not MVP) |

---

## 3. Functional Requirements - Data Model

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

---

## 4. Scoring Logic Specification

### 4.1 Score Calculation Algorithm

```typescript
/**
 * Master scoring calculation function
 * Called after CSV import or on manual trigger
 */
function calculateMemberScore(
  memberId: string,
  targetMonth: string,  // "2025-01"
  chapterId: string
): MonthlyScore {

  // 1. Get applicable scoring rules (chapter-specific or global fallback)
  const rules = getScoringRules(chapterId);

  // 2. Get raw activity data for the target month
  const currentMonthData = getRawActivityData(memberId, targetMonth);

  // 3. Get rolling 6-month data for cumulative metrics
  const sixMonthData = getRolling6MonthData(memberId, targetMonth);

  // 4. Calculate each metric score
  const scores = {
    attendance: calculateAttendanceScore(currentMonthData, rules.attendance),
    oneToOne: calculateOneToOneScore(currentMonthData, rules.one_to_one),
    ceu: calculateCEUScore(currentMonthData, rules.ceu),
    referral: calculateReferralScore(currentMonthData, rules.referral),
    tyfcb: calculateTYFCBScore(sixMonthData, rules.tyfcb, chapter.membershipFee),
    visitor: calculateVisitorScore(sixMonthData, rules.visitor),
    sponsor: calculateSponsorScore(sixMonthData, rules.sponsor),
  };

  // 5. Calculate total and determine color
  const totalScore = Object.values(scores).reduce((sum, s) => sum + s.score, 0);
  const colorStatus = determineColor(totalScore, rules.totalScoreThresholds);

  return { ...scores, totalScore, colorStatus };
}
```

### 4.2 Individual Metric Calculations

#### 4.2.1 Attendance Score (Max: 10 points)
- **Measurement:** Percentage of meetings attended
- **Period:** Per week/month (uses current month data)
- **Thresholds:**
  - >= 96% = 10 points (Green)
  - >= 88% = 5 points (Yellow)
  - < 88% = 0 points (Red)

#### 4.2.2 One-to-One Score (Max: 20 points)
- **Measurement:** Average 1-2-1 meetings per week
- **Period:** Per week average in reporting period
- **Thresholds:**
  - >= 1.0 = 20 points (Green)
  - >= 0.75 = 15 points (Light Green)
  - >= 0.5 = 10 points (Yellow)
  - >= 0.25 = 5 points (Orange)
  - < 0.25 = 0 points (Red)

#### 4.2.3 CEU Score (Max: 10 points)
- **Measurement:** CEUs earned per week average
- **Period:** Per week average in reporting period
- **Thresholds:**
  - > 0.5 = 10 points (Green)
  - > 0 = 5 points (Yellow)
  - = 0 = 0 points (Red)

#### 4.2.4 Referrals Score (Max: 25 points)
- **Measurement:** Referrals given per week average
- **Period:** Per week average in reporting period
- **Thresholds:**
  - >= 1.25 = 25 points (Green)
  - >= 1.0 = 20 points (Light Green)
  - >= 0.75 = 15 points (Yellow)
  - >= 0.5 = 10 points (Light Orange)
  - >= 0.25 = 5 points (Orange)
  - < 0.25 = 0 points (Red)

#### 4.2.5 TYFCB Score (Max: 5 points)
- **Measurement:** TYFCB value / Membership fee ratio
- **Period:** Rolling 6 months cumulative
- **Thresholds:**
  - >= 30 = 5 points (Green)
  - >= 15 = 4 points (Light Green)
  - >= 5 = 3 points (Yellow)
  - >= 2 = 2 points (Orange)
  - > 0 = 1 point (Light Orange)
  - = 0 = 0 points (Red)

#### 4.2.6 Visitors Score (Max: 25 points)
- **Measurement:** Total visitors invited
- **Period:** Rolling 6 months cumulative count
- **Thresholds:**
  - >= 5 = 25 points (Green)
  - = 4 = 20 points (Light Green)
  - = 3 = 15 points (Yellow)
  - = 2 = 10 points (Orange)
  - = 1 = 5 points (Light Orange)
  - = 0 = 0 points (Red)

#### 4.2.7 Sponsors Score (Max: 5 points)
- **Measurement:** New members sponsored
- **Period:** Rolling 6 months cumulative count
- **Thresholds:**
  - >= 1 = 5 points (Green)
  - = 0 = 0 points (Red)

### 4.3 Total Score Color Determination

| Score Range | Color | Status |
|-------------|-------|--------|
| >= 70 | Green | High performer |
| >= 50 | Yellow | Meeting expectations |
| >= 30 | Orange | Needs attention |
| < 30 | Red | At risk |
| No data | Grey | New member/no data |

### 4.4 Default Scoring Rules Configuration
```json
{
  "attendance": {
    "maxScore": 10,
    "measurementPeriod": "weekly",
    "thresholds": [
      { "minValue": 96, "maxValue": null, "score": 10, "color": "#4caf50" },
      { "minValue": 88, "maxValue": 96, "score": 5, "color": "#ffeb3b" },
      { "minValue": 0, "maxValue": 88, "score": 0, "color": "#f44336" }
    ]
  },
  "one_to_one": {
    "maxScore": 20,
    "measurementPeriod": "weekly",
    "thresholds": [
      { "minValue": 1.0, "maxValue": null, "score": 20, "color": "#4caf50" },
      { "minValue": 0.75, "maxValue": 1.0, "score": 15, "color": "#8bc34a" },
      { "minValue": 0.5, "maxValue": 0.75, "score": 10, "color": "#ffeb3b" },
      { "minValue": 0.25, "maxValue": 0.5, "score": 5, "color": "#ff9800" },
      { "minValue": 0, "maxValue": 0.25, "score": 0, "color": "#f44336" }
    ]
  },
  "ceu": {
    "maxScore": 10,
    "measurementPeriod": "weekly",
    "thresholds": [
      { "minValue": 0.5, "maxValue": null, "score": 10, "color": "#4caf50" },
      { "minValue": 0.001, "maxValue": 0.5, "score": 5, "color": "#ffeb3b" },
      { "minValue": 0, "maxValue": 0.001, "score": 0, "color": "#f44336" }
    ]
  },
  "referral": {
    "maxScore": 25,
    "measurementPeriod": "weekly",
    "thresholds": [
      { "minValue": 1.25, "maxValue": null, "score": 25, "color": "#4caf50" },
      { "minValue": 1.0, "maxValue": 1.25, "score": 20, "color": "#8bc34a" },
      { "minValue": 0.75, "maxValue": 1.0, "score": 15, "color": "#ffeb3b" },
      { "minValue": 0.5, "maxValue": 0.75, "score": 10, "color": "#ffc107" },
      { "minValue": 0.25, "maxValue": 0.5, "score": 5, "color": "#ff9800" },
      { "minValue": 0, "maxValue": 0.25, "score": 0, "color": "#f44336" }
    ]
  },
  "tyfcb": {
    "maxScore": 5,
    "measurementPeriod": "6_month",
    "thresholds": [
      { "minValue": 30, "maxValue": null, "score": 5, "color": "#4caf50" },
      { "minValue": 15, "maxValue": 30, "score": 4, "color": "#8bc34a" },
      { "minValue": 5, "maxValue": 15, "score": 3, "color": "#ffeb3b" },
      { "minValue": 2, "maxValue": 5, "score": 2, "color": "#ff9800" },
      { "minValue": 0.001, "maxValue": 2, "score": 1, "color": "#ffc107" },
      { "minValue": 0, "maxValue": 0.001, "score": 0, "color": "#f44336" }
    ]
  },
  "visitor": {
    "maxScore": 25,
    "measurementPeriod": "6_month",
    "thresholds": [
      { "minValue": 5, "maxValue": null, "score": 25, "color": "#4caf50" },
      { "minValue": 4, "maxValue": 5, "score": 20, "color": "#8bc34a" },
      { "minValue": 3, "maxValue": 4, "score": 15, "color": "#ffeb3b" },
      { "minValue": 2, "maxValue": 3, "score": 10, "color": "#ff9800" },
      { "minValue": 1, "maxValue": 2, "score": 5, "color": "#ffc107" },
      { "minValue": 0, "maxValue": 1, "score": 0, "color": "#f44336" }
    ]
  },
  "sponsor": {
    "maxScore": 5,
    "measurementPeriod": "6_month",
    "thresholds": [
      { "minValue": 1, "maxValue": null, "score": 5, "color": "#4caf50" },
      { "minValue": 0, "maxValue": 1, "score": 0, "color": "#f44336" }
    ]
  },
  "totalScore": {
    "thresholds": [
      { "minValue": 70, "maxValue": null, "color": "#4caf50", "label": "green" },
      { "minValue": 50, "maxValue": 70, "color": "#ffeb3b", "label": "yellow" },
      { "minValue": 30, "maxValue": 50, "color": "#ff9800", "label": "orange" },
      { "minValue": 0, "maxValue": 30, "color": "#f44336", "label": "red" }
    ]
  }
}
```

---

## 5. UI/UX Specifications

### 5.1 Design System

#### 5.1.1 Color Palette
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

#### 5.1.2 Typography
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

### 5.2 Page Layouts

#### 5.2.1 Navigation Structure
```
Dashboard (Chapter Admin View)
├── Traffic Lights Report (default landing)
├── Evolution Report
├── Summary Graphs
├── Scoring System Reference
├── Upload Data (CSV)
├── Members
└── Settings

Super Admin Panel
├── All Chapters Overview
├── Manage Chapters (CRUD)
├── Manage Users
├── Global Scoring Rules
└── Global Settings
```

#### 5.2.2 Dashboard Layout
```
┌─────────────────────────────────────────────────────────────────┐
│ [Sidebar 256px]  │  [Main Content Area]                         │
│                  │                                              │
│  Navigation      │  ┌─────────────────────────────────────────┐ │
│  - Traffic Lights│  │ Page Header + Breadcrumbs               │ │
│  - Evolution     │  ├─────────────────────────────────────────┤ │
│  - Summary       │  │                                         │ │
│  - Scoring       │  │  Main Content                           │ │
│  ──────────      │  │  (Table / Charts / Forms)               │ │
│  - Upload        │  │                                         │ │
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

### 5.3 Component Specifications

#### 5.3.1 Traffic Lights Table
- Sortable table with columns: Rank, Member Name, Total Score, and all 7 metrics
- Each metric shows both raw value AND score
- Color-coded cells based on thresholds
- Filter bar for date range (rolling 6 months default)
- Export to CSV/PDF option
- Pagination: 25 rows per page

#### 5.3.2 Evolution Report Grid
- Members as rows, Months (Jan-Dec) as columns
- Each cell shows total score with color coding
- Final column: 12-month rolling average
- Trend indicator arrows (improving/declining/stable)

#### 5.3.3 Summary Charts
- Chapter average score over time (line chart)
- Distribution of members by color status (pie/donut chart)
- Top performers leaderboard
- Metric breakdown (which areas need attention)

---

## 6. API Specifications

### 6.1 API Overview
- **Base URL:** `/api/v1`
- **Authentication:** JWT Bearer token in Authorization header
- **Content-Type:** `application/json`
- **Rate Limiting:** 100 requests/minute per user

### 6.2 Key Endpoints

#### Authentication
- `POST /api/v1/auth/login` - User login
- `POST /api/v1/auth/logout` - User logout
- `POST /api/v1/auth/forgot-password` - Request password reset
- `POST /api/v1/auth/reset-password` - Reset password with token

#### Chapters
- `GET /api/v1/chapters` - List all chapters (super_admin only)
- `POST /api/v1/chapters` - Create chapter
- `GET /api/v1/chapters/:id` - Get chapter details
- `PUT /api/v1/chapters/:id` - Update chapter
- `DELETE /api/v1/chapters/:id` - Delete chapter

#### Members
- `GET /api/v1/chapters/:chapterId/members` - List members
- `POST /api/v1/chapters/:chapterId/members` - Add member
- `GET /api/v1/chapters/:chapterId/members/:id` - Get member
- `PUT /api/v1/chapters/:chapterId/members/:id` - Update member
- `DELETE /api/v1/chapters/:chapterId/members/:id` - Remove member

#### Scores
- `GET /api/v1/chapters/:chapterId/scores/traffic-lights` - Traffic Lights data
- `GET /api/v1/chapters/:chapterId/scores/evolution` - Evolution Report data
- `GET /api/v1/chapters/:chapterId/scores/summary` - Summary/analytics data

#### Import
- `POST /api/v1/chapters/:chapterId/import` - Import CSV data
- `POST /api/v1/chapters/:chapterId/import/preview` - Preview import
- `GET /api/v1/chapters/:chapterId/import/history` - Import history

#### Scoring Rules
- `GET /api/v1/scoring-rules` - Get global rules
- `PUT /api/v1/scoring-rules` - Update global rules
- `GET /api/v1/chapters/:id/scoring-rules` - Get chapter rules
- `PUT /api/v1/chapters/:id/scoring-rules` - Update chapter rules

### 6.3 Error Response Format
```typescript
{
  "success": false,
  "error": {
    "code": "ERROR_CODE",        // Machine-readable code
    "message": "Human message",  // User-friendly message
    "details": { ... }           // Optional additional info
  }
}
```

---

## 7. Technical Architecture

### 7.1 Project Structure
```
bni-tlr-tracker/
├── prisma/
│   ├── schema.prisma
│   ├── migrations/
│   └── seed.ts
├── src/
│   ├── app/
│   │   ├── (auth)/
│   │   ├── (dashboard)/
│   │   ├── admin/
│   │   └── api/
│   ├── components/
│   │   ├── ui/
│   │   ├── layout/
│   │   ├── dashboard/
│   │   ├── charts/
│   │   └── forms/
│   ├── lib/
│   │   ├── prisma.ts
│   │   ├── auth.ts
│   │   ├── utils.ts
│   │   ├── validations/
│   │   └── scoring/
│   ├── hooks/
│   ├── types/
│   └── constants/
├── docker/
├── tests/
└── docs/
```

### 7.2 Key Files
1. `prisma/schema.prisma` - Database schema
2. `src/lib/scoring/calculator.ts` - Score calculation logic
3. `src/app/(dashboard)/traffic-lights/page.tsx` - Main report view
4. `src/components/dashboard/TrafficLightsTable.tsx` - Color-coded table
5. `src/app/api/chapters/[id]/import/route.ts` - CSV import endpoint

---

## 8. Non-Functional Requirements

### 8.1 Performance
| Metric | Requirement |
|--------|-------------|
| Page load time | < 2 seconds (LCP) |
| API response time | < 500ms (p95) |
| CSV import (100 rows) | < 10 seconds |
| Score calculation (full chapter) | < 5 seconds |

### 8.2 Security
- All passwords hashed with bcrypt (cost factor 12)
- JWT tokens expire after 24 hours
- HTTPS enforced in production
- SQL injection prevention via Prisma ORM
- XSS prevention via React's default escaping
- CSRF protection via same-site cookies
- Rate limiting on auth endpoints
- Input validation on all API endpoints

### 8.3 Browser Support
| Browser | Version |
|---------|---------|
| Chrome | Last 2 versions |
| Firefox | Last 2 versions |
| Safari | Last 2 versions |
| Edge | Last 2 versions |
| Mobile Safari | iOS 14+ |
| Chrome Mobile | Android 10+ |

### 8.4 Environment Variables
```env
# App
NEXT_PUBLIC_APP_NAME="BNI TLR Tracker"
NEXT_PUBLIC_APP_URL="http://localhost:3000"

# Database
DATABASE_URL="postgresql://user:password@localhost:5432/bni_tlr"

# Authentication
NEXTAUTH_URL="http://localhost:3000"
NEXTAUTH_SECRET="your-secret-key-here"

# Email (for password reset)
SMTP_HOST="smtp.example.com"
SMTP_PORT="587"
SMTP_USER="noreply@example.com"
SMTP_PASSWORD="email-password"
```

---

## Document History

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2024-12-31 | Claude | Initial PRD creation |
