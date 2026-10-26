"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import {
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
  Check,
  Clock,
  AlertCircle,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { MediaPreviewCard } from "./MediaPreviewCard";
import { AddressField } from "./AddressField";
import { MapsLocationPicker } from "./MapsLocationPicker";
import { ProductMediaSection } from "./ProductMediaSection";
import { OtpModal } from "./OtpModal";
import { ReviewDecisionDialog } from "./ReviewDecisionDialog";
import { DatePicker } from "@/components/ui/date-picker";
import { ChapterPublicLogo } from "@/components/public/ChapterPublicLogo";
import {
  buildProfileSubmissionPayload,
  parseProfileResponseIntoFormData,
  EMPTY_PROFILE_FORM,
  type ProfileFormData as FormData,
} from "./profilePayload";
import {
  serializeFormToDraftData,
  parseDraftDataToFormData,
  formatRelativeTime,
  mergeProfileDraftPayload,
  resolveProfileDraftConflict,
  type ProfileDraftPayload,
} from "./profileDraft";
import { useDebouncedEffect } from "./useDebouncedEffect";
import type { MemberReviewDecision } from "@/lib/profile-reviews/member-review-decision";

interface MemberOption {
  id: string;
  name: string;
}

const EMPTY_FORM: FormData = EMPTY_PROFILE_FORM;

/**
 * State machine for the OTP-first session lifecycle. See plan Section 3:
 *
 *   otpSending  →  otpVerified  →  formReady  →  submitting  →  submitted
 *                       ↑                ↓
 *                 (token expired)   (form unlocks here)
 *
 * `idle` is used when no member is selected yet (the chapter-level chooser
 * case). `otpSending` covers both the auto-send-on-mount and any explicit
 * resend. `otpVerified` is the brief window after verification but before the
 * profile / draft / status fetches resolve.
 */
type SessionStatus =
  | "idle"
  | "otpSending"
  | "otpVerified"
  | "formReady"
  | "submitting"
  | "submitted";

type AutosaveStatus = "idle" | "saving" | "saved" | "error";

const MEDIA_FIELD_LABELS: Record<string, string> = {
  memberPhotoUrl: "Photo",
  companyLogoUrl: "Company logo",
  productServiceVideo: "Video",
  productPhotos: "Product photos",
};

// A 400 from the server's foreign-media guard carries `{ error, fields }`. Turn
// it into one sentence naming the affected media in human terms, or null when
// the body is anything else (validation errors keep their own handling).
function foreignMediaMessage(body: unknown): string | null {
  const record = asRecord(body);
  if (!record || typeof record.error !== "string" || !Array.isArray(record.fields)) return null;
  const labels = record.fields
    .map((field) => (typeof field === "string" ? MEDIA_FIELD_LABELS[field] : undefined))
    .filter((label): label is string => Boolean(label));
  if (labels.length === 0) return null;
  return `${record.error} Affected: ${labels.join(", ")}.`;
}

function retryAfterDeadline(header: string | null, now: number = Date.now()): number {
  if (!header) return now;
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds >= 0) return now + Math.min(seconds, 60) * 1000;
  const date = Date.parse(header);
  return Number.isFinite(date) ? Math.min(Math.max(date, now), now + 60_000) : now;
}

interface PendingSubmissionInfo {
  id: string;
  submittedAt: string;
  fieldCount: number;
}

interface PendingSubmissionAttempt {
  memberId: string;
  /** Payload identity intentionally excludes OTP: a refreshed grant replays it. */
  fingerprint: string;
  requestId: string;
}

interface PendingDraftAttempt {
  memberId: string;
  fingerprint: string;
  requestId: string;
}

interface DraftBase {
  id: string;
  revision: number;
  payload: ProfileDraftPayload;
}

interface DraftConflictMergeRecovery {
  base: DraftBase;
  local: ProfileDraftPayload;
  remote: ProfileDraftPayload;
  remoteRevision: number;
  fields: string[];
  kind: "MERGED" | "OVERLAP";
}

type DraftConflictRecovery = DraftConflictMergeRecovery | { kind: "UNAVAILABLE" };

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function profileDraftFieldLabel(field: string): string {
  if (field === "hasChildren") return "Children";
  return field
    .replace(/([A-Z])/g, " $1")
    .replace(/^./, (letter) => letter.toUpperCase());
}

interface ProfileFormProps {
  token: string;
  chapterName: string;
  preSelectedMemberId?: string;
  chapterLogoUrl?: string | null;
  requireProfileOtp?: boolean;
}


