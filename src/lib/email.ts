import nodemailer from "nodemailer";
import type { PostMeetingReport } from "@/lib/reports/post-meeting-report";
import { isUnusableMemberEmail } from "@/lib/member-access/recipient";

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || "smtp.gmail.com",
  port: Number(process.env.SMTP_PORT) || 587,
  secure: process.env.SMTP_SECURE === "true",
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

/**
 * SEC-1: split a `to` value into trimmed, non-empty entries. Strings and array
 * entries are both split on commas. Non-string entries are dropped.
 */
function parseRecipients(to: unknown): string[] {
  const raw: unknown[] = Array.isArray(to) ? to : [to];
  return raw
    .flatMap((entry) => (typeof entry === "string" ? entry.split(",") : []))
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

/** True when ANY parsed entry is unusable (unchanged `some` meaning; the rule now lives in member-access/recipient). */
export function isDummyEmail(to: string | string[]): boolean {
  return parseRecipients(to).some((addr) => isUnusableMemberEmail(addr));
}

/** SEC-1: true when at least one parsed entry is usable. Used by the admin notification guards (§4d). */
function hasUsableRecipients(to: unknown): boolean {
  return parseRecipients(to).some((addr) => !isUnusableMemberEmail(addr));
}

function isMockTransport(): boolean {
  const fn = transporter.sendMail as unknown as { _isMockFunction?: boolean; mock?: unknown };
  return Boolean(fn && (fn._isMockFunction || typeof fn.mock === "object"));
}

/**
 * SEC-1: the one reading of the DISABLE_EMAILS kill switch. Read at call time,
 * not at import. The OTP send route checks it before sendOtp, so a disabled
 * mailer never uses up an allowance or creates a code row.
 */
export function isEmailSendingDisabled(): boolean {
  return process.env.DISABLE_EMAILS === "true";
}

export async function safeSendMail(options: {
  from?: string;
  to: string | string[];
  subject: string;
  html: string;
}): Promise<void> {
  const isTest = process.env.NODE_ENV === "test" || Boolean(process.env.VITEST);
  const isMock = isMockTransport();

  // If in a test environment without an in-memory mock transport, skip real SMTP network calls
  if (isTest && !isMock) {
    console.log(`[EMAIL] Test mode detected; skipping real SMTP dispatch: "${options.subject}" to ${JSON.stringify(options.to)}`);
    return;
  }

  // SEC-1: classify every recipient on its own and keep only the usable ones.
  // This runs for real AND mocked transports, so tests see production behaviour.
  const entries = parseRecipients(options.to);
  const survivors = entries
    .filter((addr) => !isUnusableMemberEmail(addr)) // SEC1 recipient filter
    .map((addr) => addr.toLowerCase());
  if (survivors.length < entries.length) {
    console.log(`[EMAIL] Skipping ${entries.length - survivors.length} unusable recipient(s) for "${options.subject}"`);
  }
  if (survivors.length === 0) {
    return;
  }

  // Global manual kill switch if needed
  if (isEmailSendingDisabled()) {
    console.log(`[EMAIL] Email dispatch disabled via DISABLE_EMAILS`);
    return;
  }

  // An array stays an array (even with one survivor); a single string stays a string.
  const to = Array.isArray(options.to) || survivors.length > 1 ? survivors : survivors[0];
  await transporter.sendMail({ ...options, to });
}

function formatChapterDisplay(chapterName?: string | null): string {
  if (!chapterName || !chapterName.trim()) return "BNI";
  const trimmed = chapterName.trim();
  return /^bni\b/i.test(trimmed) ? trimmed : `BNI ${trimmed}`;
}

export async function sendOtpEmail(
  to: string,
  code: string,
  memberName: string,
  chapterName?: string,
) {
  const displayTitle = formatChapterDisplay(chapterName);
  const from =
    process.env.SMTP_FROM || `"${displayTitle}" <noreply@technodoc.in>`;

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    </head>
    <body style="margin:0;padding:0;background-color:#f4f4f4;font-family:Arial,Helvetica,sans-serif;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f4f4f4;padding:24px 0;">
        <tr>
          <td align="center">
            <table role="presentation" width="480" cellpadding="0" cellspacing="0" style="background-color:#ffffff;border-radius:8px;overflow:hidden;">
              <!-- Header -->
              <tr>
                <td style="background-color:#cc0000;padding:24px;text-align:center;">
                  <h1 style="margin:0;color:#ffffff;font-size:24px;font-weight:bold;">${escapeHtml(displayTitle)}</h1>
                  <p style="margin:4px 0 0;color:#ffcccc;font-size:13px;">Profile Verification</p>
                </td>
              </tr>
              <!-- Body -->
              <tr>
                <td style="padding:32px 24px;">
                  <p style="margin:0 0 16px;color:#333333;font-size:16px;">
                    Hi <strong>${memberName}</strong>,
                  </p>
                  <p style="margin:0 0 24px;color:#555555;font-size:14px;">
                    Use the following code to verify your profile. This code expires in 10 minutes.
                  </p>
                  <div style="text-align:center;margin:0 0 24px;">
                    <span style="display:inline-block;background-color:#f8f8f8;border:2px solid #cc0000;border-radius:8px;padding:16px 32px;font-size:32px;font-weight:bold;letter-spacing:8px;color:#cc0000;">
                      ${code}
                    </span>
                  </div>
                  <p style="margin:0;color:#999999;font-size:12px;text-align:center;">
                    If you did not request this code, you can safely ignore this email.
                  </p>
                </td>
              </tr>
              <!-- Footer -->
              <tr>
                <td style="background-color:#fafafa;padding:16px 24px;text-align:center;border-top:1px solid #eeeeee;">
                  <p style="margin:0;color:#999999;font-size:11px;">
                    Powered by <strong>TechnoDoc Solutions</strong>
                  </p>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </body>
    </html>
  `;

  await safeSendMail({
    from,
    to,
    subject: "Your Profile Verification Code",
    html,
  });
}

const FETCH_ALERT_RECIPIENT =
  process.env.FETCH_FAILURE_ALERT_EMAIL || "developer02@technodoc.in";

export async function sendFetchFailureAlertEmail(
  chapterName: string,
  reportType: string,
  errorMessage: string | null
): Promise<void> {
  if (process.env.NODE_ENV === "test" || process.env.VITEST) {
    return;
  }
  const displayTitle = formatChapterDisplay(chapterName);
  const from =
    process.env.SMTP_FROM || `"${displayTitle}" <noreply@technodoc.in>`;
  const timestamp = new Date().toISOString();

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    </head>
    <body style="margin:0;padding:0;background-color:#f4f4f4;font-family:Arial,Helvetica,sans-serif;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f4f4f4;padding:24px 0;">
        <tr>
          <td align="center">
            <table role="presentation" width="480" cellpadding="0" cellspacing="0" style="background-color:#ffffff;border-radius:8px;overflow:hidden;">
              <tr>
                <td style="background-color:#cc0000;padding:24px;text-align:center;">
                  <h1 style="margin:0;color:#ffffff;font-size:24px;font-weight:bold;">${escapeHtml(displayTitle)}</h1>
                  <p style="margin:4px 0 0;color:#ffcccc;font-size:13px;">Fetch Failure Alert</p>
                </td>
              </tr>
              <tr>
                <td style="padding:32px 24px;">
                  <p style="margin:0 0 16px;color:#333333;font-size:16px;">
                    The <strong>${reportType}</strong> fetch for <strong>${chapterName}</strong> has started failing.
                  </p>
                  <p style="margin:0 0 16px;color:#555555;font-size:14px;">
                    Error: ${errorMessage || "(no error message provided)"}
                  </p>
                  <p style="margin:0;color:#999999;font-size:12px;">
                    ${timestamp}
                  </p>
                </td>
              </tr>
              <tr>
                <td style="background-color:#fafafa;padding:16px 24px;text-align:center;border-top:1px solid #eeeeee;">
                  <p style="margin:0;color:#999999;font-size:11px;">
                    Powered by <strong>TechnoDoc Solutions</strong>
                  </p>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </body>
    </html>
  `;

  await safeSendMail({
    from,
    to: FETCH_ALERT_RECIPIENT,
    subject: `[${displayTitle}] BNI fetch failing — ${chapterName} (${reportType})`,
    html,
  });
}

export async function sendFetchRecoveryAlertEmail(
  chapterName: string,
  reportType: string
): Promise<void> {
  if (process.env.NODE_ENV === "test" || process.env.VITEST) {
    return;
  }
  const displayTitle = formatChapterDisplay(chapterName);
  const from =
    process.env.SMTP_FROM || `"${displayTitle}" <noreply@technodoc.in>`;
  const timestamp = new Date().toISOString();
  const recipients = FETCH_ALERT_RECIPIENT;

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    </head>
    <body style="margin:0;padding:0;background-color:#f4f4f4;font-family:Arial,Helvetica,sans-serif;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f4f4f4;padding:24px 0;">
        <tr>
          <td align="center">
            <table role="presentation" width="480" cellpadding="0" cellspacing="0" style="background-color:#ffffff;border-radius:8px;overflow:hidden;">
              <tr>
                <td style="background-color:#0a8a3d;padding:24px;text-align:center;">
                  <h1 style="margin:0;color:#ffffff;font-size:24px;font-weight:bold;">${escapeHtml(displayTitle)}</h1>
                  <p style="margin:4px 0 0;color:#d4f5df;font-size:13px;">Fetch Recovered</p>
                </td>
              </tr>
              <tr>
                <td style="padding:32px 24px;">
                  <p style="margin:0 0 16px;color:#333333;font-size:16px;">
                    The <strong>${reportType}</strong> fetch for <strong>${chapterName}</strong> is succeeding again.
                  </p>
                  <p style="margin:0;color:#999999;font-size:12px;">
                    ${timestamp}
                  </p>
                </td>
              </tr>
              <tr>
                <td style="background-color:#fafafa;padding:16px 24px;text-align:center;border-top:1px solid #eeeeee;">
                  <p style="margin:0;color:#999999;font-size:11px;">
                    Powered by <strong>TechnoDoc Solutions</strong>
                  </p>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </body>
    </html>
  `;

  await safeSendMail({
    from,
    to: recipients,
    subject: `[${displayTitle}] BNI fetch recovered — ${chapterName} (${reportType})`,
    html,
  });
}

const PROFILE_SUBMISSION_NOTIFY_EMAIL =
  process.env.PROFILE_SUBMISSION_NOTIFY_EMAIL || "developer02@technodoc.in";

// submittedData/memberName/etc. below come from the public, unauthenticated
// profile form — escape before interpolating into HTML email bodies so a
// member can't inject markup/scripts into their own confirmation email or
// the admin notification email.
function escapeHtml(value: unknown): string {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const FIELD_LABELS: Record<string, string> = {
  displayFirstName: "First Name",
  displayLastName: "Last Name",
  companyName: "Company Name",
  phoneNumber: "Phone Number",
  email: "Email",
  joinDate: "Join Date",
  bniCategory: "BNI Category",
  presentingCategory: "Presenting Category",
  productsServices: "Products/Services",
  businessDescription: "Business Description",
  specificAsk: "Specific Ask",
  generalAsk: "General Ask",
  specificGive: "Specific Give",
  officeAddressLine1: "Office Address Line 1",
  officeAddressLine2: "Office Address Line 2",
  officeArea: "Office Area",
  officeCity: "Office City",
  officeState: "Office State",
  officeCountry: "Office Country",
  officeMapsLink: "Office Maps Link",
  memberPhotoUrl: "Member Photo",
  companyLogoUrl: "Company Logo",
  productServiceVideo: "Product/Service Video",
  productPhotos: "Product Photos",
  photoCropX: "Photo Crop X",
  photoCropY: "Photo Crop Y",
  photoCropZoom: "Photo Crop Zoom",
  dateOfBirth: "Date of Birth",
  gender: "Gender",
  bloodGroup: "Blood Group",
  maritalStatus: "Marital Status",
  hasChildren: "Has Children",
  childrenDetails: "Children Details",
  spouseDetails: "Spouse Details",
  residenceAddressLine1: "Residence Address Line 1",
  residenceAddressLine2: "Residence Address Line 2",
  residenceArea: "Residence Area",
  residenceCity: "Residence City",
  residenceState: "Residence State",
  residenceCountry: "Residence Country",
  residenceMapsLink: "Residence Maps Link",
};

export function formatSubmittedFields(data: Record<string, unknown>): string {
  return Object.entries(data)
    .filter(([, value]) => value !== undefined && value !== null && value !== "")
    .map(([key, value]) => {
      const label = FIELD_LABELS[key] || key;
      return `<tr><td style="padding:4px 12px 4px 0;color:#666;">${escapeHtml(label)}</td><td style="padding:4px 0;">${escapeHtml(value)}</td></tr>`;
    })
    .join("");
}

function formatIndianNumber(value: number): string {
  return new Intl.NumberFormat("en-IN").format(value);
}

function formatRupees(value: number): string {
  return `Rs. ${formatIndianNumber(value)}`;
}

export async function sendPostMeetingReportEmail({
  to,
  chapterName,
  meetingDate,
  report,
}: {
  to: string[];
  chapterName: string;
  meetingDate: string;
  report: PostMeetingReport;
}): Promise<void> {
  const displayTitle = formatChapterDisplay(chapterName);
  const from = process.env.SMTP_FROM || `"${displayTitle}" <noreply@technodoc.in>`;
  const summary = report.summary;
  const highlights = (report.extras.highlights ?? []).slice(0, 3);
  const highlightsHtml = highlights
    .map(
      (highlight) =>
        `<li style="margin:0 0 8px;color:#555555;font-size:14px;">${escapeHtml(highlight)}</li>`,
    )
    .join("");

  const metricRows = [
    ["Attendance rate", `${formatIndianNumber(summary.attendance.attendanceRate)}%`],
    ["121s", formatIndianNumber(summary.oneToOnesTotal)],
    ["Referrals given", formatIndianNumber(summary.referralsGivenTotal)],
    ["Referrals received", formatIndianNumber(summary.referralsReceivedTotal)],
    ["Visitors", formatIndianNumber(summary.visitorsTotal)],
    ["Revenue", formatRupees(summary.revenueTotal)],
  ];

  const metricsHtml = metricRows
    .map(
      ([label, value]) => `
        <tr>
          <td style="padding:8px 0;color:#666666;font-size:14px;border-bottom:1px solid #eeeeee;">${escapeHtml(label)}</td>
          <td align="right" style="padding:8px 0;color:#222222;font-size:14px;font-weight:bold;border-bottom:1px solid #eeeeee;">${escapeHtml(value)}</td>
        </tr>
      `,
    )
    .join("");

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    </head>
    <body style="margin:0;padding:0;background-color:#f4f4f4;font-family:Arial,Helvetica,sans-serif;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f4f4f4;padding:24px 0;">
        <tr>
          <td align="center">
            <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="background-color:#ffffff;border-radius:8px;overflow:hidden;">
              <tr>
                <td style="background-color:#cc0000;padding:24px;text-align:center;">
                  <h1 style="margin:0;color:#ffffff;font-size:24px;font-weight:bold;">${escapeHtml(displayTitle)}</h1>
                  <p style="margin:4px 0 0;color:#ffcccc;font-size:13px;">Post-Meeting Report</p>
                </td>
              </tr>
              <tr>
                <td style="padding:32px 24px;">
                  <p style="margin:0 0 16px;color:#333333;font-size:16px;">
                    <strong>${escapeHtml(chapterName)}</strong> post-meeting report for <strong>${escapeHtml(meetingDate)}</strong>
                  </p>
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px;">
                    ${metricsHtml}
                  </table>
                  <p style="margin:0 0 12px;color:#333333;font-size:15px;font-weight:bold;">Top highlights</p>
                  <ul style="margin:0 0 24px 20px;padding:0;">
                    ${highlightsHtml || '<li style="margin:0;color:#555555;font-size:14px;">No highlights available.</li>'}
                  </ul>
                  <p style="margin:0;color:#999999;font-size:12px;">
                    Sent from the Kronos post-meeting report page.
                  </p>
                </td>
              </tr>
              <tr>
                <td style="background-color:#fafafa;padding:16px 24px;text-align:center;border-top:1px solid #eeeeee;">
                  <p style="margin:0;color:#999999;font-size:11px;">
                    Powered by <strong>TechnoDoc Solutions</strong>
                  </p>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </body>
    </html>
  `;

  await safeSendMail({
    from,
    to,
    subject: `Post-meeting report — ${chapterName} — ${meetingDate}`,
    html,
  });
}

export async function sendProfileSubmissionConfirmationEmail(
  to: string,
  memberName: string,
  chapterName: string,
  submittedData: Record<string, unknown>
): Promise<void> {
  const displayTitle = formatChapterDisplay(chapterName);
  const from = process.env.SMTP_FROM || `"${displayTitle}" <noreply@technodoc.in>`;
  const rows = formatSubmittedFields(submittedData);

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    </head>
    <body style="margin:0;padding:0;background-color:#f4f4f4;font-family:Arial,Helvetica,sans-serif;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f4f4f4;padding:24px 0;">
        <tr>
          <td align="center">
            <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="background-color:#ffffff;border-radius:8px;overflow:hidden;">
              <tr>
                <td style="background-color:#cc0000;padding:24px;text-align:center;">
                  <h1 style="margin:0;color:#ffffff;font-size:24px;font-weight:bold;">${escapeHtml(displayTitle)}</h1>
                  <p style="margin:4px 0 0;color:#ffcccc;font-size:13px;">Profile Update Submitted</p>
                </td>
              </tr>
              <tr>
                <td style="padding:32px 24px;">
                  <p style="margin:0 0 16px;color:#333333;font-size:16px;">
                    Hi <strong>${escapeHtml(memberName)}</strong>,
                  </p>
                  <p style="margin:0 0 24px;color:#555555;font-size:14px;">
                    Your profile update for <strong>${escapeHtml(chapterName)}</strong> was submitted and is now pending admin review.
                  </p>
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;">
                    ${rows}
                  </table>
                </td>
              </tr>
              <tr>
                <td style="background-color:#fafafa;padding:16px 24px;text-align:center;border-top:1px solid #eeeeee;">
                  <p style="margin:0;color:#999999;font-size:11px;">
                    Powered by <strong>TechnoDoc Solutions</strong>
                  </p>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </body>
    </html>
  `;

  await safeSendMail({
    from,
    to,
    subject: `Profile Update Submitted — ${chapterName}`,
    html,
  });
}

export async function sendProfileSubmissionAdminNotificationEmail(
  chapterName: string,
  memberName: string,
  memberEmail: string,
  submittedData: Record<string, unknown>
): Promise<void> {
  if (process.env.NODE_ENV === "test" || process.env.VITEST) {
    return;
  }
  if (!PROFILE_SUBMISSION_NOTIFY_EMAIL || PROFILE_SUBMISSION_NOTIFY_EMAIL === "disabled" || !hasUsableRecipients(PROFILE_SUBMISSION_NOTIFY_EMAIL)) {
    return;
  }
  const displayTitle = formatChapterDisplay(chapterName);
  const from = process.env.SMTP_FROM || `"${displayTitle}" <noreply@technodoc.in>`;
  const rows = formatSubmittedFields(submittedData);

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    </head>
    <body style="margin:0;padding:0;background-color:#f4f4f4;font-family:Arial,Helvetica,sans-serif;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f4f4f4;padding:24px 0;">
        <tr>
          <td align="center">
            <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="background-color:#ffffff;border-radius:8px;overflow:hidden;">
              <tr>
                <td style="background-color:#cc0000;padding:24px;text-align:center;">
                  <h1 style="margin:0;color:#ffffff;font-size:24px;font-weight:bold;">${escapeHtml(displayTitle)}</h1>
                  <p style="margin:4px 0 0;color:#ffcccc;font-size:13px;">New Profile Submission</p>
                </td>
              </tr>
              <tr>
                <td style="padding:32px 24px;">
                  <p style="margin:0 0 16px;color:#333333;font-size:16px;">
                    New profile submission for <strong>${escapeHtml(chapterName)}</strong>.
                  </p>
                  <p style="margin:0 0 24px;color:#555555;font-size:14px;">
                    Member: <strong>${escapeHtml(memberName)}</strong> (${escapeHtml(memberEmail)})<br />
                    Review it on the chapter's Profile Reviews page.
                  </p>
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;">
                    ${rows}
                  </table>
                </td>
              </tr>
              <tr>
                <td style="background-color:#fafafa;padding:16px 24px;text-align:center;border-top:1px solid #eeeeee;">
                  <p style="margin:0;color:#999999;font-size:11px;">
                    Powered by <strong>TechnoDoc Solutions</strong>
                  </p>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </body>
    </html>
  `;

  await safeSendMail({
    from,
    to: PROFILE_SUBMISSION_NOTIFY_EMAIL,
    subject: `[${chapterName}] New profile submission — ${chapterName} (${memberName})`,
    html,
  });
}

export async function sendAdminWelcomeEmail(
  to: string,
  firstName: string,
  lastName: string,
  chapterName: string,
  randomPassword: string
): Promise<void> {
  const displayTitle = formatChapterDisplay(chapterName);
  const from = process.env.SMTP_FROM || `"${displayTitle}" <noreply@technodoc.in>`;

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    </head>
    <body style="margin:0;padding:0;background-color:#f4f4f4;font-family:Arial,Helvetica,sans-serif;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f4f4f4;padding:24px 0;">
        <tr>
          <td align="center">
            <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="background-color:#ffffff;border-radius:8px;overflow:hidden;">
              <tr>
                <td style="background-color:#cc0000;padding:24px;text-align:center;">
                  <h1 style="margin:0;color:#ffffff;font-size:24px;font-weight:bold;">${escapeHtml(displayTitle)}</h1>
                  <p style="margin:4px 0 0;color:#ffcccc;font-size:13px;">Welcome to your new chapter!</p>
                </td>
              </tr>
              <tr>
                <td style="padding:32px 24px;">
                  <p style="margin:0 0 16px;color:#333333;font-size:16px;">
                    Hi <strong>${escapeHtml(firstName)} ${escapeHtml(lastName)}</strong>,
                  </p>
                  <p style="margin:0 0 16px;color:#555555;font-size:14px;">
                    Your new chapter <strong>${escapeHtml(chapterName)}</strong> has been successfully created.
                  </p>
                  <p style="margin:0 0 8px;color:#555555;font-size:14px;">
                    Here are your temporary login details:
                  </p>
                  <p style="margin:0 0 8px;color:#555555;font-size:14px;">
                    <strong>Email:</strong> ${escapeHtml(to)}
                  </p>
                  <p style="margin:0 0 24px;color:#555555;font-size:14px;">
                    <strong>Password:</strong> ${escapeHtml(randomPassword)}
                  </p>
                  <p style="margin:0 0 16px;color:#555555;font-size:14px;">
                    Please log in and change your password as soon as possible.
                  </p>
                </td>
              </tr>
              <tr>
                <td style="background-color:#fafafa;padding:16px 24px;text-align:center;border-top:1px solid #eeeeee;">
                  <p style="margin:0;color:#999999;font-size:11px;">
                    Powered by <strong>TechnoDoc Solutions</strong>
                  </p>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </body>
    </html>
  `;

  await safeSendMail({
    from,
    to,
    subject: `Welcome to ${displayTitle}`,
    html,
  });
}

/**
 * Durable chapter-provisioning notifications carry setup guidance only. The
 * recipient's account and onboarding proof stay in their authenticated flow,
 * never in the email body or the outbox record.
 */
export async function sendChapterProvisionedSetupEmail(input: {
  to: string;
  recipientName: string;
  chapterName: string;
}): Promise<void> {
  const displayTitle = formatChapterDisplay(input.chapterName);
  const from = process.env.SMTP_FROM || `"${displayTitle}" <noreply@technodoc.in>`;
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    </head>
    <body style="margin:0;padding:0;background-color:#f4f4f4;font-family:Arial,Helvetica,sans-serif;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f4f4f4;padding:24px 0;">
        <tr><td align="center">
          <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="background-color:#ffffff;border-radius:8px;overflow:hidden;">
            <tr><td style="background-color:#cc0000;padding:24px;text-align:center;"><h1 style="margin:0;color:#ffffff;font-size:24px;">${escapeHtml(displayTitle)}</h1></td></tr>
            <tr><td style="padding:32px 24px;">
              <p style="margin:0 0 16px;color:#333333;font-size:16px;">Hi <strong>${escapeHtml(input.recipientName)}</strong>,</p>
              <p style="margin:0 0 16px;color:#555555;font-size:14px;">Your chapter <strong>${escapeHtml(input.chapterName)}</strong> is ready for setup.</p>
              <p style="margin:0;color:#555555;font-size:14px;">Complete the purchase step, then sign in to continue configuring your chapter.</p>
            </td></tr>
          </table>
        </td></tr>
      </table>
    </body>
    </html>
  `;
  await safeSendMail({
    from,
    to: input.to,
    subject: `${input.chapterName} is ready for setup`,
    html,
  });
}

export type ChapterSettingsChange = {
  field: string;
  from: string;
  to: string;
};

const CHAPTER_SETTINGS_NOTIFY_EMAIL =
  process.env.CHAPTER_SETTINGS_NOTIFY_EMAIL ||
  process.env.FETCH_FAILURE_ALERT_EMAIL ||
  "developer02@technodoc.in";

/**
 * Emails chapter admin + platform ops when chapter profile settings change
 * (Meeting Day, name, timezone, tagline, public PIN, etc.).
 */
export async function sendChapterSettingsChangeEmail(params: {
  chapterName: string;
  changedByName: string;
  changedByEmail: string;
  changes: ChapterSettingsChange[];
  extraRecipients?: string[];
}): Promise<void> {
  if (process.env.NODE_ENV === "test" || process.env.VITEST) {
    return;
  }
  if (!params.changes.length) return;

  const displayTitle = formatChapterDisplay(params.chapterName);
  const from = process.env.SMTP_FROM || `"${displayTitle}" <noreply@technodoc.in>`;

  const recipients = new Set<string>();
  if (params.changedByEmail && hasUsableRecipients(params.changedByEmail)) {
    recipients.add(params.changedByEmail.trim().toLowerCase());
  }
  if (
    CHAPTER_SETTINGS_NOTIFY_EMAIL &&
    CHAPTER_SETTINGS_NOTIFY_EMAIL !== "disabled" &&
    hasUsableRecipients(CHAPTER_SETTINGS_NOTIFY_EMAIL)
  ) {
    recipients.add(CHAPTER_SETTINGS_NOTIFY_EMAIL.trim().toLowerCase());
  }
  for (const extra of params.extraRecipients ?? []) {
    if (extra && hasUsableRecipients(extra)) recipients.add(extra.trim().toLowerCase());
  }
  if (recipients.size === 0) return;

  const rows = params.changes
    .map(
      (c) => `
      <tr>
        <td style="padding:8px 12px;border-bottom:1px solid #eeeeee;color:#333;font-size:14px;font-weight:bold;">${escapeHtml(c.field)}</td>
        <td style="padding:8px 12px;border-bottom:1px solid #eeeeee;color:#666;font-size:14px;">${escapeHtml(c.from || "—")}</td>
        <td style="padding:8px 12px;border-bottom:1px solid #eeeeee;color:#111;font-size:14px;">${escapeHtml(c.to || "—")}</td>
      </tr>`,
    )
    .join("");

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    </head>
    <body style="margin:0;padding:0;background-color:#f4f4f4;font-family:Arial,Helvetica,sans-serif;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f4f4f4;padding:24px 0;">
        <tr>
          <td align="center">
            <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="background-color:#ffffff;border-radius:8px;overflow:hidden;">
              <tr>
                <td style="background-color:#cc0000;padding:24px;text-align:center;">
                  <h1 style="margin:0;color:#ffffff;font-size:24px;font-weight:bold;">${escapeHtml(displayTitle)}</h1>
                  <p style="margin:4px 0 0;color:#ffcccc;font-size:13px;">Chapter Settings Updated</p>
                </td>
              </tr>
              <tr>
                <td style="padding:32px 24px;">
                  <p style="margin:0 0 16px;color:#333333;font-size:16px;">
                    Chapter settings for <strong>${escapeHtml(params.chapterName)}</strong> were changed.
                  </p>
                  <p style="margin:0 0 24px;color:#555555;font-size:14px;">
                    Changed by: <strong>${escapeHtml(params.changedByName)}</strong>
                    (${escapeHtml(params.changedByEmail)})
                  </p>
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #eeeeee;border-radius:6px;overflow:hidden;">
                    <tr style="background-color:#fafafa;">
                      <th align="left" style="padding:8px 12px;font-size:12px;color:#666;text-transform:uppercase;">Field</th>
                      <th align="left" style="padding:8px 12px;font-size:12px;color:#666;text-transform:uppercase;">From</th>
                      <th align="left" style="padding:8px 12px;font-size:12px;color:#666;text-transform:uppercase;">To</th>
                    </tr>
                    ${rows}
                  </table>
                </td>
              </tr>
              <tr>
                <td style="background-color:#fafafa;padding:16px 24px;text-align:center;border-top:1px solid #eeeeee;">
                  <p style="margin:0;color:#999999;font-size:11px;">
                    Powered by <strong>TechnoDoc Solutions</strong>
                  </p>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </body>
    </html>
  `;

  const changeSummary = params.changes.map((c) => c.field).join(", ");
  await safeSendMail({
    from,
    to: Array.from(recipients),
    subject: `[${params.chapterName}] Settings changed: ${changeSummary}`,
    html,
  });
}
