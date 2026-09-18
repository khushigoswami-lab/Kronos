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
  XCircle,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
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
import { formatCurrency, formatDate } from "@/lib/utils";

export interface VoucherItem {
  id: string;
  code: string;
  description: string | null;
  discountType: "FIXED_TOTAL" | "PERCENTAGE" | "FLAT_DISCOUNT";
  discountValue: number;
  isActive: boolean;
  maxUses: number | null;
  usedCount: number;
  validFrom: string;
  validUntil: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export default function AdminVouchersPage() {
  const [vouchers, setVouchers] = useState<VoucherItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "INACTIVE">("ALL");
  const [typeFilter, setTypeFilter] = useState<"ALL" | "FIXED_TOTAL" | "PERCENTAGE" | "FLAT_DISCOUNT">("ALL");

  // Create / Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingVoucher, setEditingVoucher] = useState<VoucherItem | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Form fields
  const [formData, setFormData] = useState({
    code: "",
    description: "",
    discountType: "FIXED_TOTAL" as "FIXED_TOTAL" | "PERCENTAGE" | "FLAT_DISCOUNT",
    discountValue: 1,
    isActive: true,
    maxUses: "" as string | number,
    validUntil: "",
  });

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

  // Derived filtered items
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
    setFormData({
      code: "",
      description: "",
      discountType: "FIXED_TOTAL",
      discountValue: 1,
      isActive: true,
      maxUses: "",
      validUntil: "",
    });
    setModalOpen(true);
  }

