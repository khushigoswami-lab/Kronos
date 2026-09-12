import type { Metadata } from "next";
import Link from "next/link";
import { Users, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WelcomeHeader } from "@/components/welcome/WelcomeHeader";
import { TermsCard } from "@/components/welcome/TermsFloating";
import { PricingCalculator } from "@/components/pricing/PricingCalculator";

export const metadata: Metadata = {
  title: "Pricing & Plans | BNI Chapter Management",
  description:
    "Transparent, per-member pricing for BNI chapters. Traffic Light scoring, meeting slide decks, seating charts, and performance reports.",
};

const FONT_DISPLAY = "var(--font-display, 'Fraunces', serif)";

const COMPARISON_FEATURES = [
  { name: "Member Directory & Leadership Profiles", core: true, tl: true, ppt: true, reports: true },
  { name: "Weekly Attendance Recording", core: true, tl: true, ppt: true, reports: true },
  { name: "Leadership Roles & Login Management", core: true, tl: true, ppt: true, reports: true },
  { name: "Traffic Light R/A/G Automated Scoring", core: false, tl: true, ppt: false, reports: false },
  { name: "7 Core BNI Performance Metrics", core: false, tl: true, ppt: false, reports: false },
  { name: "Month-over-Month Evolution Tracking", core: false, tl: true, ppt: false, reports: false },
  { name: "1-Click Meeting PowerPoint (.pptx) Generator", core: false, tl: false, ppt: true, reports: false },
  { name: "Visual Drag-and-Drop Seating Chart", core: false, tl: false, ppt: true, reports: false },
  { name: "Member Bio & Photo Review Workflow", core: false, tl: false, ppt: true, reports: false },
  { name: "Slide Manager, Custom Rules & Master Layouts", core: false, tl: false, ppt: true, reports: false },
  { name: "Dedicated Showrunner & President Workspaces", core: false, tl: false, ppt: true, reports: false },
  { name: "Post-Meeting Performance Recaps & Distribution", core: false, tl: false, ppt: false, reports: true },
  { name: "MC, EduSlot & Event Recaps", core: false, tl: false, ppt: false, reports: true },
  { name: "CSV / PDF Data Exports", core: false, tl: false, ppt: false, reports: true },
];

