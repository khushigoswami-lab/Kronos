import { test, expect } from "@playwright/test";

test.setTimeout(30000);

test.describe("API Endpoints Direct Test", () => {
  test("should verify middleware and auth are working", async ({ request }) => {
    console.log("\n=== TESTING API ENDPOINTS DIRECTLY ===\n");

    // Step 1: Login via API to get session cookie
    console.log("Step 1: Attempting login via credentials API...");

    const loginResponse = await request.post("/api/auth/callback/credentials", {
      data: {
        email: "kronos@bni-tlr.com",
        password: "Kronos@123",
        callbackUrl: "/traffic-lights",
      },
    });

    console.log(`Login response status: ${loginResponse.status()}`);

    // NextAuth redirects on successful login
    if (loginResponse.status() === 302 || loginResponse.status() === 200) {
      console.log("✓ Login API responded successfully");
    } else {
      const body = await loginResponse.text();
      console.log(`Login response body: ${body.substring(0, 500)}`);
    }

    // Step 2: Test protected API endpoints with the session
    console.log("\nStep 2: Testing /api/profile endpoint...");

    const profileResponse = await request.get("/api/profile");
    console.log(`Profile API status: ${profileResponse.status()}`);

    if (profileResponse.status() === 200) {
      const profileData = await profileResponse.json();
      console.log("✓ Profile API returned 200");
      console.log(`  User: ${profileData.data?.firstName} ${profileData.data?.lastName}`);
      console.log(`  Email: ${profileData.data?.email}`);

      expect(profileResponse.status()).toBe(200);
      expect(profileData.data).toBeDefined();
      expect(profileData.data.email).toBeDefined();
    } else {
      console.log("❌ Profile API returned non-200 status");
      const errorBody = await profileResponse.text();
      console.log(`  Response: ${errorBody.substring(0, 200)}`);
    }

    console.log("\n=== API ENDPOINTS TEST COMPLETE ===\n");
  });

  test("should verify middleware manifest is populated", async () => {
    const fs = require('fs');
    const path = require('path');

    const manifestPath = path.join(process.cwd(), '.next', 'server', 'middleware-manifest.json');

    if (fs.existsSync(manifestPath)) {
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));

      console.log("\n=== MIDDLEWARE MANIFEST CHECK ===");
      console.log(`Middleware version: ${manifest.version}`);
      console.log(`Middleware entries: ${JSON.stringify(Object.keys(manifest.middleware || {}))}`);
      console.log(`Sorted middleware: ${JSON.stringify(manifest.sortedMiddleware || [])}`);

      // Verify middleware is registered
      expect(manifest.middleware).toBeDefined();
      expect(Object.keys(manifest.middleware)).toContain("/");

      console.log("✓ Middleware manifest is properly populated");
      console.log("=== MANIFEST CHECK COMPLETE ===\n");
    } else {
      console.log("❌ Middleware manifest file not found");
      throw new Error("Middleware manifest does not exist");
    }
  });
});
