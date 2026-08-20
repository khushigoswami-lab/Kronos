import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Mail, LifeBuoy } from "lucide-react";

const FONT_DISPLAY = "var(--font-display, 'Fraunces', serif)";

export function ContactSection() {
  return (
    <section id="contact" className="border-t border-border bg-muted/30">
      <div className="mx-auto max-w-7xl px-6 py-16 sm:px-8 sm:py-24 lg:px-12">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">
            Contact
          </p>
          <h2
            style={{ fontFamily: FONT_DISPLAY }}
            className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl"
          >
            Need help getting started?
          </h2>
          <p className="mt-4 text-muted-foreground">
            Whether you are evaluating the platform for your chapter or already
            onboarded and need a hand, we are here to help.
          </p>
        </div>

        <div className="mx-auto mt-12 grid max-w-3xl grid-cols-1 gap-6 sm:grid-cols-2">
          <div className="rounded-xl border border-border bg-background p-6 text-center sm:text-left">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Mail className="h-5 w-5" aria-hidden="true" />
            </span>
            <h3 className="mt-4 font-semibold">Email support</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              Reach TechnoDoc Solutions for onboarding questions, chapter setup,
              or account help.
            </p>
            <a
              href="mailto:support@letsdoitsmartly.com"
              className="mt-4 inline-block text-sm font-medium text-primary hover:underline"
            >
              support@letsdoitsmartly.com
            </a>
          </div>

          <div className="rounded-xl border border-border bg-background p-6 text-center sm:text-left">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <LifeBuoy className="h-5 w-5" aria-hidden="true" />
            </span>
            <h3 className="mt-4 font-semibold">Already a chapter admin?</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              Sign in to your existing workspace to manage scoring, seating,
              decks, and members.
            </p>
            <div className="mt-4">
              <Button asChild variant="outline" size="sm">
                <Link href="/login">Go to Log in</Link>
              </Button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
