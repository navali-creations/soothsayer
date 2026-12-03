import { fireEvent } from "@testing-library/react";

import { renderWithProviders, screen } from "~/renderer/__test-setup__/render";
import { useBoundStore } from "~/renderer/store";

import { CardsBulkHiddenToggle } from "./CardsBulkHiddenToggle";

vi.mock("~/renderer/store", async () => {
  const { createStoreMock } = await import(
    "~/renderer/__test-setup__/store-mock"
  );
  return createStoreMock();
});

it.each([0, 3, 25])(
  "toggles all 25 matches across pages with %s currently hidden",
  (hiddenCount) => {
    const setFilteredHidden = vi.fn();
    vi.mocked(useBoundStore).mockReturnValue({
      currentSession: { getHiddenCardEditBlockedReason: () => null },
      rarityInsights: { activeFilterTheme: null },
      cards: {
        page: { filteredCount: 25, hiddenCount },
        getCanEditHiddenCards: () => true,
        isSavingFilteredHidden: false,
        pendingHiddenCards: {},
        isLoading: false,
        setFilteredHidden,
      },
    } as any);
    renderWithProviders(<CardsBulkHiddenToggle />);
    const allHidden = hiddenCount === 25;
    const button = screen.getByRole("button", {
      name: allHidden
        ? "Stop hiding all matching cards indefinitely"
        : "Hide all matching cards indefinitely",
    });
    expect(button).toHaveAttribute(
      "aria-pressed",
      hiddenCount === 0 ? "false" : allHidden ? "true" : "mixed",
    );
    expect(button.querySelector("svg")).toHaveClass(
      hiddenCount === 0 ? "text-base-content/40" : "text-orange-400",
    );
    fireEvent.click(button);
    expect(setFilteredHidden).toHaveBeenCalledWith(!allHidden);
    expect(
      screen.getAllByRole("tooltip", { hidden: true })[0],
    ).toHaveTextContent("25 cards across all pages");
  },
);

it.each(["empty", "loading", "saving", "pending", "session"])(
  "disables the header for %s results",
  (reason) => {
    vi.mocked(useBoundStore).mockReturnValue({
      currentSession: { getHiddenCardEditBlockedReason: () => null },
      rarityInsights: { activeFilterTheme: null },
      cards: {
        page: { filteredCount: reason === "empty" ? 0 : 25, hiddenCount: 0 },
        getCanEditHiddenCards: () =>
          reason !== "session" && reason !== "saving",
        isSavingFilteredHidden: reason === "saving",
        pendingHiddenCards: reason === "pending" ? { "poe1:Doctor": true } : {},
        isLoading: reason === "loading",
        setFilteredHidden: vi.fn(),
      },
    } as any);
    renderWithProviders(<CardsBulkHiddenToggle />);
    expect(screen.getByRole("button")).toBeDisabled();
  },
);
