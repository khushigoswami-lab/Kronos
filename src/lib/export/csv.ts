import Papa from "papaparse";
import type { TrafficLightMember } from "@/components/dashboard/TrafficLightsTable";

interface ExportOptions {
  filename?: string;
  startMonth?: string;
  endMonth?: string;
  chapterName?: string;
}

interface CsvRow {
  Rank: number;
  "Member Name": string;
  Company: string;
  "Total Score": number;
  Status: string;
  "Attendance Rate": string;
  "Attendance Score": number;
  "1-2-1 Per Week": string;
  "1-2-1 Score": number;
  "CEU Per Week": string;
  "CEU Score": number;
  "Referrals Per Week": string;
  "Referral Score": number;
  "TYFCB Ratio": string;
  "TYFCB Score": number;
  "Visitors Count": number;
  "Visitor Score": number;
  "Sponsors Count": number;
  "Sponsor Score": number;
}

export function exportToCSV(
  members: TrafficLightMember[],
  options: ExportOptions = {}
): void {
  const {
    filename = "traffic-lights-report",
    startMonth = "",
    endMonth = "",
    chapterName = "",
  } = options;

  // Transform member data to CSV rows
  const rows: CsvRow[] = members.map((member) => ({
    Rank: member.rank,
    "Member Name": member.memberName,
    Company: member.company,
    "Total Score": member.totalScore,
    Status: member.colorStatus.charAt(0).toUpperCase() + member.colorStatus.slice(1),
    "Attendance Rate": `${member.metrics.attendance.rate.toFixed(1)}%`,
    "Attendance Score": member.metrics.attendance.score,
    "1-2-1 Per Week": member.metrics.oneToOne.perWeek.toFixed(2),
    "1-2-1 Score": member.metrics.oneToOne.score,
    "CEU Per Week": member.metrics.ceu.perWeek.toFixed(2),
    "CEU Score": member.metrics.ceu.score,
    "Referrals Per Week": member.metrics.referral.perWeek.toFixed(2),
    "Referral Score": member.metrics.referral.score,
    "TYFCB Ratio": `${member.metrics.tyfcb.ratio.toFixed(1)}x`,
    "TYFCB Score": member.metrics.tyfcb.score,
    "Visitors Count": member.metrics.visitor.count,
    "Visitor Score": member.metrics.visitor.score,
    "Sponsors Count": member.metrics.sponsor.count,
    "Sponsor Score": member.metrics.sponsor.score,
  }));

  // Generate CSV content
  const csv = Papa.unparse(rows);

  // Add header comments with report info
  let header = "";
  if (chapterName) {
    header += `# Chapter: ${chapterName}\n`;
  }
  if (startMonth && endMonth) {
    header += `# Report Period: ${startMonth} to ${endMonth}\n`;
  }
  header += `# Generated: ${new Date().toISOString()}\n`;
  header += `# Total Members: ${members.length}\n`;
  header += "#\n";

  const csvWithHeader = header + csv;

  // Create download link
  const blob = new Blob([csvWithHeader], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  // Build filename with date range
  let fullFilename = filename;
  if (startMonth && endMonth) {
    fullFilename += `-${startMonth}-to-${endMonth}`;
  }
  fullFilename += ".csv";

  link.setAttribute("href", url);
  link.setAttribute("download", fullFilename);
  link.style.visibility = "hidden";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export default exportToCSV;
