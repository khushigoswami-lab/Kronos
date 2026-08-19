"use client";

import { useChapterContext } from "@/contexts/ChapterContext";
import { AlertCircle } from "lucide-react";
import { MeetingOverview } from "@/components/showrunner/MeetingOverview";
import { MeetingBuildPanel } from "@/components/showrunner/MeetingBuildPanel";
import { PresidentUpdatesPanel } from "@/components/showrunner/PresidentUpdatesPanel";
import { GenerateDeckPanel } from "@/components/ppt/GenerateDeckPanel";
import {
  useAdvanceMeetingBuild,
  useMeetingBuilds,
  useShowrunnerSummary,
  type MeetingBuild,
} from "@/hooks/useShowrunner";

function sortBuildsByMeetingDateDesc(builds: MeetingBuild[]): MeetingBuild[] {
  return [...builds].sort((a, b) => b.meetingDate.localeCompare(a.meetingDate));
}

export default function ShowrunnerPage() {
  const { selectedChapterId: chapterId } = useChapterContext();
  const { data } = useShowrunnerSummary(chapterId ?? null);
  const { data: buildsData } = useMeetingBuilds(chapterId ?? null);
  const advanceBuild = useAdvanceMeetingBuild(chapterId ?? null);
  const isPresident = data?.isPresident ?? false;
  const builds = buildsData?.data ?? [];
  const sortedBuilds = sortBuildsByMeetingDateDesc(builds);
  const selectedBuild =
    sortedBuilds.find((build) => build.status === "BUILDING") ??
    sortedBuilds[0];
  const selectedMeetingDate = selectedBuild?.meetingDate;

  const handleGenerated = async () => {
    if (!selectedMeetingDate) return;
    const buildingBuild = sortedBuilds.find(
      (build) =>
        build.meetingDate === selectedMeetingDate && build.status === "BUILDING",
    );
    if (!buildingBuild) return;
    await advanceBuild.mutateAsync({ buildId: buildingBuild.id, status: "READY" });
  };

  if (!chapterId) {
    return (
      <div className="flex flex-col items-center justify-center py-12">
        <AlertCircle className="h-12 w-12 text-status-warning-text mb-4" aria-hidden="true" />
        <h2 className="text-xl font-semibold mb-2">No Chapter Selected</h2>
        <p className="text-muted-foreground">
          Please select a chapter to view the Showrunner module.
        </p>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-foreground">Showrunner</h1>
        <p className="text-muted-foreground mt-1">
          Run the meeting: review meeting data, generate the deck, build the
          meeting, and keep President-owned data in sync with approval.
        </p>
      </div>

      <div className="space-y-6">
        <MeetingOverview chapterId={chapterId} />

        <GenerateDeckPanel
          meetingDate={selectedMeetingDate}
          onGenerated={handleGenerated}
        />

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          <MeetingBuildPanel chapterId={chapterId} />
          <PresidentUpdatesPanel chapterId={chapterId} isPresident={isPresident} />
        </div>
      </div>
    </div>
  );
}
