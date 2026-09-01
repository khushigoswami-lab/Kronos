import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { formatCurrency } from "@/lib/utils";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import {
  BarChart3,
  Presentation,
  ClipboardList,
  GraduationCap,
  Wrench,
  MonitorPlay,
  FileText,
  type LucideIcon,
} from "lucide-react";

const ICONS: Record<string, LucideIcon> = {
  "traffic-lights": BarChart3,
  ppt: Presentation,
  reports: ClipboardList,
};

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

const FALLBACK_MODULES: Array<{
  key: string;
  name: string;
  description: string;
  pricePerMemberPerTenure: { toNumber: () => number };
  subFeatures: Array<{ name: string }>;
}> = [
  {
    key: "traffic-lights",
    name: "Traffic Light",
    description: "Weekly red/amber/green performance scoring for every member.",
    pricePerMemberPerTenure: { toNumber: () => 20 },
    subFeatures: [{ name: "Evolution" }, { name: "Scoring System" }, { name: "Members" }],
  },
  {
    key: "ppt",
    name: "Presentation Suite",
    description: "Builds the weekly meeting slide deck — seating, profiles, and layouts included.",
    pricePerMemberPerTenure: { toNumber: () => 25 },
    subFeatures: [
      { name: "Seating Arrangement" },
      { name: "Profile Reviews" },
      { name: "Layouts & Slide Manager" },
    ],
  },
  {
    key: "reports",
    name: "Reports",
    description: "Chapter performance reports and exports.",
    pricePerMemberPerTenure: { toNumber: () => 5 },
    subFeatures: [
      { name: "Events & MC Reports" },
      { name: "EduSlots Management" },
      { name: "Custom Achievements" },
    ],
  },
];

export async function ModuleShowcase() {
  let modules: ShowcaseModule[] = [];
  try {
    modules = await prisma.module.findMany({
      where: { status: "ACTIVE" },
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
  } catch (error) {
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
            Two modules, priced where it counts.
          </h2>
          <p className="mt-4 text-muted-foreground">
            Traffic Light and PPT Suite are priced per member — add them when
            you&apos;re ready.
          </p>
        </div>

        <div className="mt-14 grid grid-cols-1 gap-6 sm:grid-cols-3">
          {displayModules.map((module) => {
            const price = module.pricePerMemberPerTenure.toNumber();
            const Icon = ICONS[module.key] ?? BarChart3;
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
                  {module.description && (
                    <p className="text-sm text-muted-foreground">{module.description}</p>
                  )}
                  <ul className="space-y-1.5 text-sm text-muted-foreground">
                    {module.subFeatures.map((feature) => (
                      <li key={feature.name}>{feature.name}</li>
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
                          / member / 6 mo
                        </span>
                      </>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>

        {/* Terms & Conditions Box */}
        <div className="mx-auto mt-10 max-w-2xl rounded-lg border border-border/80 bg-muted/30 p-4 sm:p-5 space-y-2.5 text-left">
          <div className="flex items-center gap-2 text-foreground font-semibold text-sm">
            <FileText className="h-4 w-4 text-primary" />
            <span>Terms &amp; Conditions</span>
          </div>
          <ul className="space-y-1.5 text-xs sm:text-sm text-muted-foreground">
            <li className="flex items-start gap-2">
              <span className="text-primary font-bold">•</span>
              <span><strong>Training Included:</strong> Complete operational training is provided for chapter administrators and leadership team.</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="text-primary font-bold">•</span>
              <span><strong>Initial Setup:</strong> Dedicated setup assistance will incur an initial setup fee.</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="text-primary font-bold">•</span>
              <span><strong>Meeting Setup Support:</strong> Live meeting setup support will be additionally charged at ₹3,000.</span>
            </li>
          </ul>
        </div>
      </div>
    </section>
  );
}
