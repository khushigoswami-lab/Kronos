"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useChapterContext } from "@/contexts/ChapterContext";
import { formatCurrency } from "@/lib/utils";
import { Loader2, Building2, Globe, DollarSign, Clock } from "lucide-react";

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
          <p className="text-gray-500 text-center">
            {isSuperAdmin
              ? "Please select a chapter to view its details"
              : "No chapter assigned"}
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Chapter Overview Card */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-purple-100 rounded-lg">
                <Building2 className="h-5 w-5 text-purple-600" />
              </div>
              <div>
                <CardTitle>{selectedChapter.name}</CardTitle>
                <CardDescription>{selectedChapter.slug}</CardDescription>
              </div>
            </div>
            <Badge variant={selectedChapter.status === "ACTIVE" ? "default" : "secondary"}>
              {selectedChapter.status}
            </Badge>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Timezone */}
            <div className="flex items-start gap-3">
              <div className="p-2 bg-gray-100 rounded-lg">
                <Clock className="h-4 w-4 text-gray-600" />
              </div>
              <div>
                <p className="text-sm text-gray-500">Timezone</p>
                <p className="font-medium">{selectedChapter.timezone}</p>
              </div>
            </div>

            {/* Currency */}
            <div className="flex items-start gap-3">
              <div className="p-2 bg-gray-100 rounded-lg">
                <Globe className="h-4 w-4 text-gray-600" />
              </div>
              <div>
                <p className="text-sm text-gray-500">Currency</p>
                <p className="font-medium">{selectedChapter.currency}</p>
              </div>
            </div>

            {/* Membership Fee */}
            <div className="flex items-start gap-3">
              <div className="p-2 bg-gray-100 rounded-lg">
                <DollarSign className="h-4 w-4 text-gray-600" />
              </div>
              <div>
                <p className="text-sm text-gray-500">Membership Fee</p>
                <p className="font-medium">
                  {formatCurrency(
                    Number(selectedChapter.membershipFee),
                    selectedChapter.currency
                  )}
                </p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Member Stats */}
      {selectedChapter._count && (
        <Card>
          <CardHeader>
            <CardTitle>Chapter Statistics</CardTitle>
            <CardDescription>Overview of chapter membership</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="text-center p-4 bg-blue-50 rounded-lg">
                <div className="text-2xl font-bold text-blue-600">
                  {selectedChapter._count.members}
                </div>
                <div className="text-sm text-gray-600">Total Members</div>
              </div>
              <div className="text-center p-4 bg-green-50 rounded-lg">
                <div className="text-2xl font-bold text-green-600">
                  {selectedChapter._count.users || 0}
                </div>
                <div className="text-sm text-gray-600">Admins</div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {isSuperAdmin && (
        <Card>
          <CardContent className="py-4">
            <p className="text-sm text-gray-500">
              To edit chapter details, go to{" "}
              <a
                href={`/admin/chapters/${selectedChapter.id}`}
                className="text-blue-600 hover:underline"
              >
                Admin → Chapters → {selectedChapter.name}
              </a>
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
