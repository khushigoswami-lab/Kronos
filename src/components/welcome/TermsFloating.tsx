"use client";

import { FileText } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

export const TERMS_ITEMS = [
  {
    title: "Training Included:",
    description:
      "Complete operational training is provided for chapter administrators and leadership team.",
  },
  {
    title: "Initial Setup:",
    description: "Dedicated setup assistance will incur an initial setup fee.",
  },
  {
    title: "Meeting Setup Support:",
    description:
      "Live meeting setup support will be additionally charged at ₹3,000.",
  },
] as const;

export function TermsCard({ className = "" }: { className?: string }) {
  return (
    <div
      id="terms"
      className={`rounded-xl border border-border/80 bg-muted/40 p-5 shadow-sm text-left backdrop-blur transition-all hover:border-primary/30 hover:shadow-md ${className}`}
    >
      <div className="flex items-center gap-2 text-foreground font-semibold text-sm">
        <FileText className="h-4 w-4 text-primary" aria-hidden="true" />
        <span>Terms &amp; Conditions</span>
      </div>
      <ul className="mt-3 space-y-2 text-xs sm:text-sm text-muted-foreground">
        {TERMS_ITEMS.map((item) => (
          <li key={item.title} className="flex items-start gap-2">
            <span className="text-primary font-bold">•</span>
            <span>
              <strong className="text-foreground">{item.title}</strong>{" "}
              {item.description}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function TermsFloating() {
  return (
    <div className="fixed bottom-5 right-5 z-40 print:hidden">
      <Dialog>
        <DialogTrigger asChild>
          <button
            type="button"
            className="group flex items-center gap-2 rounded-full border border-border/80 bg-background/95 px-4 py-2 text-xs font-semibold text-foreground shadow-lg backdrop-blur hover:bg-accent hover:border-primary/50 transition-all duration-150 hover:scale-105 active:scale-95"
            aria-label="View Terms & Conditions"
          >
            <FileText className="h-4 w-4 text-primary transition-transform group-hover:rotate-6" aria-hidden="true" />
            <span>Terms &amp; Conditions</span>
          </button>
        </DialogTrigger>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-semibold">
              <FileText className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>Terms &amp; Conditions</span>
            </DialogTitle>
          </DialogHeader>
          <ul className="mt-2 space-y-3 text-xs sm:text-sm text-muted-foreground">
            {TERMS_ITEMS.map((item) => (
              <li key={item.title} className="flex items-start gap-2">
                <span className="text-primary font-bold">•</span>
                <span>
                  <strong className="text-foreground">{item.title}</strong>{" "}
                  {item.description}
                </span>
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>
    </div>
  );
}
