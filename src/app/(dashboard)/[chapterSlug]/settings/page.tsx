"use client";

import { Suspense, useState, useEffect, useMemo } from "react";
import { useSearchParams, useRouter, usePathname } from "next/navigation";
import { ProfileTab } from "@/components/settings/ProfileTab";
import { ChapterInfoTab } from "@/components/settings/ChapterInfoTab";
import { BniAutomationTab } from "@/components/settings/BniAutomationTab";
import { SchedulingTab } from "@/components/settings/SchedulingTab";
import { ChapterPPTDefaultsTab } from "@/components/settings/ChapterPPTDefaultsTab";
import { PptLayoutOptionCard } from "@/components/settings/PptLayoutOptionCard";
import { WhatsAppSettingsTab } from "@/components/settings/WhatsAppSettingsTab";
import { ScoringRulesTab } from "@/components/settings/ScoringRulesTab";
import { ImportMappingsTab } from "@/components/settings/ImportMappingsTab";
import { MeetingAudioCard } from "@/components/audio/MeetingAudioCard";
import { useChapterContext } from "@/contexts/ChapterContext";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  Building2,
  Presentation,
  Cpu,
  MessageSquare,
  Scale,
  UserCheck,
  Search,
  X,
  ChevronRight,
  Sliders,
  Sparkles,
  ArrowRight,
  HelpCircle,
} from "lucide-react";

interface SettingItem {
  id: string;
  name: string;
  tabId: string;
  description: string;
  keywords: string[];
}

const ALL_SETTINGS_ITEMS: SettingItem[] = [
  {
    id: "chapter-name",
    name: "Chapter Name & Meeting Day",
    tabId: "chapter",
    description: "Update official chapter name and day of the week for meetings",
    keywords: ["name", "chapter name", "meeting day", "schedule", "day", "wednesday"],
  },
  {
    id: "timezone",
    name: "Timezone & Currency",
    tabId: "chapter",
    description: "Chapter regional timezone and currency settings",
    keywords: ["timezone", "time", "clock", "currency", "inr", "rupees", "membership fee"],
  },
  {
    id: "public-pin",
    name: "Public Scoreboard PIN",
    tabId: "chapter",
    description: "Access security PIN for members viewing the public scoreboard",
    keywords: ["pin", "public pin", "passcode", "scoreboard", "security pin", "guest access"],
  },
  {
    id: "tagline",
    name: "Chapter Tagline",
    tabId: "chapter",
    description: "Chapter motto shown on the presentation welcome slide",
    keywords: ["tagline", "motto", "welcome", "welcome slide"],
  },
  {
    id: "ppt-defaults",
    name: "PPT Slide Limits",
    tabId: "presentations",
    description: "Default max members per slide and champions overflow limits",
    keywords: ["ppt", "slides", "max members", "split", "overflow", "champions", "deck"],
  },
  {
    id: "ppt-layout",
    name: "PPT Layout Preset",
    tabId: "presentations",
    description: "Choose chapter-wide layout theme for presentation slides",
    keywords: ["layout", "theme", "master layout", "preset", "design", "ppt style"],
  },
  {
    id: "meeting-audio",
    name: "Meeting Audio Soundtrack",
    tabId: "presentations",
    description: "Upload countdown background music for Weekly Presentations",
    keywords: ["audio", "music", "soundtrack", "countdown", "song", "mp3", "sound", "volume"],
  },
  {
    id: "bni-connect",
    name: "BNI Connect Automation",
    tabId: "automation",
    description: "Configure automatic report sync from BNI Connect Global",
    keywords: ["bni connect", "automation", "auto-fetch", "sync", "credentials", "username", "password", "palms", "slips"],
  },
  {
    id: "slip-cutoff",
    name: "Slip Audit Cutoff Scheduling",
    tabId: "automation",
    description: "Weekly deadline for slips and reports before chapter meetings",
    keywords: ["cutoff", "scheduling", "slip cutoff", "audit cutoff", "deadline", "time of day", "offset"],
  },
  {
    id: "whatsapp-cloud",
    name: "WhatsApp Cloud API",
    tabId: "whatsapp",
    description: "Meta Cloud API credentials for automated reminders & report links",
    keywords: ["whatsapp", "meta", "phone id", "token", "access token", "cloud api", "reminders", "messages"],
  },
  {
    id: "scoring-rules",
    name: "Scoring Rules & Thresholds",
    tabId: "rules",
    description: "View Traffic Lights Green/Yellow/Red score calculation thresholds",
    keywords: ["scoring", "traffic lights", "rules", "green", "yellow", "red", "thresholds", "points", "weights"],
  },
  {
    id: "import-mappings",
    name: "Data Import Column Mappings",
    tabId: "rules",
    description: "Expected formats and column structures for BNI reports",
    keywords: ["import", "mappings", "columns", "csv", "excel", "format", "palms import", "sponsor import"],
  },
  {
    id: "account-profile",
    name: "Account & Profile Details",
    tabId: "account",
    description: "Your name, email address, assigned role, and chapter affiliation",
    keywords: ["profile", "account", "user", "name", "email", "first name", "last name", "role"],
  },
  {
    id: "change-password",
    name: "Change Password",
    tabId: "account",
    description: "Update your login security password",
    keywords: ["password", "change password", "security", "credentials", "login password", "new password"],
  },
];

