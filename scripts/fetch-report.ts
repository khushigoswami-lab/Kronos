import { PrismaClient, BniReportType } from "@prisma/client";
import * as fs from "fs";

const prisma = new PrismaClient();

interface ReportArgs {
  chapterId?: string;
  days?: number;
  from?: string;
  to?: string;
  format?: "table" | "json" | "csv";
  type?: BniReportType;
  output?: string;
  verbose?: boolean;
}

interface HealthCheck {
  status: "pass" | "warn" | "critical";
  message: string;
}

interface HealthCheckResult {
  status: "HEALTHY" | "HEALTHY (warnings)" | "UNHEALTHY";
  checks: HealthCheck[];
}

// Parse command line arguments
function parseArgs(args: string[]): ReportArgs {
  const parsed: ReportArgs = {
    days: 2,
    format: "table",
    verbose: false,
  };

  for (const arg of args) {
    if (arg.startsWith("--chapter=")) {
      parsed.chapterId = arg.split("=")[1];
    } else if (arg.startsWith("--days=")) {
      parsed.days = parseInt(arg.split("=")[1], 10);
    } else if (arg.startsWith("--from=")) {
      parsed.from = arg.split("=")[1];
    } else if (arg.startsWith("--to=")) {
      parsed.to = arg.split("=")[1];
    } else if (arg.startsWith("--format=")) {
      const format = arg.split("=")[1];
      if (format === "table" || format === "json" || format === "csv") {
        parsed.format = format;
      }
    } else if (arg.startsWith("--type=")) {
      const type = arg.split("=")[1];
      if (type === "PALMS" || type === "SPONSOR" || type === "SLIPS_AUDIT") {
        parsed.type = type;
      }
    } else if (arg.startsWith("--output=")) {
      parsed.output = arg.split("=")[1];
    } else if (arg === "--verbose") {
      parsed.verbose = true;
    }
  }

  return parsed;
}

// Calculate date range from args
function calculateDateRange(args: ReportArgs): { startDate: Date; endDate: Date } {
  const now = new Date();

  if (args.from && args.to) {
    return {
      startDate: new Date(args.from),
      endDate: new Date(args.to),
    };
  }

  const daysBack = args.days || 2;
  const startDate = new Date(now);
  startDate.setDate(startDate.getDate() - daysBack);
  startDate.setHours(0, 0, 0, 0);

  const endDate = new Date(now);
  endDate.setHours(23, 59, 59, 999);

  return { startDate, endDate };
}

// Get chapter (first one if not specified)
async function getChapter(chapterId?: string) {
  if (chapterId) {
    return await prisma.chapter.findUnique({
      where: { id: chapterId },
      select: { id: true, name: true, meetingDay: true },
    });
  }

  return await prisma.chapter.findFirst({
    select: { id: true, name: true, meetingDay: true },
  });
}

// Get summary statistics
async function getSummaryStats(
  chapterId: string,
  startDate: Date,
  endDate: Date,
  reportType?: BniReportType
) {
  const where: any = {
    chapterId,
    startedAt: { gte: startDate, lte: endDate },
  };

  if (reportType) {
    where.reportType = reportType;
  }

  const [totalFetches, successfulFetches, failedFetches, avgDuration] = await Promise.all([
    prisma.bniFetchHistory.count({ where }),
    prisma.bniFetchHistory.count({ where: { ...where, success: true } }),
    prisma.bniFetchHistory.count({ where: { ...where, success: false } }),
    prisma.bniFetchHistory.aggregate({
      where,
      _avg: { durationMs: true },
    }),
  ]);

  const successRate = totalFetches > 0 ? (successfulFetches / totalFetches) * 100 : 0;

  return {
    totalFetches,
    successful: successfulFetches,
    failed: failedFetches,
    successRate: successRate.toFixed(1),
    avgDurationMs: Math.round(avgDuration._avg.durationMs || 0),
  };
}

