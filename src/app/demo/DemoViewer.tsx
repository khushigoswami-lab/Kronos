"use client";

import { useState } from "react";
import Link from "next/link";
import { Download, ExternalLink, FileText, Play, Video } from "lucide-react";

export default function DemoViewer() {
  const [viewMode, setViewMode] = useState<"video" | "pdf">("video");

  return (
    <div className="space-y-8">
      {/* Segmented Mode Switcher & Actions */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pb-2">
        <div className="inline-flex p-1 rounded-xl bg-muted border border-border">
          <button
            type="button"
            onClick={() => setViewMode("video")}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-all ${
              viewMode === "video"
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground hover:bg-background/50"
            }`}
          >
            <Video className="h-4 w-4" />
            <span>Demo Video</span>
          </button>

          <button
            type="button"
            onClick={() => setViewMode("pdf")}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-all ${
              viewMode === "pdf"
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground hover:bg-background/50"
            }`}
          >
            <FileText className="h-4 w-4" />
            <span>Setup Guide (PDF)</span>
            <span className="ml-1 text-[10px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-600 dark:text-amber-400">
              Add-on
            </span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <a
            href="/docs/bni-chapter-setup-guide.pdf"
            download="How-to-Create-and-Set-Up-a-New-BNI-Chapter.pdf"
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3.5 py-2 text-xs font-semibold text-foreground hover:bg-muted transition-colors"
            title="Download PDF setup guide"
          >
            <Download className="h-3.5 w-3.5 text-primary" />
            Download PDF
          </a>
          <a
            href="/docs/bni-chapter-setup-guide.pdf"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3.5 py-2 text-xs font-semibold text-foreground hover:bg-muted transition-colors"
            title="Open PDF fullscreen in new tab"
          >
            <ExternalLink className="h-3.5 w-3.5 text-muted-foreground" />
            Fullscreen PDF
          </a>
        </div>
      </div>

      {/* Main Display Container */}
      {viewMode === "video" ? (
        <div className="space-y-6">
          {/* HTML5 Demo Video Player */}
          <div className="relative rounded-2xl overflow-hidden shadow-2xl border border-border bg-black aspect-[16/10] sm:aspect-video w-full flex items-center justify-center">
            <video
              src="/videos/bni-chapter-setup-guide.mp4"
              poster="/videos/bni-demo-poster.jpg"
              controls
              playsInline
              preload="metadata"
              className="w-full h-full object-contain"
            >
              <p className="text-white text-sm p-4 text-center">
                Your browser does not support HTML5 video playback. Please download the setup guide or view the PDF.
              </p>
            </video>
          </div>

          {/* Add-on PDF Callout Banner */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-5 rounded-2xl border border-border bg-card shadow-sm">
            <div className="flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-primary/10 flex items-center justify-center text-primary shrink-0">
                <FileText className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold">Step-by-Step PDF Setup Guide</h3>
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-primary/10 text-primary uppercase">
                    Available as Add-on
                  </span>
                </div>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Prefer a document? View all 24 setup steps with screenshots, admin settings, and module activations.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setViewMode("pdf")}
                className="inline-flex items-center gap-1.5 rounded-lg border border-primary/40 bg-primary/5 hover:bg-primary/10 text-primary px-3.5 py-2 text-xs font-semibold transition-colors"
              >
                <FileText className="h-3.5 w-3.5" />
                View PDF in Browser
              </button>
              <a
                href="/docs/bni-chapter-setup-guide.pdf"
                download="How-to-Create-and-Set-Up-a-New-BNI-Chapter.pdf"
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 px-3.5 py-2 text-xs font-semibold shadow-sm transition-colors"
              >
                <Download className="h-3.5 w-3.5" />
                Download (2.1 MB)
              </a>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setViewMode("video")}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              ← Return to Demo Video
            </button>
            <span className="text-xs text-muted-foreground">
              Official 24-Step Chapter Setup Guide
            </span>
          </div>

          {/* PDF Viewer */}
          <div className="rounded-2xl overflow-hidden shadow-2xl border border-border bg-muted/40 w-full h-[850px] relative">
            <object
              data="/docs/bni-chapter-setup-guide.pdf#toolbar=1&navpanes=0"
              type="application/pdf"
              className="w-full h-full border-0"
            >
              <iframe
                src="/docs/bni-chapter-setup-guide.pdf#toolbar=1&navpanes=0"
                title="How to Create and Set Up a New BNI Chapter"
                className="w-full h-full border-0"
              >
                <div className="flex flex-col items-center justify-center h-full p-6 text-center">
                  <p className="text-muted-foreground mb-4">
                    Your browser does not support inline PDF viewing.
                  </p>
                  <a
                    href="/docs/bni-chapter-setup-guide.pdf"
                    download="How-to-Create-and-Set-Up-a-New-BNI-Chapter.pdf"
                    className="inline-flex items-center gap-2 rounded-lg bg-primary text-primary-foreground px-4 py-2 text-sm font-semibold"
                  >
                    <Download className="h-4 w-4" />
                    Download PDF Guide
                  </a>
                </div>
              </iframe>
            </object>
          </div>
        </div>
      )}
    </div>
  );
}
