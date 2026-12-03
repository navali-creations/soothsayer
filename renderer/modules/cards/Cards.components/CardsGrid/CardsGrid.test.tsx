import { makeDivinationCardRow } from "~/renderer/__test-setup__/fixtures";
import { renderWithProviders, screen } from "~/renderer/__test-setup__/render";
import { useBoundStore } from "~/renderer/store";

import { CardsGrid } from "./CardsGrid";

// ─── Mocks ─────────────────────────────────────────────────────────────────

vi.mock("~/renderer/store", async () => {
  const { createStoreMock } = await import(
    "~/renderer/__test-setup__/store-mock"
  );
  return createStoreMock();
});

const mockUseBoundStore = vi.mocked(useBoundStore);

const { mockNavigate } = vi.hoisted(() => ({ mockNavigate: vi.fn() }));

vi.mock("@tanstack/react-router", async () => {
  const { createNavigateOnlyMock } = await import(
    "~/renderer/__test-setup__/router-mock"
  );
  return createNavigateOnlyMock(mockNavigate);
});

vi.mock("../CardGridItem/CardGridItem", () => ({
  default: ({ card, onNavigate }: any) => (
    <li
      data-testid={`card-item-${card.name}`}
      onClick={() => onNavigate(card.name)}
    >
      {card.name}
    </li>
  ),
}));

// ─── Helpers ───────────────────────────────────────────────────────────────

function setupStore(
  overrides: {
    currentPage?: number;
    searchQuery?: string;
    rarityFilter?: string | number;
    bossOnly?: boolean;
    sortField?: string;
    sortDirection?: string;
    raritySource?: string;
    pageKey?: string;
  } = {},
) {
  mockUseBoundStore.mockReturnValue({
    cards: {
      page: { cards: [] },
      pageKey: overrides.pageKey ?? "initial-page",
      isLoading: false,
      error: null,
      loadCards: vi.fn(),
      currentPage: overrides.currentPage ?? 1,
      searchQuery: overrides.searchQuery ?? "",
      rarityFilter: overrides.rarityFilter ?? "all",
      bossOnly: overrides.bossOnly ?? false,
      sortField: overrides.sortField ?? "name",
      sortDirection: overrides.sortDirection ?? "asc",
    },
    settings: {
      raritySource: overrides.raritySource ?? "poe.ninja",
    },
  } as any);
}

// ─── Tests ─────────────────────────────────────────────────────────────────

function renderGrid(cards: ReturnType<typeof makeDivinationCardRow>[]) {
  const state = mockUseBoundStore() as any;
  state.cards.page.cards = cards;
  return renderWithProviders(<CardsGrid />);
}