// Get statistics by report type
async function getReportTypeStats(
  chapterId: string,
  startDate: Date,
  endDate: Date
) {
  const stats: Record<string, any> = {};

  for (const reportType of ["PALMS", "SPONSOR", "SLIPS_AUDIT"] as BniReportType[]) {
    const where = {
      chapterId,
      reportType,
      startedAt: { gte: startDate, lte: endDate },
    };

    const [total, successful, failed, avgDuration, totalRecords, lastFetch] = await Promise.all([
      prisma.bniFetchHistory.count({ where }),
      prisma.bniFetchHistory.count({ where: { ...where, success: true } }),
      prisma.bniFetchHistory.count({ where: { ...where, success: false } }),
      prisma.bniFetchHistory.aggregate({
        where,
        _avg: { durationMs: true },
      }),
      prisma.bniFetchHistory.aggregate({
        where: { ...where, success: true },
        _sum: { recordsImported: true },
      }),
      prisma.bniFetchHistory.findFirst({
        where: { chapterId, reportType, completedAt: { not: null } },
        orderBy: { completedAt: "desc" },
        select: {
          success: true,
          completedAt: true,
          reportMonth: true,
          durationMs: true,
          recordsImported: true,
          errorMessage: true,
        },
      }),
    ]);

    stats[reportType] = {
      total,
      successful,
      failed,
      avgDurationMs: Math.round(avgDuration._avg.durationMs || 0),
      totalRecords: totalRecords._sum.recordsImported || 0,
      lastFetch,
    };
  }

  return stats;
}

// Get recent jobs
async function getRecentJobs(chapterId: string, startDate: Date, endDate: Date) {
  return await prisma.bniFetchJob.findMany({
    where: {
      chapterId,
      createdAt: { gte: startDate, lte: endDate },
    },
    orderBy: { createdAt: "desc" },
    take: 20,
    select: {
      id: true,
      status: true,
      reportTypes: true,
      triggerType: true,
      attempts: true,
      createdAt: true,
      completedAt: true,
      lastError: true,
    },
  });
}

// Get recent fetches
async function getRecentFetches(
  chapterId: string,
  startDate: Date,
  endDate: Date,
  reportType?: BniReportType
) {
  const where: any = {
    chapterId,
    startedAt: { gte: startDate, lte: endDate },
  };

  if (reportType) {
    where.reportType = reportType;
  }

  return await prisma.bniFetchHistory.findMany({
    where,
    orderBy: { startedAt: "desc" },
    take: 50,
    select: {
      reportType: true,
      reportMonth: true,
      success: true,
      startedAt: true,
      completedAt: true,
      durationMs: true,
      errorMessage: true,
      recordsImported: true,
    },
  });
}

// Get schedule status
async function getSchedule(chapterId: string) {
  return await prisma.bniFetchSchedule.findUnique({
    where: { chapterId },
    select: {
      isEnabled: true,
      useMeetingDayScheduling: true,
      nextScheduledAt: true,
      lastScheduledAt: true,
      lastSchedulingPhase: true,
      autoFetchPalms: true,
      autoFetchSponsor: true,
      autoFetchSlipsAudit: true,
    },
  });
}

// Get credential status
async function getCredential(chapterId: string) {
  return await prisma.bniCredential.findUnique({
    where: { chapterId },
    select: {
      isValidated: true,
      lastValidatedAt: true,
      validationError: true,
      validationStatus: true,
    },
  });
}

// Get recent errors
async function getErrors(chapterId: string, startDate: Date, endDate: Date) {
  return await prisma.bniFetchHistory.findMany({
    where: {
      chapterId,
      success: false,
      startedAt: { gte: startDate, lte: endDate },
    },
    orderBy: { startedAt: "desc" },
    take: 10,
    select: {
      reportType: true,
      reportMonth: true,
      startedAt: true,
      errorMessage: true,
    },
  });
}

