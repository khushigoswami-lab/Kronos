import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import {
  createProfileConsolidationRepository,
  readCanonicalProfileConsolidationContext,
  type ProfileConsolidationContext,
  type ProfileConsolidationDraft,
  type ProfileConsolidationSnapshot,
} from "@/lib/profile-consolidation";
import { readProfileSnapshot } from "@/lib/profile-preservation";

type RouteParams = { params: Promise<{ chapterId: string; profileId: string }> };

type SafeSnapshot = {
  id: string;
  source: string;
  triggeredAt: string;
  kind: "PRESERVATION" | "LEGACY";
  entityKind?: string;
  revision?: number;
  canonicalJsonSha256?: string;
};

function summarizeSnapshot(snapshot: ProfileConsolidationSnapshot): SafeSnapshot {
  const decoded = readProfileSnapshot(snapshot);
  if (decoded.kind === "legacy") {
    return { id: snapshot.id, source: snapshot.source, triggeredAt: snapshot.triggeredAt.toISOString(), kind: "LEGACY" };
  }
  return {
    id: snapshot.id,
    source: snapshot.source,
    triggeredAt: snapshot.triggeredAt.toISOString(),
    kind: "PRESERVATION",
    entityKind: decoded.envelope.entityKind,
    revision: decoded.envelope.revision,
    canonicalJsonSha256: decoded.envelope.canonicalJsonSha256,
  };
}

function summarizeDraft(draft: ProfileConsolidationDraft | null) {
  return draft ? { revision: draft.revision, state: draft.state } : null;
}

function historyResponse(context: Extract<ProfileConsolidationContext, { kind: "CONSOLIDATION_CONTEXT" }>) {
  return {
    consolidated: true,
    canonicalUrl: context.canonicalUrl,
    draftChoice: context.draftChoice,
    sourceHistory: context.sourceHistory.map(summarizeSnapshot),
    sourceDraft: summarizeDraft(context.sourceDraft),
    canonicalDraft: summarizeDraft(context.canonicalDraft),
  };
}

/**
 * Canonical-only administrative history view. Source payloads, source draft
 * data, and media refs never leave this route; the detailed source records
 * stay retained in the immutable preservation store.
 */
export async function GET(_request: NextRequest, { params }: RouteParams) {
  const { chapterId, profileId } = await params;
  const authorization = await authorizeChapterAction(await auth(), chapterId, "member.read");
  if (!authorization.ok) return authorization.response;

  const profile = await prisma.memberProfile.findFirst({
    where: { id: profileId, member: { is: { chapterId } } },
    select: { id: true, memberId: true },
  });
  if (!profile) return NextResponse.json({ error: "Profile not found" }, { status: 404 });

  const context = await readCanonicalProfileConsolidationContext({
    canonicalChapterId: chapterId,
    canonicalMemberId: profile.memberId,
    canonicalProfileId: profile.id,
    // The source service also validates the immutable link and active current
    // endpoint. This cannot be satisfied by an old public OTP/grant.
    access: { canonicalChapterId: chapterId, canonicalMemberId: profile.memberId, authorized: true },
  }, createProfileConsolidationRepository(prisma));

  if (context.kind === "NO_ALIAS") {
    return NextResponse.json({ data: { consolidated: false, sourceHistory: [], draftChoice: "NONE" } });
  }
  if (context.kind === "HISTORY_DENIED") {
    return NextResponse.json({ error: "Current canonical profile access is required" }, { status: 403 });
  }
  if (context.kind === "CONSOLIDATION_INTEGRITY_FAILURE") {
    return NextResponse.json({ error: "Retained source history could not be verified" }, { status: 409 });
  }

  return NextResponse.json({ data: historyResponse(context) });
}
