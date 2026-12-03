import { renderWithProviders, screen } from "~/renderer/__test-setup__/render";
import { useBoundStore } from "~/renderer/store";

import CardsPage from "./Cards.page";

vi.mock("~/renderer/store", async () => {
  const { createStoreMock } = await import(
    "~/renderer/__test-setup__/store-mock"
  );
  return createStoreMock();
});
vi.mock("../Cards.components", () => ({
  CardsActions: ({ onFilterChange }: any) => (
    <button type="button" onClick={onFilterChange}>
      Filters
    </button>
  ),
  CardsPagination: ({ onPageChange }: any) => (
    <button type="button" onClick={onPageChange}>
      Pagination
    </button>
  ),
}));
vi.mock("~/renderer/components", () => ({
  PageContainer: Object.assign(({ children }: any) => <div>{children}</div>, {
    Header: ({ title, subtitle, actions }: any) => (
      <header>
        <h1>{title}</h1>
        <p>{subtitle}</p>
        {actions}
      </header>
    ),
    Content: ({ children }: any) => <main>{children}</main>,
  }),
}));
vi.mock("../Cards.components/CardsResults/CardsResults", () => ({
  CardsResults: () => <div data-testid="cards-grid" />,
}));
const loadViewMode = vi.fn();
const loadCards = vi.fn();
beforeEach(() => {
  loadCards.mockClear();
  vi.mocked(useBoundStore).mockReturnValue({
    cards: {
      loadCards,
      loadViewMode,
      page: { filteredCount: 3, totalCards: 50 },
    },
    settings: {
      getSelectedGame: () => "poe1",
      getActiveGameViewSelectedLeague: () => "Standard",
      raritySource: "poe.ninja",
      selectedFilterId: null,
    },
  } as any);
});

describe("CardsPage", () => {
  it("loads a prepared page on mount and presents its counts", () => {
    renderWithProviders(<CardsPage />);
    expect(loadCards).toHaveBeenCalledTimes(1);
    expect(
      screen.getByRole("heading", { name: "Divination Cards" }),
    ).toBeInTheDocument();
    expect(screen.getByText("3 of 50 cards")).toBeInTheDocument();
    expect(screen.getByTestId("cards-grid")).toBeInTheDocument();
  });
  it("scrolls to the top when filters or pagination change", async () => {
    const scrollTo = vi.fn();
    Element.prototype.scrollTo = scrollTo;
    const { user } = renderWithProviders(<CardsPage />);
    await user.click(screen.getByRole("button", { name: "Filters" }));
    await user.click(screen.getByRole("button", { name: "Pagination" }));
    expect(scrollTo).toHaveBeenCalledTimes(2);
  });
});
