export interface AttendanceReportRow {
  name: string;
  company: string;
  status: string;
}

function csvEscape(value: string): string {
  if (/[",\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function attendanceReportCsv(meetingDate: string, rows: AttendanceReportRow[]): string {
  const lines = [
    `Meeting date,${csvEscape(meetingDate)}`,
    "Name,Company,Status",
    ...rows.map((r) => `${csvEscape(r.name)},${csvEscape(r.company)},${csvEscape(r.status)}`),
  ];
  return `${lines.join("\n")}\n`;
}
