import type { TrafficLightMember } from "@/components/dashboard/TrafficLightsTable";
import { COLOR_STATUS_HEX } from "@/lib/constants/colors";

interface PdfExportOptions {
  filename?: string;
  startMonth?: string;
  endMonth?: string;
  chapterName?: string;
}

// Use centralized 4-color system
const STATUS_COLORS = COLOR_STATUS_HEX;

function formatMonth(month: string): string {
  const [year, mo] = month.split("-").map(Number);
  const date = new Date(year, mo - 1, 1);
  return date.toLocaleDateString("en-US", { month: "short", year: "numeric" });
}

export function exportToPDF(
  members: TrafficLightMember[],
  options: PdfExportOptions = {}
): void {
  const {
    chapterName = "Traffic Lights Report",
    startMonth = "",
    endMonth = "",
  } = options;

  // Create a new window for printing
  const printWindow = window.open("", "_blank", "width=1200,height=800");
  if (!printWindow) {
    alert("Please allow popups to export PDF");
    return;
  }

  const periodLabel = startMonth && endMonth
    ? `${formatMonth(startMonth)} - ${formatMonth(endMonth)}`
    : "";

  const generatedDate = new Date().toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  // Calculate summary (4-color system)
  const summary = {
    green: members.filter((m) => m.colorStatus === "green").length,
    amber: members.filter((m) => m.colorStatus === "amber").length,
    red: members.filter((m) => m.colorStatus === "red").length,
    grey: members.filter((m) => m.colorStatus === "grey").length,
    average: members.length > 0
      ? (members.reduce((sum, m) => sum + m.totalScore, 0) / members.length).toFixed(1)
      : "0",
  };

  // Generate HTML content
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <title>${chapterName} - Traffic Lights Report</title>
      <style>
        * {
          margin: 0;
          padding: 0;
          box-sizing: border-box;
        }
        body {
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
          font-size: 10px;
          color: #333;
          padding: 20px;
        }
        .header {
          text-align: center;
          margin-bottom: 20px;
          border-bottom: 2px solid #cc0000;
          padding-bottom: 15px;
        }
        .header h1 {
          font-size: 18px;
          color: #cc0000;
          margin-bottom: 5px;
        }
        .header .subtitle {
          font-size: 12px;
          color: #666;
        }
        .meta {
          display: flex;
          justify-content: space-between;
          margin-bottom: 15px;
          font-size: 9px;
          color: #666;
        }
        .summary {
          display: flex;
          justify-content: center;
          gap: 20px;
          margin-bottom: 20px;
        }
        .summary-item {
          text-align: center;
          padding: 8px 15px;
          border-radius: 4px;
        }
        .summary-item.green { background: #e8f5e9; border: 1px solid #4caf50; }
        .summary-item.amber { background: #fff3e0; border: 1px solid #ff9800; }
        .summary-item.red { background: #ffebee; border: 1px solid #f44336; }
        .summary-item.grey { background: #f5f5f5; border: 1px solid #9e9e9e; }
        .summary-item .count {
          font-size: 16px;
          font-weight: bold;
        }
        .summary-item .label {
          font-size: 9px;
          text-transform: uppercase;
        }
        table {
          width: 100%;
          border-collapse: collapse;
          font-size: 9px;
        }
        th, td {
          padding: 6px 4px;
          text-align: center;
          border: 1px solid #ddd;
        }
        th {
          background: #f5f5f5;
          font-weight: 600;
          font-size: 8px;
        }
        th.member-col, td.member-col {
          text-align: left;
          min-width: 120px;
        }
        .score-badge {
          display: inline-block;
          padding: 2px 6px;
          border-radius: 3px;
          font-weight: bold;
          color: white;
        }
        .score-badge.light {
          color: #333;
        }
        .raw-value {
          font-size: 8px;
          color: #666;
        }
        .member-name {
          font-weight: 500;
        }
        .company {
          font-size: 8px;
          color: #666;
        }
        .footer {
          margin-top: 20px;
          text-align: center;
          font-size: 8px;
          color: #999;
          border-top: 1px solid #ddd;
          padding-top: 10px;
        }
        @media print {
          body { padding: 0; }
          .no-print { display: none; }
        }
      </style>
    </head>
    <body>
      <div class="header">
        <h1>${chapterName}</h1>
        <div class="subtitle">Traffic Lights Report</div>
        ${periodLabel ? `<div class="subtitle">${periodLabel}</div>` : ""}
      </div>

      <div class="meta">
        <span>Total Members: ${members.length}</span>
        <span>Average Score: ${summary.average}</span>
        <span>Generated: ${generatedDate}</span>
      </div>

      <div class="summary">
        <div class="summary-item green">
          <div class="count">${summary.green}</div>
          <div class="label">Green</div>
        </div>
        <div class="summary-item amber">
          <div class="count">${summary.amber}</div>
          <div class="label">Amber</div>
        </div>
        <div class="summary-item red">
          <div class="count">${summary.red}</div>
          <div class="label">Red</div>
        </div>
        <div class="summary-item grey">
          <div class="count">${summary.grey}</div>
          <div class="label">Grey</div>
        </div>
      </div>

      <table>
        <thead>
          <tr>
            <th>#</th>
            <th class="member-col">Member</th>
            <th>Total</th>
            <th>Attend</th>
            <th>1-2-1s</th>
            <th>CEUs</th>
            <th>Referrals</th>
            <th>TYFCB</th>
            <th>Visitors</th>
            <th>Sponsors</th>
          </tr>
        </thead>
        <tbody>
          ${members.map((m) => `
            <tr>
              <td>${m.rank}</td>
              <td class="member-col">
                <div class="member-name">${m.memberName}</div>
                <div class="company">${m.company}</div>
              </td>
              <td>
                <span class="score-badge${isLightColor(STATUS_COLORS[m.colorStatus]) ? " light" : ""}" style="background-color: ${STATUS_COLORS[m.colorStatus]}">
                  ${m.totalScore}
                </span>
              </td>
              <td>
                <div class="raw-value">${m.metrics.attendance.rate.toFixed(1)}%</div>
                <span class="score-badge${isLightColor(m.metrics.attendance.color) ? " light" : ""}" style="background-color: ${m.metrics.attendance.color}">
                  ${m.metrics.attendance.score}
                </span>
              </td>
              <td>
                <div class="raw-value">${m.metrics.oneToOne.perWeek.toFixed(2)}</div>
                <span class="score-badge${isLightColor(m.metrics.oneToOne.color) ? " light" : ""}" style="background-color: ${m.metrics.oneToOne.color}">
                  ${m.metrics.oneToOne.score}
                </span>
              </td>
              <td>
                <div class="raw-value">${m.metrics.ceu.perWeek.toFixed(2)}</div>
                <span class="score-badge${isLightColor(m.metrics.ceu.color) ? " light" : ""}" style="background-color: ${m.metrics.ceu.color}">
                  ${m.metrics.ceu.score}
                </span>
              </td>
              <td>
                <div class="raw-value">${m.metrics.referral.perWeek.toFixed(2)}</div>
                <span class="score-badge${isLightColor(m.metrics.referral.color) ? " light" : ""}" style="background-color: ${m.metrics.referral.color}">
                  ${m.metrics.referral.score}
                </span>
              </td>
              <td>
                <div class="raw-value">${m.metrics.tyfcb.ratio.toFixed(1)}x</div>
                <span class="score-badge${isLightColor(m.metrics.tyfcb.color) ? " light" : ""}" style="background-color: ${m.metrics.tyfcb.color}">
                  ${m.metrics.tyfcb.score}
                </span>
              </td>
              <td>
                <div class="raw-value">${m.metrics.visitor.count}</div>
                <span class="score-badge${isLightColor(m.metrics.visitor.color) ? " light" : ""}" style="background-color: ${m.metrics.visitor.color}">
                  ${m.metrics.visitor.score}
                </span>
              </td>
              <td>
                <div class="raw-value">${m.metrics.sponsor.count}</div>
                <span class="score-badge${isLightColor(m.metrics.sponsor.color) ? " light" : ""}" style="background-color: ${m.metrics.sponsor.color}">
                  ${m.metrics.sponsor.score}
                </span>
              </td>
            </tr>
          `).join("")}
        </tbody>
      </table>

      <div class="footer">
        BNI Traffic Lights Report &bull; Generated by TLR Tracker
      </div>

      <script>
        window.onload = function() {
          window.print();
        };
      </script>
    </body>
    </html>
  `;

  printWindow.document.write(html);
  printWindow.document.close();
}

function isLightColor(hexColor: string): boolean {
  const hex = hexColor.replace("#", "");
  const r = parseInt(hex.substring(0, 2), 16);
  const g = parseInt(hex.substring(2, 4), 16);
  const b = parseInt(hex.substring(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.5;
}

export default exportToPDF;
