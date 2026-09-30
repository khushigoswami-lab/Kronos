/** Shown when Zoho / the issuer declines a card (integration cannot override). */
export const ZOHO_CARD_DECLINE_HINT =
  "Zoho Payments only accepts India-issued Visa, Mastercard, or RuPay cards, and Cards must be enabled on your Zoho merchant account. Try UPI or net banking on the checkout page, or use another India-issued card. If every method fails, check Zoho Payments → Reports → Payment failures or contact support@zohopayments.com (merchant account 60035396803).";

export function isLikelyZohoCardDeclineMessage(message: string): boolean {
  const m = message.toLowerCase();
  return (
    m.includes("cannot be used for this transaction") ||
    m.includes("card issuer") ||
    m.includes("card declined") ||
    m.includes("do not honor")
  );
}

export function formatPaymentErrorForUser(message: string): string {
  if (isLikelyZohoCardDeclineMessage(message)) {
    return `${message}\n\n${ZOHO_CARD_DECLINE_HINT}`;
  }
  return message;
}
