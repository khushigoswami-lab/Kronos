/**
 * SUPER_ADMIN-only stepwise probe for /api/ppt/auto-generate crashes.
 *
 * Staging Kronos POST returns Cloudflare plain 502 (~1s) while Test returns 202.
 * This endpoint runs the same prep pipeline one phase at a time so we can see
 * which step kills the Next worker without SSH logs.
 *
 * GET /api/ppt/auto-generate/probe?chapterId=...&phase=members
 * Phases (cumulative): auth → chapter → members → designation → rules →
 * dataDriven → catalog → assets → fingerprint → submit
 */
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getDeployedBuildVersion } from "@/lib/deployed-build-version";
import {
  authorizeChapterAction,
  authorizePlatformAction,
} from "@/lib/authorization/chapter-action";
import {
  buildDesignationSlides,
  buildRulesBasedSlides,
  buildDataDrivenSlides,
} from "@/lib/ppt";
import { loadPublishedSeatingMembers } from "@/lib/ppt/seating-members";
import type { MemberForSlide, SlideData } from "@/lib/ppt";
import {
  collectExternalAttachments,
  prepareExternalPptxPayload,
  resolveAssetPathsDeep,
} from "@/lib/ppt/bundle";
import { createPptJobFingerprint } from "@/lib/ppt/jobs/fingerprint";
import { submitPptJob } from "@/lib/ppt/jobs/client";
import { addPublicPptJobUrls } from "@/lib/ppt/jobs/types";
import { buildZipDownloadFilename } from "../cutoff";
import { readAutoGenerateStep } from "@/lib/ppt/auto-generate-step";

export const runtime = "nodejs";
export const maxDuration = 300;

const PHASES = [
  "auth",
  "chapter",
  "members",
  "designation",
  "rules",
  "dataDriven",
  "catalog",
  "assets",
  "fingerprint",
  "submit",
  "lastStep",
] as const;

type Phase = (typeof PHASES)[number];

const MEMBER_SELECT = {
  id: true,
  firstName: true,
  lastName: true,
  company: true,
  category: true,
  profile: {
    select: {
      memberPhotoUrl: true,
      photoCropX: true,
      photoCropY: true,
      photoCropZoom: true,
      companyLogoUrl: true,
      companyName: true,
      presentingCategory: true,
      bniCategory: true,
      productServiceVideo: true,
      productPhotos: true,
      displayFirstName: true,
      displayLastName: true,
    },
  },
} as const;

function phaseIndex(phase: Phase): number {
  return PHASES.indexOf(phase);
}

