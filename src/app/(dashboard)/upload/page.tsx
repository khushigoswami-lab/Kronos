"use client";

import { useChapterContext } from "@/contexts/ChapterContext";
import { SmartUploadArea } from "@/components/import/SmartUploadArea";
import { ReportStatusDashboard } from "@/components/import/ReportStatusDashboard";
import { ImportHistory } from "@/components/import/ImportHistory";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export default function UploadPage() {
  const { selectedChapterId, isLoading, selectedChapter } = useChapterContext();

  if (isLoading) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">
          Upload Data
        </h1>
        <div className="animate-pulse space-y-4">
          <div className="h-32 bg-muted rounded-lg" />
          <div className="h-64 bg-muted rounded-lg" />
        </div>
      </div>
    );
  }

  if (!selectedChapterId) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">
          Upload Data
        </h1>
        <Card>
          <CardContent className="py-8">
            <div className="text-center text-muted-foreground">
              Please select a chapter to upload data.
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">
          Upload Data
        </h1>
        {selectedChapter && (
          <p className="text-muted-foreground">
            Importing data for {selectedChapter.name}
          </p>
        )}
      </div>

      {/* Report Status Dashboard - Shows what's missing */}
      <ReportStatusDashboard chapterId={selectedChapterId} />

      {/* Upload Areas */}
      <Tabs defaultValue="smart" className="w-full">
        <TabsList className="grid w-full grid-cols-4">
          <TabsTrigger value="smart">Smart Upload</TabsTrigger>
          <TabsTrigger value="palms">PALMS</TabsTrigger>
          <TabsTrigger value="sponsor">Sponsor</TabsTrigger>
          <TabsTrigger value="slips">Slips Audit</TabsTrigger>
        </TabsList>

        <TabsContent value="smart" className="mt-4">
          <SmartUploadArea
            chapterId={selectedChapterId}
            mode="auto-detect"
          />
        </TabsContent>

        <TabsContent value="palms" className="mt-4">
          <SmartUploadArea
            chapterId={selectedChapterId}
            mode="palms"
            title="PALMS Report Upload"
            description="Upload PALMS reports for month-end data. System needs 6 months (current + 5 past) for current calculations, and 18 months for 12-month evolution tracking."
          />
        </TabsContent>

        <TabsContent value="sponsor" className="mt-4">
          <SmartUploadArea
            chapterId={selectedChapterId}
            mode="sponsor"
            title="Sponsor Report Upload"
            description="Upload weekly sponsor reports to track member sponsorship activity."
          />
        </TabsContent>

        <TabsContent value="slips" className="mt-4">
          <SmartUploadArea
            chapterId={selectedChapterId}
            mode="slips"
            title="Slips Audit Report Upload"
            description="Upload current week's slips audit report for transactions not yet in PALMS."
          />
        </TabsContent>
      </Tabs>

      {/* Import History */}
      <Card>
        <CardHeader>
          <CardTitle>Import History</CardTitle>
        </CardHeader>
        <CardContent>
          <ImportHistory chapterId={selectedChapterId} />
        </CardContent>
      </Card>
    </div>
  );
}
