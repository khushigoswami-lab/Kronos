import { fireEvent, render, screen } from "@testing-library/react";
import type { Session } from "next-auth";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ user: null as Session["user"] | null }));
vi.mock("next-auth/react", () => ({
  useSession: () => ({ data: state.user ? { user: state.user } : null }),
  signOut: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useParams: () => ({ chapterSlug: "kronos" }) }));

import { UserMenu } from "./UserMenu";

beforeEach(() => {
  state.user = {
    id: "showrunner-user", role: "LT_MEMBER", chapterId: "chapter-a", chapterSlug: "kronos",
    firstName: "Test", lastName: "Presenter", email: "presenter@example.test",
    designations: ["showrunner"], allowedPages: ["/showrunner", "/slide-manager", "/seating", "/layouts", "/slide-rules"],
    planKeys: ["ppt"], renewalLockoutAt: null, permissionRevision: "test-revision",
  };
});

async function openMenu(variant: "header" | "sidebar") {
  render(<UserMenu variant={variant} />);
  fireEvent.keyDown(screen.getByRole("button"), { key: "ArrowDown" });
  await screen.findByRole("menu");
}

describe.each(["header", "sidebar"] as const)("%s user menu Settings access", (variant) => {
  it.each(["preset", "legacy unrestricted"])("hides Settings for a Showrunner-only user with %s pages", async (pages) => {
    if (pages === "legacy unrestricted") state.user!.allowedPages = [];
    await openMenu(variant);
    expect(screen.queryByRole("menuitem", { name: "Settings" })).not.toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Profile" })).not.toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Sign out" })).toBeInTheDocument();
  });

  it.each(["CHAPTER_ADMIN", "SUPER_ADMIN"] as const)("preserves Settings for %s who also holds Showrunner", async (role) => {
    state.user!.role = role;
    await openMenu(variant);
    expect(screen.getByRole("menuitem", { name: "Settings" })).toHaveAttribute("href", "/kronos/settings?tab=chapter");
    expect(screen.getByRole("menuitem", { name: "Profile" })).toHaveAttribute("href", "/kronos/settings?tab=account");
  });

  it("hides Settings for a sole Showrunner even with an explicit Settings page grant", async () => {
    state.user!.allowedPages!.push("/settings");
    await openMenu(variant);
    expect(screen.queryByRole("menuitem", { name: "Settings" })).not.toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Profile" })).not.toBeInTheDocument();
  });

  it("preserves an unrestricted user with another designation alongside Showrunner", async () => {
    state.user!.designations!.push("president");
    state.user!.allowedPages = [];
    await openMenu(variant);
    expect(screen.getByRole("menuitem", { name: "Settings" })).toBeInTheDocument();
  });

  it("preserves existing menu behavior for a restricted user with other designations", async () => {
    state.user!.designations = ["president"];
    state.user!.allowedPages = ["/president-dashboard"];
    await openMenu(variant);
    expect(screen.getByRole("menuitem", { name: "Settings" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Profile" })).toBeInTheDocument();
  });

  it("preserves existing menu behavior for a restricted user with mixed Showrunner designations", async () => {
    state.user!.designations!.push("president");
    await openMenu(variant);
    expect(screen.getByRole("menuitem", { name: "Settings" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Profile" })).toBeInTheDocument();
  });

  it("hides Settings and Profile for a Showrunner who also holds extended-lt", async () => {
    state.user!.designations = ["showrunner", "extended-lt"];
    await openMenu(variant);
    expect(screen.queryByRole("menuitem", { name: "Settings" })).not.toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Profile" })).not.toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Sign out" })).toBeInTheDocument();
  });
});

