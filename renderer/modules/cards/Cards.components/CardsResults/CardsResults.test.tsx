import { fireEvent } from "@testing-library/react";

import { renderWithProviders, screen } from "~/renderer/__test-setup__/render";
import { useBoundStore } from "~/renderer/store";

import { CardsResults } from "./CardsResults";

vi.mock("~/renderer/store", async () => {
  const { createStoreMock } = await import(
    "~/renderer/__test-setup__/store-mock"
  );
  return createStoreMock();
});
vi.mock("../CardsGrid/CardsGrid", () => ({
  CardsGrid: () => <div>Grid results</div>,
}));
vi.mock("../CardsTable/CardsTable", () => ({
  CardsTable: () => <div>Table results</div>,
}));
const loadCards = vi.fn();
const setup = (overrides = {}) => {
  vi.mocked(useBoundStore).mockReturnValue({
    cards: {
      page: { cards: [{}] },
      viewMode: "grid",
      isLoading: false,
      error: null,
      loadCards,
      ...overrides,
    },
  } as any);
};
it.each(["grid", "table"])("renders %s results", (viewMode) => {
  setup({ viewMode });
  renderWithProviders(<CardsResults />);
  expect(
    screen.getByText(viewMode === "grid" ? "Grid results" : "Table results"),
  ).toBeInTheDocument();
});
it("offers a retry after a load error", () => {
  setup({ error: "Unable to load cards" });
  renderWithProviders(<CardsResults />);
  expect(screen.getByRole("alert")).toHaveTextContent("Unable to load cards");
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  expect(loadCards).toHaveBeenCalled();
});
it("shows initial loading before a page arrives", () => {
  setup({ isLoading: true, page: { cards: [] } });
  renderWithProviders(<CardsResults />);
  expect(screen.getByRole("status")).toHaveTextContent("Loading cards");
});
it("shows a shared empty state for unmatched filters", () => {
  setup({ page: { cards: [] }, viewMode: "table" });
  renderWithProviders(<CardsResults />);
  expect(
    screen.getByRole("heading", { name: "No Cards Found" }),
  ).toBeInTheDocument();
  expect(screen.getByText("Try adjusting your filters")).toBeInTheDocument();
});
