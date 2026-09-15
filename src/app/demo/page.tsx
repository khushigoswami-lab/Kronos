import Link from "next/link";
import type { Metadata } from "next";
import { Download, ExternalLink, FileText } from "lucide-react";

export const metadata: Metadata = {
  title: "Setup Guide | BNI Chapter Management",
  description: "Step-by-step visual setup guide on how to create, register, and activate your BNI chapter.",
};

export default function DemoPage() {
  return (
    <main className="min-h-screen bg-background text-foreground">
      {/* Header */}
      <header className="border-b border-border px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 bg-primary rounded-full flex items-center justify-center">
            <span className="text-primary-foreground font-bold text-sm">BNI</span>
          </div>
          <span className="font-semibold text-base">Chapter Management</span>
        </div>
        <div className="flex items-center gap-4">
          <Link href="/signup" className="text-sm font-medium text-primary hover:underline">
            Register Chapter →
          </Link>
          <Link href="/login" className="text-sm text-muted-foreground hover:text-foreground transition-colors">
            ← Back to Login
          </Link>
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-6 py-12 space-y-8">
        {/* Hero */}
        <div className="text-center space-y-3">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
            <FileText className="h-3.5 w-3.5" />
            Official Step-by-Step Setup Guide
          </span>
          <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
            How to Create and Set Up a New BNI Chapter
          </h1>
          <p className="text-muted-foreground text-lg max-w-2xl mx-auto">
            Follow this visual guide to register your BNI chapter, select member limits, set meeting details, configure admin information, and choose your activation modules.
          </p>

          <div className="pt-2 flex items-center justify-center gap-3">
            <a
              href="/docs/bni-chapter-setup-guide.pdf"
              download="How-to-Create-and-Set-Up-a-New-BNI-Chapter.pdf"
              className="inline-flex items-center gap-2 rounded-lg bg-primary text-primary-foreground px-4 py-2.5 text-sm font-semibold shadow hover:bg-primary/90 transition-colors"
            >
              <Download className="h-4 w-4" />
              Download PDF Guide
            </a>
            <a
              href="/docs/bni-chapter-setup-guide.pdf"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-lg border border-border bg-background px-4 py-2.5 text-sm font-medium text-foreground hover:bg-muted transition-colors"
            >
              <ExternalLink className="h-4 w-4" />
              Open Fullscreen
            </a>
          </div>
        </div>

        {/* PDF Document Viewer */}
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
                  className="inline-flex items-center gap-2 rounded-lg bg-primary text-primary-foreground px-4 py-2 text-sm font-semibold"
                >
                  <Download className="h-4 w-4" />
                  Download PDF Guide
                </a>
              </div>
            </iframe>
          </object>
        </div>

        {/* Request Form */}
        <div className="bg-card border border-border rounded-2xl p-8 max-w-xl mx-auto shadow-sm">
          <h2 className="text-2xl font-bold mb-1">Request a Demo Login</h2>
          <p className="text-muted-foreground text-sm mb-6">
            Fill in your details and we&apos;ll send you demo credentials within 24 hours.
          </p>

          <form
            action="mailto:demo@technodoc.in"
            method="get"
            className="space-y-4"
          >
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <label htmlFor="fname" className="text-sm font-medium">First Name</label>
                <input
                  id="fname"
                  name="fname"
                  type="text"
                  placeholder="Khushi"
                  required
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="lname" className="text-sm font-medium">Last Name</label>
                <input
                  id="lname"
                  name="lname"
                  type="text"
                  placeholder="Goswami"
                  required
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="email" className="text-sm font-medium">Email</label>
              <input
                id="email"
                name="email"
                type="email"
                placeholder="you@example.com"
                required
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="chapter" className="text-sm font-medium">Chapter Name</label>
              <input
                id="chapter"
                name="chapter"
                type="text"
                placeholder="BNI Your City"
                required
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="phone" className="text-sm font-medium">Phone (optional)</label>
              <input
                id="phone"
                name="phone"
                type="tel"
                placeholder="+91 98765 43210"
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>

            <button
              type="submit"
              className="w-full rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 transition-colors px-4 py-3 text-sm font-semibold"
            >
              Send Demo Request
            </button>
          </form>
        </div>

        <div className="flex flex-col items-center justify-center gap-2 pt-6 text-center">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Powered by TechnoDoc Solutions
          </p>
          <a
            href="https://technodoc.in"
            target="_blank"
            rel="noopener noreferrer"
            className="transition-transform hover:scale-105"
            title="TechnoDoc Solutions"
          >
            <img
              src="/images/TechnoDoc-Logo.png"
              alt="TechnoDoc Solutions"
              className="h-8 w-auto rounded-md bg-white p-1 shadow-sm opacity-85 hover:opacity-100 transition-opacity"
            />
          </a>
        </div>
      </div>
    </main>
  );
}
