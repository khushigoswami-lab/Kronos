import Link from "next/link";
import { ThemeToggle } from "@/components/layout/ThemeToggle";

const FONT_DISPLAY = "var(--font-display, 'Fraunces', serif)";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="relative flex min-h-screen items-center justify-center bg-background px-4 py-12 sm:px-6 lg:px-8">
      <div className="absolute right-4 top-4 sm:right-6 sm:top-6">
        <ThemeToggle variant="full" />
      </div>
      <div className="w-full max-w-md space-y-8">
        <div className="text-center">
          <Link href="/welcome" className="inline-flex flex-col items-center gap-3">
            <span className="flex h-16 w-16 items-center justify-center rounded-full bg-primary text-primary-foreground">
              <span style={{ fontFamily: FONT_DISPLAY }} className="text-2xl font-semibold">
                K
              </span>
            </span>
            <span style={{ fontFamily: FONT_DISPLAY }} className="text-3xl font-semibold text-foreground">
              Kronos
            </span>
          </Link>
          <p className="mt-2 text-sm text-muted-foreground">
            Traffic Light Report Management System
          </p>
        </div>
        {children}
      </div>
    </div>
  );
}
