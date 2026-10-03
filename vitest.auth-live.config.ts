import { defineConfig } from "vitest/config";
import base from "./vitest.config";

// Native credential-cookie proof must never silently skip or contact another database.
const fixtureUrl = process.env.BNI_AUTH_LIVE_TEST_DATABASE_URL;
if (!fixtureUrl) throw new Error("BNI_AUTH_LIVE_TEST_DATABASE_URL is required for native auth verification");
const target = new URL(fixtureUrl);
if (target.hostname !== "127.0.0.1" || target.port !== "54568" || target.pathname !== "/bni_live_session_review") {
  throw new Error("Only the explicitly owned loopback auth fixture is permitted");
}

export default defineConfig({
  ...base,
  test: {
    ...base.test,
    include: ["src/lib/__tests__/auth-live-session.pg.test.ts", "src/lib/__tests__/chapter-api-access-live.pg.test.ts"],
    // Real NextAuth uses extensionless Next imports intended for the application bundler.
    server: { deps: { inline: ["next-auth", "@auth/core"] } },
  },
});
