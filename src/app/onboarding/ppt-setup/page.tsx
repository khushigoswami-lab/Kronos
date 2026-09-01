import type { Metadata } from "next";
import Link from "next/link";
import { PptSetupWizard } from "@/components/onboarding/PptSetupWizard";

import { Users } from "lucide-react";

export const metadata: Metadata = {
  title: "Set up your presentation | Chapter Management",
  description: "Choose your chapter PPT type and layout before using the dashboard.",
};

const FONT_DISPLAY = "var(--font-display, 'Fraunces', serif)";

export default function PptSetupPage() {
  return (
    <main className="min-h-screen bg-background px-6 py-16 text-foreground sm:py-20">
      <div className="mx-auto mb-10 max-w-2xl text-center">
        <Link href="/" className="inline-flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <Users className="h-4 w-4" />
          </span>
          <span style={{ fontFamily: FONT_DISPLAY }} className="text-lg font-semibold">
            Chapter Management
          </span>
        </Link>
      </div>
      <PptSetupWizard />
    </main>
  );
}
