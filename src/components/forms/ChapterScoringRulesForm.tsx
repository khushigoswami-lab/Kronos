"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useChapterScoringRules, useUpdateChapterScoringRules } from "@/hooks/useScoringRules";
import { ScoringRulesDisplay } from "@/components/dashboard/ScoringRulesDisplay";
import { Loader2, Settings, RotateCcw, Save } from "lucide-react";
import { toast } from "sonner";
import type { ScoringRuleData } from "@/hooks/useScoringRules";
import { METRIC_INFO } from "@/lib/validations/scoring-rules";

interface ChapterScoringRulesFormProps {
  chapterId: string;
  chapterName: string;
}

export function ChapterScoringRulesForm({ chapterId, chapterName }: ChapterScoringRulesFormProps) {
  const { data, isLoading, error } = useChapterScoringRules(chapterId);
  const updateRules = useUpdateChapterScoringRules(chapterId);
  const [isEditing, setIsEditing] = useState(false);
  const [editedRules, setEditedRules] = useState<ScoringRuleData[]>([]);

  if (isLoading) {
    return (
      <Card>
        <CardContent className="py-8">
          <div className="flex items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        </CardContent>
      </Card>
    );
  }

  if (error || !data?.data) {
    return (
      <Card>
        <CardContent className="py-8">
          <p className="text-destructive text-center">Failed to load scoring rules</p>
        </CardContent>
      </Card>
    );
  }

  const { rules, totalScoreThresholds, isCustom } = data.data;

  const handleEnableCustomRules = () => {
    setEditedRules([...rules]);
    setIsEditing(true);
  };

  const handleResetToGlobal = async () => {
    if (!confirm("Reset this chapter's scoring rules to global defaults?")) return;

    try {
      await updateRules.mutateAsync({ resetToGlobal: true });
      toast.success("Scoring rules reset to global defaults");
      setIsEditing(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to reset rules");
    }
  };

  const handleSaveRules = async () => {
    try {
      await updateRules.mutateAsync({ rules: editedRules });
      toast.success("Custom scoring rules saved");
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
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-status-info rounded-lg">
              <Settings className="h-5 w-5 text-status-info-text" />
            </div>
            <div>
              <CardTitle>Scoring Rules</CardTitle>
              <CardDescription>
                {isCustom ? "Using custom rules" : "Using global defaults"}
              </CardDescription>
            </div>
          </div>
          <Badge variant={isCustom ? "default" : "secondary"}>
            {isCustom ? "Custom" : "Global"}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {!isEditing ? (
          <>
            <div className="flex gap-2">
              {!isCustom && (
                <Button variant="outline" onClick={handleEnableCustomRules}>
                  <Settings className="h-4 w-4 mr-2" />
                  Enable Custom Rules
                </Button>
              )}
              {isCustom && (
                <>
                  <Button variant="outline" onClick={handleEnableCustomRules}>
                    <Settings className="h-4 w-4 mr-2" />
                    Edit Rules
                  </Button>
                  <Button
                    variant="outline"
                    onClick={handleResetToGlobal}
                    disabled={updateRules.isPending}
                  >
                    <RotateCcw className="h-4 w-4 mr-2" />
                    Reset to Global
                  </Button>
                </>
              )}
            </div>

            <Dialog>
              <DialogTrigger asChild>
                <Button variant="ghost" className="text-sm">
                  View Current Rules
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-4xl max-h-[80vh] overflow-y-auto">
                <DialogHeader>
                  <DialogTitle>Scoring Rules - {chapterName}</DialogTitle>
                  <DialogDescription>
                    {isCustom ? "Custom scoring rules" : "Global default rules"}
                  </DialogDescription>
                </DialogHeader>
                <ScoringRulesDisplay
                  rules={rules}
                  totalScoreThresholds={totalScoreThresholds}
                  isCustom={isCustom}
                  chapterName={chapterName}
                />
              </DialogContent>
            </Dialog>
          </>
        ) : (
          <div className="space-y-6">
            <div className="flex justify-between">
              <Button variant="outline" onClick={() => setIsEditing(false)}>
                Cancel
              </Button>
              <Button onClick={handleSaveRules} disabled={updateRules.isPending}>
                {updateRules.isPending ? (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                ) : (
                  <Save className="h-4 w-4 mr-2" />
                )}
                Save Custom Rules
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
  );
}
