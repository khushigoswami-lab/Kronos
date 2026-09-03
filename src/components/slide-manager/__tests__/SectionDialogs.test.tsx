import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import {
  AddSectionDialog,
  RenameSectionDialog,
  DeleteSectionDialog,
} from "../SectionDialogs";

describe("SectionDialogs", () => {
  describe("AddSectionDialog", () => {
    it("renders and submits new section name", async () => {
      const onAdd = vi.fn().mockResolvedValue(undefined);
      const onClose = vi.fn();

      render(
        <AddSectionDialog
          open={true}
          onClose={onClose}
          existingSections={["Opening", "Closing"]}
          onAdd={onAdd}
          isPending={false}
        />
      );

      expect(screen.getByText(/Add Presentation Section/i)).toBeInTheDocument();
      const input = screen.getByLabelText(/Section Name/i);
      fireEvent.change(input, { target: { value: "Keynote Speaker" } });

      const submitBtn = screen.getByRole("button", { name: /^Add Section$/i });
      fireEvent.click(submitBtn);

      await waitFor(() => {
        expect(onAdd).toHaveBeenCalledWith("Keynote Speaker", undefined);
        expect(onClose).toHaveBeenCalled();
      });
    });
  });

  describe("RenameSectionDialog", () => {
    it("renders current name and submits updated name", async () => {
      const onRename = vi.fn().mockResolvedValue(undefined);
      const onClose = vi.fn();

      render(
        <RenameSectionDialog
          open={true}
          onClose={onClose}
          currentName="Networking"
          onRename={onRename}
          isPending={false}
        />
      );

      expect(screen.getByText(/Rename Section/i)).toBeInTheDocument();
      const input = screen.getByLabelText(/New Section Name/i) as HTMLInputElement;
      expect(input.value).toBe("Networking");

      fireEvent.change(input, { target: { value: "Open Networking" } });
      const submitBtn = screen.getByRole("button", { name: /Save Name/i });
      fireEvent.click(submitBtn);

      await waitFor(() => {
        expect(onRename).toHaveBeenCalledWith("Networking", "Open Networking");
        expect(onClose).toHaveBeenCalled();
      });
    });
  });

  describe("DeleteSectionDialog", () => {
    it("blocks delete when section has slides and explains how to move them", () => {
      const onDelete = vi.fn().mockResolvedValue(undefined);
      const onClose = vi.fn();

      render(
        <DeleteSectionDialog
          open={true}
          onClose={onClose}
          sectionName="Speakers"
          slidesCount={4}
          onDelete={onDelete}
          isPending={false}
        />
      );

      expect(screen.getByText(/Cannot delete section with slides/i)).toBeInTheDocument();
      expect(screen.getByText(/Move to section…/i)).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /^Delete Section$/i })).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Got it/i })).toBeInTheDocument();
    });

    it("allows delete when section is empty (0 slides)", async () => {
      const onDelete = vi.fn().mockResolvedValue(undefined);
      const onClose = vi.fn();

      render(
        <DeleteSectionDialog
          open={true}
          onClose={onClose}
          sectionName="Empty Awards"
          slidesCount={0}
          onDelete={onDelete}
          isPending={false}
        />
      );

      expect(screen.getByText(/This section is empty and can safely be deleted/i)).toBeInTheDocument();
      const deleteBtn = screen.getByRole("button", { name: /^Delete Section$/i });
      expect(deleteBtn).toBeInTheDocument();

      fireEvent.click(deleteBtn);
      await waitFor(() => {
        expect(onDelete).toHaveBeenCalledWith("Empty Awards");
        expect(onClose).toHaveBeenCalled();
      });
    });
  });
});
