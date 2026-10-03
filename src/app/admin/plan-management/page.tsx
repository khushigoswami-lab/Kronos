"use client";

import { useState } from "react";
import { Loader2, Plus, Pencil, Trash2, Tag } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  useModules,
  useCreateModule,
  useUpdateModule,
  useDeleteModule,
  useAddSubFeature,
  useDeleteSubFeature,
  type Module,
} from "@/hooks/useModules";
import { formatCurrency } from "@/lib/utils";
import { PagePlanMapEditor } from "@/components/admin/PagePlanMapEditor";
import { SettingsVisibilityCard } from "@/components/settings/SettingsVisibilityCard";

export default function AdminPlanManagementPage() {
  const { data, isLoading, error } = useModules();
  const createModule = useCreateModule();
  const updateModule = useUpdateModule();
  const deleteModule = useDeleteModule();
  const addSubFeature = useAddSubFeature();
  const deleteSubFeature = useDeleteSubFeature();

  const [editingModuleId, setEditingModuleId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<{ name: string; price: string; status: "ACTIVE" | "INACTIVE" }>({
    name: "",
    price: "",
    status: "ACTIVE",
  });
  const [newFeatureName, setNewFeatureName] = useState<Record<string, string>>({});
  const [isCreating, setIsCreating] = useState(false);
  const [createForm, setCreateForm] = useState({ key: "", name: "", price: "" });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" aria-hidden="true" />
      </div>
    );
  }

  if (error || !data?.data) {
    return (
      <Card>
        <CardContent className="py-8">
          <p className="text-center text-destructive">Failed to load plans</p>
        </CardContent>
      </Card>
    );
  }

  function startEditing(module: Module) {
    setEditingModuleId(module.id);
    setEditForm({
      name: module.name,
      price: String(module.billingModel === "ONE_TIME_PER_CHAPTER" ? (module.oneTimePricePaise ?? 0) / 100 : module.pricePerMemberPerTenure),
      status: module.status,
    });
  }

  async function saveEdit(moduleId: string) {
    try {
      await updateModule.mutateAsync({
        id: moduleId,
        data: {
          name: editForm.name,
          ...(data?.data.find(m => m.id === moduleId)?.billingModel === "ONE_TIME_PER_CHAPTER" ? { oneTimePricePaise: Math.round(Number(editForm.price) * 100) } : { pricePerMemberPerTenure: Number(editForm.price) }),
          status: editForm.status,
        },
      });
      toast.success("Plan updated");
      setEditingModuleId(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update plan");
    }
  }

  async function handleDeleteModule(moduleId: string) {
    try {
      await deleteModule.mutateAsync(moduleId);
      toast.success("Plan deleted");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete plan");
    }
  }

  async function handleAddFeature(moduleId: string) {
    const name = newFeatureName[moduleId]?.trim();
    if (!name) return;
    try {
      await addSubFeature.mutateAsync({ moduleId, data: { name } });
      setNewFeatureName((prev) => ({ ...prev, [moduleId]: "" }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to add feature");
    }
  }

  async function handleDeleteFeature(moduleId: string, subFeatureId: string) {
    try {
      await deleteSubFeature.mutateAsync({ moduleId, subFeatureId });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to remove feature");
    }
  }

  async function handleCreateModule() {
    try {
      await createModule.mutateAsync({
        key: createForm.key,
        name: createForm.name,
        pricePerMemberPerTenure: Number(createForm.price),
      });
      toast.success("Plan created");
      setIsCreating(false);
      setCreateForm({ key: "", name: "", price: "" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create plan");
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Plan Management</h1>
          <p className="text-muted-foreground">
            Manage purchasable plans, features, and which pages each module unlocks
          </p>
        </div>
        <Button onClick={() => setIsCreating((v) => !v)}>
          <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
          Add Plan
        </Button>
      </div>

      <PagePlanMapEditor />

      <SettingsVisibilityCard />

      {isCreating && (
        <Card>
          <CardContent className="flex flex-wrap items-end gap-3 py-4">
            <div>
              <Label htmlFor="new-plan-key">Key</Label>
              <Input
                id="new-plan-key"
                value={createForm.key}
                onChange={(e) => setCreateForm((f) => ({ ...f, key: e.target.value }))}
              />
            </div>
            <div>
              <Label htmlFor="new-plan-name">Name</Label>
              <Input
                id="new-plan-name"
                value={createForm.name}
                onChange={(e) => setCreateForm((f) => ({ ...f, name: e.target.value }))}
              />
            </div>
            <div>
              <Label htmlFor="new-plan-price">Price (INR / member / 6mo)</Label>
              <Input
                id="new-plan-price"
                type="number"
                value={createForm.price}
                onChange={(e) => setCreateForm((f) => ({ ...f, price: e.target.value }))}
              />
            </div>
            <Button onClick={handleCreateModule} disabled={createModule.isPending}>
              Save
            </Button>
          </CardContent>
        </Card>
      )}

      {data.data.map((module) => (
        <Card key={module.id}>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="rounded-lg bg-muted p-2">
                  <Tag className="h-5 w-5 text-primary" aria-hidden="true" />
                </div>
                <div>
                  <CardTitle>{module.name}</CardTitle>
                  <p className="text-sm text-muted-foreground">
                    {module.billingModel === "ONE_TIME_PER_CHAPTER" ? `${formatCurrency((module.oneTimePricePaise ?? 0) / 100, module.currency)} / chapter / once` : module.pricePerMemberPerTenure === 0
                      ? "Free"
                      : `${formatCurrency(module.pricePerMemberPerTenure, module.currency)} / member / 6 mo`}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant={module.status === "ACTIVE" ? "default" : "secondary"}>
                  {module.status}
                </Badge>
                <Button size="sm" variant="outline" onClick={() => startEditing(module)}>
                  <Pencil className="h-4 w-4" aria-hidden="true" />
                </Button>
                <Button size="sm" variant="outline" onClick={() => handleDeleteModule(module.id)}>
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {editingModuleId === module.id && (
              <div className="flex flex-wrap items-end gap-3 rounded-md border border-border p-3">
                <div>
                  <Label htmlFor={`edit-name-${module.id}`}>Name</Label>
                  <Input
                    id={`edit-name-${module.id}`}
                    value={editForm.name}
                    onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))}
                  />
                </div>
                <div>
                  <Label htmlFor={`edit-price-${module.id}`}>{module.billingModel === "ONE_TIME_PER_CHAPTER" ? "Price (INR / chapter / once)" : "Price (INR / member / full six-month tenure)"}</Label>
                  <Input
                    id={`edit-price-${module.id}`}
                    type="number"
                    value={editForm.price}
                    onChange={(e) => setEditForm((f) => ({ ...f, price: e.target.value }))}
                  />
                </div>
                <Button
                  size="sm"
                  onClick={() =>
                    setEditForm((f) => ({ ...f, status: f.status === "ACTIVE" ? "INACTIVE" : "ACTIVE" }))
                  }
                  variant="outline"
                >
                  Toggle status ({editForm.status})
                </Button>
                <Button size="sm" onClick={() => saveEdit(module.id)} disabled={updateModule.isPending}>
                  Save
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setEditingModuleId(null)}>
                  Cancel
                </Button>
              </div>
            )}

            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Sub-features
              </p>
              <ul className="mt-2 space-y-1">
                {module.subFeatures.map((feature) => (
                  <li key={feature.id} className="flex items-center justify-between text-sm">
                    <span>{feature.name}</span>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => handleDeleteFeature(module.id, feature.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex items-center gap-2">
                <Input
                  placeholder="New feature name"
                  value={newFeatureName[module.id] ?? ""}
                  onChange={(e) =>
                    setNewFeatureName((prev) => ({ ...prev, [module.id]: e.target.value }))
                  }
                  className="max-w-xs"
                />
                <Button size="sm" onClick={() => handleAddFeature(module.id)}>
                  Add feature
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
