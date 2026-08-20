import { Clock3, ShieldCheck, Workflow } from "lucide-react";

const FONT_DISPLAY = "var(--font-display, 'Fraunces', serif)";

const BENEFITS = [
  {
    title: "Save leadership hours every week",
    description:
      "Automate scoring, seating, and deck prep so presidents and VPs spend meeting time on relationships, not admin.",
    icon: Clock3,
  },
  {
    title: "One trustworthy source of truth",
    description:
      "Members, attendance, and performance live in the same system — fewer version conflicts and fewer last-minute surprises.",
    icon: ShieldCheck,
  },
  {
    title: "A week-shaped workflow",
    description:
      "Prep before the meeting, run the room on the day, wrap up afterward — the product follows the BNI meeting cycle.",
    icon: Workflow,
  },
] as const;

export function BenefitsSection() {
  return (
    <section id="benefits" className="border-t border-border">
      <div className="mx-auto max-w-7xl px-6 py-16 sm:px-8 sm:py-24 lg:px-12">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">
            Benefits
          </p>
          <h2
            style={{ fontFamily: FONT_DISPLAY }}
            className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl"
          >
            Why chapters choose this platform
          </h2>
          <p className="mt-4 text-muted-foreground">
            Less friction for admins. Clearer visibility for leadership. A
            professional experience members can trust.
          </p>
        </div>

        <ul className="mt-14 grid grid-cols-1 gap-8 md:grid-cols-3">
          {BENEFITS.map((benefit) => {
            const Icon = benefit.icon;
            return (
              <li key={benefit.title} className="text-center md:text-left">
                <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full border border-border bg-background text-primary md:mx-0">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <h3 className="mt-4 text-lg font-semibold tracking-tight">
                  {benefit.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  {benefit.description}
                </p>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
