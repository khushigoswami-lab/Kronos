import Link from "next/link";
import { ArrowRight, Sparkles } from "lucide-react";

export function PublicFooter() {
  return (
    <footer className="w-full border-t border-border/70 bg-card/40 mt-12 py-8 transition-colors">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col items-center text-center gap-5">
        {/* "Own Your Chapter" Call-to-Action */}
        <div className="inline-flex flex-col sm:flex-row items-center gap-2 sm:gap-3 px-4 py-2 rounded-xl bg-background/80 border border-border/80 shadow-2xs text-xs sm:text-sm">
          <span className="flex items-center gap-1.5 text-muted-foreground font-medium">
            <Sparkles className="w-3.5 h-3.5 text-primary shrink-0" />
            <span>Want this automated scoreboard for your own chapter?</span>
          </span>
          <Link
            href="/signup"
            className="inline-flex items-center gap-1 font-semibold text-primary hover:text-primary/80 transition-colors hover:underline"
          >
            <span>Set up your chapter</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {/* Powered by TechnoDoc Solutions Branding */}
        <div className="flex flex-col items-center gap-2">
          <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-bold">
            Powered by TechnoDoc Solutions
          </p>
          <a
            href="https://technodoc.in"
            target="_blank"
            rel="noopener noreferrer"
            className="group inline-flex items-center gap-2 transition-opacity hover:opacity-100 opacity-80"
            title="TechnoDoc Solutions"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/TechnoDoc-Logo.png"
              alt="TechnoDoc Solutions"
              className="h-8 w-auto object-contain bg-white rounded p-1 shadow-2xs border border-border/40 group-hover:scale-105 transition-transform"
            />
          </a>
          <p className="text-[11px] text-muted-foreground/70">
            Automated Chapter Performance & Meeting Operations
          </p>
        </div>
      </div>
    </footer>
  );
}