  function openEditModal(v: VoucherItem) {
    setEditingVoucher(v);
    setFormData({
      code: v.code,
      description: v.description || "",
      discountType: v.discountType,
      discountValue: v.discountValue,
      isActive: v.isActive,
      maxUses: v.maxUses !== null ? v.maxUses : "",
      validUntil: v.validUntil ? new Date(v.validUntil).toISOString().split("T")[0] : "",
    });
    setModalOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleanCode = formData.code.trim().toUpperCase();
    if (!cleanCode) {
      toast.error("Please provide a voucher code");
      return;
    }

    if (formData.discountValue <= 0) {
      toast.error("Discount value must be greater than zero");
      return;
    }

    if (formData.discountType === "PERCENTAGE" && formData.discountValue > 100) {
      toast.error("Percentage discount cannot exceed 100%");
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        code: cleanCode,
        description: formData.description.trim() || undefined,
        discountType: formData.discountType,
        discountValue: Number(formData.discountValue),
        isActive: formData.isActive,
        maxUses: formData.maxUses !== "" ? Number(formData.maxUses) : null,
        validUntil: formData.validUntil ? new Date(formData.validUntil).toISOString() : null,
      };

      if (editingVoucher) {
        // Edit existing voucher
        const res = await fetch(`/api/admin/vouchers/${editingVoucher.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const json = await res.json();
        if (res.ok && json.success) {
          toast.success(`Voucher ${cleanCode} updated successfully`);
          setVouchers((prev) =>
            prev.map((item) => (item.id === editingVoucher.id ? json.data : item))
          );
          setModalOpen(false);
        } else {
          toast.error(json.error || "Failed to update voucher");
        }
      } else {
        // Create new voucher
        const res = await fetch("/api/admin/vouchers", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const json = await res.json();
        if (res.ok && json.success) {
          toast.success(`Voucher ${cleanCode} created successfully`);
          setVouchers((prev) => [json.data, ...prev]);
          setModalOpen(false);
        } else {
          toast.error(json.error || "Failed to create voucher");
        }
      }
    } catch {
      toast.error("An error occurred while saving the voucher");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleActive(v: VoucherItem) {
    const updatedStatus = !v.isActive;
    // Optimistic UI update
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
        // Revert on failure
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

  function renderDiscountBadge(type: VoucherItem["discountType"], value: number) {
    switch (type) {
      case "FIXED_TOTAL":
        return (
          <Badge
            variant="outline"
            className="border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold flex items-center gap-1"
          >
            <IndianRupee className="h-3 w-3" />
            ₹{value} Total Price
          </Badge>
        );
      case "PERCENTAGE":
        return (
          <Badge
            variant="outline"
            className="border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300 font-semibold flex items-center gap-1"
          >
            <Percent className="h-3 w-3" />
            {value}% Off
          </Badge>
        );
      case "FLAT_DISCOUNT":
        return (
          <Badge
            variant="outline"
            className="border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300 font-semibold flex items-center gap-1"
          >
            <IndianRupee className="h-3 w-3" />
            ₹{value} Flat Off
          </Badge>
        );
      default:
        return <Badge variant="secondary">{value}</Badge>;
    }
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
                Voucher Management
              </h1>
              <p className="text-xs sm:text-sm text-muted-foreground">
                Superadmin portal to create, configure, and monitor promo codes and test voucher stubs.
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
                <TableHead className="w-[170px] text-xs font-semibold">Code</TableHead>
                <TableHead className="text-xs font-semibold">Discount</TableHead>
                <TableHead className="text-xs font-semibold">Description</TableHead>
                <TableHead className="text-xs font-semibold text-center">Status</TableHead>
                <TableHead className="text-xs font-semibold text-center">Redemptions</TableHead>
                <TableHead className="text-xs font-semibold">Valid Until</TableHead>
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
                          : "Get started by creating your first promotional or testing voucher code."}
                      </p>
                      {!search && statusFilter === "ALL" && typeFilter === "ALL" && (
                        <Button
                          onClick={openCreateModal}
                          size="sm"
                          variant="outline"
                          className="mt-2 text-xs gap-1.5"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Create First Voucher
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                filteredVouchers.map((v) => {
                  const isExpired = v.validUntil && new Date(v.validUntil) < new Date();
                  const isExhausted = v.maxUses !== null && v.usedCount >= v.maxUses;

                  return (
                    <TableRow key={v.id} className="hover:bg-muted/30 transition-colors">
                      {/* Code Badge with Copy button */}
                      <TableCell className="font-medium">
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
                      </TableCell>

                      {/* Discount Tag */}
                      <TableCell>
                        {renderDiscountBadge(v.discountType, v.discountValue)}
                      </TableCell>

                      {/* Description */}
                      <TableCell className="text-xs text-muted-foreground max-w-[240px] truncate">
                        {v.description || <span className="italic text-muted-foreground/60">—</span>}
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

                      {/* Valid Until */}
                      <TableCell className="text-xs text-muted-foreground">
                        {v.validUntil ? (
                          <span className={isExpired ? "text-destructive font-medium" : ""}>
                            {formatDate(v.validUntil)}
                          </span>
                        ) : (
                          <span className="text-muted-foreground/70">Never</span>
                        )}
                      </TableCell>

                      {/* Action buttons */}
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-muted-foreground hover:text-foreground"
                            onClick={() => openEditModal(v)}
                            title="Edit voucher"
                          >
                            <Pencil className="h-3.5 w-3.5" />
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

      {/* Create / Edit Dialog */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="sm:max-w-[480px]">
          <form onSubmit={handleSubmit}>
            <DialogHeader>
              <DialogTitle className="text-lg font-bold flex items-center gap-2">
                <Ticket className="h-4 w-4 text-primary" />
                {editingVoucher ? `Edit Voucher (${editingVoucher.code})` : "Create New Voucher"}
              </DialogTitle>
              <DialogDescription className="text-xs">
                Configure discount rules, redemption limits, and validity period for this code.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-4 text-xs">
              {/* Voucher Code */}
              <div className="space-y-1.5">
                <Label htmlFor="voucher-code" className="text-xs font-semibold">
                  Voucher Code *
                </Label>
                <Input
                  id="voucher-code"
                  placeholder="e.g. SUMMER50, TEST1RS"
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
                  Alphanumeric characters only. Converted to uppercase automatically.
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

              {/* Discount Type & Value */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="discount-type" className="text-xs font-semibold">
                    Discount Type *
                  </Label>
                  <Select
                    value={formData.discountType}
                    onValueChange={(val: any) =>
                      setFormData((prev) => ({
                        ...prev,
                        discountType: val,
                        // sensible default if switching
                        discountValue: val === "FIXED_TOTAL" ? 1 : val === "PERCENTAGE" ? 20 : 500,
                      }))
                    }
                  >
                    <SelectTrigger id="discount-type" className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="FIXED_TOTAL" className="text-xs">
                        Fixed Total (e.g. ₹1)
                      </SelectItem>
                      <SelectItem value="PERCENTAGE" className="text-xs">
                        Percentage Off (%)
                      </SelectItem>
                      <SelectItem value="FLAT_DISCOUNT" className="text-xs">
                        Flat Off (₹)
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="discount-val" className="text-xs font-semibold">
                    {formData.discountType === "PERCENTAGE"
                      ? "Percentage (%) *"
                      : formData.discountType === "FIXED_TOTAL"
                      ? "Total Final Price (₹) *"
                      : "Discount Amount (₹) *"}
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
                </div>
              </div>

              {/* Limits and Expiration */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="max-uses" className="text-xs font-semibold">
                    Max Redemptions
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
                  <p className="text-[10px] text-muted-foreground">Leave empty for unlimited</p>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="valid-until" className="text-xs font-semibold">
                    Valid Until (Optional)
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

              {/* Active Toggle Switch */}
              <div className="flex items-center justify-between p-3 rounded-lg border border-border/80 bg-muted/20">
                <div className="space-y-0.5">
                  <Label htmlFor="active-toggle" className="text-xs font-semibold cursor-pointer">
                    Enable Voucher Immediately
                  </Label>
                  <p className="text-[10px] text-muted-foreground">
                    Inactive vouchers are rejected during public checkout validation.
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
            </div>

            <DialogFooter className="gap-2 sm:gap-0">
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
                {editingVoucher ? "Save Changes" : "Create Voucher"}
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