// Run health checks
function runHealthChecks(data: any): HealthCheckResult {
  const checks: HealthCheck[] = [];

  // 1. No recent fetches warning
  if (data.schedule?.isEnabled && data.summaryStats.totalFetches === 0) {
    checks.push({
      status: "warn",
      message: "Schedule enabled but no fetches in period",
    });
  }

  // 2. Consecutive failure detection
  for (const reportType of ["PALMS", "SPONSOR", "SLIPS_AUDIT"]) {
    const last3 = data.recentFetches
      .filter((f: any) => f.reportType === reportType)
      .slice(0, 3);

    if (last3.length >= 3 && last3.every((f: any) => !f.success)) {
      checks.push({
        status: "critical",
        message: `3 consecutive failures for ${reportType}`,
      });
    }
  }

  // 3. Credential validation
  if (!data.credential?.isValidated) {
    checks.push({
      status: "critical",
      message: "Credentials not validated",
    });
  }

  // 4. Success rate threshold
  if (data.summaryStats.totalFetches > 0) {
    const successRate = parseFloat(data.summaryStats.successRate);
    if (successRate < 80) {
      checks.push({
        status: "warn",
        message: `Success rate below 80% (${successRate.toFixed(1)}%)`,
      });
    } else {
      checks.push({
        status: "pass",
        message: `Success rate healthy (${successRate.toFixed(1)}%)`,
      });
    }
  }

  // 5. Schedule enabled check
  if (data.schedule?.isEnabled) {
    checks.push({
      status: "pass",
      message: "Automated scheduling enabled",
    });
  } else {
    checks.push({
      status: "warn",
      message: "Automated scheduling disabled",
    });
  }

  // 6. Credential validation check
  if (data.credential?.isValidated) {
    checks.push({
      status: "pass",
      message: "Credentials validated",
    });
  }

  const hasCritical = checks.some((c) => c.status === "critical");
  const hasWarning = checks.some((c) => c.status === "warn");

  return {
    status: hasCritical ? "UNHEALTHY" : hasWarning ? "HEALTHY (warnings)" : "HEALTHY",
    checks,
  };
}

// Format date
function formatDate(date: Date): string {
  return date.toISOString().split("T")[0];
}

// Format time
function formatTime(date: Date): string {
  return new Date(date).toLocaleString();
}

// Format table row
function formatTableRow(cols: (string | number)[], widths: number[]): string {
  return cols.map((col, i) => String(col).padEnd(widths[i])).join(" | ");
}

