"use client";

import { useEffect, useState, useMemo, useCallback } from "react";
import {
  Ticket,
  Plus,
  Search,
  Trash2,
  Loader2,
  Copy,
  Check,
  Pencil,
  Percent,
  IndianRupee,
  Calendar,
  Layers,
  Sparkles,
  AlertCircle,
  RefreshCw,
  CheckCircle2,
  Sliders,
  ShieldCheck,
  Building2,
  PackageCheck,
  Clock,
  HelpCircle,
  Zap,
  Code2,
  Calculator,
} from "lucide-react";
import { toast } from "sonner";
import { evaluateVoucherFormula } from "@/lib/voucher-formula";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatDate } from "@/lib/utils";
import { useModules } from "@/hooks/useModules";
import { useChapters } from "@/hooks/useChapters";

export interface VoucherItem {
  id: string;
  code: string;
  description: string | null;
  discountType: "FIXED_TOTAL" | "PERCENTAGE" | "FLAT_DISCOUNT" | "CUSTOM_FORMULA";
  discountValue: number;
  customFormula?: string | null;
  formulaTarget?: "DISCOUNT" | "FINAL_PRICE" | null;
  isActive: boolean;
  minOrderValue: number | null;
  maxDiscountCap: number | null;
  minModuleCount: number | null;
  applicableModules: string[];
  applicableChapters: string[];
  maxUsesPerChapter: number | null;
  maxUses: number | null;
  usedCount: number;
  validFrom: string | null;
  validUntil: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export default function AdminVouchersPage() {
  const { data: modulesData } = useModules();
  const { data: chaptersData } = useChapters({ limit: 100 });
  const availableModules = modulesData?.data || [];
  const availableChapters = chaptersData?.data || [];

  const [vouchers, setVouchers] = useState<VoucherItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "INACTIVE">("ALL");
  const [typeFilter, setTypeFilter] = useState<"ALL" | "FIXED_TOTAL" | "PERCENTAGE" | "FLAT_DISCOUNT" | "CUSTOM_FORMULA">("ALL");

  // Create / Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingVoucher, setEditingVoucher] = useState<VoucherItem | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState("general");

  // Form fields
  const [formData, setFormData] = useState({
    code: "",
    description: "",
    discountType: "FIXED_TOTAL" as "FIXED_TOTAL" | "PERCENTAGE" | "FLAT_DISCOUNT" | "CUSTOM_FORMULA",
    discountValue: 1,
    customFormula: "moduleCount * 250",
    formulaTarget: "DISCOUNT" as "DISCOUNT" | "FINAL_PRICE",
    isActive: true,
    // Editable Rules
    minOrderValue: "" as string | number,
    maxDiscountCap: "" as string | number,
    minModuleCount: "" as string | number,
    applicableModules: [] as string[],
    applicableChapters: [] as string[],
    maxUsesPerChapter: "1" as string | number,
    maxUses: "" as string | number,
    validFrom: "",
    validUntil: "",
  });

  // Simulator state for testing custom formulas
  const [simCartTotal, setSimCartTotal] = useState(2400);
  const [simModuleCount, setSimModuleCount] = useState(2);

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<VoucherItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Copied code feedback
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const fetchVouchers = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);

