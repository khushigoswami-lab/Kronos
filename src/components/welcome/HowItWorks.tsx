import { CalendarCheck, Radio, TrendingUp, type LucideIcon } from "lucide-react";

const FONT_DISPLAY = "var(--font-display, 'Fraunces', serif)";
const FONT_MONO = "var(--font-mono, 'Geist Mono', monospace)";

interface Step {
  number: string;
  title: string;
  description: string;
  icon: LucideIcon;
}

const STEPS: Step[] = [
  {
    number: "01",
    title: "Before the meeting",
    description:
      "Members review their photo and bio, roles get assigned, and seating locks in — all before anyone walks through the door.",
    icon: CalendarCheck,
  },
  {
    number: "02",
    title: "Meeting day",
    description:
      "Attendance, referrals, and visitors are logged live. Traffic-light scores update the moment the meeting ends.",
    icon: Radio,
  },
  {
    number: "03",
    title: "After the meeting",
    description:
      "The week's slide deck and recap generate automatically, and scores roll straight into the chapter's report.",
    icon: TrendingUp,
  },
];

export function HowItWorks() {
  return (
    <section id="how-it-works" className="border-t border-border">
      <div className="mx-auto max-w-7xl px-6 py-16 sm:px-8 sm:py-24 lg:px-12">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">
            Process
          </p>
          <h2
            style={{ fontFamily: FONT_DISPLAY }}
            className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl"
          >
            How the week runs
          </h2>
          <p className="mt-4 text-muted-foreground">
            From pre-meeting prep to post-meeting wrap-up, this carries your
            chapter through every step.
          </p>
        </div>

        <ol className="relative mt-14 grid grid-cols-1 gap-10 sm:grid-cols-3 sm:gap-8">
          <div
            className="absolute top-6 right-0 left-0 hidden h-px bg-border sm:block"
            aria-hidden="true"
          />
          {STEPS.map((step) => (
            <li key={step.number} className="relative flex flex-col items-start">
              <div className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-border bg-card">
                <step.icon className="h-5 w-5 text-primary" aria-hidden="true" />
              </div>
              <span
                style={{ fontFamily: FONT_MONO }}
                className="mt-4 text-xs font-medium text-muted-foreground"
              >
                {step.number}
              </span>
              <h3 className="mt-1 text-lg font-semibold">{step.title}</h3>
              <p className="mt-2 text-sm text-muted-foreground">
                {step.description}
              </p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
