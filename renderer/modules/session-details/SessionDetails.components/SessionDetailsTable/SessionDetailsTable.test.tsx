import { renderWithProviders, screen } from "~/renderer/__test-setup__/render";
import { useBoundStore } from "~/renderer/store";

import type { CardEntry } from "../../SessionDetails.types";
import SessionDetailsTable from "./SessionDetailsTable";

// ─── Mocks ─────────────────────────────────────────────────────────────────

vi.mock("~/renderer/store", async () => {
  const { createStoreMock } = await import(
    "~/renderer/__test-setup__/store-mock"
  );
  return createStoreMock();
});

vi.mock("~/renderer/components/DivinationCard/DivinationCard", () => ({
  default: ({ card }: any) => (
    <div data-testid={`divination-card-${card.name}`} />
  ),
}));

vi.mock("~/renderer/components/CardNameLink/CardNameLink", () => ({
  default: ({ cardName, className }: any) => (
    <span data-testid={`card-name-link-${cardName}`} className={className}>
      {cardName}
    </span>
  ),
}));

vi.mock("~/renderer/hooks/usePopover/usePopover", async () => {
  const { createPopoverMock } = await import(
    "~/renderer/__test-setup__/popover-mock"
  );
  return createPopoverMock();
});

vi.mock("~/renderer/components", () => ({
  DivinationCard: ({ card }: any) => (
    <div data-testid={`divination-card-${card.name}`} />
  ),
  Table: ({ data, columns }: any) => {
    // Render a simplified table to allow us to test column rendering
    return (
      <table data-testid="table" data-rows={data.length}>
        <thead>
          <tr>
            {columns.map((col: any, i: number) => {
              const header = col.header;
              const headerContent =
                typeof header === "function" ? header({}) : header;
              return (
                <th
                  key={col.id ?? col.accessorKey ?? i}
                  data-testid={`header-${col.id ?? col.accessorKey ?? i}`}
                >
                  {headerContent}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {data.map((row: any, rowIdx: number) => (
            <tr key={rowIdx} data-testid={`row-${rowIdx}`}>
              {columns.map((col: any, colIdx: number) => {
                const cellFn = col.cell;
                if (!cellFn)
                  return <td key={colIdx}>{row[col.accessorKey]}</td>;
                const value = col.accessorKey
                  ? row[col.accessorKey]
                  : col.accessorFn
                    ? col.accessorFn(row)
                    : undefined;
                const cellContext = {
                  getValue: () => value,
                  row: { original: row },
                };
                return (
                  <td
                    key={colIdx}
                    data-testid={`cell-${rowIdx}-${
                      col.id ?? col.accessorKey ?? colIdx
                    }`}
                  >
                    {typeof cellFn === "function" ? cellFn(cellContext) : null}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    );
  },
}));

vi.mock("~/renderer/utils", () => ({
  formatCurrency: vi.fn((chaosValue: number, chaosToDivineRatio: number) => {
    if (Math.abs(chaosValue) >= chaosToDivineRatio && chaosToDivineRatio > 0) {
      return `${(chaosValue / chaosToDivineRatio).toFixed(2)}d`;
    }
    return `${chaosValue.toFixed(2)}c`;
  }),
}));

vi.mock("react-icons/fi", () => ({
  FiEye: (props: any) => <span data-testid="icon-eye" {...props} />,
  FiEyeOff: (props: any) => <span data-testid="icon-eye-off" {...props} />,
}));

const mockUseBoundStore = vi.mocked(useBoundStore);

// ─── Helpers ───────────────────────────────────────────────────────────────

const mockToggleCardPriceVisibility = vi.fn();
const mockToggleCardHiddenIndefinitely = vi.fn();

function makeCardEntry(overrides: Partial<CardEntry> = {}): CardEntry {
  return {
    name: "The Doctor",
    count: 5,
    ratio: 10.0,
    chaosValue: 1200,
    totalValue: 6000,
    hidePrice: false,
    ...overrides,
  };
}

const defaultCardData: CardEntry[] = [
  makeCardEntry({
    name: "The Doctor",
    count: 5,
    ratio: 10.0,
    chaosValue: 1200,
    totalValue: 6000,
  }),
  makeCardEntry({
    name: "Rain of Chaos",
    count: 30,
    ratio: 60.0,
    chaosValue: 1,
    totalValue: 30,
  }),
];

function createMockSessionDetails(overrides: any = {}) {
  return {
    toggleCardPriceVisibility: mockToggleCardPriceVisibility,
    toggleCardHiddenIndefinitely: mockToggleCardHiddenIndefinitely,
    getSession: vi.fn().mockReturnValue({ priceSnapshot: {} }),
    getCardData: vi.fn().mockReturnValue(defaultCardData),
    getPriceData: vi
      .fn()
      .mockReturnValue({ chaosToDivineRatio: 150, cardPrices: {} }),
    ...overrides,
  } as any;
}

function setupStore(overrides: any = {}) {
  const store = createMockSessionDetails(overrides);
  mockUseBoundStore.mockImplementation((selector) =>
    selector
      ? selector({
          sessionDetails: store,
          currentSession: { getHiddenCardEditBlockedReason: () => null },
        } as any)
      : ({
          sessionDetails: store,
          currentSession: { getHiddenCardEditBlockedReason: () => null },
        } as any),
  );
  return store;
}

// ─── Tests ─────────────────────────────────────────────────────────────────

describe("SessionDetailsTable", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ── Empty State ────────────────────────────────────────────────────────

  describe("empty state", () => {
    it('shows "No cards in this session" when cardData is empty', () => {
      setupStore({
        getCardData: vi.fn().mockReturnValue([]),
      });
      renderWithProviders(<SessionDetailsTable />);

      expect(screen.getByText("No cards in this session")).toBeInTheDocument();
    });

    it("does not render the table when cardData is empty", () => {
      setupStore({
        getCardData: vi.fn().mockReturnValue([]),
      });
      renderWithProviders(<SessionDetailsTable />);

      expect(screen.queryByTestId("table")).not.toBeInTheDocument();
    });
  });

  // ── Header / Title ─────────────────────────────────────────────────────

  describe("header text", () => {
    it('renders "Cards Obtained" heading when cards exist', () => {
      setupStore();
      renderWithProviders(<SessionDetailsTable />);

      expect(screen.getByText("Cards Obtained")).toBeInTheDocument();
    });

    it("shows exchange snapshot pricing copy", () => {
      setupStore();
      renderWithProviders(<SessionDetailsTable />);

      expect(
        screen.getByText("Viewing poe.ninja exchange snapshot prices"),
      ).toBeInTheDocument();
    });
  });

  // ── Table Rendering ────────────────────────────────────────────────────

  describe("table rendering", () => {
    it("renders table with correct number of rows", () => {
      setupStore();
      renderWithProviders(<SessionDetailsTable />);

      const table = screen.getByTestId("table");
      expect(table).toBeInTheDocument();
      expect(table).toHaveAttribute("data-rows", "2");
    });

    it("renders card names via CardNameLink", () => {
      setupStore();
      renderWithProviders(<SessionDetailsTable />);

      expect(
        screen.getByTestId("card-name-link-The Doctor"),
      ).toBeInTheDocument();
      expect(
        screen.getByTestId("card-name-link-Rain of Chaos"),
      ).toBeInTheDocument();
    });

    it("displays card count values", () => {
      setupStore();
      renderWithProviders(<SessionDetailsTable />);

      expect(screen.getByText("5")).toBeInTheDocument();
      expect(screen.getByText("30")).toBeInTheDocument();
    });

    it("displays ratio as percentage", () => {
      setupStore();
      renderWithProviders(<SessionDetailsTable />);

      expect(screen.getByText("10.00%")).toBeInTheDocument();
      expect(screen.getByText("60.00%")).toBeInTheDocument();
    });
  });

  // ── Visibility Toggle ──────────────────────────────────────────────────

  describe("indefinite visibility toggle", () => {
    it("places the new column immediately after the eye and leaves visible cells empty", () => {
      setupStore({
        getCardData: vi
          .fn()
          .mockReturnValue([
            makeCardEntry({ hidePrice: false }),
            makeCardEntry({ name: "The Nurse", hidePrice: true }),
          ]),
      });
      renderWithProviders(<SessionDetailsTable />);
      const headers = screen.getAllByRole("columnheader");
      expect(headers[0]).toHaveAttribute("data-testid", "header-visibility");
      expect(headers[1]).toHaveAttribute(
        "data-testid",
        "header-hideIndefinitely",
      );
      expect(
        screen.getByTestId("cell-0-hideIndefinitely"),
      ).toBeEmptyDOMElement();
      expect(
        screen.getByRole("img", { name: "Hide indefinitely" }),
      ).toHaveClass("size-4");
      expect(
        screen
          .getByTestId("header-hideIndefinitely")
          .querySelector("[data-tip]"),
      ).toHaveAttribute(
        "data-tip",
        "Keep hidden cards excluded from totals in future sessions",
      );
    });

    it("hides the entire column when no cards are hidden and shows it when a card is hidden", () => {
      const store = setupStore();
      const { rerender } = renderWithProviders(<SessionDetailsTable />);
      expect(
        screen.queryByTestId("header-hideIndefinitely"),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: /Hide this card indefinitely/ }),
      ).not.toBeInTheDocument();
      store.getCardData.mockReturnValue([makeCardEntry({ hidePrice: true })]);
      rerender(<SessionDetailsTable />);
      expect(screen.getByTestId("header-hideIndefinitely")).toBeInTheDocument();
      store.getCardData.mockReturnValue(defaultCardData);
      rerender(<SessionDetailsTable />);
      expect(
        screen.queryByTestId("header-hideIndefinitely"),
      ).not.toBeInTheDocument();
    });

    it.each([false, true])(
      "shows the icon with remembered state %s and invokes the details action",
      async (hidden) => {
        setupStore({
          getCardData: vi
            .fn()
            .mockReturnValue([
              makeCardEntry({ hidePrice: true, hideIndefinitely: hidden }),
            ]),
        });
        const { user } = renderWithProviders(<SessionDetailsTable />);
        const button = screen.getByRole("button", {
          name: hidden
            ? /Stop hiding this card/
            : /Hide this card indefinitely/,
        });
        expect(button).toHaveAttribute("aria-pressed", String(hidden));
        expect(button.querySelector("svg")).toHaveClass(
          hidden ? "text-orange-400" : "text-base-content/40",
        );
        expect(button.querySelector("svg")).toHaveClass("size-4", "shrink-0");
        await user.click(button);
        expect(mockToggleCardHiddenIndefinitely).toHaveBeenCalledWith(
          "The Doctor",
        );
      },
    );

    it("disables both visibility buttons while saving and displays save failures", () => {
      setupStore({
        getCardData: vi
          .fn()
          .mockReturnValue([makeCardEntry({ hidePrice: true })]),
        isSavingCardVisibility: true,
        cardVisibilityError:
          "Unable to save card visibility. Please try again.",
      });
      renderWithProviders(<SessionDetailsTable />);
      expect(
        screen.getByRole("button", { name: /Hide this card indefinitely/ }),
      ).toBeDisabled();
      expect(
        screen.getByRole("button", { name: "Click to include in totals" }),
      ).toBeDisabled();
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Unable to save card visibility. Please try again.",
      );
    });

    it("disables the icon when snapshot prices are unavailable", () => {
      setupStore({
        getCardData: vi
          .fn()
          .mockReturnValue([makeCardEntry({ hidePrice: true })]),
        getSession: vi.fn().mockReturnValue({ priceSnapshot: null }),
      });
      renderWithProviders(<SessionDetailsTable />);
      expect(
        screen.getByRole("button", { name: /Hide this card indefinitely/ }),
      ).toBeDisabled();
    });
  });

  describe("visibility toggle", () => {
    it("renders eye icon for visible cards", () => {
      setupStore({
        getCardData: vi
          .fn()
          .mockReturnValue([
            makeCardEntry({ name: "The Doctor", hidePrice: false }),
          ]),
      });
      renderWithProviders(<SessionDetailsTable />);

      const eyeIcons = screen.getAllByTestId("icon-eye");
      // At least one from the row (header also has one)
      expect(eyeIcons.length).toBeGreaterThanOrEqual(1);
    });

    it("renders eye-off icon for hidden cards", () => {
      setupStore({
        getCardData: vi
          .fn()
          .mockReturnValue([
            makeCardEntry({ name: "The Nurse", hidePrice: true }),
          ]),
      });
      renderWithProviders(<SessionDetailsTable />);

      expect(screen.getByTestId("icon-eye-off")).toBeInTheDocument();
    });

    it("calls toggleCardPriceVisibility with the card name on click", async () => {
      setupStore({
        getCardData: vi
          .fn()
          .mockReturnValue([
            makeCardEntry({ name: "The Doctor", hidePrice: false }),
          ]),
      });
      const { user } = renderWithProviders(<SessionDetailsTable />);

      await user.click(
        screen.getByRole("button", { name: "Click to exclude from totals" }),
      );

      expect(mockToggleCardPriceVisibility).toHaveBeenCalledWith("The Doctor");
    });

    it('shows "Click to exclude from totals" when visible', () => {
      setupStore({
        getCardData: vi
          .fn()
          .mockReturnValue([
            makeCardEntry({ name: "The Doctor", hidePrice: false }),
          ]),
      });
      renderWithProviders(<SessionDetailsTable />);

      expect(
        screen.getByRole("button", { name: "Click to exclude from totals" }),
      ).toBeInTheDocument();
    });

    it('shows "Click to include in totals" when hidden', () => {
      setupStore({
        getCardData: vi
          .fn()
          .mockReturnValue([
            makeCardEntry({ name: "The Doctor", hidePrice: true }),
          ]),
      });
      renderWithProviders(<SessionDetailsTable />);

      expect(
        screen.getByRole("button", { name: "Click to include in totals" }),
      ).toBeInTheDocument();
    });
  });

  // ── Hidden Card Styling ────────────────────────────────────────────────

  describe("hidden card styling", () => {
    it("applies opacity-40 class to hidden card name link", () => {
      setupStore({
        getCardData: vi
          .fn()
          .mockReturnValue([
            makeCardEntry({ name: "The Nurse", hidePrice: true }),
          ]),
      });
      renderWithProviders(<SessionDetailsTable />);

      const cardLink = screen.getByTestId("card-name-link-The Nurse");
      expect(cardLink).toHaveClass("opacity-40");
    });

    it("shows Hidden badge on hidden cards", () => {
      setupStore({
        getCardData: vi
          .fn()
          .mockReturnValue([
            makeCardEntry({ name: "The Nurse", hidePrice: true }),
          ]),
      });
      renderWithProviders(<SessionDetailsTable />);

      expect(screen.getByText("Hidden")).toBeInTheDocument();
    });

    it("does not show Hidden badge on visible cards", () => {
      setupStore({
        getCardData: vi
          .fn()
          .mockReturnValue([
            makeCardEntry({ name: "The Doctor", hidePrice: false }),
          ]),
      });
      renderWithProviders(<SessionDetailsTable />);

      expect(screen.queryByText("Hidden")).not.toBeInTheDocument();
    });
  });

  // ── Value Formatting ───────────────────────────────────────────────────

  describe("value formatting", () => {
    it('displays "—" for zero chaos value', () => {
      setupStore({
        getCardData: vi
          .fn()
          .mockReturnValue([makeCardEntry({ chaosValue: 0, totalValue: 0 })]),
      });
      renderWithProviders(<SessionDetailsTable />);

      const dashes = screen.getAllByText("—");
      expect(dashes.length).toBeGreaterThanOrEqual(2); // chaos and total value
    });

    it("formats non-zero values using formatCurrency", () => {
      setupStore({
        getCardData: vi
          .fn()
          .mockReturnValue([
            makeCardEntry({ chaosValue: 1200, totalValue: 6000 }),
          ]),
      });
      renderWithProviders(<SessionDetailsTable />);

      // 1200 / 150 = 8.00d
      expect(screen.getByText("8.00d")).toBeInTheDocument();
      // 6000 / 150 = 40.00d
      expect(screen.getByText("40.00d")).toBeInTheDocument();
    });

    it("formats small values in chaos", () => {
      setupStore({
        getCardData: vi
          .fn()
          .mockReturnValue([
            makeCardEntry({ chaosValue: 50, totalValue: 100 }),
          ]),
      });
      renderWithProviders(<SessionDetailsTable />);

      expect(screen.getByText("50.00c")).toBeInTheDocument();
      expect(screen.getByText("100.00c")).toBeInTheDocument();
    });
  });

  // ── Card Popover ───────────────────────────────────────────────────────

  describe("card popover", () => {
    it("renders DivinationCard popover when divinationCard data exists", () => {
      const cardWithDivCard = makeCardEntry({
        name: "The Doctor",
        divinationCard: {
          name: "The Doctor",
          stackSize: 8,
          artFilename: "TheDoctor",
          flavourText: "A doctor a day...",
          explicitModifiers: [{ text: "Headhunter" }],
        } as any,
      });

      setupStore({
        getCardData: vi.fn().mockReturnValue([cardWithDivCard]),
      });
      renderWithProviders(<SessionDetailsTable />);

      expect(
        screen.getByTestId("divination-card-The Doctor"),
      ).toBeInTheDocument();
    });

    it("does not render DivinationCard popover when divinationCard data is absent", () => {
      setupStore({
        getCardData: vi
          .fn()
          .mockReturnValue([
            makeCardEntry({ name: "Unknown Card", divinationCard: undefined }),
          ]),
      });
      renderWithProviders(<SessionDetailsTable />);

      expect(
        screen.queryByTestId("divination-card-Unknown Card"),
      ).not.toBeInTheDocument();
    });
  });
});
