// @vitest-environment node
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { Page } from "playwright";

vi.mock("../config", () => ({
  config: { bni: { loginUrl: "https://example.test/login", baseUrl: "https://example.test" } },
}));
vi.mock("../utils/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock("../utils/delays", () => ({
  shortDelay: vi.fn(async () => {}),
  mediumDelay: vi.fn(async () => {}),
  longDelay: vi.fn(async () => {}),
}));

import { loginToBniConnect } from "../browser/bni-login";

function makePage(overrides: {
  url?: string;
  gotoImpl?: () => Promise<void>;
  waitForURLImpl?: () => Promise<void>;
  waitForSelectorImpl?: (selector: string) => Promise<void>;
  errorText?: string | null;
  bniErrorVisible?: boolean;
}) {
  const locatorObj = {
    first: () => locatorObj,
    click: vi.fn(async () => {}),
    fill: vi.fn(async () => {}),
    count: vi.fn(async () => 0),
    isVisible: vi.fn(async () => overrides.bniErrorVisible ?? false),
  };

  return {
    goto: vi.fn(overrides.gotoImpl ?? (async () => {})),
    waitForSelector: vi.fn(async (selector: string) => {
      if (overrides.waitForSelectorImpl) {
        await overrides.waitForSelectorImpl(selector);
      }
    }),
    waitForURL: vi.fn(overrides.waitForURLImpl ?? (async () => {})),
    locator: vi.fn(() => locatorObj),
    getByText: vi.fn(() => locatorObj),
    $: vi.fn(async () =>
      overrides.errorText !== undefined && overrides.errorText !== null
        ? { textContent: async () => overrides.errorText }
        : null,
    ),
    url: vi.fn(() => overrides.url ?? "https://example.test/login"),
  } as unknown as Page;
}

describe("loginToBniConnect failure classification", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test("classifies explicit login error on /login as AUTH", async () => {
    const page = makePage({
      url: "https://example.test/login",
      waitForURLImpl: () => new Promise(() => {}),
      errorText: "Invalid username or password",
    });

    const result = await loginToBniConnect(page, "user@example.com", "wrong");

    expect(result).toEqual({
      success: false,
      error: "Invalid username or password",
      failureKind: "AUTH",
    });
  });

  test("classifies goto/network timeouts as TRANSIENT", async () => {
    const page = makePage({
      gotoImpl: async () => {
        throw new Error("page.goto: Timeout 30000ms exceeded.");
      },
    });

    const result = await loginToBniConnect(page, "user@example.com", "secret");

    expect(result).toEqual({
      success: false,
      error: "page.goto: Timeout 30000ms exceeded.",
      failureKind: "TRANSIENT",
    });
  });

  test("classifies BNI generic error page on /login as TRANSIENT", async () => {
    const page = makePage({
      url: "https://example.test/login",
      bniErrorVisible: true,
    });

    const result = await loginToBniConnect(page, "user@example.com", "secret");

    expect(result).toEqual({
      success: false,
      error: "BNI Connect error page on login",
      failureKind: "TRANSIENT",
    });
  });

  test("classifies post-submit wait timeout on /login with no error alert as TRANSIENT", async () => {
    const page = makePage({
      url: "https://example.test/login",
      waitForURLImpl: async () => {
        throw new Error("Timeout");
      },
      waitForSelectorImpl: async (selector) => {
        if (selector.includes(".error")) {
          throw new Error("Timeout");
        }
      },
      errorText: null,
    });

    const result = await loginToBniConnect(page, "user@example.com", "secret");

    expect(result).toEqual({
      success: false,
      error: "Login failed - timed out on login page",
      failureKind: "TRANSIENT",
    });
  });
});
