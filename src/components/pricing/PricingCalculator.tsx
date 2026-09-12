"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, Sparkles, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { formatCurrency } from "@/lib/utils";

const MEMBER_BANDS = [
  { id: "30-40", label: "30–40 Members", count: 40 },
  { id: "40-50", label: "40–50 Members", count: 50 },
  { id: "50-60", label: "50–60 Members", count: 60 },
  { id: "60-70", label: "60–70 Members", count: 70 },
  { id: "70-80", label: "70–80 Members", count: 80, popular: true },
  { id: "80-90", label: "80–90 Members", count: 90 },
  { id: "90-100", label: "90–100 Members", count: 100 },
  { id: "100-120", label: "100–120 Members", count: 120 },
  { id: "120-150", label: "120–150 Members", count: 150 },
  { id: "150-200", label: "150–200 Members", count: 200 },
];

const MODULE_PRICING = {
  trafficLights: { name: "Traffic Light Scoring", rate: 12, unit: "₹12 / member / 6 mo" },
  ppt: { name: "Presentation Suite", rate: 25, unit: "₹25 / member / 6 mo" },
  reports: { name: "Chapter Reports", rate: 5, unit: "₹5 / member / 6 mo" },
};

export function PricingCalculator() {
  const [selectedBandIndex, setSelectedBandIndex] = useState(4); // default 70-80
  const band = MEMBER_BANDS[selectedBandIndex];
  const count = band.count;

  const tlCost = count * MODULE_PRICING.trafficLights.rate;
  const pptCost = count * MODULE_PRICING.ppt.rate;
  const reportsCost = count * MODULE_PRICING.reports.rate;
  const bundleCost = tlCost + pptCost + reportsCost;

  return (
    <div className="space-y-12">
      {/* Band Selector */}
      <div className="mx-auto max-w-4xl">
        <div className="text-center space-y-2 mb-6">
          <span className="text-xs font-semibold uppercase tracking-wider text-primary">
            Step 1: Estimate by Chapter Size
          </span>
          <h3 className="text-2xl font-bold tracking-tight text-foreground">
            Select your chapter size band
          </h3>
          <p className="text-sm text-muted-foreground">
            Pricing is calibrated to your active membership ceiling for the standard 6-month leadership term.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          {MEMBER_BANDS.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSelectedBandIndex(idx)}
              className={`relative px-3 py-3 rounded-xl border text-center transition-all ${
                selectedBandIndex === idx
                  ? "border-primary bg-primary/10 font-bold text-foreground shadow-sm ring-1 ring-primary"
                  : "border-border/80 bg-card hover:bg-muted/40 text-muted-foreground hover:text-foreground"
              }`}
            >
              {item.popular && (
                <span className="absolute -top-2 left-1/2 -translate-x-1/2 bg-red-600 text-white text-[9px] font-bold px-1.5 py-0.2 rounded-full uppercase tracking-wider">
                  Popular
                </span>
              )}
              <div className="text-xs font-medium">{item.label}</div>
              <div className="text-[11px] text-muted-foreground mt-0.5">
                Up to {item.count} seats
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Pricing Cards Breakdown */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 max-w-6xl mx-auto">
        {/* Module 1: Traffic Lights */}
        <Card className="flex flex-col border-border/80 bg-card/70 backdrop-blur-sm transition-all hover:border-primary/40 hover:shadow-md">
          <CardHeader className="pb-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Module 01
              </span>
              <span className="text-xs bg-muted px-2 py-0.5 rounded text-muted-foreground font-mono">
                ₹12 / member
              </span>
            </div>
            <CardTitle className="text-xl font-bold mt-2">Traffic Light Scoring</CardTitle>
            <CardDescription className="text-xs">
              Weekly KPI performance tracking, member evolution, and automated traffic light reports.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex-1 space-y-4">
            <div className="border-t border-border/60 pt-4">
              <span className="text-xs text-muted-foreground">Total for {count} members / 6 mo</span>
              <div className="text-3xl font-extrabold text-foreground mt-0.5 font-mono">
                {formatCurrency(tlCost, "INR")}
              </div>
              <span className="text-[11px] text-muted-foreground">₹2.00 / member / month</span>
            </div>

            <ul className="space-y-2 text-xs text-muted-foreground border-t border-border/60 pt-3">
              <li className="flex items-center gap-2">
                <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                <span>Automated weekly R/A/G scoring</span>
              </li>
              <li className="flex items-center gap-2">
                <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                <span>7 core BNI metrics calculation</span>
              </li>
              <li className="flex items-center gap-2">
                <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                <span>Month-over-month evolution charts</span>
              </li>
              <li className="flex items-center gap-2">
                <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                <span>Member directory with designations</span>
              </li>
            </ul>
          </CardContent>
          <div className="p-6 pt-0 mt-auto">
            <Button asChild variant="outline" className="w-full">
              <Link href="/signup">Get Traffic Light</Link>
            </Button>
          </div>
        </Card>

        {/* Module 2: Presentation Suite (Hero Card) */}
        <Card className="flex flex-col border-primary bg-primary/[0.03] shadow-md relative overflow-hidden transition-all hover:shadow-lg">
          <div className="absolute top-0 right-0 bg-primary text-primary-foreground text-[10px] font-bold px-3 py-1 rounded-bl-lg uppercase tracking-wider">
            Most Selected
          </div>
          <CardHeader className="pb-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-primary">
                Module 02
              </span>
              <span className="text-xs bg-primary/15 text-primary px-2 py-0.5 rounded font-mono font-medium">
                ₹25 / member
              </span>
            </div>
            <CardTitle className="text-xl font-bold mt-2 text-foreground">
              Presentation Suite
            </CardTitle>
            <CardDescription className="text-xs">
              Automate weekly meeting slides, seating arrangements, profile bio submissions &amp; showrunner controls.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex-1 space-y-4">
            <div className="border-t border-border/60 pt-4">
              <span className="text-xs text-muted-foreground">Total for {count} members / 6 mo</span>
              <div className="text-3xl font-extrabold text-foreground mt-0.5 font-mono">
                {formatCurrency(pptCost, "INR")}
              </div>
              <span className="text-[11px] text-muted-foreground">₹4.16 / member / month</span>
            </div>

            <ul className="space-y-2 text-xs text-muted-foreground border-t border-border/60 pt-3">
              <li className="flex items-center gap-2">
                <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                <span>1-click PowerPoint (.pptx) generator</span>
              </li>
              <li className="flex items-center gap-2">
                <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                <span>Visual drag-and-drop seating chart</span>
              </li>
              <li className="flex items-center gap-2">
                <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                <span>Member profile photo &amp; bio reviews</span>
              </li>
              <li className="flex items-center gap-2">
                <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                <span>Slide manager, custom rules &amp; layouts</span>
              </li>
              <li className="flex items-center gap-2">
                <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                <span>Dedicated Showrunner &amp; President views</span>
              </li>
            </ul>
          </CardContent>
          <div className="p-6 pt-0 mt-auto">
            <Button asChild className="w-full bg-red-600 hover:bg-red-700 text-white font-semibold">
              <Link href="/signup">Get Presentation Suite</Link>
            </Button>
          </div>
        </Card>

        {/* Module 3: Reports */}
        <Card className="flex flex-col border-border/80 bg-card/70 backdrop-blur-sm transition-all hover:border-primary/40 hover:shadow-md">
          <CardHeader className="pb-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Module 03
              </span>
              <span className="text-xs bg-muted px-2 py-0.5 rounded text-muted-foreground font-mono">
                ₹5 / member
              </span>
            </div>
            <CardTitle className="text-xl font-bold mt-2">Chapter Reports</CardTitle>
            <CardDescription className="text-xs">
              Post-meeting distribution recaps, attendance logs, and leadership summary exports.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex-1 space-y-4">
            <div className="border-t border-border/60 pt-4">
              <span className="text-xs text-muted-foreground">Total for {count} members / 6 mo</span>
              <div className="text-3xl font-extrabold text-foreground mt-0.5 font-mono">
                {formatCurrency(reportsCost, "INR")}
              </div>
              <span className="text-[11px] text-muted-foreground">₹0.83 / member / month</span>
            </div>

            <ul className="space-y-2 text-xs text-muted-foreground border-t border-border/60 pt-3">
              <li className="flex items-center gap-2">
                <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                <span>Post-meeting recap generation</span>
              </li>
              <li className="flex items-center gap-2">
                <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                <span>Weekly attendance log &amp; substitute tracking</span>
              </li>
              <li className="flex items-center gap-2">
                <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                <span>MC &amp; event coordinator reports</span>
              </li>
              <li className="flex items-center gap-2">
                <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                <span>CSV and PDF data exports</span>
              </li>
            </ul>
          </CardContent>
          <div className="p-6 pt-0 mt-auto">
            <Button asChild variant="outline" className="w-full">
              <Link href="/signup">Get Reports</Link>
            </Button>
          </div>
        </Card>
      </div>

      {/* Complete Bundle Card Spotlight */}
      <div className="mx-auto max-w-4xl rounded-2xl border border-primary/40 bg-gradient-to-br from-primary/5 via-card to-background p-6 sm:p-8 shadow-md">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400">
                <Sparkles className="h-3 w-3" /> All-in-One Chapter OS
              </span>
              <span className="text-xs text-muted-foreground">Save setup time &amp; admin effort</span>
            </div>
            <h4 className="text-xl sm:text-2xl font-bold text-foreground">
              Complete Chapter Management Bundle
            </h4>
            <p className="text-xs sm:text-sm text-muted-foreground max-w-xl">
              Includes <strong>Traffic Light Scoring</strong>, <strong>Presentation Suite</strong>, and <strong>Chapter Reports</strong> — everything your chapter leadership needs each meeting cycle.
            </p>
          </div>

          <div className="text-left sm:text-right shrink-0">
            <span className="text-xs text-muted-foreground block">
              Total for {count} members (6 Months)
            </span>
            <div className="text-3xl sm:text-4xl font-extrabold text-foreground font-mono">
              {formatCurrency(bundleCost, "INR")}
            </div>
            <Button asChild size="lg" className="mt-3 bg-red-600 hover:bg-red-700 text-white font-semibold gap-2 shadow-sm">
              <Link href="/signup">
                <span>Start Chapter Setup</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
