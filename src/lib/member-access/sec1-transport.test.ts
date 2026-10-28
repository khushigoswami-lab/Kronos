import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Sent = { to: unknown; subject: string };
const sent: Sent[] = [];

async function loadEmailWithCapture() {
  vi.resetModules();
  vi.doMock("nodemailer", () => {
    const transport = {
      // A PLAIN async function on purpose (not vi.fn): email.ts must see a real, non-mock transport.
      sendMail: async (options: { to: unknown; subject: string }) => {
        sent.push({ to: options.to, subject: options.subject });
        return { messageId: "sec1-capture" };
      },
    };
    return { default: { createTransport: () => transport }, createTransport: () => transport };
  });
  return import("@/lib/email");
}

beforeEach(() => {
  sent.length = 0;
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("VITEST", undefined);
  vi.stubEnv("DISABLE_EMAILS", undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.doUnmock("nodemailer");
  vi.resetModules();
});

describe("SEC-1 transport recipient filter (production environment, non-mock transport)", () => {
  it("SEC1 transport parses comma strings and filters each recipient", async () => {
    const { safeSendMail, isDummyEmail } = await loadEmailWithCapture();
    const mail = (to: string | string[]) => safeSendMail({ to, subject: "SEC1", html: "<p>SEC1</p>" });

    // A. Reserved-only inputs: no send at all, and no throw.
    await mail("admin@chapter.example.test");
    await mail("bad@foo.test,pending-x@company.co.in");
    await mail(["PLACEHOLDER", " ", "user@example.net"]);
    await mail("sasha.shah@kronos.bni");
    await mail("");
    expect(sent, "reserved-only recipients must never reach the transport").toHaveLength(0);

    // B. Usable and mixed inputs: one send each, only the usable entries, normalized.
    await mail("  Owner@Company.co.in ");
    await mail("a@company.co.in, sasha.shah@kronos.bni ,b@gmail.com,,PLACEHOLDER");
    await mail(["real@technodoc.in", "admin@example.com"]);
    await mail(["x@company.co.in,seat1.chapter@seating.placeholder"]);
    expect(sent.map((s) => s.to)).toEqual([
      "owner@company.co.in",
      ["a@company.co.in", "b@gmail.com"],
      ["real@technodoc.in"],
      ["x@company.co.in"],
    ]);

    // C. The kill switch is still there.
    vi.stubEnv("DISABLE_EMAILS", "true");
    await mail("owner@company.co.in");
    expect(sent).toHaveLength(4);

    // D. The test-network guard is still there (test env + non-mock transport = no send).
    vi.stubEnv("DISABLE_EMAILS", undefined);
    vi.stubEnv("VITEST", "true");
    await mail("owner@company.co.in");
    expect(sent).toHaveLength(4);

    // E. isDummyEmail keeps its "any entry" meaning, now over parsed entries.
    expect(isDummyEmail(["real@technodoc.in", "admin@example.com"])).toBe(true);
    expect(isDummyEmail("ok@company.co.in,bad@foo.test")).toBe(true);
    expect(isDummyEmail("bad@foo.test,ok@company.co.in")).toBe(true);
    expect(isDummyEmail("ok@company.co.in")).toBe(false);
    expect(isDummyEmail("")).toBe(false);
  });

  // Deliberately no "SEC1" in this name, so the -t SEC1 run still selects exactly four cases.
  it("admin notifications keep usable recipients from mixed lists (SEC-1)", async () => {
    // These notify addresses are read when email.ts is imported, so stub them BEFORE loading it.
    vi.stubEnv("PROFILE_SUBMISSION_NOTIFY_EMAIL", "owner@company.co.in,bad@foo.test");
    vi.stubEnv("CHAPTER_SETTINGS_NOTIFY_EMAIL", "ops@company.co.in, sasha.shah@kronos.bni");
    const mixed = await loadEmailWithCapture();

    await mixed.sendProfileSubmissionAdminNotificationEmail("Kronos", "Sasha Shah", "sasha@company.co.in", { displayFirstName: "Sasha" });
    await mixed.sendChapterSettingsChangeEmail({
      chapterName: "Kronos",
      changedByName: "Asha Admin",
      changedByEmail: "asha@company.co.in,admin@example.com",
      changes: [{ field: "Meeting Day", from: "Tuesday", to: "Wednesday" }],
      extraRecipients: ["lt@company.co.in", "PLACEHOLDER"],
    });
    expect(sent.map((s) => s.to)).toEqual([
      "owner@company.co.in",
      ["asha@company.co.in", "ops@company.co.in", "lt@company.co.in"],
    ]);

    // Lists with no usable entry still send nothing.
    sent.length = 0;
    vi.stubEnv("PROFILE_SUBMISSION_NOTIFY_EMAIL", "bad@foo.test,pending-x@company.co.in");
    vi.stubEnv("CHAPTER_SETTINGS_NOTIFY_EMAIL", "x@kronos.bni");
    const strict = await loadEmailWithCapture();
    await strict.sendProfileSubmissionAdminNotificationEmail("Kronos", "Sasha Shah", "sasha@company.co.in", { displayFirstName: "Sasha" });
    await strict.sendChapterSettingsChangeEmail({
      chapterName: "Kronos",
      changedByName: "Asha Admin",
      changedByEmail: "admin@example.com",
      changes: [{ field: "Meeting Day", from: "Tuesday", to: "Wednesday" }],
      extraRecipients: ["PLACEHOLDER"],
    });
    expect(sent, "admin lists with no usable entry must not reach the transport").toHaveLength(0);
  });
});
