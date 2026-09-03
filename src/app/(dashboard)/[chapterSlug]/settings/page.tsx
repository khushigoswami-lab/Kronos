"use client";

import { ProfileTab } from "@/components/settings/ProfileTab";
import { ChapterInfoTab } from "@/components/settings/ChapterInfoTab";
import { BniAutomationTab } from "@/components/settings/BniAutomationTab";
import { SchedulingTab } from "@/components/settings/SchedulingTab";
import { ChapterPPTDefaultsTab } from "@/components/settings/ChapterPPTDefaultsTab";
import { WhatsAppSettingsTab } from "@/components/settings/WhatsAppSettingsTab";
import { MeetingAudioCard } from "@/components/audio/MeetingAudioCard";
import { useChapterContext } from "@/contexts/ChapterContext";

export default function SettingsPage() {
  const { selectedChapterId } = useChapterContext();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Settings</h1>
        <p className="text-muted-foreground">Manage your account and chapter settings</p>
      </div>

      {/* Profile Section */}
      <div>
        <h2 className="text-lg font-semibold text-foreground mb-4">Profile</h2>
        <ProfileTab />
      </div>

      {/* Chapter Info Section */}
      <div>
        <h2 className="text-lg font-semibold text-foreground mb-4">Chapter Info</h2>
        <ChapterInfoTab />
      </div>

      {/* BNI Automation Section */}
      <div>
        <h2 className="text-lg font-semibold text-foreground mb-4">BNI Automation</h2>
        <BniAutomationTab />
      </div>

      {/* Scheduling Section */}
      <div>
        <h2 className="text-lg font-semibold text-foreground mb-4">Scheduling</h2>
        <SchedulingTab />
      </div>

      {/* PPT Defaults Section */}
      <div>
        <h2 className="text-lg font-semibold text-foreground mb-4">PPT Defaults</h2>
        <ChapterPPTDefaultsTab />
      </div>

      {/* WhatsApp Cloud API */}
      <div>
        <h2 className="text-lg font-semibold text-foreground mb-4">WhatsApp</h2>
        <WhatsAppSettingsTab />
      </div>

      {/* Meeting Audio Section — Weekly Presentation soundtrack upload */}
      {selectedChapterId && (
        <div>
          <h2 className="text-lg font-semibold text-foreground mb-1">Meeting Audio</h2>
          <p className="text-sm text-muted-foreground mb-4">
            Upload background music for the Weekly Presentation countdown timer. R&amp;T slides are permanently silent.
          </p>
          <MeetingAudioCard chapterId={selectedChapterId} />
        </div>
      )}
    </div>
  );
}
