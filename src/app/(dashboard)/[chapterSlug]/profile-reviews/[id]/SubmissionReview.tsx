"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { useChapterContext } from "@/contexts/ChapterContext";
import { useProfileSubmission, useReviewSubmission } from "@/hooks/useProfileSubmissions";
import { computeSubmissionDiff } from "@/lib/profile-reviews/computeSubmissionDiff";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  ArrowLeft,
  Loader2,
  AlertCircle,
  CheckCircle,
  XCircle,
} from "lucide-react";

// Keys must match the DB column names used in submittedData (profilePayload.ts)
// and in MemberProfile (currentProfile).
const FIELD_LABELS: Record<string, string> = {
  displayFirstName: "Display First Name",
  displayLastName: "Display Last Name",
  companyName: "Company Name",
  phoneNumber: "Phone Number",
  email: "Email",
  bniCategory: "BNI Category",
  presentingCategory: "Display Category",
  joinDate: "Join Date",
  productsServices: "Products / Services",
  businessDescription: "Business Description",
  specificAsk: "Specific Ask",
  generalAsk: "General Ask",
  specificGive: "Specific Give",
  officeAddressLine1: "Office Address Line 1",
  officeAddressLine2: "Office Address Line 2",
  officeArea: "Office Area",
  officeCity: "Office City",
  officeState: "Office State",
  officeCountry: "Office Country",
  officeMapsLink: "Office Maps Link",
  residenceAddressLine1: "Residence Address Line 1",
  residenceAddressLine2: "Residence Address Line 2",
  residenceArea: "Residence Area",
  residenceCity: "Residence City",
  residenceState: "Residence State",
  residenceCountry: "Residence Country",
  residenceMapsLink: "Residence Maps Link",
  memberPhotoUrl: "Member Photo",
  companyLogoUrl: "Company Logo",
  productServiceVideo: "Product/Service Video",
  productPhotos: "Product Photos",
  dateOfBirth: "Date of Birth",
  bloodGroup: "Blood Group",
  maritalStatus: "Marital Status",
  spouseDetails: "Spouse Details",
  childrenDetails: "Children Details",
  parentsDetails: "Parents Details",
};

const FILE_FIELDS = ["memberPhotoUrl", "companyLogoUrl", "productServiceVideo", "productPhotos"];
const PERSON_FIELDS = ["spouseDetails", "childrenDetails", "parentsDetails"];

function formatPersonField(value: any): string {
  if (!value) return "—";
  if (typeof value === "string") return value;
  if (Array.isArray(value)) {
    return value.map((item: any) => {
      if (typeof item === "string") return item;
      const parts = [item.name, item.age && `Age: ${item.age}`, item.relation].filter(Boolean);
      return parts.join(", ");
    }).join("; ") || "—";
  }
  const parts = [value.name, value.age && `Age: ${value.age}`, value.relation].filter(Boolean);
  return parts.join(", ") || "—";
}

function renderFieldValue(field: string, value: any): React.ReactNode {
  if (value === null || value === undefined || value === "") return <span className="text-muted-foreground">—</span>;

  if (FILE_FIELDS.includes(field)) {
    if (field === "productPhotos" && Array.isArray(value)) {
      return (
        <div className="flex gap-2 flex-wrap">
          {value.map((url: string, i: number) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={i} src={url} alt={`Product photo ${i + 1}`} width={80} height={80} className="rounded border object-cover" />
          ))}
        </div>
      );
    }
    if (field === "productServiceVideo") {
      return (
        <a href={value} target="_blank" rel="noopener noreferrer" className="text-status-info-text underline break-all">
          {value}
        </a>
      );
    }
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={value} alt={FIELD_LABELS[field] ?? field} width={80} height={80} className="rounded border object-cover" />;
  }

  if (PERSON_FIELDS.includes(field)) return <span>{formatPersonField(value)}</span>;

  return <span>{String(value)}</span>;
}

interface SubmissionReviewProps {
  id: string;
}

