import type { Metadata } from "next";
import Link from "next/link";
import { Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WelcomeHeader } from "@/components/welcome/WelcomeHeader";
import { AboutSection } from "@/components/welcome/AboutSection";
import { FeaturesSection } from "@/components/welcome/FeaturesSection";
import { HowItWorks } from "@/components/welcome/HowItWorks";
import { BenefitsSection } from "@/components/welcome/BenefitsSection";
import { ModuleShowcase } from "@/components/welcome/ModuleShowcase";
import { TrustStrip } from "@/components/welcome/TrustStrip";
import { FaqSection } from "@/components/welcome/FaqSection";
import { ContactSection } from "@/components/welcome/ContactSection";
import { TermsFloating, TermsCard } from "@/components/welcome/TermsFloating";

export const metadata: Metadata = {
  title: "Chapter Management | Scoring, Seating, Slides & Members",
  description:
    "Scoring, seating, slide decks, and member profiles — everything your chapter runs on, in one place.",
};

// ModuleShowcase queries the database directly. ISR avoids a build-time DB
// connection while caching content that changes rarely.
export const revalidate = 3600;

const FONT_DISPLAY = "var(--font-display, 'Fraunces', serif)";

export default function LandingPage() {
  return (
    <main className="min-h-screen bg-background text-foreground">
      <WelcomeHeader />

      <section className="relative overflow-hidden border-b border-border">
        <div
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-primary/12 via-background to-background"
          aria-hidden="true"
        />
        <div className="relative mx-auto max-w-5xl px-6 pt-16 pb-20 text-center sm:px-8 sm:pt-20 sm:pb-28">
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

          <div className="mt-10 flex flex-col items-center justify-center gap-3 sm:flex-row sm:gap-4">
            <Button asChild size="lg">
              <Link href="/signup">Get Started</Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link href="/login">Log in</Link>
            </Button>
          </div>
        </div>
      </section>

      <AboutSection />
      <FeaturesSection />
      <HowItWorks />
      <BenefitsSection />
      <ModuleShowcase />
      <TrustStrip />
      <FaqSection />
      <ContactSection />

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
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Button
              asChild
              size="lg"
              variant="secondary"
              className="bg-primary-foreground text-primary hover:bg-primary-foreground/90"
            >
              <Link href="/signup">Start Your Chapter</Link>
            </Button>
            <Button
              asChild
              size="lg"
              variant="outline"
              className="border-primary-foreground/40 bg-transparent text-primary-foreground hover:bg-primary-foreground/10 hover:text-primary-foreground"
            >
              <Link href="/login">Log in</Link>
            </Button>
          </div>
        </div>
      </section>

      <footer className="border-t border-border">
        <div className="mx-auto max-w-7xl px-6 py-12 sm:px-8 lg:px-12">
          {/* Floating Terms & Conditions Box in Footer */}
          <TermsCard className="mx-auto mb-12 max-w-3xl" />

          <div className="grid grid-cols-1 gap-10 sm:grid-cols-3">
            <div>
              <div className="flex items-center gap-2.5">
                <span className="flex h-7 w-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
                  <Users className="h-4 w-4" />
                </span>
                <span style={{ fontFamily: FONT_DISPLAY }} className="text-base font-semibold">
                  Chapter Management
                </span>
              </div>
              <p className="mt-3 max-w-xs text-sm text-muted-foreground">
                Meeting management built for chapters — scoring, seating,
                slide decks, and member profiles, all in one place.
              </p>
            </div>

            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Product
              </p>
              <ul className="mt-3 space-y-2 text-sm">
                <li>
                  <a
                    href="#about"
                    className="text-muted-foreground transition-colors duration-150 hover:text-foreground"
                  >
                    About
                  </a>
                </li>
                <li>
                  <a
                    href="#features"
                    className="text-muted-foreground transition-colors duration-150 hover:text-foreground"
                  >
                    Features
                  </a>
                </li>
                <li>
                  <a
                    href="#how-it-works"
                    className="text-muted-foreground transition-colors duration-150 hover:text-foreground"
                  >
                    How it works
                  </a>
                </li>
                <li>
                  <a
                    href="#benefits"
                    className="text-muted-foreground transition-colors duration-150 hover:text-foreground"
                  >
                    Benefits
                  </a>
                </li>
                <li>
                  <a
                    href="#contact"
                    className="text-muted-foreground transition-colors duration-150 hover:text-foreground"
                  >
                    Contact
                  </a>
                </li>
                <li>
                  <a
                    href="#faq"
                    className="text-muted-foreground transition-colors duration-150 hover:text-foreground"
                  >
                    FAQ&apos;S
                  </a>
                </li>
                <li>
                  <a
                    href="#terms"
                    className="text-muted-foreground transition-colors duration-150 hover:text-foreground"
                  >
                    Terms &amp; Conditions
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Account
              </p>
              <ul className="mt-3 space-y-2 text-sm">
                <li>
                  <Link
                    href="/login"
                    className="text-muted-foreground transition-colors duration-150 hover:text-foreground"
                  >
                    Log in
                  </Link>
                </li>
                <li>
                  <Link
                    href="/signup"
                    className="text-muted-foreground transition-colors duration-150 hover:text-foreground"
                  >
                    Sign up
                  </Link>
                </li>
              </ul>
              <div className="mt-6 flex flex-col items-start gap-2">
                <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Powered by TechnoDoc
                </p>
                <a
                  href="https://technodoc.in"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="transition-transform hover:scale-105"
                  title="TechnoDoc Solutions"
                >
                  <img
                    src="/images/TechnoDoc-Logo.png"
                    alt="TechnoDoc Solutions"
                    className="h-9 w-auto rounded-md bg-white p-1 shadow-sm opacity-90 hover:opacity-100 transition-opacity"
                  />
                </a>
                <p className="text-xs text-muted-foreground">
                  Ahmedabad, India
                </p>
              </div>
            </div>
          </div>

          <div className="mt-12 flex flex-col items-center justify-center gap-2.5 border-t border-border pt-8 text-center">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
              Powered by TechnoDoc
            </p>
            <a
              href="https://technodoc.in"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center transition-transform hover:scale-105"
              title="TechnoDoc Solutions"
            >
              <img
                src="/images/TechnoDoc-Logo.png"
                alt="TechnoDoc Solutions"
                className="h-10 w-auto rounded-md bg-white p-1.5 shadow-sm opacity-90 hover:opacity-100 transition-opacity"
              />
            </a>
            <p className="mt-3 text-xs text-muted-foreground">
              © {new Date().getFullYear()} Chapter Management.
            </p>
          </div>
        </div>
      </footer>

      <TermsFloating />
    </main>
  );
}
