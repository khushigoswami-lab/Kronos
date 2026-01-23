"use client";

import { ProfileTab } from "@/components/settings/ProfileTab";
import { ChapterInfoTab } from "@/components/settings/ChapterInfoTab";
import { BniAutomationTab } from "@/components/settings/BniAutomationTab";

export default function SettingsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Settings</h1>
        <p className="text-gray-500">Manage your account and chapter settings</p>
      </div>

      {/* Profile Section */}
      <div>
        <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">Profile</h2>
        <ProfileTab />
      </div>

      {/* Chapter Information Section */}
      <div>
        <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">Chapter Information</h2>
        <ChapterInfoTab />
      </div>

      {/* BNI Automation Section */}
      <div>
        <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">BNI Automation</h2>
        <BniAutomationTab />
      </div>
    </div>
  );
}
