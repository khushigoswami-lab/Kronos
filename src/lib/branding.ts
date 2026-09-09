/**
 * Public vendor / "Powered by" branding.
 * Client + server safe via NEXT_PUBLIC_VENDOR_URL.
 */
export function getVendorUrl(): string {
  return (
    process.env.NEXT_PUBLIC_VENDOR_URL?.trim() ||
    process.env.VENDOR_URL?.trim() ||
    ""
  );
}

export function getSupportEmail(): string {
  return (
    process.env.NEXT_PUBLIC_SUPPORT_EMAIL?.trim() ||
    process.env.SUPPORT_EMAIL?.trim() ||
    ""
  );
}

export function getDemoLeadEmail(): string {
  return (
    process.env.NEXT_PUBLIC_DEMO_EMAIL?.trim() ||
    process.env.DEMO_EMAIL?.trim() ||
    ""
  );
}
