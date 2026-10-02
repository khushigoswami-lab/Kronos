import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { EditorToolbar } from "../components/EditorToolbar";
import { ApplyLayoutDialog } from "../components/ApplyLayoutDialog";

const toolbarProps = {
  theme: "light" as const,
  onToggleTheme: vi.fn(),
  layoutName: "L-B",
  canUndo: false,
  canRedo: false,
  onUndo: vi.fn(),
  onRedo: vi.fn(),
  isDirty: false,
  onSave: vi.fn(),
  saveStatus: { kind: "idle" as const },
  activeTool: "select" as const,
  onSelectTool: vi.fn(),
};

describe("apply layout flow", () => {
  it("keeps the editing layout distinct from the concrete current preset", () => {
    render(
      <EditorToolbar
        {...toolbarProps}
        layoutContext={{
          chapterName: "Chapter A",
          currentPptLayoutLabel: "Executive View",
          applicationStatus: "Saved, not applied",
        }}
      />,
    );

    expect(screen.getByText("Editing: L-B")).toBeInTheDocument();
    expect(screen.getByText(/Chapter: Chapter A/)).toHaveTextContent(
      "Current PPT layout: Executive View · Saved, not applied",
    );
  });

  it("marks the saved custom layout as applied and makes CUSTOM activation explicit", () => {
    render(
      <>
        <EditorToolbar
          {...toolbarProps}
          layoutContext={{
            chapterName: "Chapter A",
            currentPptLayoutLabel: "L-B",
            applicationStatus: "Applied",
          }}
        />
        <ApplyLayoutDialog layoutName="L-B" onClose={vi.fn()} onConfirm={vi.fn()} />
      </>,
    );

    expect(screen.getByText(/Current PPT layout: L-B · Applied/)).toBeInTheDocument();
    expect(screen.getByText(/switches the chapter.s PPT Layout Option to Custom/i)).toBeInTheDocument();
  });
});
