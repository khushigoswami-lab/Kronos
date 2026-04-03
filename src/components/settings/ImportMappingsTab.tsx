"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useChapterContext } from "@/contexts/ChapterContext";
import { Loader2, Upload, FileSpreadsheet, FileText } from "lucide-react";

export function ImportMappingsTab() {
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
              ? "Please select a chapter to view import settings"
              : "No chapter assigned"}
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Import Overview */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-3">
            <div className="p-2 bg-status-success rounded-lg">
              <Upload className="h-5 w-5 text-status-success-text" />
            </div>
            <div>
              <CardTitle>Data Import Settings</CardTitle>
              <CardDescription>
                Configuration for importing member activity data
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground mb-4">
            The Traffic Lights Report system imports data from BNI report files.
            Below are the expected file formats and column mappings.
          </p>
        </CardContent>
      </Card>

      {/* PALMS Report */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <FileSpreadsheet className="h-5 w-5 text-status-info-text" />
              <div>
                <CardTitle className="text-lg">PALMS Report</CardTitle>
                <CardDescription>Required - Primary activity data source</CardDescription>
              </div>
            </div>
            <Badge>Required</Badge>
          </div>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              The PALMS (Personal Activity Logging & Measurement System) report from BNI Connect
              contains member attendance, 1-2-1s, CEUs, referrals, and TYFCB data.
            </p>
            <div>
              <h4 className="font-medium mb-2">Expected Columns:</h4>
              <ul className="text-sm text-muted-foreground space-y-1 list-disc list-inside">
                <li><code className="bg-muted px-1 rounded">First Name</code> - Member first name</li>
                <li><code className="bg-muted px-1 rounded">Last Name</code> - Member last name</li>
                <li><code className="bg-muted px-1 rounded">Company</code> - Company name</li>
                <li><code className="bg-muted px-1 rounded">% Present</code> - Attendance percentage</li>
                <li><code className="bg-muted px-1 rounded">1-2-1s</code> - One-to-one meetings count</li>
                <li><code className="bg-muted px-1 rounded">CEUs</code> - Continuing education units</li>
                <li><code className="bg-muted px-1 rounded">Referrals</code> - Total referrals given</li>
                <li><code className="bg-muted px-1 rounded">TYFCB ($)</code> - Thank You For Closed Business amount</li>
              </ul>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* SLIPS Report */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <FileText className="h-5 w-5 text-status-info-text" />
              <div>
                <CardTitle className="text-lg">SLIPS Report</CardTitle>
                <CardDescription>Optional - Visitor tracking data</CardDescription>
              </div>
            </div>
            <Badge variant="outline">Optional</Badge>
          </div>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              The SLIPS report contains visitor invitation data for each member.
            </p>
            <div>
              <h4 className="font-medium mb-2">Expected Columns:</h4>
              <ul className="text-sm text-muted-foreground space-y-1 list-disc list-inside">
                <li><code className="bg-muted px-1 rounded">Inviting Member Name</code> - Full name of inviting member</li>
                <li><code className="bg-muted px-1 rounded">Total</code> or row count per member - Visitor count</li>
              </ul>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Sponsors Report */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <FileText className="h-5 w-5 text-status-warning-text" />
              <div>
                <CardTitle className="text-lg">Sponsors Report</CardTitle>
                <CardDescription>Optional - Member sponsorship data</CardDescription>
              </div>
            </div>
            <Badge variant="outline">Optional</Badge>
          </div>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              The Sponsors report tracks new member sponsorships.
            </p>
            <div>
              <h4 className="font-medium mb-2">Expected Columns:</h4>
              <ul className="text-sm text-muted-foreground space-y-1 list-disc list-inside">
                <li><code className="bg-muted px-1 rounded">Sponsor</code> - Full name of sponsoring member</li>
                <li>Row count per sponsor determines sponsorship count</li>
              </ul>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* File Format Notes */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">File Format Requirements</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="text-sm text-muted-foreground space-y-2">
            <li className="flex items-start gap-2">
              <span className="font-medium">•</span>
              <span>Supported formats: <code className="bg-muted px-1 rounded">.xls</code>, <code className="bg-muted px-1 rounded">.xlsx</code></span>
            </li>
            <li className="flex items-start gap-2">
              <span className="font-medium">•</span>
              <span>Data should start from the first row (no header rows before data)</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="font-medium">•</span>
              <span>Member names must match between reports for proper data correlation</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="font-medium">•</span>
              <span>Files are processed securely and data is stored only for your chapter</span>
            </li>
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
