"use client";

import { ProfileTab } from "@/components/settings/ProfileTab";
import { ChapterInfoTab } from "@/components/settings/ChapterInfoTab";

export default function SettingsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Settings</h1>
        <p className="text-gray-500">Manage your account and chapter settings</p>
      </div>

      <div className="space-y-6">
        <ProfileTab />
        <ChapterInfoTab />
      </div>
    </div>
  );
}
