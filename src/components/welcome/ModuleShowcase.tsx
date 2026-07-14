import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { formatCurrency } from "@/lib/utils";
import { BarChart3, Presentation, ClipboardList, type LucideIcon } from "lucide-react";

interface ModuleListing {
  name: string;
  /** null = free; otherwise price per member per 6-month term (INR) */
  price: number | null;
  icon: LucideIcon;
  subFeatures: string[];
}

const MODULES: ModuleListing[] = [
  {
    name: "Traffic Light",
    price: 20,
    icon: BarChart3,
    subFeatures: ["Evolution", "Scoring System", "Members"],
  },
  {
    name: "PPT Suite",
    price: 30,
    icon: Presentation,
    subFeatures: [
      "Seating Arrangement",
      "Profile Form & Profile Reviews",
      "Layouts",
      "Slide Manager",
    ],
  },
  {
    name: "Reports",
    price: null,
    icon: ClipboardList,
    subFeatures: [
      "Events",
      "MC Reports",
      "Kitty (Finance Management)",
      "EduSlots Management",
      "Feature Slots",
      "30 sec",
      "Custom Achievements",
      "Specific Ask",
    ],
  },
];

export function ModuleShowcase() {
  return (
    <section id="modules" className="border-t border-border">
      <div className="w-full px-6 py-16 sm:px-8 sm:py-24 lg:px-12">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">
            Modules
          </p>
          <h2
            style={{ fontFamily: "var(--font-display, 'Fraunces', serif)" }}
            className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl"
          >
            Three modules, priced where it counts.
          </h2>
          <p className="mt-4 text-muted-foreground">
            Reports is free with every chapter. Traffic Light and PPT Suite
            are priced per member — add them when you&apos;re ready.
          </p>
        </div>

        <div className="mt-14 grid grid-cols-1 gap-6 sm:grid-cols-3">
          {MODULES.map((module) => (
            <Card
              key={module.name}
              className="flex h-full flex-col transition-all duration-150 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md"
            >
              <CardHeader>
                <div className="flex items-start justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-muted">
                    <module.icon className="h-5 w-5 text-primary" aria-hidden="true" />
                  </div>
                  {module.price === null && (
                    <span className="rounded-full bg-traffic-green-surface px-2.5 py-1 text-[11px] font-semibold text-traffic-green-surface-text">
                      Free
                    </span>
                  )}
                </div>
                <CardTitle className="mt-4">{module.name}</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-1 flex-col gap-4 pt-0">
                <ul className="space-y-1.5 text-sm text-muted-foreground">
                  {module.subFeatures.map((feature) => (
                    <li key={feature}>{feature}</li>
                  ))}
                </ul>
                <div className="mt-auto flex items-baseline gap-1.5 pt-2">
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
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </section>
  );
}
