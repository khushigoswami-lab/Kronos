import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { decryptPin, encryptPin, preparePublicPinSettings } from "../public-pin";
beforeEach(() => vi.stubEnv("APP_SECRET", "synthetic-k4-only-0123456789abcdef0123456789"));
afterEach(() => vi.unstubAllEnvs());
it("encrypts both top-level and nested settings PIN inputs", () => {
  const nested = preparePublicPinSettings({}, { publicPin: "1234" });
  expect(nested.publicPin).not.toBe("1234");
  expect(decryptPin(nested.publicPin as string)).toBe("1234");
  expect(decryptPin(preparePublicPinSettings({}, {}, "5678").publicPin as string)).toBe("5678");
});
it("encrypts a retained legacy PIN on chapter settings write and preserves other keys", () => {
  const settings = preparePublicPinSettings({ publicPin: "1234", other: 2 }, { maxPerSlide: 10 });
  expect(settings.publicPin).toMatch(/^enc:gcm:/);
  expect(settings).toMatchObject({ other: 2, maxPerSlide: 10 });
});
it("validates retained ciphertext and rejects malformed incoming settings", () => {
  const encrypted = encryptPin("1234");
  expect(preparePublicPinSettings({ publicPin: encrypted }).publicPin).toBe(encrypted);
  expect(() => preparePublicPinSettings({ publicPin: "enc:gcm:bad" })).toThrow();
  expect(() => preparePublicPinSettings({}, { publicPin: { value: "1234" } })).toThrow();
  expect(() => preparePublicPinSettings({}, { publicPin: "enc:gcm:caller-payload-over-20" })).toThrow();
});
