import type { Metadata } from "next";
import { PublicThemeToggle } from "./PublicThemeToggle";

export const metadata: Metadata = {
  robots: "noindex, nofollow",
};

export default function ProfileLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-background">
      <PublicThemeToggle />
      {children}
    </div>
  );
}
