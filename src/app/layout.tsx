import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { Providers } from "./providers";

// Self-hosted variable fonts. Extracted from @fontsource-variable/fraunces +
// @fontsource-variable/geist-mono and committed to src/app/fonts/. Avoids
// next/font/google's build-time fetch from fonts.googleapis.com, which fails
// non-deterministically on the GitLab CE runner (the same runner-side DNS
// flake hit MR-C's deploy + MR-D twice). To refresh: temporarily
// `npm install --save-exact @fontsource-variable/fraunces @fontsource-variable/geist-mono`,
// copy the relevant .woff2 files from node_modules/@fontsource-variable/<font>/files/
// into src/app/fonts/, then uninstall the packages.
const fraunces = localFont({
  src: "./fonts/fraunces-latin-opsz-variable.woff2",
  variable: "--font-display",
  display: "swap",
});

const geistMono = localFont({
  src: "./fonts/geist-mono-latin-wght-variable.woff2",
  variable: "--font-mono",
  display: "swap",
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
};

export const metadata: Metadata = {
  title: "BNI TLR Tracker",
  description: "Traffic Light Report tracking system for BNI chapters",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning className={`${fraunces.variable} ${geistMono.variable}`}>
      <body className="font-sans antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
