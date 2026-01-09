# BNI Report Automation

This document describes the automated report downloading system for BNI Connect Global reports.

## Overview

The system uses Playwright browser automation to:
1. Log into BNI Connect Global
2. Navigate to report pages
3. Extract HTML table data (via "View on screen" mode)
4. Save reports for processing and upload

## Supported Reports

### 1. PALMS Report (Monthly)
- **Purpose**: Monthly attendance and activity summary for all chapter members
- **Navigation**: Reports > Chapter > Summary PALMS Report
- **Data**: Attendance (P/A/L/M/S counts), referrals, visitors, 1-2-1s, TYFCB, CEUs
- **Format**: Combined "Member Name" column, separate P/A/L/M/S numeric columns

### 2. Slips Audit Report (Weekly)
- **Purpose**: Weekly meeting slip data showing individual meeting attendance
- **Navigation**: Operations > Operations > Meeting Management > View PALMS Summary
- **Data**: Attendance status (single P/A/L/M/S letter), referrals, visitors, 1-2-1s, TYFCB, CEUs
- **Format**: Separate "First Name"/"Last Name" columns, single "PALMS" status column
- **Status**: "Draft" until meeting is finalized, then "Complete"

### 3. Sponsor Report (Weekly/Monthly)
- **Purpose**: Sponsorship tree data showing who sponsored each member
- **Navigation**: Reports > Chapter > Search "sponsor" > Sponsor Report
- **Data**: Member sponsorship relationships and hierarchy
- **Format**: Uses `#__bookmark_1` element for main data, `#parameter_table` for metadata

## File Structure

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
└── html-parser.ts              # Parser for both report formats
```

## Configuration

### Environment Variables (worker/.env)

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
BROWSER_HEADLESS=false
BROWSER_SLOW_MO=50
```

## Running the Scripts

### Prerequisites

```bash
cd worker
npm install
npx playwright install chromium
```

### Download PALMS Reports (Batch)

Downloads multiple months of PALMS reports:

```bash
cd worker
npx ts-node src/batch-download.ts
```

Reports are saved to `worker/reports/palms-YYYY-MM.html`

### Download Slips Audit Report

Downloads weekly slip data for a specific meeting date:

```bash
cd worker

# Use most recent Wednesday
npx ts-node src/test-slips-audit.ts

# Or specify a date
BNI_MEETING_DATE="2026-01-08" npx ts-node src/test-slips-audit.ts
```

Reports are saved to `worker/slips-audit-YYYY-MM-DD.html`

### Download Sponsor Report

Downloads sponsorship tree data for a specific month:

```bash
cd worker

# Use current month
npx ts-node src/test-sponsor.ts

# Or specify a month
BNI_MONTH="2026-01" npx ts-node src/test-sponsor.ts
```

Reports are saved to `worker/sponsor-report-YYYY-MM.html`

### Development Testing (PALMS)

```bash
cd worker
npx ts-node src/test-dev.ts
```

## Report Parsing

The HTML parser (`src/lib/import/html-parser.ts`) handles all three report formats:

### PALMS Monthly Report
- **Function**: `parseHtmlPalmsReport(htmlContent)`
- **Header**: Contains "Member Name" or "First Name"/"Last Name", P, A, L, M, S columns
- **Attendance**: Numeric values (0, 1, 2, etc.) in separate columns
- **Example**: `P: 4, A: 0, L: 1, M: 0, S: 0`

### Slips Audit Report
- **Function**: `parseHtmlPalmsReport(htmlContent)` (same parser, handles both formats)
- **Header**: Contains "First Name", "Last Name", "PALMS" column
- **Attendance**: Single letter code (P/A/L/M/S) indicating that meeting's status
- **Example**: `PALMS: P` (Present for that meeting)

### Sponsor Report
- **Function**: `parseHtmlSponsorReport(htmlContent)`
- **Structure**: Hierarchical (sponsor row → sponsored member rows)
- **Sponsor Row**: Contains sponsor name and total sponsored count (identified by `__TOC_X` id)
- **Sponsored Row**: Contains sponsored member name, region, chapter, application date
- **Output**: `SponsorReportData` with `records` array and `aggregatedByMember` summary

### Excluded Rows
The parser automatically excludes these non-member rows:
- `Visitor` / `Visitors`
- `BNI`
- `Total`

## Anti-Bot Measures

The automation includes human-like behavior to avoid detection:

```typescript
// worker/src/utils/delays.ts
shortDelay()   // 1-2 seconds (between form fields)
mediumDelay()  // 2-4 seconds (between actions)
longDelay()    // 3-6 seconds (between page loads)
```

## Navigation Paths

### PALMS Report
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

### Slips Audit Report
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

### Sponsor Report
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

## Downloaded File Format

### PALMS Report HTML
```html
<!-- PARAMETERS -->
<table id="parameter_table">
  <!-- Chapter name, date range -->
</table>

<!-- REPORT DATA -->
<table id="report_main1">
  <!-- Member rows with attendance data -->
</table>
```

### Slips Audit HTML
```html
<!-- SLIPS AUDIT REPORT -->
<!-- Meeting Date: 2026-01-06 -->
<!-- Status: Draft -->

<!-- DATA TABLE -->
<table id="datalist">
  <!-- Member rows with weekly slip data -->
</table>
```

