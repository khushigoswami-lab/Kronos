# System Architecture - Kronos BNI-TLR

**Purpose:** Technical deep dive for developers implementing features
**Target Audience:** Developers, system architects
**Last Updated:** January 12, 2026

---

## Tech Stack

| Layer | Technology |
|-------|------------|
| **Framework** | Next.js 16 (App Router) |
| **Language** | TypeScript |
| **UI** | Tailwind CSS + Radix UI (shadcn/ui) |
| **Database** | PostgreSQL 15 |
| **ORM** | Prisma 5 |
| **Auth** | NextAuth v5 (beta) |
| **State** | TanStack React Query |
| **Charts** | Recharts |
| **Forms** | React Hook Form + Zod |
| **Automation** | Playwright (BNI Connect) |
| **Testing** | Playwright |
| **Deployment** | Docker Compose |

---

## Project Structure

```
├── prisma/
│   ├── schema.prisma       # Database schema
│   └── seed.ts             # Seed data script
│
├── src/
│   ├── app/                # Next.js App Router
│   │   ├── (auth)/         # Auth pages (login)
│   │   ├── (dashboard)/    # Chapter admin pages
│   │   ├── admin/          # Super admin pages
│   │   └── api/            # API routes
│   │
│   ├── components/
│   │   ├── ui/             # Base UI components (shadcn)
│   │   ├── layout/         # Layout components
│   │   ├── dashboard/      # Dashboard widgets
│   │   ├── charts/         # Chart components
│   │   ├── forms/          # Form components
│   │   ├── import/         # Import wizard components
│   │   └── settings/       # Settings tab components
│   │
│   ├── hooks/              # Custom React hooks
│   ├── lib/                # Utilities and services
│   │   ├── auth.ts         # NextAuth configuration
│   │   ├── prisma.ts       # Prisma client
│   │   ├── scoring/        # Score calculation logic
│   │   ├── import/         # Import processing
│   │   └── validations/    # Zod schemas
│   │
│   ├── contexts/           # React contexts
│   ├── types/              # TypeScript types
│   └── constants/          # App constants
│
├── worker/                 # Background jobs and automation
│   ├── src/
│   │   ├── browser/        # Playwright automation
│   │   └── utils/          # Worker utilities
│   └── reports/            # Downloaded HTML reports
│
├── tests/                  # Playwright tests
├── docs/                   # Documentation
└── scripts/                # Utility scripts
```

---

## Data Model

```
User (Admin accounts)
  │
  └──→ Chapter (BNI chapters)
         │
         ├──→ Member (Chapter members)
         │      │
         │      ├──→ RawActivityData (Imported data)
         │      │
         │      └──→ MonthlyScore (Calculated scores)
         │
         ├──→ ScoringRule (Chapter-specific rules)
         │
         └──→ ImportBatch (Import history)

Global:
  └──→ ScoringRule (chapterId = null)
```

