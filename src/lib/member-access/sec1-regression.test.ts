import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { codeEmailFor, isUnusableMemberEmail } from "@/lib/member-access/recipient";
import { resolveTrustedProfileOtpRecipient } from "@/lib/profile-otp-policy";
import { SEC1_UNUSABLE_EMAILS, SEC1_USABLE_EMAILS } from "@/test/sec1-recipient-cases";
import { publicPinTestRequest, withTestPublicPin } from "@/test/public-pin-fixture";
import { createSignedPublicPinCookie, getPublicPinCookieName } from "@/lib/public-pin";
import { hashOtp } from "@/lib/otp";
import { POST } from "@/app/api/public/[token]/otp/send/route";

// ---------------------------------------------------------------------------
// SEC1-T7a seams. Everything not replaced here is the real implementation.
// ---------------------------------------------------------------------------

/** In-memory Prisma seam. Plain functions (not vi.fn): `calls` is the observable accounting record. */
const seam = vi.hoisted(() => {
  type OtpRow = { id: string; memberId: string; codeHash: string; expiresAt: Date; email: unknown; createdAt: Date };
  const state = { members: [] as Record<string, unknown>[], otpRows: [] as OtpRow[] };
  const calls = { count: 0, create: 0 };
  const db = {
    member: {
      // Honours the route's where-shape { id, chapterId }.
      findFirst: async ({ where }: { where: { id: string; chapterId: string } }) =>
        state.members.find((m) => m.id === where.id && m.chapterId === where.chapterId) ?? null,
    },
    profileOtp: {
      // Honours sendOtp's where-shape { memberId, createdAt: { gte } }.
      count: async ({ where }: { where: { memberId: string; createdAt: { gte: Date } } }) => {
        calls.count += 1;
        return state.otpRows.filter((r) => r.memberId === where.memberId && r.createdAt >= where.createdAt.gte).length;
      },
      create: async ({ data }: { data: { memberId: string; codeHash: string; expiresAt: Date; email: unknown } }) => {
        calls.create += 1;
        const row: OtpRow = { ...data, id: `otp-${state.otpRows.length + 1}`, createdAt: new Date() };
        state.otpRows.push(row);
        return row;
      },
    },
  };
  function reset() {
    state.members.length = 0;
    state.otpRows.length = 0;
    calls.count = 0;
    calls.create = 0;
  }
  return { state, calls, db, reset };
});
// otp.ts uses the DEFAULT export, the route the NAMED one: both are the same seam object.
vi.mock("@/lib/prisma", () => ({ prisma: seam.db, default: seam.db }));

/** Explicit stand-ins for the chapter lookup and the alias decision. */
const ext = vi.hoisted(() => ({
  chapter: null as Record<string, unknown> | null,
  alias: { kind: "RETAIN_SOURCE" } as Record<string, unknown>,
  aliasCalls: 0,
}));
vi.mock("@/lib/public-token", () => ({ resolveChapterByToken: async () => ext.chapter }));
vi.mock("@/lib/profile-consolidation-route-adapter", () => ({
  resolvePublicProfileAliasForScopedMember: async () => {
    ext.aliasCalls += 1;
    return ext.alias;
  },
}));

/** Transport capture. vi.fn ON PURPOSE (see the pack): a non-mock transport hits the test-mode return under Vitest. */
const mail = vi.hoisted(() => ({ sent: [] as { to: unknown; subject: string; html: string }[] }));
vi.mock("nodemailer", () => {
  const transport = {
    sendMail: vi.fn(async (options: { to: unknown; subject: string; html: string }) => {
      mail.sent.push({ to: options.to, subject: options.subject, html: options.html });
      return { messageId: "sec1-route-harness" };
    }),
  };
  return { default: { createTransport: () => transport }, createTransport: () => transport };
});

// ---------------------------------------------------------------------------
// Pack 02 (SEC1-T2a). Later SEC packs ADD cases to this file; never delete one.
// ---------------------------------------------------------------------------
describe("SEC-1 regression", () => {
  it("SEC1 policy and adapter agree", () => {
    for (const email of SEC1_UNUSABLE_EMAILS) {
      expect(isUnusableMemberEmail(email), String(email)).toBe(true);
      expect(codeEmailFor({ email }), String(email)).toBeNull();
      expect(resolveTrustedProfileOtpRecipient(email), String(email)).toBeNull();
    }
    for (const [email, normalized] of SEC1_USABLE_EMAILS) {
      expect(isUnusableMemberEmail(email), email).toBe(false);
      expect(codeEmailFor({ email }), email).toBe(normalized);
      expect(resolveTrustedProfileOtpRecipient(email), email).toBe(normalized);
    }
  });
});

// ---------------------------------------------------------------------------
// SEC1-T7a..T7c: the real OTP send route.
// ---------------------------------------------------------------------------
const TOKEN = "kronos";
const CHAPTER_ID = "chapter-sec1";
const OTHER_CHAPTER_ID = "chapter-other";
const MEMBER_ID = "member-sec1";
const FOREIGN_MEMBER_ID = "member-foreign";
const SEND_URL = `http://localhost/api/public/${TOKEN}/otp/send`;

