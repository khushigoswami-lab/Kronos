"use client";

import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useChapterContext } from "@/contexts/ChapterContext";
import { useProfileSubmission, useReviewSubmission } from "@/hooks/useMemberProfiles";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Loader2, ArrowLeft, Check, X, ExternalLink } from "lucide-react";
import { parseMapsLink } from "@/lib/maps-link";

// Human-readable field labels
const FIELD_LABELS: Record<string, string> = {
  displayFirstName: "Display First Name",
  displayLastName: "Display Last Name",
  companyName: "Company Name",
  phoneNumber: "Phone Number",
  email: "Email",
  joinDate: "Join Date",
  bniCategory: "BNI Category",
  presentingCategory: "Display Category",
  productsServices: "Products / Services",
  businessDescription: "Business Description",
  specificAsk: "Specific Ask",
  generalAsk: "General Ask",
  specificGive: "Specific Give",
  officeAddressLine1: "Office Address Line 1",
  officeAddressLine2: "Office Address Line 2",
  officeArea: "Office Area / Locality",
  officeCity: "Office City",
  officeState: "Office State",
  officeCountry: "Office Country",
  officeMapsLink: "Office (Google Maps)",
  memberPhotoUrl: "Member Photo",
  companyLogoUrl: "Company Logo",
  productServiceVideo: "Product/Service Video",
  productPhotos: "Product Photos",
  dateOfBirth: "Date of Birth",
  maritalStatus: "Marital Status",
  hasChildren: "Children",
  childrenDetails: "Children Details",
  hasParents: "Parents",
  parentsDetails: "Parents Details",
  spouseDetails: "Spouse Details",
  residenceAddressLine1: "Residence Address Line 1",
  residenceAddressLine2: "Residence Address Line 2",
  residenceArea: "Residence Area / Locality",
  residenceCity: "Residence City",
  residenceState: "Residence State",
  residenceCountry: "Residence Country",
  residenceMapsLink: "Residence (Google Maps)",
};

function isMapsLinkField(key: string): boolean {
  return key === "officeMapsLink" || key === "residenceMapsLink";
}

function MapsLinkCell({ value }: { value: string }) {
  const parsed = parseMapsLink(value);
  // If we recognised it, build a clean canonical Maps URL we can link to.
  // For URL-kind we just use the raw URL; for coords we synthesize a search.
  // For plus_code we use plus.codes.
  let href: string;
  let summary: string;
  if (parsed && parsed.kind === "coords") {
    href = `https://www.google.com/maps?q=${parsed.lat.toFixed(6)},${parsed.lng.toFixed(6)}`;
    summary = `${parsed.lat.toFixed(4)}°, ${parsed.lng.toFixed(4)}°`;
  } else if (parsed && parsed.kind === "plus_code") {
    href = `https://plus.codes/${encodeURIComponent(parsed.code)}`;
    summary = `Plus Code ${parsed.code}`;
  } else {
    href = value;
    // Truncate long URLs for readability.
    summary = value.length > 60 ? value.slice(0, 57) + "…" : value;
  }
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 text-blue-400 hover:text-blue-300 hover:underline break-all"
    >
      <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{summary}</span>
    </a>
  );
}

function formatValue(key: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (key.includes("Url") || key.includes("Video")) return String(value);
  if (key === "productPhotos" && Array.isArray(value)) return `${value.length} photos`;
  if (key === "joinDate" || key === "dateOfBirth") {
    try {
      return new Date(String(value)).toLocaleDateString();
    } catch {
      return String(value);
    }
  }
  return String(value);
}

function isImageField(key: string): boolean {
  return key === "memberPhotoUrl" || key === "companyLogoUrl";
}

