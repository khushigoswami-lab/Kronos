"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useChapterContext } from "@/contexts/ChapterContext";
import { formatCurrency } from "@/lib/utils";
import { Loader2, Building2, Globe, DollarSign, Clock, User } from "lucide-react";

export function ChapterInfoTab() {
  const { selectedChapter, isLoading, isSuperAdmin } = useChapterContext();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!selectedChapter) {
    return (
      <Card>
        <CardContent className="py-8">
          <p className="text-muted-foreground text-center">
            {isSuperAdmin
              ? "Please select a chapter to view its details"
              : "No chapter assigned"}
          </p>
        </CardContent>
      </Card>
    );
  }

  // Get the chapter admin (first CHAPTER_ADMIN user assigned to this chapter)
  const chapterAdmin = selectedChapter.users?.find(u => u.role === "CHAPTER_ADMIN");

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-3">
          <div className="p-2 bg-status-info rounded-lg">
            <Building2 className="h-5 w-5 text-status-info-text" />
          </div>
          <div>
            <CardTitle>Chapter Information</CardTitle>
            <CardDescription>{selectedChapter.name}</CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Timezone */}
          <div className="flex items-center gap-3">
            <div className="p-2 bg-muted rounded-lg">
              <Clock className="h-4 w-4 text-muted-foreground" />
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Timezone</p>
              <p className="font-medium text-foreground">{selectedChapter.timezone}</p>
            </div>
          </div>

          {/* Currency */}
          <div className="flex items-center gap-3">
            <div className="p-2 bg-muted rounded-lg">
              <Globe className="h-4 w-4 text-muted-foreground" />
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Currency</p>
              <p className="font-medium text-foreground">{selectedChapter.currency}</p>
            </div>
          </div>

          {/* Membership Fee */}
          <div className="flex items-center gap-3">
            <div className="p-2 bg-muted rounded-lg">
              <DollarSign className="h-4 w-4 text-muted-foreground" />
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Membership Fee</p>
              <p className="font-medium text-foreground">
                {formatCurrency(
                  Number(selectedChapter.membershipFee),
                  selectedChapter.currency
                )}
              </p>
            </div>
          </div>

          {/* Chapter Admin */}
          <div className="flex items-center gap-3">
            <div className="p-2 bg-muted rounded-lg">
              <User className="h-4 w-4 text-muted-foreground" />
            </div>
            <div className="min-w-0">
              <p className="text-sm text-muted-foreground">Chapter Admin</p>
              {chapterAdmin ? (
                <div>
                  <p className="font-medium text-foreground truncate">
                    {chapterAdmin.firstName} {chapterAdmin.lastName}
                  </p>
                  <p className="text-xs text-muted-foreground truncate">
                    {chapterAdmin.email}
                  </p>
                </div>
              ) : (
                <p className="font-medium text-muted-foreground">-</p>
              )}
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
