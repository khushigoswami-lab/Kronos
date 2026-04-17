"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import {
  ArrowLeft,
  User,
  Briefcase,
  Heart,
  Plus,
  Trash2,
  CheckCircle2,
  Loader2,
  Search,
  ChevronDown,
  Info,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { FileUpload } from "./FileUpload";
import { AddressField } from "./AddressField";
import { OtpModal } from "./OtpModal";
import { DatePicker } from "@/components/ui/date-picker";

interface AddressData {
  line1?: string;
  line2?: string;
  area?: string;
  city?: string;
  state?: string;
  country?: string;
  lat?: number;
  lng?: number;
}

interface ChildData {
  name: string;
  dob: string;
}

interface MemberOption {
  id: string;
  name: string;
}

interface FormData {
  displayFirstName: string;
  displayLastName: string;
  companyName: string;
  phone: string;
  email: string;
  bniCategory: string;
  presentingCategory: string;
  joinDate: string;
  productsServices: string;
  businessDescription: string;
  officeAddress: AddressData;
  photoUrl: string;
  companyLogoUrl: string;
  videoUrl: string;
  productPhotos: string[];
  dateOfBirth: string;
  maritalStatus: "" | "MARRIED" | "UNMARRIED";
  spouse: Record<string, string>;
  children: ChildData[];
  parents: Record<string, string>;
  residenceAddress: AddressData;
}

const EMPTY_FORM: FormData = {
  displayFirstName: "",
  displayLastName: "",
  companyName: "",
  phone: "",
  email: "",
  bniCategory: "",
  presentingCategory: "",
  joinDate: "",
  productsServices: "",
  businessDescription: "",
  officeAddress: {},
  photoUrl: "",
  companyLogoUrl: "",
  videoUrl: "",
  productPhotos: [],
  dateOfBirth: "",
  maritalStatus: "",
  spouse: {},
  children: [],
  parents: {},
  residenceAddress: {},
};

interface ProfileFormProps {
  token: string;
  chapterName: string;
  preSelectedMemberId?: string;
}

