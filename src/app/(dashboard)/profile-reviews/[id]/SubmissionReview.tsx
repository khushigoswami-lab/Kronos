"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useChapterContext } from "@/contexts/ChapterContext";
import { useProfileSubmission, useReviewSubmission } from "@/hooks/useProfileSubmissions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  ArrowLeft,
  Loader2,
  AlertCircle,
  CheckCircle,
  XCircle,
} from "lucide-react";

const FIELD_LABELS: Record<string, string> = {
  displayFirstName: "Display First Name",
  displayLastName: "Display Last Name",
  companyName: "Company Name",
  phone: "Phone Number",
  email: "Email",
  bniCategory: "BNI Category",
  presentingCategory: "Presenting Category",
  joinDate: "Join Date",
  productsServices: "Products / Services",
  businessDescription: "Business Description",
  officeAddress: "Office Address",
  residenceAddress: "Residence Address",
  photoUrl: "Member Photo",
  companyLogoUrl: "Company Logo",
  videoUrl: "Product/Service Video",
  productPhotos: "Product Photos",
  dateOfBirth: "Date of Birth",
  maritalStatus: "Marital Status",
  spouse: "Spouse Details",
  children: "Children Details",
  parents: "Parents Details",
};

const FILE_FIELDS = ["photoUrl", "companyLogoUrl", "videoUrl", "productPhotos"];
const ADDRESS_FIELDS = ["officeAddress", "residenceAddress"];
const PERSON_FIELDS = ["spouse", "children", "parents"];

function formatAddress(addr: any): string {
  if (!addr) return "—";
  if (typeof addr === "string") return addr;
  const parts = [addr.line1, addr.line2, addr.city, addr.state, addr.zip, addr.country].filter(Boolean);
  return parts.join(", ") || "—";
}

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
  if (value === null || value === undefined || value === "") return <span className="text-gray-400">—</span>;

  if (FILE_FIELDS.includes(field)) {
    if (field === "productPhotos" && Array.isArray(value)) {
      return (
        <div className="flex gap-2 flex-wrap">
          {value.map((url: string, i: number) => (
            <Image key={i} src={url} alt={`Product photo ${i + 1}`} width={80} height={80} className="rounded border object-cover" />
          ))}
        </div>
      );
    }
    if (field === "videoUrl") {
      return (
        <a href={value} target="_blank" rel="noopener noreferrer" className="text-blue-600 underline break-all">
          {value}
        </a>
      );
    }
    return <Image src={value} alt={field} width={80} height={80} className="rounded border object-cover" />;
  }

  if (ADDRESS_FIELDS.includes(field)) return <span>{formatAddress(value)}</span>;
  if (PERSON_FIELDS.includes(field)) return <span>{formatPersonField(value)}</span>;

  return <span>{String(value)}</span>;
}

interface SubmissionReviewProps {
  id: string;
}

export default function SubmissionReview({ id }: SubmissionReviewProps) {
  const { selectedChapterId: chapterId } = useChapterContext();
  const { data, isLoading, error } = useProfileSubmission(chapterId ?? null, id);
  const reviewMutation = useReviewSubmission();
  const [showRejectForm, setShowRejectForm] = useState(false);
  const [rejectReason, setRejectReason] = useState("");

  if (!chapterId) {
    return (
      <div className="flex flex-col items-center justify-center py-12">
        <AlertCircle className="h-12 w-12 text-yellow-500 mb-4" aria-hidden="true" />
        <h2 className="text-xl font-semibold mb-2">No Chapter Selected</h2>
        <p className="text-gray-500">Please select a chapter to review submissions.</p>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-gray-400" aria-hidden="true" />
      </div>
    );
  }

  if (error || !data?.data) {
    return (
      <div className="text-center py-12">
        <p className="text-red-500 mb-4">Failed to load submission</p>
        <Link href="/profile-reviews">
          <Button variant="outline">Back to Reviews</Button>
        </Link>
      </div>
    );
  }

  const submission = data.data;
  const currentProfile = data.currentProfile || {};
  const submittedData = { ...submission.data, ...submission.files };
  const diff: Record<string, boolean> = submission.diff || {};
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
        <Link href="/profile-reviews">
          <Button variant="ghost" size="sm" className="transition-colors duration-150">
            <ArrowLeft className="h-4 w-4 mr-2" aria-hidden="true" />
            Back
          </Button>
        </Link>
        <div className="text-right">
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
            {submission.member.firstName} {submission.member.lastName}
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Submitted {new Date(submission.createdAt).toLocaleDateString()}
          </p>
        </div>
      </div>

      {/* Already reviewed banner */}
      {isReviewed && (
        <div
          className={`rounded-lg p-4 mb-6 flex items-center gap-3 ${
            submission.status === "APPROVED"
              ? "bg-emerald-50 dark:bg-emerald-900/20 text-emerald-800 dark:text-emerald-300"
              : "bg-red-50 dark:bg-red-900/20 text-red-800 dark:text-red-300"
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

      {/* Diff table */}
      <div className="border rounded-lg overflow-hidden mb-6">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-50 dark:bg-gray-800/50 border-b">
              <th className="text-left p-3 font-medium text-gray-600 dark:text-gray-300 w-1/4">Field</th>
              <th className="text-left p-3 font-medium text-gray-600 dark:text-gray-300 w-5/12">Current</th>
              <th className="text-left p-3 font-medium text-gray-600 dark:text-gray-300 w-5/12">Submitted</th>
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
                      ? "bg-amber-50 dark:bg-amber-900/10"
                      : ""
                  }`}
                >
                  <td className="p-3 font-medium text-gray-700 dark:text-gray-300 align-top">
                    {FIELD_LABELS[field] || field}
                    {isChanged && (
                      <Badge className="ml-2 bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300 text-xs">
                        changed
                      </Badge>
                    )}
                  </td>
                  <td className="p-3 text-gray-600 dark:text-gray-400 align-top break-words">
                    {renderFieldValue(field, currentProfile[field])}
                  </td>
                  <td className="p-3 text-gray-900 dark:text-white align-top break-words">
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
        <div className="flex items-center gap-3">
          <Button
            onClick={handleApprove}
            disabled={reviewMutation.isPending}
            className="bg-emerald-600 hover:bg-emerald-700 text-white"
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
              className="border-red-300 text-red-600 hover:bg-red-50 dark:border-red-700 dark:text-red-400 dark:hover:bg-red-900/20"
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
                className="flex-1 border rounded-md p-2 text-sm resize-none h-20 dark:bg-gray-800 dark:border-gray-700 dark:text-white"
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
      )}

      {/* Mutation error */}
      {reviewMutation.isError && (
        <p className="text-red-500 text-sm mt-3">
          {reviewMutation.error?.message || "An error occurred"}
        </p>
      )}
    </div>
  );
}
