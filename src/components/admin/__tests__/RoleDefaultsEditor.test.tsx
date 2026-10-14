import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RoleDefaultsEditor } from "../RoleDefaultsEditor";
import type { RoleDefaultSnapshot } from "@/lib/roles/default-version-contract";

const snapshot: RoleDefaultSnapshot = {
  versionId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", versionNumber: 1,
  createdAt: "2026-10-03T00:00:00.000Z", sourceKind: "CANONICAL_CHAPTER", sourceReference: "source-kronos",
  sourceManifestHash: "a".repeat(64), manifestHash: "b".repeat(64), blueprints: [], templates: [{
    slug: "president", name: "President", displayOrder: 1, isEnabled: true, allowMultiple: false,
    frequency: "TENURE", displayMode: "ROLE_TITLE", maxPerSlide: 1, maxSlidePages: null,
    mappings: [{ slideKey: "slide_04_president_announcement_1", displayOrder: 1, displayMode: "ROLE_TITLE", templateKey: "sponsor_card" }],
  }],
};

// Shared CI runner load can push editor user-event flows past Vitest's 5s default.
describe("role defaults future-chapter editor", { timeout: 15_000 }, () => {
  it("lets a new role choose its stable key while preserving existing published keys", async () => {
    const user = userEvent.setup(); const publish = vi.fn().mockResolvedValue({ ...snapshot, versionNumber: 2 });
    render(<RoleDefaultsEditor snapshot={snapshot} publish={publish} />);
    expect(screen.getByLabelText("Stable role key for president")).toHaveAttribute("readonly");
    await user.click(screen.getByRole("button", { name: "Add role" }));
    const key = screen.getByLabelText("Stable role key for new-role-2"); await user.clear(key); await user.type(key, "education-lead");
    await user.click(screen.getByRole("button", { name: "Review changes" }));
    await user.click(screen.getByRole("button", { name: "Publish defaults" }));
    await waitFor(() => expect(publish).toHaveBeenCalledWith(expect.objectContaining({ templates: expect.arrayContaining([expect.objectContaining({ slug: "education-lead" })]) })));
  });
  it("shows future-only scope, counts and current version without publishing", () => {
    const publish = vi.fn();
    render(<RoleDefaultsEditor snapshot={snapshot} publish={publish} />);
    expect(screen.getByText(/Existing chapters keep their current roles/)).toBeVisible();
    expect(screen.getByText("Version 1")).toBeVisible();
    expect(screen.getByLabelText("Role name for president")).toHaveValue("President");
    expect(publish).not.toHaveBeenCalled();
  });
  it("reviews disabled/removed entries before explicitly publishing a new version", async () => {
    const user = userEvent.setup(); const publish = vi.fn().mockResolvedValue({ ...snapshot, versionNumber: 2, versionId: "version-two" });
    render(<RoleDefaultsEditor snapshot={snapshot} publish={publish} />);
    await user.click(screen.getByLabelText("Enable President for future chapters"));
    await user.click(screen.getByRole("button", { name: "Review changes" }));
    expect(screen.getByText("Disabled: President")).toBeVisible();
    expect(publish).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Publish defaults" }));
    await waitFor(() => expect(publish).toHaveBeenCalledWith(expect.objectContaining({
      baseVersionId: snapshot.versionId, templates: [expect.objectContaining({ isEnabled: false })],
    })));
  });
  it("retains edited draft and explains a stale-version failure", async () => {
    const user = userEvent.setup(); const publish = vi.fn().mockRejectedValue(new Error("Defaults changed. Review the latest version before publishing."));
    render(<RoleDefaultsEditor snapshot={snapshot} publish={publish} />);
    const input = screen.getByLabelText("Role name for president"); await user.clear(input); await user.type(input, "Chapter President");
    await user.click(screen.getByRole("button", { name: "Review changes" }));
    await user.click(screen.getByRole("button", { name: "Publish defaults" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Defaults changed");
    expect(input).toHaveValue("Chapter President");
  });
  it("removes a draft role without touching the published snapshot", async () => {
    const user = userEvent.setup();
    render(<RoleDefaultsEditor snapshot={snapshot} publish={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: "Remove President from future defaults" }));
    await user.click(screen.getByRole("button", { name: "Review changes" }));
    expect(screen.getByText("Removed: President")).toBeVisible();
    expect(snapshot.templates).toHaveLength(1);
  });
  it("shows missing-version configuration as a recoverable setup state", () => {
    render(<RoleDefaultsEditor snapshot={null} publish={vi.fn()} />);
    expect(screen.getByRole("status")).toHaveTextContent("Role defaults have not been configured");
    expect(screen.queryByRole("button", { name: "Publish defaults" })).not.toBeInTheDocument();
  });
  it("adds an editable future role and reviews its policy without creating a local role", async () => {
    const user = userEvent.setup(); const publish = vi.fn();
    render(<RoleDefaultsEditor snapshot={snapshot} publish={publish} />);
    await user.click(screen.getByRole("button", { name: "Add role" }));
    const input = screen.getByLabelText("Role name for new-role-2");
    await user.clear(input); await user.type(input, "Education Coordinator");
    await user.selectOptions(screen.getByLabelText("Frequency for new-role-2"), "WEEKLY");
    await user.click(screen.getByRole("button", { name: "Review changes" }));
    expect(screen.getByText("Added: Education Coordinator")).toBeVisible();
    expect(publish).not.toHaveBeenCalled();
    expect(snapshot.templates).toHaveLength(1);
  });
  it("reviews a mapping's own order/display policy while retaining its template", async () => {
    const user = userEvent.setup(); const publish = vi.fn().mockResolvedValue({ ...snapshot, versionNumber: 2 });
    render(<RoleDefaultsEditor snapshot={snapshot} publish={publish} />);
    await user.selectOptions(screen.getByLabelText("Link display mode 1 for president"), "MEMBER_NAME");
    const order = screen.getByLabelText("Link order 1 for president"); await user.clear(order); await user.type(order, "4");
    await user.click(screen.getByRole("button", { name: "Review changes" }));
    await user.click(screen.getByRole("button", { name: "Publish defaults" }));
    await waitFor(() => expect(publish).toHaveBeenCalledWith(expect.objectContaining({ templates: [expect.objectContaining({ mappings: [expect.objectContaining({ displayOrder: 4, displayMode: "MEMBER_NAME", templateKey: "sponsor_card" })] })] })));
  });
});