export function ProfileForm({
  token,
  chapterName,
  preSelectedMemberId,
}: ProfileFormProps) {
  const router = useRouter();
  const [members, setMembers] = useState<MemberOption[]>([]);
  const [membersLoading, setMembersLoading] = useState(true);
  const [selectedMemberId, setSelectedMemberId] = useState(preSelectedMemberId || "");
  const [selectedMemberName, setSelectedMemberName] = useState("");
  const [memberEmail, setMemberEmail] = useState("");
  const [form, setForm] = useState<FormData>(EMPTY_FORM);
  const [showOtp, setShowOtp] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");
  const [loadingProfile, setLoadingProfile] = useState(false);

  // Member dropdown state
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [memberSearch, setMemberSearch] = useState("");
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Toggle states for personal sections
  const [hasChildren, setHasChildren] = useState(false);
  const [hasParents, setHasParents] = useState(false);

  // Fetch members list on mount
  useEffect(() => {
    async function loadMembers() {
      try {
        const res = await fetch(`/api/public/${token}/members`);
        if (!res.ok) throw new Error("Failed to load members");
        const { data } = await res.json();
        const mapped = data.map((m: { id: string; firstName: string; lastName: string }) => ({
          id: m.id,
          name: `${m.firstName} ${m.lastName}`.trim(),
        }));
        setMembers(mapped);

        // Set name for pre-selected member
        if (preSelectedMemberId) {
          const found = mapped.find((m: MemberOption) => m.id === preSelectedMemberId);
          if (found) setSelectedMemberName(found.name);
        }
      } catch {
        setError("Failed to load members list");
      } finally {
        setMembersLoading(false);
      }
    }
    loadMembers();
  }, [token, preSelectedMemberId]);

  // Close dropdown on outside click
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  // Fetch profile data when member is selected
  const fetchProfile = useCallback(async (memberId: string) => {
    setLoadingProfile(true);
    setError("");
    try {
      const res = await fetch(`/api/public/${token}/members/${memberId}/profile`);
      if (!res.ok) throw new Error("Failed to load profile");
      const { data } = await res.json();

      setForm({
        displayFirstName: data.displayFirstName || "",
        displayLastName: data.displayLastName || "",
        companyName: data.companyName || "",
        phone: data.phoneNumber || data.phone || "",
        email: data.email || "",
        bniCategory: data.bniCategory || "",
        presentingCategory: data.presentingCategory || "",
        joinDate: data.joinDate || "",
        productsServices: data.productsServices || "",
        businessDescription: data.businessDescription || "",
        officeAddress: data.officeAddress || {},
        photoUrl: data.photoUrl || "",
        companyLogoUrl: data.companyLogoUrl || "",
        videoUrl: data.videoUrl || "",
        productPhotos: data.productPhotos || [],
        dateOfBirth: data.dateOfBirth || "",
        maritalStatus: data.maritalStatus || "",
        spouse: data.spouse || {},
        children: data.children || [],
        parents: data.parents || {},
        residenceAddress: data.residenceAddress || {},
      });
      setMemberEmail(data.email || "");
      setHasChildren(Array.isArray(data.children) && data.children.length > 0);
      setHasParents(!!(data.parents?.motherName || data.parents?.fatherName));
    } catch {
      setError("Failed to load profile data");
    } finally {
      setLoadingProfile(false);
    }
  }, [token]);

  // Load profile for pre-selected member on mount
  useEffect(() => {
    if (preSelectedMemberId) {
      fetchProfile(preSelectedMemberId);
    }
  }, [preSelectedMemberId, fetchProfile]);

  function handleSelectMember(member: MemberOption) {
    setSelectedMemberId(member.id);
    setSelectedMemberName(member.name);
    setDropdownOpen(false);
    setMemberSearch("");
    fetchProfile(member.id);
  }

  const filteredMembers = memberSearch
    ? members.filter((m) => m.name.toLowerCase().includes(memberSearch.toLowerCase()))
    : members;

  function update<K extends keyof FormData>(field: K, value: FormData[K]) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  function handleSubmitClick() {
    // Basic validation
    if (!selectedMemberId) {
      setError("Please select your name first");
      return;
    }
    if (!form.displayFirstName.trim()) {
      setError("Display First Name is required");
      return;
    }
    if (!form.displayLastName.trim()) {
      setError("Display Last Name is required");
      return;
    }
    if (!form.companyName.trim()) {
      setError("Company Name is required");
      return;
    }
    if (!form.presentingCategory.trim()) {
      setError("Display Category is required");
      return;
    }
    setError("");
    setShowOtp(true);
  }

  async function handleVerified(otpCode: string) {
    setShowOtp(false);
    setSubmitting(true);
    setError("");

    try {
      const payload = {
        ...form,
        maritalStatus: form.maritalStatus || undefined,
        hasChildren,
        children: hasChildren ? form.children : undefined,
        hasParentsDetails: hasParents,
        parents: hasParents ? form.parents : undefined,
        officeAddress:
          Object.values(form.officeAddress).some((v) => v)
            ? form.officeAddress
            : undefined,
        residenceAddress:
          Object.values(form.residenceAddress).some((v) => v)
            ? form.residenceAddress
            : undefined,
        spouse:
          form.maritalStatus === "MARRIED" &&
          Object.values(form.spouse).some((v) => v)
            ? form.spouse
            : undefined,
        otpCode,
      };

      const res = await fetch(
        `/api/public/${token}/members/${selectedMemberId}/profile`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Submission failed");
      }

      setSubmitted(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Submission failed");
    } finally {
      setSubmitting(false);
    }
  }

  // Shared input class
  const inputClass =
    "w-full rounded-lg border border-border px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring/30 focus:border-primary/50 transition-all bg-card";

  // Success state
  if (submitted) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen px-4">
        <div className="bg-card rounded-2xl shadow-lg p-8 max-w-md w-full text-center">
          <div className="w-16 h-16 rounded-full bg-status-success flex items-center justify-center mx-auto mb-4">
            <CheckCircle2 className="w-8 h-8 text-status-success-text" />
          </div>
          <h2 className="text-xl font-bold text-foreground mb-2">
            Profile Submitted!
          </h2>
          <p className="text-sm text-muted-foreground mb-6">
            Your profile has been submitted for review. You&apos;ll be notified
            once it&apos;s approved.
          </p>
          <button
            type="button"
            onClick={() => router.push(`/profile/${token}`)}
            className="w-full py-3 rounded-xl bg-primary hover:bg-primary/85 text-primary-foreground font-semibold text-sm transition-colors"
          >
            Back to Members
          </button>
        </div>

        {/* Footer */}
        <div className="mt-8 flex flex-col items-center gap-2">
          <p className="text-[10px] uppercase tracking-widest text-muted-foreground">
            Powered by
          </p>
          <a
            href="https://technodoc.in"
            target="_blank"
            rel="noopener noreferrer"
          >
            <img
              src="/images/TechnoDoc-Logo.png"
              alt="TechnoDoc Solutions"
              className="h-12 bg-white rounded-lg p-1 opacity-60 hover:opacity-100 transition-opacity"
            />
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col min-h-screen">
      {/* Header */}
      <div className="sticky top-0 z-20 bg-card border-b border-border shadow-sm">
        <div className="max-w-3xl xl:max-w-4xl 2xl:max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex items-center justify-between">
            <img
              src="/images/chapter-logo.png"
              alt="Chapter Logo"
              className="h-14 sm:h-16 w-auto object-contain bg-white rounded-lg p-1"
              onError={(e) => {
                (e.target as HTMLImageElement).style.display = "none";
              }}
            />
            <div className="text-center">
              <h1 className="text-xl sm:text-2xl font-bold text-foreground">
                Member Profile
              </h1>
              <p className="text-xs text-muted-foreground mt-0.5">{selectedMemberName || "Select a member"}</p>
            </div>
            <img
              src="/images/bni-logo.png"
              alt="BNI"
              className="h-10 sm:h-12 w-auto object-contain"
              onError={(e) => {
                (e.target as HTMLImageElement).style.display = "none";
              }}
            />
          </div>
        </div>
      </div>

      {/* Form Content */}
      <div className="flex-1 max-w-3xl xl:max-w-4xl 2xl:max-w-5xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-6 space-y-8">
        {/* ===================== SECTION 1: BNI DETAILS ===================== */}
        <section className="bg-card rounded-2xl shadow-sm border border-border overflow-hidden">
          <div className="flex items-center gap-2.5 px-6 py-4 border-b border-border">
            <div className="p-1.5 rounded-lg bg-primary/10">
              <Briefcase className="w-4 h-4 text-primary" />
            </div>
            <h2 className="text-base font-bold text-foreground">BNI Details</h2>
          </div>

          <div className="px-6 py-5 space-y-5">
            {/* Name as per BNI Connect — Member Selector Dropdown */}
            <div>
              <label className="block text-sm font-medium text-foreground mb-1">
                Name as per BNI Connect <span className="text-primary">*</span>
              </label>
              <div className="relative" ref={dropdownRef}>
                {dropdownOpen ? (
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    <input
                      type="text"
                      value={memberSearch}
                      onChange={(e) => setMemberSearch(e.target.value)}
                      placeholder="Search or select a name..."
                      className="w-full pl-9 pr-10 py-2.5 rounded-lg border border-primary/50 ring-2 ring-ring/30 text-sm text-foreground placeholder:text-muted-foreground bg-card focus:outline-none"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={() => { setDropdownOpen(false); setMemberSearch(""); }}
                      className="absolute right-3 top-1/2 -translate-y-1/2"
                    >
                      <ChevronDown className="w-4 h-4 text-muted-foreground rotate-180" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setDropdownOpen(true)}
                    className="w-full flex items-center justify-between rounded-lg border border-border hover:border-border px-3 py-2.5 text-sm text-left transition-all bg-card"
                  >
                    <span className={selectedMemberName ? "text-foreground" : "text-muted-foreground"}>
                      {selectedMemberName || "Search or select a name..."}
                    </span>
                    <ChevronDown className="w-4 h-4 text-muted-foreground" />
                  </button>
                )}

                {dropdownOpen && (
                  <div className="absolute z-30 mt-1 w-full bg-card border border-border rounded-xl shadow-lg max-h-64 overflow-hidden">
                    {/* Member list */}
                    <div className="max-h-60 overflow-y-auto">
                      {filteredMembers.map((member) => (
                        <button
                          key={member.id}
                          type="button"
                          onClick={() => handleSelectMember(member)}
                          className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm text-left hover:bg-accent transition-colors ${
                            member.id === selectedMemberId ? "bg-primary/5 text-primary font-medium" : "text-foreground"
                          }`}
                        >
                          <User className="w-4 h-4 text-muted-foreground shrink-0" />
                          {member.name}
                        </button>
                      ))}
                      {filteredMembers.length === 0 && (
                        <p className="px-3 py-4 text-sm text-muted-foreground text-center">No members found</p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Show loading or form content based on member selection */}
            {loadingProfile && (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="w-6 h-6 animate-spin text-primary" />
                <span className="ml-2 text-sm text-muted-foreground">Loading profile...</span>
              </div>
            )}

            {!selectedMemberId && !loadingProfile && (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <User className="w-12 h-12 text-muted-foreground mb-3" />
                <p className="text-muted-foreground text-sm">Select your name above to fill in your profile</p>
              </div>
            )}

            {selectedMemberId && !loadingProfile && (
            <>
            {/* Photo Upload */}
            <FileUpload
              token={token}
              memberId={selectedMemberId}
              category="photo"
              value={form.photoUrl}
              onChange={(url) => update("photoUrl", url)}
              label="Member's Photo"
              hint="If you want to change it in PPT then you can upload it here"
            />

            {/* Display Names */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-foreground mb-1">
                  Display First Name <span className="text-primary">*</span>
                </label>
                <input
                  type="text"
                  value={form.displayFirstName}
                  onChange={(e) => update("displayFirstName", e.target.value)}
                  className={inputClass}
                  placeholder="First name"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-foreground mb-1">
                  Display Last Name <span className="text-primary">*</span>
                </label>
                <input
                  type="text"
                  value={form.displayLastName}
                  onChange={(e) => update("displayLastName", e.target.value)}
                  className={inputClass}
                  placeholder="Last name"
                />
              </div>
            </div>

            {/* Auto-filled readonly fields */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="flex items-center gap-1 text-sm font-medium text-foreground mb-1">
                  Company Name <span className="text-primary">*</span>
                  <span className="group relative">
                    <Info className="w-3.5 h-3.5 text-muted-foreground cursor-help" />
                    <span className="hidden group-hover:block absolute left-1/2 -translate-x-1/2 bottom-full mb-1 px-2 py-1 text-xs text-popover-foreground bg-popover border border-border shadow-md rounded whitespace-nowrap z-10">Auto-filled from BNI Connect. To change, contact VP.</span>
                  </span>
                </label>
                <input
                  type="text"
                  value={form.companyName}
                  readOnly
                  className={`${inputClass} bg-muted text-muted-foreground cursor-not-allowed`}
                />
                <p className="text-[11px] text-muted-foreground mt-0.5 sm:hidden">Auto-filled from BNI Connect. To change, contact VP.</p>
              </div>
              <div>
                <label className="flex items-center gap-1 text-sm font-medium text-foreground mb-1">
                  Phone Number
                  <span className="group relative">
                    <Info className="w-3.5 h-3.5 text-muted-foreground cursor-help" />
                    <span className="hidden group-hover:block absolute left-1/2 -translate-x-1/2 bottom-full mb-1 px-2 py-1 text-xs text-popover-foreground bg-popover border border-border shadow-md rounded whitespace-nowrap z-10">Auto-filled from BNI Connect. To change, contact VP.</span>
                  </span>
                </label>
                <input
                  type="tel"
                  value={form.phone}
                  readOnly
                  className={`${inputClass} bg-muted text-muted-foreground cursor-not-allowed`}
                  placeholder="+91 98765 43210"
                />
                <p className="text-[11px] text-muted-foreground mt-0.5 sm:hidden">Auto-filled from BNI Connect. To change, contact VP.</p>
              </div>
            </div>

            {/* Email + Join Date (readonly) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="flex items-center gap-1 text-sm font-medium text-foreground mb-1">
                  Email Id
                  <span className="group relative">
                    <Info className="w-3.5 h-3.5 text-muted-foreground cursor-help" />
                    <span className="hidden group-hover:block absolute left-1/2 -translate-x-1/2 bottom-full mb-1 px-2 py-1 text-xs text-popover-foreground bg-popover border border-border shadow-md rounded whitespace-nowrap z-10">Auto-filled from BNI Connect. To change, contact VP.</span>
                  </span>
                </label>
                <input
                  type="email"
                  value={form.email}
                  readOnly
                  className={`${inputClass} bg-muted text-muted-foreground cursor-not-allowed`}
                  placeholder="you@company.com"
                />
                <p className="text-[11px] text-muted-foreground mt-0.5 sm:hidden">Auto-filled from BNI Connect. To change, contact VP.</p>
              </div>
              <div>
                <label className="flex items-center gap-1 text-sm font-medium text-foreground mb-1">
                  Join Date
                  <span className="group relative">
                    <Info className="w-3.5 h-3.5 text-muted-foreground cursor-help" />
                    <span className="hidden group-hover:block absolute left-1/2 -translate-x-1/2 bottom-full mb-1 px-2 py-1 text-xs text-popover-foreground bg-popover border border-border shadow-md rounded whitespace-nowrap z-10">Auto-filled from BNI Connect. To change, contact VP.</span>
                  </span>
                </label>
                <DatePicker
                  value={form.joinDate}
                  onChange={() => {}}
                  placeholder="Join date"
                  disabled
                />
                <p className="text-[11px] text-muted-foreground mt-0.5 sm:hidden">Auto-filled from BNI Connect. To change, contact VP.</p>
              </div>
            </div>

            {/* BNI Category (readonly, full width) */}
            <div>
              <label className="flex items-center gap-1 text-sm font-medium text-foreground mb-1">
                BNI Category
                <span className="group relative">
                  <Info className="w-3.5 h-3.5 text-muted-foreground cursor-help" />
                  <span className="hidden group-hover:block absolute left-1/2 -translate-x-1/2 bottom-full mb-1 px-2 py-1 text-xs text-popover-foreground bg-popover border border-border shadow-md rounded whitespace-nowrap z-10">Auto-filled from BNI Connect. To change, contact VP.</span>
                </span>
              </label>
              <input
                type="text"
                value={form.bniCategory}
                readOnly
                className={`${inputClass} bg-muted text-muted-foreground cursor-not-allowed`}
                placeholder="BNI category"
              />
              <p className="text-[11px] text-muted-foreground mt-0.5 sm:hidden">Auto-filled from BNI Connect. To change, contact VP.</p>
            </div>

            {/* Display Category (editable, full width) — author-entered subtitle shown on PPT slides */}
            <div>
              <label className="block text-sm font-medium text-foreground mb-1">
                Display Category <span className="text-primary">*</span>
              </label>
              <input
                type="text"
                value={form.presentingCategory}
                onChange={(e) => update("presentingCategory", e.target.value)}
                className={inputClass}
                placeholder="What do you want to showcase? e.g. Web Development, Ayurveda"
              />
            </div>

            {/* Products / Services */}
            <div>
              <label className="block text-sm font-medium text-foreground mb-1">
                List of Products / Services
              </label>
              <textarea
                value={form.productsServices}
                onChange={(e) => update("productsServices", e.target.value)}
                className={`${inputClass} min-h-[80px] resize-y`}
                rows={3}
                placeholder="List your products and services..."
              />
            </div>

            {/* Business Description */}
            <div>
              <label className="flex items-center gap-1 text-sm font-medium text-foreground mb-1">
                Business Description (Short Bio)
                <span className="group relative">
                  <Info className="w-3.5 h-3.5 text-muted-foreground cursor-help" />
                  <span className="hidden group-hover:block absolute left-1/2 -translate-x-1/2 bottom-full mb-1 px-2 py-1 text-xs text-popover-foreground bg-popover border border-border shadow-md rounded whitespace-nowrap z-10">Short description of your business</span>
                </span>
              </label>
              <textarea
                value={form.businessDescription}
                onChange={(e) => update("businessDescription", e.target.value)}
                className={`${inputClass} min-h-[80px] resize-y`}
                rows={3}
                placeholder="Tell us about your business..."
              />
            </div>

            {/* Office Address */}
            <AddressField
              label="Office Address"
              value={form.officeAddress}
              onChange={(addr) => update("officeAddress", addr)}
            />

            {/* Company Logo */}
            <FileUpload
              token={token}
              memberId={selectedMemberId}
              category="logo"
              value={form.companyLogoUrl}
              onChange={(url) => update("companyLogoUrl", url)}
              label="Company Logo"
              hint="JPEG, PNG, WebP, SVG · Max 5 MB"
            />
            <p className="text-xs text-muted-foreground -mt-3 italic">If you want to change it in PPT then you can upload it here</p>

            {/* Video */}
            <div>
              <label className="flex items-center gap-1 text-sm font-medium text-foreground mb-1">
                Video for Products / Services
                <span className="group relative">
                  <Info className="w-3.5 h-3.5 text-muted-foreground cursor-help" />
                  <span className="hidden group-hover:block absolute left-1/2 -translate-x-1/2 bottom-full mb-1 px-2 py-1 text-xs text-popover-foreground bg-popover border border-border shadow-md rounded whitespace-nowrap z-10">Upload a 30-second video showcasing your business.</span>
                </span>
              </label>
              <p className="text-[11px] text-muted-foreground mb-1 sm:hidden">Upload a 30-second video showcasing your business.</p>
              <FileUpload
                token={token}
                memberId={selectedMemberId}
                category="video"
                value={form.videoUrl}
                onChange={(url) => update("videoUrl", url)}
                hint="MP4, WebM, MOV · Max 100 MB"
              />
            </div>

            {/* Product Photos Grid */}
            <div>
              <label className="flex items-center gap-1 text-sm font-medium text-foreground mb-1">
                Photos for Products / Services
                <span className="group relative">
                  <Info className="w-3.5 h-3.5 text-muted-foreground cursor-help" />
                  <span className="hidden group-hover:block absolute left-1/2 -translate-x-1/2 bottom-full mb-1 px-2 py-1 text-xs text-popover-foreground bg-popover border border-border shadow-md rounded whitespace-nowrap z-10">These images will be displayed in your meeting presentation if no video is uploaded.</span>
                </span>
              </label>
              <p className="text-[11px] text-muted-foreground mb-1 sm:hidden">These images will be displayed in your meeting presentation if no video is uploaded.</p>
              <p className="text-xs text-muted-foreground mb-2">JPEG, PNG, WebP, GIF · Max 10 MB each · Up to 8 images</p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {form.productPhotos.map((url, i) => (
                  <FileUpload
                    key={i}
                    token={token}
                    memberId={selectedMemberId}
                    category="product"
                    index={i}
                    value={url}
                    onChange={(newUrl) => {
                      const updated = [...form.productPhotos];
                      if (newUrl) {
                        updated[i] = newUrl;
                      } else {
                        updated.splice(i, 1);
                      }
                      update("productPhotos", updated);
                    }}
                  />
                ))}
                {form.productPhotos.length < 8 && (
                  <button
                    type="button"
                    onClick={() =>
                      update("productPhotos", [...form.productPhotos, ""])
                    }
                    className="rounded-xl border-2 border-dashed border-border hover:border-primary/40 bg-card hover:bg-primary/5 transition-all aspect-[4/3] flex flex-col items-center justify-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-6 h-6 text-muted-foreground" />
                    <span className="text-xs text-muted-foreground">Add Image</span>
                  </button>
                )}
              </div>
            </div>
            </>
            )}
          </div>
        </section>

        {/* ===================== SECTION 2: PERSONAL DETAILS ===================== */}
        {selectedMemberId && !loadingProfile && (
        <>
        <section className="bg-card rounded-2xl shadow-sm border border-border overflow-hidden">
          <div className="flex items-center gap-2.5 px-6 py-4 border-b border-border">
            <div className="p-1.5 rounded-lg bg-primary/10">
              <User className="w-4 h-4 text-primary" />
            </div>
            <h2 className="text-base font-bold text-foreground">
              Personal Details
            </h2>
          </div>

          <div className="px-6 py-5 space-y-5">
            {/* Date of Birth */}
            <div className="sm:w-1/2">
              <label className="block text-sm font-medium text-foreground mb-1">
                Date of Birth
              </label>
              <DatePicker
                value={form.dateOfBirth}
                onChange={(val) => update("dateOfBirth", val)}
                placeholder="Pick a date"
              />
            </div>

            {/* Marital Status Toggle */}
            <div>
              <label className="block text-sm font-medium text-foreground mb-2">
                Marital Status
              </label>
              <div className="flex gap-2">
                {(["MARRIED", "UNMARRIED"] as const).map((status) => (
                  <button
                    key={status}
                    type="button"
                    onClick={() =>
                      update(
                        "maritalStatus",
                        form.maritalStatus === status ? "" : status
                      )
                    }
                    className={`px-5 py-2 rounded-lg text-sm font-medium transition-all ${
                      form.maritalStatus === status
                        ? "bg-primary text-primary-foreground shadow-sm"
                        : "bg-muted text-muted-foreground hover:bg-accent"
                    }`}
                  >
                    {status === "MARRIED" ? "Married" : "Unmarried"}
                  </button>
                ))}
              </div>
            </div>

            {/* Spouse fields (conditional) */}
            {form.maritalStatus === "MARRIED" && (
              <fieldset className="border border-border rounded-xl p-4 space-y-3">
                <legend className="flex items-center gap-1.5 text-sm font-semibold text-foreground px-2">
                  <Heart className="w-4 h-4 text-primary" />
                  Spouse Details
                </legend>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-muted-foreground mb-1">
                      Spouse Name
                    </label>
                    <input
                      type="text"
                      value={form.spouse.name ?? ""}
                      onChange={(e) =>
                        update("spouse", {
                          ...form.spouse,
                          name: e.target.value,
                        })
                      }
                      className={inputClass}
                      placeholder="Spouse name"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-muted-foreground mb-1">
                      Date of Birth
                    </label>
                    <DatePicker
                      value={form.spouse.dob ?? ""}
                      onChange={(val) => update("spouse", { ...form.spouse, dob: val })}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-muted-foreground mb-1">
                      Marriage Anniversary
                    </label>
                    <DatePicker
                      value={form.spouse.anniversary ?? ""}
                      onChange={(val) => update("spouse", { ...form.spouse, anniversary: val })}
                    />
                  </div>
                </div>
              </fieldset>
            )}

            {/* Children Toggle */}
            <div>
              <label className="block text-sm font-medium text-foreground mb-2">
                Children
              </label>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setHasChildren(true);
                    if (form.children.length === 0) {
                      update("children", [{ name: "", dob: "" }]);
                    }
                  }}
                  className={`px-5 py-2 rounded-lg text-sm font-medium transition-all ${
                    hasChildren
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "bg-muted text-muted-foreground hover:bg-accent"
                  }`}
                >
                  Yes
                </button>
                <button
                  type="button"
                  onClick={() => setHasChildren(false)}
                  className={`px-5 py-2 rounded-lg text-sm font-medium transition-all ${
                    !hasChildren
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "bg-muted text-muted-foreground hover:bg-accent"
                  }`}
                >
                  No
                </button>
              </div>
            </div>

            {/* Children fields (conditional) */}
            {hasChildren && (
              <fieldset className="border border-border rounded-xl p-4 space-y-3">
                <legend className="text-sm font-semibold text-foreground px-2">
                  Children Details
                </legend>
                {form.children.map((child, i) => (
                  <div key={i} className="flex items-end gap-3">
                    <div className="flex-1">
                      <label className="block text-xs font-medium text-muted-foreground mb-1">
                        Name
                      </label>
                      <input
                        type="text"
                        value={child.name}
                        onChange={(e) => {
                          const updated = [...form.children];
                          updated[i] = { ...updated[i], name: e.target.value };
                          update("children", updated);
                        }}
                        className={inputClass}
                        placeholder="Child's name"
                      />
                    </div>
                    <div className="flex-1">
                      <label className="block text-xs font-medium text-muted-foreground mb-1">
                        Date of Birth
                      </label>
                      <DatePicker
                        value={child.dob}
                        onChange={(val) => {
                          const updated = [...form.children];
                          updated[i] = { ...updated[i], dob: val };
                          update("children", updated);
                        }}
                      />
                    </div>
                    {form.children.length > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          const updated = form.children.filter(
                            (_, idx) => idx !== i
                          );
                          update("children", updated);
                        }}
                        className="p-2.5 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    update("children", [
                      ...form.children,
                      { name: "", dob: "" },
                    ])
                  }
                  className="flex items-center gap-1.5 text-sm text-primary hover:text-primary/85 font-medium transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  Add Child
                </button>
              </fieldset>
            )}

            {/* Parents Toggle */}
            <div>
              <label className="block text-sm font-medium text-foreground mb-2">
                Parents
              </label>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setHasParents(true)}
                  className={`px-5 py-2 rounded-lg text-sm font-medium transition-all ${
                    hasParents
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "bg-muted text-muted-foreground hover:bg-accent"
                  }`}
                >
                  Yes
                </button>
                <button
                  type="button"
                  onClick={() => setHasParents(false)}
                  className={`px-5 py-2 rounded-lg text-sm font-medium transition-all ${
                    !hasParents
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "bg-muted text-muted-foreground hover:bg-accent"
                  }`}
                >
                  No
                </button>
              </div>
            </div>

            {/* Parents fields (conditional) */}
            {hasParents && (
              <fieldset className="border border-border rounded-xl p-4 space-y-4">
                <legend className="text-sm font-semibold text-foreground px-2">
                  Parents Details
                </legend>

                {/* Mother */}
                <div>
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">
                    Mother
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-muted-foreground mb-1">
                        Name
                      </label>
                      <input
                        type="text"
                        value={form.parents.motherName ?? ""}
                        onChange={(e) =>
                          update("parents", {
                            ...form.parents,
                            motherName: e.target.value,
                          })
                        }
                        className={inputClass}
                        placeholder="Mother's name"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-muted-foreground mb-1">
                        Date of Birth
                      </label>
                      <DatePicker
                        value={form.parents.motherDob ?? ""}
                        onChange={(val) => update("parents", { ...form.parents, motherDob: val })}
                      />
                    </div>
                  </div>
                </div>

                {/* Father */}
                <div>
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">
                    Father
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-muted-foreground mb-1">
                        Name
                      </label>
                      <input
                        type="text"
                        value={form.parents.fatherName ?? ""}
                        onChange={(e) =>
                          update("parents", {
                            ...form.parents,
                            fatherName: e.target.value,
                          })
                        }
                        className={inputClass}
                        placeholder="Father's name"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-muted-foreground mb-1">
                        Date of Birth
                      </label>
                      <DatePicker
                        value={form.parents.fatherDob ?? ""}
                        onChange={(val) => update("parents", { ...form.parents, fatherDob: val })}
                      />
                    </div>
                  </div>
                </div>
              </fieldset>
            )}

            {/* Residence Address */}
            <AddressField
              label="Residence Address"
              value={form.residenceAddress}
              onChange={(addr) => update("residenceAddress", addr)}
            />
          </div>
        </section>

        {/* Error Display */}
        {error && (
          <div className="bg-status-error border border-destructive/20 rounded-xl px-4 py-3 text-sm text-status-error-text">
            {error}
          </div>
        )}

        {/* Submit Button */}
        <button
          type="button"
          onClick={handleSubmitClick}
          disabled={submitting}
          className="w-full py-3.5 rounded-xl bg-primary hover:bg-primary/85 text-primary-foreground font-bold text-base transition-all shadow-lg shadow-primary/20 hover:shadow-primary/30 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 active:scale-[0.99]"
        >
          {submitting ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin" />
              Submitting...
            </>
          ) : (
            "Submit Profile"
          )}
        </button>
        </>
        )}
      </div>

      {/* Footer */}
      <div className="px-4 py-6 flex flex-col items-center gap-2 border-t border-border">
        <p className="text-[10px] uppercase tracking-widest text-muted-foreground">
          Powered by
        </p>
        <a
          href="https://technodoc.in"
          target="_blank"
          rel="noopener noreferrer"
        >
          <img
            src="/images/TechnoDoc-Logo.png"
            alt="TechnoDoc Solutions"
            className="h-12 bg-white rounded-lg p-1 opacity-60 hover:opacity-100 transition-opacity"
          />
        </a>
      </div>

      {/* OTP Modal */}
      <OtpModal
        open={showOtp}
        onClose={() => setShowOtp(false)}
        onVerified={handleVerified}
        token={token}
        memberId={selectedMemberId}
        email={form.email || memberEmail}
      />
    </div>
  );
}