// Output as console table
function outputTable(data: any) {
  console.log("=".repeat(100));
  console.log("BNI FETCH HISTORY REPORT");
  console.log("=".repeat(100));
  console.log(`Chapter: ${data.chapter.name} (${data.chapter.id})`);
  console.log(
    `Period:  ${formatDate(data.period.from)} to ${formatDate(data.period.to)} (${data.period.days} days)`
  );
  console.log(`Generated: ${new Date().toLocaleString()}\n`);

  // Summary section
  console.log("-".repeat(100));
  console.log("SUMMARY");
  console.log("-".repeat(100));
  console.log(`Total Fetches:     ${data.summaryStats.totalFetches}`);
  console.log(
    `Successful:        ${data.summaryStats.successful} (${data.summaryStats.successRate}%)`
  );
  console.log(
    `Failed:            ${data.summaryStats.failed} (${100 - parseFloat(data.summaryStats.successRate)}%)`
  );
  console.log(`Average Duration:  ${data.summaryStats.avgDurationMs} ms\n`);

  // By report type section
  console.log("-".repeat(100));
  console.log("BY REPORT TYPE");
  console.log("-".repeat(100));
  const typeWidths = [15, 8, 10, 8, 15, 25];
  console.log(
    formatTableRow(
      ["Type", "Total", "Success", "Failed", "Avg Duration", "Last Fetch"],
      typeWidths
    )
  );
  console.log("-".repeat(100));
  for (const type of ["PALMS", "SPONSOR", "SLIPS_AUDIT"]) {
    const stats = data.reportTypeStats[type];
    console.log(
      formatTableRow(
        [
          type,
          stats.total,
          stats.successful,
          stats.failed,
          `${stats.avgDurationMs} ms`,
          stats.lastFetch?.completedAt
            ? new Date(stats.lastFetch.completedAt).toLocaleString()
            : "Never",
        ],
        typeWidths
      )
    );
  }
  console.log();

  // Schedule status section
  console.log("-".repeat(100));
  console.log("SCHEDULE STATUS");
  console.log("-".repeat(100));
  if (data.schedule) {
    console.log(`Enabled:         ${data.schedule.isEnabled ? "Yes" : "No"}`);
    console.log(
      `Next Run:        ${data.schedule.nextScheduledAt ? new Date(data.schedule.nextScheduledAt).toLocaleString() : "Not scheduled"}`
    );
    console.log(
      `Last Run:        ${data.schedule.lastScheduledAt ? new Date(data.schedule.lastScheduledAt).toLocaleString() : "Never"}`
    );
    console.log(`Phase:           ${data.schedule.lastSchedulingPhase || "N/A"}`);
    console.log(
      `Auto-Fetch:      PALMS: ${data.schedule.autoFetchPalms ? "Yes" : "No"} | ` +
        `SPONSOR: ${data.schedule.autoFetchSponsor ? "Yes" : "No"} | ` +
        `SLIPS_AUDIT: ${data.schedule.autoFetchSlipsAudit ? "Yes" : "No"}`
    );
  } else {
    console.log("No schedule configured");
  }
  console.log();

  // Recent fetches
  if (data.recentFetches.length > 0) {
    console.log("-".repeat(100));
    console.log(`RECENT FETCHES (Last ${Math.min(20, data.recentFetches.length)})`);
    console.log("-".repeat(100));
    const fetchWidths = [15, 10, 8, 12, 10, 25];
    console.log(
      formatTableRow(
        ["Type", "Month", "Status", "Duration", "Records", "Started"],
        fetchWidths
      )
    );
    console.log("-".repeat(100));
    for (const fetch of data.recentFetches.slice(0, 20)) {
      console.log(
        formatTableRow(
          [
            fetch.reportType,
            fetch.reportMonth,
            fetch.success ? "✓" : "✗",
            `${((fetch.durationMs || 0) / 1000).toFixed(1)}s`,
            fetch.recordsImported || "-",
            formatTime(fetch.startedAt),
          ],
          fetchWidths
        )
      );
    }
    console.log();
  }

  // Errors section
  if (data.errors.length > 0) {
    console.log("-".repeat(100));
    console.log("RECENT ERRORS & FAILURES");
    console.log("-".repeat(100));
    for (const error of data.errors) {
      console.log(
        `✗ ${formatTime(error.startedAt)} - ${error.reportType} (${error.reportMonth})`
      );
      if (data.verbose || !error.errorMessage) {
        console.log(`  Error: ${error.errorMessage || "Unknown error"}\n`);
      }
    }
    console.log();
  }

  // Health check section
  console.log("-".repeat(100));
  console.log("SYSTEM HEALTH CHECK");
  console.log("-".repeat(100));
  for (const check of data.healthCheck.checks) {
    const icon = check.status === "pass" ? "✓" : check.status === "warn" ? "⚠" : "✗";
    console.log(`${icon} ${check.message}`);
  }
  console.log(`\nOverall Status: ${data.healthCheck.status}`);
  console.log("=".repeat(100));
}

// Output as JSON
function outputJSON(data: any, outputFile?: string) {
  const jsonData = {
    generatedAt: new Date().toISOString(),
    chapter: data.chapter,
    period: data.period,
    summary: data.summaryStats,
    byReportType: data.reportTypeStats,
    schedule: data.schedule,
    credential: data.credential,
    recentJobs: data.recentJobs,
    recentFetches: data.recentFetches,
    errors: data.errors,
    healthCheck: data.healthCheck,
  };

  const json = JSON.stringify(jsonData, null, 2);

  if (outputFile) {
    fs.writeFileSync(outputFile, json);
    console.log(`✓ Report saved to ${outputFile}`);
  } else {
    console.log(json);
  }
}

