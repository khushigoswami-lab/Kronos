import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Fix workspace root detection
  turbopack: {
    root: process.cwd(),
    resolveAlias: {
      tailwindcss: "tailwindcss",
    },
  },
  // Output standalone for Docker deployment
  output: "standalone",

  // External packages for server-side usage
  // Keep pdf-parse's Node entry, native canvas loading and PDF worker paths
  // intact. Its browser/PDF.js runtime must not be bundled into import routes.
  serverExternalPackages: ["nodemailer", "pdf-parse"],
  // PDF.js loads these through Node/dynamic paths that standalone tracing
  // cannot discover. Include the native binding and worker for PDF imports.
  outputFileTracingIncludes: {
    "/api/chapters/*/import{,/**}": [
      "./node_modules/@napi-rs/canvas/**/*",
      "./node_modules/@napi-rs/canvas-*/**/*",
      "./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs",
    ],
  },

  // Production optimizations
  poweredByHeader: false,

  // Strict mode for development
  reactStrictMode: true,

  // Limit worker threads to prevent runaway process spawning
  experimental: {
    cpus: 2, // Max 2 CPU cores for compilation
    workerThreads: false, // Disable worker threads
    // Allow request bodies up to 1 GB so slide-content uploads can
    // accept videos up to VIDEO_MAX_BYTES (1 GB) before the per-type
    // validator in src/lib/uploads/slide-content-upload.mjs runs. The
    // default of 10 MB silently truncated multipart bodies and threw
    // "Failed to parse body as FormData" 500s for pptx > 10 MB.
    //
    // Verified at runtime in Next.js 16.1.1 by reading the inlined
    // nextConfig JSON in /app/server.js — the consumed key is
    // `proxyClientMaxBodySize`, not `middlewareClientMaxBodySize` (the
    // latter is a legacy alias referenced by some docs but absent from
    // 16.1.1's server build). Use a plain integer (bytes); the string
    // form '600mb' is not accepted by 16.1.1.
    //
    // C21: bumped from 600 MB to 1 GB to cover VIDEO_MAX_BYTES (1 GB)
    // after production incidents with 450-500 MB videos erroring out.
    proxyClientMaxBodySize: 1073741824, // 1 GB (= 1024 * 1024 * 1024)
  },

  // Reduce memory footprint during development
  onDemandEntries: {
    maxInactiveAge: 25 * 1000, // 25 seconds
    pagesBufferLength: 2, // Only keep 2 pages in memory
  },

  // Image optimization
  images: {
    remotePatterns: [
      // Add remote image domains if needed
    ],
  },

  // R13 MR-B (2026-05-08): /designations renamed to /assignments. 307
  // (temporary) redirects keep deep links + bookmarks working until users
  // adopt the new URL. Temporary (not 308) so we can flip targets in a
  // future round without browser permanent-cache surprises. The query
  // string is preserved automatically by Next.js.
  async redirects() {
    return [
      { source: "/designations", destination: "/assignments", permanent: false },
      { source: "/designations/:path*", destination: "/assignments/:path*", permanent: false },
      { source: "/performance-reports", destination: "/traffic-lights", permanent: false },
      { source: "/:chapterSlug/performance-reports", destination: "/:chapterSlug/traffic-lights", permanent: false },
    ];
  },

  // Bug B fix (2026-05-03): Next.js standalone mode indexes /public ONCE at
  // container startup, so files written to volume-mounted upload dirs
  // (/app/public/uploads/{members,profile,slide-content}/...) AFTER startup
  // return 404 from static serving. Wire /uploads/* to the existing
  // /api/uploads/[...path] route as an afterFiles fallthrough — fast path
  // (built-in /public file) still hits Next.js static; uploads written
  // post-startup hit the API route which reads from disk on-demand.
  async rewrites() {
    return {
      // Legacy layout URLs can remain byte-compatible only for records the
      // server has explicitly published. This runs before public-file lookup,
      // so a retained historical file can never bypass the publishing scope.
      beforeFiles: [
        {
          source: "/uploads/layouts/:chapterId/:filename",
          destination: "/api/public/layout-assets/:chapterId/:filename",
        },
        { source: "/uploads/members/:path*", destination: "/api/uploads/members/:path*" },
        { source: "/uploads/profile/:path*", destination: "/api/uploads/profile/:path*" },
        { source: "/uploads/slide-content/:path*", destination: "/api/uploads/slide-content/:path*" },
        { source: "/uploads/rnt-swap/:path*", destination: "/api/uploads/rnt-swap/:path*" },
        { source: "/uploads/:chapterId([0-9a-fA-F-]{36})/:path*", destination: "/api/uploads/:chapterId/:path*" },
      ],
      afterFiles: [
        { source: "/uploads/:path*", destination: "/api/uploads/:path*" },
      ],
      // `fallback` runs after ALL routes (static AND dynamic) have been tried.
      // The chapter slug catch-all must live here so that real app routes like
      // /members/[id] and /profile-reviews/[id] are matched first.
      // (`afterFiles` fires before dynamic [id] routes, which caused those
      // pages to 404 — the slug regex matched their UUID segments.)
      fallback: [
        {
          source: "/:slug([a-z0-9-]+)/:memberId([a-f0-9-]+)",
          destination: "/public/:slug/:memberId",
        },
        { source: "/:slug([a-z0-9-]+)", destination: "/public/:slug" },
      ],
    };
  },

  // Security headers
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          {
            key: "X-Frame-Options",
            value: "SAMEORIGIN",
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
        ],
      },
      // N6: COEP/COOP for /slide-manager so ffmpeg.wasm can use
      // SharedArrayBuffer to compress videos client-side before upload.
      // Scoped (NOT global) — applying COEP globally would block third-
      // party iframes / cross-origin images on other pages.
      {
        source: "/slide-manager/:path*",
        headers: [
          {
            key: "Cross-Origin-Embedder-Policy",
            value: "require-corp",
          },
          {
            key: "Cross-Origin-Opener-Policy",
            value: "same-origin",
          },
        ],
      },
    ];
  },

  webpack: (config, { dev }) => {
    if (dev) {
      config.watchOptions = {
        poll: 1000,
        aggregateTimeout: 300,
        ignored: [
          "**/.git/**",
          "**/node_modules/**",
          "**/.worktrees/**",
          "**/.next/**",
          "**/ppt-service/**",
        ],
      };
    }
    return config;
  },
};

export default nextConfig;
