import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { SeatEditor } from "../SeatEditor";
import type { ResolvedAssignment } from "@/types/seating";

const alice = { id: "a", firstName: "Alice", lastName: "Zed" };
const bob = { id: "b", firstName: "Bob", lastName: "Able" };
const empty: ResolvedAssignment = { seatNumber: 7, assignmentType: "EMPTY", member: null, role: null, isVisitorAnchor: false };
function props() {
  return { seatNumber: 7, assignment: empty, open: true, isDraft: true, activeMembers: [bob, alice], seatedMemberIds: ["b"], roles: [], lockedRoleIds: [], onAssign: vi.fn().mockResolvedValue(undefined), onClear: vi.fn().mockResolvedValue(undefined), onRoleLock: vi.fn().mockResolvedValue(undefined), onLockToggle: vi.fn().mockResolvedValue(undefined), onClose: vi.fn() };
}

describe("SeatEditor persistence", () => {
  it("offers already seated members in displayed-name alphabetical order", () => {
    render(<SeatEditor {...props()} />);
    const choices = screen.getAllByRole("button", { name: /Alice Zed|Bob Able/ });
    expect(choices.map((choice) => choice.textContent)).toEqual(["Alice Zed", "Bob Ableseated"]);
    expect(choices[1]).toBeEnabled();
  });
  it("waits for persistence before closing and blocks a second edit", async () => {
    let finish!: () => void;
    const values = props();
    values.onAssign = vi.fn(() => new Promise<void>((resolve) => { finish = resolve; }));
    render(<SeatEditor {...values} />);
    await userEvent.click(screen.getByRole("button", { name: "Alice Zed" }));
    expect(values.onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /Bob Able/ })).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent(/saving/i);
    finish();
    await waitFor(() => expect(values.onClose).toHaveBeenCalledTimes(1));
  });
  it("keeps the editor open and displays a rejected save", async () => {
    const values = props();
    values.onAssign.mockRejectedValue(new Error("Seat 2 is locked. Unlock it first."));
    render(<SeatEditor {...values} />);
    await userEvent.click(screen.getByRole("button", { name: "Alice Zed" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/seat 2.*locked/i);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(values.onClose).not.toHaveBeenCalled();
  });
  it.each(["PERSON_LOCKED", "ROLE_LOCKED"] as const)("offers explicit recovery for a legacy empty %s", async (assignmentType) => {
    const values = props();
    render(<SeatEditor {...values} assignment={{ ...empty, assignmentType }} />);
    await userEvent.click(screen.getByRole("button", { name: /unlock/i }));
    expect(values.onLockToggle).toHaveBeenCalledWith(7);
  });
  it("keeps published seats read only", () => {
    render(<SeatEditor {...props()} isDraft={false} assignment={{ ...empty, member: alice }} />);
    expect(screen.queryByRole("button", { name: /lock member|clear seat|Bob Able/i })).not.toBeInTheDocument();
  });
  it("allows a read only editor to close without showing a saving state", async () => {
    const values = props();
    render(<SeatEditor {...values} isDraft={false} disabled />);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Close seat editor" }));
    expect(values.onClose).toHaveBeenCalledTimes(1);
  });
});
