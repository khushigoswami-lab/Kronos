"use client";

import { use } from "react";
import SubmissionReview from "./SubmissionReview";

interface PageProps {
  params: Promise<{ id: string }>;
}

export default function ProfileReviewDetailPage({ params }: PageProps) {
  const { id } = use(params);
  return <SubmissionReview id={id} />;
}
