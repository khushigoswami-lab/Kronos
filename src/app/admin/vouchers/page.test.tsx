import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const modules = [
  {
    id: "module-traffic-lights",
    key: "traffic-lights",
    name: "Traffic Lights",
    description: null,
    pricePerMemberPerTenure: 7200,
    currency: "INR",
    status: "ACTIVE" as const,
    displayOrder: 1,
    subFeatures: [],
  },
  {
    id: "module-ppt",
    key: "ppt",
    name: "Presentation Suite",
    description: null,
    pricePerMemberPerTenure: 15000,
    currency: "INR",
    status: "ACTIVE" as const,
    displayOrder: 2,
    subFeatures: [],
  },
];

const chapters = [
  { id: "chapter-kronos", name: "Kronos", slug: "kronos" },
  { id: "chapter-test-kronos", name: "Kronos Test", slug: "test-kronos" },
];

vi.mock("@/hooks/useModules", () => ({
  useModules: () => ({ data: { data: modules } }),
}));

vi.mock("@/hooks/useChapters", () => ({
  useChapters: () => ({ data: { data: chapters } }),
}));

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

import AdminVouchersPage from "./page";

const emptyVoucherList = () =>
  new Response(JSON.stringify({ success: true, data: [] }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });

function savedVoucher(payload: Record<string, unknown>) {
  return {
    id: "voucher-synthetic-selection",
    code: payload.code,
    description: payload.description ?? null,
    discountType: payload.discountType,
    discountValue: payload.discountValue,
    customFormula: payload.customFormula ?? null,
    formulaTarget: payload.formulaTarget ?? "DISCOUNT",
    isActive: payload.isActive,
    minOrderValue: payload.minOrderValue ?? null,
    maxDiscountCap: payload.maxDiscountCap ?? null,
    minModuleCount: payload.minModuleCount ?? null,
    applicableModules: payload.applicableModules ?? [],
    applicableChapters: payload.applicableChapters ?? [],
    maxUsesPerChapter: payload.maxUsesPerChapter ?? null,
    maxUses: payload.maxUses ?? null,
    usedCount: 0,
    validFrom: payload.validFrom ?? null,
    validUntil: payload.validUntil ?? null,
    createdBy: "synthetic-admin",
    createdAt: "2026-10-03T00:00:00.000Z",
    updatedAt: "2026-10-03T00:00:00.000Z",
  };
}

async function openScopeRules(user: ReturnType<typeof userEvent.setup>) {
  await waitFor(() => expect(screen.getByRole("button", { name: /create voucher/i })).toBeEnabled());
  await user.click(screen.getByRole("button", { name: /create voucher/i }));
  await user.click(screen.getByRole("tab", { name: /module & chapter/i }));
}

describe("AdminVouchersPage scope selections", () => {
  beforeAll(() => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    );
  });

  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(emptyVoucherList())));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(() => {
    vi.unstubAllGlobals();
  });

  it("changes a module selection exactly once from its checkbox, label, and Space key", async () => {
    const user = userEvent.setup();
    render(<AdminVouchersPage />);
    await openScopeRules(user);

    const moduleCheckbox = screen.getByRole("checkbox", { name: "Presentation Suite" });

    await user.click(moduleCheckbox);
    expect(moduleCheckbox).toBeChecked();

    await user.click(moduleCheckbox);
    expect(moduleCheckbox).not.toBeChecked();

    await user.click(screen.getByText("Presentation Suite"));
    expect(moduleCheckbox).toBeChecked();

    moduleCheckbox.focus();
    await user.keyboard(" ");
    expect(moduleCheckbox).not.toBeChecked();
  });

  it("changes a chapter selection exactly once from its checkbox, label, and Space key", async () => {
    const user = userEvent.setup();
    render(<AdminVouchersPage />);
    await openScopeRules(user);

    const chapterCheckbox = screen.getByRole("checkbox", { name: "Kronos Test" });

    await user.click(chapterCheckbox);
    expect(chapterCheckbox).toBeChecked();

    await user.click(chapterCheckbox);
    expect(chapterCheckbox).not.toBeChecked();

    await user.click(screen.getByText("Kronos Test"));
    expect(chapterCheckbox).toBeChecked();

    chapterCheckbox.focus();
    await user.keyboard(" ");
    expect(chapterCheckbox).not.toBeChecked();
  });

  it("persists selected scopes when a synthetic voucher is saved and reopened", async () => {
    const savedPayloads: Record<string, unknown>[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === "POST") {
          const payload = JSON.parse(String(init.body)) as Record<string, unknown>;
          savedPayloads.push(payload);
          return new Response(JSON.stringify({ success: true, data: savedVoucher(payload) }), { status: 200 });
        }
        return emptyVoucherList();
      })
    );

    const user = userEvent.setup({ delay: null });
    render(<AdminVouchersPage />);
    await waitFor(() => expect(screen.getByRole("button", { name: /create voucher/i })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: /create voucher/i }));
    fireEvent.change(screen.getByLabelText(/voucher code/i), { target: { value: "SYNTHETIC_SCOPE" } });
    await user.click(screen.getByRole("tab", { name: /module & chapter/i }));

    await user.click(screen.getByRole("checkbox", { name: "Traffic Lights" }));
    await user.click(screen.getByRole("checkbox", { name: "Presentation Suite" }));
    await user.click(screen.getByRole("checkbox", { name: "Kronos" }));
    await user.click(screen.getByRole("checkbox", { name: "Kronos Test" }));
    await user.click(screen.getByRole("button", { name: /create voucher with rules/i }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(savedPayloads).toHaveLength(1);
    expect(savedPayloads[0]).toMatchObject({
      code: "SYNTHETIC_SCOPE",
      applicableModules: ["traffic-lights", "ppt"],
      applicableChapters: ["chapter-kronos", "chapter-test-kronos"],
    });

    await user.click(screen.getByRole("button", { name: /edit rules/i }));
    await user.click(await screen.findByRole("tab", { name: /module & chapter/i }));
    await waitFor(() => {
      expect(screen.getByRole("checkbox", { name: "Traffic Lights" })).toBeChecked();
      expect(screen.getByRole("checkbox", { name: "Presentation Suite" })).toBeChecked();
      expect(screen.getByRole("checkbox", { name: "Kronos" })).toBeChecked();
      expect(screen.getByRole("checkbox", { name: "Kronos Test" })).toBeChecked();
    });
  });

  it("keeps selected scopes available when the save request returns an error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === "POST") {
          return Promise.resolve(new Response(JSON.stringify({ error: "Voucher code already exists" }), { status: 409 }));
        }
        return Promise.resolve(emptyVoucherList());
      })
    );

    const user = userEvent.setup({ delay: null });
    render(<AdminVouchersPage />);
    await waitFor(() => expect(screen.getByRole("button", { name: /create voucher/i })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: /create voucher/i }));
    fireEvent.change(screen.getByLabelText(/voucher code/i), { target: { value: "SYNTHETIC_ERROR" } });
    await user.click(screen.getByRole("tab", { name: /module & chapter/i }));

    const moduleCheckbox = screen.getByRole("checkbox", { name: "Traffic Lights" });
    const chapterCheckbox = screen.getByRole("checkbox", { name: "Kronos" });
    await user.click(moduleCheckbox);
    await user.click(chapterCheckbox);
    await user.click(screen.getByRole("button", { name: /create voucher with rules/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Voucher code already exists");
    expect(moduleCheckbox).toBeChecked();
    expect(chapterCheckbox).toBeChecked();
  });
});
