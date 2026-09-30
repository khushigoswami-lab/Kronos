/** Where to send the user after payment (retry or success) for this checkout. */
export function paymentReturnPathForContext(
  purchaseContext: "signup" | "addon",
  chapterSlug: string | null | undefined,
): string {
  if (purchaseContext === "addon" && chapterSlug) {
    return `/${chapterSlug}/billing`;
  }
  return "/onboarding/purchase";
}

/** Only allow same-origin relative paths from Zoho udf fields. */
export function safePaymentReturnPath(candidate: string | null | undefined): string {
  if (!candidate) return "/onboarding/purchase";
  const trimmed = candidate.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) {
    return "/onboarding/purchase";
  }
  return trimmed;
}
