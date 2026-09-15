import Link from "next/link";
import type { Metadata } from "next";
import DemoViewer from "./DemoViewer";
import { PlayCircle } from "lucide-react";

export const metadata: Metadata = {
  title: "Demo Video & Setup Guide | BNI Chapter Management",
  description: "Watch the BNI chapter walkthrough demo video or explore the step-by-step visual PDF setup guide.",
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
            <PlayCircle className="h-3.5 w-3.5" />
            Walkthrough &amp; Setup Guide
          </span>
          <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
            See It In Action
          </h1>
          <p className="text-muted-foreground text-lg max-w-2xl mx-auto">
            Watch how BNI Chapters manage meetings, scores, presentations and more — all from one dashboard.
          </p>
        </div>

        {/* Demo Video & Add-on PDF Viewer */}
        <DemoViewer />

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
