import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RoleDefaultsSetupCard } from "../RoleDefaultsSetupCard";

describe("SETUP-UI first-time defaults setup card", () => {
  it("SETUP-UI says nothing is set up and offers only Set Up Defaults, calling nothing yet", () => {
    const initialize = vi.fn();
    render(<RoleDefaultsSetupCard initialize={initialize} />);
    expect(screen.getByText("Role defaults for future chapters")).toBeVisible();
    expect(screen.getByRole("status")).toHaveTextContent("Role Defaults Have Not Been Set Up Yet");
    expect(screen.getByRole("button", { name: "Set Up Defaults" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Create Version 1" })).not.toBeInTheDocument();
    expect(initialize).not.toHaveBeenCalled();
  });

  it("SETUP-UI asks for a confirmation that names the effect, and Cancel backs out without a call", async () => {
    const user = userEvent.setup();
    const initialize = vi.fn();
    render(<RoleDefaultsSetupCard initialize={initialize} />);
    await user.click(screen.getByRole("button", { name: "Set Up Defaults" }));
    expect(screen.getByText(/Existing Chapters Are Not Changed/)).toBeVisible();
    expect(screen.getByText(/Applies To Chapters Created Afterwards/)).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("button", { name: "Set Up Defaults" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Create Version 1" })).not.toBeInTheDocument();
    expect(initialize).not.toHaveBeenCalled();
  });

  it("SETUP-UI calls setup exactly once on confirm, even when Create Version 1 is clicked twice while it runs", async () => {
    const user = userEvent.setup();
    let finish: (value: unknown) => void = () => {};
    const initialize = vi.fn(() => new Promise((resolve) => { finish = resolve; }));
    render(<RoleDefaultsSetupCard initialize={initialize} />);
    await user.click(screen.getByRole("button", { name: "Set Up Defaults" }));
    await user.click(screen.getByRole("button", { name: "Create Version 1" }));
    expect(initialize).toHaveBeenCalledTimes(1);
    const running = screen.getByRole("button", { name: "Creating Version 1" });
    expect(running).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
    await user.click(running);
    expect(initialize).toHaveBeenCalledTimes(1);
    finish({});
    await waitFor(() => expect(screen.queryByRole("button", { name: "Creating Version 1" })).not.toBeInTheDocument());
  });

  it("SETUP-UI shows the failure, keeps the confirmation open and allows another try", async () => {
    const user = userEvent.setup();
    const initialize = vi.fn().mockRejectedValueOnce(new Error("Role defaults are already configured.")).mockResolvedValueOnce({});
    render(<RoleDefaultsSetupCard initialize={initialize} />);
    await user.click(screen.getByRole("button", { name: "Set Up Defaults" }));
    await user.click(screen.getByRole("button", { name: "Create Version 1" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Role defaults are already configured.");
    expect(screen.getByRole("button", { name: "Create Version 1" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Create Version 1" }));
    await waitFor(() => expect(initialize).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  });

  it("SETUP-UI falls back to a fixed Title Case message when the failure carries no text", async () => {
    const user = userEvent.setup();
    render(<RoleDefaultsSetupCard initialize={vi.fn().mockRejectedValue("boom")} />);
    await user.click(screen.getByRole("button", { name: "Set Up Defaults" }));
    await user.click(screen.getByRole("button", { name: "Create Version 1" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Setup Failed. Try Again.");
  });
});