describe("CardsGrid", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    mockNavigate.mockClear();
  });

  describe("rendering cards", () => {
    it("renders a DivinationCard for each item in the cards array", () => {
      setupStore();
      const cards = [
        makeDivinationCardRow({ id: "1", name: "The Doctor" }),
        makeDivinationCardRow({ id: "2", name: "House of Mirrors" }),
        makeDivinationCardRow({ id: "3", name: "The Fiend" }),
      ];

      renderGrid(cards);

      expect(screen.getByTestId("card-item-The Doctor")).toBeInTheDocument();
      expect(
        screen.getByTestId("card-item-House of Mirrors"),
      ).toBeInTheDocument();
      expect(screen.getByTestId("card-item-The Fiend")).toBeInTheDocument();
    });

    it("renders exactly the number of cards provided", () => {
      setupStore();
      const cards = [
        makeDivinationCardRow({ id: "1", name: "Card A" }),
        makeDivinationCardRow({ id: "2", name: "Card B" }),
        makeDivinationCardRow({ id: "3", name: "Card C" }),
        makeDivinationCardRow({ id: "4", name: "Card D" }),
        makeDivinationCardRow({ id: "5", name: "Card E" }),
      ];

      renderGrid(cards);

      const renderedCards = screen.getAllByTestId(/^card-item-/);
      expect(renderedCards).toHaveLength(5);
    });

    it("renders a single card correctly", () => {
      setupStore();
      const cards = [makeDivinationCardRow({ id: "1", name: "The Patient" })];

      renderGrid(cards);

      expect(screen.getByTestId("card-item-The Patient")).toBeInTheDocument();
    });
  });

  describe("grid layout", () => {
    it("creates a grid container (ul element) when cards are present", () => {
      setupStore();
      const cards = [
        makeDivinationCardRow({ id: "1", name: "The Doctor" }),
        makeDivinationCardRow({ id: "2", name: "The Nurse" }),
      ];

      const { container } = renderGrid(cards);

      const grid = container.querySelector("ul");
      expect(grid).toBeInTheDocument();
      expect(grid).toHaveClass("grid");
    });

    it("renders each card in a list item", () => {
      setupStore();
      const cards = [
        makeDivinationCardRow({ id: "1", name: "The Doctor" }),
        makeDivinationCardRow({ id: "2", name: "The Nurse" }),
      ];

      const { container } = renderGrid(cards);

      const listItems = container.querySelectorAll("li");
      expect(listItems).toHaveLength(2);
    });
  });

  describe("navigation", () => {
    it("calls navigate when clicking a card", async () => {
      setupStore();
      const cards = [makeDivinationCardRow({ id: "1", name: "The Doctor" })];

      const { user } = renderGrid(cards);

      // Click the wrapper div containing the card
      await user.click(screen.getByTestId("card-item-The Doctor"));

      expect(mockNavigate).toHaveBeenCalledWith(
        expect.objectContaining({
          to: "/cards/$cardSlug",
          params: expect.objectContaining({ cardSlug: expect.any(String) }),
        }),
      );
    });
  });

  describe("result animation sequence", () => {
    it("keeps the previous grid while loading, then restarts every returned card", () => {
      setupStore({ pageKey: "all-cards" });
      const retained = makeDivinationCardRow({
        id: "2",
        name: "Retained Card",
      });
      const { rerender } = renderGrid([
        makeDivinationCardRow({ id: "1", name: "Previous Card" }),
        retained,
      ]);
      const previousGrid = screen.getByRole("list", {
        name: "Divination cards",
      });
      const previousCard = screen.getByTestId("card-item-Retained Card");
      const state = mockUseBoundStore() as any;

      state.cards.rarityFilter = 2;
      state.cards.isLoading = true;
      rerender(<CardsGrid />);

      expect(screen.getByRole("list", { name: "Divination cards" })).toBe(
        previousGrid,
      );
      expect(screen.getByTestId("card-item-Retained Card")).toBe(previousCard);

      state.cards.page.cards = [
        retained,
        makeDivinationCardRow({ id: "3", name: "New Card" }),
      ];
      state.cards.pageKey = "rare-cards";
      state.cards.isLoading = false;
      rerender(<CardsGrid />);

      expect(screen.getByRole("list", { name: "Divination cards" })).not.toBe(
        previousGrid,
      );
      expect(screen.getByTestId("card-item-Retained Card")).not.toBe(
        previousCard,
      );
      expect(
        screen.getAllByRole("listitem").map((item) => item.textContent),
      ).toEqual(["Retained Card", "New Card"]);
    });

    it("preserves mounted cards when the same query is refreshed", () => {
      setupStore({ pageKey: "same-query" });
      const card = makeDivinationCardRow({ id: "1", name: "The Doctor" });
      const { rerender } = renderGrid([card]);
      const grid = screen.getByRole("list", { name: "Divination cards" });
      const item = screen.getByTestId("card-item-The Doctor");
      const state = mockUseBoundStore() as any;

      state.cards.page.cards = [{ ...card, hideIndefinitely: true }];
      rerender(<CardsGrid />);

      expect(screen.getByRole("list", { name: "Divination cards" })).toBe(grid);
      expect(screen.getByTestId("card-item-The Doctor")).toBe(item);
    });

    it("restarts the grid when a new metadata context returns the same card IDs", () => {
      setupStore({ pageKey: "poe-ninja" });
      const { rerender } = renderGrid([makeDivinationCardRow()]);
      const grid = screen.getByRole("list", { name: "Divination cards" });
      const state = mockUseBoundStore() as any;

      state.cards.pageKey = "prohibited-library";
      rerender(<CardsGrid />);

      expect(screen.getByRole("list", { name: "Divination cards" })).not.toBe(
        grid,
      );
    });
  });

  describe("does not show empty state when cards exist", () => {
    it('does not show "No Cards Found" when cards are provided', () => {
      setupStore();
      const cards = [makeDivinationCardRow({ id: "1", name: "The Doctor" })];

      renderGrid(cards);

      expect(screen.queryByText("No Cards Found")).not.toBeInTheDocument();
    });
  });
});
