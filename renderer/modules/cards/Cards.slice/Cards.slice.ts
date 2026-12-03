import type { StateCreator } from "zustand";

import type {
  CardsViewMode,
  DivinationCardPageRowDTO,
  DivinationCardsPageDTO,
  DivinationCardsPageOptionsDTO,
} from "~/main/modules/divination-cards/DivinationCards.dto";
import type { BoundStore } from "~/renderer/store/store.types";

export interface CardsSlice {
  cards: DivinationCardsPageOptionsDTO & {
    viewMode: CardsViewMode;
    viewModeError: string | null;
    loadViewMode: () => Promise<void>;
    setViewMode: (viewMode: CardsViewMode) => Promise<void>;
    pendingHiddenCards: Record<string, boolean>;
    hiddenCardError: string | null;
    isSavingFilteredHidden: boolean;
    setFilteredHidden: (hidden: boolean) => Promise<void>;
    getCanEditHiddenCards: () => boolean;
    setCardHidden: (
      card: Pick<DivinationCardPageRowDTO, "game" | "name">,
      hidden: boolean,
    ) => Promise<void>;
    page: DivinationCardsPageDTO;
    /** Query identity for the results currently displayed, including while loading. */
    pageKey: string;
    isLoading: boolean;
    error: string | null;
    isTransferringConfig: boolean;
    filterConfigMessage: string | null;
    filterConfigError: string | null;
    loadCards: (options?: { force?: boolean }) => Promise<void>;
    setSearchQuery: (query: string) => void;
    setRarityFilter: (
      rarity: DivinationCardsPageOptionsDTO["rarityFilter"],
    ) => void;
    setBossOnly: (only: boolean) => void;
    setDisabledOnly: (only: boolean) => void;
    setHiddenOnly: (only: boolean) => void;
    setCurrentPage: (page: number) => void;
    getCanImportConfig: () => boolean;
    transferFilterConfig: (action: "export" | "import") => Promise<void>;
  };
}

export const createCardsSlice: StateCreator<
  BoundStore,
  [["zustand/devtools", never], ["zustand/immer", never]],
  [],
  CardsSlice
