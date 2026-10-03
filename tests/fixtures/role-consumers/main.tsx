import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SessionProvider } from "next-auth/react";
import { RoleDefinitionEditor } from "../../../src/components/roles/RoleDefinitionDialog";
import { Button } from "../../../src/components/ui/button";
import type { RoleDefinition } from "../../../src/hooks/useRoleDefinitions";
import type { SlideDefinition } from "../../../src/hooks/useSlideDefinitions";
import "../../../src/app/globals.css";
const role: RoleDefinition = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", chapterId: "chapter-a", name: "Sponsor", slug: "sponsor", allowMultiple: true, frequency: "MONTHLY", displayOrder: 0, isActive: true, maxPerSlide: 4, maxSlidePages: null, displayMode: "ROLE_TITLE", assigneeCount: 0, lastUpdated: null, slideMappings: [], mappingRevision: 4, updatedAt: "2026-10-03T00:00:00Z", defaultTemplateSlug: null };
const slides = Array.from({ length: 19 }, (_, index) => ({ id: `owned-slide-${index}`, chapterId: "chapter-a", slideKey: `custom_fixture_${index}`, label: `Custom sponsor ${index}`, slideType: "DESIGNATION", templateKey: "sponsor_card", isCustom: true })) as SlideDefinition[];
function Fixture() {
  const [open, setOpen] = useState(false); const [edit, setEdit] = useState(false); const [chapter, setChapter] = useState("chapter-a");
  return <main className="mx-auto max-w-6xl p-4 sm:p-8"><p className="mb-4 text-sm">Isolated browser component fixture. Network routes are intercepted by the test; this is no authentication or live database acceptance.</p><label>Fixture chapter<select aria-label="Fixture chapter" value={chapter} onChange={(event) => setChapter(event.target.value)}><option value="chapter-a">Chapter A</option><option value="chapter-b">Chapter B</option></select></label><Button onClick={() => { setEdit(false); setOpen(true); }}>Create role editor</Button><Button onClick={() => { setEdit(true); setOpen(true); }}>Existing role editor</Button>{open && <RoleDefinitionEditor key={`${chapter}:${edit}`} chapterId={chapter} role={edit ? { ...role, chapterId: chapter } : undefined} roles={edit ? [{ ...role, chapterId: chapter }] : []} slides={slides.map((slide) => ({ ...slide, chapterId: chapter }))} onClose={() => setOpen(false)} />}</main>;
}
createRoot(document.getElementById("root")!).render(<SessionProvider session={{ expires: "2099-01-01T00:00:00Z", user: { id: "pure-browser-actor", role: "SUPER_ADMIN", chapterId: null, chapterSlug: null, firstName: "Pure", lastName: "Browser", renewalLockoutAt: null, memberId: null, planKeys: [], allowedPages: [], permissionRevision: "pure-ui-only" } }} refetchOnWindowFocus={false}><QueryClientProvider client={new QueryClient()}><Fixture /></QueryClientProvider></SessionProvider>);