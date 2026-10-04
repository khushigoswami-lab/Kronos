import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NewLayoutDialog } from "../NewLayoutDialog";
import type { MasterLayoutDocument } from "@/lib/ppt/master-layout";

afterEach(cleanup);

describe("categorized chapter slide masters", () => {
  it("lets an admin select full-slide video and creates real video fields with a default name", async () => {
    const onSubmit = vi.fn(async (input: {name:string;document?:MasterLayoutDocument}) => { void input; });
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

  it("requires a real choice for an unsupported renderer and keeps blank creation explicit", async () => {
    const onSubmit=vi.fn(async (input:{name:string;document?:MasterLayoutDocument})=>{ void input; });
    render(<NewLayoutDialog templateKey="unsupported_renderer" onSubmit={onSubmit} onClose={()=>{}} />);
    const create=screen.getByRole("button",{name:"Create Layout"}) as HTMLButtonElement;
    expect(create.disabled).toBe(true);
    fireEvent.click(screen.getByText("Advanced options"));
    fireEvent.click(screen.getByRole("button",{name:"Blank layout"}));
    expect(create.disabled).toBe(false);
    fireEvent.click(create);
    await waitFor(()=>expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0].document).toMatchObject({version:1,elements:[],slots:[]});
    expect(onSubmit.mock.calls[0][0].document?.meta?.managedLayout).toBeUndefined();
  });

  it("creates an overlay master for an embedded presentation", async () => {
    const onSubmit=vi.fn(async (input:{name:string;document?:MasterLayoutDocument})=>{ void input; });
    render(<NewLayoutDialog templateKey="external_pptx" onSubmit={onSubmit} onClose={()=>{}} />);
    const create=screen.getByRole("button",{name:"Create Layout"}) as HTMLButtonElement;
    expect(create.disabled).toBe(false);
    expect(screen.getByRole("button",{name:"Embedded presentation"}).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(create);
    await waitFor(()=>expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0]).toMatchObject({
      name: "Embedded presentation",
      document: { templateKey: "external_pptx", slots: [], meta: { sourceStaticMode: "overlay" } },
    });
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
