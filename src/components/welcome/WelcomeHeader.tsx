import Link from "next/link";
import { ThemeToggle } from "@/components/layout/ThemeToggle";

const FONT_DISPLAY = "var(--font-display, 'Fraunces', serif)";

export function WelcomeHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-border/60 bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-3.5 sm:px-8 lg:px-12">
        <Link href="/welcome" className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <span style={{ fontFamily: FONT_DISPLAY }} className="text-base font-semibold">
              BNI
            </span>
          </span>
          <span style={{ fontFamily: FONT_DISPLAY }} className="text-lg font-semibold">
            Chapter Management
          </span>
        </Link>

        <nav className="hidden items-center gap-6 text-sm text-muted-foreground sm:flex">
          <a href="#how-it-works" className="transition-colors duration-150 hover:text-foreground">
            How it works
          </a>
          <a href="#faq" className="transition-colors duration-150 hover:text-foreground">
            FAQ&apos;S
          </a>
        </nav>

        <div className="flex items-center gap-3 sm:gap-4">
          <div className="flex h-9 items-center gap-1 rounded-full border border-border/70 bg-muted/40 p-1">
            <Link
              href="/login"
              className="inline-flex h-7 items-center rounded-full px-3.5 text-sm font-medium text-muted-foreground transition-colors duration-150 hover:bg-background hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              Log in
            </Link>
            <Link
              href="/signup"
              className="inline-flex h-7 items-center rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground shadow transition-colors duration-150 hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              Sign up
            </Link>
          </div>
          <ThemeToggle variant="full" />
        </div>
      </div>
    </header>
  );
}
