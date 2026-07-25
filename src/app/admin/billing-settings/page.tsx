"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useBillingSettings, useUpdateBillingSettings } from "@/hooks/useBillingSettings";

export default function AdminBillingSettingsPage() {
  const { data, isLoading, error } = useBillingSettings();
  const updateSettings = useUpdateBillingSettings();
  const [tenureMonths, setTenureMonths] = useState(6);
  const [gracePeriodDays, setGracePeriodDays] = useState(2);

  useEffect(() => {
    if (data?.data) {
      setTenureMonths(data.data.tenureMonths);
      setGracePeriodDays(data.data.gracePeriodDays);
    }
  }, [data]);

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
          <p className="text-destructive text-center">Failed to load billing settings</p>
        </CardContent>
      </Card>
    );
  }

  async function handleSave() {
    try {
      await updateSettings.mutateAsync({ tenureMonths, gracePeriodDays });
      toast.success("Billing settings saved");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save settings");
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-4">
        <Link href="/admin">
          <Button variant="ghost" size="sm">
            <ArrowLeft className="h-4 w-4 mr-2" aria-hidden="true" />
            Back
          </Button>
        </Link>
        <div>
          <h1 className="text-2xl font-bold text-foreground">Billing Settings</h1>
          <p className="text-muted-foreground">
            Controls the renewal cycle and the overdue-lockout grace window for every chapter
          </p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Renewal</CardTitle>
          <CardDescription>
            Applies platform-wide — there are no per-chapter overrides
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-end gap-4">
          <div>
            <Label htmlFor="tenure-months">Subscription tenure (months)</Label>
            <Input
              id="tenure-months"
              type="number"
              min={1}
              value={tenureMonths}
              onChange={(e) => setTenureMonths(Number(e.target.value))}
              className="w-24"
            />
          </div>
          <div>
            <Label htmlFor="grace-period-days">Grace period (days)</Label>
            <Input
              id="grace-period-days"
              type="number"
              min={0}
              value={gracePeriodDays}
              onChange={(e) => setGracePeriodDays(Number(e.target.value))}
              className="w-24"
            />
          </div>
          <Button onClick={handleSave} disabled={updateSettings.isPending}>
            {updateSettings.isPending ? (
              <Loader2 className="h-4 w-4 mr-2 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="h-4 w-4 mr-2" aria-hidden="true" />
            )}
            Save
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
