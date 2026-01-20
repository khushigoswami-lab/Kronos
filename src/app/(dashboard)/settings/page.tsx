"use client";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ProfileTab } from "@/components/settings/ProfileTab";
import { ChapterInfoTab } from "@/components/settings/ChapterInfoTab";
import { ScoringRulesTab } from "@/components/settings/ScoringRulesTab";
import { ImportMappingsTab } from "@/components/settings/ImportMappingsTab";
import { User, Building2, Settings, Upload } from "lucide-react";

export default function SettingsPage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Settings</h1>
        <p className="text-gray-500">Manage your account and chapter settings</p>
      </div>

      <Tabs defaultValue="profile" className="space-y-4">
        <TabsList className="grid grid-cols-4 w-full max-w-2xl">
          <TabsTrigger value="profile" className="flex items-center gap-2">
            <User className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Profile</span>
          </TabsTrigger>
          <TabsTrigger value="chapter" className="flex items-center gap-2">
            <Building2 className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Chapter</span>
          </TabsTrigger>
          <TabsTrigger value="scoring" className="flex items-center gap-2">
            <Settings className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Scoring</span>
          </TabsTrigger>
          <TabsTrigger value="import" className="flex items-center gap-2">
            <Upload className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Import</span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="profile">
          <ProfileTab />
        </TabsContent>

        <TabsContent value="chapter">
          <ChapterInfoTab />
        </TabsContent>

        <TabsContent value="scoring">
          <ScoringRulesTab />
        </TabsContent>

        <TabsContent value="import">
          <ImportMappingsTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
