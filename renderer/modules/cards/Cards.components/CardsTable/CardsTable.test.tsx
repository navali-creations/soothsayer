import { fireEvent, within } from "@testing-library/react";

import { makeDivinationCardDTO } from "~/renderer/__test-setup__/fixtures";
import { renderWithProviders, screen } from "~/renderer/__test-setup__/render";
import { useBoundStore } from "~/renderer/store";

import { CardsTable } from "./CardsTable";

vi.mock("~/renderer/store", async () => {
  const { createStoreMock } = await import(
    "~/renderer/__test-setup__/store-mock"
  );
  return createStoreMock();
});
vi.mock("~/renderer/components/CardNameLink/CardNameLink", () => ({
  default: ({ cardName }: { cardName: string }) => (
    <a href="/cards/example">{cardName}</a>
  ),
}));
const setCardHidden = vi.fn();
const makeCard = (extra = {}) => ({
  ...makeDivinationCardDTO(),
  hideIndefinitely: false,
  ...extra,
});
const setup = (
  cards: ReturnType<typeof makeCard>[],
  canEdit = true,
  saving: string[] = [],
  game = "poe1",
) => {
  setCardHidden.mockClear();
  vi.mocked(useBoundStore).mockReturnValue({
    currentSession: { getHiddenCardEditBlockedReason: () => null },
    rarityInsights: { activeFilterTheme: null },
    cards: {
      page: {
        cards,
        filteredCount: cards.length,
        hiddenCount: cards.filter((card) => card.hideIndefinitely).length,
      },
      setFilteredHidden: vi.fn(),
      isSavingFilteredHidden: false,
      isLoading: false,
      getCanEditHiddenCards: () => canEdit,
      pendingHiddenCards: Object.fromEntries(saving.map((key) => [key, true])),
      setCardHidden,
    },
    settings: { raritySource: "filter", getSelectedGame: () => game },
  } as any);
};

it("presents the five columns, effective rarity, colored booleans, and editable hidden status", () => {
  const card = makeCard({
    name: "The Doctor",
    fromBoss: true,
    isDisabled: false,
    filterRarity: 2,
  });
  setup([card]);
  renderWithProviders(<CardsTable />);
  const table = screen.getByRole("table", { name: "Divination cards" });
  expect(
    within(table)
      .getAllByRole("columnheader")
      .map((th) => th.textContent)
      .slice(0, 4),
  ).toEqual(["Card name", "Rarity", "Boss card", "Disabled"]);
  expect(screen.getByRole("link", { name: "The Doctor" })).toBeInTheDocument();
  expect(screen.getByText("Rare")).toHaveClass("badge");
  const row = screen
    .getByRole("rowheader", { name: "The Doctor" })
    .closest("tr")!;
  expect(within(row).getByText("True")).toHaveClass("badge-success");
  for (const badge of within(row).getAllByText("False"))
    expect(badge).toHaveClass("badge-error");
  const checkbox = screen.getByRole("button", {
    name: "Hide The Doctor indefinitely",
  });
  expect(checkbox).toHaveAttribute("aria-pressed", "false");
  fireEvent.click(checkbox);
  expect(setCardHidden).toHaveBeenCalledWith(card, true);
});

it("uses the active filter colors for table rarity badges", () => {
  setup([makeCard({ filterRarity: 2 })]);
  const state = vi.mocked(useBoundStore)() as any;
  state.rarityInsights.activeFilterTheme = {
    2: {
      bgColor: { r: 10, g: 20, b: 30, a: 255 },
      textColor: { r: 40, g: 50, b: 60, a: 255 },
      borderColor: { r: 70, g: 80, b: 90, a: 255 },
    },
  };
  renderWithProviders(<CardsTable />);
  expect(screen.getByText("Rare")).toHaveStyle({
    backgroundColor: "rgb(10, 20, 30)",
    color: "rgb(40, 50, 60)",
    borderColor: "rgb(70, 80, 90)",
  });
});

it("shows the card preview on hover and permits clearing its hidden rule", () => {
  const card = makeCard({
    name: "The Doctor",
    fromBoss: false,
    isDisabled: true,
    hideIndefinitely: true,
  });
  setup([card]);
  renderWithProviders(<CardsTable />);
  fireEvent.mouseEnter(
    screen.getByRole("link", { name: "The Doctor" }).parentElement!,
  );
  const preview = screen
    .getByTestId("divination-card")
    .closest('[popover="manual"]');
  expect(preview).toBeInTheDocument();
  expect(preview).toHaveTextContent("The Doctor");
  const checkbox = screen.getByRole("button", {
    name: "Hide The Doctor indefinitely",
  });
  expect(checkbox).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(checkbox);
  expect(setCardHidden).toHaveBeenCalledWith(card, false);
});

it.each([
  { reason: "a running session", canEdit: false, saving: [], game: "poe1" },
  {
    reason: "a pending save",
    canEdit: true,
    saving: ["poe1:The Doctor"],
    game: "poe1",
  },
  { reason: "a previous game's row", canEdit: true, saving: [], game: "poe2" },
])("disables editing during $reason", async ({ canEdit, saving, game }) => {
  setup([makeCard({ name: "The Doctor" })], canEdit, saving, game);
  const { user } = renderWithProviders(<CardsTable />);
  const checkbox = screen.getByRole("button", {
    name: "Hide The Doctor indefinitely",
  });
  expect(checkbox).toBeDisabled();
  await user.click(checkbox);
  expect(setCardHidden).not.toHaveBeenCalled();
});

it.each([true, false])(
  "shows the requested hidden=%s value while its save is pending",
  (hidden) => {
    setup([makeCard({ name: "The Doctor", hideIndefinitely: !hidden })]);
    const state = vi.mocked(useBoundStore)() as any;
    state.cards.pendingHiddenCards = { "poe1:The Doctor": hidden };
    renderWithProviders(<CardsTable />);
    const checkbox = screen.getByRole("button", {
      name: "Hide The Doctor indefinitely",
    });
    expect(checkbox).toBeDisabled();
    expect(checkbox).toHaveAttribute("aria-pressed", String(hidden));
    expect(
      within(checkbox.closest("td")!).getByText(hidden ? "True" : "False"),
    ).toHaveClass(hidden ? "text-green-400" : "text-red-400");
  },
);
