import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NewLayoutDialog } from "../NewLayoutDialog";
import type { MasterLayoutDocument } from "@/lib/ppt/master-layout";

afterEach(cleanup);

describe("categorized chapter slide masters", () => {
  it("lets an admin select full-slide video and creates real video fields with a default name", async () => {
    const onSubmit = vi.fn(async (_input: {name:string;document?:MasterLayoutDocument}) => {});
    const onClose = vi.fn();
    render(<NewLayoutDialog onSubmit={onSubmit} onClose={onClose} />);
    fireEvent.click(screen.getByRole("button", {name:/^Video$/}));
    fireEvent.click(screen.getByRole("button", {name:/^Full-slide video/}));
    fireEvent.click(screen.getByRole("button", {name:"Create Layout"}));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    const input = onSubmit.mock.calls[0][0];
    expect(input.name).toBe("Full-slide video");
    expect(input.document?.templateKey).toBe("video");
    expect(input.document?.meta?.managedLayout?.chromeMode).toBe("none");
    expect(input.document?.slots.map(slot => slot.name)).toEqual(["video_path"]);
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it("shows compatible ready choices when opened for a video slide", () => {
    render(<NewLayoutDialog templateKey="video" onSubmit={async () => {}} onClose={() => {}} />);
    expect(screen.getByRole("button", {name:/^Title & centred video/}).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", {name:/^Video & text/})).toBeTruthy();
    expect(screen.queryByRole("button", {name:/^Meeting welcome/})).toBeNull();
  });

  it("retains the selected typed layout and shows the real create failure", async () => {
    const onClose = vi.fn();
    render(<NewLayoutDialog templateKey="video" onSubmit={async () => {throw new Error("A layout with this name already exists");}} onClose={onClose} />);
    fireEvent.click(screen.getByRole("button", {name:/^Video & text/}));
    fireEvent.click(screen.getByRole("button", {name:"Create Layout"}));
    await screen.findByText("A layout with this name already exists");
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("button", {name:/^Video & text/}).getAttribute("aria-pressed")).toBe("true");
  });
});
