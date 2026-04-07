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
  serverExternalPackages: ["nodemailer"],

  // Production optimizations
  poweredByHeader: false,

  // Strict mode for development
  reactStrictMode: true,

  // Limit worker threads to prevent runaway process spawning
  experimental: {
    cpus: 2, // Max 2 CPU cores for compilation
    workerThreads: false, // Disable worker threads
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

  // Security headers
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
        ],
      },
    ];
  },

};

export default nextConfig;