### Sponsor Report HTML
```html
<!-- SPONSOR REPORT -->

<!-- PARAMETERS -->
<table id="parameter_table">
  <!-- Chapter name, date range -->
</table>

<!-- REPORT DATA -->
<div id="__bookmark_1">
  <!-- Sponsorship tree data -->
</div>
```

## Data Flow

```
┌─────────────────────┐
│ BNI Connect Global  │
│ (Reports Portal)    │
└─────────┬───────────┘
          │ Playwright automation (worker/)
          │ - test-dev.ts (PALMS)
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

## Upload Data Flow

### Manual Upload (via UI)
1. Upload HTML file via `/admin/chapters/[id]` import form
2. System detects report type (PALMS, Sponsor) from content
3. Parser extracts member data and metadata
4. Preview shows matched/unmatched members
5. Confirm to commit data to `RawActivityData` table

### Automated Upload (via Worker)
1. Worker downloads report from BNI Connect
2. Worker saves HTML to `worker/reports/` directory
3. Worker calls Import API with HTML content
4. System processes and imports to database

### Import API Endpoints
```
POST /api/chapters/{chapterId}/import/preview
  - Body: FormData with file + reportType
  - Returns: Preview of what will be imported

POST /api/chapters/{chapterId}/import
  - Body: FormData with file + reportType
  - Returns: Import result with matched/unmatched counts
```

### Supported Formats
| Report | HTML Parser | Excel Parser |
|--------|-------------|--------------|
| PALMS | ✅ `parseHtmlPalmsReport()` | ✅ `parseExcelBuffer()` |
| Slips Audit | ✅ Uses PALMS parser | ✅ `parseExcelBuffer()` |
| Sponsor | ✅ `parseHtmlSponsorReport()` | ✅ `parseExcelBuffer()` |

## Meeting Day Calculation

The system automatically calculates the most recent Wednesday for Slips Audit:

```typescript
function getMostRecentMeetingDay(): Date {
  const today = new Date();
  const dayOfWeek = today.getDay(); // 0=Sun, 3=Wed

  let daysSinceWednesday = dayOfWeek - 3;
  if (daysSinceWednesday < 0) {
    daysSinceWednesday += 7;
  }

  const meetingDay = new Date(today);
  meetingDay.setDate(today.getDate() - daysSinceWednesday);
  return meetingDay;
}
```

## Troubleshooting

### Login Fails
- Verify credentials in `.env`
- Check if BNI Connect has changed their login flow
- Use Playwright codegen to capture new selectors: `npx playwright codegen https://www.bniconnectglobal.com/login/`

### Report Not Found
- Verify navigation path hasn't changed
- Check date format (DD/MM/YYYY for PALMS, YYYY-MM-DD for Slips Audit)
- Take screenshot on error: saved to `test-error-*.png`

### No Data for Date
- Slips Audit only available for actual meeting dates
- Check if meeting occurred on that Wednesday
- Status must be "Draft" or "Complete" (no link = no meeting data)

### Parser Issues
- Check HTML structure in downloaded file
- Verify header row detection (needs 3+ matching patterns)
- Check column name mappings in `buildColumnMap()`

## Multi-Chapter Credential Strategy

The system is designed to support multiple chapters, each with their own BNI credentials.

### Current Model (Single Chapter)
```
Chapter (Kronos)
    └── BniCredential (encrypted username/password)
    └── BniFetchSchedule (9 PM daily)
```

### Future Model (Multi-Chapter)
```
Chapter (Kronos)
    └── BniCredential (Kronos admin's login)
    └── BniFetchSchedule (custom schedule)

Chapter (Another Chapter)
    └── BniCredential (Their admin's login)
    └── BniFetchSchedule (custom schedule)
```

### Credential Management

| Feature | Description |
|---------|-------------|
| **Storage** | Per-chapter encrypted credentials in `BniCredential` table |
| **Encryption** | AES-256-GCM with per-record IV |
| **Key** | Single server-side `BNI_ENCRYPTION_KEY` environment variable |
| **Access** | Only chapter admins can view/update their chapter's credentials |
| **Validation** | Test login before saving (`isValidated` flag) |

### UI for Chapter Admins

Chapter admins can manage their own credentials via:
- **Settings > BNI Automation** (chapter settings page)
- Form to enter/update BNI Connect username and password
- "Test Connection" button to validate credentials
- View last fetch status and history

### Schedule Configuration

Each chapter can configure their own fetch schedule:
```typescript
// Default: Daily at 9 PM
{
  earlyMonthCron: "0 21 1-7 * *",   // Days 1-7
  midMonthCron: "0 21 8-24 * *",    // Days 8-24
  lateMonthCron: "0 21 25-31 * *",  // Days 25-31
}
```

### Setup Script

```bash
# Set up credentials and schedule for a chapter
npx tsx scripts/setup-bni-automation.ts \
  --username=your@email.com \
  --password=yourpassword \
  --chapter=kronos
```

## Future Enhancements

1. ~~**Automated Scheduling**: Cron-based fetching via `BniFetchSchedule` table~~ ✅ Done
2. ~~**Database Storage**: Direct insert via `BniFetchJob` queue~~ ✅ Done
3. **Verification UI**: Compare downloaded data before upload
4. **Batch Download All Reports**: Single script to download all report types
5. **Chapter Admin UI**: Self-service credential management
6. **Schedule Editor UI**: Visual cron schedule builder
