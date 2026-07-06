import { Building2, Layers, ShieldCheck, type LucideIcon } from "lucide-react";

interface TrustPoint {
  title: string;
  description: string;
  icon: LucideIcon;
}

const POINTS: TrustPoint[] = [
  {
    title: "Built by chapter operators",
    description:
      "TechnoDoc Solutions built Kronos to run its own chapter's Wednesdays — not as a generic template.",
    icon: Building2,
  },
  {
    title: "Proven every Wednesday",
    description:
      "The same weekly scoring shown above runs live, week after week, for the Kronos chapter in Ahmedabad.",
    icon: ShieldCheck,
  },
  {
    title: "Pay for what you run",
    description:
      "Seven modules, priced individually per member. Start with one, add more as your chapter grows.",
    icon: Layers,
  },
];

export function TrustStrip() {
  return (
    <section className="border-t border-border bg-muted/30">
      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-10 px-6 py-16 sm:grid-cols-3 sm:px-8 sm:py-20 lg:px-12">
        {POINTS.map((point) => (
          <div key={point.title} className="flex flex-col items-start">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-background ring-1 ring-border">
              <point.icon className="h-5 w-5 text-primary" aria-hidden="true" />
            </div>
            <h3 className="mt-4 text-base font-semibold">{point.title}</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              {point.description}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}
