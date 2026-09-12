import Link from "next/link";
import { Users } from "lucide-react";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { Button } from "@/components/ui/button";

const FONT_DISPLAY = "var(--font-display, 'Fraunces', serif)";

const NAV_LINKS = [
  { href: "/#about", label: "About" },
  { href: "/#features", label: "Features" },
  { href: "/#how-it-works", label: "How it works" },
  { href: "/#benefits", label: "Benefits" },
  { href: "/pricing", label: "Pricing" },
  { href: "/#contact", label: "Contact" },
] as const;

export function WelcomeHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-border/60 bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-6 py-3.5 sm:px-8 lg:px-12">
        <div className="flex items-center gap-3">
          <Link href="/" className="flex shrink-0 items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <Users className="h-4 w-4" />
            </span>
            <span style={{ fontFamily: FONT_DISPLAY }} className="text-lg font-semibold">
              Chapter Management
            </span>
          </Link>
          <div className="hidden md:flex items-center gap-2 border-l border-border/70 pl-3">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Powered by
            </span>
            <a
              href="https://technodoc.in"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center transition-opacity hover:opacity-80"
              aria-label="Powered by TechnoDoc Solutions"
              title="Powered by TechnoDoc Solutions"
            >
              <img
                src="/images/TechnoDoc-Logo.png"
                alt="TechnoDoc Solutions"
                className="h-6 w-auto object-contain rounded bg-white p-0.5 shadow-xs"
              />
            </a>
          </div>
        </div>

        <nav className="hidden items-center gap-5 text-sm text-muted-foreground xl:flex">
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="transition-colors duration-150 hover:text-foreground"
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-2 sm:gap-3">
          <ThemeToggle variant="full" />
          <Button asChild variant="outline" size="sm">
            <Link href="/login">Log in</Link>
          </Button>
          <Button asChild size="sm" className="hidden sm:inline-flex">
            <Link href="/signup">Sign up</Link>
          </Button>
        </div>
      </div>
    </header>
  );
}
