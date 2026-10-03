"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useGlobalScoringRules, useUpdateGlobalScoringRules } from "@/hooks/useScoringRules";
import { ScoringRulesDisplay } from "@/components/dashboard/ScoringRulesDisplay";
import { ArrowLeft, Settings, Save, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { METRIC_INFO } from "@/lib/validations/scoring-rules";
import type { ScoringRuleData } from "@/hooks/useScoringRules";
import { RoleDefaultsPanel } from "@/components/admin/RoleDefaultsPanel";

export default function AdminSettingsPage() {
  return <div className="space-y-6"><ScoringSettings /><RoleDefaultsPanel /></div>;
}

function ScoringSettings() {
  const { data, isLoading, error } = useGlobalScoringRules();
  const updateRules = useUpdateGlobalScoringRules();
  const [isEditing, setIsEditing] = useState(false);
  const [editedRules, setEditedRules] = useState<ScoringRuleData[]>([]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" aria-hidden="true" />
      </div>
    );
  }

  if (error || !data?.data) {
    return (
      <div>
        <div className="flex items-center gap-4 mb-4">
          <Link href="/admin">
            <Button variant="ghost" size="sm" className="transition-colors duration-150">
              <ArrowLeft className="h-4 w-4 mr-2" aria-hidden="true" />
              Back
            </Button>
          </Link>
          <h1 className="text-2xl font-bold text-foreground">Global Settings</h1>
        </div>
        <Card>
          <CardContent className="py-8">
            <p className="text-destructive text-center">Failed to load global scoring rules</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const { rules, totalScoreThresholds } = data.data;

  const handleStartEditing = () => {
    setEditedRules([...rules]);
    setIsEditing(true);
  };

  const handleSaveRules = async () => {
    try {
      await updateRules.mutateAsync({ rules: editedRules });
      toast.success("Global scoring rules saved");
      setIsEditing(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save rules");
    }
  };

  const handleUpdateThreshold = (
    metricIndex: number,
    thresholdIndex: number,
    field: "minValue" | "score",
    value: number
  ) => {
    const newRules = [...editedRules];
    const thresholds = [...newRules[metricIndex].thresholds];
    thresholds[thresholdIndex] = { ...thresholds[thresholdIndex], [field]: value };
    newRules[metricIndex] = { ...newRules[metricIndex], thresholds };
    setEditedRules(newRules);
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-4">
          <Link href="/admin">
            <Button variant="ghost" size="sm" className="transition-colors duration-150">
              <ArrowLeft className="h-4 w-4 mr-2" aria-hidden="true" />
              Back
            </Button>
          </Link>
          <div>
            <h1 className="text-2xl font-bold text-foreground">Global Settings</h1>
            <p className="text-muted-foreground">Configure default scoring rules for all chapters</p>
          </div>
        </div>
      </div>

      <Card className="mb-4">
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-status-info rounded-lg">
                <Settings className="h-5 w-5 text-status-info-text" aria-hidden="true" />
              </div>
              <div>
                <CardTitle>Global Scoring Rules</CardTitle>
                <CardDescription>
                  These rules apply to all chapters without custom rules
                </CardDescription>
              </div>
            </div>
            <Badge variant="secondary">Global Default</Badge>
          </div>
        </CardHeader>
        <CardContent>
          {!isEditing ? (
            <div className="flex gap-2">
              <Button onClick={handleStartEditing} className="transition-colors duration-150">
                <Settings className="h-4 w-4 mr-2" aria-hidden="true" />
                Edit Global Rules
              </Button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex justify-between">
                <Button
                  variant="outline"
                  onClick={() => setIsEditing(false)}
                  className="transition-colors duration-150"
                >
                  Cancel
                </Button>
                <Button
                  onClick={handleSaveRules}
                  disabled={updateRules.isPending}
                  className="transition-colors duration-150"
                >
                  {updateRules.isPending ? (
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" aria-hidden="true" />
                  ) : (
                    <Save className="h-4 w-4 mr-2" aria-hidden="true" />
                  )}
                  Save Global Rules
                </Button>
              </div>

              <div className="space-y-4">
                {editedRules.map((rule, metricIndex) => (
                  <div key={rule.metricName} className="border rounded-lg p-4">
                    <div className="flex items-center justify-between mb-3">
                      <h4 className="font-medium">
                        {METRIC_INFO[rule.metricName as keyof typeof METRIC_INFO]?.label || rule.metricName}
                      </h4>
                      <Badge variant="outline">Max: {rule.maxScore} pts</Badge>
                    </div>
                    <div className="space-y-2">
                      {rule.thresholds.map((threshold, thresholdIndex) => (
                        <div
                          key={thresholdIndex}
                          className="flex items-center gap-4 text-sm"
                        >
                          <div className="flex items-center gap-2">
                            <Label className="w-16 text-right">Min:</Label>
                            <Input
                              type="number"
                              step="0.1"
                              value={threshold.minValue}
                              onChange={(e) =>
                                handleUpdateThreshold(
                                  metricIndex,
                                  thresholdIndex,
                                  "minValue",
                                  parseFloat(e.target.value) || 0
                                )
                              }
                              className="w-20"
                            />
                          </div>
                          <div className="flex items-center gap-2">
                            <Label className="w-16 text-right">Score:</Label>
                            <Input
                              type="number"
                              value={threshold.score}
                              onChange={(e) =>
                                handleUpdateThreshold(
                                  metricIndex,
                                  thresholdIndex,
                                  "score",
                                  parseInt(e.target.value) || 0
                                )
                              }
                              className="w-20"
                            />
                          </div>
                          <div
                            className="w-4 h-4 rounded"
                            style={{ backgroundColor: threshold.color }}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Current Rules Display */}
      {!isEditing && (
        <ScoringRulesDisplay
          rules={rules}
          totalScoreThresholds={totalScoreThresholds}
        />
      )}
    </div>
  );
}