const UNUSABLE_RECIPIENT_ERROR = "No code was sent because no usable email address is set up for your verification. Contact your chapter administrator for help.";
const SENDING_DISABLED_ERROR = "Verification email is temporarily unavailable. Please try again later or contact your chapter administrator.";
const MANAGED = { error: "OTP recipient is managed by the chapter" };
const NOT_FOUND = { error: "Member not found" };
const PIN_REQUIRED = { error: "PIN authentication required" };
const CANONICAL = { kind: "CANONICAL_REDIRECT", canonicalUrl: "/profile/canonical/member", sourceProfileId: "source-profile" };
const CANONICAL_BODY = {
  error: "This profile has moved to its canonical member record",
  canonicalUrl: "/profile/canonical/member",
  requiresCanonicalOtpReverification: true,
};

const baseMember = {
  id: MEMBER_ID, chapterId: CHAPTER_ID, status: "ACTIVE", email: "owner@company.co.in",
  firstName: "Sasha", lastName: "Goyal",
};

// Real PIN check: requests carry a cookie signed by the real public-pin code (same fixture as SEND_TEST).
const AuthorizedNextRequest = publicPinTestRequest(CHAPTER_ID);

function requestInit(body: unknown) {
  return { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) };
}
function sendRequest(body: unknown = { memberId: MEMBER_ID }): NextRequest {
  return new AuthorizedNextRequest(SEND_URL, requestInit(body));
}
function noPinRequest(body: unknown = { memberId: MEMBER_ID }): NextRequest {
  return new NextRequest(SEND_URL, requestInit(body));
}
function otherChapterPinRequest(body: unknown = { memberId: MEMBER_ID }): NextRequest {
  const request = new NextRequest(SEND_URL, requestInit(body));
  request.cookies.set(getPublicPinCookieName(CHAPTER_ID), createSignedPublicPinCookie(OTHER_CHAPTER_ID));
  return request;
}
function setChapter(settings: Record<string, unknown>) {
  ext.chapter = withTestPublicPin({ id: CHAPTER_ID, name: "Kronos", settings });
}
/** The scoped member (with overrides) plus a real row in ANOTHER chapter, so "foreign" is not just "absent". */
function seed(overrides: Record<string, unknown> = {}) {
  seam.state.members.length = 0;
  seam.state.members.push(
    { ...baseMember, ...overrides },
    { ...baseMember, id: FOREIGN_MEMBER_ID, chapterId: OTHER_CHAPTER_ID },
  );
}
/** A clean case: empty seam and capture, ON chapter, usable member, alias retained, sending enabled. */
function fresh() {
  seam.reset();
  mail.sent.length = 0;
  ext.alias = { kind: "RETAIN_SOURCE" };
  ext.aliasCalls = 0;
  setChapter({ requireProfileOtp: true });
  seed();
  vi.stubEnv("DISABLE_EMAILS", "");
}
/** Runs the real route. A crash is returned, not thrown, so accounting assertions still run first (T7d). */
async function runSend(request: NextRequest = sendRequest()) {
  try {
    const response = await POST(request, { params: Promise.resolve({ token: TOKEN }) });
    return { status: response.status, body: (await response.json()) as unknown, thrown: undefined as unknown };
  } catch (thrown) {
    return { status: -1, body: undefined as unknown, thrown };
  }
}

