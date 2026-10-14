"use client";

import { useRef, useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { useCreateMember } from "@/hooks/useMembers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

export function AddMemberDialog({ chapterId }: { chapterId: string }) {
  const createMember = useCreateMember();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const submitting = useRef(false);

  return (
    <Dialog open={open} onOpenChange={value => {
      if (!submitting.current) { setError(""); setOpen(value); }
    }}>
      <DialogTrigger asChild>
        <Button><Plus className="mr-2 h-4 w-4" aria-hidden="true" />Add Member</Button>
      </DialogTrigger>
      <DialogContent className={`max-h-[90dvh] overflow-y-auto ${createMember.isPending ? "[&>button]:hidden" : ""}`}
        onEscapeKeyDown={event => { if (submitting.current) event.preventDefault(); }}
        onInteractOutside={event => { if (submitting.current) event.preventDefault(); }}>
        <form onSubmit={async event => {
          event.preventDefault();
          if (submitting.current) return;
          const values = new FormData(event.currentTarget);
          const field = (name: string) => String(values.get(name) ?? "").trim();
          submitting.current = true;
          setError("");
          try {
            await createMember.mutateAsync({ chapterId, data: {
              firstName: field("firstName"), lastName: field("lastName"), email: field("email"),
              company: field("company"), category: field("category"), joinDate: field("joinDate"),
            } });
            setOpen(false);
          } catch (cause) {
            setError(cause instanceof Error ? cause.message : "Failed to add member. Please try again.");
          } finally { submitting.current = false; }
        }}>
          <DialogHeader>
            <DialogTitle>Add Member</DialogTitle>
            <DialogDescription>
              This member will be waiting for BNI and available for seating and the deck.
              A future BNI report links automatically only with the exact same name.
            </DialogDescription>
          </DialogHeader>
          <fieldset disabled={createMember.isPending} className="grid gap-4 my-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5"><Label htmlFor="add-member-first-name">First name</Label>
                <Input id="add-member-first-name" name="firstName" required maxLength={50} autoComplete="given-name" /></div>
              <div className="space-y-1.5"><Label htmlFor="add-member-last-name">Last name</Label>
                <Input id="add-member-last-name" name="lastName" required maxLength={50} autoComplete="family-name" /></div>
            </div>
            <div className="space-y-1.5"><Label htmlFor="add-member-email">Email</Label>
              <Input id="add-member-email" name="email" type="email" required autoComplete="email" /></div>
            <div className="space-y-1.5"><Label htmlFor="add-member-company">Company</Label>
              <Input id="add-member-company" name="company" required maxLength={100} autoComplete="organization" /></div>
            <div className="space-y-1.5"><Label htmlFor="add-member-category">Category</Label>
              <Input id="add-member-category" name="category" required maxLength={100} /></div>
            <div className="space-y-1.5"><Label htmlFor="add-member-join-date">Join date</Label>
              <Input id="add-member-join-date" name="joinDate" type="date" required /></div>
          </fieldset>
          {error && <p role="alert" className="text-sm text-destructive mb-4">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={createMember.isPending} onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={createMember.isPending}>
              {createMember.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
              {createMember.isPending ? "Saving..." : "Save Member"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
