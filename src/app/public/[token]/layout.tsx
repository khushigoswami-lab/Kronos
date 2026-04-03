import type { Viewport } from "next";
import { PublicThemeToggle } from "./PublicThemeToggle";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function PublicLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-background">
      <PublicThemeToggle />
      <main className="mx-auto max-w-3xl xl:max-w-5xl 2xl:max-w-6xl">{children}</main>
    </div>
  );
}
