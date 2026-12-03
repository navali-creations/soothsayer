import { renderWithProviders, screen } from "~/renderer/__test-setup__/render";
import { useBoundStore } from "~/renderer/store";

import { CardsActions } from "./CardsActions";

// ─── Mocks ─────────────────────────────────────────────────────────────────

vi.mock("~/renderer/store", async () => {
  const { createStoreMock } = await import(
    "~/renderer/__test-setup__/store-mock"
  );
  return createStoreMock();
});

const mockUseBoundStore = vi.mocked(useBoundStore);

vi.mock("~/renderer/components", () => ({
  RaritySourceSelect: ({ value, onChange, disabled, groups }: any) => (
    <div data-testid="rarity-source-wrapper">
      <select
        data-testid="rarity-source-select"
        value={value}
        onChange={(e: any) => onChange(e.target.value)}
        disabled={disabled}
      >
        <option value="poe.ninja">poe.ninja</option>
        <option value="prohibited-library">Prohibited Library</option>
      </select>
      {/* Render menuLabel content so DatasetMenuLabel JSX is exercised */}
      <div data-testid="menu-labels">
        {groups?.flatMap((g: any) =>
          g.options?.map((opt: any) =>
            opt.menuLabel ? (
              <span key={opt.value} data-testid={`menu-label-${opt.value}`}>
                {opt.menuLabel}
              </span>
            ) : null,
          ),
        )}
      </div>
    </div>
  ),
  Search: ({ value, onChange, placeholder }: any) => (
    <input
      data-testid="search-input"
      value={value}
      onChange={(e: any) => onChange(e.target.value)}
      placeholder={placeholder}
    />
  ),
}));

vi.mock("~/renderer/utils", () => ({
  decodeRaritySourceValue: (value: string) => ({
    raritySource: value,
    filterId: null,
  }),
  encodeRaritySourceValue: (source: string, _filterId: string | null) => source,
}));

// ─── Helpers ───────────────────────────────────────────────────────────────

const mockSetSearchQuery = vi.fn();
const mockSetRarityFilter = vi.fn();
const mockSetBossOnly = vi.fn();
const mockSetDisabledOnly = vi.fn();
const mockSetHiddenOnly = vi.fn();
const mockLoadCards = vi.fn().mockResolvedValue(undefined);
const mockScanFilters = vi.fn().mockResolvedValue(undefined);
const mockSelectFilter = vi.fn().mockResolvedValue(undefined);
const mockClearSelectedFilter = vi.fn().mockResolvedValue(undefined);
const mockUpdateSetting = vi.fn().mockResolvedValue(undefined);

function setupStore(
  overrides: {
    searchQuery?: string;
    rarityFilter?: string | number;
    bossOnly?: boolean;
    disabledOnly?: boolean;
    hiddenOnly?: boolean;
    raritySource?: string;
    selectedFilterId?: string | null;
    availableFilters?: any[];
    isScanning?: boolean;
    lastScannedAt?: string | null;
  } = {},
) {
  mockUseBoundStore.mockReturnValue({
    currentSession: {
      getHiddenCardEditBlockedReason: () => null,
      isTransferringCardConfig: false,
    },
    cards: {
      getCanImportConfig: () => true,
      searchQuery: overrides.searchQuery ?? "",
      rarityFilter: overrides.rarityFilter ?? "all",
      bossOnly: overrides.bossOnly ?? false,
      disabledOnly: overrides.disabledOnly ?? false,
      hiddenOnly: overrides.hiddenOnly ?? false,
      setSearchQuery: mockSetSearchQuery,
      setRarityFilter: mockSetRarityFilter,
      setBossOnly: mockSetBossOnly,
      setDisabledOnly: mockSetDisabledOnly,
      setHiddenOnly: mockSetHiddenOnly,
      loadCards: mockLoadCards,
    },
    settings: {
      raritySource: overrides.raritySource ?? "poe.ninja",
      selectedFilterId: overrides.selectedFilterId ?? null,
      updateSetting: mockUpdateSetting,
    },
    rarityInsights: {
      availableFilters: overrides.availableFilters ?? [{ id: "f1" }],
      isScanning: overrides.isScanning ?? false,
      lastScannedAt: overrides.lastScannedAt ?? new Date().toISOString(),
      scanFilters: mockScanFilters,
      selectFilter: mockSelectFilter,
      clearSelectedFilter: mockClearSelectedFilter,
      getLocalFilters: () => [],
      getOnlineFilters: () => [],
    },
  } as any);
}

