import { makeDivinationCardRow } from "~/renderer/__test-setup__/fixtures";
import { renderWithProviders, screen } from "~/renderer/__test-setup__/render";

import type { DivinationCardRow } from "../../Cards.types";
import CardGridItem, { getEffectiveRarity } from "./CardGridItem";

// ─── Mocks ─────────────────────────────────────────────────────────────────

vi.mock("~/renderer/components/DivinationCard/DivinationCard", () => ({
  default: ({ card, children }: any) => (
    <div
      data-testid={`card-${card.name}`}
      data-rarity={card.divinationCard.rarity}
    >
      {card.name}
      {children}
    </div>
  ),
}));

// ─── Helpers ───────────────────────────────────────────────────────────────

function renderCardGridItem(
  overrides: {
    card?: DivinationCardRow;
    raritySource?: string;
    gridKey?: string;
    onNavigate?: ReturnType<typeof vi.fn>;
  } = {},
) {
  const props = {
    card: overrides.card ?? makeDivinationCardRow(),
    raritySource: (overrides.raritySource ?? "poe.ninja") as any,
    gridKey: overrides.gridKey ?? "test-grid",
    onNavigate: overrides.onNavigate ?? vi.fn(),
  };

  return { ...renderWithProviders(<CardGridItem {...props} />), props };
}

// ─── Tests ─────────────────────────────────────────────────────────────────

describe("getEffectiveRarity", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns filterRarity when raritySource is 'filter' and filterRarity is set", () => {
    const card = makeDivinationCardRow({ rarity: 1, filterRarity: 5 });
    expect(getEffectiveRarity(card, "filter")).toBe(5);
  });

  it("falls back to rarity when raritySource is 'filter' and filterRarity is null", () => {
    const card = makeDivinationCardRow({ rarity: 1, filterRarity: null });
    expect(getEffectiveRarity(card, "filter")).toBe(1);
  });

  it("returns prohibitedLibraryRarity when raritySource is 'prohibited-library' and it is set", () => {
    const card = makeDivinationCardRow({
      rarity: 1,
      prohibitedLibraryRarity: 7,
    });
    expect(getEffectiveRarity(card, "prohibited-library")).toBe(7);
  });

  it("falls back to rarity when raritySource is 'prohibited-library' and prohibitedLibraryRarity is null", () => {
    const card = makeDivinationCardRow({
      rarity: 1,
      prohibitedLibraryRarity: null,
    });
    expect(getEffectiveRarity(card, "prohibited-library")).toBe(1);
  });

  it("returns rarity for default/unknown raritySource", () => {
    const card = makeDivinationCardRow({ rarity: 3 });
    expect(getEffectiveRarity(card, "poe.ninja")).toBe(3);
  });
});

describe("CardGridItem", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("rendering", () => {
    it("renders the DivinationCard component", () => {
      const card = makeDivinationCardRow({ name: "The Doctor" });
      renderCardGridItem({ card });

      expect(screen.getByTestId("card-The Doctor")).toBeInTheDocument();
    });

    it("passes the correct rarity from getEffectiveRarity to DivinationCard", () => {
      const card = makeDivinationCardRow({ rarity: 1, filterRarity: 5 });
      renderCardGridItem({ card, raritySource: "filter" });

      expect(screen.getByTestId("card-The Doctor")).toHaveAttribute(
        "data-rarity",
        "5",
      );
    });

    it("renders within a list item", () => {
      const { container } = renderCardGridItem();

      const li = container.querySelector("li");
      expect(li).toBeInTheDocument();
      // The outermost rendered element should be the <li>
      expect(container.firstElementChild).toBe(li);
    });
  });

  describe("indefinitely hidden indicator", () => {
    it("identifies a card hidden indefinitely", () => {
      renderCardGridItem({
        card: makeDivinationCardRow({ hideIndefinitely: true }),
      });
      expect(
        screen.getByRole("img", { name: "Hidden indefinitely" }),
      ).toBeInTheDocument();
    });
    it("does not mark other cards as hidden", () => {
      renderCardGridItem();
      expect(
        screen.queryByRole("img", { name: "Hidden indefinitely" }),
      ).not.toBeInTheDocument();
    });
  });

  describe("navigation", () => {
    it("calls onNavigate with card name when clicked", async () => {
      const onNavigate = vi.fn();
      const card = makeDivinationCardRow({ name: "The Doctor" });
      const { user } = renderCardGridItem({ card, onNavigate });

      await user.click(screen.getByTestId("card-The Doctor"));

      expect(onNavigate).toHaveBeenCalledWith("The Doctor");
    });

    it("does not call onNavigate before clicking", () => {
      const onNavigate = vi.fn();
      renderCardGridItem({ onNavigate });

      expect(onNavigate).not.toHaveBeenCalled();
    });
  });
});