export default function SubmissionDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { selectedChapter } = useChapterContext();
  const chapterId = selectedChapter?.id || null;
  const { data, isLoading } = useProfileSubmission(chapterId, id);
  const reviewMutation = useReviewSubmission();
  const [reviewNote, setReviewNote] = useState("");

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
      </div>
    );
  }

  const submission = data?.data;
  if (!submission) {
    return (
      <div className="p-6 text-center text-gray-400">Submission not found.</div>
    );
  }

  const submittedData = submission.submittedData as Record<string, unknown>;
  const currentProfile = submission.memberProfile as Record<string, unknown>;
  const member = submission.memberProfile.member;

  // photoCropX/Y/Zoom are positioning metadata for the member photo — admins
  // review the photo itself, not the numeric crop coordinates. Hide them so
  // the diff table stays focused on member-typed content.
  const HIDDEN_FROM_DIFF = new Set(["photoCropX", "photoCropY", "photoCropZoom"]);
  const allFields = Object.keys(submittedData).filter((k) => !HIDDEN_FROM_DIFF.has(k));

  const handleReview = (status: "APPROVED" | "REJECTED") => {
    if (!chapterId) return;
    reviewMutation.mutate(
      { chapterId, id, data: { status, reviewNote: reviewNote || undefined } },
      { onSuccess: () => router.push("/profiles/submissions") }
    );
  };

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Button variant="outline" size="sm" onClick={() => router.back()}>
            <ArrowLeft className="h-4 w-4 mr-1" /> Back
          </Button>
          <div>
            <h1 className="text-xl font-bold text-white">
              {member.firstName} {member.lastName}
            </h1>
            <p className="text-sm text-gray-400">
              Submitted {new Date(submission.submittedAt).toLocaleString()}
            </p>
          </div>
        </div>
        <Badge
          variant="secondary"
          className={
            submission.status === "PENDING"
              ? "bg-yellow-900/50 text-yellow-300"
              : submission.status === "APPROVED"
              ? "bg-green-900/50 text-green-300"
              : "bg-red-900/50 text-red-300"
          }
        >
          {submission.status}
        </Badge>
      </div>

      {/* Comparison Table */}
      <Card>
        <CardHeader>
          <CardTitle>Current vs Submitted</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-700">
                  <th className="text-left py-3 px-4 text-yellow-400 font-medium w-1/4">Field</th>
                  <th className="text-left py-3 px-4 text-gray-400 font-medium w-[37.5%]">Current</th>
                  <th className="text-left py-3 px-4 text-gray-400 font-medium w-[37.5%]">Submitted</th>
                </tr>
              </thead>
              <tbody>
                {allFields.map((key) => {
                  const currentVal = currentProfile[key];
                  const submittedVal = submittedData[key];
                  const changed = JSON.stringify(currentVal) !== JSON.stringify(submittedVal);

                  return (
                    <tr
                      key={key}
                      className={`border-b border-gray-800 ${
                        changed ? "bg-amber-900/10" : ""
                      }`}
                    >
                      <td className="py-3 px-4 font-medium text-white">
                        {FIELD_LABELS[key] || key}
                        {changed && (
                          <Badge className="ml-2 text-xs bg-yellow-700/50 text-yellow-300">
                            changed
                          </Badge>
                        )}
                      </td>
                      <td className="py-3 px-4 text-gray-300">
                        {isImageField(key) && currentVal ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={String(currentVal)} alt={key} className="h-16 w-16 object-cover rounded" />
                        ) : isMapsLinkField(key) && currentVal ? (
                          <MapsLinkCell value={String(currentVal)} />
                        ) : (
                          formatValue(key, currentVal)
                        )}
                      </td>
                      <td className="py-3 px-4 text-gray-300">
                        {isImageField(key) && submittedVal ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={String(submittedVal)} alt={key} className="h-16 w-16 object-cover rounded" />
                        ) : isMapsLinkField(key) && submittedVal ? (
                          <MapsLinkCell value={String(submittedVal)} />
                        ) : (
                          formatValue(key, submittedVal)
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Review Actions */}
      {submission.status === "PENDING" && (
        <Card>
          <CardContent className="py-4 space-y-4">
            <div className="space-y-2">
              <label className="text-sm text-gray-400">Review Note (optional)</label>
              <textarea
                value={reviewNote}
                onChange={(e) => setReviewNote(e.target.value)}
                rows={2}
                className="flex w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                placeholder="Add a note about your decision..."
              />
            </div>
            <div className="flex gap-3">
              <Button
                onClick={() => handleReview("APPROVED")}
                disabled={reviewMutation.isPending}
                className="bg-green-600 hover:bg-green-700"
              >
                {reviewMutation.isPending ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Check className="mr-2 h-4 w-4" />
                )}
                Approve
              </Button>
              <Button
                onClick={() => handleReview("REJECTED")}
                disabled={reviewMutation.isPending}
                variant="outline"
                className="border-red-600 text-red-400 hover:bg-red-900/30"
              >
                <X className="mr-2 h-4 w-4" />
                Reject
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