export async function GET(request: NextRequest) {
  const started = Date.now();
  const timings: Record<string, number> = {};
  const mark = (name: string) => {
    timings[name] = Date.now() - started;
  };

  try {
    const { auth } = await import("@/lib/auth");
    const session = await auth();
    const platformAuthorization = await authorizePlatformAction(
      session,
      "health.diagnostics",
    );
    if (!platformAuthorization.ok) return platformAuthorization.response;

    const chapterId =
      request.nextUrl.searchParams.get("chapterId")?.trim() || "";
    if (!chapterId) {
      return NextResponse.json({ error: "chapterId required" }, { status: 400 });
    }
    const phaseParam =
      (request.nextUrl.searchParams.get("phase")?.trim() as Phase | undefined) ||
      "fingerprint";
    if (!PHASES.includes(phaseParam)) {
      return NextResponse.json(
        { error: `phase must be one of: ${PHASES.join(", ")}` },
        { status: 400 },
      );
    }

    const chapterAuthorization = await authorizeChapterAction(
      session,
      chapterId,
      phaseParam === "submit" ? "ppt.generate" : "ppt.read",
    );
    if (!chapterAuthorization.ok) return chapterAuthorization.response;
    mark("auth");

    if (phaseParam === "lastStep") {
      return NextResponse.json({
        ok: true,
        phase: "lastStep",
        last: readAutoGenerateStep(),
      });
    }
    const stopAt = phaseIndex(phaseParam);

    if (stopAt < phaseIndex("chapter")) {
      return NextResponse.json({ ok: true, phase: phaseParam, timings });
    }

    const chapter = await prisma.chapter.findUnique({
      where: { id: chapterId },
      select: { id: true, name: true, slug: true },
    });
    if (!chapter) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }
    mark("chapter");
    if (stopAt < phaseIndex("members")) {
      return NextResponse.json({
        ok: true,
        phase: phaseParam,
        chapter,
        timings,
      });
    }

    const members = await prisma.member.findMany({
      where: { status: "ACTIVE", chapterId },
      select: MEMBER_SELECT,
    });
    mark("members");
    if (stopAt < phaseIndex("designation")) {
      return NextResponse.json({
        ok: true,
        phase: phaseParam,
        chapter,
        memberCount: members.length,
        timings,
      });
    }

    const slides: Record<string, SlideData> = {};
    await buildDesignationSlides(slides, chapterId);
    mark("designation");
    if (stopAt < phaseIndex("rules")) {
      return NextResponse.json({
        ok: true,
        phase: phaseParam,
        chapter,
        memberCount: members.length,
        slideKeys: Object.keys(slides).length,
        timings,
      });
    }

    const seatingMembers = await loadPublishedSeatingMembers(chapterId);
    await buildRulesBasedSlides(
      slides,
      chapterId,
      members as MemberForSlide[],
      {},
      seatingMembers as MemberForSlide[] | null,
      undefined,
    );
    mark("rules");
    if (stopAt < phaseIndex("dataDriven")) {
      return NextResponse.json({
        ok: true,
        phase: phaseParam,
        chapter,
        memberCount: members.length,
        slideKeys: Object.keys(slides).length,
        timings,
      });
    }

    await buildDataDrivenSlides(
      slides,
      members as MemberForSlide[],
      {},
      chapterId,
    );
    mark("dataDriven");
    if (stopAt < phaseIndex("catalog")) {
      return NextResponse.json({
        ok: true,
        phase: phaseParam,
        chapter,
        memberCount: members.length,
        slideKeys: Object.keys(slides).length,
        timings,
      });
    }

    const allSlideDefs = await prisma.slideDefinition.findMany({
      where: { chapterId },
      orderBy: { displayOrder: "asc" },
      select: {
        slideKey: true,
        templateKey: true,
        isEnabled: true,
        isArchived: true,
        isCustom: true,
        config: true,
      },
    });
    const enabled: Record<string, boolean> = {};
    for (const d of allSlideDefs) enabled[d.slideKey] = d.isEnabled && !d.isArchived;
    const meetingData = {
      slides,
      enabled,
      slide_order: allSlideDefs.filter(d => !d.isArchived).map((d) => d.slideKey),
      custom_slide_defs: [],
    };
    mark("catalog");
    if (stopAt < phaseIndex("assets")) {
      return NextResponse.json({
        ok: true,
        phase: phaseParam,
        chapter,
        memberCount: members.length,
        slideKeys: Object.keys(slides).length,
        catalogCount: allSlideDefs.length,
        timings,
      });
    }

    const externalMap = prepareExternalPptxPayload(meetingData);
    const resolved = resolveAssetPathsDeep(meetingData) as Record<string, unknown>;
    mark("assets");
    if (stopAt < phaseIndex("fingerprint")) {
      return NextResponse.json({
        ok: true,
        phase: phaseParam,
        chapter,
        memberCount: members.length,
        slideKeys: Object.keys(slides).length,
        externalCount: Object.keys(externalMap).length,
        timings,
      });
    }

    const attachments = await collectExternalAttachments(externalMap);
    let fingerprint: string;
    try {
      fingerprint = createPptJobFingerprint({
        chapterId,
        payload: resolved,
        attachments,
        rendererVersion: getDeployedBuildVersion(),
      });
    } catch {
      return NextResponse.json(
        {
          ok: false,
          phase: "fingerprint",
          error: "Fingerprint generation failed",
          timings,
        },
        { status: 500 },
      );
    }
    mark("fingerprint");
    if (stopAt < phaseIndex("submit")) {
      return NextResponse.json({
        ok: true,
        phase: phaseParam,
        chapter,
        memberCount: members.length,
        slideKeys: Object.keys(slides).length,
        fingerprint,
        attachmentCount: attachments.length,
        timings,
      });
    }

    const job = await submitPptJob({
      fingerprint,
      chapterId,
      downloadFilename: buildZipDownloadFilename(chapter.name),
      payload: resolved,
      attachments,
      contractVersion: 1,
    });
    mark("submit");
    return NextResponse.json({
      ok: true,
      phase: phaseParam,
      chapter,
      timings,
      job: addPublicPptJobUrls(job),
    });
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error: "Probe failed",
        timings,
      },
      { status: 500 },
    );
  }
}