> = (set, get) => {
  let requestVersion = 0;
  let viewVersion = 0;
  let pending: { key: string; promise: Promise<void> } | null = null;
  const request = () => {
    const settings = get().settings;
    const cards = get().cards;
    const game = settings.getSelectedGame();
    const options: DivinationCardsPageOptionsDTO = {
      searchQuery: cards.searchQuery,
      rarityFilter: cards.rarityFilter,
      bossOnly: cards.bossOnly,
      disabledOnly: cards.disabledOnly,
      hiddenOnly: cards.hiddenOnly,
      sortField: cards.sortField,
      sortDirection: cards.sortDirection,
      currentPage: cards.currentPage,
      pageSize: cards.pageSize,
    };
    const key = JSON.stringify([
      game,
      settings.getActiveGameViewSelectedLeague(),
      settings.raritySource,
      settings.selectedFilterId,
      options,
    ]);
    return { game, options, key };
  };
  const changeQuery = (
    change: (cards: CardsSlice["cards"]) => void,
    resetPage = true,
  ) => {
    set(({ cards }) => {
      change(cards);
      if (resetPage) cards.currentPage = 1;
    });
    void get().cards.loadCards();
  };
  return {
    cards: {
      viewMode: "grid",
      viewModeError: null,
      pendingHiddenCards: {},
      hiddenCardError: null,
      isSavingFilteredHidden: false,
      setFilteredHidden: async (hidden) => {
        if (
          get().cards.isSavingFilteredHidden ||
          Object.keys(get().cards.pendingHiddenCards).length > 0
        )
          return;
        if (!get().cards.getCanEditHiddenCards()) {
          set(({ cards }) => {
            cards.hiddenCardError =
              get().currentSession.getHiddenCardEditBlockedReason();
          });
          return;
        }
        if (get().cards.isLoading || get().cards.error) return;
        const { game, options } = request();
        const context = get().cards.page.context;
        set(({ cards }) => {
          cards.isSavingFilteredHidden = true;
          cards.hiddenCardError = null;
          cards.filterConfigMessage = null;
        });
        try {
          const result = await window.electron.session.setFilteredCardsHidden(
            game,
            { ...options, context },
            hidden,
          );
          if (game !== get().settings.getSelectedGame()) return;
          if (!result.success) {
            set(({ cards }) => {
              cards.hiddenCardError = result.error;
            });
            return;
          }
          await get().cards.loadCards({ force: true });
          if (game !== get().settings.getSelectedGame()) return;
          set(({ cards }) => {
            cards.filterConfigMessage = `Updated ${result.count} hidden-card settings.`;
          });
        } catch {
          if (game === get().settings.getSelectedGame())
            set(({ cards }) => {
              cards.hiddenCardError =
                "Unable to save hidden cards. Please try again.";
            });
        } finally {
          set(({ cards }) => {
            cards.isSavingFilteredHidden = false;
          });
        }
      },
      loadViewMode: async () => {
        const version = viewVersion;
        try {
          const viewMode = await window.electron.divinationCards.getViewMode();
          if (version !== viewVersion) return;
          set(({ cards }) => {
            cards.viewMode = viewMode;
            cards.viewModeError = null;
          });
        } catch {
          if (version !== viewVersion) return;
          set(({ cards }) => {
            cards.viewModeError = "Unable to load your saved view preference.";
          });
        }
      },
      setViewMode: async (viewMode) => {
        const version = ++viewVersion;
        set(({ cards }) => {
          cards.viewMode = viewMode;
          cards.viewModeError = null;
        });
        try {
          await window.electron.divinationCards.setViewMode(viewMode);
        } catch {
          if (version !== viewVersion) return;
          set(({ cards }) => {
            cards.viewModeError =
              "Unable to remember the selected view. Please try again.";
          });
        }
      },
      getCanEditHiddenCards: () =>
        get().currentSession.getHiddenCardEditBlockedReason() === null,
      setCardHidden: async ({ game, name: cardName }, hidden) => {
        if (game !== get().settings.getSelectedGame()) return;
        const key = `${game}:${cardName}`;
        if (key in get().cards.pendingHiddenCards) return;
        if (!get().cards.getCanEditHiddenCards()) {
          set(({ cards }) => {
            cards.hiddenCardError =
              get().currentSession.getHiddenCardEditBlockedReason();
          });
          return;
        }
        set(({ cards }) => {
          cards.pendingHiddenCards[key] = hidden;
          cards.hiddenCardError = null;
        });
        try {
          const result = await window.electron.session.setCatalogueCardHidden(
            game,
            cardName,
            hidden,
          );
          if (game !== get().settings.getSelectedGame()) return;
          if (!result.success) {
            set(({ cards }) => {
              cards.hiddenCardError = result.error;
            });
            return;
          }
          await get().cards.loadCards({ force: true });
        } catch {
          if (game === get().settings.getSelectedGame())
            set(({ cards }) => {
              cards.hiddenCardError =
                "Unable to save card visibility. Please try again.";
            });
        } finally {
          set(({ cards }) => {
            delete cards.pendingHiddenCards[key];
          });
        }
      },
      page: {
        context: { league: null, raritySource: "poe.ninja", filterId: null },
        cards: [],
        totalCards: 0,
        filteredCount: 0,
        hiddenCount: 0,
        currentPage: 1,
        totalPages: 0,
      },
      pageKey: "",
      isLoading: false,
      error: null,
      searchQuery: "",
      rarityFilter: "all",
      bossOnly: false,
      disabledOnly: false,
      hiddenOnly: false,
      sortField: "name",
      sortDirection: "asc",
      currentPage: 1,
      pageSize: 20,
      isTransferringConfig: false,
      filterConfigMessage: null,
      filterConfigError: null,
      loadCards: ({ force = false } = {}) => {
        const { game, options, key } = request();
        if (!force && pending?.key === key) return pending.promise;
        const version = ++requestVersion;
        set(({ cards }) => {
          cards.isLoading = true;
          cards.error = null;
        });
        const promise = (async () => {
          try {
            const page = await window.electron.divinationCards.getPage(
              game,
              options,
            );
            if (version !== requestVersion || key !== request().key) return;
            set(({ cards }) => {
              cards.page = page;
              cards.pageKey = key;
              cards.currentPage = page.currentPage;
              cards.isLoading = false;
            });
          } catch {
            if (version !== requestVersion || key !== request().key) return;
            set(({ cards }) => {
              cards.error = "Unable to load cards. Please try again.";
              cards.isLoading = false;
            });
          } finally {
            if (version === requestVersion) pending = null;
          }
        })();
        pending = { key, promise };
        return promise;
      },
      setSearchQuery: (query) =>
        changeQuery((cards) => {
          cards.searchQuery = query;
        }),
      setRarityFilter: (rarity) =>
        changeQuery((cards) => {
          cards.rarityFilter = rarity;
        }),
      setBossOnly: (only) =>
        changeQuery((cards) => {
          cards.bossOnly = only;
        }),
      setDisabledOnly: (only) =>
        changeQuery((cards) => {
          cards.disabledOnly = only;
        }),
      setHiddenOnly: (only) =>
        changeQuery((cards) => {
          cards.hiddenOnly = only;
        }),
      setCurrentPage: (page) =>
        changeQuery((cards) => {
          cards.currentPage = page;
        }, false),
      getCanImportConfig: () =>
        get().currentSession.getHiddenCardEditBlockedReason() === null,
      transferFilterConfig: async (action) => {
        if (get().cards.isTransferringConfig) return;
        if (action === "import" && !get().cards.getCanImportConfig()) {
          set(({ cards }) => {
            cards.filterConfigError =
              get().currentSession.getHiddenCardEditBlockedReason();
          });
          return;
        }
        const game = get().settings.getSelectedGame();
        set(({ cards }) => {
          cards.isTransferringConfig = true;
          cards.filterConfigMessage = null;
          cards.filterConfigError = null;
        });
        try {
          const api = window.electron.session;
          const result = await (action === "export"
            ? api.exportCardFilterConfig(game)
            : api.importCardFilterConfig(game));
          if (game !== get().settings.getSelectedGame()) return;
          if (!result.success) {
            if (!result.canceled)
              set(({ cards }) => {
                cards.filterConfigError =
                  result.error ?? `Unable to ${action} config`;
              });
            return;
          }
          if (action === "import") {
            set(({ cards }) => {
              cards.currentPage = 1;
            });
            await get().cards.loadCards({ force: true });
          }
          if (game !== get().settings.getSelectedGame()) return;
          const message =
            action === "export"
              ? `Exported ${result.count} hidden ${result.count === 1 ? "card" : "cards"}.`
              : `Added ${result.count} hidden ${result.count === 1 ? "card" : "cards"}.${result.skipped > 0 ? ` Skipped ${result.skipped} unknown ${result.skipped === 1 ? "card" : "cards"}.` : ""}`;
          set(({ cards }) => {
            cards.filterConfigMessage = message;
          });
        } catch {
          if (game === get().settings.getSelectedGame())
            set(({ cards }) => {
              cards.filterConfigError = `Unable to ${action} hidden-card config`;
            });
        } finally {
          set(({ cards }) => {
            cards.isTransferringConfig = false;
          });
        }
      },
    },
  };
};
