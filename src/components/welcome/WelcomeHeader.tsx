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
              K
            </span>
          </span>
          <span style={{ fontFamily: FONT_DISPLAY }} className="text-lg font-semibold">
            Kronos
          </span>
        </Link>

        <nav className="hidden items-center gap-6 text-sm text-muted-foreground sm:flex">
          <a href="#how-it-works" className="transition-colors duration-150 hover:text-foreground">
            How it works
          </a>
          <a href="#modules" className="transition-colors duration-150 hover:text-foreground">
            Modules
          </a>
        </nav>

        <ThemeToggle variant="full" />
      </div>
    </header>
  );
}
