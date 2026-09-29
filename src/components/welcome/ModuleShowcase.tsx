import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { formatCurrency } from "@/lib/utils";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { unstable_noStore as noStore } from "next/cache";
import {
  BarChart3,
  Presentation,
  type LucideIcon,
} from "lucide-react";

const ICONS: Record<string, LucideIcon> = {
  "traffic-lights": BarChart3,
  ppt: Presentation,
};

/** Public marketing never lists the retired Reports module. */
const PUBLIC_MODULE_KEYS = ["traffic-lights", "ppt"] as const;

type ShowcaseModule = Prisma.ModuleGetPayload<{
  select: {
    key: true;
    name: true;
    description: true;
    pricePerMemberPerTenure: true;
    subFeatures: {
      where: { isActive: true };
      orderBy: { displayOrder: "asc" };
      select: { name: true };
    };
  };
}>;

/** Public marketing copy — preferred over catalog text so wording stays consistent. */
const DEFAULT_DESCRIPTIONS: Record<string, string> = {
  "traffic-lights":
    "Weekly red, amber, and green scores for every member — attendance, referrals, one-to-ones, CEUs, and more — so your leadership team knows who is thriving and who needs support.",
  ppt: "Auto-build your weekly meeting deck: seating charts, member profiles, recognition slides, and layouts your team can refine before Wednesday.",
};

/** Fix known catalog typos without waiting for a DB re-seed. */
const SUBFEATURE_DISPLAY_NAMES: Record<string, string> = {
  "Scorring System": "Scoring System",
};

function displaySubFeatureName(name: string): string {
  return SUBFEATURE_DISPLAY_NAMES[name] ?? name;
}

const FALLBACK_MODULES: Array<{
  key: string;
  name: string;
  description: string;
  pricePerMemberPerTenure: { toNumber: () => number };
  subFeatures: Array<{ name: string }>;
}> = [
  {
    key: "traffic-lights",
    name: "Traffic Lights",
    description: DEFAULT_DESCRIPTIONS["traffic-lights"],
    pricePerMemberPerTenure: { toNumber: () => 12 },
    subFeatures: [{ name: "Evolution" }, { name: "Scoring System" }, { name: "Members" }],
  },
  {
    key: "ppt",
    name: "Presentation Suite",
    description: DEFAULT_DESCRIPTIONS.ppt,
    pricePerMemberPerTenure: { toNumber: () => 25 },
    subFeatures: [
      { name: "Seating Arrangement" },
      { name: "Profile Reviews" },
      { name: "Layouts & Slide Manager" },
    ],
  },
];

export async function ModuleShowcase() {
  // Always read live catalog prices — admin plan edits must show without a redeploy.
  noStore();

  let modules: ShowcaseModule[] = [];
  try {
    modules = await prisma.module.findMany({
      where: {
        status: "ACTIVE",
        key: { in: [...PUBLIC_MODULE_KEYS] },
      },
      orderBy: { displayOrder: "asc" },
      select: {
        key: true,
        name: true,
        description: true,
        pricePerMemberPerTenure: true,
        subFeatures: {
          where: { isActive: true },
          orderBy: { displayOrder: "asc" },
          select: { name: true },
        },
      },
    });
  } catch {
    modules = [];
  }

  const displayModules = modules.length > 0 ? modules : FALLBACK_MODULES;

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
            Two modules. Clear per-member pricing.
          </h2>
          <p className="mt-4 text-muted-foreground">
            Traffic Lights for chapter performance scoring. Presentation Suite for
            your weekly meeting deck. Add either module when your chapter is ready.
          </p>
        </div>

        <div className="mt-14 grid grid-cols-1 gap-6 sm:grid-cols-2 sm:max-w-3xl sm:mx-auto">
          {displayModules.map((module) => {
            const price = module.pricePerMemberPerTenure.toNumber();
            const Icon = ICONS[module.key] ?? BarChart3;
            const description =
              DEFAULT_DESCRIPTIONS[module.key] || module.description?.trim() || "";
            return (
              <Card
                key={module.key}
                className="flex h-full flex-col transition-all duration-150 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md"
              >
                <CardHeader>
                  <div className="flex items-start justify-between">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-muted">
                      <Icon className="h-5 w-5 text-primary" aria-hidden="true" />
                    </div>
                    {price === 0 && (
                      <span className="rounded-full bg-traffic-green-surface px-2.5 py-1 text-[11px] font-semibold text-traffic-green-surface-text">
                        Free
                      </span>
                    )}
                  </div>
                  <CardTitle className="mt-4">{module.name}</CardTitle>
                </CardHeader>
                <CardContent className="flex flex-1 flex-col gap-4 pt-0">
                  {description ? (
                    <p className="text-sm text-muted-foreground">{description}</p>
                  ) : null}
                  <ul className="space-y-1.5 text-sm text-muted-foreground">
                    {module.subFeatures.map((feature) => (
                      <li key={feature.name}>{displaySubFeatureName(feature.name)}</li>
                    ))}
                  </ul>
                  <div className="mt-auto flex items-baseline gap-1.5 pt-2">
                    {price === 0 ? (
                      <span className="text-sm text-muted-foreground">
                        Included with every chapter
                      </span>
                    ) : (
                      <>
                        <span
                          style={{ fontFamily: "var(--font-mono)" }}
                          className="text-2xl font-semibold"
                        >
                          {formatCurrency(price, "INR")}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          / member / 6 mo +GST
                        </span>
                      </>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>
    </section>
  );
}
