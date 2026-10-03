"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { PurchaseStub } from "@/components/onboarding/PurchaseStub";
export function RenewButton({ chapterId }: { chapterId: string }) {
  const [open, setOpen] = useState(false);
  return open ? <PurchaseStub chapterIdOverride={chapterId} purchaseContext="renewal" /> : <Button onClick={() => setOpen(true)}>Choose modules to renew</Button>;
}
