"use client";

import { ProfileTab } from "@/components/settings/ProfileTab";
import { BniAutomationTab } from "@/components/settings/BniAutomationTab";
import { SchedulingTab } from "@/components/settings/SchedulingTab";
import { ChapterPPTDefaultsTab } from "@/components/settings/ChapterPPTDefaultsTab";

export default function SettingsPage() {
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
    </div>
  );
}
