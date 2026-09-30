"use client";

import { Suspense, useState, useEffect, useMemo } from "react";
import { useSearchParams, useRouter, usePathname } from "next/navigation";
import { ProfileTab } from "@/components/settings/ProfileTab";
import { ChapterInfoTab } from "@/components/settings/ChapterInfoTab";
import { SupportingChaptersCard } from "@/components/settings/SupportingChaptersCard";
import { BniAutomationTab } from "@/components/settings/BniAutomationTab";
import { SchedulingTab } from "@/components/settings/SchedulingTab";
import { ChapterPPTDefaultsTab } from "@/components/settings/ChapterPPTDefaultsTab";
import { PptLayoutOptionCard } from "@/components/settings/PptLayoutOptionCard";
import { ScoringRulesTab } from "@/components/settings/ScoringRulesTab";
import { MeetingAudioCard } from "@/components/audio/MeetingAudioCard";
import {
  SettingsVisibilityCard,
  normalizeSettingsTabVisibility,
  type SettingsTabId,
} from "@/components/settings/SettingsVisibilityCard";
import { useChapterContext } from "@/contexts/ChapterContext";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  Building2,
  Presentation,
  Cpu,
  Scale,
  UserCheck,
  ChevronRight,
  Sliders,
  HelpCircle,
} from "lucide-react";

const SETTINGS_CATEGORIES = [
  {
    id: "chapter",
    label: "Chapter Profile",
    fullName: "Chapter Information & Schedule",
    shortDesc: "Details, meeting schedule & scoreboard PIN",
    icon: Building2,
  },
  {
    id: "presentations",
    label: "Presentation",
    fullName: "Presentation & Media",
    shortDesc: "Slide limits, layout themes & audio soundtrack",
    icon: Presentation,
  },
  {
    id: "automation",
    label: "BNI Automation",
    fullName: "BNI Connect & Cutoff Scheduling",
    shortDesc: "Automatic sync credentials & audit deadlines",
    icon: Cpu,
  },
  {
    id: "rules",
    label: "Scoring & Rules",
    fullName: "Scoring Thresholds & Report Mappings",
    shortDesc: "Traffic lights thresholds & scoring rules",
    icon: Scale,
  },
  {
    id: "account",
    label: "My Profile",
    fullName: "Account Details & Security",
    shortDesc: "User credentials & password changes",
    icon: UserCheck,
  },
] as const;

type TabId = SettingsTabId;

function normalizeTab(param: string | null): TabId {
  if (!param) return "chapter";
  const lower = param.toLowerCase().trim();
  if (lower === "profile" || lower === "account" || lower === "user") return "account";
  if (lower === "bni-automation" || lower === "automation" || lower === "bni") return "automation";
  if (lower === "presentation" || lower === "presentations" || lower === "ppt" || lower === "media" || lower === "audio") return "presentations";
  if (lower === "rules" || lower === "scoring" || lower === "mappings") return "rules";
  if (lower === "chapter" || lower === "general") return "chapter";
  return "chapter";
}

