import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";

// jsdom does not implement crypto.randomUUID in older versions; polyfill if missing.
if (typeof globalThis.crypto === "undefined") {
  // @ts-expect-error — assign minimal stub for tests
  globalThis.crypto = {};
}
if (typeof globalThis.crypto.randomUUID !== "function") {
  let n = 0;
  (globalThis.crypto as Crypto).randomUUID = (() =>
    `test-uuid-${++n}-0000-0000-0000-000000000000`) as Crypto["randomUUID"];
}

// Unmount React trees after every test so DOM state doesn't leak between tests.
afterEach(() => {
  cleanup();
});

// Globally mock nodemailer in tests to prevent any test from sending real emails
import { vi } from "vitest";
vi.mock("nodemailer", () => {
  const mockSendMail = vi.fn().mockResolvedValue({ messageId: "test-message-id" });
  return {
    default: {
      createTransport: vi.fn(() => ({
        sendMail: mockSendMail,
      })),
    },
    createTransport: vi.fn(() => ({
      sendMail: mockSendMail,
    })),
  };
});
