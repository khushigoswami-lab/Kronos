import React from "react";
import { createRoot } from "react-dom/client";
import { RoleDefaultsEditor } from "../../../src/components/admin/RoleDefaultsEditor";
import type { RoleDefaultSnapshot } from "../../../src/lib/roles/default-version-contract";
import "../../../src/app/globals.css";

const snapshot: RoleDefaultSnapshot = {
  versionId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", versionNumber: 1, createdAt: "2026-10-03T00:00:00Z",
  sourceKind: "CANONICAL_CHAPTER", sourceReference: "kronos", sourceManifestHash: "a".repeat(64), manifestHash: "b".repeat(64), blueprints: [],
  templates: [
    { slug: "president", name: "President", displayOrder: 1, isEnabled: true, allowMultiple: false, frequency: "TENURE", displayMode: "ROLE_TITLE", maxPerSlide: 1, maxSlidePages: null,
      mappings: [{ slideKey: "slide_04_president_announcement_1", templateKey: "sponsor_card", displayOrder: 1, displayMode: "ROLE_TITLE" }] },
    { slug: "secratary-treasurer-report", name: "Secretary Treasurer Report", displayOrder: 2, isEnabled: true, allowMultiple: false, frequency: "WEEKLY", displayMode: "COMPANY_INFO", maxPerSlide: 1, maxSlidePages: null,
      mappings: [{ slideKey: "slide_70_st_report_2", templateKey: "title_only", displayOrder: 1, displayMode: "COMPANY_INFO" }] },
  ],
};

createRoot(document.getElementById("root")!).render(<main className="mx-auto max-w-6xl p-4 sm:p-8"><RoleDefaultsEditor snapshot={snapshot} publish={async (input) => {
  if (new URLSearchParams(location.search).has("reject")) throw new Error("Defaults changed. Review the latest version before publishing.");
  // Pure component fixture: no route, authentication, database or provider.
  return { ...snapshot, ...input, versionId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", versionNumber: 2 };
}} /></main>);