    try {
      const res = await fetch("/api/admin/vouchers");
      const json = await res.json();
      if (res.ok && json.success) {
        setVouchers(json.data || []);
      } else {
        toast.error(json.error || "Failed to load vouchers");
      }
    } catch {
      toast.error("Network error while loading vouchers");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchVouchers();
  }, [fetchVouchers]);

  // Filtered vouchers
  const filteredVouchers = useMemo(() => {
    return vouchers.filter((v) => {
      if (search.trim()) {
        const query = search.trim().toLowerCase();
        const matchesCode = v.code.toLowerCase().includes(query);
        const matchesDesc = v.description?.toLowerCase().includes(query) ?? false;
        if (!matchesCode && !matchesDesc) return false;
      }
      if (statusFilter === "ACTIVE" && !v.isActive) return false;
      if (statusFilter === "INACTIVE" && v.isActive) return false;
      if (typeFilter !== "ALL" && v.discountType !== typeFilter) return false;
      return true;
    });
  }, [vouchers, search, statusFilter, typeFilter]);

  // Key metrics
  const totalCount = vouchers.length;
  const activeCount = vouchers.filter((v) => v.isActive).length;
  const totalRedemptions = vouchers.reduce((acc, v) => acc + (v.usedCount || 0), 0);

  function openCreateModal() {
    setEditingVoucher(null);
    setSubmitError(null);
    setActiveTab("general");
    setFormData({
      code: "",
      description: "",
      discountType: "FIXED_TOTAL",
      discountValue: 1,
      customFormula: "moduleCount * 250",
      formulaTarget: "DISCOUNT",
      isActive: true,
      minOrderValue: "",
      maxDiscountCap: "",
      minModuleCount: "",
      applicableModules: [],
      applicableChapters: [],
      maxUsesPerChapter: "1",
      maxUses: "",
      validFrom: "",
      validUntil: "",
    });
    setModalOpen(true);
  }

  function openEditModal(v: VoucherItem) {
    setEditingVoucher(v);
    setSubmitError(null);
    setActiveTab("general");
    setFormData({
      code: v.code,
      description: v.description || "",
      discountType: v.discountType,
      discountValue: v.discountValue,
      customFormula: v.customFormula || "moduleCount * 250",
      formulaTarget: v.formulaTarget || "DISCOUNT",
      isActive: v.isActive,
      minOrderValue: v.minOrderValue !== null ? v.minOrderValue : "",
      maxDiscountCap: v.maxDiscountCap !== null ? v.maxDiscountCap : "",
      minModuleCount: v.minModuleCount !== null ? v.minModuleCount : "",
      applicableModules: v.applicableModules || [],
      applicableChapters: v.applicableChapters || [],
      maxUsesPerChapter: v.maxUsesPerChapter !== null ? v.maxUsesPerChapter : "",
      maxUses: v.maxUses !== null ? v.maxUses : "",
      validFrom: v.validFrom ? new Date(v.validFrom).toISOString().split("T")[0] : "",
      validUntil: v.validUntil ? new Date(v.validUntil).toISOString().split("T")[0] : "",
    });
    setModalOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitError(null);
    const cleanCode = formData.code.trim().toUpperCase();
    if (!cleanCode) {
      const error = "Please provide a voucher code";
      setSubmitError(error);
      toast.error(error);
      setActiveTab("general");
      return;
    }

    if (formData.discountType !== "CUSTOM_FORMULA" && formData.discountValue <= 0) {
      const error = "Discount value must be greater than zero";
      setSubmitError(error);
      toast.error(error);
      setActiveTab("general");
      return;
    }

    if (formData.discountType === "PERCENTAGE" && formData.discountValue > 100) {
      const error = "Percentage discount cannot exceed 100%";
      setSubmitError(error);
      toast.error(error);
      setActiveTab("general");
      return;
    }

    if (formData.discountType === "CUSTOM_FORMULA") {
      if (!formData.customFormula.trim()) {
        const error = "Please enter a custom formula expression";
        setSubmitError(error);
        toast.error(error);
        setActiveTab("general");
        return;
      }
      const testRes = evaluateVoucherFormula(formData.customFormula, {
        cartTotal: simCartTotal,
        moduleCount: simModuleCount,
        formulaTarget: formData.formulaTarget,
      });
      if (!testRes.valid) {
        const error = `Formula Error: ${testRes.error}`;
        setSubmitError(error);
        toast.error(error);
        setActiveTab("general");
        return;
      }
    }

    setSubmitting(true);
    try {
      const payload = {
        code: cleanCode,
        description: formData.description.trim() || undefined,
        discountType: formData.discountType,
        discountValue: Number(formData.discountValue),
        customFormula: formData.discountType === "CUSTOM_FORMULA" ? formData.customFormula.trim() : null,
        formulaTarget: formData.discountType === "CUSTOM_FORMULA" ? formData.formulaTarget : "DISCOUNT",
        isActive: formData.isActive,
        minOrderValue: formData.minOrderValue !== "" ? Number(formData.minOrderValue) : null,
        maxDiscountCap: formData.maxDiscountCap !== "" ? Number(formData.maxDiscountCap) : null,
        minModuleCount: formData.minModuleCount !== "" ? Number(formData.minModuleCount) : null,
        applicableModules: formData.applicableModules,
        applicableChapters: formData.applicableChapters,
        maxUsesPerChapter: formData.maxUsesPerChapter !== "" ? Number(formData.maxUsesPerChapter) : null,
        maxUses: formData.maxUses !== "" ? Number(formData.maxUses) : null,
        validFrom: formData.validFrom ? new Date(formData.validFrom).toISOString() : null,
        validUntil: formData.validUntil ? new Date(formData.validUntil).toISOString() : null,
      };

      if (editingVoucher) {
        // Edit existing voucher and its rules
        const res = await fetch(`/api/admin/vouchers/${editingVoucher.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const json = await res.json();
        if (res.ok && json.success) {
          toast.success(`Voucher & rules for ${cleanCode} updated successfully`);
          setVouchers((prev) =>
            prev.map((item) => (item.id === editingVoucher.id ? json.data : item))
          );
          setModalOpen(false);
        } else {
          const error = json.error || "Failed to update voucher";
          setSubmitError(error);
          toast.error(error);
        }
      } else {
        // Create new voucher with rules
        const res = await fetch("/api/admin/vouchers", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const json = await res.json();
        if (res.ok && json.success) {
          toast.success(`Voucher ${cleanCode} created with custom rules`);
          setVouchers((prev) => [json.data, ...prev]);
          setModalOpen(false);
        } else {
          const error = json.error || "Failed to create voucher";
          setSubmitError(error);
          toast.error(error);
        }
      }
    } catch {
      const error = "An error occurred while saving the voucher";
      setSubmitError(error);
      toast.error(error);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleActive(v: VoucherItem) {
    const updatedStatus = !v.isActive;
    setVouchers((prev) =>
      prev.map((item) => (item.id === v.id ? { ...item, isActive: updatedStatus } : item))
    );

    try {
      const res = await fetch(`/api/admin/vouchers/${v.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: updatedStatus }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setVouchers((prev) =>
          prev.map((item) => (item.id === v.id ? { ...item, isActive: v.isActive } : item))
        );
        toast.error(json.error || "Failed to toggle status");
      } else {
        toast.success(`Voucher ${v.code} is now ${updatedStatus ? "Active" : "Inactive"}`);
      }
    } catch {
      setVouchers((prev) =>
        prev.map((item) => (item.id === v.id ? { ...item, isActive: v.isActive } : item))
      );
      toast.error("Network error while updating voucher");
    }
  }

  async function handleDeleteConfirm() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/admin/vouchers/${deleteTarget.id}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (res.ok && json.success) {
        toast.success(`Voucher ${deleteTarget.code} deleted`);
        setVouchers((prev) => prev.filter((item) => item.id !== deleteTarget.id));
        setDeleteTarget(null);
      } else {
        toast.error(json.error || "Failed to delete voucher");
      }
    } catch {
      toast.error("Network error while deleting voucher");
    } finally {
      setDeleting(false);
    }
  }

  function handleCopy(code: string) {
    navigator.clipboard.writeText(code);
    setCopiedCode(code);
    toast.success(`Copied "${code}" to clipboard`);
    setTimeout(() => setCopiedCode(null), 2000);
  }

  function setModuleSelection(key: string, selected: boolean) {
    setFormData((prev) => {
      const current = new Set(prev.applicableModules);
      if (selected) current.add(key);
      else current.delete(key);
      return { ...prev, applicableModules: Array.from(current) };
    });
  }

  function setChapterSelection(id: string, selected: boolean) {
    setFormData((prev) => {
      const current = new Set(prev.applicableChapters);
      if (selected) current.add(id);
      else current.delete(id);
      return { ...prev, applicableChapters: Array.from(current) };
    });
  }

  function renderDiscountBadge(type: VoucherItem["discountType"], value: number) {
    switch (type) {
      case "FIXED_TOTAL":
        return (
          <Badge
            variant="outline"
            className="border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold flex items-center gap-1 shrink-0"
          >
            <IndianRupee className="h-3 w-3" />
            ₹{value} Total Price
          </Badge>
        );
      case "PERCENTAGE":
        return (
          <Badge
            variant="outline"
            className="border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300 font-semibold flex items-center gap-1 shrink-0"
          >
            <Percent className="h-3 w-3" />
            {value}% Off
          </Badge>
        );
      case "FLAT_DISCOUNT":
        return (
          <Badge
            variant="outline"
            className="border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300 font-semibold flex items-center gap-1 shrink-0"
          >
            <IndianRupee className="h-3 w-3" />
            ₹{value} Flat Off
          </Badge>
        );
      case "CUSTOM_FORMULA":
        return (
          <Badge
            variant="outline"
            className="border-purple-500/30 bg-purple-500/10 text-purple-700 dark:text-purple-300 font-semibold flex items-center gap-1 shrink-0"
          >
            <Zap className="h-3 w-3 text-purple-500" />
            Custom Formula
          </Badge>
        );
      default:
        return <Badge variant="secondary">{value}</Badge>;
    }
  }

  function renderRulesSummaryBadges(v: VoucherItem) {
    const badges = [];

    if (v.discountType === "CUSTOM_FORMULA" && v.customFormula) {
      badges.push(
        <Badge key="formula" variant="secondary" className="text-[10px] bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300 font-mono border border-purple-300/40">
          fx: {v.customFormula} ({v.formulaTarget === "FINAL_PRICE" ? "Pay" : "Discount"})
        </Badge>
      );
    }

    if (v.minOrderValue) {
      badges.push(
        <Badge key="min-order" variant="secondary" className="text-[10px] bg-muted/80">
          Min: ₹{Number(v.minOrderValue).toLocaleString("en-IN")}
        </Badge>
      );
    }

    if (v.maxDiscountCap) {
      badges.push(
        <Badge key="max-cap" variant="secondary" className="text-[10px] bg-muted/80">
          Cap: ₹{Number(v.maxDiscountCap).toLocaleString("en-IN")}
        </Badge>
      );
    }

    if (v.applicableModules && v.applicableModules.length > 0) {
      badges.push(
        <Badge key="modules" variant="secondary" className="text-[10px] bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300">
          {v.applicableModules.length} module{v.applicableModules.length > 1 ? "s" : ""} only
        </Badge>
      );
    }

    if (v.applicableChapters && v.applicableChapters.length > 0) {
      badges.push(
        <Badge key="chapters" variant="secondary" className="text-[10px] bg-purple-50 text-purple-700 dark:bg-purple-950 dark:text-purple-300">
          {v.applicableChapters.length} chapter{v.applicableChapters.length > 1 ? "s" : ""} only
        </Badge>
      );
    }

    if (v.maxUsesPerChapter) {
      badges.push(
        <Badge key="per-chap" variant="secondary" className="text-[10px] bg-muted/80">
          {v.maxUsesPerChapter}/chapter
        </Badge>
      );
    }

    if (badges.length === 0) {
      return (
        <span className="text-[11px] text-muted-foreground italic">
          No extra constraints (Universal)
        </span>
      );
    }

    return <div className="flex flex-wrap gap-1">{badges}</div>;
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-10">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-border/80 pb-5">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-lg bg-primary/10 flex items-center justify-center text-primary">
              <Ticket className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-foreground">
                Voucher Management & Rules Engine
              </h1>
              <p className="text-xs sm:text-sm text-muted-foreground">
                Configure discount rules, module scopes, minimum cart requirements, and per-chapter limits.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchVouchers(true)}
            disabled={refreshing || loading}
            className="h-9 text-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${refreshing ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Button
            onClick={openCreateModal}
            size="sm"
            className="h-9 text-xs font-semibold gap-1.5 shadow-sm"
          >
            <Plus className="h-4 w-4" />
            Create Voucher
          </Button>
        </div>
      </div>

      {/* Metrics Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="border-border/80 shadow-xs">
          <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Total Vouchers
            </CardTitle>
            <Layers className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tracking-tight text-foreground">
              {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : totalCount}
            </div>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Available voucher configurations
            </p>
          </CardContent>
        </Card>

        <Card className="border-border/80 shadow-xs">
          <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Active Codes
            </CardTitle>
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tracking-tight text-emerald-600 dark:text-emerald-400">
              {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : activeCount}
            </div>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Live vouchers eligible for checkout
            </p>
          </CardContent>
        </Card>

        <Card className="border-border/80 shadow-xs">
          <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Total Redemptions
            </CardTitle>
            <Sparkles className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tracking-tight text-foreground">
              {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : totalRedemptions}
            </div>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Successful orders activated via voucher
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Filter and Search Bar */}
      <Card className="border-border/80 shadow-xs">
        <CardContent className="p-4">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[240px]">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search by code or description..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9 h-9 text-xs"
              />
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <Select
                value={statusFilter}
                onValueChange={(val: any) => setStatusFilter(val)}
              >
                <SelectTrigger className="h-9 w-[130px] text-xs">
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL" className="text-xs">All Statuses</SelectItem>
                  <SelectItem value="ACTIVE" className="text-xs">Active Only</SelectItem>
                  <SelectItem value="INACTIVE" className="text-xs">Inactive</SelectItem>
                </SelectContent>
              </Select>

              <Select
                value={typeFilter}
                onValueChange={(val: any) => setTypeFilter(val)}
              >
                <SelectTrigger className="h-9 w-[150px] text-xs">
                  <SelectValue placeholder="Discount Type" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL" className="text-xs">All Types</SelectItem>
                  <SelectItem value="FIXED_TOTAL" className="text-xs">Fixed Total (₹1)</SelectItem>
                  <SelectItem value="PERCENTAGE" className="text-xs">Percentage (%)</SelectItem>
                  <SelectItem value="FLAT_DISCOUNT" className="text-xs">Flat Off (₹)</SelectItem>
                  <SelectItem value="CUSTOM_FORMULA" className="text-xs">Custom Formula (⚡)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Vouchers Table */}
      <Card className="border-border/80 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40">
                <TableHead className="w-[160px] text-xs font-semibold">Code</TableHead>
                <TableHead className="text-xs font-semibold">Discount</TableHead>
                <TableHead className="text-xs font-semibold">Configured Rules & Constraints</TableHead>
                <TableHead className="text-xs font-semibold text-center">Status</TableHead>
                <TableHead className="text-xs font-semibold text-center">Redemptions</TableHead>
                <TableHead className="text-xs font-semibold">Valid Period</TableHead>
                <TableHead className="text-xs font-semibold text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={7} className="h-32 text-center">
                    <div className="flex flex-col items-center justify-center gap-2 text-muted-foreground text-xs">
                      <Loader2 className="h-5 w-5 animate-spin text-primary" />
                      Loading vouchers…
                    </div>
                  </TableCell>
                </TableRow>
              ) : filteredVouchers.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="h-32 text-center">
                    <div className="flex flex-col items-center justify-center gap-2 text-muted-foreground text-xs py-4">
                      <Ticket className="h-8 w-8 text-muted-foreground/50 mb-1" />
                      <p className="font-medium text-foreground">No vouchers found</p>
                      <p className="text-[11px] max-w-sm">
                        {search || statusFilter !== "ALL" || typeFilter !== "ALL"
                          ? "Try adjusting your filters to find what you're looking for."
                          : "Get started by creating your first promotional voucher code."}
                      </p>
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                filteredVouchers.map((v) => {
                  const isExpired = v.validUntil && new Date(v.validUntil) < new Date();
                  const isNotStarted = v.validFrom && new Date(v.validFrom) > new Date();
                  const isExhausted = v.maxUses !== null && v.usedCount >= v.maxUses;

                  return (
                    <TableRow key={v.id} className="hover:bg-muted/30 transition-colors">
                      {/* Code Badge with Copy button */}
                      <TableCell className="font-medium">
                        <div className="space-y-1">
                          <div className="flex items-center gap-1.5">
                            <code className="px-2 py-0.5 rounded bg-muted font-mono text-xs font-bold text-foreground tracking-wider border border-border/70">
                              {v.code}
                            </code>
                            <button
                              onClick={() => handleCopy(v.code)}
                              className="p-1 rounded hover:bg-accent text-muted-foreground hover:text-foreground transition-colors"
                              title="Copy code"
                            >
                              {copiedCode === v.code ? (
                                <Check className="h-3.5 w-3.5 text-emerald-500" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </div>
                          {v.description && (
                            <p className="text-[11px] text-muted-foreground truncate max-w-[150px]">
                              {v.description}
                            </p>
                          )}
                        </div>
                      </TableCell>

                      {/* Discount Tag */}
                      <TableCell>
                        {renderDiscountBadge(v.discountType, v.discountValue)}
                      </TableCell>

                      {/* Configured Rules Column */}
                      <TableCell className="max-w-[280px]">
                        {renderRulesSummaryBadges(v)}
                      </TableCell>

                      {/* Status Toggle & Badge */}
                      <TableCell className="text-center">
                        <div className="flex items-center justify-center gap-2">
                          <Switch
                            checked={v.isActive}
                            onCheckedChange={() => handleToggleActive(v)}
                            aria-label={`Toggle status for ${v.code}`}
                          />
                          {isExpired ? (
                            <Badge variant="destructive" className="text-[10px] px-1.5 py-0">
                              Expired
                            </Badge>
                          ) : isNotStarted ? (
                            <Badge variant="outline" className="text-[10px] px-1.5 py-0 border-blue-500 text-blue-600 dark:text-blue-400">
                              Upcoming
                            </Badge>
                          ) : isExhausted ? (
                            <Badge variant="outline" className="text-[10px] px-1.5 py-0 border-amber-500 text-amber-600 dark:text-amber-400">
                              Exhausted
                            </Badge>
                          ) : v.isActive ? (
                            <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                              Active
                            </span>
                          ) : (
                            <span className="text-[11px] text-muted-foreground">
                              Inactive
                            </span>
                          )}
                        </div>
                      </TableCell>

                      {/* Redemptions count */}
                      <TableCell className="text-center">
                        <span className="text-xs font-semibold text-foreground">
                          {v.usedCount}
                        </span>
                        <span className="text-[11px] text-muted-foreground">
                          {" / "}{v.maxUses !== null ? v.maxUses : "∞"}
                        </span>
                      </TableCell>

                      {/* Validity Period */}
                      <TableCell className="text-xs text-muted-foreground">
                        {v.validUntil ? (
                          <span className={isExpired ? "text-destructive font-medium" : ""}>
                            {formatDate(v.validUntil)}
                          </span>
                        ) : (
                          <span className="text-muted-foreground/70">Never expires</span>
                        )}
                      </TableCell>

                      {/* Action buttons */}
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 px-2 text-xs font-medium text-muted-foreground hover:text-foreground gap-1"
                            onClick={() => openEditModal(v)}
                            title="Edit voucher & rules"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            <span className="hidden sm:inline">Edit Rules</span>
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                            onClick={() => setDeleteTarget(v)}
                            title="Delete voucher"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
      </Card>

      {/* Create / Edit Dialog with Comprehensive Rule Configuration */}
      <Dialog
        open={modalOpen}
        onOpenChange={(open) => {
          setModalOpen(open);
          if (!open) setSubmitError(null);
        }}
      >
        <DialogContent className="sm:max-w-[620px] max-h-[90vh] overflow-y-auto">
          <form onSubmit={handleSubmit}>
            <DialogHeader>
              <DialogTitle className="text-lg font-bold flex items-center gap-2">
                <Ticket className="h-4 w-4 text-primary" />
                {editingVoucher ? `Edit Voucher & Rules (${editingVoucher.code})` : "Create Voucher & Define Rules"}
              </DialogTitle>
              <DialogDescription className="text-xs">
                Configure discount math, cart requirements, module/chapter restrictions, and usage limits.
              </DialogDescription>
            </DialogHeader>
            {submitError && (
              <p role="alert" className="mt-3 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {submitError}
              </p>
            )}

            <Tabs value={activeTab} onValueChange={setActiveTab} className="mt-3">
              <TabsList className="grid grid-cols-3 h-9 text-xs mb-4">
                <TabsTrigger value="general" className="text-xs">1. General & Price</TabsTrigger>
                <TabsTrigger value="cart-rules" className="text-xs">2. Cart & Discounts</TabsTrigger>
                <TabsTrigger value="scope-rules" className="text-xs">3. Module & Chapter</TabsTrigger>
              </TabsList>

              {/* TAB 1: General Info & Discount Type */}
              <TabsContent value="general" className="space-y-4 text-xs">
                {/* Voucher Code */}
                <div className="space-y-1.5">
                  <Label htmlFor="voucher-code" className="text-xs font-semibold">
                    Voucher Code *
                  </Label>
                  <Input
                    id="voucher-code"
                    placeholder="e.g. SUMMER50, TEST1RS, WELCOME20"
                    value={formData.code}
                    onChange={(e) =>
                      setFormData((prev) => ({
                        ...prev,
                        code: e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ""),
                      }))
                    }
                    required
                    disabled={Boolean(editingVoucher)}
                    className="font-mono uppercase font-semibold h-9 text-xs"
                  />
                  <p className="text-[10px] text-muted-foreground">
                    Alphanumeric characters only.
                  </p>
                </div>

                {/* Description */}
                <div className="space-y-1.5">
                  <Label htmlFor="voucher-desc" className="text-xs font-semibold">
                    Customer-Facing Description
                  </Label>
                  <Input
                    id="voucher-desc"
                    placeholder="e.g. Special Launch Offer: All modules for ₹1 total!"
                    value={formData.description}
                    onChange={(e) =>
                      setFormData((prev) => ({ ...prev, description: e.target.value }))
                    }
                    className="h-9 text-xs"
                  />
                </div>

                {/* Discount Type Calculation Rule Selector & Value */}
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold flex items-center justify-between">
                      <span>Discount Calculation Rule *</span>
                      <span className="text-[11px] text-muted-foreground font-normal">
                        Click any card to change how discount is calculated
                      </span>
                    </Label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                      {/* Fixed Total */}
                      <button
                        type="button"
                        onClick={() =>
                          setFormData((prev) => ({
                            ...prev,
                            discountType: "FIXED_TOTAL",
                            discountValue: prev.discountType === "FIXED_TOTAL" ? prev.discountValue : 1,
                          }))
                        }
                        className={`flex flex-col items-start p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                          formData.discountType === "FIXED_TOTAL"
                            ? "border-primary bg-primary/10 text-foreground ring-1 ring-primary shadow-sm"
                            : "border-border bg-card hover:bg-muted/50 text-muted-foreground"
                        }`}
                      >
                        <div className="flex items-center gap-1.5 font-semibold text-xs text-foreground">
                          <Ticket className="w-3.5 h-3.5 text-primary" />
                          <span>Fixed Total</span>
                        </div>
                        <p className="text-[10px] text-muted-foreground mt-1 leading-snug">
                          Customer pays fixed price (e.g. ₹1)
                        </p>
                        {formData.discountType === "FIXED_TOTAL" && (
                          <span className="mt-2 text-[10px] font-semibold text-primary inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" /> Active
                          </span>
                        )}
                      </button>

                      {/* Percentage */}
                      <button
                        type="button"
                        onClick={() =>
                          setFormData((prev) => ({
                            ...prev,
                            discountType: "PERCENTAGE",
                            discountValue: prev.discountType === "PERCENTAGE" ? prev.discountValue : 20,
                          }))
                        }
                        className={`flex flex-col items-start p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                          formData.discountType === "PERCENTAGE"
                            ? "border-primary bg-primary/10 text-foreground ring-1 ring-primary shadow-sm"
                            : "border-border bg-card hover:bg-muted/50 text-muted-foreground"
                        }`}
                      >
                        <div className="flex items-center gap-1.5 font-semibold text-xs text-foreground">
                          <Percent className="w-3.5 h-3.5 text-primary" />
                          <span>Percentage Off</span>
                        </div>
                        <p className="text-[10px] text-muted-foreground mt-1 leading-snug">
                          Deducts % from cart (e.g. 20% off)
                        </p>
                        {formData.discountType === "PERCENTAGE" && (
                          <span className="mt-2 text-[10px] font-semibold text-primary inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" /> Active
                          </span>
                        )}
                      </button>

                      {/* Flat Amount */}
                      <button
                        type="button"
                        onClick={() =>
                          setFormData((prev) => ({
                            ...prev,
                            discountType: "FLAT_DISCOUNT",
                            discountValue: prev.discountType === "FLAT_DISCOUNT" ? prev.discountValue : 500,
                          }))
                        }
                        className={`flex flex-col items-start p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                          formData.discountType === "FLAT_DISCOUNT"
                            ? "border-primary bg-primary/10 text-foreground ring-1 ring-primary shadow-sm"
                            : "border-border bg-card hover:bg-muted/50 text-muted-foreground"
                        }`}
                      >
                        <div className="flex items-center gap-1.5 font-semibold text-xs text-foreground">
                          <IndianRupee className="w-3.5 h-3.5 text-primary" />
                          <span>Flat Amount Off</span>
                        </div>
                        <p className="text-[10px] text-muted-foreground mt-1 leading-snug">
                          Deducts fixed rupees (e.g. ₹500 off)
                        </p>
                        {formData.discountType === "FLAT_DISCOUNT" && (
                          <span className="mt-2 text-[10px] font-semibold text-primary inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" /> Active
                          </span>
                        )}
                      </button>

                      {/* Custom Formula */}
                      <button
                        type="button"
                        onClick={() =>
                          setFormData((prev) => ({
                            ...prev,
                            discountType: "CUSTOM_FORMULA",
                            customFormula: prev.customFormula || "moduleCount * 250",
                          }))
                        }
                        className={`flex flex-col items-start p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                          formData.discountType === "CUSTOM_FORMULA"
                            ? "border-purple-500 bg-purple-500/10 text-foreground ring-1 ring-purple-500 shadow-sm"
                            : "border-border bg-card hover:bg-muted/50 text-muted-foreground"
                        }`}
                      >
                        <div className="flex items-center gap-1.5 font-semibold text-xs text-foreground">
                          <Zap className="w-3.5 h-3.5 text-purple-500" />
                          <span>Custom Formula</span>
                        </div>
                        <p className="text-[10px] text-muted-foreground mt-1 leading-snug">
                          Type custom rates, per module, or math
                        </p>
                        {formData.discountType === "CUSTOM_FORMULA" && (
                          <span className="mt-2 text-[10px] font-semibold text-purple-600 dark:text-purple-400 inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" /> Active
                          </span>
                        )}
                      </button>
                    </div>
                  </div>

                  {formData.discountType === "CUSTOM_FORMULA" ? (
                    /* CUSTOM FORMULA BUILDER & SIMULATOR */
                    <div className="p-3.5 rounded-lg border border-purple-500/30 bg-purple-500/[0.04] space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5 font-semibold text-xs text-purple-900 dark:text-purple-200">
                          <Code2 className="w-4 h-4 text-purple-600" />
                          <span>Custom Calculation Formula & Rules</span>
                        </div>

                        {/* Formula Target Switcher */}
                        <div className="flex items-center bg-muted/60 p-0.5 rounded-md border text-[10.5px]">
                          <button
                            type="button"
                            onClick={() => setFormData((p) => ({ ...p, formulaTarget: "DISCOUNT" }))}
                            className={`px-2 py-1 rounded transition-colors ${
                              formData.formulaTarget === "DISCOUNT"
                                ? "bg-primary text-primary-foreground font-semibold shadow-xs"
                                : "text-muted-foreground hover:text-foreground"
                            }`}
                          >
                            Deducts Discount (₹)
                          </button>
                          <button
                            type="button"
                            onClick={() => setFormData((p) => ({ ...p, formulaTarget: "FINAL_PRICE" }))}
                            className={`px-2 py-1 rounded transition-colors ${
                              formData.formulaTarget === "FINAL_PRICE"
                                ? "bg-primary text-primary-foreground font-semibold shadow-xs"
                                : "text-muted-foreground hover:text-foreground"
                            }`}
                          >
                            Charges Final Price (₹)
                          </button>
                        </div>
                      </div>

                      {/* Formula Textarea/Input */}
                      <div className="space-y-1.5">
                        <Label htmlFor="custom-formula-input" className="text-xs font-semibold flex items-center justify-between">
                          <span>Enter Formula Expression *</span>
                          <span className="text-[10px] text-muted-foreground font-normal">
                            Variables: <code className="font-mono text-primary font-bold">cartTotal</code>, <code className="font-mono text-primary font-bold">moduleCount</code>
                          </span>
                        </Label>
                        <div className="relative">
                          <Input
                            id="custom-formula-input"
                            value={formData.customFormula}
                            onChange={(e) =>
                              setFormData((prev) => ({ ...prev, customFormula: e.target.value }))
                            }
                            placeholder="e.g. moduleCount * 250 or moduleCount >= 3 ? cartTotal * 0.4 : cartTotal * 0.2"
                            required
                            className="font-mono text-xs h-9 bg-background"
                          />
                        </div>
                      </div>

                      {/* Quick Presets */}
                      <div className="space-y-1.5">
                        <span className="text-[10.5px] font-semibold text-muted-foreground">
                          Quick Presets (Click to insert):
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-6 text-[10px] px-2"
                            onClick={() =>
                              setFormData((p) => ({
                                ...p,
                                customFormula: "moduleCount * 250",
                                formulaTarget: "DISCOUNT",
                              }))
                            }
                          >
                            ₹250 off per module
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-6 text-[10px] px-2"
                            onClick={() =>
                              setFormData((p) => ({
                                ...p,
                                customFormula: "moduleCount * 99",
                                formulaTarget: "FINAL_PRICE",
                              }))
                            }
                          >
                            Charge ₹99 per module
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-6 text-[10px] px-2"
                            onClick={() =>
                              setFormData((p) => ({
                                ...p,
                                customFormula: "moduleCount >= 3 ? cartTotal * 0.4 : cartTotal * 0.2",
                                formulaTarget: "DISCOUNT",
                              }))
                            }
                          >
                            Tiered: 40% if 3+ modules, else 20%
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-6 text-[10px] px-2"
                            onClick={() =>
                              setFormData((p) => ({
                                ...p,
                                customFormula: "min(cartTotal * 0.5, 1500)",
                                formulaTarget: "DISCOUNT",
                              }))
                            }
                          >
                            50% off up to max ₹1,500
                          </Button>
                        </div>
                      </div>

                      {/* Live Formula Simulator & Validator */}
                      {(() => {
                        const simRes = evaluateVoucherFormula(formData.customFormula, {
                          cartTotal: simCartTotal,
                          moduleCount: simModuleCount,
                          formulaTarget: formData.formulaTarget,
                        });

                        return (
                          <div className="p-2.5 rounded-md border border-border/80 bg-background space-y-2">
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-1.5 text-xs font-semibold">
                                <Calculator className="w-3.5 h-3.5 text-primary" />
                                <span>Formula Live Simulator</span>
                              </div>
                              {simRes.valid ? (
                                <Badge variant="outline" className="text-[10px] border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                                  ✓ Valid Syntax
                                </Badge>
                              ) : (
                                <Badge variant="destructive" className="text-[10px]">
                                  Syntax Error
                                </Badge>
                              )}
                            </div>

                            <div className="grid grid-cols-2 gap-2 text-xs">
                              <div>
                                <span className="text-[10px] text-muted-foreground block mb-0.5">Test Cart Total (₹):</span>
                                <Input
                                  type="number"
                                  min="0"
                                  step="100"
                                  value={simCartTotal}
                                  onChange={(e) => setSimCartTotal(Number(e.target.value) || 0)}
                                  className="h-7 text-xs font-mono"
                                />
                              </div>
                              <div>
                                <span className="text-[10px] text-muted-foreground block mb-0.5">Test Module Count:</span>
                                <Input
                                  type="number"
                                  min="1"
                                  max="10"
                                  value={simModuleCount}
                                  onChange={(e) => setSimModuleCount(Number(e.target.value) || 1)}
                                  className="h-7 text-xs font-mono"
                                />
                              </div>
                            </div>

                            {simRes.valid ? (
                              <div className="p-2 rounded bg-muted/40 text-xs flex items-center justify-between border">
                                <div>
                                  <span className="text-muted-foreground text-[11px]">Calculated Discount: </span>
                                  <span className="font-bold text-emerald-600 dark:text-emerald-400">
                                    ₹{simRes.discountAmount.toLocaleString("en-IN")}
                                  </span>
                                </div>
                                <div>
                                  <span className="text-muted-foreground text-[11px]">Final Cart Total: </span>
                                  <span className="font-bold text-foreground">
                                    ₹{simRes.finalPrice.toLocaleString("en-IN")}
                                  </span>
                                </div>
                              </div>
                            ) : (
                              <p className="text-[11px] text-destructive bg-destructive/10 p-2 rounded border border-destructive/20">
                                {simRes.error}
                              </p>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  ) : (
                    /* Standard Value Input for Fixed Total, Percentage, Flat Discount */
                    <div className="space-y-1.5">
                      <Label htmlFor="discount-val" className="text-xs font-semibold">
                        {formData.discountType === "PERCENTAGE"
                          ? "Discount Percentage (1 - 100%) *"
                          : formData.discountType === "FIXED_TOTAL"
                          ? "Total Final Cart Price to Charge (₹) *"
                          : "Flat Discount Rupee Deduction (₹) *"}
                      </Label>
                      <div className="relative">
                        <Input
                          id="discount-val"
                          type="number"
                          step={formData.discountType === "PERCENTAGE" ? "1" : "0.01"}
                          min="0.01"
                          max={formData.discountType === "PERCENTAGE" ? "100" : undefined}
                          value={formData.discountValue}
                          onChange={(e) =>
                            setFormData((prev) => ({
                              ...prev,
                              discountValue: parseFloat(e.target.value) || 0,
                            }))
                          }
                          required
                          className="h-9 text-xs pl-7"
                        />
                        <span className="absolute left-2.5 top-2.5 text-muted-foreground text-xs font-medium">
                          {formData.discountType === "PERCENTAGE" ? "%" : "₹"}
                        </span>
                      </div>
                      <p className="text-[10.5px] text-muted-foreground">
                        {formData.discountType === "PERCENTAGE"
                          ? `A ${formData.discountValue || 0}% discount will be deducted from the customer's total at checkout.`
                          : formData.discountType === "FIXED_TOTAL"
                          ? `The customer's entire order total will be set to exactly ₹${formData.discountValue || 0} regardless of cart size.`
                          : `A flat deduction of ₹${formData.discountValue || 0} will be subtracted from the customer's cart.`}
                      </p>
                    </div>
                  )}
                </div>

                {/* Active Toggle Switch */}
                <div className="flex items-center justify-between p-3 rounded-lg border border-border/80 bg-muted/20">
                  <div className="space-y-0.5">
                    <Label htmlFor="active-toggle" className="text-xs font-semibold cursor-pointer">
                      Enable Voucher Immediately
                    </Label>
                    <p className="text-[10px] text-muted-foreground">
                      Inactive vouchers cannot be applied during checkout.
                    </p>
                  </div>
                  <Switch
                    id="active-toggle"
                    checked={formData.isActive}
                    onCheckedChange={(checked) =>
                      setFormData((prev) => ({ ...prev, isActive: checked }))
                    }
                  />
                </div>
              </TabsContent>

              {/* TAB 2: Cart Value & Discount Cap Rules */}
              <TabsContent value="cart-rules" className="space-y-4 text-xs">
                <div className="p-3 rounded-lg border border-border/80 bg-muted/20 space-y-3">
                  <div className="flex items-center gap-1.5 font-semibold text-foreground text-xs">
                    <IndianRupee className="h-4 w-4 text-primary" />
                    Cart & Order Value Rules
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="min-order-val" className="text-xs font-medium">
                        Minimum Cart Value (₹)
                      </Label>
                      <Input
                        id="min-order-val"
                        type="number"
                        min="0"
                        placeholder="No minimum (e.g. ₹1,000)"
                        value={formData.minOrderValue}
                        onChange={(e) =>
                          setFormData((prev) => ({ ...prev, minOrderValue: e.target.value }))
                        }
                        className="h-9 text-xs"
                      />
                      <p className="text-[10px] text-muted-foreground">
                        Order must reach this amount before voucher can apply.
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="max-cap-val" className="text-xs font-medium">
                        Maximum Discount Cap (₹)
                      </Label>
                      <Input
                        id="max-cap-val"
                        type="number"
                        min="1"
                        placeholder="No cap (e.g. ₹2,000)"
                        value={formData.maxDiscountCap}
                        onChange={(e) =>
                          setFormData((prev) => ({ ...prev, maxDiscountCap: e.target.value }))
                        }
                        className="h-9 text-xs"
                      />
                      <p className="text-[10px] text-muted-foreground">
                        Upper limit for percentage discounts to prevent excessive savings.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="p-3 rounded-lg border border-border/80 bg-muted/20 space-y-3">
                  <div className="flex items-center gap-1.5 font-semibold text-foreground text-xs">
                    <Clock className="h-4 w-4 text-primary" />
                    Redemption & Date Constraints
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="per-chap-limit" className="text-xs font-medium">
                        Max Uses Per Chapter
                      </Label>
                      <Input
                        id="per-chap-limit"
                        type="number"
                        min="1"
                        placeholder="1 (Recommended)"
                        value={formData.maxUsesPerChapter}
                        onChange={(e) =>
                          setFormData((prev) => ({ ...prev, maxUsesPerChapter: e.target.value }))
                        }
                        className="h-9 text-xs"
                      />
                      <p className="text-[10px] text-muted-foreground">
                        Leave blank for unlimited uses per chapter.
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="max-uses" className="text-xs font-medium">
                        Global Total Uses (All Chapters)
                      </Label>
                      <Input
                        id="max-uses"
                        type="number"
                        min="1"
                        placeholder="Unlimited"
                        value={formData.maxUses}
                        onChange={(e) =>
                          setFormData((prev) => ({ ...prev, maxUses: e.target.value }))
                        }
                        className="h-9 text-xs"
                      />
                      <p className="text-[10px] text-muted-foreground">
                        Maximum lifetime redemptions across entire platform.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <div className="space-y-1.5">
                      <Label htmlFor="valid-from" className="text-xs font-medium">
                        Valid From (Start Date)
                      </Label>
                      <Input
                        id="valid-from"
                        type="date"
                        value={formData.validFrom}
                        onChange={(e) =>
                          setFormData((prev) => ({ ...prev, validFrom: e.target.value }))
                        }
                        className="h-9 text-xs"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="valid-until" className="text-xs font-medium">
                        Valid Until (Expiry Date)
                      </Label>
                      <Input
                        id="valid-until"
                        type="date"
                        value={formData.validUntil}
                        onChange={(e) =>
                          setFormData((prev) => ({ ...prev, validUntil: e.target.value }))
                        }
                        className="h-9 text-xs"
                      />
                    </div>
                  </div>
                </div>
              </TabsContent>

              {/* TAB 3: Module & Chapter Scope Rules */}
              <TabsContent value="scope-rules" className="space-y-4 text-xs">
                {/* Module Scope */}
                <div className="p-3 rounded-lg border border-border/80 bg-muted/20 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-foreground text-xs flex items-center gap-1.5">
                      <PackageCheck className="h-4 w-4 text-primary" />
                      Module Restrictions
                    </span>
                    <Badge variant="outline" className="text-[10px]">
                      {formData.applicableModules.length === 0
                        ? "All Modules Eligible"
                        : `${formData.applicableModules.length} Modules Selected`}
                    </Badge>
                  </div>

                  <p className="text-[11px] text-muted-foreground">
                    Select specific modules that this voucher applies to. If none are selected, all modules are eligible.
                  </p>

                  <div className="grid grid-cols-2 gap-2 pt-1">
                    {availableModules.map((m) => {
                      const checked = formData.applicableModules.includes(m.key);
                      return (
                        <div
                          key={m.key}
                          className={`flex items-center gap-2 p-2 rounded-md border transition-colors ${
                            checked
                              ? "border-primary/50 bg-primary/10 text-foreground"
                              : "border-border/60 hover:bg-muted/50 text-muted-foreground"
                          }`}
                        >
                          <Checkbox
                            id={`voucher-module-${m.key}`}
                            checked={checked}
                            onCheckedChange={(nextChecked) =>
                              setModuleSelection(m.key, nextChecked === true)
                            }
                          />
                          <Label
                            htmlFor={`voucher-module-${m.key}`}
                            className="text-xs font-medium cursor-pointer"
                          >
                            {m.name}
                          </Label>
                        </div>
                      );
                    })}
                  </div>

                  <div className="pt-2 border-t border-border/60">
                    <Label htmlFor="min-module-count" className="text-xs font-medium">
                      Minimum Module Count Required
                    </Label>
                    <Input
                      id="min-module-count"
                      type="number"
                      min="1"
                      placeholder="e.g. 2 (must pick at least 2 modules)"
                      value={formData.minModuleCount}
                      onChange={(e) =>
                        setFormData((prev) => ({ ...prev, minModuleCount: e.target.value }))
                      }
                      className="h-8 text-xs mt-1 max-w-[240px]"
                    />
                  </div>
                </div>

                {/* Chapter Scope */}
                <div className="p-3 rounded-lg border border-border/80 bg-muted/20 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-foreground text-xs flex items-center gap-1.5">
                      <Building2 className="h-4 w-4 text-primary" />
                      Chapter Target Restrictions
                    </span>
                    <Badge variant="outline" className="text-[10px]">
                      {formData.applicableChapters.length === 0
                        ? "All Chapters Eligible"
                        : `${formData.applicableChapters.length} Chapters Selected`}
                    </Badge>
                  </div>

                  <p className="text-[11px] text-muted-foreground">
                    Target this voucher only to specific chapters (e.g. pilot chapters). If empty, all chapters are eligible.
                  </p>

                  <div className="max-h-[160px] overflow-y-auto space-y-1.5 border border-border/60 rounded-md p-2 bg-background">
                    {availableChapters.map((c) => {
                      const checked = formData.applicableChapters.includes(c.id);
                      return (
                        <div
                          key={c.id}
                          className={`flex items-center justify-between p-1.5 rounded text-xs transition-colors ${
                            checked ? "bg-primary/10 text-foreground font-medium" : "hover:bg-muted/40 text-muted-foreground"
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <Checkbox
                              id={`voucher-chapter-${c.id}`}
                              checked={checked}
                              onCheckedChange={(nextChecked) =>
                                setChapterSelection(c.id, nextChecked === true)
                              }
                            />
                            <Label htmlFor={`voucher-chapter-${c.id}`} className="cursor-pointer">
                              {c.name}
                            </Label>
                          </div>
                          <span className="text-[10px] text-muted-foreground">/{c.slug}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </TabsContent>
            </Tabs>

            <DialogFooter className="gap-2 sm:gap-0 mt-5 pt-3 border-t border-border/70">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setModalOpen(false)}
                disabled={submitting}
                className="text-xs"
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={submitting} className="text-xs font-semibold gap-1.5">
                {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {editingVoucher ? "Save Configured Rules" : "Create Voucher with Rules"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog open={Boolean(deleteTarget)} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent className="sm:max-w-[400px]">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2 text-destructive">
              <AlertCircle className="h-4 w-4" />
              Delete Voucher
            </DialogTitle>
            <DialogDescription className="text-xs">
              Are you sure you want to permanently delete the voucher{" "}
              <strong className="font-mono font-bold text-foreground">
                {deleteTarget?.code}
              </strong>
              ? This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0 mt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setDeleteTarget(null)}
              disabled={deleting}
              className="text-xs"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={handleDeleteConfirm}
              disabled={deleting}
              className="text-xs font-semibold gap-1.5"
            >
              {deleting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Delete Permanently
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