describe("SEC-1 route harness (real send route, policy, sendOtp and email.ts)", () => {
  beforeEach(fresh);

  it("SEC1 route harness sends one code to a usable stored email", async () => {
    seed({ email: "  Real@Company.co.in " });
    const result = await runSend();

    expect(result.thrown).toBeUndefined();
    expect(result.status).toBe(200);
    expect(result.body).toEqual({ otpRequired: true, maskedEmail: "re**@company.co.in" });
    // One simulated creation, through the real sendOtp.
    expect(seam.calls).toEqual({ count: 1, create: 1 });
    expect(seam.state.otpRows).toHaveLength(1);
    expect(seam.state.otpRows[0]).toMatchObject({ memberId: MEMBER_ID, email: "real@company.co.in" });
    // One message, to the normalized stored address only.
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0]).toMatchObject({ to: "real@company.co.in", subject: "Your Profile Verification Code" });
    // The code in the message is the one whose hash was stored (real generateOtp + hashOtp).
    const code = />\s*(\d{6})\s*<\/span>/.exec(mail.sent[0].html)?.[1];
    expect(code).toMatch(/^\d{6}$/);
    expect(hashOtp(code as string)).toBe(seam.state.otpRows[0].codeHash);
  });

  it("SEC1 route with real sendOtp creates zero rows for unusable email", async () => {
    for (const email of SEC1_UNUSABLE_EMAILS) {
      fresh();
      seed({ email });
      const result = await runSend();
      const label = `stored email ${String(JSON.stringify(email))}`;
      // Order matters (T7d): the mail check passes first, proving the transport suppressed the send,
      // and then the accounting checks catch a route that let the request through.
      expect(mail.sent, `${label}: no OTP mail`).toHaveLength(0);
      expect(seam.calls.count, `${label}: unusable recipient must not reach OTP accounting`).toBe(0);
      expect(seam.calls.create, `${label}: unusable recipient must not create an OTP row`).toBe(0);
      expect(result.thrown, label).toBeUndefined();
      expect(result.status, label).toBe(400);
      expect(result.body, label).toEqual({ error: UNUSABLE_RECIPIENT_ERROR });
    }

    // Usable control in the same test, so it can't pass with a route that rejects everything.
    fresh();
    const control = await runSend();
    expect(control.status).toBe(200);
    expect(seam.calls).toEqual({ count: 1, create: 1 });
    expect(mail.sent).toHaveLength(1);
  });

  it("SEC1 route authorization matrix", async () => {
    type MatrixCase = {
      name: string;
      arrange?: () => void;
      request?: () => NextRequest;
      status: number;
      body: unknown;
    };
    const cases: MatrixCase[] = [
      // PIN (real public-pin code)
      { name: "no PIN cookie", request: () => noPinRequest(), status: 401, body: PIN_REQUIRED },
      { name: "PIN cookie signed for another chapter", request: () => otherChapterPinRequest(), status: 401, body: PIN_REQUIRED },
      { name: "wrong PIN is checked before the member", request: () => noPinRequest({ memberId: FOREIGN_MEMBER_ID }), status: 401, body: PIN_REQUIRED },
      // chapter, memberId, member scope, status
      { name: "unknown chapter token", arrange: () => { ext.chapter = null; }, status: 404, body: { error: "Invalid token" } },
      { name: "missing memberId", request: () => sendRequest({}), status: 400, body: { error: "memberId is required" } },
      { name: "foreign member (row exists in another chapter)", request: () => sendRequest({ memberId: FOREIGN_MEMBER_ID }), status: 404, body: NOT_FOUND },
      { name: "inactive member", arrange: () => seed({ status: "INACTIVE" }), status: 404, body: NOT_FOUND },
      // alias (409 comes before the status check, unchanged)
      { name: "canonical alias", arrange: () => { ext.alias = CANONICAL; }, status: 409, body: CANONICAL_BODY },
      { name: "canonical alias is checked before inactive status", arrange: () => { ext.alias = CANONICAL; seed({ status: "INACTIVE" }); }, status: 409, body: CANONICAL_BODY },
      // OFF
      { name: "OFF chapter (no key)", arrange: () => setChapter({}), status: 200, body: { otpRequired: false } },
      { name: "OFF chapter (explicit false)", arrange: () => setChapter({ requireProfileOtp: false }), status: 200, body: { otpRequired: false } },
      { name: "OFF chapter with sending disabled", arrange: () => { setChapter({}); vi.stubEnv("DISABLE_EMAILS", "true"); }, status: 200, body: { otpRequired: false } },
      // supplied email
      { name: "supplied email, ON", request: () => sendRequest({ memberId: MEMBER_ID, email: "owner@company.co.in" }), status: 400, body: MANAGED },
      { name: "supplied email, OFF (new in SEC-1)", arrange: () => setChapter({}), request: () => sendRequest({ memberId: MEMBER_ID, email: "owner@company.co.in" }), status: 400, body: MANAGED },
      { name: "inactive status is checked before a supplied email", arrange: () => seed({ status: "INACTIVE" }), request: () => sendRequest({ memberId: MEMBER_ID, email: "owner@company.co.in" }), status: 404, body: NOT_FOUND },
      { name: "supplied email is checked before an unusable stored email", arrange: () => seed({ email: "sasha.shah@kronos.bni" }), request: () => sendRequest({ memberId: MEMBER_ID, email: "owner@company.co.in" }), status: 400, body: MANAGED },
      // disabled sending (new in SEC-1)
      { name: "sending disabled, ON (new in SEC-1)", arrange: () => vi.stubEnv("DISABLE_EMAILS", "true"), status: 503, body: { error: SENDING_DISABLED_ERROR } },
      { name: "unusable stored email is checked before sending disabled", arrange: () => { seed({ email: "sasha.shah@kronos.bni" }); vi.stubEnv("DISABLE_EMAILS", "true"); }, status: 400, body: { error: UNUSABLE_RECIPIENT_ERROR } },
    ];

    for (const c of cases) {
      fresh();
      c.arrange?.();
      const result = await runSend(c.request ? c.request() : sendRequest());
      expect(result.thrown, c.name).toBeUndefined();
      expect(result.status, c.name).toBe(c.status);
      expect(result.body, c.name).toEqual(c.body);
      expect(seam.calls, `${c.name}: no OTP accounting`).toEqual({ count: 0, create: 0 });
      expect(mail.sent, `${c.name}: no mail`).toHaveLength(0);
      if (c.name.startsWith("foreign member")) {
        expect(ext.aliasCalls, `${c.name}: no alias lookup before the scope check`).toBe(0);
      }
    }

    // Usable control: the same harness still sends when nothing rejects.
    fresh();
    const control = await runSend();
    expect(control.status).toBe(200);
    expect(seam.calls).toEqual({ count: 1, create: 1 });
    expect(mail.sent).toHaveLength(1);
  });
});