function SettingsContent() {
  const { selectedChapterId, selectedChapter } = useChapterContext();
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const tabParam = searchParams.get("tab");
  const [activeTab, setActiveTab] = useState<TabId>(() => normalizeTab(tabParam));

  const tabVisibility = useMemo(() => {
    const settings = selectedChapter?.settings;
    const raw =
      settings && typeof settings === "object" && "settingsTabVisibility" in settings
        ? (settings as Record<string, unknown>).settingsTabVisibility
        : null;
    return normalizeSettingsTabVisibility(raw);
  }, [selectedChapter?.settings]);

  const visibleCategories = useMemo(
    () => SETTINGS_CATEGORIES.filter((cat) => tabVisibility[cat.id]),
    [tabVisibility]
  );

  // Keep state in sync with URL search params + visibility
  useEffect(() => {
    const normalized = normalizeTab(tabParam);
    if (!tabVisibility[normalized]) {
      const fallback = visibleCategories[0]?.id ?? "account";
      if (activeTab !== fallback) {
        setActiveTab(fallback);
      }
      if (tabParam !== fallback) {
        const params = new URLSearchParams(searchParams.toString());
        params.set("tab", fallback);
        router.replace(`${pathname}?${params.toString()}`, { scroll: false });
      }
      return;
    }
    if (activeTab !== normalized) {
      setActiveTab(normalized);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only react to URL/visibility changes
  }, [tabParam, tabVisibility, visibleCategories, pathname]);

  const handleTabChange = (tabId: TabId) => {
    setActiveTab(tabId);
    // Update URL shallowly
    const params = new URLSearchParams(searchParams.toString());
    params.set("tab", tabId);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  };

  const currentCategory =
    visibleCategories.find((c) => c.id === activeTab) ||
    visibleCategories[0] ||
    SETTINGS_CATEGORIES[SETTINGS_CATEGORIES.length - 1];
  const CurrentIcon = currentCategory.icon;

  return (
    <div className="space-y-6 pb-12">
      {/* Sleek Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-border/60 pb-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-primary/10 text-primary border border-primary/20 shrink-0">
              <Sliders className="h-5 w-5" />
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">Settings</h1>
            {selectedChapter?.name && (
              <Badge variant="secondary" className="font-normal text-xs px-2.5 py-0.5 rounded-full border border-border">
                {selectedChapter.name}
              </Badge>
            )}
          </div>
          <p className="text-sm text-muted-foreground pl-0 sm:pl-9.5">
            Configure chapter profile, presentation defaults, automated sync, and account security.
          </p>
        </div>
      </div>

      {/* Mobile/Tablet Horizontal Tabs */}
      <div className="lg:hidden">
        <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none border-b border-border/60">
          {visibleCategories.map((cat) => {
            const Icon = cat.icon;
            const isActive = activeTab === cat.id;
            return (
              <button
                key={cat.id}
                role="tab"
                aria-selected={isActive}
                onClick={() => handleTabChange(cat.id as TabId)}
                className={cn(
                  "flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium whitespace-nowrap transition-all cursor-pointer shrink-0",
                  isActive
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "bg-muted/40 text-muted-foreground hover:bg-muted hover:text-foreground border border-border/60"
                )}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{cat.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Settings Navigation & Content Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Column: Category Navigation (Desktop) */}
        <div className="hidden lg:block lg:col-span-4 xl:col-span-3">
          <div className="sticky top-6 space-y-4">
            <nav
              role="tablist"
              aria-label="Settings Categories"
              className="rounded-2xl border border-border/80 bg-card p-2 shadow-xs space-y-1"
            >
              {visibleCategories.map((cat) => {
                const Icon = cat.icon;
                const isActive = activeTab === cat.id;

                return (
                  <button
                    key={cat.id}
                    id={`tab-${cat.id}`}
                    role="tab"
                    aria-selected={isActive}
                    aria-controls={`panel-${cat.id}`}
                    tabIndex={isActive ? 0 : -1}
                    onClick={() => handleTabChange(cat.id as TabId)}
                    className={cn(
                      "w-full flex items-center gap-3 p-3 rounded-xl text-left transition-all cursor-pointer group relative",
                      isActive
                        ? "bg-primary/10 text-foreground font-semibold shadow-2xs border border-primary/20"
                        : "text-muted-foreground hover:bg-accent/60 hover:text-foreground border border-transparent"
                    )}
                  >
                    <div
                      className={cn(
                        "p-2 rounded-lg shrink-0 transition-colors",
                        isActive
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted/70 text-muted-foreground group-hover:text-foreground group-hover:bg-muted"
                      )}
                    >
                      <Icon className="h-4 w-4" />
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between">
                        <span
                          className={cn(
                            "text-sm tracking-tight",
                            isActive ? "font-semibold text-foreground" : "font-medium"
                          )}
                        >
                          {cat.label}
                        </span>
                        {isActive && (
                          <ChevronRight className="h-4 w-4 text-primary shrink-0" />
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground line-clamp-1 mt-0.5">
                        {cat.shortDesc}
                      </p>
                    </div>
                  </button>
                );
              })}
            </nav>

            {/* Quick Helper Note */}
            <div className="p-3.5 rounded-xl border border-border/60 bg-muted/20 text-xs text-muted-foreground space-y-1">
              <div className="flex items-center gap-1.5 font-medium text-foreground">
                <HelpCircle className="h-3.5 w-3.5 text-primary" /> Live Updates
              </div>
              <p>
                Settings take effect immediately upon saving. Presentation changes apply to all generated decks.
              </p>
            </div>
          </div>
        </div>

        {/* Right Column: Tab Panels */}
        <main
          id={`panel-${activeTab}`}
          role="tabpanel"
          aria-labelledby={`tab-${activeTab}`}
          className="lg:col-span-8 xl:col-span-9 space-y-6"
        >
          {/* Active Category Header */}
          <div className="flex items-center gap-3 pb-3 border-b border-border/60">
            <div className="p-2.5 rounded-xl bg-primary/10 text-primary border border-primary/20 shrink-0">
              <CurrentIcon className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold tracking-tight text-foreground">
                {currentCategory.fullName}
              </h2>
              <p className="text-xs text-muted-foreground">
                {currentCategory.shortDesc}
              </p>
            </div>
          </div>

          {/* Tab 1: Chapter Profile */}
          {activeTab === "chapter" && tabVisibility.chapter && (
            <div className="space-y-6 animate-in fade-in-50 duration-200">
              <ChapterInfoTab />
              <SupportingChaptersCard />
              <SettingsVisibilityCard />
            </div>
          )}

          {/* Tab 2: Presentation & Media */}
          {activeTab === "presentations" && tabVisibility.presentations && (
            <div className="space-y-6 animate-in fade-in-50 duration-200">
              <ChapterPPTDefaultsTab />
              <PptLayoutOptionCard />
              {selectedChapterId ? (
                <MeetingAudioCard chapterId={selectedChapterId} />
              ) : null}
            </div>
          )}

          {/* Tab 3: BNI Automation & Sync */}
          {activeTab === "automation" && tabVisibility.automation && (
            <div className="space-y-6 animate-in fade-in-50 duration-200">
              <BniAutomationTab />
              <SchedulingTab />
            </div>
          )}

          {/* Tab 4: Scoring & Rules */}
          {activeTab === "rules" && tabVisibility.rules && (
            <div className="space-y-6 animate-in fade-in-50 duration-200">
              <ScoringRulesTab />
            </div>
          )}

          {/* Tab 5: My Account & Profile */}
          {activeTab === "account" && tabVisibility.account && (
            <div className="space-y-6 animate-in fade-in-50 duration-200">
              <ProfileTab />
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

function SettingsLoadingSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="h-16 rounded-2xl bg-muted" />
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-4 xl:col-span-3 h-64 rounded-2xl bg-muted" />
        <div className="lg:col-span-8 xl:col-span-9 h-96 rounded-2xl bg-muted" />
      </div>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <Suspense fallback={<SettingsLoadingSkeleton />}>
      <SettingsContent />
    </Suspense>
  );
}
