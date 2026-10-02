"use client";

import { useState } from "react";
import { useChapterContext } from "@/contexts/ChapterContext";
import { useMemberProfiles, useGenerateProfiles } from "@/hooks/useMemberProfiles";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Loader2, Copy, Check, Users } from "lucide-react";

export default function ProfilesPage() {
  const { selectedChapter } = useChapterContext();
  const { data, isLoading } = useMemberProfiles(selectedChapter?.id || null);
  const generateProfiles = useGenerateProfiles();
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  const profiles = data?.data || [];
  const baseUrl = typeof window !== "undefined" ? window.location.origin : "";

  const filteredProfiles = profiles.filter((p) => {
    const name = `${p.member.firstName} ${p.member.lastName}`.toLowerCase();
    const company = p.member.company.toLowerCase();
    return name.includes(search.toLowerCase()) || company.includes(search.toLowerCase());
  });

  const copyLink = (memberId: string, id: string) => {
    if (!selectedChapter?.slug) return;
    navigator.clipboard.writeText(
      `${baseUrl}/profile/${selectedChapter.slug}/${memberId}`,
    );
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleGenerate = () => {
    if (selectedChapter?.id) {
      generateProfiles.mutate(selectedChapter.id);
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Member Profiles</h1>
          <p className="text-sm text-gray-400 mt-1">
            Generate and manage profile links for members to fill in their details.
          </p>
        </div>
        <Button onClick={handleGenerate} disabled={generateProfiles.isPending}>
          {generateProfiles.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          <Users className="mr-2 h-4 w-4" />
          Generate Profile Links
        </Button>
      </div>

      {generateProfiles.isSuccess && (
        <div className="bg-green-900/30 border border-green-700 rounded-lg p-3 text-green-300 text-sm">
          {generateProfiles.data.message}
        </div>
      )}

      <Input
        placeholder="Search by name or company..."
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className="max-w-sm"
      />

      {filteredProfiles.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center">
            <Users className="h-12 w-12 text-gray-500 mx-auto mb-4" />
            <p className="text-gray-400">
              {profiles.length === 0
                ? 'No profile links generated yet. Click "Generate Profile Links" to create them.'
                : "No profiles match your search."}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3">
          {filteredProfiles.map((profile) => (
            <Card key={profile.id}>
              <CardContent className="py-4 flex items-center justify-between">
                <div className="flex items-center gap-4">
                  <div>
                    <p className="font-medium text-white">
                      {profile.member.firstName} {profile.member.lastName}
                    </p>
                    <p className="text-sm text-gray-400">{profile.member.company}</p>
                  </div>
                  {profile._count.submissions > 0 && (
                    <Badge variant="secondary" className="bg-yellow-900/50 text-yellow-300">
                      {profile._count.submissions} pending
                    </Badge>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <code className="text-xs text-gray-500 hidden md:block">
                    /profile/{selectedChapter?.slug}/{profile.memberId}
                  </code>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => copyLink(profile.memberId, profile.id)}
                  >
                    {copiedId === profile.id ? (
                      <Check className="h-4 w-4 text-green-400" />
                    ) : (
                      <Copy className="h-4 w-4" />
                    )}
                    {copiedId === profile.id ? "Copied" : "Copy Link"}
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