export default function PricingPage() {
  return (
    <main className="min-h-screen bg-background text-foreground">
      <WelcomeHeader />

      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-border">
        <div
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-primary/12 via-background to-background"
          aria-hidden="true"
        />
        <div className="relative mx-auto max-w-5xl px-6 pt-16 pb-14 text-center sm:px-8 sm:pt-20 sm:pb-20">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">
            Transparent Pricing
          </p>
          <h1
            style={{ fontFamily: FONT_DISPLAY }}
            className="mt-4 text-4xl font-semibold tracking-tight text-balance sm:text-5xl lg:text-6xl"
          >
            Priced per member, where it counts.
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-base sm:text-lg text-muted-foreground">
            No bloated subscriptions or forced bundled tiers. Pick only the modules your chapter needs, calibrated precisely to your chapter size for the 6-month leadership term.
          </p>
        </div>
      </section>

      {/* Interactive Calculator & Module Cards */}
      <section className="mx-auto max-w-7xl px-6 py-16 sm:px-8 sm:py-20 lg:px-12">
        <PricingCalculator />
      </section>

      {/* Feature Comparison Matrix */}
      <section className="border-t border-border bg-muted/20 py-16 sm:py-20">
        <div className="mx-auto max-w-6xl px-6 sm:px-8 lg:px-12">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <p className="text-xs font-semibold uppercase tracking-wider text-primary">
              Feature Matrix
            </p>
            <h2
              style={{ fontFamily: FONT_DISPLAY }}
              className="text-3xl font-semibold tracking-tight mt-2 sm:text-4xl"
            >
              Compare module capabilities
            </h2>
            <p className="text-sm text-muted-foreground mt-3">
              Core chapter administration is always included. Add scoring, slides, and recaps as your chapter grows.
            </p>
          </div>

          <div className="overflow-x-auto rounded-xl border border-border bg-card shadow-sm">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/40">
                  <th className="p-4 font-semibold text-foreground">Capability / Feature</th>
                  <th className="p-4 text-center font-semibold text-muted-foreground">Free Core</th>
                  <th className="p-4 text-center font-semibold text-foreground">Traffic Light (₹12)</th>
                  <th className="p-4 text-center font-semibold text-primary">Presentation Suite (₹25)</th>
                  <th className="p-4 text-center font-semibold text-foreground">Reports (₹5)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {COMPARISON_FEATURES.map((row) => (
                  <tr key={row.name} className="hover:bg-muted/30 transition-colors">
                    <td className="p-4 font-medium text-foreground">{row.name}</td>
                    <td className="p-4 text-center">
                      {row.core ? (
                        <Check className="h-4 w-4 text-emerald-600 mx-auto" />
                      ) : (
                        <span className="text-muted-foreground/50">—</span>
                      )}
                    </td>
                    <td className="p-4 text-center">
                      {row.tl ? (
                        <Check className="h-4 w-4 text-emerald-600 mx-auto" />
                      ) : (
                        <span className="text-muted-foreground/50">—</span>
                      )}
                    </td>
                    <td className="p-4 text-center bg-primary/[0.02]">
                      {row.ppt ? (
                        <Check className="h-4 w-4 text-emerald-600 mx-auto" />
                      ) : (
                        <span className="text-muted-foreground/50">—</span>
                      )}
                    </td>
                    <td className="p-4 text-center">
                      {row.reports ? (
                        <Check className="h-4 w-4 text-emerald-600 mx-auto" />
                      ) : (
                        <span className="text-muted-foreground/50">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Transparent Terms Strip */}
      <section className="mx-auto max-w-7xl px-6 py-12 sm:px-8 lg:px-12">
        <TermsCard />
      </section>

      {/* Pre-Sales FAQ Section */}
      <section className="border-t border-border bg-muted/30 py-16 sm:py-20">
        <div className="mx-auto max-w-4xl px-6 sm:px-8">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <p className="text-xs font-semibold uppercase tracking-wider text-primary">FAQ</p>
            <h2
              style={{ fontFamily: FONT_DISPLAY }}
              className="text-3xl font-semibold tracking-tight mt-2 sm:text-4xl"
            >
              Frequently Asked Questions
            </h2>
          </div>

          <div className="space-y-4">
            <details className="group rounded-xl border border-border bg-background p-5 shadow-xs transition-all">
              <summary className="cursor-pointer font-semibold text-foreground text-sm sm:text-base flex items-center justify-between list-none">
                <span>How does the per-member pricing model work?</span>
                <span className="text-muted-foreground transition group-open:rotate-180">↓</span>
              </summary>
              <p className="mt-3 text-xs sm:text-sm text-muted-foreground leading-relaxed">
                Pricing is calculated as: <strong>Module Rate × Chapter Member Band Ceiling</strong> for each 6-month leadership term. For example, a 70–80 member chapter choosing Presentation Suite pays ₹25 × 80 = ₹2,000 for the full 6-month term (just ₹4.16 per member per month).
              </p>
            </details>

            <details className="group rounded-xl border border-border bg-background p-5 shadow-xs transition-all">
              <summary className="cursor-pointer font-semibold text-foreground text-sm sm:text-base flex items-center justify-between list-none">
                <span>What happens if our chapter inducts new members mid-term?</span>
                <span className="text-muted-foreground transition group-open:rotate-180">↓</span>
              </summary>
              <p className="mt-3 text-xs sm:text-sm text-muted-foreground leading-relaxed">
                Every chapter receives a <strong>3-member grace allowance</strong> over its member band. If your chapter grows into the next band, you only pay the prorated delta for the additional members for the remaining days of your term — never the full band price again.
              </p>
            </details>

            <details className="group rounded-xl border border-border bg-background p-5 shadow-xs transition-all">
              <summary className="cursor-pointer font-semibold text-foreground text-sm sm:text-base flex items-center justify-between list-none">
                <span>What payment methods are supported?</span>
                <span className="text-muted-foreground transition group-open:rotate-180">↓</span>
              </summary>
              <p className="mt-3 text-xs sm:text-sm text-muted-foreground leading-relaxed">
                We accept UPI (Google Pay, PhonePe, Paytm, BHIM), RuPay, Visa, Mastercard, and Net Banking via <strong>Zoho Payments</strong> India. All transactions are protected with bank-grade 256-bit encryption.
              </p>
            </details>

            <details className="group rounded-xl border border-border bg-background p-5 shadow-xs transition-all">
              <summary className="cursor-pointer font-semibold text-foreground text-sm sm:text-base flex items-center justify-between list-none">
                <span>Can we start with one module and add others later?</span>
                <span className="text-muted-foreground transition group-open:rotate-180">↓</span>
              </summary>
              <p className="mt-3 text-xs sm:text-sm text-muted-foreground leading-relaxed">
                Yes! Modules are completely independent. You can activate Traffic Light Scoring now and add Presentation Suite or Reports anytime directly from your Chapter Settings.
              </p>
            </details>

            <details className="group rounded-xl border border-border bg-background p-5 shadow-xs transition-all">
              <summary className="cursor-pointer font-semibold text-foreground text-sm sm:text-base flex items-center justify-between list-none">
                <span>Is our chapter&apos;s data private and isolated?</span>
                <span className="text-muted-foreground transition group-open:rotate-180">↓</span>
              </summary>
              <p className="mt-3 text-xs sm:text-sm text-muted-foreground leading-relaxed">
                Yes. Every chapter&apos;s data (members, scoring records, seating layouts, and meeting presentations) is logically isolated in the database with strict role-based access control.
              </p>
            </details>
          </div>
        </div>
      </section>

      {/* High-Impact CTA Banner */}
      <section className="bg-primary text-primary-foreground py-16 sm:py-20 text-center">
        <div className="mx-auto max-w-3xl px-6 sm:px-8">
          <h2
            style={{ fontFamily: FONT_DISPLAY }}
            className="text-3xl font-semibold tracking-tight sm:text-4xl"
          >
            Ready to bring this to your chapter?
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-primary-foreground/85 text-sm sm:text-base">
            Join chapters running smoother weekly meetings with automated scoring, seating, and slide decks.
          </p>
          <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
            <Button
              asChild
              size="lg"
              variant="secondary"
              className="bg-primary-foreground text-primary hover:bg-primary-foreground/90 font-semibold h-11 px-8"
            >
              <Link href="/signup">Start Your Chapter</Link>
            </Button>
            <Button
              asChild
              size="lg"
              variant="outline"
              className="border-primary-foreground/40 bg-transparent text-primary-foreground hover:bg-primary-foreground/10 hover:text-primary-foreground h-11 px-8"
            >
              <Link href="/login">Log in</Link>
            </Button>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-border py-12">
        <div className="mx-auto max-w-7xl px-6 sm:px-8 lg:px-12 flex flex-col sm:flex-row items-center justify-between gap-6 text-xs text-muted-foreground">
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <Users className="h-3.5 w-3.5" />
            </span>
            <span style={{ fontFamily: FONT_DISPLAY }} className="text-sm font-semibold text-foreground">
              Chapter Management
            </span>
          </div>

          <div className="flex items-center gap-6">
            <Link href="/" className="hover:text-foreground transition-colors">Home</Link>
            <Link href="/pricing" className="text-foreground font-semibold">Pricing</Link>
            <Link href="/signup" className="hover:text-foreground transition-colors">Sign up</Link>
            <Link href="/login" className="hover:text-foreground transition-colors">Log in</Link>
            <a href="https://technodoc.in" target="_blank" rel="noopener noreferrer" className="hover:text-foreground transition-colors">
              TechnoDoc Solutions
            </a>
          </div>

          <p>© {new Date().getFullYear()} Chapter Management. All rights reserved.</p>
        </div>
      </footer>
    </main>
  );
}