const SETTINGS_CATEGORIES = [
  {
    id: "chapter",
    label: "Chapter",
    fullName: "Chapter Profile",
    shortDesc: "Details, meeting schedule & PIN",
    icon: Building2,
    badge: null,
  },
  {
    id: "presentations",
    label: "Presentations",
    fullName: "Presentations & Media",
    shortDesc: "Slide limits, layouts & audio music",
    icon: Presentation,
    badge: null,
  },
  {
    id: "automation",
    label: "BNI Automation",
    fullName: "Automation & Sync",
    shortDesc: "BNI Connect & slip cutoff schedule",
    icon: Cpu,
    badge: null,
  },
  {
    id: "whatsapp",
    label: "WhatsApp",
    fullName: "WhatsApp Messaging",
    shortDesc: "Meta Cloud API & messaging",
    icon: MessageSquare,
    badge: null,
  },
  {
    id: "rules",
    label: "Scoring & Rules",
    fullName: "Scoring & Report Rules",
    shortDesc: "Score thresholds & import mappings",
    icon: Scale,
    badge: null,
  },
  {
    id: "account",
    label: "Profile",
    fullName: "My Account & Profile",
    shortDesc: "User credentials & password",
    icon: UserCheck,
    badge: null,
  },
] as const;

type TabId = (typeof SETTINGS_CATEGORIES)[number]["id"];

const QUICK_FINDER_CHIPS = [
  { label: "Public Scoreboard PIN", tabId: "chapter", query: "pin" },
  { label: "Meeting Audio / Music", tabId: "presentations", query: "audio" },
  { label: "PPT Slide Limits", tabId: "presentations", query: "ppt" },
  { label: "BNI Connect Auto-Fetch", tabId: "automation", query: "bni connect" },
  { label: "Slip Audit Cutoff", tabId: "automation", query: "cutoff" },
  { label: "WhatsApp Cloud API", tabId: "whatsapp", query: "whatsapp" },
  { label: "Change Password", tabId: "account", query: "password" },
];