export default function SubmissionReview({ id }: SubmissionReviewProps) {
  const params = useParams();
  const { data: session } = useSession();
  const { selectedChapterId: chapterId, selectedChapter } = useChapterContext();
  const chapterSlug = (params?.chapterSlug as string) || selectedChapter?.slug || "kronos";
  const { data, isLoading, error } = useProfileSubmission(chapterId ?? null, id);
  const reviewMutation = useReviewSubmission();
  // A refused review (e.g. media owned by someone else) lists the offending fields.
  const reviewErrorFields = (reviewMutation.error as { fields?: unknown } | null | undefined)?.fields;
  const affectedFields = Array.isArray(reviewErrorFields)
    ? reviewErrorFields.filter((field): field is string => typeof field === "string")
    : [];
  const [showRejectForm, setShowRejectForm] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const reviewProfile = data?.data as { memberProfileId?: unknown } | undefined;
  const profileId = typeof reviewProfile?.memberProfileId === "string" ? reviewProfile.memberProfileId : null;
  const consolidationHistory = useQuery({
    queryKey: ["profile-consolidation-history", chapterId, profileId],
    queryFn: async () => {
      const response = await fetch(`/api/chapters/${chapterId}/profiles/${profileId}/history`);
      if (!response.ok) throw new Error("Failed to load retained profile history");
      return response.json() as Promise<{
        data: {
          consolidated: boolean;
          draftChoice: string;
          sourceHistory: Array<{ id: string; source: string; triggeredAt: string; kind: string; entityKind?: string; revision?: number }>;
        };
      }>;
    },
    enabled: Boolean(chapterId && profileId),
  });

  if (!chapterId) {
    return (
      <div className="flex flex-col items-center justify-center py-12">
        <AlertCircle className="h-12 w-12 text-status-warning-text mb-4" aria-hidden="true" />
        <h2 className="text-xl font-semibold mb-2">No Chapter Selected</h2>
        <p className="text-muted-foreground">Please select a chapter to review submissions.</p>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" aria-hidden="true" />
      </div>
    );
  }

  if (error || !data?.data) {
    return (
      <div className="text-center py-12">
        <p className="text-destructive mb-4">Failed to load submission</p>
        <Link href={`/${chapterSlug}/profile-reviews`}>
          <Button variant="outline">Back to Reviews</Button>
        </Link>
      </div>
    );
  }

  const submission = data.data;
  const currentProfile = data.currentProfile || {};
  const submittedData = submission.submittedData || {};
  const diff = computeSubmissionDiff(
    submittedData as Record<string, unknown>,
    currentProfile as Record<string, unknown>,
  );
  const isSuperAdmin = session?.user?.role === "SUPER_ADMIN";
  const isChapterAdmin = session?.user?.role === "CHAPTER_ADMIN" && session?.user?.chapterId === chapterId;
  const isVp = session?.user?.designations?.some((d) => ["vice-president", "vp"].includes(d));
  const canApproveReject = isSuperAdmin || isChapterAdmin || isVp;

  const isReviewed = submission.status !== "PENDING";

  const allFields = Array.from(
    new Set([...Object.keys(FIELD_LABELS)])
  ).filter((field) => field in submittedData || field in currentProfile);

  const handleApprove = () => {
    reviewMutation.mutate({ chapterId, id, action: "approve" });
  };

  const handleReject = () => {
    if (!rejectReason.trim()) return;
    reviewMutation.mutate({ chapterId, id, action: "reject", rejectReason: rejectReason.trim() });
    setShowRejectForm(false);
  };

  return (
    <div>
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <Link href={`/${chapterSlug}/profile-reviews`}>
          <Button variant="ghost" size="sm" className="transition-colors duration-150">
            <ArrowLeft className="h-4 w-4 mr-2" aria-hidden="true" />
            Back
          </Button>
        </Link>
        <div className="text-right">
          <h1 className="text-2xl font-bold text-foreground">
            {submission.member.firstName} {submission.member.lastName}
          </h1>
          <p className="text-sm text-muted-foreground">
            Submitted {new Date(submission.submittedAt).toLocaleDateString()}
          </p>
        </div>
      </div>

      {/* Already reviewed banner */}
      {isReviewed && (
        <div
          className={`rounded-lg p-4 mb-6 flex items-center gap-3 ${
            submission.status === "APPROVED"
              ? "bg-status-success text-status-success-text"
              : "bg-status-error text-status-error-text"
          }`}
        >
          {submission.status === "APPROVED" ? (
            <CheckCircle className="h-5 w-5" aria-hidden="true" />
          ) : (
            <XCircle className="h-5 w-5" aria-hidden="true" />
          )}
          <div>
            <p className="font-medium">
              {submission.status === "APPROVED" ? "Approved" : "Rejected"}
              {submission.reviewer && (
                <> by {submission.reviewer.firstName} {submission.reviewer.lastName}</>
              )}
            </p>
            {submission.reviewedAt && (
              <p className="text-sm opacity-75">
                {new Date(submission.reviewedAt).toLocaleDateString()}
              </p>
            )}
            {submission.rejectReason && (
              <p className="text-sm mt-1">Reason: {submission.rejectReason}</p>
            )}
          </div>
        </div>
      )}

      {consolidationHistory.data?.data.consolidated && (
        <section aria-label="Retained source profile history" className="rounded-lg border border-border bg-muted/30 p-4 mb-6">
          <h2 className="font-medium text-foreground">Retained source profile history</h2>
          <p className="text-sm text-muted-foreground mt-1">
            Source records remain preserved. A canonical profile update requires its own current verification.
          </p>
          <p className="text-sm text-muted-foreground mt-2">
            Draft choice: {consolidationHistory.data.data.draftChoice}
          </p>
          <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
            {consolidationHistory.data.data.sourceHistory.map((snapshot) => (
              <li key={snapshot.id}>
                {snapshot.kind === "PRESERVATION" ? snapshot.entityKind : "Legacy"} revision {snapshot.revision ?? "—"}
                {" · "}{new Date(snapshot.triggeredAt).toLocaleDateString()}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Diff table */}
      <div className="border rounded-lg overflow-hidden mb-6">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-muted border-b">
              <th className="text-left p-3 font-medium text-muted-foreground w-1/4">Field</th>
              <th className="text-left p-3 font-medium text-muted-foreground w-5/12">Current</th>
              <th className="text-left p-3 font-medium text-muted-foreground w-5/12">Submitted</th>
            </tr>
          </thead>
          <tbody>
            {allFields.map((field) => {
              const isChanged = !!diff[field];
              return (
                <tr
                  key={field}
                  className={`border-b last:border-0 ${
                    isChanged
                      ? "bg-status-warning"
                      : ""
                  }`}
                >
                  <td className="p-3 font-medium text-foreground align-top">
                    {FIELD_LABELS[field] || field}
                    {isChanged && (
                      <Badge className="ml-2 bg-status-warning text-status-warning-text text-xs">
                        changed
                      </Badge>
                    )}
                  </td>
                  <td className="p-3 text-muted-foreground align-top break-words">
                    {renderFieldValue(field, currentProfile[field])}
                  </td>
                  <td className="p-3 text-foreground align-top break-words">
                    {renderFieldValue(field, submittedData[field])}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Action buttons (only for pending) */}
      {!isReviewed && (
        canApproveReject ? (
          <div className="flex items-center gap-3">
            <Button
              onClick={handleApprove}
              disabled={reviewMutation.isPending}
              className="bg-status-success-text hover:bg-status-success-text/85 text-white"
            >
              {reviewMutation.isPending ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" aria-hidden="true" />
              ) : (
                <CheckCircle className="h-4 w-4 mr-2" aria-hidden="true" />
              )}
              Approve
            </Button>
            {!showRejectForm ? (
              <Button
                variant="outline"
                onClick={() => setShowRejectForm(true)}
                className="border-destructive/30 text-destructive hover:bg-destructive/10"
              >
                <XCircle className="h-4 w-4 mr-2" aria-hidden="true" />
                Reject
              </Button>
            ) : (
              <div className="flex items-start gap-2 flex-1">
                <textarea
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="Reason for rejection..."
                  className="flex-1 border border-border rounded-md p-2 text-sm resize-none h-20 bg-card text-foreground"
                />
                <div className="flex flex-col gap-1">
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={handleReject}
                    disabled={!rejectReason.trim() || reviewMutation.isPending}
                  >
                    {reviewMutation.isPending && (
                      <Loader2 className="h-3 w-3 mr-1 animate-spin" aria-hidden="true" />
                    )}
                    Confirm
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setShowRejectForm(false);
                      setRejectReason("");
                    }}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-lg border border-border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
            View-only mode. Approving or rejecting submissions requires Vice President or Chapter Admin access.
          </div>
        )
      )}

      {/* Mutation error */}
      {reviewMutation.isError && (
        <div role="alert" className="text-destructive text-sm mt-3">
          <p>{reviewMutation.error?.message || "An error occurred"}</p>
          {affectedFields.length > 0 && (
            <p>Affected fields: {affectedFields.map(field => FIELD_LABELS[field] || field).join(", ")}</p>
          )}
        </div>
      )}
    </div>
  );
}
