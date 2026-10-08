import { defineConfig } from "vitest/config";
import { sharedPlugins, sharedResolve, sharedTest } from "./vitest.shared";

// Native credential-cookie proof must never silently skip or contact another database.
const fixtureUrl = process.env.BNI_AUTH_LIVE_TEST_DATABASE_URL;
if (!fixtureUrl) throw new Error("BNI_AUTH_LIVE_TEST_DATABASE_URL is required for native auth verification");
const target = new URL(fixtureUrl);
if (target.hostname !== "127.0.0.1" || target.port !== "54568" || target.pathname !== "/bni_live_session_review") {
  throw new Error("Only the explicitly owned loopback auth fixture is permitted");
}

export default defineConfig({
  plugins: sharedPlugins,
  resolve: sharedResolve,
  test: {
    ...sharedTest,
    // Same environment + setup the root config used before it was split into projects.
    environment: "jsdom",
    setupFiles: ["./vitest.setup.ts"],
    include: ["src/lib/__tests__/auth-live-session.pg.test.ts", "src/lib/__tests__/chapter-api-access-live.pg.test.ts"],
    // Real NextAuth uses extensionless Next imports intended for the application bundler.
    server: { deps: { inline: ["next-auth", "@auth/core"] } },
  },
});
