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
        <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
      </div>
    );
  }

  if (!selectedChapter) {
    return (
      <Card>
        <CardContent className="py-8">
          <p className="text-gray-500 dark:text-gray-400 text-center">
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
          <div className="p-2 bg-purple-100 dark:bg-purple-900 rounded-lg">
            <Building2 className="h-5 w-5 text-purple-600 dark:text-purple-400" />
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
            <div className="p-2 bg-gray-100 dark:bg-gray-800 rounded-lg">
              <Clock className="h-4 w-4 text-gray-600 dark:text-gray-400" />
            </div>
            <div>
              <p className="text-sm text-gray-500 dark:text-gray-400">Timezone</p>
              <p className="font-medium text-gray-900 dark:text-white">{selectedChapter.timezone}</p>
            </div>
          </div>

          {/* Currency */}
          <div className="flex items-center gap-3">
            <div className="p-2 bg-gray-100 dark:bg-gray-800 rounded-lg">
              <Globe className="h-4 w-4 text-gray-600 dark:text-gray-400" />
            </div>
            <div>
              <p className="text-sm text-gray-500 dark:text-gray-400">Currency</p>
              <p className="font-medium text-gray-900 dark:text-white">{selectedChapter.currency}</p>
            </div>
          </div>

          {/* Membership Fee */}
          <div className="flex items-center gap-3">
            <div className="p-2 bg-gray-100 dark:bg-gray-800 rounded-lg">
              <DollarSign className="h-4 w-4 text-gray-600 dark:text-gray-400" />
            </div>
            <div>
              <p className="text-sm text-gray-500 dark:text-gray-400">Membership Fee</p>
              <p className="font-medium text-gray-900 dark:text-white">
                {formatCurrency(
                  Number(selectedChapter.membershipFee),
                  selectedChapter.currency
                )}
              </p>
            </div>
          </div>

          {/* Chapter Admin */}
          <div className="flex items-center gap-3">
            <div className="p-2 bg-gray-100 dark:bg-gray-800 rounded-lg">
              <User className="h-4 w-4 text-gray-600 dark:text-gray-400" />
            </div>
            <div className="min-w-0">
              <p className="text-sm text-gray-500 dark:text-gray-400">Chapter Admin</p>
              {chapterAdmin ? (
                <div>
                  <p className="font-medium text-gray-900 dark:text-white truncate">
                    {chapterAdmin.firstName} {chapterAdmin.lastName}
                  </p>
                  <p className="text-xs text-gray-500 dark:text-gray-400 truncate">
                    {chapterAdmin.email}
                  </p>
                </div>
              ) : (
                <p className="font-medium text-gray-500 dark:text-gray-400">-</p>
              )}
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
