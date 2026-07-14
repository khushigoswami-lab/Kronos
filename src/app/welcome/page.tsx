import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { WelcomeHeader } from "@/components/welcome/WelcomeHeader";
import { HowItWorks } from "@/components/welcome/HowItWorks";
import { ModuleShowcase } from "@/components/welcome/ModuleShowcase";
import { TrustStrip } from "@/components/welcome/TrustStrip";
import { FaqSection } from "@/components/welcome/FaqSection";

export const metadata: Metadata = {
  title: "BNI Chapter Management | Scoring, Seating, Slides & Members",
  description:
    "Scoring, seating, slide decks, and member profiles — everything a BNI chapter runs on, in one place.",
};

// ModuleShowcase queries the database directly (Task 9). Using ISR
// (revalidate) instead of `force-dynamic` still avoids a build-time DB
// connection — the page is generated on first request post-build, not at
// `next build` time — while restoring caching for content that changes
// rarely. Revalidated hourly.
export const revalidate = 3600;

const FONT_DISPLAY = "var(--font-display, 'Fraunces', serif)";

export default function WelcomePage() {
  return (
    <main className="min-h-screen bg-background text-foreground">
      <WelcomeHeader />

      <section className="mx-auto max-w-5xl px-6 pt-16 pb-20 text-center sm:px-8 sm:pt-20 sm:pb-28">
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
      </section>

      <HowItWorks />

      <ModuleShowcase />

      <TrustStrip />

      <FaqSection />

      <section className="bg-primary text-primary-foreground">
        <div className="mx-auto max-w-3xl px-6 py-16 text-center sm:px-8 sm:py-20">
          <h2
            style={{ fontFamily: FONT_DISPLAY }}
            className="text-3xl font-semibold tracking-tight sm:text-4xl"
          >
            Ready to bring this to your chapter?
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-primary-foreground/85">
            Set up scoring, seating, and slide decks the same way real BNI
            chapters run their meetings.
          </p>
          <div className="mt-8">
            <Button
              asChild
              size="lg"
              variant="secondary"
              className="bg-primary-foreground text-primary hover:bg-primary-foreground/90"
            >
              <Link href="/signup">Start Your Chapter</Link>
            </Button>
          </div>
        </div>
      </section>

      <footer className="border-t border-border">
        <div className="mx-auto max-w-7xl px-6 py-12 sm:px-8 lg:px-12">
          <div className="grid grid-cols-1 gap-10 sm:grid-cols-3">
            <div>
              <div className="flex items-center gap-2.5">
                <span className="flex h-7 w-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
                  <span style={{ fontFamily: FONT_DISPLAY }} className="text-sm font-semibold">
                    BNI
                  </span>
                </span>
                <span style={{ fontFamily: FONT_DISPLAY }} className="text-base font-semibold">
                  Chapter Management
                </span>
              </div>
              <p className="mt-3 max-w-xs text-sm text-muted-foreground">
                Meeting management built for BNI chapters — scoring, seating,
                slide decks, and member profiles, all in one place.
              </p>
            </div>

            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Product
              </p>
              <ul className="mt-3 space-y-2 text-sm">
                <li>
                  <a href="#how-it-works" className="text-muted-foreground transition-colors duration-150 hover:text-foreground">
                    How it works
                  </a>
                </li>
                <li>
                  <a href="#faq" className="text-muted-foreground transition-colors duration-150 hover:text-foreground">
                    FAQ&apos;S
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Company
              </p>
              <p className="mt-3 text-sm text-muted-foreground">
                Built by TechnoDoc Solutions.
                <br />
                Ahmedabad, India.
              </p>
            </div>
          </div>

          <div className="mt-10 border-t border-border pt-6 text-center text-sm text-muted-foreground">
            © {new Date().getFullYear()} BNI Chapter Management.
          </div>
        </div>
      </footer>
    </main>
  );
}