**For detailed entity definitions, see [PRODUCT.md - Data Model](PRODUCT.md#3-data-model--entities).**

---

## Authentication & Authorization Flow

```
                 ┌─────────────────┐
                 │   Login Form    │
                 └────────┬────────┘
                          │
                          ▼
                 ┌─────────────────┐
                 │  NextAuth API   │
                 │ (credentials)   │
                 └────────┬────────┘
                          │
                          ▼
                 ┌─────────────────┐
                 │  Prisma Query   │
                 │ (verify password)│
                 └────────┬────────┘
                          │
                          ▼
                 ┌─────────────────┐
                 │  JWT Token      │
                 │ (role, chapterId)│
                 └────────┬────────┘
                          │
                          ▼
                 ┌─────────────────┐
                 │  Middleware     │
                 │ (route protection)│
                 └─────────────────┘
```

### NextAuth v5 Configuration

**File:** `src/lib/auth.ts`

Key configurations:
- **Provider:** Credentials (email + password)
- **Session:** JWT strategy (24-hour expiry)
- **Password Hashing:** bcrypt with cost factor 12
- **Callbacks:**
  - `jwt()` - Add role and chapterId to token
  - `session()` - Expose role and chapterId to client

### Route Protection

**File:** `src/middleware.ts`

Protected routes:
- `/admin/*` - Super Admin only
- `/(dashboard)/*` - Authenticated users only
- Public: `/login`, `/api/auth/*`

---

## Scoring System Architecture

### Overview

The BNI TLR scoring system evaluates member engagement across **7 key metrics**, with a maximum total of **100 points**. Scores are calculated using a rolling 6-month period and determine color status (Green, Amber, Red, Grey).

### 7 Metrics Summary

| # | Metric | Max Points | Data Period | Calculation Type |
|---|--------|------------|-------------|------------------|
| 1 | Attendance | 10 | Rolling 6 Months | % of meetings attended (optimistic numerator) |
| 2 | One-to-One Meetings | 20 | Rolling 6 Months | Average per week (pessimistic numerator) |
| 3 | CEUs | 10 | Rolling 6 Months | Average per week (pessimistic numerator) |
| 4 | Referrals Given | 25 | Rolling 6 Months | Average per week (pessimistic numerator) |
| 5 | Visitors Invited | 25 | Rolling 6 Months | Total count |
| 6 | Sponsorships | 5 | Rolling 6 Months | Total count |
| 7 | TYFCB | 5 | Rolling 6 Months | Value / Membership Fee ratio |

**Total Maximum Score:** 100 points

### Key Definitions

**Meeting Day**: The day of the week when the chapter meets (e.g., Wednesday for Kronos chapter). Configured per chapter in Admin settings.

**Week**: One occurrence of the meeting day. If a chapter meets on Wednesday, then "1 week" = 1 Wednesday.

**Rolling 6 Months**: The current month plus the previous 5 months.
- Example: If current month is January 2026, rolling 6 months = August 2025 to January 2026
- Used for ALL 7 metrics

**Optimistic Denominator**: Total meeting days in the entire 6-month rolling period.
- Used as denominator for: Attendance, One-to-One, CEUs, Referrals
- Counts all meetings in all 6 months (including future meetings in current month)
- Example: 6 months × ~4.3 weeks = ~26 weeks

**Optimistic Numerator** (Attendance only):
- Past 5 months: Actual attendance counts
- Current month: Attended + remaining meetings (assumed)
- Reason: Assumes member will attend all remaining meetings

**Pessimistic Numerator** (One-to-One, CEUs, Referrals):
- Sum of actual activities across all 6 months
- Reason: Can only count what has happened

### Color System

| Color | Hex Code | Meaning |
|-------|----------|---------|
| Green | #4caf50 | Excellent / Target Met |
| Amber | #ff9800 | Acceptable / Needs Attention |
| Red | #f44336 | Critical / Below Standard |
| Grey | #9e9e9e | No Data / Insufficient Data |

### Overall Score Color Mapping

| Total Score (0-100) | Color |
|---------------------|-------|
| >= 70 | Green |
| >= 50 | Amber |
| >= 30 | Red |
| < 30 | Grey |

### Scoring Calculation Pipeline

```
1. Import Raw Data (PALMS/Sponsor/Slips reports)
          │
          ▼
2. Parse and Validate
          │
          ▼
3. Match Members (fuzzy matching)
          │
          ▼
4. Store RawActivityData
          │
          ▼
5. Calculate Scores (per metric)
   ├── Attendance (% rate → 0-10 pts)
   ├── 1-2-1s (per week → 0-20 pts)
   ├── CEUs (per week → 0-10 pts)
   ├── Referrals (per week → 0-25 pts)
   ├── TYFCB (6-month ratio → 0-5 pts)
   ├── Visitors (6-month count → 0-25 pts)
   └── Sponsors (6-month count → 0-5 pts)
          │
          ▼
6. Total Score (max 100)
          │
          ▼
7. Color Status
   ├── Green: ≥70
   ├── Amber: ≥50
   ├── Red: ≥30
   └── Grey: <30 or no data
```

### Metric 1: Attendance (Max 10 Points)

**What It Measures:** Percentage of chapter meetings attended over a rolling 6-month period.

**Formula:**
```typescript
numerator = past_5_months_attended + (current_month_attended + remaining_meetings_in_current_month)
denominator = total_meetings_in_6_month_period
attendance_rate = (numerator / denominator) × 100
```

**Thresholds:**
| Attendance Rate | Points | Color |
|-----------------|--------|-------|
| >= 96% | 10 | Green |
| >= 88% | 5 | Amber |
| < 88% | 0 | Red |

### Metric 2: One-to-One Meetings (Max 20 Points)

**What It Measures:** Average number of one-to-one meetings conducted per week over rolling 6 months.

**Formula:**
```typescript
numerator = sum of one-to-ones across all 6 months (pessimistic)
denominator = total_meetings_in_6_month_period (optimistic)
per_week_average = numerator / denominator
```

**Thresholds:**
| Per Week Average | Points | Color |
|------------------|--------|-------|
| >= 1.0 | 20 | Green |
| >= 0.75 | 15 | Amber |
| >= 0.5 | 10 | Amber |
| >= 0.25 | 5 | Red |
| < 0.25 | 0 | Grey |

### Metric 3: CEUs - Continuing Education Units (Max 10 Points)

**What It Measures:** Average number of education credits earned per week over rolling 6 months.

**Formula:**
```typescript
numerator = sum of CEUs across all 6 months (pessimistic)
denominator = total_meetings_in_6_month_period (optimistic)
per_week_average = numerator / denominator
```

**Thresholds:**
| Per Week Average | Points | Color |
|------------------|--------|-------|
| > 0.5 | 10 | Green |
| > 0 | 5 | Amber |
| = 0 | 0 | Red |

### Metric 4: Referrals Given (Max 25 Points)

**What It Measures:** Average number of referrals given per week over rolling 6 months.

**Formula:**
```typescript
numerator = sum of referrals across all 6 months (pessimistic)
denominator = total_meetings_in_6_month_period (optimistic)
per_week_average = numerator / denominator
```

**Thresholds:**
| Per Week Average | Points | Color |
|------------------|--------|-------|
| >= 1.25 | 25 | Green |
| >= 1.0 | 20 | Green |
| >= 0.75 | 15 | Amber |
| >= 0.5 | 10 | Amber |
| >= 0.25 | 5 | Red |
| < 0.25 | 0 | Grey |

### Metric 5: Visitors Invited (Max 25 Points)

**What It Measures:** Total number of visitors invited over rolling 6 months.

**Formula:**
```typescript
score = based on total count (NO division by weeks)
```

**Thresholds:**
| Total Visitors (6 months) | Points | Color |
|---------------------------|--------|-------|
| >= 5 | 25 | Green |
| = 4 | 20 | Green |
| = 3 | 15 | Amber |
| = 2 | 10 | Amber |
| = 1 | 5 | Red |
| = 0 | 0 | Grey |

### Metric 6: Sponsorships (Max 5 Points)

**What It Measures:** Total number of new members sponsored over rolling 6 months.

**Formula:**
```typescript
score = based on total count (NO division by weeks)
```

**Thresholds:**
| Total Sponsorships (6 months) | Points | Color |
|-------------------------------|--------|-------|
| >= 1 | 5 | Green |
| = 0 | 0 | Red |

### Metric 7: TYFCB - Thank You For Closed Business (Max 5 Points)

**What It Measures:** Ratio of closed business value to the chapter's annual membership fee.

**Formula:**
```typescript
ratio = tyfcbValue / membershipFee
```

**Thresholds:**
| Ratio (times membership fee) | Points | Color |
|------------------------------|--------|-------|
| >= 30x | 5 | Green |
| >= 15x | 4 | Green |
| >= 5x | 3 | Amber |
| >= 2x | 2 | Amber |
| > 0x | 1 | Red |
| = 0 | 0 | Grey |

### Unified Calculation Approach

Metrics 1-4 (Attendance, One-to-One, CEU, Referrals) all use:
- **Same Denominator**: Total meetings in 6-month rolling period (optimistic)
- **Same Function**: `calculateRollingMetricScore()` with config-driven behavior

| Component | Type | Description |
|-----------|------|-------------|
| **Denominator** | Optimistic | Total meetings in 6-month period (all meetings including future) |
| **Numerator (Attendance)** | Optimistic | Past months actual + current month (attended + remaining assumed) |
| **Numerator (Others)** | Pessimistic | Sum of actual activities across all 6 months |

### Chapter Configuration

Each chapter must configure:

1. **Meeting Day**: Which day of the week the chapter meets
   - Options: Sunday, Monday, Tuesday, Wednesday, Thursday, Friday, Saturday
   - Default: Wednesday
   - Used for week calculations and Slips Audit report dates

2. **Membership Fee**: Annual fee for the chapter
   - Used for TYFCB calculation (TYFCB value / membership fee)
   - Required for accurate scoring

**Configuration Location:** Admin > Chapters > [Select Chapter] > Edit

### Key Implementation Files

| Purpose | File |
|---------|------|
| Main Calculator | `src/lib/scoring/calculator.ts` |
| **Unified Rolling Calculator** | `src/lib/scoring/metrics/rolling-calculator.ts` |
| Meeting Day Utils | `src/lib/scoring/meeting-days.ts` |
| Threshold Logic | `src/lib/scoring/thresholds.ts` |
| Type Definitions | `src/lib/scoring/types.ts` |
| Default Rules | `src/lib/validations/scoring-rules.ts` |
| Attendance (legacy) | `src/lib/scoring/metrics/attendance.ts` |
| One-to-One (legacy) | `src/lib/scoring/metrics/oneToOne.ts` |
| CEUs (legacy) | `src/lib/scoring/metrics/ceu.ts` |
| Referrals (legacy) | `src/lib/scoring/metrics/referral.ts` |
| Visitors | `src/lib/scoring/metrics/visitor.ts` |
| Sponsorships | `src/lib/scoring/metrics/sponsor.ts` |
| TYFCB | `src/lib/scoring/metrics/tyfcb.ts` |

---

## BNI Report Automation System

### Overview

The automated report downloading system uses **Playwright browser automation** to:
1. Log into BNI Connect Global
2. Navigate to report pages
3. Extract HTML table data (via "View on screen" mode)
4. Save reports for processing and upload

This eliminates manual CSV downloads and enables scheduled automated data imports.

### Supported Report Types

#### 1. PALMS Report (Monthly)

- **Purpose**: Monthly attendance and activity summary for all chapter members
- **Navigation**: Reports > Chapter > Summary PALMS Report
- **Data Includes**: Attendance (P/A/L/M/S counts), referrals, visitors, 1-2-1s, TYFCB, CEUs
- **Format**: Combined "Member Name" column, separate P/A/L/M/S numeric columns
- **Frequency**: Monthly (typically run on the 2nd of each month)

#### 2. Slips Audit Report (Weekly)

- **Purpose**: Weekly meeting slip data showing individual meeting attendance
- **Navigation**: Operations > Operations > Meeting Management > View PALMS Summary
- **Data Includes**: Attendance status (single P/A/L/M/S letter), referrals, visitors, 1-2-1s, TYFCB, CEUs
- **Format**: Separate "First Name"/"Last Name" columns, single "PALMS" status column
- **Status**: "Draft" until meeting is finalized, then "Complete"
- **Frequency**: Weekly (after each chapter meeting)

#### 3. Sponsor Report (Weekly/Monthly)

- **Purpose**: Sponsorship tree data showing who sponsored each member
- **Navigation**: Reports > Chapter > Search "sponsor" > Sponsor Report
- **Data Includes**: Member sponsorship relationships and hierarchy
- **Format**: Uses `#__bookmark_1` element for main data, `#parameter_table` for metadata
- **Frequency**: Monthly or as needed

### Architecture & File Structure

```
worker/
├── src/
│   ├── browser/
│   │   ├── bni-login.ts        # BNI Connect login automation
│   │   └── report-download.ts  # Report download functions
│   ├── utils/
│   │   ├── delays.ts           # Anti-bot random delays
│   │   └── logger.ts           # Logging utility
│   ├── batch-download.ts       # Batch PALMS download script
│   ├── test-dev.ts             # Development test for PALMS
│   ├── test-slips-audit.ts     # Development test for Slips Audit
│   └── test-sponsor.ts         # Development test for Sponsor Report
├── reports/                    # Downloaded HTML reports
│   ├── palms-YYYY-MM.html
│   ├── slips-audit-YYYY-MM-DD.html
│   └── sponsor-report-YYYY-MM.html
└── .env                        # Credentials and configuration

src/lib/import/
└── html-parser.ts              # Parser for all report formats
```

### Configuration & Environment Variables

**File:** `worker/.env`

```bash
# BNI Credentials (required)
BNI_USERNAME="your@email.com"
BNI_PASSWORD="yourpassword"

# Months to download (comma-separated YYYY-MM)
BNI_MONTHS="2025-08,2025-09,2025-10,2025-11,2025-12,2026-01"

# Optional: Meeting date for Slips Audit (YYYY-MM-DD)
# If not set, uses most recent Wednesday
BNI_MEETING_DATE="2026-01-08"

# Optional: Month for Sponsor Report (YYYY-MM)
# If not set, uses current month
BNI_MONTH="2026-01"

# Browser Configuration
BROWSER_HEADLESS=false  # Set to true for production
BROWSER_SLOW_MO=50      # Milliseconds delay between actions
```

### Running the Automation Scripts

#### Prerequisites

```bash
cd worker
npm install
npx playwright install chromium
```

#### Download PALMS Reports (Batch)

Downloads multiple months of PALMS reports:

```bash
cd worker
npx ts-node src/batch-download.ts
```

Reports are saved to `worker/reports/palms-YYYY-MM.html`

#### Download Slips Audit Report

Downloads weekly slip data for a specific meeting date:

```bash
cd worker

# Use most recent Wednesday
npx ts-node src/test-slips-audit.ts

# Or specify a date
BNI_MEETING_DATE="2026-01-08" npx ts-node src/test-slips-audit.ts
```

Reports are saved to `worker/slips-audit-YYYY-MM-DD.html`

#### Download Sponsor Report

Downloads sponsorship tree data:

```bash
cd worker

# Use current month
npx ts-node src/test-sponsor.ts

# Or specify a month
BNI_MONTH="2026-01" npx ts-node src/test-sponsor.ts
```

Reports are saved to `worker/sponsor-report-YYYY-MM.html`

### Report Parsing

The HTML parser (`src/lib/import/html-parser.ts`) handles all three report formats:

#### PALMS Monthly Report

- **Function**: `parseHtmlPalmsReport(htmlContent)`
- **Header**: Contains "Member Name" or "First Name"/"Last Name", P, A, L, M, S columns
- **Attendance**: Numeric values (0, 1, 2, etc.) in separate columns
- **Example**: `P: 4, A: 0, L: 1, M: 0, S: 0`

#### Slips Audit Report

- **Function**: `parseHtmlPalmsReport(htmlContent)` (same parser, handles both formats)
- **Header**: Contains "First Name", "Last Name", "PALMS" column
- **Attendance**: Single letter code (P/A/L/M/S) indicating that meeting's status
- **Example**: `PALMS: P` (Present for that meeting)

#### Sponsor Report

- **Function**: `parseHtmlSponsorReport(htmlContent)`
- **Structure**: Hierarchical (sponsor row → sponsored member rows)
- **Sponsor Row**: Contains sponsor name and total sponsored count (identified by `__TOC_X` id)
- **Sponsored Row**: Contains sponsored member name, region, chapter, application date
- **Output**: `SponsorReportData` with `records` array and `aggregatedByMember` summary

#### Excluded Rows

The parser automatically excludes these non-member rows:
- `Visitor` / `Visitors`
- `BNI`
- `Total`

### Anti-Bot Measures

The automation includes human-like behavior to avoid detection:

```typescript
// worker/src/utils/delays.ts
shortDelay()   // 1-2 seconds (between form fields)
mediumDelay()  // 2-4 seconds (between actions)
longDelay()    // 3-6 seconds (between page loads)
```

Randomized delays make the automation appear more human.

### Navigation Paths

#### PALMS Report
1. Login to BNI Connect Global
2. Click Reports menu (4th nav item)
3. Click "Chapter"
4. Click "Summary PALMS ReportNew"
5. Set date range (DD/MM/YYYY format)
6. Check "Include Dropped Members"
7. Select "View on screen"
8. Click "Go"
9. Wait for iframe, extract `#report_main1` and `#parameter_table`
10. Click "Close"

#### Slips Audit Report
1. Login to BNI Connect Global
2. Click Operations menu (3rd nav item)
3. Click "Operations" submenu
4. Click "Meeting Management"
5. Click "View PALMS Summary"
6. Select meeting date (Wednesday)
7. Click "View Reports"
8. Click "Draft" or "Complete" link
9. Extract `#datalist` table
10. Click "Back"

#### Sponsor Report
1. Login to BNI Connect Global
2. Click Reports menu (4th nav item)
3. Click "Chapter"
4. Click search box, type "sponsor"
5. Click "Sponsor Report" from search results
6. Set date range (DD/MM/YYYY format)
7. Select "View on screen"
8. Click "Go"
9. Wait for iframe, extract `#__bookmark_1` and `#parameter_table`
10. Click "Close"

### Data Flow Diagram

```
┌─────────────────────┐
│ BNI Connect Global  │
│ (Reports Portal)    │
└─────────┬───────────┘
          │ Playwright automation (worker/)
          │ - batch-download.ts (PALMS)
          │ - test-slips-audit.ts (Slips)
          │ - test-sponsor.ts (Sponsor)
          ▼
┌─────────────────────┐
│ HTML Report Files   │
│ (worker/reports/)   │
│ - palms-YYYY-MM.html│
│ - slips-audit-*.html│
│ - sponsor-report.html│
└─────────┬───────────┘
          │ HTML Parser (src/lib/import/html-parser.ts)
          │ - parseHtmlPalmsReport()
          │ - parseHtmlSponsorReport()
          ▼
┌─────────────────────┐
│ Parsed Data         │
│ - PalmsReportData   │
│ - SponsorReportData │
└─────────┬───────────┘
          │ Import API (src/app/api/chapters/[id]/import/)
          │ - POST /import/preview (validate & preview)
          │ - POST /import (commit to database)
          ▼
┌─────────────────────┐
│ Database Tables     │
│ - RawActivityData   │ ← Member attendance, referrals, 1-2-1s
│ - MonthlyScore      │ ← Calculated scores
│ - ImportBatch       │ ← Import audit trail
└─────────────────────┘
```

### Upload Data Flow

#### Manual Upload (via UI)
1. Upload HTML file via `/admin/chapters/[id]` import form
2. System detects report type (PALMS, Slips, Sponsor) from content
3. Parser extracts member data and metadata
4. Preview shows matched/unmatched members
5. Confirm to commit data to `RawActivityData` table

#### Automated Upload (via Worker)
1. Worker downloads report from BNI Connect
2. Worker saves HTML to `worker/reports/` directory
3. Worker calls Import API with HTML content
4. System processes and imports to database

#### Import API Endpoints

```
POST /api/chapters/{chapterId}/import/preview
  - Body: FormData with file + reportType
  - Returns: Preview of what will be imported

POST /api/chapters/{chapterId}/import
  - Body: FormData with file + reportType
  - Returns: Import result with matched/unmatched counts
```

### Meeting Day Calculation

The system automatically calculates the most recent meeting day for Slips Audit:

```typescript
function getMostRecentMeetingDay(meetingDayOfWeek: number): Date {
  const today = new Date();
  const currentDayOfWeek = today.getDay(); // 0=Sun, 3=Wed

  let daysSince = currentDayOfWeek - meetingDayOfWeek;
  if (daysSince < 0) {
    daysSince += 7;
  }

  const meetingDay = new Date(today);
  meetingDay.setDate(today.getDate() - daysSince);
  return meetingDay;
}
```

### Multi-Chapter Credential Strategy

The system supports multiple chapters, each with their own BNI credentials.

#### Current Model (Per-Chapter)

```
Chapter (Kronos)
    └── BniCredential (encrypted username/password)
    └── BniFetchSchedule (9 PM daily)

Chapter (Another Chapter)
    └── BniCredential (Their admin's login)
    └── BniFetchSchedule (custom schedule)
```

#### Credential Management

| Feature | Description |
|---------|-------------|
| **Storage** | Per-chapter encrypted credentials in `BniCredential` table |
| **Encryption** | AES-256-GCM with per-record IV |
| **Key** | Single server-side `BNI_ENCRYPTION_KEY` environment variable |
| **Access** | Only chapter admins can view/update their chapter's credentials |
| **Validation** | Test login before saving (`isValidated` flag) |

#### Schedule Configuration

Each chapter can configure their own fetch schedule:

```typescript
// Default: Daily at 9 PM
{
  earlyMonthCron: "0 21 1-7 * *",   // Days 1-7
  midMonthCron: "0 21 8-24 * *",    // Days 8-24
  lateMonthCron: "0 21 25-31 * *",  // Days 25-31
}
```

### Future Enhancements

1. ~~**Automated Scheduling**: Cron-based fetching via `BniFetchSchedule` table~~ ✅ Done
2. ~~**Database Storage**: Direct insert via `BniFetchJob` queue~~ ✅ Done
3. **Verification UI**: Compare downloaded data before upload
4. **Batch Download All Reports**: Single script to download all report types
5. **Chapter Admin UI**: Self-service credential management
6. **Schedule Editor UI**: Visual cron schedule builder

---

## API Routes

| Route | Method | Description |
|-------|--------|-------------|
| `/api/auth/[...nextauth]` | * | Authentication (NextAuth) |
| `/api/chapters` | GET, POST | List/create chapters |
| `/api/chapters/[id]` | GET, PUT, DELETE | Chapter CRUD |
| `/api/chapters/[id]/members` | GET, POST | List/create members |
| `/api/chapters/[id]/scores/traffic-lights` | GET | Traffic lights data |
| `/api/chapters/[id]/scores/summary` | GET | Summary statistics |
| `/api/chapters/[id]/scores/evolution` | GET | Evolution data |
| `/api/chapters/[id]/import` | POST | Import data |
| `/api/chapters/[id]/import/preview` | POST | Preview import |
| `/api/users` | GET, POST | List/create users |
| `/api/scoring-rules` | GET, PUT | Global scoring rules |
| `/api/health` | GET | Health check |

---

## Deployment Architecture

```
┌─────────────────────────────────────────────┐
│              Windows Host                    │
│  ┌───────────────────────────────────────┐  │
│  │          Hyper-V                       │  │
│  │  ┌─────────────────────────────────┐  │  │
│  │  │     Ubuntu VM (192.168.2.25)    │  │  │
│  │  │  ┌───────────────────────────┐  │  │  │
│  │  │  │     Docker Compose        │  │  │  │
│  │  │  │  ┌─────────┬───────────┐  │  │  │  │
│  │  │  │  │  App    │    DB     │  │  │  │  │
│  │  │  │  │ (Next)  │ (Postgres)│  │  │  │  │
│  │  │  │  └─────────┴───────────┘  │  │  │  │
│  │  │  └───────────────────────────┘  │  │  │
│  │  │                                  │  │  │
│  │  │  ┌───────────────────────────┐  │  │  │
│  │  │  │   Cloudflare Tunnel       │  │  │  │
│  │  │  └───────────────────────────┘  │  │  │
│  │  └─────────────────────────────────┘  │  │
│  └───────────────────────────────────────┘  │
└─────────────────────────────────────────────┘
              │
              ▼
┌─────────────────────────────────────────────┐
│              Cloudflare                      │
│                                             │
│   kronos.letsdoitsmartly.com                │
│                                             │
└─────────────────────────────────────────────┘
              │
              ▼
        ┌───────────┐
        │  Users    │
        └───────────┘
```

### Infrastructure Components

| Component | Description |
|-----------|-------------|
| **Windows Host** | Physical machine running Hyper-V |
| **Hyper-V VM** | Ubuntu 22.04 VM (192.168.2.25) |
| **Docker Compose** | Orchestrates app and database containers |
| **Next.js App** | Node.js application container (port 3000) |
| **PostgreSQL 15** | Database container (port 5432) |
| **Cloudflare Tunnel** | Secure tunnel for HTTPS access (no port forwarding) |
| **Domain** | kronos.letsdoitsmartly.com (managed by Cloudflare) |

**For deployment procedures, see [DEPLOYMENT.md](DEPLOYMENT.md).**

---

## Related Documentation

- **[PRODUCT.md](PRODUCT.md)** - Product requirements, features, and specifications
- **[DEPLOYMENT.md](DEPLOYMENT.md)** - Deployment workflows, CI/CD, operations guide
- **[TROUBLESHOOTING.md](TROUBLESHOOTING.md)** - Common issues and solutions

---

*Last updated: January 12, 2026*
