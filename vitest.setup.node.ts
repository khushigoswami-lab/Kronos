// Slim setup for the `node` Vitest project: no jest-dom, no @testing-library/react.
// Keep the crypto polyfill and the global nodemailer mock in sync with vitest.setup.ts
// (the DOM project's setup), which additionally loads jest-dom and RTL cleanup.
import { vi } from "vitest";

if (typeof globalThis.crypto === "undefined") {
  // @ts-expect-error — assign minimal stub for tests
  globalThis.crypto = {};
}
if (typeof globalThis.crypto.randomUUID !== "function") {
  let n = 0;
  (globalThis.crypto as Crypto).randomUUID = (() =>
    `test-uuid-${++n}-0000-0000-0000-000000000000`) as Crypto["randomUUID"];
}

// Globally mock nodemailer in tests to prevent any test from sending real emails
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
