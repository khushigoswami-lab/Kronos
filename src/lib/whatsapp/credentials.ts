import { decryptCredential, encryptCredential } from "@/lib/crypto/credentials";
import { isWhatsAppCloudEnabled, type WhatsAppCredentials } from "./cloud-api";

export async function resolveWhatsAppCredentials(
  chapter: {
    whatsappPhoneNumberId: string | null;
    whatsappTokenCiphertext: string | null;
    whatsappTokenIv: string | null;
  } | null,
): Promise<WhatsAppCredentials | null> {
  if (!isWhatsAppCloudEnabled()) return null;

  if (
    chapter?.whatsappPhoneNumberId &&
    chapter.whatsappTokenCiphertext &&
    chapter.whatsappTokenIv
  ) {
    return {
      phoneNumberId: chapter.whatsappPhoneNumberId,
      accessToken: decryptCredential({
        ciphertext: chapter.whatsappTokenCiphertext,
        iv: chapter.whatsappTokenIv,
      }),
    };
  }

  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;
  if (phoneNumberId && accessToken) {
    return { phoneNumberId, accessToken };
  }

  return null;
}

export function encryptWhatsAppToken(token: string) {
  return encryptCredential(token);
}
