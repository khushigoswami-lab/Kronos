import {
  BarChart3,
  Presentation,
  Users,
  Armchair,
  ClipboardCheck,
  MessageCircle,
  type LucideIcon,
} from "lucide-react";

const FONT_DISPLAY = "var(--font-display, 'Fraunces', serif)";

interface Feature {
  title: string;
  description: string;
  icon: LucideIcon;
}

const FEATURES: Feature[] = [
  {
    title: "Traffic Light Scoring",
    description:
      "Track weekly performance with clear red / yellow / green scores your chapter already understands.",
    icon: BarChart3,
  },
  {
    title: "Meeting Slide Decks",
    description:
      "Generate presentation decks for R&T, weekly highlights, and meeting-day content without rebuilding slides by hand.",
    icon: Presentation,
  },
  {
    title: "Member Directory",
    description:
      "Keep member profiles, photos, and chapter roles current so every meeting starts with accurate information.",
    icon: Users,
  },
  {
    title: "Seating & Attendance",
    description:
      "Lock seating charts and record attendance so performance reports follow the room, not an alphabetical list.",
    icon: Armchair,
  },
  {
    title: "Reports & Recaps",
    description:
      "Produce post-meeting reports and chapter summaries your leadership team can share with confidence.",
    icon: ClipboardCheck,
  },
  {
    title: "Member Outreach",
    description:
      "Coordinate RSVPs and follow-ups with chapter-friendly messaging workflows that respect privacy settings.",
    icon: MessageCircle,
  },
];

export function FeaturesSection() {
  return (
    <section id="features" className="border-t border-border bg-muted/30">
      <div className="mx-auto max-w-7xl px-6 py-16 sm:px-8 sm:py-24 lg:px-12">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">
            Features
          </p>
          <h2
            style={{ fontFamily: FONT_DISPLAY }}
            className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl"
          >
            Everything your chapter needs each week
          </h2>
          <p className="mt-4 text-muted-foreground">
            The facilities chapter admins use most — scoring, slides, members,
            seating, reports, and outreach — in one consistent workspace.
          </p>
        </div>

        <ul className="mt-14 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feature) => {
            const Icon = feature.icon;
            return (
              <li
                key={feature.title}
                className="rounded-xl border border-border bg-background p-6 transition-colors duration-150 hover:border-primary/40"
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <h3 className="mt-4 text-lg font-semibold tracking-tight">
                  {feature.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  {feature.description}
                </p>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
