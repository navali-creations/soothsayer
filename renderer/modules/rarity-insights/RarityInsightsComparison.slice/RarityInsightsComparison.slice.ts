import type { SortingState } from "@tanstack/react-table";
import type { StateCreator } from "zustand";

import type { DivinationCardDTO } from "~/main/modules/divination-cards/DivinationCards.dto";
import type { DiscoveredRarityInsightsDTO } from "~/main/modules/rarity-insights/RarityInsights.dto";
import type { BoundStore } from "~/renderer/store/store.types";
import type { FilterTheme } from "~/renderer/utils";
import type { KnownRarity, Rarity } from "~/types/data-stores";

import { toFilterTheme } from "../RarityInsights.utils/RarityInsights.utils";

// ─── Types ───────────────────────────────────────────────────────────────────

export interface ParsedRarityInsightsRarities {
  filterId: string;
  filterName: string;
  rarities: Map<string, KnownRarity>;
  totalCards: number;
}

export const MAX_SELECTED_FILTERS = 3;

/**
 * A flat row for the TanStack comparison table.
 */
export interface ComparisonRow {
  id: string;
  name: string;
  stackSize: number;
  description: string;
  rewardHtml: string;
  artSrc: string;
  flavourHtml: string;
  /** poe.ninja-derived rarity (0-4) — 0 = Unknown (no data / low confidence) */
  rarity: Rarity;
  /** Whether any filter rarity differs from poe.ninja */
  isDifferent: boolean;
  /** filterId → rarity (null = still loading) */
  filterRarities: Record<string, KnownRarity | null>;
  /** Prohibited Library derived rarity (0–4), or null if card absent from PL dataset */
  prohibitedLibraryRarity: Rarity | null;
  /** Whether the card is boss-exclusive in the stacked-deck context (from PL data) */
  fromBoss: boolean;
}

// ─── Slice ───────────────────────────────────────────────────────────────────

export interface RarityInsightsComparisonSlice {
  rarityInsightsComparison: {
    allCards: DivinationCardDTO[];
    isLoadingCards: boolean;
    cardsError: string | null;
    _cardsRequestId: number;
    loadCards: () => Promise<void>;
    // State
    selectedFilters: string[];
    parsedResults: Map<string, ParsedRarityInsightsRarities>;
    filterThemes: Map<string, FilterTheme | null>;
    parsingFilterId: string | null;
    parseErrors: Map<string, string>;
    showDiffsOnly: boolean;
    /** When false (default), cards with fromBoss === true are hidden from the table */
    includeBossCards: boolean;
    /** When false (default), cards with isDisabled === true are hidden from the table */
    includeDisabledCards: boolean;

    // Priority rarity filters (drive the custom sort functions)
    priorityPoeNinjaRarity: Rarity | null;
    priorityPlRarity: KnownRarity | null;
    /** Per-filter priority rarity — keyed by filterId */
    priorityFilterRarities: Record<string, KnownRarity | null>;
    // Table sort state (owned here so sort is preserved across re-renders / devtools)
    tableSorting: SortingState;

    // Actions
    toggleFilter: (filterId: string) => void;
    parseFilter: (filterId: string) => Promise<void>;
    parseNextUnparsedFilter: () => Promise<void>;
    rescan: () => Promise<void>;
    setShowDiffsOnly: (show: boolean) => void;
    setIncludeBossCards: (include: boolean) => void;
    setIncludeDisabledCards: (include: boolean) => void;
    // Priority rarity actions — toggle on click, clear when switching sort column
    handlePoeNinjaRarityClick: (rarity: Rarity) => void;
    handlePlRarityClick: (rarity: KnownRarity) => void;
    handleFilterRarityClick: (filterId: string, rarity: KnownRarity) => void;
    handleTableSortingChange: (sorting: SortingState) => void;
    updateFilterCardRarity: (
      filterId: string,
      cardName: string,
      newRarity: KnownRarity,
    ) => Promise<void>;
    reset: () => void;

    // Getters
    getSelectedFilterDetails: () => DiscoveredRarityInsightsDTO[];
    getAllSelectedParsed: () => boolean;
    getDifferences: () => Set<string>;
    getCanShowDiffs: () => boolean;
  };
}

