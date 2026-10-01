"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useChapterContext } from "@/contexts/ChapterContext";
import {
  useSlideDefinitions,
  useUpdateSlide,
  useDeleteSlide,
  useCreateSlide,
  type SlideDefinition,
} from "@/hooks/useSlideDefinitions";
import {
  useChapterScoringRules,
  useUpdateChapterScoringRules,
} from "@/hooks/useScoringRules";
import {
  useRoleDefinitions,
  useUpdateRole,
  type RoleDefinition,
} from "@/hooks/useRoleDefinitions";
import {
  Award,
  Crown,
  Calculator,
  SlidersHorizontal,
  ExternalLink,
  Shield,
  Timer,
  Flame,
  TrendingUp,
  CheckCircle2,
  Sparkles,
  Pencil,
  Trash2,
  Plus,
  RotateCcw,
  Loader2,
  Save,
  Filter,
  Sliders,
  Layout,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";

interface ClubTierConfig {
  key: string;
  slideKey: string;
  label: string;
  defaultMin: number;
  defaultMax?: number | null;
  badge: string;
  desc: string;
  color: string;
}

const DEFAULT_CLUB_TIERS: ClubTierConfig[] = [
  {
    key: "silver",
    slideKey: "slide_18_silver_club",
    label: "Silver Club",
    defaultMin: 4,
    defaultMax: 5,
    badge: "4 – 5 Members",
    desc: "Multi-person grid layout with member photo, name, and company.",
    color: "text-slate-500",
  },
  {
    key: "gold",
    slideKey: "slide_18b_gold_club",
    label: "Gold Club",
    defaultMin: 6,
    defaultMax: 7,
    badge: "6 – 7 Members",
    desc: "Multi-person grid layout for 6-7 lifetime member sponsors.",
    color: "text-amber-500",
  },
  {
    key: "vilfredo",
    slideKey: "slide_19_vilfredo_club",
    label: "Vilfredo Club",
    defaultMin: 8,
    defaultMax: 11,
    badge: "8 – 11 Members",
    desc: "Named in recognition of Vilfredo Pareto (80/20 rule).",
    color: "text-primary",
  },
  {
    key: "doubleDiamond",
    slideKey: "slide_20_double_diamond_club",
    label: "Double Diamond Club",
    defaultMin: 12,
    defaultMax: 17,
    badge: "12 – 17 Members",
    desc: "Multi-person grid layout for 12+ lifetime member sponsors.",
    color: "text-blue-500",
  },
  {
    key: "tripleDiamond",
    slideKey: "slide_20a_triple_diamond_club",
    label: "Triple Diamond Club",
    defaultMin: 18,
    defaultMax: 23,
    badge: "18 – 23 Members",
    desc: "Multi-person grid layout for 18+ lifetime member sponsors.",
    color: "text-purple-500",
  },
  {
    key: "fourDiamonds",
    slideKey: "slide_20b_four_diamonds_club",
    label: "Four Diamonds Club",
    defaultMin: 24,
    defaultMax: null,
    badge: "24+ Members",
    desc: "Multi-person grid layout for 24+ lifetime member sponsors.",
    color: "text-emerald-500",
  },
];

const KNOWN_DEFAULT_SLIDE_KEYS = new Set([
  "slide_18_silver_club",
  "slide_18b_gold_club",
  "slide_19_vilfredo_club",
  "slide_20_double_diamond_club",
  "slide_20a_triple_diamond_club",
  "slide_20b_four_diamonds_club",
  "slide_46_weekly_presentation",
  "slide_66_referrals_testimonials",
  "slide_37_champions",
  "slide_21_green_smiley",
  "slide_05_title_sponsor",
  "slide_06_gold_sponsor",
  "slide_07a_silver_sponsor_a",
  "slide_07b_silver_sponsor_b",
]);

type RuleMetricType = "sponsorships" | "referrals" | "visitors" | "one_to_ones" | "tyfcb" | "attendance";

export default function SlideRulesPage() {
  const params = useParams();
  const { selectedChapterId: chapterId, selectedChapter } = useChapterContext();
  const chapterSlug = (params?.chapterSlug as string) || selectedChapter?.slug || "test-kronos";
  const [activeTab, setActiveTab] = useState("clubs");

  // Slide Definitions Hook
  const { data: slidesData } = useSlideDefinitions(chapterId);
  const updateSlide = useUpdateSlide(chapterId);
  const deleteSlide = useDeleteSlide(chapterId);
  const createSlide = useCreateSlide(chapterId);

  // Scoring Rules Hook
  const { data: scoringData } = useChapterScoringRules(chapterId);
  const updateScoring = useUpdateChapterScoringRules(chapterId || "");

  // Roles Hook
  const { data: rolesData } = useRoleDefinitions(chapterId);
  const updateRole = useUpdateRole(chapterId || "");

  // Dialog States - Edit Club / Recognition Rule
  const [editClubDialogOpen, setEditClubDialogOpen] = useState(false);
  const [editingSlideId, setEditingSlideId] = useState<string | null>(null);
  const [selectedClubTier, setSelectedClubTier] = useState<ClubTierConfig | null>(null);
  const [editClubLabel, setEditClubLabel] = useState("");
  const [editClubMetric, setEditClubMetric] = useState<RuleMetricType>("sponsorships");
  const [editClubMin, setEditClubMin] = useState(0);
  const [editClubMax, setEditClubMax] = useState<number | "">("");
  const [editClubTimeframe, setEditClubTimeframe] = useState("lifetime");
  const [editClubActiveOnly, setEditClubActiveOnly] = useState(true);
  const [editClubHighestTierOnly, setEditClubHighestTierOnly] = useState(true);
  const [editClubSuppressEmpty, setEditClubSuppressEmpty] = useState(true);
  const [editClubTemplate, setEditClubTemplate] = useState("multi_person");
  const [editClubDescription, setEditClubDescription] = useState("");
  const [editClubEnabled, setEditClubEnabled] = useState(true);
  const [isSavingClub, setIsSavingClub] = useState(false);

  // Comprehensive Add Rule Dialog
  const [addRuleDialogOpen, setAddRuleDialogOpen] = useState(false);
  const [newRuleLabel, setNewRuleLabel] = useState("");
  const [newRuleMetric, setNewRuleMetric] = useState<RuleMetricType>("referrals");
  const [newRuleThreshold, setNewRuleThreshold] = useState(10);
  const [newRuleSection, setNewRuleSection] = useState("Clubs & Recognition");
  const [newRuleTemplate, setNewRuleTemplate] = useState("multi_person");
  const [newRuleDescription, setNewRuleDescription] = useState("");
  const [newRuleEnabled, setNewRuleEnabled] = useState(true);
  const [isCreatingRule, setIsCreatingRule] = useState(false);

  // Edit Sponsor Dialog
  const [editSponsorDialogOpen, setEditSponsorDialogOpen] = useState(false);
  const [selectedRole, setSelectedRole] = useState<RoleDefinition | null>(null);
  const [editMaxPerSlide, setEditMaxPerSlide] = useState(8);
  const [editDisplayMode, setEditDisplayMode] = useState<"ROLE_TITLE" | "COMPANY_INFO" | "MEMBER_NAME">("COMPANY_INFO");
  const [isSavingSponsor, setIsSavingSponsor] = useState(false);

  // Edit Scoring Metric Dialog
  const [editMetricDialogOpen, setEditMetricDialogOpen] = useState(false);
  const [selectedMetric, setSelectedMetric] = useState<{
    metricName: string;
    maxScore: number;
    thresholds: Array<{ minValue: number; maxValue: number | null; score: number; color: string }>;
  } | null>(null);
  const [isSavingScoring, setIsSavingScoring] = useState(false);

  // Delete Confirmation Dialog
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; label: string } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Helper to find slide definition by slideKey
  const findSlide = (slideKey: string | null): SlideDefinition | undefined => {
    if (!slideKey || !slidesData?.data) return undefined;
    return slidesData.data.find((s) => s.slideKey === slideKey);
  };

  // Find custom rules added by the chapter
  const customRules = (slidesData?.data || []).filter((s) => {
    return (
      !KNOWN_DEFAULT_SLIDE_KEYS.has(s.slideKey) &&
      (s.section === "Clubs & Recognition" || s.isCustom || s.slideType === "RULES_BASED")
    );
  });

  // Toggle Standard Tier (Silver, Gold, Vilfredo, Double Diamond, etc.)
  const handleToggleTier = async (tier: ClubTierConfig) => {
    if (!chapterId) {
      toast.error("Please select a chapter first");
      return;
    }
    const slide = findSlide(tier.slideKey);
    const isCurrentlyEnabled = slide ? slide.isEnabled : false;
    const nextEnabled = !isCurrentlyEnabled;

    try {
      if (slide) {
        await updateSlide.mutateAsync({
          slideId: slide.id,
          isEnabled: nextEnabled,
        });
      } else {
        await createSlide.mutateAsync({
          slideKey: tier.slideKey,
          label: tier.label,
          slideType: "RULES_BASED",
          section: "Clubs & Recognition",
          templateKey: "multi_person",
          isEnabled: nextEnabled,
          config: {
            metric: "sponsorships",
            threshold: tier.defaultMin,
            minSponsorships: tier.defaultMin,
            maxSponsorships: tier.defaultMax ?? null,
            maxThreshold: tier.defaultMax ?? null,
            highestTierOnly: true,
            suppressWhenEmpty: true,
            description: tier.desc,
          },
        });
      }
      toast.success(`${tier.label} is now ${nextEnabled ? "included in meeting deck" : "disabled / skipped"}`);
    } catch {
      toast.error("Failed to update status");
    }
  };

  // Toggle general slide enablement
  const handleToggleSlide = async (slide: SlideDefinition) => {
    try {
      await updateSlide.mutateAsync({
        slideId: slide.id,
        isEnabled: !slide.isEnabled,
      });
      toast.success(`"${slide.label}" is now ${!slide.isEnabled ? "enabled in deck" : "disabled"}`);
    } catch {
      toast.error("Failed to update slide status");
    }
  };

  // Open Edit Club Tier Dialog (Silver, Gold, Vilfredo, Double Diamond, etc.)
  const openEditClubTier = (tier: ClubTierConfig) => {
    setSelectedClubTier(tier);
    const slide = findSlide(tier.slideKey);
    setEditingSlideId(slide?.id || null);
    setEditClubLabel(slide?.label || tier.label);
    const config = (slide?.config || {}) as Record<string, unknown>;
    setEditClubMetric((config.metric as RuleMetricType) || "sponsorships");
    setEditClubMin((config.threshold as number) ?? (config.minSponsorships as number) ?? tier.defaultMin);
    
    const savedMax = (config.maxSponsorships as number | null) ?? (config.maxThreshold as number | null) ?? tier.defaultMax;
    setEditClubMax(savedMax !== undefined && savedMax !== null ? savedMax : "");
    setEditClubTimeframe((config.timeframe as string) || "lifetime");
    setEditClubActiveOnly(config.activeOnly !== false);
    setEditClubHighestTierOnly(config.highestTierOnly !== false);
    setEditClubSuppressEmpty(config.suppressWhenEmpty !== false);
    setEditClubTemplate((slide?.templateKey as string) || "multi_person");
    setEditClubDescription((config.description as string) || tier.desc || "");
    setEditClubEnabled(slide ? slide.isEnabled : true);
    setEditClubDialogOpen(true);
  };

  // Open Edit Custom Rule Dialog
  const openEditCustomRule = (slide: SlideDefinition) => {
    setSelectedClubTier(null);
    setEditingSlideId(slide.id);
    setEditClubLabel(slide.label);
    const config = (slide.config || {}) as Record<string, unknown>;
    setEditClubMetric((config.metric as RuleMetricType) || "sponsorships");
    setEditClubMin((config.threshold as number) ?? (config.minSponsorships as number) ?? 1);
    const savedMax = (config.maxThreshold as number | null) ?? (config.maxSponsorships as number | null);
    setEditClubMax(savedMax !== undefined && savedMax !== null ? savedMax : "");
    setEditClubTimeframe((config.timeframe as string) || "lifetime");
    setEditClubActiveOnly(config.activeOnly !== false);
    setEditClubHighestTierOnly(config.highestTierOnly !== false);
    setEditClubSuppressEmpty(config.suppressWhenEmpty !== false);
    setEditClubTemplate(slide.templateKey || "multi_person");
    setEditClubDescription((config.description as string) || "");
    setEditClubEnabled(slide.isEnabled);
    setEditClubDialogOpen(true);
  };

  // Save Club Tier / Custom Rule Updates
  const handleSaveClubTier = async () => {
    if (!chapterId) {
      toast.error("Please select a chapter first");
      return;
    }
    if (!editClubLabel.trim()) {
      toast.error("Rule name cannot be empty");
      return;
    }
    const minVal = Number(editClubMin);
    if (isNaN(minVal) || minVal < 0) {
      toast.error("Minimum threshold must be 0 or greater");
      return;
    }
    if (editClubMax !== "") {
      const maxVal = Number(editClubMax);
      if (isNaN(maxVal) || maxVal < minVal) {
        toast.error("Maximum threshold cannot be less than minimum threshold");
        return;
      }
    }
    setIsSavingClub(true);
    try {
      const configData = {
        metric: editClubMetric,
        threshold: Number(editClubMin),
        minSponsorships: Number(editClubMin),
        maxThreshold: editClubMax !== "" ? Number(editClubMax) : null,
        maxSponsorships: editClubMax !== "" ? Number(editClubMax) : null,
        timeframe: editClubTimeframe,
        activeOnly: editClubActiveOnly,
        highestTierOnly: editClubHighestTierOnly,
        suppressWhenEmpty: editClubSuppressEmpty,
        description: editClubDescription,
      };

      if (editingSlideId) {
        const slide = slidesData?.data?.find((s) => s.id === editingSlideId);
        await updateSlide.mutateAsync({
          slideId: editingSlideId,
          label: editClubLabel.trim(),
          isEnabled: editClubEnabled,
          templateKey: editClubTemplate,
          config: {
            ...(slide?.config || {}),
            ...configData,
          },
        });
        toast.success(`Updated ${editClubLabel} rules successfully!`);
        setEditClubDialogOpen(false);
      } else if (selectedClubTier) {
        await createSlide.mutateAsync({
          slideKey: selectedClubTier.slideKey,
          label: editClubLabel.trim() || selectedClubTier.label,
          slideType: "RULES_BASED",
          section: "Clubs & Recognition",
          templateKey: editClubTemplate,
          isEnabled: editClubEnabled,
          config: configData,
        });
        toast.success(`Saved rules for ${editClubLabel || selectedClubTier.label}!`);
        setEditClubDialogOpen(false);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to save changes";
      toast.error(msg);
    } finally {
      setIsSavingClub(false);
    }
  };

  // Create New Rule Action
  const handleCreateRule = async () => {
    if (!newRuleLabel.trim() || !chapterId) {
      toast.error("Please enter a rule name");
      return;
    }
    if (Number(newRuleThreshold) < 0 || isNaN(Number(newRuleThreshold))) {
      toast.error("Threshold must be 0 or greater");
      return;
    }
    setIsCreatingRule(true);
    try {
      const metricLabels: Record<RuleMetricType, string> = {
        referrals: "referrals",
        visitors: "visitors",
        one_to_ones: "1-2-1 meetings",
        sponsorships: "lifetime sponsorships",
        tyfcb: "INR in TYFCB",
        attendance: "% attendance",
      };
      const autoDesc = newRuleDescription.trim() || `Qualify with at least ${newRuleThreshold} ${metricLabels[newRuleMetric]}.`;

      await createSlide.mutateAsync({
        label: newRuleLabel.trim(),
        slideType: "RULES_BASED",
        section: newRuleSection,
        templateKey: newRuleTemplate,
        isEnabled: newRuleEnabled,
        config: {
          metric: newRuleMetric,
          threshold: Number(newRuleThreshold),
          minSponsorships: newRuleMetric === "sponsorships" ? Number(newRuleThreshold) : undefined,
          description: autoDesc,
          highestTierOnly: true,
          suppressWhenEmpty: true,
        },
      });
      toast.success(`New rule "${newRuleLabel}" created and active in presentation deck!`);
      setAddRuleDialogOpen(false);
      setNewRuleLabel("");
      setNewRuleThreshold(10);
      setNewRuleDescription("");
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : "Failed to create rule";
      toast.error(errorMsg);
    } finally {
      setIsCreatingRule(false);
    }
  };

  // Delete Rule Action
  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      await deleteSlide.mutateAsync(deleteTarget.id);
      toast.success(`Rule "${deleteTarget.label}" permanently deleted`);
      setDeleteTarget(null);
      if (editClubDialogOpen && editingSlideId === deleteTarget.id) {
        setEditClubDialogOpen(false);
      }
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : "Failed to delete rule";
      toast.error(errorMsg);
    } finally {
      setIsDeleting(false);
    }
  };

  // Open Edit Sponsor Dialog
  const openEditSponsor = (roleSlug: string) => {
    const role = rolesData?.data?.find((r) => r.slug === roleSlug);
    if (role) {
      setSelectedRole(role);
      setEditMaxPerSlide(role.maxPerSlide ?? 8);
      setEditDisplayMode((role.displayMode as "ROLE_TITLE" | "COMPANY_INFO" | "MEMBER_NAME") || "COMPANY_INFO");
      setEditSponsorDialogOpen(true);
    } else {
      toast.info(`Configuring role: ${roleSlug}`);
    }
  };

  // Save Sponsor Role Updates
  const handleSaveSponsorRole = async () => {
    if (!selectedRole || !chapterId) return;
    setIsSavingSponsor(true);
    try {
      await updateRole.mutateAsync({
        roleId: selectedRole.id,
        maxPerSlide: Number(editMaxPerSlide),
        displayMode: editDisplayMode,
      });
      toast.success("Sponsor rules updated successfully");
      setEditSponsorDialogOpen(false);
    } catch {
      toast.error("Failed to update sponsor rule");
    } finally {
      setIsSavingSponsor(false);
    }
  };

  // Open Edit Scoring Metric Dialog
  const openEditMetric = (metricName: string) => {
    const rules = scoringData?.data?.rules || [];
    const found = rules.find((r) => r.metricName === metricName);
    if (found) {
      setSelectedMetric({
        metricName: found.metricName,
        maxScore: found.maxScore,
        thresholds: [...found.thresholds],
      });
      setEditMetricDialogOpen(true);
    }
  };

  // Save Scoring Metric Updates
  const handleSaveMetric = async () => {
    if (!selectedMetric || !chapterId || !scoringData?.data?.rules) return;
    setIsSavingScoring(true);
    try {
      const updatedRules = scoringData.data.rules.map((r) =>
        r.metricName === selectedMetric.metricName
          ? {
              ...r,
              maxScore: selectedMetric.maxScore,
              thresholds: selectedMetric.thresholds,
            }
          : r
      );
      await updateScoring.mutateAsync({
        rules: updatedRules,
        totalScoreThresholds: scoringData.data.totalScoreThresholds,
      });
      toast.success("Scoring thresholds updated successfully");
      setEditMetricDialogOpen(false);
    } catch {
      toast.error("Failed to update scoring thresholds");
    } finally {
      setIsSavingScoring(false);
    }
  };

  // Reset Scoring to Defaults
  const handleResetScoring = async () => {
    if (!chapterId) return;
    try {
      await updateScoring.mutateAsync({ resetToGlobal: true });
      toast.success("Scoring rules reset to platform defaults");
    } catch {
      toast.error("Failed to reset scoring rules");
    }
  };

  // Helper labels for metrics
  const getMetricBadgeText = (metric: string, min: number, max?: number | null) => {
    if (max) {
      return `${min} – ${max} ${metric === "sponsorships" ? "Members" : metric}`;
    }
    switch (metric) {
      case "referrals": return `≥ ${min} Referrals`;
      case "visitors": return `≥ ${min} Visitors`;
      case "one_to_ones": return `≥ ${min} 1-2-1s`;
      case "tyfcb": return `≥ ₹${min} L TYFCB`;
      case "attendance": return `≥ ${min}% Attendance`;
      default: return `≥ ${min} Members`;
    }
  };

  return (
    <div className="space-y-6 pb-16">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-border pb-5">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
              Slide &amp; Meeting Rules
            </h1>
            <Badge variant="outline" className="text-xs bg-primary/10 text-primary border-primary/20">
              Interactive Rule Engine
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Change qualification thresholds, edit rules, toggle slides in the meeting deck, or customize presentation logic.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="default"
            size="sm"
            onClick={() => {
              setNewRuleSection("Clubs & Recognition");
              setAddRuleDialogOpen(true);
            }}
            className="flex items-center gap-1.5 shadow-sm"
          >
            <Plus className="h-4 w-4" />
            Add New Rule
          </Button>
          <Button variant="outline" size="sm" asChild>
            <Link href={`/${chapterSlug}/slide-manager`} className="flex items-center gap-1.5">
              <SlidersHorizontal className="h-4 w-4" />
              Slide Manager
            </Link>
          </Button>
          <Button variant="outline" size="sm" asChild>
            <Link href={`/${chapterSlug}/roles`} className="flex items-center gap-1.5">
              <Shield className="h-4 w-4" />
              Roles &amp; Logins
            </Link>
          </Button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
        <TabsList className="grid grid-cols-2 sm:grid-cols-4 w-full max-w-2xl h-auto p-1 bg-muted/60">
          <TabsTrigger value="clubs" className="flex items-center gap-2 py-2 font-medium">
            <Award className="h-4 w-4" />
            <span>Club Recognition</span>
          </TabsTrigger>
          <TabsTrigger value="sponsors" className="flex items-center gap-2 py-2 font-medium">
            <Crown className="h-4 w-4" />
            <span>Meeting Sponsors</span>
          </TabsTrigger>
          <TabsTrigger value="automation" className="flex items-center gap-2 py-2 font-medium">
            <Calculator className="h-4 w-4" />
            <span>Auto Rules</span>
          </TabsTrigger>
          <TabsTrigger value="scoring" className="flex items-center gap-2 py-2 font-medium">
            <TrendingUp className="h-4 w-4" />
            <span>Scoring (100 pts)</span>
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: CLUB RECOGNITION (SILVER, GOLD, VILFREDO, DOUBLE DIAMOND, ETC.) */}
        <TabsContent value="clubs" className="space-y-6">
          {/* Main Standard Club Tiers */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold uppercase tracking-wider text-foreground flex items-center gap-2">
                  <Award className="h-4 w-4 text-primary" />
                  Standard BNI Club Recognition Tiers
                </h3>
                <p className="text-xs text-muted-foreground">
                  Adjust qualification rules, member thresholds, or toggle slide presence in your weekly meeting deck.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {DEFAULT_CLUB_TIERS.map((tier) => {
                const slide = findSlide(tier.slideKey);
                const config = (slide?.config || {}) as Record<string, unknown>;
                const customMin = (config.threshold as number) ?? (config.minSponsorships as number);
                const effectiveMin = customMin ?? tier.defaultMin;
                const customMax = (config.maxThreshold as number | null) ?? (config.maxSponsorships as number | null);
                const effectiveMax = customMax !== undefined ? customMax : tier.defaultMax;
                const isEnabled = slide ? slide.isEnabled : false;

                return (
                  <Card
                    key={tier.key}
                    className={`border-border shadow-sm transition-all duration-200 hover:border-primary/40 ${
                      isEnabled ? "border-primary/40 bg-card" : "opacity-85 bg-muted/20"
                    }`}
                  >
                    <CardHeader className="pb-2.5">
                      <div className="flex items-center justify-between">
                        <Badge variant="outline" className="text-xs font-semibold px-2.5 py-0.5">
                          {effectiveMax ? `${effectiveMin} – ${effectiveMax} Members` : `≥ ${effectiveMin} Members`}
                        </Badge>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-medium text-muted-foreground">Deck:</span>
                          <Switch
                            checked={isEnabled}
                            onCheckedChange={() => handleToggleTier(tier)}
                            title={isEnabled ? "Active in Meeting Deck" : "Disabled / Skipped in Deck"}
                          />
                        </div>
                      </div>

                      <CardTitle className="text-lg mt-2 flex items-center gap-2">
                        <Award className={`h-5 w-5 ${tier.color}`} />
                        {slide?.label || tier.label}
                      </CardTitle>
                      <CardDescription className="text-xs">
                        <code className="font-mono text-muted-foreground">{tier.slideKey}</code>
                      </CardDescription>
                    </CardHeader>

                    <CardContent className="text-sm space-y-3">
                      <div className="text-xs text-muted-foreground space-y-1.5">
                        <p>• <strong>Criteria Rule:</strong> {effectiveMax ? (
                          <>Qualify between <strong className="text-foreground">{effectiveMin} to {effectiveMax}</strong> lifetime member sponsorships.</>
                        ) : (
                          <>Minimum <strong className="text-foreground">{effectiveMin}</strong> lifetime member sponsorships.</>
                        )}</p>
                        <p>• <strong>Deck Status:</strong> {isEnabled ? (
                          <span className="text-emerald-500 font-semibold inline-flex items-center gap-1">
                            <CheckCircle2 className="h-3.5 w-3.5" /> Included in Friday meeting deck
                          </span>
                        ) : (
                          <span className="text-amber-500 font-medium inline-flex items-center gap-1">
                            <span className="w-2 h-2 rounded-full bg-amber-500" /> Skipped in deck (Toggle switch to activate)
                          </span>
                        )}</p>
                        <p className="text-xs text-muted-foreground/80">{tier.desc}</p>
                      </div>

                      {/* Direct Edit Button */}
                      <div className="pt-2 border-t border-border">
                        <Button
                          variant="outline"
                          size="sm"
                          className="w-full text-xs font-medium flex items-center justify-center gap-1.5 hover:border-primary/50"
                          onClick={() => openEditClubTier(tier)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Edit Rules &amp; Thresholds
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </div>

          {/* Custom Rules Section */}
          <div className="space-y-3 pt-4 border-t border-border">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-primary" />
                  Custom Chapter Recognition Rules ({customRules.length})
                </h3>
                <p className="text-xs text-muted-foreground">
                  Additional recognition milestones created for this chapter.
                </p>
              </div>

              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setNewRuleSection("Clubs & Recognition");
                  setAddRuleDialogOpen(true);
                }}
                className="text-xs flex items-center gap-1.5"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Recognition Rule
              </Button>
            </div>

            {customRules.length === 0 ? (
              <div className="rounded-xl border-2 border-dashed border-border p-6 text-center bg-muted/10 hover:bg-muted/20 transition-colors">
                <div className="mx-auto w-10 h-10 rounded-full bg-primary/10 text-primary flex items-center justify-center mb-2.5">
                  <Award className="h-5 w-5" />
                </div>
                <h4 className="text-sm font-semibold text-foreground">No Additional Custom Rules</h4>
                <p className="text-xs text-muted-foreground max-w-md mx-auto mt-1 mb-3">
                  Want to recognize 10+ Referrals, 5+ Visitors, or special awards? Click below to add a custom rule.
                </p>
                <Button
                  size="sm"
                  onClick={() => {
                    setNewRuleSection("Clubs & Recognition");
                    setAddRuleDialogOpen(true);
                  }}
                  className="text-xs flex items-center gap-1.5 mx-auto"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Custom Rule
                </Button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {customRules.map((slide) => {
                  const config = (slide.config || {}) as Record<string, unknown>;
                  const metric = (config.metric as string) || "sponsorships";
                  const min = (config.threshold as number) ?? (config.minSponsorships as number) ?? 1;
                  const max = (config.maxThreshold as number | null) ?? (config.maxSponsorships as number | null);
                  const desc = (config.description as string) || `Minimum ${min} ${metric.replace(/_/g, " ")}.`;

                  return (
                    <Card
                      key={slide.id}
                      className={`border-border border-l-4 border-l-primary shadow-sm transition-all duration-200 ${
                        !slide.isEnabled ? "opacity-75 bg-muted/20" : ""
                      }`}
                    >
                      <CardHeader className="pb-3">
                        <div className="flex items-center justify-between">
                          <Badge variant="outline" className="text-xs bg-primary/10 text-primary border-primary/30">
                            {getMetricBadgeText(metric, min, max)}
                          </Badge>
                          <div className="flex items-center gap-2">
                            <span className="text-xs text-muted-foreground">Deck:</span>
                            <Switch
                              checked={slide.isEnabled}
                              onCheckedChange={() => handleToggleSlide(slide)}
                              title={slide.isEnabled ? "Slide Enabled in Deck" : "Slide Disabled in Deck"}
                            />
                          </div>
                        </div>

                        <CardTitle className="text-lg mt-2 flex items-center gap-2">
                          <Award className="h-5 w-5 text-primary" />
                          {slide.label}
                        </CardTitle>
                        <CardDescription className="text-xs flex items-center justify-between">
                          <code className="font-mono text-muted-foreground">{slide.slideKey}</code>
                          <Badge variant="secondary" className="text-[10px]">Custom Rule</Badge>
                        </CardDescription>
                      </CardHeader>

                      <CardContent className="text-sm space-y-3">
                        <div className="text-xs text-muted-foreground space-y-1">
                          <p>• <strong>Criteria:</strong> {desc}</p>
                          <p>• <strong>Section:</strong> {slide.section}</p>
                          <p>• <strong>Status:</strong> {slide.isEnabled ? (
                            <span className="text-emerald-500 font-medium">Active in meeting deck</span>
                          ) : (
                            <span className="text-muted-foreground font-medium">Disabled / Skipped</span>
                          )}</p>
                        </div>

                        {/* Action Buttons: Edit and Delete */}
                        <div className="pt-2 flex items-center gap-2 border-t border-border">
                          <Button
                            variant="outline"
                            size="sm"
                            className="flex-1 text-xs flex items-center justify-center gap-1.5"
                            onClick={() => openEditCustomRule(slide)}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Edit Rule
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            className="text-xs text-destructive hover:bg-destructive/10 hover:text-destructive flex items-center justify-center gap-1.5 px-3"
                            onClick={() => setDeleteTarget({ id: slide.id, label: slide.label })}
                            title="Delete this custom rule"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Delete
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        </TabsContent>

        {/* TAB 2: MEETING SPONSORS */}
        <TabsContent value="sponsors" className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {/* Gold Sponsor Card */}
            <Card className="border-border shadow-sm border-t-4 border-t-amber-500">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <Badge className="bg-amber-500 text-white hover:bg-amber-600">Gold Sponsor</Badge>
                  <Button
                    variant="outline"
                    size="sm"
                    className="text-xs flex items-center gap-1"
                    onClick={() => openEditSponsor("gold-sponsor")}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Edit Rules
                  </Button>
                </div>
                <CardTitle className="text-lg mt-2">Gold Sponsor Deck Rules</CardTitle>
                <CardDescription>Grid Card Layout &bull; 2 Meeting Appearances</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <div className="space-y-1.5 border-b border-border pb-3 text-xs">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Announcements:</span>
                    <code className="font-mono">slide_06_gold_sponsor (Order 6)</code>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Closing Repeat:</span>
                    <code className="font-mono">slide_39_gold_sponsor_2 (Order 35.5)</code>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Video Slide:</span>
                    <code className="font-mono">slide_40_gold_sponsor_video (Order 35.6)</code>
                  </div>
                </div>
                <div className="space-y-1 text-muted-foreground text-xs">
                  <p>• <strong>Max Per Slide:</strong> 8 sponsors (Adjust capacity via Edit Rules).</p>
                  <p>• <strong>Subtitle Mode:</strong> <code className="text-foreground">COMPANY_INFO</code></p>
                  <div className="pt-2">
                    <Button variant="outline" size="sm" className="w-full text-xs" asChild>
                      <Link href={`/${chapterSlug}/roles`}>
                        Manage Sponsor Assignments &rarr;
                      </Link>
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Silver Sponsor A-F Card */}
            <Card className="border-border shadow-sm border-t-4 border-t-slate-400">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <Badge variant="outline" className="bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200">
                    Silver Sponsors A – F
                  </Badge>
                  <Button
                    variant="outline"
                    size="sm"
                    className="text-xs flex items-center gap-1"
                    onClick={() => openEditSponsor("silver-sponsor-a")}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Edit Rules
                  </Button>
                </div>
                <CardTitle className="text-lg mt-2">Individual Presenter Cards</CardTitle>
                <CardDescription>1 Sponsor Per Slide &bull; Dedicated Video Paired</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <div className="space-y-1.5 border-b border-border pb-3 text-xs">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Slots A &amp; B:</span>
                    <code className="font-mono">slide_07a &amp; slide_07b</code>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Slots C – F:</span>
                    <code className="font-mono">slide_07c .. slide_07f</code>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Videos:</span>
                    <code className="font-mono">slide_07a_video .. 07f_video</code>
                  </div>
                </div>
                <div className="space-y-1 text-muted-foreground text-xs">
                  <p>• <strong>Max Per Slide:</strong> 1 sponsor per slide.</p>
                  <p>• <strong>Template:</strong> <code className="text-foreground">presenter_card</code></p>
                  <div className="pt-2">
                    <Button variant="outline" size="sm" className="w-full text-xs" asChild>
                      <Link href={`/${chapterSlug}/roles`}>
                        Assign Silver Sponsors &rarr;
                      </Link>
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Title Sponsor Card */}
            <Card className="border-border shadow-sm border-t-4 border-t-primary">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <Badge variant="default">Title Sponsor</Badge>
                  <Button
                    variant="outline"
                    size="sm"
                    className="text-xs flex items-center gap-1"
                    onClick={() => openEditSponsor("title-sponsor")}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Edit Rules
                  </Button>
                </div>
                <CardTitle className="text-lg mt-2">Title Sponsor Rules</CardTitle>
                <CardDescription>Solo Feature &bull; 2 Appearances + Video</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <div className="space-y-1.5 border-b border-border pb-3 text-xs">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Opening Feature:</span>
                    <code className="font-mono">slide_05_title_sponsor</code>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Closing Feature:</span>
                    <code className="font-mono">slide_25_title_sponsor_2</code>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Video:</span>
                    <code className="font-mono">slide_05b_video</code>
                  </div>
                </div>
                <div className="space-y-1 text-muted-foreground text-xs">
                  <p>• <strong>Template:</strong> <code className="text-foreground">single_person</code></p>
                  <p>• <strong>Display Mode:</strong> <code className="text-foreground">COMPANY_INFO</code></p>
                  <div className="pt-2">
                    <Button variant="outline" size="sm" className="w-full text-xs" asChild>
                      <Link href={`/${chapterSlug}/roles`}>
                        Assign Title Sponsor &rarr;
                      </Link>
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* TAB 3: AUTOMATED PRESENTATION RULES */}
        <TabsContent value="automation" className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Weekly Presentation */}
            <Card className="border-border shadow-sm">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-primary font-semibold text-sm">
                    <Timer className="h-4 w-4" />
                    <span>slide_46_weekly_presentation</span>
                  </div>
                  {findSlide("slide_46_weekly_presentation") && (
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground">Deck Status:</span>
                      <Switch
                        checked={findSlide("slide_46_weekly_presentation")?.isEnabled}
                        onCheckedChange={() => handleToggleSlide(findSlide("slide_46_weekly_presentation")!)}
                      />
                    </div>
                  )}
                </div>
                <CardTitle className="text-lg mt-1">Weekly Speaking Presentations (30s)</CardTitle>
              </CardHeader>
              <CardContent className="text-sm space-y-2 text-muted-foreground">
                <p>• <strong>Seating Order:</strong> Sourced dynamically from your chapter&apos;s published Seating.</p>
                <p>• <strong>Photo Ring Colors:</strong> Border on member photo is driven by previous month&apos;s score:
                  <span className="inline-flex items-center gap-1.5 ml-2 font-medium text-xs">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#4caf50]"></span> Green
                    <span className="w-2.5 h-2.5 rounded-full bg-[#ff9800] ml-1"></span> Amber
                    <span className="w-2.5 h-2.5 rounded-full bg-[#f44336] ml-1"></span> Red
                    <span className="w-2.5 h-2.5 rounded-full bg-[#bfbfbf] ml-1"></span> Grey
                  </span>
                </p>
                <p>• <strong>Power Slots Interleaving:</strong> Chapter power slots (<code className="text-xs font-mono">slide_46a</code>) are evenly spliced across member cards.</p>
                <p>• <strong>Next Presenter:</strong> Automatically chains to the next speaker.</p>
              </CardContent>
            </Card>

            {/* Referrals & Testimonials */}
            <Card className="border-border shadow-sm">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-primary font-semibold text-sm">
                    <Flame className="h-4 w-4" />
                    <span>slide_66_referrals_testimonials</span>
                  </div>
                  {findSlide("slide_66_referrals_testimonials") && (
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground">Deck Status:</span>
                      <Switch
                        checked={findSlide("slide_66_referrals_testimonials")?.isEnabled}
                        onCheckedChange={() => handleToggleSlide(findSlide("slide_66_referrals_testimonials")!)}
                      />
                    </div>
                  )}
                </div>
                <CardTitle className="text-lg mt-1">Referrals &amp; Testimonials (15s)</CardTitle>
              </CardHeader>
              <CardContent className="text-sm space-y-2 text-muted-foreground">
                <p>• <strong>Timer:</strong> 15-second speaking card with member photo, company, and category.</p>
                <p>• <strong>Live Slip Counts:</strong> Displays real-time slip transaction counts for Referrals Given, 1-2-1s, and CEUs from your latest slips audit.</p>
                <p>• <strong>Fastest Finger First (FFF):</strong> Active FFF member cards are evenly interleaved throughout the sequence.</p>
              </CardContent>
            </Card>

            {/* Champions of the Month */}
            <Card className="border-border shadow-sm">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-amber-600 font-semibold text-sm">
                    <Award className="h-4 w-4" />
                    <span>slide_37_champions</span>
                  </div>
                  {findSlide("slide_37_champions") && (
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground">Deck Status:</span>
                      <Switch
                        checked={findSlide("slide_37_champions")?.isEnabled}
                        onCheckedChange={() => handleToggleSlide(findSlide("slide_37_champions")!)}
                      />
                    </div>
                  )}
                </div>
                <CardTitle className="text-lg mt-1">Champions of the Month</CardTitle>
              </CardHeader>
              <CardContent className="text-sm space-y-2 text-muted-foreground">
                <p>• <strong>Source:</strong> Previous calendar month PALMS report for ACTIVE members.</p>
                <p>• <strong>4 Categories:</strong> Most Referrals, Most 1-2-1s, Most Visitors, and Most TYFCB.</p>
                <p>• <strong>Ties:</strong> Joined automatically with &quot; &amp; &quot;. Any category where top value is 0 is automatically omitted.</p>
              </CardContent>
            </Card>

            {/* Green Smiley & Birthdays */}
            <Card className="border-border shadow-sm">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-emerald-600 font-semibold text-sm">
                    <CheckCircle2 className="h-4 w-4" />
                    <span>slide_21_green_smiley</span>
                  </div>
                  {findSlide("slide_21_green_smiley") && (
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground">Deck Status:</span>
                      <Switch
                        checked={findSlide("slide_21_green_smiley")?.isEnabled}
                        onCheckedChange={() => handleToggleSlide(findSlide("slide_21_green_smiley")!)}
                      />
                    </div>
                  )}
                </div>
                <CardTitle className="text-lg mt-1">Green Smiley &amp; Birthdays</CardTitle>
              </CardHeader>
              <CardContent className="text-sm space-y-2 text-muted-foreground">
                <p>• <strong>Green Smiley Members:</strong> Automatically qualifies members who maintained a <strong>GREEN score for 3 consecutive months</strong>.</p>
                <p>• <strong>Upcoming Birthdays:</strong> Evaluates members whose birthdays fall between the meeting day and the next chapter meeting date.</p>
                <p>• <strong>Weekly Activity Stats:</strong> Tallies 1-2-1s, Referrals, TYFCB (INR), and Visitors.</p>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* TAB 4: SCORING RULES */}
        <TabsContent value="scoring" className="space-y-6">
          <Card className="border-border shadow-sm">
            <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <CardTitle className="text-xl">Traffic Lights 100-Point Matrix</CardTitle>
                <CardDescription>
                  Click <strong>Edit Thresholds</strong> next to any metric to adjust point tiers, delete tier levels, or add new thresholds.
                </CardDescription>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleResetScoring}
                  className="flex items-center gap-1.5"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset to Defaults
                </Button>
                <Button variant="default" size="sm" asChild>
                  <Link href={`/${chapterSlug}/scoring-system`} className="flex items-center gap-1.5">
                    Live Scoring System
                    <ExternalLink className="h-3.5 w-3.5" />
                  </Link>
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left border-collapse">
                  <thead>
                    <tr className="border-b border-border bg-muted/40 text-xs font-semibold uppercase text-muted-foreground">
                      <th className="py-2.5 px-3">Metric</th>
                      <th className="py-2.5 px-3">Max Score</th>
                      <th className="py-2.5 px-3">Evaluation Period</th>
                      <th className="py-2.5 px-3">Top Green Threshold</th>
                      <th className="py-2.5 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {(scoringData?.data?.rules || [
                      { metricName: "attendance", maxScore: 10, measurementPeriod: "weekly", thresholds: [{ minValue: 96, score: 10, color: "#4caf50" }] },
                      { metricName: "one_to_one", maxScore: 20, measurementPeriod: "weekly", thresholds: [{ minValue: 1.0, score: 20, color: "#4caf50" }] },
                      { metricName: "ceu", maxScore: 10, measurementPeriod: "weekly", thresholds: [{ minValue: 0.5, score: 10, color: "#4caf50" }] },
                      { metricName: "referral", maxScore: 25, measurementPeriod: "weekly", thresholds: [{ minValue: 1.25, score: 25, color: "#4caf50" }] },
                      { metricName: "tyfcb", maxScore: 5, measurementPeriod: "rolling_6_months", thresholds: [{ minValue: 30, score: 5, color: "#4caf50" }] },
                      { metricName: "visitor", maxScore: 25, measurementPeriod: "rolling_6_months", thresholds: [{ minValue: 5, score: 25, color: "#4caf50" }] },
                      { metricName: "sponsor", maxScore: 5, measurementPeriod: "rolling_6_months", thresholds: [{ minValue: 1, score: 5, color: "#4caf50" }] },
                    ]).map((r) => (
                      <tr key={r.metricName} className="hover:bg-muted/20">
                        <td className="py-2.5 px-3 font-medium capitalize text-foreground">
                          {r.metricName.replace(/_/g, " ")}
                        </td>
                        <td className="py-2.5 px-3">{r.maxScore} pts</td>
                        <td className="py-2.5 px-3 text-muted-foreground capitalize">
                          {r.measurementPeriod.replace(/_/g, " ")}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-emerald-600 dark:text-emerald-400">
                          &ge; {r.thresholds[0]?.minValue ?? 0}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => openEditMetric(r.metricName)}
                            className="h-8 px-2.5 text-xs flex items-center gap-1.5 ml-auto"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Edit Thresholds
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Status Band */}
              <div className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-lg bg-[#4caf50]/10 border border-[#4caf50]/30 text-center">
                  <div className="text-xs font-semibold text-[#4caf50] uppercase">Green</div>
                  <div className="text-lg font-bold text-[#4caf50]">&ge; 70 pts</div>
                </div>
                <div className="p-3 rounded-lg bg-[#ff9800]/10 border border-[#ff9800]/30 text-center">
                  <div className="text-xs font-semibold text-[#ff9800] uppercase">Amber</div>
                  <div className="text-lg font-bold text-[#ff9800]">50 – 69 pts</div>
                </div>
                <div className="p-3 rounded-lg bg-[#f44336]/10 border border-[#f44336]/30 text-center">
                  <div className="text-xs font-semibold text-[#f44336] uppercase">Red</div>
                  <div className="text-lg font-bold text-[#f44336]">30 – 49 pts</div>
                </div>
                <div className="p-3 rounded-lg bg-[#9e9e9e]/10 border border-[#9e9e9e]/30 text-center">
                  <div className="text-xs font-semibold text-[#9e9e9e] uppercase">Grey</div>
                  <div className="text-lg font-bold text-[#9e9e9e]">&lt; 30 pts</div>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* DIALOG 1: EDIT RECOGNITION RULE & THRESHOLD */}
      <Dialog open={editClubDialogOpen} onOpenChange={setEditClubDialogOpen}>
        <DialogContent className="sm:max-w-[580px] max-h-[90vh] flex flex-col p-0 overflow-hidden">
          <DialogHeader className="p-6 pb-4 border-b border-border">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
                <Pencil className="h-4 w-4" />
              </div>
              <div>
                <DialogTitle className="text-lg">
                  Edit {selectedClubTier ? selectedClubTier.label : editClubLabel} Rule
                </DialogTitle>
                <DialogDescription className="text-xs">
                  Configure evaluation rules, criteria metrics, thresholds, and deck presentation behavior.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto p-6 space-y-5">
            {/* Live Formula Preview Card */}
            <div className="rounded-lg bg-primary/5 border border-primary/20 p-3.5 flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold tracking-wide uppercase text-primary">
                  Active Rule Formula Preview
                </span>
                <Badge variant="outline" className="text-[10px] bg-background">
                  {editClubMax !== "" ? `${editClubMin} – ${editClubMax} Range` : `≥ ${editClubMin} Threshold`}
                </Badge>
              </div>
              <p className="text-xs text-foreground/90 font-medium">
                {editClubActiveOnly ? "Active members " : "All members "}
                with{" "}
                <span className="text-primary font-semibold">
                  {editClubMax !== "" ? `${editClubMin} to ${editClubMax}` : `at least ${editClubMin}`}
                </span>{" "}
                {editClubMetric === "sponsorships" && "lifetime member sponsorships"}
                {editClubMetric === "referrals" && "referrals given"}
                {editClubMetric === "visitors" && "visitors hosted"}
                {editClubMetric === "one_to_ones" && "1-2-1 meetings"}
                {editClubMetric === "attendance" && "% attendance"}
                {editClubMetric === "tyfcb" && "Lakhs TYFCB"}
                {" "}({editClubTimeframe === "lifetime" ? "Lifetime" : editClubTimeframe === "rolling_12" ? "Last 12 Months" : editClubTimeframe === "term" ? "Current Term" : "Monthly"}) qualify for{" "}
                <span className="font-semibold text-foreground">{editClubLabel || "this slide"}</span>.
              </p>
            </div>

            {/* Section A: Rule Condition & Metrics */}
            <div className="space-y-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                <Filter className="h-3.5 w-3.5 text-primary" />
                <span>1. Rule Qualification Criteria</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="club-metric" className="text-xs">Evaluation Metric</Label>
                  <Select value={editClubMetric} onValueChange={(val) => setEditClubMetric(val as RuleMetricType)}>
                    <SelectTrigger id="club-metric">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="sponsorships">Lifetime Sponsorships (BNI Standard)</SelectItem>
                      <SelectItem value="referrals">Referrals Given</SelectItem>
                      <SelectItem value="visitors">Visitors Hosted</SelectItem>
                      <SelectItem value="one_to_ones">1-2-1 Meetings</SelectItem>
                      <SelectItem value="attendance">Attendance Percentage</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="club-timeframe" className="text-xs">Evaluation Timeframe</Label>
                  <Select value={editClubTimeframe} onValueChange={setEditClubTimeframe}>
                    <SelectTrigger id="club-timeframe">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="lifetime">All Time (Lifetime Cumulative)</SelectItem>
                      <SelectItem value="rolling_12">Rolling 12 Months</SelectItem>
                      <SelectItem value="term">Current Term (6-Month Leadership)</SelectItem>
                      <SelectItem value="month">Current Month Only</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 p-3 rounded-lg bg-muted/40 border border-border">
                <div className="space-y-1">
                  <Label htmlFor="club-min" className="text-xs font-medium">Minimum Threshold (Required)</Label>
                  <Input
                    id="club-min"
                    type="number"
                    min={1}
                    value={editClubMin}
                    onChange={(e) => setEditClubMin(Number(e.target.value))}
                  />
                  <p className="text-[10px] text-muted-foreground">e.g. 4 for Silver, 8 for Vilfredo, 12 for Double Diamond</p>
                </div>

                <div className="space-y-1">
                  <Label htmlFor="club-max" className="text-xs font-medium">Maximum Threshold (Optional)</Label>
                  <Input
                    id="club-max"
                    type="number"
                    min={Number(editClubMin)}
                    placeholder="No upper limit"
                    value={editClubMax}
                    onChange={(e) => setEditClubMax(e.target.value === "" ? "" : Number(e.target.value))}
                  />
                  <p className="text-[10px] text-muted-foreground">e.g. 5 for Silver (4–5 bracket) to advance to Gold</p>
                </div>
              </div>
            </div>

            {/* Section B: Rule Automation & Membership Filters */}
            <div className="space-y-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                <Sliders className="h-3.5 w-3.5 text-primary" />
                <span>2. Rule Automation &amp; Logic</span>
              </div>

              <div className="space-y-2.5 p-3 rounded-lg bg-muted/40 border border-border text-xs">
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label className="text-xs font-medium cursor-pointer" htmlFor="switch-active-only">
                      Active Members Only
                    </Label>
                    <p className="text-[11px] text-muted-foreground">
                      Only count chapter members in good standing (excludes dropped/alumni)
                    </p>
                  </div>
                  <Switch
                    id="switch-active-only"
                    checked={editClubActiveOnly}
                    onCheckedChange={setEditClubActiveOnly}
                  />
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-border">
                  <div className="space-y-0.5">
                    <Label className="text-xs font-medium cursor-pointer" htmlFor="switch-highest-tier">
                      Highest Qualifying Tier Only
                    </Label>
                    <p className="text-[11px] text-muted-foreground">
                      Members show only on their highest tier (prevents duplicates on lower slides)
                    </p>
                  </div>
                  <Switch
                    id="switch-highest-tier"
                    checked={editClubHighestTierOnly}
                    onCheckedChange={setEditClubHighestTierOnly}
                  />
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-border">
                  <div className="space-y-0.5">
                    <Label className="text-xs font-medium cursor-pointer" htmlFor="switch-suppress-empty">
                      Suppress Slide When Empty
                    </Label>
                    <p className="text-[11px] text-muted-foreground">
                      Automatically skip this slide from Friday&apos;s presentation deck if 0 members qualify
                    </p>
                  </div>
                  <Switch
                    id="switch-suppress-empty"
                    checked={editClubSuppressEmpty}
                    onCheckedChange={setEditClubSuppressEmpty}
                  />
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-border">
                  <div className="space-y-0.5">
                    <Label className="text-xs font-medium cursor-pointer" htmlFor="switch-deck-enabled">
                      Include Slide in Meeting Deck
                    </Label>
                    <p className="text-[11px] text-muted-foreground">
                      Master toggle to activate or deactivate this slide in the presentation
                    </p>
                  </div>
                  <Switch
                    id="switch-deck-enabled"
                    checked={editClubEnabled}
                    onCheckedChange={setEditClubEnabled}
                  />
                </div>
              </div>
            </div>

            {/* Section C: Slide Presentation Details */}
            <div className="space-y-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                <Layout className="h-3.5 w-3.5 text-primary" />
                <span>3. Slide Display &amp; Description</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2 space-y-1.5">
                  <Label htmlFor="club-label" className="text-xs">Slide Display Title</Label>
                  <Input
                    id="club-label"
                    value={editClubLabel}
                    onChange={(e) => setEditClubLabel(e.target.value)}
                    placeholder="e.g. Silver Club Members"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="club-template" className="text-xs">Slide Layout</Label>
                  <Select value={editClubTemplate} onValueChange={setEditClubTemplate}>
                    <SelectTrigger id="club-template">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="multi_person">Multi-Person Grid</SelectItem>
                      <SelectItem value="single_person">Solo Spotlight</SelectItem>
                      <SelectItem value="stats">Summary Card</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="club-description" className="text-xs">Slide Criteria Note / Subtitle</Label>
                <Input
                  id="club-description"
                  value={editClubDescription}
                  onChange={(e) => setEditClubDescription(e.target.value)}
                  placeholder="e.g. Criteria: 4 to 5 lifetime member sponsorships."
                />
                <p className="text-[11px] text-muted-foreground">
                  This explanation is displayed on the presentation slide directly beneath the title.
                </p>
              </div>
            </div>
          </div>

          <DialogFooter className="p-4 px-6 border-t border-border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 bg-muted/20">
            {editingSlideId && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-destructive hover:bg-destructive/10 hover:text-destructive flex items-center gap-1.5 text-xs"
                onClick={() => {
                  setDeleteTarget({ id: editingSlideId, label: editClubLabel });
                }}
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete Rule
              </Button>
            )}
            <div className="flex items-center gap-2 ml-auto">
              <Button variant="outline" size="sm" onClick={() => setEditClubDialogOpen(false)} disabled={isSavingClub}>
                Cancel
              </Button>
              <Button size="sm" onClick={handleSaveClubTier} disabled={isSavingClub} className="flex items-center gap-1.5">
                {isSavingClub ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                Save Changes
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* DIALOG 2: COMPREHENSIVE ADD NEW RULE MODAL */}
      <Dialog open={addRuleDialogOpen} onOpenChange={setAddRuleDialogOpen}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Plus className="h-5 w-5 text-primary" />
              Add Custom Slide &amp; Meeting Rule
            </DialogTitle>
            <DialogDescription>
              Create a new automated milestone rule or custom slide trigger for your chapter.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-3">
            {/* Rule Name */}
            <div className="space-y-1.5">
              <Label htmlFor="new-rule-label">Rule / Slide Name</Label>
              <Input
                id="new-rule-label"
                value={newRuleLabel}
                onChange={(e) => setNewRuleLabel(e.target.value)}
                placeholder="e.g. Century Referrer Club, Visitor Champions"
              />
            </div>

            {/* Metric & Threshold Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="new-rule-metric">Qualification Metric</Label>
                <Select value={newRuleMetric} onValueChange={(val) => setNewRuleMetric(val as RuleMetricType)}>
                  <SelectTrigger id="new-rule-metric">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="sponsorships">Lifetime Sponsorships</SelectItem>
                    <SelectItem value="referrals">Referrals Given</SelectItem>
                    <SelectItem value="visitors">Visitors Hosted</SelectItem>
                    <SelectItem value="one_to_ones">1-2-1 Meetings</SelectItem>
                    <SelectItem value="attendance">Attendance %</SelectItem>
                    <SelectItem value="tyfcb">TYFCB (INR in Lakhs)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="new-rule-threshold">Threshold (Minimum Target)</Label>
                <Input
                  id="new-rule-threshold"
                  type="number"
                  min={1}
                  value={newRuleThreshold}
                  onChange={(e) => setNewRuleThreshold(Number(e.target.value))}
                />
              </div>
            </div>

            {/* Section & Template Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="new-rule-section">Deck Placement Section</Label>
                <Select value={newRuleSection} onValueChange={setNewRuleSection}>
                  <SelectTrigger id="new-rule-section">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Clubs & Recognition">Clubs &amp; Recognition</SelectItem>
                    <SelectItem value="Champions">Champions</SelectItem>
                    <SelectItem value="Announcements & Sponsors">Announcements &amp; Sponsors</SelectItem>
                    <SelectItem value="Weekly Stats">Weekly Stats</SelectItem>
                    <SelectItem value="Closing">Closing</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="new-rule-template">Slide Layout</Label>
                <Select value={newRuleTemplate} onValueChange={setNewRuleTemplate}>
                  <SelectTrigger id="new-rule-template">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="multi_person">Multi-Person Grid</SelectItem>
                    <SelectItem value="single_person">Solo Member Spotlight</SelectItem>
                    <SelectItem value="stats">Stat Highlight Card</SelectItem>
                    <SelectItem value="title_only">Title Only</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Optional Description */}
            <div className="space-y-1.5">
              <Label htmlFor="new-rule-description">Rule Criteria Description (Optional)</Label>
              <Input
                id="new-rule-description"
                value={newRuleDescription}
                onChange={(e) => setNewRuleDescription(e.target.value)}
                placeholder="e.g. Members who contributed 10 or more referrals in the month"
              />
            </div>

            {/* Enable switch */}
            <div className="flex items-center justify-between pt-2 border-t border-border">
              <div className="space-y-0.5">
                <Label>Include in Weekly PPT Deck</Label>
                <p className="text-xs text-muted-foreground">Automatically render slide when qualifying members exist</p>
              </div>
              <Switch
                checked={newRuleEnabled}
                onCheckedChange={setNewRuleEnabled}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setAddRuleDialogOpen(false)} disabled={isCreatingRule}>
              Cancel
            </Button>
            <Button
              disabled={isCreatingRule}
              onClick={handleCreateRule}
              className="flex items-center gap-1.5"
            >
              {isCreatingRule ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              Create &amp; Activate Rule
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* DIALOG 3: EDIT SPONSOR CAPACITY & SUBTITLE RULES */}
      <Dialog open={editSponsorDialogOpen} onOpenChange={setEditSponsorDialogOpen}>
        <DialogContent className="sm:max-w-[450px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Crown className="h-5 w-5 text-amber-500" />
              Edit Sponsor Slide Rules
            </DialogTitle>
            <DialogDescription>
              Adjust pagination capacity and subtitle rules for {selectedRole?.name}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-3">
            <div className="space-y-1.5">
              <Label htmlFor="sponsor-capacity">Max Sponsors Per Slide (Pagination Cap)</Label>
              <Input
                id="sponsor-capacity"
                type="number"
                min={1}
                max={20}
                value={editMaxPerSlide}
                onChange={(e) => setEditMaxPerSlide(Number(e.target.value))}
              />
              <p className="text-xs text-muted-foreground">
                When assigned members exceed this number, Kronos automatically paginates them across multiple slides.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sponsor-display-mode">Subtitle Display Mode</Label>
              <Select
                value={editDisplayMode}
                onValueChange={(val) =>
                  setEditDisplayMode(val as "ROLE_TITLE" | "COMPANY_INFO" | "MEMBER_NAME")
                }
              >
                <SelectTrigger id="sponsor-display-mode">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="COMPANY_INFO">Company Info (Company &amp; Category)</SelectItem>
                  <SelectItem value="ROLE_TITLE">Role Title (e.g. Gold Sponsor)</SelectItem>
                  <SelectItem value="MEMBER_NAME">Member Name Only</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditSponsorDialogOpen(false)} disabled={isSavingSponsor}>
              Cancel
            </Button>
            <Button onClick={handleSaveSponsorRole} disabled={isSavingSponsor} className="flex items-center gap-1.5">
              {isSavingSponsor ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Save Rules
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* DIALOG 4: EDIT SCORING THRESHOLDS & POINTS */}
      <Dialog open={editMetricDialogOpen} onOpenChange={setEditMetricDialogOpen}>
        <DialogContent className="sm:max-w-[520px]">
          <DialogHeader>
            <DialogTitle className="capitalize flex items-center gap-2">
              <TrendingUp className="h-5 w-5 text-primary" />
              Edit {selectedMetric?.metricName.replace(/_/g, " ")} Rules
            </DialogTitle>
            <DialogDescription>
              Adjust point allocations, add new thresholds, or delete point tiers for this metric.
            </DialogDescription>
          </DialogHeader>
          {selectedMetric && (
            <div className="space-y-4 py-3">
              <div className="space-y-1.5">
                <Label htmlFor="metric-max-score">Maximum Possible Points</Label>
                <Input
                  id="metric-max-score"
                  type="number"
                  min={1}
                  value={selectedMetric.maxScore}
                  onChange={(e) =>
                    setSelectedMetric({ ...selectedMetric, maxScore: Number(e.target.value) })
                  }
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold uppercase text-muted-foreground">
                    Threshold Tiers ({selectedMetric.thresholds.length})
                  </Label>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 text-xs text-primary flex items-center gap-1"
                    onClick={() => {
                      setSelectedMetric({
                        ...selectedMetric,
                        thresholds: [
                          ...selectedMetric.thresholds,
                          { minValue: 0, maxValue: null, score: 0, color: "#4caf50" },
                        ],
                      });
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Tier
                  </Button>
                </div>

                <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                  {selectedMetric.thresholds.map((tier, idx) => (
                    <div
                      key={idx}
                      className="flex items-center gap-2 p-2 rounded-md bg-muted/40 border border-border text-xs"
                    >
                      <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: tier.color }} />
                      <div className="flex-1 flex items-center gap-1.5">
                        <span className="text-muted-foreground">&ge;</span>
                        <Input
                          type="number"
                          step="any"
                          className="h-7 w-20 text-xs font-mono"
                          value={tier.minValue}
                          onChange={(e) => {
                            const newThresholds = [...selectedMetric.thresholds];
                            newThresholds[idx] = { ...tier, minValue: Number(e.target.value) };
                            setSelectedMetric({ ...selectedMetric, thresholds: newThresholds });
                          }}
                        />
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-muted-foreground">Score:</span>
                        <Input
                          type="number"
                          className="h-7 w-16 text-xs font-mono"
                          value={tier.score}
                          onChange={(e) => {
                            const newThresholds = [...selectedMetric.thresholds];
                            newThresholds[idx] = { ...tier, score: Number(e.target.value) };
                            setSelectedMetric({ ...selectedMetric, thresholds: newThresholds });
                          }}
                        />
                      </div>
                      {selectedMetric.thresholds.length > 1 && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-muted-foreground hover:text-destructive shrink-0"
                          onClick={() => {
                            const newThresholds = selectedMetric.thresholds.filter((_, i) => i !== idx);
                            setSelectedMetric({ ...selectedMetric, thresholds: newThresholds });
                          }}
                          title="Delete this threshold tier"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditMetricDialogOpen(false)} disabled={isSavingScoring}>
              Cancel
            </Button>
            <Button onClick={handleSaveMetric} disabled={isSavingScoring} className="flex items-center gap-1.5">
              {isSavingScoring ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Save Thresholds
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* DIALOG 5: DELETE RULE CONFIRMATION */}
      <Dialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <Trash2 className="h-5 w-5" />
              Delete Rule
            </DialogTitle>
            <DialogDescription>
              Are you sure you want to permanently delete rule <strong>&quot;{deleteTarget?.label}&quot;</strong>? This rule will be completely removed from your chapter&apos;s meeting presentation deck.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setDeleteTarget(null)} disabled={isDeleting}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={isDeleting}
              onClick={handleConfirmDelete}
              className="flex items-center gap-1.5"
            >
              {isDeleting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
              Delete Rule
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
