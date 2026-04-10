"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { ProfileForm } from "@/components/forms/ProfileForm";
import { Loader2, CheckCircle } from "lucide-react";

export default function PublicProfilePage() {
  const { token } = useParams<{ token: string }>();
  const [profile, setProfile] = useState<Record<string, unknown> | null>(null);
  const [members, setMembers] = useState<{ id: string; firstName: string; lastName: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    async function fetchProfile() {
      try {
        const res = await fetch(`/api/profile/${token}`);
        if (!res.ok) {
          if (res.status === 404) {
            setError("Profile link not found or expired.");
          } else {
            setError("Failed to load profile.");
          }
          return;
        }
        const json = await res.json();
        setProfile(json.data);
        setMembers(json.members || []);
      } catch {
        setError("Failed to load profile.");
      } finally {
        setLoading(false);
      }
    }
    if (token) fetchProfile();
  }, [token]);

  const handleSubmit = async (data: Record<string, unknown>) => {
    setSubmitting(true);
    try {
      const res = await fetch(`/api/profile/${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) {
        const err = await res.json();
        alert(err.error || "Submission failed");
        return;
      }
      setSubmitted(true);
    } catch {
      alert("Submission failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-900">
        <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-900">
        <div className="text-center">
          <div className="w-16 h-16 bg-red-600 rounded-full flex items-center justify-center mx-auto mb-4">
            <span className="text-white font-bold text-2xl">!</span>
          </div>
          <p className="text-gray-300 text-lg">{error}</p>
        </div>
      </div>
    );
  }

  if (submitted) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-900">
        <div className="text-center space-y-4">
          <CheckCircle className="h-16 w-16 text-green-500 mx-auto" />
          <h2 className="text-2xl font-bold text-white">Profile Submitted!</h2>
          <p className="text-gray-400">
            Your profile has been submitted for review. You will be notified once it is approved.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-900 py-8 px-4">
      <div className="max-w-2xl mx-auto">
        {/* Header */}
        <div className="text-center mb-8">
          <div className="w-16 h-16 bg-red-600 rounded-full flex items-center justify-center mx-auto">
            <span className="text-white font-bold text-2xl">BNI</span>
          </div>
          <h1 className="mt-4 text-2xl font-bold text-white">Member Profile</h1>
          <p className="mt-1 text-sm text-gray-400">
            Fill in your details below. Fields marked with <span className="text-red-500">*</span> are required.
          </p>
        </div>

        {/* Profile Form */}
        <ProfileForm
          profileToken={token}
          defaultValues={profile as Record<string, unknown>}
          members={members}
          onSubmit={handleSubmit}
          isLoading={submitting}
        />
      </div>
    </div>
  );
}
