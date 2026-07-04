import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ModuleShowcase } from "@/components/welcome/ModuleShowcase";

export const metadata: Metadata = {
  title: "Kronos | BNI Chapter Management",
  description:
    "Scoring, seating, slide decks, and member profiles — everything a BNI chapter runs on, in one place.",
};

const FONT_DISPLAY = "var(--font-display, 'Fraunces', serif)";

export default function WelcomePage() {
  return (
    <main className="min-h-screen bg-background text-foreground">
      <section className="mx-auto max-w-5xl px-6 pt-20 pb-16 text-center sm:pt-28 sm:pb-24">
        <div className="mb-10 flex items-center justify-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <span style={{ fontFamily: FONT_DISPLAY }} className="text-lg font-semibold">
              K
            </span>
          </span>
          <span style={{ fontFamily: FONT_DISPLAY }} className="text-xl font-semibold">
            Kronos
          </span>
        </div>

        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">
          Built for BNI chapters
        </p>
        <h1
          style={{ fontFamily: FONT_DISPLAY }}
          className="mt-4 text-4xl font-semibold tracking-tight text-balance sm:text-5xl lg:text-6xl"
        >
          Everything your BNI chapter runs on, in one place.
        </h1>
        <p className="mx-auto mt-6 max-w-2xl text-lg text-muted-foreground">
          Scoring, seating, slide decks, and member profiles — automated every
          week, so your leadership team can focus on referrals, not admin.
        </p>

        <div className="mt-10 flex flex-col items-center justify-center gap-4 sm:flex-row">
          <Button asChild size="lg">
            <Link href="/signup">Get Started</Link>
          </Button>
          <Link
            href="/login"
            className="text-sm text-muted-foreground transition-colors duration-150 hover:text-primary"
          >
            Already have an account? Log in
          </Link>
        </div>

        <div className="mt-16 inline-flex flex-col items-center gap-3">
          <div className="flex items-center gap-1.5" aria-hidden="true">
            <span className="h-2.5 w-8 rounded-full bg-traffic-green motion-safe:animate-pulse" />
            <span className="h-2.5 w-8 rounded-full bg-traffic-orange motion-safe:animate-pulse [animation-delay:150ms]" />
            <span className="h-2.5 w-8 rounded-full bg-traffic-red motion-safe:animate-pulse [animation-delay:300ms]" />
            <span className="h-2.5 w-8 rounded-full bg-traffic-grey motion-safe:animate-pulse [animation-delay:450ms]" />
          </div>
          <p className="text-xs text-muted-foreground">
            Weekly traffic-light scoring — the same system running live in
            Ahmedabad&apos;s Kronos chapter.
          </p>
        </div>
      </section>

      <ModuleShowcase />

      <footer className="border-t border-border">
        <div className="mx-auto max-w-6xl px-6 py-10 text-center text-sm text-muted-foreground">
          Kronos — built for BNI chapters.
        </div>
      </footer>
    </main>
  );
}
