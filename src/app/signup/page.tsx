import type { Metadata } from "next";
import Link from "next/link";
import { SignupWizard } from "@/components/signup/SignupWizard";

import { Users } from "lucide-react";

export const metadata: Metadata = {
  title: "Create your chapter | Chapter Management",
  description: "Set up your chapter in a few steps.",
};

const FONT_DISPLAY = "var(--font-display, 'Fraunces', serif)";

export default function SignupPage() {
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
        <h1
          style={{ fontFamily: FONT_DISPLAY }}
          className="mt-4 text-3xl font-semibold tracking-tight"
        >
          Create your chapter
        </h1>
      </div>

      <SignupWizard />
    </main>
  );
}
