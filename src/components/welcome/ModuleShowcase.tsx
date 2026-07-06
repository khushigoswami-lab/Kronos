import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { formatCurrency } from "@/lib/utils";
import {
  BarChart3,
  UserCheck,
  ClipboardList,
  Users,
  MonitorPlay,
  LayoutTemplate,
  Presentation,
  CalendarCheck2,
  type LucideIcon,
} from "lucide-react";

interface ModuleListing {
  name: string;
  description: string;
  /** null = included free with every chapter; otherwise price per member per 6-month term (INR) */
  price: number | null;
  icon: LucideIcon;
}

interface ModuleCategory {
  label: string;
  modules: ModuleListing[];
}

// TODO: replace with GET /api/public/plans once MR-A/MR-D ship
const CATEGORIES: ModuleCategory[] = [
  {
    label: "Score & Track",
    modules: [
      {
        name: "Traffic Light Scoring",
        description:
          "Automatic weekly traffic-light scoring for referrals, visitors, and attendance — no spreadsheets.",
        price: 149,
        icon: BarChart3,
      },
      {
        name: "Attendance",
        description:
          "Mark who's in the room and who sent a substitute, meeting after meeting.",
        price: null,
        icon: CalendarCheck2,
      },
      {
        name: "Profile Reviews",
        description:
          "Members review and update their own photo and bio before every print deadline.",
        price: null,
        icon: UserCheck,
      },
    ],
  },
  {
    label: "Run the Meeting",
    modules: [
      {
        name: "Meeting Operations",
        description:
          "Assign roles, track substitutions, and run the weekly agenda without a whiteboard.",
        price: null,
        icon: ClipboardList,
      },
      {
        name: "Seating Arrangement",
        description:
          "Drag-and-drop seating that keeps power teams together and visitors up front.",
        price: null,
        icon: Users,
      },
    ],
  },
  {
    label: "Present",
    modules: [
      {
        name: "Slide Manager",
        description:
          "Build the week's presentation slides from a shared, always-current template library.",
        price: 179,
        icon: MonitorPlay,
      },
      {
        name: "Layout Builder",
        description:
          "Design your chapter's own slide layouts and themes, no PowerPoint required.",
        price: 149,
        icon: LayoutTemplate,
      },
      {
        name: "Presentation Suite",
        description:
          "Generate the full meeting deck in one click, ready to project.",
        price: 199,
        icon: Presentation,
      },
    ],
  },
];

export function ModuleShowcase() {
  return (
    <section id="modules" className="border-t border-border">
      <div className="mx-auto max-w-7xl px-6 py-16 sm:px-8 sm:py-24 lg:px-12">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">
            Modules
          </p>
          <h2
            style={{ fontFamily: "var(--font-display, 'Fraunces', serif)" }}
            className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl"
          >
            Free to run meetings. Priced where it counts.
          </h2>
          <p className="mt-4 text-muted-foreground">
            Attendance, roles, profile reviews, and seating are included with
            every chapter. Traffic-light scoring and the presentation suite
            are priced per member — add them when you&apos;re ready.
          </p>
        </div>

        <div className="mt-14 space-y-12">
          {CATEGORIES.map((category) => (
            <div key={category.label}>
              <h3
                style={{ fontFamily: "var(--font-mono)" }}
                className="text-xs font-semibold uppercase tracking-wider text-muted-foreground"
              >
                {category.label}
              </h3>
              <div className="mt-5 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {category.modules.map((module) => (
                  <Card
                    key={module.name}
                    className="flex h-full flex-col transition-all duration-150 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md"
                  >
                    <CardHeader>
                      <div className="flex items-start justify-between">
                        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-muted">
                          <module.icon
                            className="h-5 w-5 text-primary"
                            aria-hidden="true"
                          />
                        </div>
                        {module.price === null && (
                          <span className="rounded-full bg-traffic-green-surface px-2.5 py-1 text-[11px] font-semibold text-traffic-green-surface-text">
                            Free
                          </span>
                        )}
                      </div>
                      <CardTitle className="mt-4">{module.name}</CardTitle>
                      <CardDescription>{module.description}</CardDescription>
                    </CardHeader>
                    <CardContent className="mt-auto flex items-baseline gap-1.5 pt-0">
                      {module.price === null ? (
                        <span className="text-sm text-muted-foreground">
                          Included with every chapter
                        </span>
                      ) : (
                        <>
                          <span
                            style={{ fontFamily: "var(--font-mono)" }}
                            className="text-2xl font-semibold"
                          >
                            {formatCurrency(module.price, "INR")}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            / member / 6 mo
                          </span>
                        </>
                      )}
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
