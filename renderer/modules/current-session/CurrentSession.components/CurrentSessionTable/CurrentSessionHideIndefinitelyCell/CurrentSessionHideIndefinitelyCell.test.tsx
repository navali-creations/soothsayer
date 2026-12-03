import type { CellContext } from "@tanstack/react-table";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AppTableFeatures } from "~/renderer/components/Table/Table.utils";
import { useBoundStore } from "~/renderer/store";
import type { CardEntry } from "~/types/data-stores";

import CurrentSessionHideIndefinitelyCell from "./CurrentSessionHideIndefinitelyCell";
import { createCurrentSessionHideIndefinitelyColumn } from "./createCurrentSessionHideIndefinitelyColumn";

vi.mock("~/renderer/store", () => ({ useBoundStore: vi.fn() }));

const store = {
  currentSession: {
    getHiddenCardEditBlockedReason: () => null,
  },
};

const renderCell = (overrides: Partial<CardEntry> = {}) => {
  const card: CardEntry = {
    name: "The Doctor",
    count: 1,
    price: { chaosValue: 1, divineValue: 0.01, totalValue: 1, hidePrice: true },
    ...overrides,
  };
  const props = { row: { original: card } } as CellContext<
    AppTableFeatures,
    CardEntry,
    string
  >;
  return render(<CurrentSessionHideIndefinitelyCell {...props} />);
};

beforeEach(() => {
  vi.mocked(useBoundStore).mockImplementation((selector) =>
    selector(store as never),
  );
});

describe("indefinite visibility cell", () => {
  it("leaves visible and unpriced rows empty", () => {
    const { unmount } = renderCell({ price: undefined });
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    unmount();
    renderCell({
      price: {
        chaosValue: 1,
        divineValue: 0.01,
        totalValue: 1,
        hidePrice: false,
      },
    });
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("shows a disabled dim indicator for a temporary hide", () => {
    renderCell();
    const button = screen.getByRole("button", {
      name: "Hide this card indefinitely in future sessions",
    });
    expect(button).toHaveAttribute("aria-pressed", "false");
    expect(button.querySelector("svg")).toHaveClass("text-base-content/40");
    expect(button.querySelector("svg")).toHaveClass("size-4", "shrink-0");
    expect(button).toBeDisabled();
  });

  it("shows a disabled orange indicator for a remembered hide", () => {
    renderCell({ hideIndefinitely: true });
    const button = screen.getByRole("button", {
      name: /Stop hiding this card in future sessions/,
    });
    expect(button).toHaveAttribute("aria-pressed", "true");
    expect(button.querySelector("svg")).toHaveClass("text-orange-400");
    expect(button).toBeDisabled();
  });

  it("provides a compact, unsortable column", () => {
    const column = createCurrentSessionHideIndefinitelyColumn();
    expect(column.id).toBe("hideIndefinitely");
    expect(column.size).toBe(32);
    expect(column.minSize).toBe(32);
    expect(column.maxSize).toBe(32);
    expect(column.enableSorting).toBe(false);
  });
});