// ─── Tests ─────────────────────────────────────────────────────────────────

describe("CardsActions", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    mockSetSearchQuery.mockClear();
    mockSetRarityFilter.mockClear();
    mockSetBossOnly.mockClear();
    mockSetDisabledOnly.mockClear();
    mockSetHiddenOnly.mockClear();
    mockLoadCards.mockClear();
    mockScanFilters.mockClear();
    mockUpdateSetting.mockClear();
  });

  describe("rendering", () => {
    it("renders search input", () => {
      setupStore();
      renderWithProviders(<CardsActions />);

      expect(screen.getByTestId("search-input")).toBeInTheDocument();
    });

    it("renders search input with correct placeholder", () => {
      setupStore();
      renderWithProviders(<CardsActions />);

      expect(screen.getByTestId("search-input")).toHaveAttribute(
        "placeholder",
        "Search cards...",
      );
    });

    it("renders rarity source select", () => {
      setupStore();
      renderWithProviders(<CardsActions />);

      expect(screen.getByTestId("rarity-source-select")).toBeInTheDocument();
    });

    it("renders rarity filter dropdown", () => {
      setupStore();
      renderWithProviders(<CardsActions />);

      const raritySelect = screen.getByDisplayValue("All Rarities");
      expect(raritySelect).toBeInTheDocument();
    });

    it("renders boss cards toggle checkbox", () => {
      setupStore();
      renderWithProviders(<CardsActions />);

      const checkboxes = screen.getAllByRole("checkbox");
      expect(checkboxes.length).toBe(3);
    });

    it('renders "Boss cards" label text', () => {
      setupStore();
      renderWithProviders(<CardsActions />);

      expect(screen.getByText("Boss cards")).toBeInTheDocument();
    });

    it('renders "Disabled cards" label text', () => {
      setupStore();
      renderWithProviders(<CardsActions />);

      expect(screen.getByText("Disabled cards")).toBeInTheDocument();
    });

    it("explains the boss and disabled filters in tooltips and accessible descriptions", () => {
      setupStore();
      renderWithProviders(<CardsActions />);
      const bossDescription =
        "Show cards whose drops may be restricted to specific content or encounters. These do not drop from Stacked Decks.";
      const disabledDescription =
        "Show cards that are currently drop-disabled and unavailable in the game.";
      expect(
        screen.getByRole("checkbox", { name: "Boss cards" }),
      ).toHaveAttribute("aria-description", bossDescription);
      expect(
        screen.getByRole("checkbox", { name: "Disabled cards" }),
      ).toHaveAttribute("aria-description", disabledDescription);
      expect(screen.getByText(bossDescription)).toHaveAttribute(
        "role",
        "tooltip",
      );
      expect(screen.getByText(disabledDescription)).toHaveAttribute(
        "role",
        "tooltip",
      );
    });

    it("renders all rarity filter options", () => {
      setupStore();
      renderWithProviders(<CardsActions />);

      expect(screen.getByText("All Rarities")).toBeInTheDocument();
      expect(screen.getByText("Extremely Rare")).toBeInTheDocument();
      expect(screen.getByText("Rare")).toBeInTheDocument();
      expect(screen.getByText("Less Common")).toBeInTheDocument();
      expect(screen.getByText("Common")).toBeInTheDocument();
    });
  });

  describe("search input", () => {
    it("displays the current search query value", () => {
      setupStore({ searchQuery: "doctor" });
      renderWithProviders(<CardsActions />);

      expect(screen.getByTestId("search-input")).toHaveValue("doctor");
    });

    it("calls setSearchQuery when search input changes", async () => {
      setupStore({ searchQuery: "" });
      const { user } = renderWithProviders(<CardsActions />);

      await user.type(screen.getByTestId("search-input"), "a");

      expect(mockSetSearchQuery).toHaveBeenCalledWith("a");
    });
  });

  describe("rarity filter", () => {
    it("displays the current rarity filter value", () => {
      setupStore({ rarityFilter: "all" });
      renderWithProviders(<CardsActions />);

      const select = screen.getByDisplayValue("All Rarities");
      expect(select).toBeInTheDocument();
    });

    it("calls setRarityFilter with parsed integer when a rarity is selected", async () => {
      setupStore({ rarityFilter: "all" });
      const { user } = renderWithProviders(<CardsActions />);

      const select = screen.getByDisplayValue("All Rarities");
      await user.selectOptions(select, "1");

      expect(mockSetRarityFilter).toHaveBeenCalledWith(1);
    });

    it('calls setRarityFilter with "all" when All Rarities is selected', async () => {
      setupStore({ rarityFilter: 1 });
      const { user } = renderWithProviders(<CardsActions />);

      // The select currently shows "Extremely Rare" (value=1)
      const select = screen.getByDisplayValue("Extremely Rare");
      await user.selectOptions(select, "all");

      expect(mockSetRarityFilter).toHaveBeenCalledWith("all");
    });

    it("calls onFilterChange when rarity filter changes", async () => {
      setupStore({ rarityFilter: "all" });
      const onFilterChange = vi.fn();
      const { user } = renderWithProviders(
        <CardsActions onFilterChange={onFilterChange} />,
      );

      const select = screen.getByDisplayValue("All Rarities");
      await user.selectOptions(select, "2");

      expect(onFilterChange).toHaveBeenCalled();
    });
  });

  describe("boss cards toggle", () => {
    it("checkbox is unchecked when bossOnly is false", () => {
      setupStore({ bossOnly: false });
      renderWithProviders(<CardsActions />);

      const bossCheckbox = screen
        .getByText("Boss cards")
        .closest("label")!
        .querySelector("input[type='checkbox']")!;
      expect(bossCheckbox).not.toBeChecked();
    });

    it("checkbox is checked when bossOnly is true", () => {
      setupStore({ bossOnly: true });
      renderWithProviders(<CardsActions />);

      const bossCheckbox = screen
        .getByText("Boss cards")
        .closest("label")!
        .querySelector("input[type='checkbox']")!;
      expect(bossCheckbox).toBeChecked();
    });

    it("calls setBossOnly when checkbox is toggled on", async () => {
      setupStore({ bossOnly: false });
      const { user } = renderWithProviders(<CardsActions />);

      const bossCheckbox = screen
        .getByText("Boss cards")
        .closest("label")!
        .querySelector("input[type='checkbox']")!;
      await user.click(bossCheckbox);

      expect(mockSetBossOnly).toHaveBeenCalledWith(true);
    });

    it("calls setBossOnly when checkbox is toggled off", async () => {
      setupStore({ bossOnly: true });
      const { user } = renderWithProviders(<CardsActions />);

      const bossCheckbox = screen
        .getByText("Boss cards")
        .closest("label")!
        .querySelector("input[type='checkbox']")!;
      await user.click(bossCheckbox);

      expect(mockSetBossOnly).toHaveBeenCalledWith(false);
    });

    it("calls onFilterChange when boss cards toggle changes", async () => {
      setupStore({ bossOnly: false });
      const onFilterChange = vi.fn();
      const { user } = renderWithProviders(
        <CardsActions onFilterChange={onFilterChange} />,
      );

      const bossCheckbox = screen
        .getByText("Boss cards")
        .closest("label")!
        .querySelector("input[type='checkbox']")!;
      await user.click(bossCheckbox);

      expect(onFilterChange).toHaveBeenCalled();
    });
  });

  describe("disabled cards toggle", () => {
    it("checkbox is unchecked when disabledOnly is false", () => {
      setupStore({ disabledOnly: false });
      renderWithProviders(<CardsActions />);

      const disabledCheckbox = screen
        .getByText("Disabled cards")
        .closest("label")!
        .querySelector("input[type='checkbox']")!;
      expect(disabledCheckbox).not.toBeChecked();
    });

    it("checkbox is checked when disabledOnly is true", () => {
      setupStore({ disabledOnly: true });
      renderWithProviders(<CardsActions />);

      const disabledCheckbox = screen
        .getByText("Disabled cards")
        .closest("label")!
        .querySelector("input[type='checkbox']")!;
      expect(disabledCheckbox).toBeChecked();
    });

    it("calls setDisabledOnly when checkbox is toggled on", async () => {
      setupStore({ disabledOnly: false });
      const { user } = renderWithProviders(<CardsActions />);

      const disabledCheckbox = screen
        .getByText("Disabled cards")
        .closest("label")!
        .querySelector("input[type='checkbox']")!;
      await user.click(disabledCheckbox);

      expect(mockSetDisabledOnly).toHaveBeenCalledWith(true);
    });

    it("calls setDisabledOnly when checkbox is toggled off", async () => {
      setupStore({ disabledOnly: true });
      const { user } = renderWithProviders(<CardsActions />);

      const disabledCheckbox = screen
        .getByText("Disabled cards")
        .closest("label")!
        .querySelector("input[type='checkbox']")!;
      await user.click(disabledCheckbox);

      expect(mockSetDisabledOnly).toHaveBeenCalledWith(false);
    });

    it("calls onFilterChange when disabled cards toggle changes", async () => {
      setupStore({ disabledOnly: false });
      const onFilterChange = vi.fn();
      const { user } = renderWithProviders(
        <CardsActions onFilterChange={onFilterChange} />,
      );

      const disabledCheckbox = screen
        .getByText("Disabled cards")
        .closest("label")!
        .querySelector("input[type='checkbox']")!;
      await user.click(disabledCheckbox);

      expect(onFilterChange).toHaveBeenCalled();
    });
  });

  describe("hidden only toggle", () => {
    it("renders 'Hidden only' label text", () => {
      setupStore();
      renderWithProviders(<CardsActions />);

      expect(screen.getByText("Hidden only")).toBeInTheDocument();
    });

    it("checkbox is unchecked when hiddenOnly is false", () => {
      setupStore({ hiddenOnly: false });
      renderWithProviders(<CardsActions />);

      const showAllCheckbox = screen
        .getByText("Hidden only")
        .closest("label")!
        .querySelector("input[type='checkbox']")!;
      expect(showAllCheckbox).not.toBeChecked();
    });

    it("checkbox is checked when hiddenOnly is true", () => {
      setupStore({ hiddenOnly: true });
      renderWithProviders(<CardsActions />);

      const showAllCheckbox = screen
        .getByText("Hidden only")
        .closest("label")!
        .querySelector("input[type='checkbox']")!;
      expect(showAllCheckbox).toBeChecked();
    });

    it("calls setHiddenOnly when checkbox is toggled on", async () => {
      setupStore({ hiddenOnly: false });
      const { user } = renderWithProviders(<CardsActions />);

      const showAllCheckbox = screen
        .getByText("Hidden only")
        .closest("label")!
        .querySelector("input[type='checkbox']")!;
      await user.click(showAllCheckbox);

      expect(mockSetHiddenOnly).toHaveBeenCalledWith(true);
    });

    it("calls onFilterChange when hidden only toggle changes", async () => {
      setupStore({ hiddenOnly: false });
      const onFilterChange = vi.fn();
      const { user } = renderWithProviders(
        <CardsActions onFilterChange={onFilterChange} />,
      );

      const showAllCheckbox = screen
        .getByText("Hidden only")
        .closest("label")!
        .querySelector("input[type='checkbox']")!;
      await user.click(showAllCheckbox);

      expect(onFilterChange).toHaveBeenCalled();
    });
  });

  describe("DatasetMenuLabel rendering", () => {
    it("renders DatasetMenuLabel for poe.ninja with hint text", () => {
      setupStore();
      renderWithProviders(<CardsActions />);

      const label = screen.getByTestId("menu-label-poe.ninja");
      expect(label).toBeInTheDocument();
      expect(label).toHaveTextContent("poe.ninja");
      // The sup "?" hint should be present
      expect(label.querySelector("sup")).toHaveTextContent("?");
    });

    it("renders DatasetMenuLabel for prohibited-library with hint text", () => {
      setupStore();
      renderWithProviders(<CardsActions />);

      const label = screen.getByTestId("menu-label-prohibited-library");
      expect(label).toBeInTheDocument();
      expect(label).toHaveTextContent("Prohibited Library");
      expect(label.querySelector("sup")).toHaveTextContent("?");
    });

    it("DatasetMenuLabel has a custom tooltip with its hint", () => {
      setupStore();
      renderWithProviders(<CardsActions />);

      const innerSpan = screen
        .getByTestId("menu-label-poe.ninja")
        .querySelector(
          '[data-tip="Price based rarity from poe.ninja market data"]',
        );
      expect(innerSpan).toHaveAttribute(
        "data-tip",
        "Price based rarity from poe.ninja market data",
      );
    });
  });

  describe("filter scanning", () => {
    it("keeps rarity source select enabled while scanning", () => {
      setupStore({ isScanning: true });
      renderWithProviders(<CardsActions />);

      expect(screen.getByTestId("rarity-source-select")).not.toBeDisabled();
    });

    it("keeps rarity source select enabled when not scanning", () => {
      setupStore({ isScanning: false });
      renderWithProviders(<CardsActions />);

      expect(screen.getByTestId("rarity-source-select")).not.toBeDisabled();
    });
  });
});
