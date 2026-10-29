import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockSendMail } = vi.hoisted(() => ({
  mockSendMail: vi.fn(),
}));

vi.mock("nodemailer", () => ({
  default: {
    createTransport: vi.fn(() => ({
      sendMail: mockSendMail,
    })),
  },
}));

import { formatSubmittedFields, safeSendMail, sendChapterProvisionedSetupEmail, sendOtpEmail, sendPostMeetingReportEmail, isDummyEmail } from "../email";

describe("isDummyEmail", () => {
  it("identifies standard RFC 2606 example and test domains as dummy", () => {
    expect(isDummyEmail("admin-12345@example.com")).toBe(true);
    expect(isDummyEmail("test@example.org")).toBe(true);
    expect(isDummyEmail("user@example.net")).toBe(true);
    expect(isDummyEmail("john@test.com")).toBe(true);
    expect(isDummyEmail("dev@localhost")).toBe(true);
    expect(isDummyEmail("anyone@domain.test")).toBe(true);
    expect(isDummyEmail("mock@subdomain.invalid")).toBe(true);
  });

  it("identifies arrays containing dummy domains", () => {
    expect(isDummyEmail(["president@example.com", "admin@example.com"])).toBe(true);
    expect(isDummyEmail(["real@technodoc.in", "admin@example.com"])).toBe(true);
  });

  it("does not flag real corporate or public domains", () => {
    expect(isDummyEmail("developer02@technodoc.in")).toBe(false);
    expect(isDummyEmail("president@bnikronos.in")).toBe(false);
    expect(isDummyEmail("member@gmail.com")).toBe(false);
  });
});

describe("formatSubmittedFields", () => {
  it("skips undefined, null, and empty-string values", () => {
    const html = formatSubmittedFields({
      displayFirstName: "Sasha",
      phoneNumber: undefined,
      companyName: null,
      businessDescription: "",
    });

    expect(html).toContain("Sasha");
    expect(html).not.toContain("phoneNumber");
    expect(html).not.toContain("companyName");
    expect(html).not.toContain("businessDescription");
  });

  it("maps known keys to their human-readable label", () => {
    const html = formatSubmittedFields({ displayFirstName: "Sasha", bloodGroup: "O+" });

    expect(html).toContain("First Name");
    expect(html).toContain("Blood Group");
    expect(html).toContain("Sasha");
    expect(html).toContain("O+");
  });

  it("falls back to the raw camelCase key for an unmapped field", () => {
    const html = formatSubmittedFields({ someUnknownField: "value" });

    expect(html).toContain("someUnknownField");
    expect(html).toContain("value");
  });

  it("returns an empty string for an all-empty payload", () => {
    const html = formatSubmittedFields({ a: undefined, b: null, c: "" });
    expect(html).toBe("");
  });

  it("escapes HTML in submitted values — this data comes from the public profile form", () => {
    const html = formatSubmittedFields({
      businessDescription: '<img src=x onerror=alert(1)>&"quoted"',
    });

    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;&amp;&quot;quoted&quot;");
  });
});

describe("sendPostMeetingReportEmail", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("sends the post-meeting report with BNI header, subject, totals, and highlights", async () => {
    await sendPostMeetingReportEmail({
      to: ["president@company.co.in", "admin@company.co.in"],
      chapterName: "Kronos",
      meetingDate: "2026-05-14",
      report: {
        summary: {
          meetingDate: "2026-05-14",
          oneToOnesTotal: 9,
          referralsGivenTotal: 18,
          referralsReceivedTotal: 11,
          visitorsTotal: 3,
          revenueTotal: 125000,
          memberCount: 40,
          attendance: {
            present: 36,
            absent: 2,
            substitute: 2,
            total: 40,
            attendanceRate: 90,
          },
        },
        members: [],
        extras: {
          highlights: [
            "Jane Doe led referrals given with 8",
            "90% attendance rate across 40 members",
            "Rs. 1,25,000 TYFCB generated",
          ],
        },
      },
    });

    expect(mockSendMail).toHaveBeenCalledTimes(1);
    expect(mockSendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: ["president@company.co.in", "admin@company.co.in"],
        subject: "Post-meeting report — Kronos — 2026-05-14",
        html: expect.stringContaining("Post-Meeting Report"),
      }),
    );
    const html = mockSendMail.mock.calls[0][0].html as string;
    expect(html).toContain("background-color:#cc0000");
    expect(html).toContain("Kronos");
    expect(html).toContain("2026-05-14");
    expect(html).toContain("90%");
    expect(html).toContain("9");
    expect(html).toContain("18");
    expect(html).toContain("11");
    expect(html).toContain("3");
    expect(html).toContain("Rs. 1,25,000");
    expect(html).toContain("Jane Doe led referrals given with 8");
  });
});

describe("sendChapterProvisionedSetupEmail", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("sends setup instructions without a password or any capability material", async () => {
    await sendChapterProvisionedSetupEmail({
      to: "admin@company.co.in",
      recipientName: "Asha Admin",
      chapterName: "New Chapter",
    });

    expect(mockSendMail).toHaveBeenCalledWith(expect.objectContaining({
      to: "admin@company.co.in",
      subject: "New Chapter is ready for setup",
    }));
    const html = mockSendMail.mock.calls[0][0].html as string;
    expect(html).toContain("Asha Admin");
    expect(html).toContain("New Chapter");
    expect(html).not.toMatch(/password|capability|token/i);
  });
});

describe("SEC1 transport filter with the mocked transport", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("SEC1 reserved recipients stay suppressed with mocked transport", async () => {
    // mockSendMail is a vi.fn mock. Before SEC-1 every one of these reached it.
    await sendChapterProvisionedSetupEmail({ to: "admin@chapter.example.test", recipientName: "Asha Admin", chapterName: "New Chapter" });
    await sendOtpEmail("sasha.shah@kronos.bni", "123456", "Sasha Shah");
    await sendOtpEmail("PLACEHOLDER", "123456", "Sasha Shah");
    await safeSendMail({ to: ["president@example.com", "admin@example.com"], subject: "SEC1 reserved", html: "<p>SEC1</p>" });
    // A parser-wrapped reserved address is unusable too.
    await sendOtpEmail("<bad@foo.test>", "123456", "Synthetic Member");
    expect(mockSendMail).not.toHaveBeenCalled();

    // Controls: usable recipients still go out, once each, with the reserved entries removed.
    await safeSendMail({ to: ["real@company.co.in", "admin@example.com"], subject: "SEC1 mixed", html: "<p>SEC1</p>" });
    await sendChapterProvisionedSetupEmail({ to: "owner@company.co.in, seat1.chapter@seating.placeholder", recipientName: "Asha Admin", chapterName: "New Chapter" });
    expect(mockSendMail).toHaveBeenCalledTimes(2);
    expect(mockSendMail.mock.calls[0][0].to).toEqual(["real@company.co.in"]);
    expect(mockSendMail.mock.calls[1][0].to).toBe("owner@company.co.in");

    // A plus-tagged, mixed-case address on a subdomain still goes out, normalized.
    await sendOtpEmail("Member+tag@Sub.Company.CO.IN", "123456", "Synthetic Member");
    expect(mockSendMail).toHaveBeenLastCalledWith(
      expect.objectContaining({ to: "member+tag@sub.company.co.in" }),
    );
  });
});
