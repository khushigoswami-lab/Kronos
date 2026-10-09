"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { useQueryClient } from "@tanstack/react-query";
import { actorCacheScope } from "@/lib/authorization/cache-scope";
import { isMemberFields, type MemberFields } from "@/lib/ppt/member-fields.mjs";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type PhotoRole = { id: string; name: string; fieldsUnderPhoto?: unknown };
const choices: { value: string; label: string; fields: MemberFields | null }[] = [
  { value: "legacy", label: "Use today's behavior", fields: null },
  { value: "name", label: "Name only", fields: {} },
  { value: "role", label: "Name + Role", fields: { role: true } },
  { value: "category", label: "Name + Category", fields: { category: true } },
  { value: "company", label: "Name + Company", fields: { company: true } },
  { value: "category-company", label: "Name + Category + Company", fields: { category: true, company: true } },
];
function choiceFor(value: unknown) {
  if (value == null || !isMemberFields(value)) return "legacy";
  return value.role ? "role" : value.category ? value.company ? "category-company" : "category" : value.company ? "company" : "name";
}

function useCaptionAccess(chapterId: string | null) {
  const { data: session, status } = useSession();
  const user = session?.user;
  const allowed = status === "authenticated" && !!chapterId && !!user?.id && (
    user.role === "SUPER_ADMIN" || user.role === "CHAPTER_ADMIN" ||
    user.chapterId === chapterId && user.designations?.includes("showrunner")
  );
  return { allowed: !!allowed, scope: actorCacheScope(user, chapterId) };
}

/** Saves only the caption column. Other role controls use their existing API. */
export function FieldsUnderPhotoControl({ chapterId, role }: { chapterId: string; role: PhotoRole }) {
  const id = useId();
  const client = useQueryClient();
  const { allowed, scope: actorScope } = useCaptionAccess(chapterId);
  const scope = `${actorScope}:${role.id}`;
  const current = useRef(scope); current.current = scope;
  const request = useRef<AbortController | null>(null);
  const initial = choiceFor(role.fieldsUnderPhoto);
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState(initial);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  useEffect(() => {
    setSaved(initial); setDraft(initial); setPending(false); setError(""); setSuccess(false);
    return () => { request.current?.abort(); request.current = null; };
  }, [scope, initial]);

  const save = async () => {
    if (!allowed || request.current || saved === draft) return;
    const controller = new AbortController(); request.current = controller;
    setPending(true); setError(""); setSuccess(false);
    try {
      const fields = choices.find((option) => option.value === draft)?.fields;
      if (fields === undefined) throw new Error("Choose a field setting.");
      const response = await fetch(`/api/chapters/${encodeURIComponent(chapterId)}/role-definitions/${encodeURIComponent(role.id)}`, {
        method: "PUT", cache: "no-store", signal: controller.signal,
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fieldsUnderPhoto: fields }),
      });
      const body = await response.json();
      if (controller.signal.aborted || current.current !== scope) return;
      if (!response.ok) throw new Error(body?.error || "Photo fields could not be saved. Try again.");
      if (!body?.data || !("fieldsUnderPhoto" in body.data)) throw new Error("Saved field response unavailable. Refresh and try again.");
      setSaved(choiceFor(body.data.fieldsUnderPhoto)); setSuccess(true);
      void client.invalidateQueries({ queryKey: ["role-definitions", chapterId] });
      void client.invalidateQueries({ queryKey: ["designations", chapterId] });
    } catch (failure) {
      if (!controller.signal.aborted && current.current === scope) setError(failure instanceof Error ? failure.message : "Photo fields could not be saved. Your choice is retained.");
    } finally {
      if (request.current === controller) request.current = null;
      if (current.current === scope) setPending(false);
    }
  };

  return <div className="space-y-2">
    <label htmlFor={id} className="text-sm font-medium">Fields under photos</label>
    <select id={id} aria-describedby={`${id}-help`} className="min-h-11 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50" value={draft} disabled={!allowed || pending} onChange={(event) => { setDraft(event.target.value); setError(""); setSuccess(false); }}>
      {choices.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
    <p id={`${id}-help`} className="text-xs leading-relaxed text-muted-foreground">Name is always shown. Role or Category uses line 2. Company uses line 3; Company-only leaves line 2 empty. Text fits automatically and photos stay in place. Presenter, champions, and saved v1 master layouts keep their own text settings.</p>
    <Button type="button" variant="outline" className="min-h-11" disabled={!allowed || pending || draft === saved} onClick={() => void save()}>{pending ? "Saving…" : "Save photo fields"}</Button>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {success && <p role="status" className="text-sm text-muted-foreground">Saved</p>}
  </div>;
}

export function RolePhotoFieldsDialog({ chapterId, role, onClose }: { chapterId: string; role: PhotoRole; onClose: () => void }) {
  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}><DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md"><DialogHeader><DialogTitle>Photo fields: {role.name}</DialogTitle><DialogDescription>Choose the text beneath this role&apos;s member photos.</DialogDescription></DialogHeader>
    <FieldsUnderPhotoControl key={`${chapterId}:${role.id}`} chapterId={chapterId} role={role} />
    <DialogFooter><Button type="button" variant="outline" onClick={onClose}>Close</Button></DialogFooter>
  </DialogContent></Dialog>;
}

/** Existing Slide Rules navigation exposes every role, including President. */
export function RolePhotoFieldsLauncher({ chapterId, roles }: { chapterId: string | null; roles: PhotoRole[] }) {
  const { allowed } = useCaptionAccess(chapterId);
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState("");
  const id = useId();
  const role = roles.find((entry) => entry.id === selected) ?? roles[0];
  if (!allowed || !chapterId) return null;
  return <>
    <Button type="button" variant="outline" size="sm" disabled={!roles.length} onClick={() => setOpen(true)}>Fields under photos</Button>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md"><DialogHeader><DialogTitle>Fields under photos</DialogTitle><DialogDescription>Choose a role and save its photo text setting.</DialogDescription></DialogHeader>
      <label htmlFor={id} className="text-sm font-medium">Role for photo fields</label>
      <select id={id} className="min-h-11 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" value={role?.id ?? ""} onChange={(event) => setSelected(event.target.value)}>{roles.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</select>
      {open && role && <FieldsUnderPhotoControl key={`${chapterId}:${role.id}`} chapterId={chapterId} role={role} />}
      <DialogFooter><Button type="button" variant="outline" onClick={() => setOpen(false)}>Close</Button></DialogFooter>
    </DialogContent></Dialog>
  </>;
}
