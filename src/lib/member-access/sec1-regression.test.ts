import { describe, expect, it } from "vitest";
import { codeEmailFor, isUnusableMemberEmail } from "@/lib/member-access/recipient";
import { resolveTrustedProfileOtpRecipient } from "@/lib/profile-otp-policy";
import { SEC1_UNUSABLE_EMAILS, SEC1_USABLE_EMAILS } from "@/test/sec1-recipient-cases";

// Permanent SEC-1 regression file. Later SEC packs ADD cases here; never delete one.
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