export function ProfileForm({
  token,
  preSelectedMemberId,
  chapterName,
  chapterLogoUrl,
  requireProfileOtp = true,
}: ProfileFormProps) {
  const router = useRouter();
  const [members, setMembers] = useState<MemberOption[]>([]);
  const [, setMembersLoading] = useState(true);
  const [selectedMemberId, setSelectedMemberId] = useState(
    preSelectedMemberId || "",
  );
  const [selectedMemberName, setSelectedMemberName] = useState("");
  const [memberEmail, setMemberEmail] = useState("");
  const [form, setForm] = useState<FormData>(EMPTY_FORM);
  const [error, setError] = useState("");
  // A preselected member's server HTML must stay locked until the initial
  // bundle hydrates the form; early typing would otherwise be overwritten.
  const [loadingProfile, setLoadingProfile] = useState(Boolean(preSelectedMemberId));
  // Snapshot of the live MemberProfile photo at form load. Drives the
  // PhotoCurrentVsProposed Current vs Proposed two-pane view. Captured
  // once per fetchProfileBundle so it doesn't drift as the user edits.
  // NULL = first-time member with no live photo yet.
  const [originalPhoto, setOriginalPhoto] = useState<{
    url: string;
    cropX: number | null;
    cropY: number | null;
    cropZoom: number | null;
  } | null>(null);

  // OTP state tracks the short-lived server-issued access grant. The grant
  // authorises draft autosaves and one final submission; a 401 reopens the
  // modal without changing the in-memory form or logical request ID.
  const [sessionStatus, setSessionStatus] = useState<SessionStatus>(
    preSelectedMemberId
      ? requireProfileOtp
        ? "otpSending"
        : "formReady"
      : "idle",
  );
  const [verifiedOtp, setVerifiedOtp] = useState(!requireProfileOtp);
  const [otpRequiredNow, setOtpRequiredNow] = useState(requireProfileOtp);
  const [otpModalOpen, setOtpModalOpen] = useState(false);
  // Bumped each time we reopen the modal so React remounts <OtpModal/> with
  // fresh internal state (step, code input, error). Without this, a re-open
  // after OTP expiry would still show the "enter code" view because the
  // modal's component state persists across visibility flips.
  const [otpModalKey, setOtpModalKey] = useState(0);
  // Track whether the modal is in "OTP expired mid-session" mode so the
  // re-verification kicks off a retry of the pending submission.
  const otpReverifyForSubmitRef = useRef(false);
  const otpReverifyForAutosaveRef = useRef(false);
  const otpReverifyForConflictRef = useRef(false);
  // A server can accept a submission while its 200 is lost, then consume the
  // OTP before the browser retries. Keep this key until an acknowledged
  // terminal result (or an intentionally different logical submission).
  const pendingSubmissionAttemptRef = useRef<PendingSubmissionAttempt | null>(null);
  const pendingDraftAttemptRef = useRef<PendingDraftAttempt | null>(null);
  const [autosaveRetryNonce, setAutosaveRetryNonce] = useState(0);
  // Holds the AbortController for the most recently issued draft autosave
  // PUT. submitProfile aborts it before issuing the submission POST so an
  // in-flight autosave doesn't race the server-side draft cleanup and
  // recreate a stale draft. Late-arriving PUTs that already left the
  // network (i.e. after abort, before reaching the server) are an
  // accepted-rare edge case — the cleanup PUT after submit covers that.
  const autosaveAbortRef = useRef<AbortController | null>(null);
  // An abort cannot stop a response already arriving from the server. Submit
  // and member selection advance this epoch so an older autosave cannot alter
  // the newer session's terminal state.
  const draftLifecycleEpochRef = useRef(0);
  const draftBaseRef = useRef<DraftBase | null>(null);

  // Autosave + restore-prompt + pending-banner state.
  const [autosaveStatus, setAutosaveStatus] = useState<AutosaveStatus>("idle");
  const [autosaveProblem, setAutosaveProblem] = useState<string | null>(null);
  const [autosaveRetryAt, setAutosaveRetryAt] = useState<number | null>(null);
  const [draftConflictRecovery, setDraftConflictRecovery] = useState<DraftConflictRecovery | null>(null);
  const [draftRestorable, setDraftRestorable] = useState<{
    payload: ReturnType<typeof parseDraftDataToFormData>;
    updatedAt: string;
  } | null>(null);
  const [previousChapterDraft, setPreviousChapterDraft] = useState<ReturnType<typeof parseDraftDataToFormData> | null>(null);
  const profileBundleEpochRef = useRef(0);
  const [draftVersion, setDraftVersion] = useState<{
    id: string | null;
    revision: number | null;
    startNewDraft: boolean;
  }>({ id: null, revision: null, startNewDraft: false });
  const [pendingSubmission, setPendingSubmission] =
    useState<PendingSubmissionInfo | null>(null);
  const [lastApprovedAt, setLastApprovedAt] = useState<string | null>(null);
  const [reviewDecision, setReviewDecision] =
    useState<MemberReviewDecision | null>(null);

  // Toggle states for personal sections.
  const [hasChildren, setHasChildren] = useState(false);

  // Member dropdown state.
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [memberSearch, setMemberSearch] = useState("");
  const dropdownRef = useRef<HTMLDivElement>(null);

  // ── Members list ────────────────────────────────────────────────────────
  useEffect(() => {
    async function loadMembers() {
      try {
        const res = await fetch(`/api/public/${token}/members`);
        if (!res.ok) throw new Error("Failed to load members");
        const { data } = await res.json();
        const mapped = data.map(
          (m: { id: string; firstName: string; lastName: string }) => ({
            id: m.id,
            name: `${m.firstName} ${m.lastName}`.trim(),
          }),
        );
        setMembers(mapped);

        if (preSelectedMemberId) {
          const found = mapped.find(
            (m: MemberOption) => m.id === preSelectedMemberId,
          );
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

  // Close dropdown on outside click.
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node)
      ) {
        setDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  // ── OTP-first: auto-send + open modal on mount of a member-id route ─────
  // The OtpModal handles its own send button on its initial "send" step. We
  // still open it automatically so the form is gated from t=0; the user only
  // needs to click "Send Verification Code" once. This avoids the previous
  // UX where the member typed the entire form before being asked to verify.
  useEffect(() => {
    if (!otpRequiredNow) return;
    if (preSelectedMemberId && sessionStatus === "otpSending") {
      setOtpModalOpen(true);
    }
  }, [otpRequiredNow, preSelectedMemberId, sessionStatus]);

  // ── Bypass mode: load profile bundle on mount without OTP verification ─
  // We can't put this fetch alongside fetchProfileBundle's declaration
  // (chicken-and-egg with useCallback); the effect just below references
  // fetchProfileBundle and runs when the chapter policy is OFF.

  // ── Profile + draft + status fetches (run in parallel after OTP verify) ─
  const fetchProfileBundle = useCallback(
    async (memberId: string) => {
      const epoch = ++profileBundleEpochRef.current;
      setDraftRestorable(null);
      setPreviousChapterDraft(null);
      setDraftConflictRecovery(null);
      draftBaseRef.current = null;
      setLoadingProfile(true);
      setError("");
      try {
        const [profileRes, draftRes, statusRes] = await Promise.all([
          fetch(`/api/public/${token}/members/${memberId}/profile`),
          fetch(`/api/public/${token}/members/${memberId}/profile/draft`),
          fetch(`/api/public/${token}/members/${memberId}/profile/status`),
        ]);

        if (epoch !== profileBundleEpochRef.current) return;
        if ([profileRes, draftRes, statusRes].some((response) => response.status === 401)) {
          setVerifiedOtp(false);
          setPreviousChapterDraft(null);
          setOtpRequiredNow(true);
          setOtpModalKey((key) => key + 1);
          setOtpModalOpen(true);
          throw new Error("Profile verification is required");
        }
        if (!profileRes.ok) throw new Error("Failed to load profile");
        const { data } = await profileRes.json();
        if (epoch !== profileBundleEpochRef.current) return;

        const hydrated = parseProfileResponseIntoFormData(data);
        setForm(hydrated);
        setMemberEmail(hydrated.email || "");
        setHasChildren(hydrated.children.length > 0);
        // Snapshot the live photo so the Current pane stays put as the
        // user edits the Proposed pane. Empty URL → first-time member,
        // pass NULL to skip the two-pane view entirely.
        setOriginalPhoto(
          hydrated.photoUrl
            ? {
                url: hydrated.photoUrl,
                cropX: hydrated.photoCropX,
                cropY: hydrated.photoCropY,
                cropZoom: hydrated.photoCropZoom,
              }
            : null,
        );

        // Status fetch — controls the pending / approved banner. Tolerate
        // failure (banner just doesn't render) — it's purely informational.
        if (statusRes.ok) {
          const statusJson = await statusRes.json();
          if (epoch !== profileBundleEpochRef.current) return;
          setPendingSubmission(statusJson.pendingSubmission ?? null);
          setLastApprovedAt(statusJson.lastApprovedAt ?? null);
          setReviewDecision(statusJson.reviewDecision ?? null);
        }

        // Draft fetch — if a draft exists, we DON'T overwrite the form; we
        // surface a "Restore?" prompt so the member can choose. Without this,
        // a half-typed draft would silently overwrite their saved data on
        // every page load.
        if (draftRes.ok) {
          const draftJson = await draftRes.json();
          if (epoch !== profileBundleEpochRef.current) return;
          const closedDraft = asRecord(draftJson.closedDraft);
          const closedDraftId = typeof closedDraft?.id === "string" ? closedDraft.id : null;
          const closedDraftRevision = typeof closedDraft?.revision === "number" ? closedDraft.revision : null;
          setDraftVersion({
            id: typeof draftJson.draftId === "string" ? draftJson.draftId : closedDraftId,
            revision: typeof draftJson.revision === "number" ? draftJson.revision : closedDraftRevision,
            // A user who opens the form after a sealed head begins an explicit
            // next draft with the exact sealed ID/revision; an old open form
            // retains its editable head instead.
            startNewDraft: !draftJson.draftId && !!closedDraftId && closedDraftRevision !== null,
          });
          if (draftJson.consolidatedDraft?.draftData) {
            setPreviousChapterDraft(parseDraftDataToFormData(draftJson.consolidatedDraft.draftData));
          }
          if (draftJson.data && draftJson.updatedAt) {
            const parsed = parseDraftDataToFormData(draftJson.data);
            if (parsed) {
              if (typeof draftJson.draftId === "string" && typeof draftJson.revision === "number") {
                draftBaseRef.current = {
                  id: draftJson.draftId,
                  revision: draftJson.revision,
                  payload: parsed,
                };
              }
              setDraftRestorable({
                payload: parsed,
                updatedAt: draftJson.updatedAt,
              });
            }
          }
        }
      } catch {
        if (epoch === profileBundleEpochRef.current) setError("Failed to load profile data");
      } finally {
        if (epoch === profileBundleEpochRef.current) setLoadingProfile(false);
      }
    },
    [token],
  );

  const reconcileDraftConflict = useCallback(async (
    memberId: string,
    lifecycleEpoch: number,
    localPayload: ProfileDraftPayload | null,
  ): Promise<boolean> => {
    const [draftRes, statusRes] = await Promise.all([
      fetch(`/api/public/${token}/members/${memberId}/profile/draft`),
      fetch(`/api/public/${token}/members/${memberId}/profile/status`),
    ]);
    if (lifecycleEpoch !== draftLifecycleEpochRef.current || memberId !== selectedMemberId) {
      return false;
    }

    const [draftJson, statusJson] = await Promise.all([
      draftRes.ok ? draftRes.json().catch(() => null) : Promise.resolve(null),
      statusRes.ok ? statusRes.json().catch(() => null) : Promise.resolve(null),
    ]);
    if (lifecycleEpoch !== draftLifecycleEpochRef.current || memberId !== selectedMemberId) {
      return false;
    }

    const draft = asRecord(draftJson);
    const status = asRecord(statusJson);
    const sealedDraft = asRecord(draft?.closedDraft);
    const pending = asRecord(status?.pendingSubmission);
    const pendingSubmissionInfo = pending &&
      typeof pending.id === "string" &&
      typeof pending.submittedAt === "string" &&
      typeof pending.fieldCount === "number"
      ? { id: pending.id, submittedAt: pending.submittedAt, fieldCount: pending.fieldCount }
      : null;

    if (pendingSubmissionInfo) setPendingSubmission(pendingSubmissionInfo);
    if (draftRes.status === 401) {
      pendingDraftAttemptRef.current = null;
      setDraftConflictRecovery({ kind: "UNAVAILABLE" });
      setAutosaveStatus("error");
      setError("Profile verification expired while checking this draft. Verify, then reload the latest draft before saving.");
      setVerifiedOtp(false);
      setOtpRequiredNow(true);
      otpReverifyForConflictRef.current = true;
      setOtpModalKey((key) => key + 1);
      setOtpModalOpen(true);
      return false;
    }
    if (sealedDraft && typeof sealedDraft.id === "string" && typeof sealedDraft.revision === "number") {
      setDraftVersion({ id: sealedDraft.id, revision: sealedDraft.revision, startNewDraft: true });
      setDraftConflictRecovery({ kind: "UNAVAILABLE" });
      setError("Another session submitted this draft. Your edits remain here; reload the latest draft before starting a new update.");
    } else if (
      draft &&
      typeof draft.draftId === "string" &&
      typeof draft.revision === "number" &&
      localPayload
    ) {
      const remotePayload = parseDraftDataToFormData(draft.data);
      const base = draftBaseRef.current;
      if (remotePayload && base?.id === draft.draftId) {
        const merged = mergeProfileDraftPayload(base.payload, localPayload, remotePayload);
        setDraftVersion({ id: draft.draftId, revision: draft.revision, startNewDraft: false });
        draftBaseRef.current = { id: draft.draftId, revision: draft.revision, payload: remotePayload };
        if (merged.kind === "MERGED") {
          if (JSON.stringify(merged.payload) === JSON.stringify(remotePayload)) {
            setForm(remotePayload.form);
            setHasChildren(remotePayload.hasChildren);
            setDraftConflictRecovery(null);
            setAutosaveStatus("saved");
            setError("");
            pendingDraftAttemptRef.current = null;
            return false;
          }
          setForm(merged.payload.form);
          setHasChildren(merged.payload.hasChildren);
          setDraftConflictRecovery({
            kind: "MERGED",
            base,
            local: localPayload,
            remote: remotePayload,
            remoteRevision: draft.revision,
            fields: [],
          });
          setError("Changes from both sessions were combined. Review them before saving.");
        } else {
          setDraftConflictRecovery({
            kind: "OVERLAP",
            base,
            local: localPayload,
            remote: remotePayload,
            remoteRevision: draft.revision,
            fields: merged.fields,
          });
          setError("The same profile fields changed in another session. Choose which values to keep before saving.");
        }
      } else {
        setDraftConflictRecovery({ kind: "UNAVAILABLE" });
        setDraftVersion({ id: draft.draftId, revision: draft.revision, startNewDraft: false });
        setError("This draft was changed in another session. Reload the latest draft before saving again.");
      }
    } else {
      setDraftConflictRecovery({ kind: "UNAVAILABLE" });
      setError("This draft was changed in another session. Reload the latest draft before saving again.");
    }
    pendingDraftAttemptRef.current = null;
    setAutosaveStatus("error");
    return false;
  }, [selectedMemberId, token]);

  // OFF chapters load directly. An ON transition makes the next protected
  // request re-open verification while preserving in-memory form state.
  useEffect(() => {
    if (otpRequiredNow) return;
    if (!selectedMemberId) return;
    fetchProfileBundle(selectedMemberId);
  }, [otpRequiredNow, selectedMemberId, fetchProfileBundle]);

  function handleSelectMember(member: MemberOption) {
    draftLifecycleEpochRef.current += 1;
    pendingSubmissionAttemptRef.current = null;
    pendingDraftAttemptRef.current = null;
    otpReverifyForSubmitRef.current = false;
    otpReverifyForAutosaveRef.current = false;
    otpReverifyForConflictRef.current = false;
    setSelectedMemberId(member.id);
    setSelectedMemberName(member.name);
    setDropdownOpen(false);
    setMemberSearch("");
    if (!otpRequiredNow) {
      // The OFF-policy effect reloads the profile bundle directly.
      setVerifiedOtp(true);
      setSessionStatus("formReady");
    } else {
      // Switching members mid-session: reset OTP state and re-gate.
      setVerifiedOtp(false);
          setPreviousChapterDraft(null);
      setSessionStatus("otpSending");
      setOtpModalOpen(true);
    }
    profileBundleEpochRef.current += 1;
    setForm(EMPTY_FORM);
    setDraftRestorable(null);
    setPreviousChapterDraft(null);
    setDraftConflictRecovery(null);
    draftBaseRef.current = null;
    setDraftVersion({ id: null, revision: null, startNewDraft: false });
    setPendingSubmission(null);
    setLastApprovedAt(null);
    setReviewDecision(null);
    setOriginalPhoto(null);
  }

  const filteredMembers = memberSearch
    ? members.filter((m) =>
        m.name.toLowerCase().includes(memberSearch.toLowerCase()),
      )
    : members;

  function update<K extends keyof FormData>(field: K, value: FormData[K]) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  // ── OTP-first: verify success → close modal + load profile bundle ───────
  async function handleOtpVerified() {
    setVerifiedOtp(true);
    setOtpRequiredNow(true);
    setOtpModalOpen(false);

    // Two flows:
    //   1. Initial verification on session entry → load the profile bundle.
    //   2. Re-verification triggered by 401 mid-submit → retry the submit.
    if (otpReverifyForSubmitRef.current) {
      otpReverifyForSubmitRef.current = false;
      await submitProfile();
      return;
    }

    if (otpReverifyForAutosaveRef.current) {
      otpReverifyForAutosaveRef.current = false;
      setSessionStatus("formReady");
      // Preserve the member's edited fields and draft revision. Changing this
      // nonce schedules the same logical draft request after the fresh grant.
      setAutosaveRetryNonce((nonce) => nonce + 1);
      return;
    }

    if (otpReverifyForConflictRef.current) {
      otpReverifyForConflictRef.current = false;
      // The 409 has not been correlated to this browser's submitted draft.
      // Keep the local form and leave the guarded reload decision to the user.
      setSessionStatus("formReady");
      return;
    }

    setSessionStatus("otpVerified");
    if (selectedMemberId) {
      await fetchProfileBundle(selectedMemberId);
      setSessionStatus("formReady");
    }
  }

  // ── Restore prompt actions ──────────────────────────────────────────────
  function handleRestoreDraft() {
    if (!draftRestorable?.payload) return;
    setForm(draftRestorable.payload.form);
    setHasChildren(draftRestorable.payload.hasChildren);
    setDraftRestorable(null);
    setPreviousChapterDraft(null);
  }

  function handleRestorePreviousChapterDraft() {
    if (!previousChapterDraft) return;
    setForm(previousChapterDraft.form);
    setHasChildren(previousChapterDraft.hasChildren);
    // Keep the canonical draft ID/revision for the preserved autosave.
    setPreviousChapterDraft(null);
    setDraftRestorable(null);
  }

  function handleDiscardDraft() {
    // Don't make a network call to clear the draft; the next autosave will
    // overwrite it with the saved-profile state. Avoids a wasted PUT and
    // a failure mode where the member sees "discarded" but the draft remains.
    setDraftRestorable(null);
    setPreviousChapterDraft(null);
  }

  // ── Autosave (debounced 500ms) ──────────────────────────────────────────
  // Snapshot the things we autosave on. Stringifying gives a stable string
  // identity so the debounce hook only re-fires on actual content change,
  // not on object-identity churn from React's state updates.
  const draftSnapshot =
    sessionStatus === "formReady" && !draftRestorable && !previousChapterDraft && !draftConflictRecovery
      ? JSON.stringify({ form, hasChildren, autosaveRetryNonce })
      : null;

  useDebouncedEffect(draftSnapshot, 500, (snapshot) => {
    if (!snapshot || sessionStatus !== "formReady" || !verifiedOtp) return;
    if (loadingProfile || draftRestorable || previousChapterDraft) return;

    const controller = new AbortController();
    autosaveAbortRef.current = controller;
    const lifecycleEpoch = draftLifecycleEpochRef.current;
    const draftData = serializeFormToDraftData(form, hasChildren);

    const draftFingerprint = JSON.stringify({
      memberId: selectedMemberId,
      draftData,
      draftId: draftVersion.id ?? null,
      expectedRevision: draftVersion.revision ?? null,
      startNewDraft: draftVersion.startNewDraft,
    });
    let attempt = pendingDraftAttemptRef.current;
    if (
      !attempt ||
      attempt.memberId !== selectedMemberId ||
      attempt.fingerprint !== draftFingerprint
    ) {
      attempt = {
        memberId: selectedMemberId,
        fingerprint: draftFingerprint,
        requestId: crypto.randomUUID(),
      };
      pendingDraftAttemptRef.current = attempt;
    }

    setAutosaveStatus("saving");
    fetch(
      `/api/public/${token}/members/${selectedMemberId}/profile/draft`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          draftData,
          draftId: draftVersion.id ?? undefined,
          expectedRevision: draftVersion.revision ?? undefined,
          startNewDraft: draftVersion.startNewDraft,
          requestId: attempt.requestId,
        }),
        signal: controller.signal,
      },
    )
      .then(async (res) => {
        if (lifecycleEpoch !== draftLifecycleEpochRef.current) return;
        if (res.ok) {
          const saved = await res.json();
          const savedId = typeof saved.data?.id === "string" ? saved.data.id : draftVersion.id;
          const savedRevision = typeof saved.data?.revision === "number" ? saved.data.revision : draftVersion.revision;
          setDraftVersion({
            id: savedId,
            revision: savedRevision,
            startNewDraft: false,
          });
          if (savedId && typeof savedRevision === "number") {
            draftBaseRef.current = { id: savedId, revision: savedRevision, payload: draftData };
          }
          pendingDraftAttemptRef.current = null;
          setDraftConflictRecovery(null);
          setAutosaveRetryAt(null);
          setAutosaveProblem(null);
          setAutosaveStatus("saved");
        } else if (res.status === 400) {
          setAutosaveProblem(foreignMediaMessage(await res.json().catch(() => null)));
          setAutosaveStatus("error");
        } else if (res.status === 409) {
          const conflict = asRecord(await res.json().catch(() => null));
          if (typeof conflict?.canonicalUrl === "string" && conflict.canonicalUrl.startsWith("/profile/")) {
            router.replace(conflict.canonicalUrl);
            return;
          }
          await reconcileDraftConflict(selectedMemberId, lifecycleEpoch, draftData);
        } else if (res.status === 401) {
          // The chapter can be switched from OFF to ON while the form is
          // dirty. Keep the exact in-memory draft/version and obtain a cookie
          // grant before the next autosave or submit.
          setAutosaveStatus("error");
          setVerifiedOtp(false);
          setPreviousChapterDraft(null);
          setOtpRequiredNow(true);
          otpReverifyForAutosaveRef.current = true;
          setOtpModalKey((key) => key + 1);
          setOtpModalOpen(true);
        } else {
          if (res.status === 503) {
            setAutosaveRetryAt(retryAfterDeadline(res.headers.get("Retry-After")));
          }
          setAutosaveStatus("error");
        }
      })
      .catch((err) => {
        if (lifecycleEpoch === draftLifecycleEpochRef.current && err?.name !== "AbortError") {
          setAutosaveStatus("error");
        }
      })
      .finally(() => {
        if (autosaveAbortRef.current === controller) {
          autosaveAbortRef.current = null;
        }
      });

    return () => controller.abort();
  });

  function retryAutosave() {
    if (autosaveRetryAt && Date.now() < autosaveRetryAt) {
      const remaining = Math.ceil((autosaveRetryAt - Date.now()) / 1000);
      setError(`Please retry saving in ${remaining} seconds.`);
      return;
    }
    setError("");
    setAutosaveRetryAt(null);
    setAutosaveRetryNonce((nonce) => nonce + 1);
  }

  // ── Submission ──────────────────────────────────────────────────────────
  function resolveDraftOverlap(preference: "LOCAL" | "REMOTE") {
    if (!draftConflictRecovery || draftConflictRecovery.kind !== "OVERLAP") return;
    const currentLocal = serializeFormToDraftData(form, hasChildren);
    const payload = resolveProfileDraftConflict(
      draftConflictRecovery.base.payload,
      currentLocal,
      draftConflictRecovery.remote,
      preference,
    );
    setForm(payload.form);
    setHasChildren(payload.hasChildren);
    setDraftConflictRecovery({ ...draftConflictRecovery, kind: "MERGED", local: payload, fields: [] });
    setError("Your selection was combined with the other session's non-conflicting changes. Review before saving.");
  }

  function saveReconciledDraft() {
    if (!draftConflictRecovery || draftConflictRecovery.kind !== "MERGED") return;
    setDraftConflictRecovery(null);
    setError("");
    setAutosaveRetryNonce((nonce) => nonce + 1);
  }

  function startProfileUpdate() {
    if (!selectedMemberId) return;
    draftLifecycleEpochRef.current += 1;
    pendingSubmissionAttemptRef.current = null;
    pendingDraftAttemptRef.current = null;
    otpReverifyForConflictRef.current = false;
    setDraftRestorable(null);
    setPreviousChapterDraft(null);
    setDraftConflictRecovery(null);
    setPendingSubmission(null);
    setError("");
    if (otpRequiredNow) {
      setVerifiedOtp(false);
      setSessionStatus("otpSending");
      setOtpModalKey((key) => key + 1);
      setOtpModalOpen(true);
      return;
    }

    setSessionStatus("formReady");
    void fetchProfileBundle(selectedMemberId);
  }

  function reloadLatestDraft() {
    if (!selectedMemberId) return;
    draftLifecycleEpochRef.current += 1;
    autosaveAbortRef.current?.abort();
    autosaveAbortRef.current = null;
    setDraftConflictRecovery(null);
    setError("");
    void fetchProfileBundle(selectedMemberId);
  }

  async function submitProfile() {
    if (draftConflictRecovery) {
      setError("Resolve the draft changes before submitting.");
      return;
    }
    if (draftRestorable || previousChapterDraft) {
      setError("Choose a draft to restore, or keep the saved profile, before submitting.");
      return;
    }
    // Abort any in-flight autosave before issuing the submission. Without this,
    // an autosave PUT initiated just before the user clicked Submit could land
    // AFTER the submission's draft cleanup runs, recreating a stale draft and
    // confusing the member with a "you have unsaved changes" prompt on next
    // entry. Setting sessionStatus to "submitting" below also prevents new
    // autosaves from being scheduled (the snapshot becomes null).
    const lifecycleEpoch = draftLifecycleEpochRef.current + 1;
    draftLifecycleEpochRef.current = lifecycleEpoch;
    autosaveAbortRef.current?.abort();
    autosaveAbortRef.current = null;
    setSessionStatus("submitting");
    setError("");
    try {
      const profileData = buildProfileSubmissionPayload(form, hasChildren);
      const fingerprint = JSON.stringify({
        memberId: selectedMemberId,
        profileData,
        draftId: draftVersion.id ?? null,
        expectedDraftRevision: draftVersion.revision ?? null,
      });
      let attempt = pendingSubmissionAttemptRef.current;
      if (
        !attempt ||
        attempt.memberId !== selectedMemberId ||
        attempt.fingerprint !== fingerprint
      ) {
        attempt = {
          memberId: selectedMemberId,
          fingerprint,
          requestId: crypto.randomUUID(),
        };
        pendingSubmissionAttemptRef.current = attempt;
      }
      const payload = {
        ...profileData,
        draftId: draftVersion.id ?? undefined,
        expectedDraftRevision: draftVersion.revision ?? undefined,
        requestId: attempt.requestId,
      };

      const res = await fetch(
        `/api/public/${token}/members/${selectedMemberId}/profile`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );

      if (res.status === 401) {
        // OTP expired mid-session. Don't surface a hostile error — re-prompt
        // and retry transparently via the OtpModal flow. Bump the modal key
        // so the modal remounts cleanly (otherwise it'd be stuck on the
        // verify step from the previous successful verification).
        setVerifiedOtp(false);
          setPreviousChapterDraft(null);
        setOtpRequiredNow(true);
        otpReverifyForSubmitRef.current = true;
        setSessionStatus("formReady");
        setOtpModalKey((k) => k + 1);
        setOtpModalOpen(true);
        return;
      }

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        // These are explicit terminal rejections. Keep the key for network,
        // 5xx, and 401 uncertainty, where replay is the only safe choice.
        if ([400, 403, 409, 422].includes(res.status)) {
          pendingSubmissionAttemptRef.current = null;
        }
        if (
          res.status === 409 &&
          typeof data?.canonicalUrl === "string" &&
          data.canonicalUrl.startsWith("/profile/")
        ) {
          router.replace(data.canonicalUrl);
          return;
        }
        if (res.status === 409) {
          await reconcileDraftConflict(selectedMemberId, lifecycleEpoch, null);
          setSessionStatus("formReady");
          return;
        }
        throw new Error((res.status === 400 && foreignMediaMessage(data)) || data.error || "Submission failed");
      }

    pendingSubmissionAttemptRef.current = null;
    pendingDraftAttemptRef.current = null;
    otpReverifyForConflictRef.current = false;
      setSessionStatus("submitted");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Submission failed");
      setSessionStatus("formReady");
    }
  }

  function handleSubmit() {
    // Basic validation (kept here, not on each input, so the user sees one
    // banner at submit time instead of inline noise mid-fill).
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

    if (!verifiedOtp) {
      // Defensive: should be impossible given the OTP-first gate, but if it
      // happens, re-prompt rather than silently failing.
      otpReverifyForSubmitRef.current = true;
      setOtpModalOpen(true);
      return;
    }

    submitProfile();
  }

  async function handleAcknowledgeReviewDecision() {
    if (!reviewDecision || !selectedMemberId) return;

    try {
      const res = await fetch(
        `/api/public/${token}/members/${selectedMemberId}/profile/review-decision/${reviewDecision.id}/ack`,
        { method: "PATCH" },
      );
      if (!res.ok) throw new Error("Failed to acknowledge decision");
      setReviewDecision(null);
    } catch {
      setError("We couldn't dismiss this review update. Please try again.");
    }
  }

  // Shared input class.
  const inputClass =
    "w-full rounded-lg border border-border px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring/30 focus:border-primary/50 transition-all bg-card";

  // ── Success state ───────────────────────────────────────────────────────
  if (sessionStatus === "submitted") {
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
          <div className="space-y-2">
            <button
              type="button"
              onClick={startProfileUpdate}
              className="w-full py-3 rounded-xl bg-primary hover:bg-primary/85 text-primary-foreground font-semibold text-sm transition-colors cursor-pointer"
            >
              Update profile
            </button>
            <button
              type="button"
              onClick={() => router.push(`/profile/${token}`)}
              className="w-full py-3 rounded-xl bg-muted hover:bg-accent text-foreground font-semibold text-sm transition-colors cursor-pointer"
            >
              Back to Members
            </button>
          </div>
        </div>

        {/* Footer */}
        <div className="mt-8 flex flex-col items-center gap-2">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">
            Powered by Technodoc Solutions
          </p>
          <a
            href="https://technodoc.in"
            target="_blank"
            rel="noopener noreferrer"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/TechnoDoc-Logo.png"
              alt="Technodoc Solutions"
              className="h-12 bg-white rounded-lg p-1 opacity-60 hover:opacity-100 transition-opacity"
            />
          </a>
        </div>
      </div>
    );
  }

  // Form interactivity gate — locked until OTP verified AND profile loaded.
  // Once the form is reachable we keep it on screen during submit/error
  // states; the button itself shows the spinner. Hence "formReady OR
  // submitting" — both render the form; only the gate transitions hide it.
  const formUnlocked: boolean =
    (sessionStatus === "formReady" || sessionStatus === "submitting") &&
    !loadingProfile;
  const isSubmitting: boolean = sessionStatus === "submitting";

  return (
    <div className="flex flex-col min-h-screen">
      {/* Header */}
      <div className="sticky top-0 z-20 bg-card border-b border-border shadow-sm">
        <div className="max-w-3xl xl:max-w-4xl 2xl:max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex items-center justify-between">
            <ChapterPublicLogo
              chapterName={chapterName}
              logoUrl={chapterLogoUrl}
              className="h-14 sm:h-16 w-auto max-w-[140px] object-contain bg-white rounded-lg p-1"
            />
            <div className="text-center">
              <h1 className="text-xl sm:text-2xl font-bold text-foreground">
                Member Profile
              </h1>
              <p className="text-xs text-muted-foreground mt-0.5">
                {selectedMemberName || "Select a member"}
              </p>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <a
              href="https://technodoc.in"
              target="_blank"
              rel="noopener noreferrer"
              title="Powered by TechnoDoc Solutions"
              className="transition-transform hover:scale-105"
            >
              <img
                src="/images/TechnoDoc-Logo.png"
                alt="TechnoDoc Solutions"
                className="h-9 sm:h-10 w-auto object-contain bg-white rounded p-1 border border-border/40 shadow-2xs"
                onError={(e) => {
                  (e.target as HTMLImageElement).style.display = "none";
                }}
              />
            </a>
          </div>
        </div>
      </div>

      {/* Form Content */}
      <div className="flex-1 max-w-3xl xl:max-w-4xl 2xl:max-w-5xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-6 space-y-6">

        {/* OTP-sending hint shown above the skeleton. Discreet — the modal
            already explains what's happening; this just reassures the user
            something is loading behind it. */}
        {sessionStatus === "otpSending" && preSelectedMemberId && (
          <div
            className="flex items-center justify-center gap-2 rounded-xl border border-border bg-card px-4 py-3 text-sm text-muted-foreground"
            role="status"
            aria-live="polite"
          >
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Verify your email to unlock the form…</span>
          </div>
        )}

        {/* Pending-review banner. Renders ABOVE the form so the member sees it
            before they start editing. The amber tone (status-warning token)
            telegraphs "your last submission isn't live yet" without screaming. */}
        {formUnlocked && pendingSubmission && (
          <div
            className="rounded-xl border border-status-warning-border bg-status-warning text-status-warning-text px-4 py-3 flex items-start gap-2.5"
            role="status"
          >
            <Clock className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
            <div className="text-sm leading-snug">
              Your last update from{" "}
              <span className="font-semibold">
                {formatRelativeTime(pendingSubmission.submittedAt)}
              </span>{" "}
              is awaiting review.{" "}
              <span className="text-status-warning-text/80">
                New changes you save now will be queued behind it.
              </span>
              {pendingSubmission.fieldCount > 0 && (
                <span className="block text-xs mt-1 text-status-warning-text/70">
                  Submitted: {pendingSubmission.fieldCount} fields
                </span>
              )}
            </div>
          </div>
        )}

        {formUnlocked && !pendingSubmission && lastApprovedAt && (
          <div
            className="rounded-xl border border-status-success-border bg-status-success text-status-success-text px-4 py-3 flex items-start gap-2.5"
            role="status"
          >
            <CheckCircle2
              className="w-4 h-4 mt-0.5 shrink-0"
              aria-hidden="true"
            />
            <div className="text-sm leading-snug">
              Profile last updated{" "}
              <span className="font-semibold">
                {formatRelativeTime(lastApprovedAt)}
              </span>
              . Approved.
            </div>
          </div>
        )}

        {/* Restore-draft prompt. Renders only when we have a stored draft AND
            the user hasn't yet picked an action. Once they click Restore or
            Discard, the prompt vanishes and autosave continues from there. */}
        {formUnlocked && previousChapterDraft && (
          <div className="rounded-xl border border-primary/30 bg-primary/5 px-4 py-3" role="status">
            <p className="text-sm text-foreground">A draft was kept from the previous chapter. Choose which draft to continue before editing or submitting.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" onClick={handleRestorePreviousChapterDraft} className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-semibold">Restore previous chapter draft</button>
              {!draftRestorable && <button type="button" onClick={handleDiscardDraft} className="px-3 py-1.5 rounded-lg bg-muted text-muted-foreground text-xs">Keep saved profile</button>}
            </div>
          </div>
        )}

        {formUnlocked && draftRestorable && (
          <div
            className="rounded-xl border border-primary/30 bg-primary/5 px-4 py-3 flex items-start gap-3"
            role="status"
          >
            <AlertCircle
              className="w-4 h-4 mt-0.5 shrink-0 text-primary"
              aria-hidden="true"
            />
            <div className="flex-1">
              <p className="text-sm text-foreground">
                You have unsaved changes from{" "}
                <span className="font-semibold">
                  {formatRelativeTime(draftRestorable.updatedAt)}
                </span>
                . Restore?
              </p>
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  onClick={handleRestoreDraft}
                  className="px-3 py-1.5 rounded-lg bg-primary hover:bg-primary/85 text-primary-foreground text-xs font-semibold transition-colors cursor-pointer"
                >
                  {previousChapterDraft ? `Restore ${chapterName} draft` : "Restore"}
                </button>
                <button
                  type="button"
                  onClick={handleDiscardDraft}
                  className="px-3 py-1.5 rounded-lg bg-muted hover:bg-accent text-muted-foreground text-xs font-medium transition-colors cursor-pointer"
                >
                  Discard
                </button>
              </div>
            </div>
          </div>
        )}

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
                Name as per BNI Connect{" "}
                <span className="text-primary">*</span>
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
                      onClick={() => {
                        setDropdownOpen(false);
                        setMemberSearch("");
                      }}
                      className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer"
                    >
                      <ChevronDown className="w-4 h-4 text-muted-foreground rotate-180" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setDropdownOpen(true)}
                    className="w-full flex items-center justify-between rounded-lg border border-border hover:border-border px-3 py-2.5 text-sm text-left transition-all bg-card cursor-pointer"
                  >
                    <span
                      className={
                        selectedMemberName
                          ? "text-foreground"
                          : "text-muted-foreground"
                      }
                    >
                      {selectedMemberName || "Search or select a name..."}
                    </span>
                    <ChevronDown className="w-4 h-4 text-muted-foreground" />
                  </button>
                )}

                {dropdownOpen && (
                  <div className="absolute z-30 mt-1 w-full bg-card border border-border rounded-xl shadow-lg max-h-64 overflow-hidden">
                    <div className="max-h-60 overflow-y-auto">
                      {filteredMembers.map((member) => (
                        <button
                          key={member.id}
                          type="button"
                          onClick={() => handleSelectMember(member)}
                          className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm text-left hover:bg-accent transition-colors cursor-pointer ${
                            member.id === selectedMemberId
                              ? "bg-primary/5 text-primary font-medium"
                              : "text-foreground"
                          }`}
                        >
                          <User className="w-4 h-4 text-muted-foreground shrink-0" />
                          {member.name}
                        </button>
                      ))}
                      {filteredMembers.length === 0 && (
                        <p className="px-3 py-4 text-sm text-muted-foreground text-center">
                          No members found
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Loading / no-member states */}
            {(loadingProfile ||
              sessionStatus === "otpSending" ||
              sessionStatus === "otpVerified") &&
              selectedMemberId && (
                <div className="flex items-center justify-center py-8">
                  <Loader2 className="w-6 h-6 animate-spin text-primary" />
                  <span className="ml-2 text-sm text-muted-foreground">
                    {sessionStatus === "otpSending"
                      ? "Waiting for verification…"
                      : "Loading profile…"}
                  </span>
                </div>
              )}

            {!selectedMemberId && !loadingProfile && (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <User className="w-12 h-12 text-muted-foreground mb-3" />
                <p className="text-muted-foreground text-sm">
                  Select your name above to fill in your profile
                </p>
              </div>
            )}

            {formUnlocked && (
              <>
                {/* Member Photo — MediaPreviewCard with PhotoPositioner: pill
                    frame matching the PPT shape, drag-to-pan + zoom so the
                    form preview is the exact print crop. */}
                <MediaPreviewCard
                  token={token}
                  memberId={selectedMemberId}
                  category="photo"
                  value={form.photoUrl}
                  onChange={(url) => update("photoUrl", url)}
                  photoCropX={form.photoCropX}
                  photoCropY={form.photoCropY}
                  photoCropZoom={form.photoCropZoom}
                  onCropChange={(crop) => {
                    update("photoCropX", crop.x);
                    update("photoCropY", crop.y);
                    update("photoCropZoom", crop.zoom);
                  }}
                  originalPhoto={originalPhoto}
                  label="Member's Photo"
                  hint="Shown on your single-person slide. Drag the photo to position; use the slider to zoom."
                  required
                />

                {/* Display Names */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-foreground mb-1">
                      Display First Name{" "}
                      <span className="text-primary">*</span>
                    </label>
                    <input
                      type="text"
                      value={form.displayFirstName}
                      onChange={(e) =>
                        update("displayFirstName", e.target.value)
                      }
                      className={inputClass}
                      placeholder="First name"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-foreground mb-1">
                      Display Last Name{" "}
                      <span className="text-primary">*</span>
                    </label>
                    <input
                      type="text"
                      value={form.displayLastName}
                      onChange={(e) =>
                        update("displayLastName", e.target.value)
                      }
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
                        <span className="hidden group-hover:block absolute left-1/2 -translate-x-1/2 bottom-full mb-1 px-2 py-1 text-xs text-popover-foreground bg-popover border border-border shadow-md rounded whitespace-nowrap z-10">
                          Auto-filled from BNI Connect. To change, contact VP.
                        </span>
                      </span>
                    </label>
                    <input
                      type="text"
                      value={form.companyName}
                      readOnly
                      className={`${inputClass} bg-muted text-muted-foreground cursor-not-allowed`}
                    />
                    <p className="text-[11px] text-muted-foreground mt-0.5 sm:hidden">
                      Auto-filled from BNI Connect. To change, contact VP.
                    </p>
                  </div>
                  <div>
                    <label className="flex items-center gap-1 text-sm font-medium text-foreground mb-1">
                      Phone Number
                      <span className="group relative">
                        <Info className="w-3.5 h-3.5 text-muted-foreground cursor-help" />
                        <span className="hidden group-hover:block absolute left-1/2 -translate-x-1/2 bottom-full mb-1 px-2 py-1 text-xs text-popover-foreground bg-popover border border-border shadow-md rounded whitespace-nowrap z-10">
                          Auto-filled from BNI Connect. To change, contact VP.
                        </span>
                      </span>
                    </label>
                    <input
                      type="tel"
                      value={form.phone}
                      readOnly
                      className={`${inputClass} bg-muted text-muted-foreground cursor-not-allowed`}
                      placeholder="+91 98765 43210"
                    />
                    <p className="text-[11px] text-muted-foreground mt-0.5 sm:hidden">
                      Auto-filled from BNI Connect. To change, contact VP.
                    </p>
                  </div>
                </div>

                {/* Email + Join Date (readonly) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="flex items-center gap-1 text-sm font-medium text-foreground mb-1">
                      Email Id
                      <span className="group relative">
                        <Info className="w-3.5 h-3.5 text-muted-foreground cursor-help" />
                        <span className="hidden group-hover:block absolute left-1/2 -translate-x-1/2 bottom-full mb-1 px-2 py-1 text-xs text-popover-foreground bg-popover border border-border shadow-md rounded whitespace-nowrap z-10">
                          Auto-filled from BNI Connect. To change, contact VP.
                        </span>
                      </span>
                    </label>
                    <input
                      type="email"
                      value={form.email}
                      readOnly
                      className={`${inputClass} bg-muted text-muted-foreground cursor-not-allowed`}
                      placeholder="you@company.com"
                    />
                    <p className="text-[11px] text-muted-foreground mt-0.5 sm:hidden">
                      Auto-filled from BNI Connect. To change, contact VP.
                    </p>
                  </div>
                  <div>
                    <label className="flex items-center gap-1 text-sm font-medium text-foreground mb-1">
                      Join Date
                      <span className="group relative">
                        <Info className="w-3.5 h-3.5 text-muted-foreground cursor-help" />
                        <span className="hidden group-hover:block absolute left-1/2 -translate-x-1/2 bottom-full mb-1 px-2 py-1 text-xs text-popover-foreground bg-popover border border-border shadow-md rounded whitespace-nowrap z-10">
                          Auto-filled from BNI Connect. To change, contact VP.
                        </span>
                      </span>
                    </label>
                    <DatePicker
                      value={form.joinDate}
                      onChange={() => {}}
                      placeholder="Join date"
                      disabled
                    />
                    <p className="text-[11px] text-muted-foreground mt-0.5 sm:hidden">
                      Auto-filled from BNI Connect. To change, contact VP.
                    </p>
                  </div>
                </div>

                {/* BNI Category (readonly, full width) */}
                <div>
                  <label className="flex items-center gap-1 text-sm font-medium text-foreground mb-1">
                    BNI Category
                    <span className="group relative">
                      <Info className="w-3.5 h-3.5 text-muted-foreground cursor-help" />
                      <span className="hidden group-hover:block absolute left-1/2 -translate-x-1/2 bottom-full mb-1 px-2 py-1 text-xs text-popover-foreground bg-popover border border-border shadow-md rounded whitespace-nowrap z-10">
                        Auto-filled from BNI Connect. To change, contact VP.
                      </span>
                    </span>
                  </label>
                  <input
                    type="text"
                    value={form.bniCategory}
                    readOnly
                    className={`${inputClass} bg-muted text-muted-foreground cursor-not-allowed`}
                    placeholder="BNI category"
                  />
                  <p className="text-[11px] text-muted-foreground mt-0.5 sm:hidden">
                    Auto-filled from BNI Connect. To change, contact VP.
                  </p>
                </div>

                {/* Display Category (editable) */}
                <div>
                  <label className="block text-sm font-medium text-foreground mb-1">
                    Display Category <span className="text-primary">*</span>
                  </label>
                  <input
                    type="text"
                    value={form.presentingCategory}
                    onChange={(e) =>
                      update("presentingCategory", e.target.value)
                    }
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
                    onChange={(e) =>
                      update("productsServices", e.target.value)
                    }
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
                      <span className="hidden group-hover:block absolute left-1/2 -translate-x-1/2 bottom-full mb-1 px-2 py-1 text-xs text-popover-foreground bg-popover border border-border shadow-md rounded whitespace-nowrap z-10">
                        Short description of your business
                      </span>
                    </span>
                  </label>
                  <textarea
                    value={form.businessDescription}
                    onChange={(e) =>
                      update("businessDescription", e.target.value)
                    }
                    className={`${inputClass} min-h-[80px] resize-y`}
                    rows={3}
                    placeholder="Tell us about your business..."
                  />
                </div>

                {/* BNI Asks & Gives */}
                <div className="pt-2 pb-1">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    BNI Asks &amp; Gives
                  </h3>
                </div>
                <div>
                  <label className="block text-sm font-medium text-foreground mb-1">
                    Specific Ask
                  </label>
                  <input
                    type="text"
                    maxLength={200}
                    value={form.specificAsk}
                    onChange={(e) => update("specificAsk", e.target.value)}
                    className={inputClass}
                    placeholder="e.g. Intro to a CFO at a Series-B SaaS company in Ahmedabad"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-foreground mb-1">
                    General Ask
                  </label>
                  <input
                    type="text"
                    maxLength={200}
                    value={form.generalAsk}
                    onChange={(e) => update("generalAsk", e.target.value)}
                    className={inputClass}
                    placeholder="e.g. More referrals from healthcare professionals"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-foreground mb-1">
                    Specific Give
                  </label>
                  <input
                    type="text"
                    maxLength={200}
                    value={form.specificGive}
                    onChange={(e) => update("specificGive", e.target.value)}
                    className={inputClass}
                    placeholder="e.g. Free 30-min ops review for any chapter member this week"
                  />
                </div>

                {/* Office Address */}
                <AddressField
                  label="Office Address"
                  value={form.officeAddress}
                  onChange={(addr) => update("officeAddress", addr)}
                />
                <MapsLocationPicker
                  label="Pin office location on Google Maps"
                  value={form.officeAddress.mapsLink ?? ""}
                  onChange={(link) =>
                    update("officeAddress", { ...form.officeAddress, mapsLink: link })
                  }
                  addressParts={[
                    form.officeAddress.line1,
                    form.officeAddress.line2,
                    form.officeAddress.area,
                    form.officeAddress.city,
                    form.officeAddress.state,
                    form.officeAddress.country,
                  ]}
                  showGeolocate
                  geolocateLabel="I'm at office — use my location"
                />

                {/* Company Logo — MediaPreviewCard 3:2 white card */}
                <MediaPreviewCard
                  token={token}
                  memberId={selectedMemberId}
                  category="logo"
                  value={form.companyLogoUrl}
                  onChange={(url) => update("companyLogoUrl", url)}
                  label="Company Logo"
                  hint="JPEG, PNG, WebP, SVG Â· Max 5 MB"
                />

                {/* Products / Services Showcase — either-or picker:
                    member chooses one of {photos, video}, never both.
                    DB CHECK + zod refine enforce the rule on the wire too. */}
                <ProductMediaSection
                  token={token}
                  memberId={selectedMemberId}
                  videoUrl={form.videoUrl}
                  onVideoChange={(url) => update("videoUrl", url)}
                  productPhotos={form.productPhotos}
                  onProductPhotosChange={(urls) => update("productPhotos", urls)}
                />
              </>
            )}
          </div>
        </section>

        {/* ===================== SECTION 2: PERSONAL DETAILS ===================== */}
        {formUnlocked && (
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
                {/* Date of Birth + Gender + Blood Group */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-foreground mb-1">
                      Date of Birth
                    </label>
                    <DatePicker
                      value={form.dateOfBirth}
                      onChange={(val) => update("dateOfBirth", val)}
                      placeholder="Pick a date"
                    />
                  </div>

                  {/* Gender */}
                  <div>
                    <label className="block text-sm font-medium text-foreground mb-1">
                      Gender
                    </label>
                    <div className="flex gap-2 h-10">
                      {(["Male", "Female", "Other"] as const).map((genderOption) => (
                        <button
                          key={genderOption}
                          type="button"
                          onClick={() =>
                            update(
                              "gender",
                              form.gender === genderOption ? "" : genderOption,
                            )
                          }
                          className={`flex-1 rounded-lg text-sm font-medium transition-all cursor-pointer ${
                            form.gender === genderOption
                              ? "bg-primary text-primary-foreground shadow-sm"
                              : "bg-muted text-muted-foreground hover:bg-accent"
                          }`}
                        >
                          {genderOption}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-foreground mb-1">
                      Blood Group
                    </label>
                    <select
                      value={form.bloodGroup}
                      onChange={(e) =>
                        update(
                          "bloodGroup",
                          e.target.value as FormData["bloodGroup"],
                        )
                      }
                      className={inputClass}
                    >
                      <option value="">Select blood group</option>
                      {(
                        ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] as const
                      ).map((group) => (
                        <option key={group} value={group}>
                          {group}
                        </option>
                      ))}
                    </select>
                  </div>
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
                            form.maritalStatus === status ? "" : status,
                          )
                        }
                        className={`px-5 py-2 rounded-lg text-sm font-medium transition-all cursor-pointer ${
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
                          onChange={(val) =>
                            update("spouse", { ...form.spouse, dob: val })
                          }
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-muted-foreground mb-1">
                          Marriage Anniversary
                        </label>
                        <DatePicker
                          value={form.spouse.anniversary ?? ""}
                          onChange={(val) =>
                            update("spouse", {
                              ...form.spouse,
                              anniversary: val,
                            })
                          }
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
                          update("children", [{ name: "", dob: "", gender: "" }]);
                        }
                      }}
                      className={`px-5 py-2 rounded-lg text-sm font-medium transition-all cursor-pointer ${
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
                      className={`px-5 py-2 rounded-lg text-sm font-medium transition-all cursor-pointer ${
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
                      <div key={i} className="flex flex-col gap-3 p-3 border border-border/50 rounded-lg">
                        <div className="flex flex-col sm:flex-row items-start sm:items-end gap-3">
                          <div className="flex-1 w-full">
                            <label className="block text-xs font-medium text-muted-foreground mb-1">
                              Name
                            </label>
                            <input
                              type="text"
                              value={child.name}
                              onChange={(e) => {
                                const updated = [...form.children];
                                updated[i] = {
                                  ...updated[i],
                                  name: e.target.value,
                                };
                                update("children", updated);
                              }}
                              className={inputClass}
                              placeholder="Child's name"
                            />
                          </div>
                          <div className="flex-1 w-full">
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
                        </div>
                        <div className="flex items-end gap-3">
                          <div className="flex-1">
                            <label className="block text-xs font-medium text-muted-foreground mb-1">
                              Gender
                            </label>
                            <div className="flex gap-1 h-9">
                              {(["Male", "Female", "Other"] as const).map((genderOption) => (
                                <button
                                  key={genderOption}
                                  type="button"
                                  onClick={() => {
                                    const updated = [...form.children];
                                    updated[i] = {
                                      ...updated[i],
                                      gender: child.gender === genderOption ? "" : genderOption,
                                    };
                                    update("children", updated);
                                  }}
                                  className={`flex-1 rounded-md text-xs font-medium transition-all cursor-pointer ${
                                    child.gender === genderOption
                                      ? "bg-primary text-primary-foreground shadow-sm"
                                      : "bg-muted text-muted-foreground hover:bg-accent"
                                  }`}
                                >
                                  {genderOption}
                                </button>
                              ))}
                            </div>
                          </div>
                          {form.children.length > 1 && (
                            <button
                              type="button"
                              onClick={() => {
                                const updated = form.children.filter(
                                  (_, idx) => idx !== i,
                                );
                                update("children", updated);
                              }}
                              className="h-9 px-2.5 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                    
                    {form.children.length < 3 ? (
                      <button
                        type="button"
                        onClick={() =>
                          update("children", [
                            ...form.children,
                            { name: "", dob: "", gender: "" },
                          ])
                        }
                        className="flex items-center gap-1.5 text-sm text-primary hover:text-primary/85 font-medium transition-colors cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        Add Child
                      </button>
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        Maximum of 3 children allowed.
                      </p>
                    )}
                  </fieldset>
                )}



                {/* Residence Address */}
                <AddressField
                  label="Residence Address"
                  value={form.residenceAddress}
                  onChange={(addr) => update("residenceAddress", addr)}
                />
                <MapsLocationPicker
                  label="Pin residence location on Google Maps"
                  value={form.residenceAddress.mapsLink ?? ""}
                  onChange={(link) =>
                    update("residenceAddress", { ...form.residenceAddress, mapsLink: link })
                  }
                  addressParts={[
                    form.residenceAddress.line1,
                    form.residenceAddress.line2,
                    form.residenceAddress.area,
                    form.residenceAddress.city,
                    form.residenceAddress.state,
                    form.residenceAddress.country,
                  ]}
                  showGeolocate
                  geolocateLabel="I'm at home — use my location"
                />
              </div>
            </section>

            {/* Error Display */}
            {error && (
              <div className="bg-status-error border border-destructive/20 rounded-xl px-4 py-3 text-sm text-status-error-text">
                {error}
              </div>
            )}

            {/* Submit + autosave pill row */}
            <div className="space-y-2">
              {/* Discreet autosave indicator. Sits above the submit button so
                  the member can glance at it without losing the CTA. */}
              {autosaveStatus !== "idle" && (
                <div
                  className="flex items-center justify-end gap-1.5 text-xs"
                  aria-live="polite"
                >
                  {autosaveStatus === "saving" && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-muted text-muted-foreground">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      Saving…
                    </span>
                  )}
                  {autosaveStatus === "saved" && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-status-success text-status-success-text">
                      <Check className="w-3 h-3" />
                      Saved
                    </span>
                  )}
                  {autosaveStatus === "error" && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-status-warning text-status-warning-text">
                      <AlertCircle className="w-3 h-3" />
                      Couldn&apos;t save draft
                      {autosaveProblem ? (
                        <span className="block">{autosaveProblem}</span>
                      ) : draftConflictRecovery?.kind === "OVERLAP" ? (
                        <>
                          <span className="block">Conflicting fields: {draftConflictRecovery.fields.map(profileDraftFieldLabel).join(", ")}</span>
                          <button type="button" onClick={() => resolveDraftOverlap("LOCAL")} className="underline font-medium">Keep my values for all conflicts</button>
                          <button type="button" onClick={() => resolveDraftOverlap("REMOTE")} className="underline font-medium">Use latest values for all conflicts</button>
                        </>
                      ) : draftConflictRecovery?.kind === "MERGED" ? (
                        <button type="button" onClick={saveReconciledDraft} className="underline font-medium">Save combined draft</button>
                      ) : draftConflictRecovery?.kind === "UNAVAILABLE" ? (
                        <button type="button" onClick={reloadLatestDraft} className="underline font-medium">Reload latest draft</button>
                      ) : (
                        <button type="button" onClick={retryAutosave} className="underline font-medium">Retry saving draft</button>
                      )}
                    </span>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={handleSubmit}
                disabled={isSubmitting || Boolean(draftConflictRecovery)}
                className="w-full py-3.5 rounded-xl bg-primary hover:bg-primary/85 text-primary-foreground font-bold text-base transition-all shadow-lg shadow-primary/20 hover:shadow-primary/30 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 active:scale-[0.99] cursor-pointer"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    Submitting...
                  </>
                ) : (
                  "Submit Profile"
                )}
              </button>
            </div>
          </>
        )}
      </div>

      {/* Footer */}
      <div className="px-4 py-6 flex flex-col items-center gap-2 border-t border-border">
        <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">
          Powered by Technodoc Solutions
        </p>
        <a
          href="https://technodoc.in"
          target="_blank"
          rel="noopener noreferrer"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/TechnoDoc-Logo.png"
            alt="Technodoc Solutions"
            className="h-12 bg-white rounded-lg p-1 opacity-60 hover:opacity-100 transition-opacity"
          />
        </a>
      </div>

      {formUnlocked && reviewDecision && (
        <ReviewDecisionDialog
          decision={reviewDecision}
          onAcknowledge={handleAcknowledgeReviewDecision}
        />
      )}

      {/* OTP Modal — gated; cannot be dismissed by closing. The X / backdrop
          click are wired to no-op when sessionStatus is otpSending so the
          member can't accidentally bypass verification. The modal still owns
          its own send + verify flow; we only consume the verified code.
          Skipped entirely in bypass mode. */}
      {otpRequiredNow && (
        <OtpModal
          key={otpModalKey}
          open={otpModalOpen}
          onClose={() => {
            // Allow the member to dismiss. If they haven't verified yet,
            // reset back to idle so they can re-select a member or retry.
            setOtpModalOpen(false);
            if (!verifiedOtp) {
              setSessionStatus("idle");
            }
          }}
          onVerified={handleOtpVerified}
          token={token}
          memberId={selectedMemberId}
          email={form.email || memberEmail}
        />
      )}
    </div>
  );
}
