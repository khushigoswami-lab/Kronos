"use client";

import type { PptJobWarning, PptSlideWarning } from "@/lib/ppt/jobs/types";
import { membershipTenureWarningReason, publicWarningText as publicText } from "@/lib/ppt/jobs/warnings";

const OMITTED_CODES = new Set([
  "SLIDE_OMITTED", "SLIDE_SKIPPED_MISSING_MEDIA", "SLIDE_NOT_IN_DECK_ORDER",
]);

function isOmission(warning: PptJobWarning): warning is PptSlideWarning {
  return OMITTED_CODES.has(warning.code) && "reason" in warning;
}

/** One readable list shared by every finished-deck download surface. */
export function DeckWarnings({
  warnings = [],
  cutoffDate,
}: {
  warnings?: readonly PptJobWarning[];
  cutoffDate?: string;
}) {
  if (!warnings.length) return null;
  const omissions = warnings.filter(isOmission);
  const advisories = warnings.filter((warning) => !isOmission(warning));
  return (
    <div role="alert" aria-label="Deck Warnings" className="rounded-md border border-border bg-muted/40 p-3 text-sm text-foreground space-y-2 break-words">
      {omissions.length > 0 && (
        <>
          <p className="font-medium">
            {omissions.length} {omissions.length === 1 ? "Slide Was" : "Slides Were"} Left Out
          </p>
          <ul className="list-disc pl-5 space-y-1">
            {omissions.map((warning, index) => {
              const effectiveCutoff = publicText(warning.cutoffDate || cutoffDate, "");
              return (
                <li key={`${warning.code}:${warning.slideKey}:${index}`}>
                  <span className="font-medium">{publicText(warning.label, publicText(warning.slideKey, "Slide"))}</span>
                  {": "}{publicText(warning.reason, "The slide could not be included.")}
                  {effectiveCutoff && (
                    <span className="text-muted-foreground text-xs block mt-0.5">
                      Report cutoff: {effectiveCutoff}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
      {advisories.length > 0 && (
        <ul className="list-disc pl-5 space-y-1">
          {advisories.map((warning, index) => {
            const effectiveCutoff = publicText(("cutoffDate" in warning ? warning.cutoffDate : undefined) || cutoffDate, "");
            const tenureReason = membershipTenureWarningReason(warning);
            return (
              <li key={`${warning.code}:${warning.slideKey}:${index}`}>
                {warning.code === 'STATS_CARDS_PRESENT' && 'slideCount' in warning ? (
                  <>STATS_CARDS_PRESENT: {warning.slideCount} stats slides contain {warning.cardCount} PPT Builder cards. Their saved card values are used; Use Central Values does not change those decks.</>
                ) : warning.code === "CHAMPION_PAGE_CAP_EXCEEDED" && "requiredPages" in warning ? (
                  <>Champion recognition will include all {warning.requiredPages} required pages; the chapter advisory limit is {warning.configuredCap}.</>
                ) : warning.code === "ATTACHMENT_MISSING" && "reason" in warning ? (
                  <><span className="font-medium">{publicText("label" in warning ? warning.label : undefined, publicText(warning.slideKey, "Presentation"))}</span>: {publicText(warning.reason, "No presentation uploaded.")}</>
                ) : tenureReason ? (
                  <><span className="font-medium">{publicText("label" in warning ? warning.label : undefined, publicText(warning.slideKey, "Member"))}</span>: {tenureReason}</>
                ) : (
                  <><span className="font-medium">{publicText("label" in warning ? warning.label : undefined, publicText(warning.slideKey, "Presentation"))}</span>: A presentation warning was reported.</>
                )}
                {effectiveCutoff && (
                  <span className="text-muted-foreground text-xs block mt-0.5">
                    Report cutoff: {effectiveCutoff}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
