import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PurchaseStub } from "@/components/onboarding/PurchaseStub";

export const metadata: Metadata = {
  title: "Activate your chapter | Kronos",
  description: "Finish setting up your Kronos chapter account.",
};

const FONT_DISPLAY = "var(--font-display, 'Fraunces', serif)";

export default function OnboardingPurchasePage() {
  return (
    <main className="min-h-screen bg-background px-6 py-16 text-foreground sm:py-20">
      <div className="mx-auto mb-10 max-w-2xl text-center">
        <Link href="/welcome" className="inline-flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <span style={{ fontFamily: FONT_DISPLAY }} className="text-base font-semibold">
              K
            </span>
          </span>
          <span style={{ fontFamily: FONT_DISPLAY }} className="text-lg font-semibold">
            Kronos
          </span>
        </Link>
      </div>

      <Suspense fallback={null}>
        <PurchaseStub />
      </Suspense>
    </main>
  );
}
