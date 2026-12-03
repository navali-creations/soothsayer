import { fireEvent } from "@testing-library/react";

import { renderWithProviders, screen } from "~/renderer/__test-setup__/render";
import { useBoundStore } from "~/renderer/store";

import { CardsViewSwitch } from "./CardsViewSwitch";

vi.mock("~/renderer/store", async () => {
  const { createStoreMock } = await import(
    "~/renderer/__test-setup__/store-mock"
  );
  return createStoreMock();
});

it.each(["grid", "table"] as const)(
  "shows the selected %s view and lets users select either view",
  (viewMode) => {
    const setViewMode = vi.fn();
    vi.mocked(useBoundStore).mockReturnValue({
      cards: { viewMode, setViewMode },
    } as any);
    renderWithProviders(<CardsViewSwitch />);
    expect(
      screen.getByRole("group", { name: "Cards view" }),
    ).toBeInTheDocument();
    for (const mode of ["grid", "table"] as const) {
      const name = mode === "grid" ? "Grid view" : "Table view";
      const button = screen.getByRole("button", { name });
      expect(button).toHaveAttribute("aria-pressed", String(mode === viewMode));
      fireEvent.mouseEnter(button.parentElement!);
      expect(
        screen
          .getAllByRole("tooltip", { hidden: true })
          .find((tooltip) => tooltip.textContent === name),
      ).toBeInTheDocument();
      fireEvent.mouseLeave(button.parentElement!);
      fireEvent.click(button);
      expect(setViewMode).toHaveBeenLastCalledWith(mode);
    }
  },
);