function normalizeTab(param: string | null): TabId {
  if (!param) return "chapter";
  const lower = param.toLowerCase().trim();
  if (lower === "profile" || lower === "account" || lower === "user") return "account";
  if (lower === "bni-automation" || lower === "automation" || lower === "bni") return "automation";
  if (lower === "presentations" || lower === "ppt" || lower === "media" || lower === "audio") return "presentations";
  if (lower === "whatsapp" || lower === "notifications") return "whatsapp";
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
  const [searchQuery, setSearchQuery] = useState("");

  // Keep state in sync with URL search params
  useEffect(() => {
    const normalized = normalizeTab(tabParam);
    setActiveTab(normalized);
  }, [tabParam]);

  const handleTabChange = (tabId: TabId) => {
    setActiveTab(tabId);
    // Update URL shallowly
    const params = new URLSearchParams(searchParams.toString());
    params.set("tab", tabId);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  };

  // Search filter
  const searchResults = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return [];
    return ALL_SETTINGS_ITEMS.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.keywords.some((k) => k.includes(q))
    );
  }, [searchQuery]);

  const currentCategory = SETTINGS_CATEGORIES.find((c) => c.id === activeTab) || SETTINGS_CATEGORIES[0];
  const CurrentIcon = currentCategory.icon;

  return (
    <div className="space-y-6 pb-12">
      {/* Header Banner */}
      <div className="rounded-2xl border border-border/80 bg-card p-6 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="p-1.5 rounded-lg bg-primary/10 text-primary">
                <Sliders className="h-5 w-5" />
              </span>
              <h1 className="text-2xl font-bold tracking-tight text-foreground">Settings</h1>
              {selectedChapter?.name && (
                <Badge variant="outline" className="ml-2 font-normal text-xs">
                  {selectedChapter.name}
                </Badge>
              )}
            </div>
            <p className="text-sm text-muted-foreground">
              Configure chapter identity, presentation defaults, automated data fetching, and security preferences.
            </p>
          </div>

          {/* Quick Search Bar */}
          <div className="w-full md:w-80 relative">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Find a setting (e.g. PIN, audio, password)..."
                className="pl-9 pr-8 h-10 bg-background text-sm"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  aria-label="Clear search"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Quick-Jump Suggestion Chips */}
        <div className="mt-4 pt-3 border-t border-border/60 flex items-center gap-2 overflow-x-auto text-xs text-muted-foreground scrollbar-none">
          <span className="shrink-0 flex items-center gap-1 font-medium text-foreground">
            <Sparkles className="h-3 w-3 text-primary" /> Quick Jump:
          </span>
          {QUICK_FINDER_CHIPS.map((chip) => (
            <button
              key={chip.label}
              type="button"
              onClick={() => {
                handleTabChange(chip.tabId as TabId);
                setSearchQuery("");
              }}
              className={cn(
                "shrink-0 px-2.5 py-1 rounded-md border text-xs font-medium transition-colors cursor-pointer",
                activeTab === chip.tabId
                  ? "bg-primary/10 border-primary/30 text-primary"
                  : "bg-muted/30 border-border/70 hover:bg-muted text-muted-foreground hover:text-foreground"
              )}
            >
              {chip.label}
            </button>
          ))}
        </div>
      </div>

      {/* Search Results Dropdown or Banner */}
      {searchQuery.trim() && (
        <div className="rounded-xl border border-primary/20 bg-primary/5 p-4 space-y-3 animate-in fade-in-50 duration-200">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-primary flex items-center gap-1.5">
              <Search className="h-3.5 w-3.5" />
              Search Results for &ldquo;{searchQuery}&rdquo; ({searchResults.length})
            </p>
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="text-xs text-muted-foreground hover:text-foreground cursor-pointer"
            >
              Close
            </button>
          </div>

          {searchResults.length === 0 ? (
            <div className="py-4 text-center text-sm text-muted-foreground">
              No matching settings found. Try searching for &ldquo;PIN&rdquo;, &ldquo;audio&rdquo;, &ldquo;password&rdquo;, or &ldquo;BNI Connect&rdquo;.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {searchResults.map((item) => {
                const cat = SETTINGS_CATEGORIES.find((c) => c.id === item.tabId);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      handleTabChange(item.tabId as TabId);
                      setSearchQuery("");
                    }}
                    className="flex items-center justify-between p-3 rounded-lg border border-border/80 bg-card hover:border-primary/50 hover:bg-accent text-left transition-all group cursor-pointer"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-foreground group-hover:text-primary transition-colors">
                          {item.name}
                        </span>
                        <Badge variant="outline" className="text-[10px] py-0 px-1.5">
                          {cat?.fullName || item.tabId}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">{item.description}</p>
                    </div>
                    <ArrowRight className="h-4 w-4 text-muted-foreground group-hover:text-primary group-hover:translate-x-0.5 transition-all shrink-0 ml-2" />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Main Settings Navigation & Content Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Category Navigation */}
        <div className="lg:col-span-4 xl:col-span-3">
          <nav
            role="tablist"
            aria-label="Settings Categories"
            className="rounded-2xl border border-border/80 bg-card p-2 shadow-xs space-y-1"
          >
            <div className="px-3 py-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Categories
            </div>

            {SETTINGS_CATEGORIES.map((cat) => {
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
                    "w-full flex items-start gap-3 p-3 rounded-xl text-left transition-all cursor-pointer group relative",
                    isActive
                      ? "bg-primary/10 text-foreground font-medium shadow-2xs border border-primary/20"
                      : "text-muted-foreground hover:bg-accent/60 hover:text-foreground border border-transparent"
                  )}
                >
                  <div
                    className={cn(
                      "p-2 rounded-lg shrink-0 transition-colors",
                      isActive
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground group-hover:text-foreground group-hover:bg-muted/80"
                    )}
                  >
                    <Icon className="h-4 w-4" />
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between">
                      <span
                        className={cn(
                          "text-sm tracking-tight",
                          isActive ? "font-semibold text-primary" : "font-medium"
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

          {/* Quick Help Card */}
          <div className="hidden lg:block mt-4 p-4 rounded-xl border border-border/60 bg-muted/20 text-xs text-muted-foreground space-y-1.5">
            <div className="flex items-center gap-1.5 font-medium text-foreground">
              <HelpCircle className="h-3.5 w-3.5 text-primary" /> Need assistance?
            </div>
            <p>
              Settings apply immediately upon saving. Chapter-wide PPT slide changes apply to upcoming meeting slide generation.
            </p>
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
          <div className="flex items-center gap-3 pb-2 border-b border-border/60">
            <div className="p-2 rounded-lg bg-primary/10 text-primary shrink-0">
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
          {activeTab === "chapter" && (
            <div className="space-y-6 animate-in fade-in-50 duration-200">
              <ChapterInfoTab />
            </div>
          )}

          {/* Tab 2: Presentations & Media */}
          {activeTab === "presentations" && (
            <div className="space-y-6 animate-in fade-in-50 duration-200">
              <ChapterPPTDefaultsTab />
              <PptLayoutOptionCard />
              {selectedChapterId ? (
                <div className="space-y-2">
                  <div className="px-1">
                    <h3 className="text-sm font-semibold text-foreground">Meeting Audio Track</h3>
                    <p className="text-xs text-muted-foreground">
                      Upload background music for Weekly Presentation countdown timer slides.
                    </p>
                  </div>
                  <MeetingAudioCard chapterId={selectedChapterId} />
                </div>
              ) : null}
            </div>
          )}

          {/* Tab 3: BNI Automation & Sync */}
          {activeTab === "automation" && (
            <div className="space-y-6 animate-in fade-in-50 duration-200">
              <BniAutomationTab />
              <SchedulingTab />
            </div>
          )}

          {/* Tab 4: WhatsApp Messaging */}
          {activeTab === "whatsapp" && (
            <div className="space-y-6 animate-in fade-in-50 duration-200">
              <WhatsAppSettingsTab />
            </div>
          )}

          {/* Tab 5: Scoring & Rules */}
          {activeTab === "rules" && (
            <div className="space-y-6 animate-in fade-in-50 duration-200">
              <ScoringRulesTab />
              <ImportMappingsTab />
            </div>
          )}

          {/* Tab 6: My Account & Profile */}
          {activeTab === "account" && (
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
      <div className="h-24 rounded-2xl bg-muted" />
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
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
