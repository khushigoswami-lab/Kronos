import nodemailer from "nodemailer";

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || "smtp.gmail.com",
  port: Number(process.env.SMTP_PORT) || 587,
  secure: process.env.SMTP_SECURE === "true",
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

export async function sendOtpEmail(
  to: string,
  code: string,
  memberName: string
) {
  const from =
    process.env.SMTP_FROM || '"BNI Kronos" <noreply@technodoc.in>';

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
                  <h1 style="margin:0;color:#ffffff;font-size:24px;font-weight:bold;">BNI Kronos</h1>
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

  await transporter.sendMail({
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
  const from =
    process.env.SMTP_FROM || '"BNI Kronos" <noreply@technodoc.in>';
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
                  <h1 style="margin:0;color:#ffffff;font-size:24px;font-weight:bold;">BNI Kronos</h1>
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

  await transporter.sendMail({
    from,
    to: FETCH_ALERT_RECIPIENT,
    subject: `[Kronos] BNI fetch failing — ${chapterName} (${reportType})`,
    html,
  });
}

export async function sendFetchRecoveryAlertEmail(
  chapterName: string,
  reportType: string
): Promise<void> {
  const from =
    process.env.SMTP_FROM || '"BNI Kronos" <noreply@technodoc.in>';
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
                <td style="background-color:#0a8a3d;padding:24px;text-align:center;">
                  <h1 style="margin:0;color:#ffffff;font-size:24px;font-weight:bold;">BNI Kronos</h1>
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

  await transporter.sendMail({
    from,
    to: FETCH_ALERT_RECIPIENT,
    subject: `[Kronos] BNI fetch recovered — ${chapterName} (${reportType})`,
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

export async function sendProfileSubmissionConfirmationEmail(
  to: string,
  memberName: string,
  chapterName: string,
  submittedData: Record<string, unknown>
): Promise<void> {
  const from = process.env.SMTP_FROM || '"BNI Kronos" <noreply@technodoc.in>';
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
                  <h1 style="margin:0;color:#ffffff;font-size:24px;font-weight:bold;">BNI Kronos</h1>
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

  await transporter.sendMail({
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
  const from = process.env.SMTP_FROM || '"BNI Kronos" <noreply@technodoc.in>';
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
                  <h1 style="margin:0;color:#ffffff;font-size:24px;font-weight:bold;">BNI Kronos</h1>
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

  await transporter.sendMail({
    from,
    to: PROFILE_SUBMISSION_NOTIFY_EMAIL,
    subject: `[Kronos] New profile submission — ${chapterName} (${memberName})`,
    html,
  });
}
