/** SYNTHETIC offline test authority; never a staging provisioning manifest. */
import { createSignedPublicPinCookie, getPublicPinCookieName } from "@/lib/public-pin";
import {
  createProfileAccessGrantCookie, hashProfileAccessGrantNonce,
  hashProfileAccessGrantRecipient, PROFILE_ACCESS_GRANT_PURPOSE,
} from "@/lib/profile-access-grant";

export const SYNTHETIC_AUTH_SECRET = "synthetic-ci-only-0123456789abcdef0123456789";
export const SYNTHETIC_PIN_SETTINGS = { publicPin: "1234" };

export function syntheticPinCookie(...chapterIds: string[]): string {
  return chapterIds.map(id => `${getPublicPinCookieName(id)}=${createSignedPublicPinCookie(id)}`).join("; ");
}

export function syntheticProfileGrant(chapterId: string, memberId: string, recipient: string) {
  const nonce = "synthetic-ci-grant-nonce-0123456789";
  const id = `synthetic-${chapterId}-${memberId}`;
  const cookie = createProfileAccessGrantCookie({ grantId: id, nonce, signingKey: SYNTHETIC_AUTH_SECRET });
  if (!cookie) throw new Error("Invalid synthetic grant fixture");
  return {
    cookie: `${cookie.name}=${cookie.value}`,
    record: { id, chapterId, memberId, purpose: PROFILE_ACCESS_GRANT_PURPOSE,
      recipientHash: hashProfileAccessGrantRecipient(recipient), nonceHash: hashProfileAccessGrantNonce(nonce),
      expiresAt: new Date(Date.now() + 30 * 60 * 1000), consumedAt: null },
  };
}