// Output as CSV
function outputCSV(data: any, outputFile?: string) {
  const basename = outputFile || "fetch-report";

  // Write fetch history CSV
  const historyCSV = [
    "# BNI Fetch History",
    `# Chapter: ${data.chapter.name}`,
    `# Period: ${formatDate(data.period.from)} to ${formatDate(data.period.to)}`,
    `# Generated: ${new Date().toISOString()}`,
    "#",
    "Report Type,Month,Success,Started At,Completed At,Duration (ms),Records Imported,Error Message",
  ];

  for (const fetch of data.recentFetches) {
    historyCSV.push(
      [
        fetch.reportType,
        fetch.reportMonth,
        fetch.success,
        fetch.startedAt,
        fetch.completedAt || "",
        fetch.durationMs || "",
        fetch.recordsImported || "",
        `"${(fetch.errorMessage || "").replace(/"/g, '""')}"`,
      ].join(",")
    );
  }

  const historyFile = `${basename}-history.csv`;
  fs.writeFileSync(historyFile, historyCSV.join("\n"));

  // Write summary CSV
  const summaryCSV = [
    "# BNI Fetch Summary",
    `# Chapter: ${data.chapter.name}`,
    "#",
    "Metric,Value",
    `Total Fetches,${data.summaryStats.totalFetches}`,
    `Successful,${data.summaryStats.successful}`,
    `Failed,${data.summaryStats.failed}`,
    `Success Rate,${data.summaryStats.successRate}%`,
    `Average Duration (ms),${data.summaryStats.avgDurationMs}`,
    "",
    "# By Report Type",
    "Report Type,Total,Successful,Failed,Avg Duration (ms),Total Records",
  ];

  for (const type of ["PALMS", "SPONSOR", "SLIPS_AUDIT"]) {
    const stats = data.reportTypeStats[type];
    summaryCSV.push(
      `${type},${stats.total},${stats.successful},${stats.failed},${stats.avgDurationMs},${stats.totalRecords}`
    );
  }

  const summaryFile = `${basename}-summary.csv`;
  fs.writeFileSync(summaryFile, summaryCSV.join("\n"));

  console.log(`✓ Reports saved to ${historyFile} and ${summaryFile}`);
}

// Main function
async function main() {
  try {
    // 1. Parse CLI arguments
    const args = parseArgs(process.argv.slice(2));

    // 2. Get chapter
    const chapter = await getChapter(args.chapterId);
    if (!chapter) {
      console.error("✗ No chapter found");
      process.exit(1);
    }

    // 3. Calculate date range
    const { startDate, endDate } = calculateDateRange(args);

    // 4. Collect all data in parallel
    const [
      summaryStats,
      reportTypeStats,
      recentJobs,
      recentFetches,
      schedule,
      credential,
      errors,
    ] = await Promise.all([
      getSummaryStats(chapter.id, startDate, endDate, args.type),
      getReportTypeStats(chapter.id, startDate, endDate),
      getRecentJobs(chapter.id, startDate, endDate),
      getRecentFetches(chapter.id, startDate, endDate, args.type),
      getSchedule(chapter.id),
      getCredential(chapter.id),
      getErrors(chapter.id, startDate, endDate),
    ]);

    // 5. Run health checks
    const healthCheck = runHealthChecks({
      summaryStats,
      schedule,
      credential,
      errors,
      recentFetches,
    });

    // 6. Build report data structure
    const reportData = {
      chapter,
      period: { from: startDate, to: endDate, days: args.days || 2 },
      summaryStats,
      reportTypeStats,
      schedule,
      credential,
      recentJobs,
      recentFetches,
      errors,
      healthCheck,
      verbose: args.verbose,
    };

    // 7. Output in requested format
    switch (args.format) {
      case "json":
        outputJSON(reportData, args.output);
        break;
      case "csv":
        outputCSV(reportData, args.output);
        break;
      default:
        outputTable(reportData);
    }
  } catch (error) {
    console.error("✗ Error generating report:", error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

main();