// ── getDifferences cache (module-scoped) ────────────────────────────────
let _cachedDifferencesKey = "";
let _cachedDifferencesValue: Set<string> = new Set();
let _diffsCacheVersion = 0;

export const createRarityInsightsComparisonSlice: StateCreator<
  BoundStore,
  [["zustand/devtools", never], ["zustand/immer", never]],
  [],
  RarityInsightsComparisonSlice
> = (set, get) => ({
  rarityInsightsComparison: {
    allCards: [],
    isLoadingCards: false,
    cardsError: null,
    _cardsRequestId: 0,
    loadCards: async () => {
      const settings = get().settings;
      const game = settings.getSelectedGame();
      const league = settings.getActiveGameViewSelectedLeague();
      const requestId = get().rarityInsightsComparison._cardsRequestId + 1;
      set(({ rarityInsightsComparison }) => {
        rarityInsightsComparison._cardsRequestId = requestId;
        rarityInsightsComparison.isLoadingCards = true;
        rarityInsightsComparison.cardsError = null;
      });
      const isCurrent = () =>
        requestId === get().rarityInsightsComparison._cardsRequestId &&
        game === get().settings.getSelectedGame() &&
        league === get().settings.getActiveGameViewSelectedLeague();
      try {
        const cards = await window.electron.divinationCards.getAll(game, false);
        if (!isCurrent()) return;
        set(({ rarityInsightsComparison }) => {
          rarityInsightsComparison.allCards = cards;
          rarityInsightsComparison.isLoadingCards = false;
        });
        _diffsCacheVersion++;
      } catch {
        if (!isCurrent()) return;
        set(({ rarityInsightsComparison }) => {
          rarityInsightsComparison.isLoadingCards = false;
          rarityInsightsComparison.cardsError =
            "Unable to load card comparison data.";
        });
      }
    },
    // Initial state
    selectedFilters: [],
    parsedResults: new Map(),
    filterThemes: new Map(),
    parsingFilterId: null,
    parseErrors: new Map(),
    showDiffsOnly: false,
    includeBossCards: false,
    includeDisabledCards: false,
    priorityPoeNinjaRarity: null,
    priorityPlRarity: null,
    priorityFilterRarities: {},
    tableSorting: [{ id: "name", desc: false }],

    // ─── Actions ───────────────────────────────────────────────────────

    toggleFilter: (filterId: string) => {
      let shouldParse = false;

      set(
        ({ rarityInsightsComparison }) => {
          const idx =
            rarityInsightsComparison.selectedFilters.indexOf(filterId);
          if (idx >= 0) {
            rarityInsightsComparison.selectedFilters.splice(idx, 1);
          } else if (
            rarityInsightsComparison.selectedFilters.length <
            MAX_SELECTED_FILTERS
          ) {
            rarityInsightsComparison.selectedFilters.push(filterId);

            // Eagerly set parsingFilterId in the same state update so the UI
            // shows the "Parsing…" state on the very first render after the
            // click, avoiding the multi-render-cycle delay caused by the
            // useEffect → parseNextUnparsedFilter chain.
            if (
              !rarityInsightsComparison.parsingFilterId &&
              !rarityInsightsComparison.parsedResults.has(filterId) &&
              !rarityInsightsComparison.parseErrors.has(filterId)
            ) {
              rarityInsightsComparison.parsingFilterId = filterId;
              shouldParse = true;
            }
          }
        },
        false,
        "rarityInsightsComparison/toggleFilter",
      );

      if (shouldParse) {
        // Fire-and-forget: parseFilter will handle its own state transitions.
        get().rarityInsightsComparison.parseFilter(filterId);
      }
    },

    parseFilter: async (filterId: string) => {
      const { rarityInsightsComparison } = get();
      if (rarityInsightsComparison.parsedResults.has(filterId)) {
        if (!rarityInsightsComparison.filterThemes.has(filterId)) {
          const filterTheme = await loadComparisonFilterTheme(filterId);
          set(
            ({ rarityInsightsComparison }) => {
              rarityInsightsComparison.filterThemes.set(filterId, filterTheme);
            },
            false,
            "rarityInsightsComparison/parseFilter/themeOnly",
          );
        }
        return;
      }
      // Allow the call if parsingFilterId was eagerly set to this filter
      // by toggleFilter; block only if a *different* filter is parsing.
      if (
        rarityInsightsComparison.parsingFilterId &&
        rarityInsightsComparison.parsingFilterId !== filterId
      )
        return;

      // Only update state if not already eagerly set by toggleFilter
      if (rarityInsightsComparison.parsingFilterId !== filterId) {
        set(
          ({ rarityInsightsComparison }) => {
            rarityInsightsComparison.parsingFilterId = filterId;
            rarityInsightsComparison.parseErrors.delete(filterId);
          },
          false,
          "rarityInsightsComparison/parseFilter/start",
        );
      }

      try {
        const result = await window.electron.rarityInsights.parse(filterId);
        const rarityMap = new Map<string, KnownRarity>();
        for (const r of result.rarities) {
          rarityMap.set(r.cardName, r.rarity);
        }
        const filterTheme = await loadComparisonFilterTheme(filterId);

        set(
          ({ rarityInsightsComparison }) => {
            rarityInsightsComparison.parsedResults.set(filterId, {
              filterId,
              filterName: result.filterName,
              rarities: rarityMap,
              totalCards: result.totalCards,
            });
            rarityInsightsComparison.filterThemes.set(filterId, filterTheme);
            rarityInsightsComparison.parsingFilterId = null;
          },
          false,
          "rarityInsightsComparison/parseFilter/success",
        );
      } catch (error) {
        console.error("Failed to parse filter:", error);
        set(
          ({ rarityInsightsComparison }) => {
            rarityInsightsComparison.parseErrors.set(
              filterId,
              error instanceof Error ? error.message : "Failed to parse filter",
            );
            rarityInsightsComparison.parsingFilterId = null;
          },
          false,
          "rarityInsightsComparison/parseFilter/error",
        );
      }
    },

    parseNextUnparsedFilter: async () => {
      const { rarityInsightsComparison } = get();
      for (const filterId of rarityInsightsComparison.selectedFilters) {
        if (
          !rarityInsightsComparison.parsedResults.has(filterId) &&
          !rarityInsightsComparison.parsingFilterId &&
          !rarityInsightsComparison.parseErrors.has(filterId)
        ) {
          await get().rarityInsightsComparison.parseFilter(filterId);
          return;
        }
      }
    },

    rescan: async () => {
      set(
        ({ rarityInsightsComparison }) => {
          rarityInsightsComparison.parseErrors = new Map();
          rarityInsightsComparison.selectedFilters = [];
          rarityInsightsComparison.parsedResults = new Map();
          rarityInsightsComparison.filterThemes = new Map();
          rarityInsightsComparison.parsingFilterId = null;
          rarityInsightsComparison.parseErrors = new Map();
          rarityInsightsComparison.showDiffsOnly = false;
        },
        false,
        "rarityInsightsComparison/rescan/clear",
      );
      await get().rarityInsights.scanFilters();
    },

    setShowDiffsOnly: (show: boolean) => {
      set(
        ({ rarityInsightsComparison }) => {
          rarityInsightsComparison.showDiffsOnly = show;
        },
        false,
        "rarityInsightsComparison/setShowDiffsOnly",
      );
    },

    setIncludeBossCards: (include: boolean) => {
      set(
        ({ rarityInsightsComparison }) => {
          rarityInsightsComparison.includeBossCards = include;
        },
        false,
        "rarityInsightsComparison/setIncludeBossCards",
      );
    },

    setIncludeDisabledCards: (include: boolean) => {
      set(
        ({ rarityInsightsComparison }) => {
          rarityInsightsComparison.includeDisabledCards = include;
        },
        false,
        "rarityInsightsComparison/setIncludeDisabledCards",
      );
    },

    handlePoeNinjaRarityClick: (rarity: Rarity) => {
      set(
        ({ rarityInsightsComparison: s }) => {
          const next = s.priorityPoeNinjaRarity === rarity ? null : rarity;
          s.priorityPoeNinjaRarity = next;
          s.priorityPlRarity = null;
          s.priorityFilterRarities = {};
          s.tableSorting =
            next != null
              ? [{ id: "poeNinjaRarity", desc: false }]
              : [{ id: "name", desc: false }];
        },
        false,
        "rarityInsightsComparison/handlePoeNinjaRarityClick",
      );
    },

    handlePlRarityClick: (rarity: KnownRarity) => {
      set(
        ({ rarityInsightsComparison: s }) => {
          const next = s.priorityPlRarity === rarity ? null : rarity;
          s.priorityPlRarity = next;
          s.priorityPoeNinjaRarity = null;
          s.priorityFilterRarities = {};
          s.tableSorting =
            next != null
              ? [{ id: "prohibitedLibraryRarity", desc: false }]
              : [{ id: "name", desc: false }];
        },
        false,
        "rarityInsightsComparison/handlePlRarityClick",
      );
    },

    handleFilterRarityClick: (filterId: string, rarity: KnownRarity) => {
      set(
        ({ rarityInsightsComparison: s }) => {
          const current = s.priorityFilterRarities[filterId] ?? null;
          const next = current === rarity ? null : rarity;
          // Clear all other priority sources
          s.priorityPoeNinjaRarity = null;
          s.priorityPlRarity = null;
          // Clear all filter priorities, then set the one we care about
          s.priorityFilterRarities = next != null ? { [filterId]: next } : {};
          s.tableSorting =
            next != null
              ? [{ id: `filter_${filterId}`, desc: false }]
              : [{ id: "name", desc: false }];
        },
        false,
        "rarityInsightsComparison/handleFilterRarityClick",
      );
    },

    handleTableSortingChange: (sorting: SortingState) => {
      set(
        ({ rarityInsightsComparison: s }) => {
          s.tableSorting = sorting;
          // Clear the priority rarity for any column no longer being sorted by
          if (!sorting.some((col) => col.id === "poeNinjaRarity")) {
            s.priorityPoeNinjaRarity = null;
          }
          if (!sorting.some((col) => col.id === "prohibitedLibraryRarity")) {
            s.priorityPlRarity = null;
          }
          // Clear filter priorities for columns no longer being sorted by
          for (const filterId of Object.keys(s.priorityFilterRarities)) {
            if (!sorting.some((col) => col.id === `filter_${filterId}`)) {
              delete s.priorityFilterRarities[filterId];
            }
          }
        },
        false,
        "rarityInsightsComparison/handleTableSortingChange",
      );
    },

    updateFilterCardRarity: async (
      filterId: string,
      cardName: string,
      newRarity: KnownRarity,
    ) => {
      try {
        const result = await window.electron.rarityInsights.updateCardRarity(
          filterId,
          cardName,
          newRarity,
        );

        if (result.success) {
          // Optimistically update the local parsed results
          set(
            ({ rarityInsightsComparison }) => {
              const parsed =
                rarityInsightsComparison.parsedResults.get(filterId);
              if (parsed) {
                parsed.rarities.set(cardName, newRarity);
              }
            },
            false,
            "rarityInsightsComparison/updateFilterCardRarity/success",
          );
          _diffsCacheVersion++;
        } else {
          console.error("Failed to update filter card rarity:", result);
        }
      } catch (error) {
        console.error("Failed to update filter card rarity:", error);
      }
    },

    reset: () => {
      set(
        ({ rarityInsightsComparison }) => {
          rarityInsightsComparison.allCards = [];
          rarityInsightsComparison.isLoadingCards = false;
          rarityInsightsComparison.cardsError = null;
          rarityInsightsComparison._cardsRequestId++;
          rarityInsightsComparison.selectedFilters = [];
          rarityInsightsComparison.parsedResults = new Map();
          rarityInsightsComparison.filterThemes = new Map();
          rarityInsightsComparison.parsingFilterId = null;
          rarityInsightsComparison.parseErrors = new Map();
          rarityInsightsComparison.showDiffsOnly = false;
          rarityInsightsComparison.includeBossCards = false;
          rarityInsightsComparison.includeDisabledCards = false;
          rarityInsightsComparison.priorityPoeNinjaRarity = null;
          rarityInsightsComparison.priorityPlRarity = null;
          rarityInsightsComparison.priorityFilterRarities = {};
          rarityInsightsComparison.tableSorting = [{ id: "name", desc: false }];
        },
        false,
        "rarityInsightsComparison/reset",
      );
      _cachedDifferencesKey = "";
      _cachedDifferencesValue = new Set();
      _diffsCacheVersion = 0;
    },

    // ─── Getters ───────────────────────────────────────────────────────

    getSelectedFilterDetails: () => {
      const { rarityInsightsComparison, rarityInsights } = get();
      return rarityInsightsComparison.selectedFilters
        .map((id) => rarityInsights.availableFilters.find((f) => f.id === id))
        .filter(Boolean) as DiscoveredRarityInsightsDTO[];
    },

    getAllSelectedParsed: () => {
      const { rarityInsightsComparison } = get();
      return rarityInsightsComparison.selectedFilters.every((id) =>
        rarityInsightsComparison.parsedResults.has(id),
      );
    },

    getDifferences: () => {
      const { rarityInsightsComparison } = get();
      const { selectedFilters, parsedResults } = rarityInsightsComparison;

      // Build a lightweight cache key from the inputs that drive the diff.
      // Key components: sorted selected filter IDs, each filter's totalCards
      // and rarities map size, allCards length, and a version counter that
      // bumps when individual rarity values are edited in-place.
      const sortedIds = selectedFilters.slice().sort();
      const keyParts: string[] = [];
      for (const id of sortedIds) {
        const p = parsedResults.get(id);
        keyParts.push(
          p ? `${id}:${p.totalCards}:${p.rarities.size}` : `${id}:-`,
        );
      }
      keyParts.push(`cards:${rarityInsightsComparison.allCards.length}`);
      keyParts.push(`v:${_diffsCacheVersion}`);
      const cacheKey = keyParts.join("|");

      if (cacheKey === _cachedDifferencesKey) {
        return _cachedDifferencesValue;
      }

      const parsed = selectedFilters
        .map((id) => parsedResults.get(id))
        .filter(Boolean) as ParsedRarityInsightsRarities[];

      if (parsed.length === 0) {
        _cachedDifferencesKey = cacheKey;
        _cachedDifferencesValue = new Set();
        return _cachedDifferencesValue;
      }

      const diffs = new Set<string>();
      for (const card of rarityInsightsComparison.allCards) {
        const ninjaRarity = card.rarity;
        // A card is "different" if ANY selected filter disagrees with poe.ninja
        for (const p of parsed) {
          const filterRarity = p.rarities.get(card.name) ?? 4;
          if (filterRarity !== ninjaRarity) {
            diffs.add(card.name);
            break;
          }
        }
      }

      _cachedDifferencesKey = cacheKey;
      _cachedDifferencesValue = diffs;
      return diffs;
    },

    getCanShowDiffs: () => {
      const { rarityInsightsComparison } = get();
      return rarityInsightsComparison.selectedFilters.length >= 1;
    },
  },
});

async function loadComparisonFilterTheme(
  filterId: string,
): Promise<FilterTheme | null> {
  try {
    const themeRows =
      await window.electron.rarityInsights.getFilterTheme(filterId);
    return toFilterTheme(themeRows);
  } catch (error) {
    console.error("Failed to load comparison filter theme:", error);
    return null;
  }
}
