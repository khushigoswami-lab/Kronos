import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/email", () => ({
  sendFetchFailureAlertEmail: vi.fn(),
  sendFetchRecoveryAlertEmail: vi.fn(),
}));

import { sendFetchFailureAlertEmail, sendFetchRecoveryAlertEmail } from "@/lib/email";
import { checkFetchTransitionAndAlert } from "../bni-fetch-alerts";

const BASE_PARAMS = {
  chapterId: "chapter-1",
  chapterName: "Kronos",
  reportType: "PALMS" as const,
  errorMessage: null as string | null,
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("checkFetchTransitionAndAlert", () => {
  it("never-run -> success sends nothing", async () => {
    await checkFetchTransitionAndAlert({
      ...BASE_PARAMS,
      previousSuccess: null,
      currentSuccess: true,
    });

    expect(sendFetchFailureAlertEmail).not.toHaveBeenCalled();
    expect(sendFetchRecoveryAlertEmail).not.toHaveBeenCalled();
  });

  it("never-run -> failure sends a failure email", async () => {
    await checkFetchTransitionAndAlert({
      ...BASE_PARAMS,
      previousSuccess: null,
      currentSuccess: false,
      errorMessage: "Timeout scraping report",
    });

    expect(sendFetchFailureAlertEmail).toHaveBeenCalledWith(
      "Kronos",
      "PALMS",
      "Timeout scraping report",
    );
    expect(sendFetchRecoveryAlertEmail).not.toHaveBeenCalled();
  });

  it("failure -> failure sends nothing (no repeat alerts)", async () => {
    await checkFetchTransitionAndAlert({
      ...BASE_PARAMS,
      previousSuccess: false,
      currentSuccess: false,
      errorMessage: "Still failing",
    });

    expect(sendFetchFailureAlertEmail).not.toHaveBeenCalled();
    expect(sendFetchRecoveryAlertEmail).not.toHaveBeenCalled();
  });

  it("failure -> success sends a recovery email", async () => {
    await checkFetchTransitionAndAlert({
      ...BASE_PARAMS,
      previousSuccess: false,
      currentSuccess: true,
    });

    expect(sendFetchRecoveryAlertEmail).toHaveBeenCalledWith("Kronos", "PALMS");
    expect(sendFetchFailureAlertEmail).not.toHaveBeenCalled();
  });

  it("success -> success sends nothing (steady state)", async () => {
    await checkFetchTransitionAndAlert({
      ...BASE_PARAMS,
      previousSuccess: true,
      currentSuccess: true,
    });

    expect(sendFetchFailureAlertEmail).not.toHaveBeenCalled();
    expect(sendFetchRecoveryAlertEmail).not.toHaveBeenCalled();
  });
});
