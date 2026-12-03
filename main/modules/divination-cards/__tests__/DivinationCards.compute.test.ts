import { describe, expect, it } from "vitest";

import {
  parseCardsBulkOptions,
  parseCardsPageOptions,
  prepareCardsPage,
} from "../DivinationCards.compute";
import type {
  DivinationCardDTO,
  DivinationCardsPageOptionsDTO,
} from "../DivinationCards.dto";

const options: DivinationCardsPageOptionsDTO = {
  searchQuery: "",
  rarityFilter: "all",
  bossOnly: false,
  disabledOnly: false,
  hiddenOnly: false,
  sortField: "name",
  sortDirection: "asc",
  currentPage: 1,
  pageSize: 20,
};
const card = (
  name: string,
  extra: Partial<DivinationCardDTO> = {},
): DivinationCardDTO => ({
  id: name,
  name,
  game: "poe1",
  stackSize: 8,
  description: "",
  rewardHtml: "",
  artSrc: "",
  flavourHtml: "",
  rarity: 1,
  filterRarity: null,
  prohibitedLibraryRarity: null,
  fromBoss: false,
  isDisabled: false,
  inPool: true,
  createdAt: "",
  updatedAt: "",
  ...extra,
});
const catalogue = [
  card("Regular", { rarity: 4, stackSize: 3 }),
  card("Boss", {
    fromBoss: true,
    rarity: 2,
    filterRarity: 1,
    prohibitedLibraryRarity: 3,
    stackSize: 9,
  }),
  card("Disabled", { isDisabled: true, rarity: 3, stackSize: 2 }),
  card("Both", { fromBoss: true, isDisabled: true, rarity: 1, stackSize: 5 }),
  card("Outside", { inPool: false }),
];
const hidden = new Set(["Boss", "Disabled"]);
const names = (changes: Partial<DivinationCardsPageOptionsDTO> = {}) =>
  prepareCardsPage(catalogue, hidden, "poe.ninja", {
    ...options,
    ...changes,
  }).cards.map((entry) => entry.name);

describe("prepared Cards pages", () => {
  it("includes boss, disabled, and hidden cards by default, excluding cards outside the league pool", () => {
    expect(names()).toEqual(["Boss", "Both", "Disabled", "Regular"]);
    const page = prepareCardsPage(catalogue, hidden, "poe.ninja", options);
    expect(page.totalCards).toBe(5);
    expect(page.filteredCount).toBe(4);
    expect(page.hiddenCount).toBe(2);
    expect(
      page.cards.find((entry) => entry.name === "Boss")?.hideIndefinitely,
    ).toBe(true);
    expect(
      page.cards.find((entry) => entry.name === "Regular")?.hideIndefinitely,
    ).toBe(false);
  });
  it("filters each selected category and their union without duplicate rows", () => {
    expect(names({ bossOnly: true })).toEqual(["Boss", "Both"]);
    expect(names({ disabledOnly: true })).toEqual(["Both", "Disabled"]);
    expect(names({ bossOnly: true, disabledOnly: true })).toEqual([
      "Boss",
      "Both",
      "Disabled",
    ]);
  });
  it("combines hidden-only, category, case-insensitive search, and rarity filters", () => {
    expect(names({ hiddenOnly: true })).toEqual(["Boss", "Disabled"]);
    expect(names({ hiddenOnly: true, bossOnly: true })).toEqual(["Boss"]);
    expect(names({ searchQuery: "BOS", rarityFilter: 2 })).toEqual(["Boss"]);
    expect(
      names({ hiddenOnly: true, disabledOnly: true, rarityFilter: 1 }),
    ).toEqual([]);
  });
  it.each(["poe.ninja", "filter", "prohibited-library"] as const)(
    "filters and sorts using the %s rarity source",
    (source) => {
      const result = prepareCardsPage(catalogue, hidden, source, {
        ...options,
        sortField: "rarity",
        sortDirection: "desc",
      });
      expect(result.cards[0].name).toBe("Regular");
      const boss = prepareCardsPage(catalogue, hidden, source, {
        ...options,
        searchQuery: "Boss",
        rarityFilter:
          source === "filter" ? 1 : source === "prohibited-library" ? 3 : 2,
      });
      expect(boss.cards.map((entry) => entry.name)).toEqual(["Boss"]);
    },
  );
  it("sorts names and stack sizes in both directions without mutating its input", () => {
    expect(names({ sortDirection: "desc" })).toEqual([
      "Regular",
      "Disabled",
      "Both",
      "Boss",
    ]);
    expect(names({ sortField: "stackSize" })).toEqual([
      "Disabled",
      "Regular",
      "Both",
      "Boss",
    ]);
    expect(names({ sortField: "stackSize", sortDirection: "desc" })).toEqual([
      "Boss",
      "Both",
      "Regular",
      "Disabled",
    ]);
    expect(catalogue[0].name).toBe("Regular");
  });
  it("clamps the requested page after filters shrink results", () => {
    const result = prepareCardsPage(catalogue, hidden, "poe.ninja", {
      ...options,
      pageSize: 2,
      currentPage: 3,
    });
    expect(result.currentPage).toBe(2);
    expect(result.totalPages).toBe(2);
    expect(result.hiddenCount).toBe(2);
    expect(result.cards.map((entry) => entry.name)).toEqual([
      "Disabled",
      "Regular",
    ]);
  });
  it("returns a consistent empty page", () => {
    const result = prepareCardsPage(catalogue, hidden, "poe.ninja", {
      ...options,
      searchQuery: "missing",
      currentPage: 3,
    });
    expect(result).toMatchObject({
      cards: [],
      filteredCount: 0,
      currentPage: 1,
      totalPages: 0,
    });
  });
});

describe("card-page request validation", () => {
  it("keeps a validated bulk query context", () => {
    const context = {
      league: "Settlers",
      raritySource: "filter",
      filterId: "selected-filter",
    };
    expect(parseCardsBulkOptions({ ...options, context }, "test")).toEqual({
      ...options,
      context,
    });
  });
  it.each([
    undefined,
    null,
    [],
    "invalid",
    {},
    { league: 42, filterId: null, raritySource: "filter" },
    { league: null, filterId: [], raritySource: "filter" },
    { league: null, filterId: null, raritySource: "invalid" },
  ])("rejects unsafe bulk context: %j", (context) => {
    expect(() =>
      parseCardsBulkOptions({ ...options, context }, "test"),
    ).toThrow();
  });
  it("accepts valid options", () =>
    expect(parseCardsPageOptions(options, "test")).toEqual(options));
  it.each([
    null,
    [],
    "invalid",
    {},
    { ...options, searchQuery: "x".repeat(257) },
    { ...options, bossOnly: "yes" },
    { ...options, disabledOnly: 1 },
    { ...options, hiddenOnly: null },
    { ...options, sortField: "sql" },
    { ...options, sortDirection: "up" },
    { ...options, rarityFilter: 5 },
    { ...options, rarityFilter: -1 },
    { ...options, currentPage: 0 },
    { ...options, currentPage: Infinity },
    { ...options, currentPage: 100001 },
    { ...options, pageSize: 0 },
    { ...options, pageSize: 201 },
    { ...options, pageSize: 1.5 },
  ])("rejects unsafe page options: %#", (input) => {
    expect(() => parseCardsPageOptions(input, "test")).toThrow();
  });
});
