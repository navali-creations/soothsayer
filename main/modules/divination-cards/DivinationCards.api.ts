import { ipcRenderer } from "electron";

import type { Rarity } from "~/types/data-stores";

import { DivinationCardsChannel } from "./DivinationCards.channels";
import type {
  CardsViewMode,
  CardsViewModeResultDTO,
  DivinationCardDTO,
  DivinationCardSearchDTO,
  DivinationCardStatsDTO,
  DivinationCardsPageDTO,
  DivinationCardsPageOptionsDTO,
  DivinationCardsPageResultDTO,
  DivinationCardsResultDTO,
} from "./DivinationCards.dto";

export const DivinationCardsApi = {
  getViewMode: async (): Promise<CardsViewMode> => {
    const result: CardsViewModeResultDTO = await ipcRenderer.invoke(
      DivinationCardsChannel.GetViewMode,
    );
    if (!result.success) throw new Error(result.error);
    return result.viewMode;
  },
  setViewMode: async (viewMode: CardsViewMode): Promise<void> => {
    const result: CardsViewModeResultDTO = await ipcRenderer.invoke(
      DivinationCardsChannel.SetViewMode,
      viewMode,
    );
    if (!result.success) throw new Error(result.error);
  },
  getPage: async (
    game: "poe1" | "poe2",
    options: DivinationCardsPageOptionsDTO,
  ): Promise<DivinationCardsPageDTO> => {
    const result: DivinationCardsPageResultDTO = await ipcRenderer.invoke(
      DivinationCardsChannel.GetPage,
      game,
      options,
    );
    if (!result.success) throw new Error(result.error);
    const { success: _, ...page } = result;
    return page;
  },
  /**
   * Get all divination cards for a game
   */
  getAll: async (
    game: "poe1" | "poe2",
    onlyInPool?: boolean,
  ): Promise<DivinationCardDTO[]> => {
    const result: DivinationCardsResultDTO = await ipcRenderer.invoke(
      DivinationCardsChannel.GetAll,
      game,
      onlyInPool,
    );
    if (!Array.isArray(result)) throw new Error(result.error);
    return result;
  },

  /**
   * Get a card by its ID (e.g., "poe1_a-chilling-wind")
   */
  getById: (id: string): Promise<DivinationCardDTO | null> => {
    return ipcRenderer.invoke(DivinationCardsChannel.GetById, id);
  },

  /**
   * Get a specific card by name
   */
  getByName: (
    game: "poe1" | "poe2",
    name: string,
  ): Promise<DivinationCardDTO | null> => {
    return ipcRenderer.invoke(DivinationCardsChannel.GetByName, game, name);
  },

  /**
   * Search cards by name (case-insensitive partial match)
   */
  searchByName: (
    game: "poe1" | "poe2",
    query: string,
  ): Promise<DivinationCardSearchDTO> => {
    return ipcRenderer.invoke(DivinationCardsChannel.SearchByName, game, query);
  },

  /**
   * Get total count of divination cards
   */
  getCount: (game: "poe1" | "poe2"): Promise<number> => {
    return ipcRenderer.invoke(DivinationCardsChannel.GetCount, game);
  },

  /**
   * Get stats for divination cards
   */
  getStats: (game: "poe1" | "poe2"): Promise<DivinationCardStatsDTO> => {
    return ipcRenderer.invoke(DivinationCardsChannel.GetStats, game);
  },

  /**
   * Update the rarity of a single card (manual override)
   * @param game - The game type ("poe1" or "poe2")
   * @param cardName - The name of the card to update
   * @param rarity - The new rarity value (1-4)
   */
  updateRarity: (
    game: "poe1" | "poe2",
    cardName: string,
    rarity: Rarity,
  ): Promise<{ success: boolean }> => {
    return ipcRenderer.invoke(
      DivinationCardsChannel.UpdateRarity,
      game,
      cardName,
      rarity,
    );
  },
};
