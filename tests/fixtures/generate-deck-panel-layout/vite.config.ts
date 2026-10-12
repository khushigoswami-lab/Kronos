import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

const fixtureRoot = __dirname;
const mockModule = path.resolve(fixtureRoot, "mocks.tsx");

export default defineConfig({
  root: fixtureRoot,
  plugins: [
    react(),
    {
      name: "synthetic-local-deck-download",
      configureServer(server) {
        server.middlewares.use((request, response, next) => {
          if (request.url !== "/fixture-deck.zip") return next();
          // Empty ZIP archive bytes: the download must stay local and work from a clean checkout.
          const emptyZip = Buffer.from([
            0x50, 0x4b, 0x05, 0x06, 0x00, 0x00, 0x00, 0x00,
            0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
            0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
          ]);
          response.statusCode = 200;
          response.setHeader("Content-Type", "application/zip");
          response.setHeader("Content-Length", String(emptyZip.byteLength));
          response.setHeader("Content-Disposition", "attachment; filename=synthetic-weekly-deck.zip");
          response.end(emptyZip);
        });
      },
    },
  ],
  define: {
    "process.env.NODE_ENV": JSON.stringify("test"),
  },
  resolve: {
    alias: [
      { find: "@/contexts/ChapterContext", replacement: mockModule },
      { find: "@/hooks/usePptAutoGenerate", replacement: mockModule },
      { find: "@/hooks/usePptSequences", replacement: mockModule },
      { find: "@/hooks/useThemePresets", replacement: mockModule },
      { find: "sonner", replacement: mockModule },
      { find: "@", replacement: path.resolve(fixtureRoot, "../../../src") },
    ],
  },
});
