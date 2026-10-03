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
  if (!trimmed.startsWith("/") || /[\\\x00-\x20]/.test(trimmed)) return "/onboarding/purchase";
  try {
    const parsed = new URL(trimmed, "https://checkout.invalid");
    if (parsed.origin !== "https://checkout.invalid" || !/^(?:\/onboarding\/purchase|\/[a-z0-9-]+\/billing)$/.test(parsed.pathname)) return "/onboarding/purchase";
    return parsed.pathname;
  } catch { return "/onboarding/purchase"; }
}
