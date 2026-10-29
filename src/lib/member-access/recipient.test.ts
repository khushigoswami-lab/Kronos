import { describe, expect, it } from "vitest";
import { codeEmailFor, isUnusableMemberEmail } from "@/lib/member-access/recipient";
import { SEC1_UNUSABLE_EMAILS, SEC1_USABLE_EMAILS } from "@/test/sec1-recipient-cases";

describe("SEC-1 member email classifier", () => {
  it("SEC1 rejects literal PLACEHOLDER and fabricated addresses", () => {
    for (const email of SEC1_UNUSABLE_EMAILS) {
      expect(() => isUnusableMemberEmail(email)).not.toThrow();
      expect(() => codeEmailFor({ email })).not.toThrow();
      expect(isUnusableMemberEmail(email), `should reject ${String(email)}`).toBe(true);
      expect(codeEmailFor({ email }), `should reject ${String(email)}`).toBeNull();
    }
    // Usable controls in the same case, so this test can't pass with a reject-everything rule.
    for (const [email, normalized] of SEC1_USABLE_EMAILS) {
      expect(isUnusableMemberEmail(email), `should keep ${email}`).toBe(false);
      expect(codeEmailFor({ email }), `should keep ${email}`).toBe(normalized);
    }
  });
});
