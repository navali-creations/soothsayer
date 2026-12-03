import type { KnownRarity, Rarity, RaritySource } from "~/types/data-stores";

/**
 * Data Transfer Objects for Divination Cards module
 */

export interface DivinationCardDTO {
  id: string; // e.g., "poe1_a-chilling-wind"
  name: string;
  stackSize: number;
  description: string;
  rewardHtml: string;
  artSrc: string;
  flavourHtml: string;
  rarity: Rarity; // 0=unknown, 1=extremely rare, 2=rare, 3=less common, 4=common (from poe.ninja pricing)
  filterRarity: KnownRarity | null; // 1=extremely rare, 2=rare, 3=less common, 4=common (from loot filter), null if no filter selected or card not in filter
  prohibitedLibraryRarity: Rarity | null; // 0=unknown, 1=extremely rare, 2=rare, 3=less common, 4=common (from Prohibited Library CSV), null if card absent from PL dataset
  fromBoss: boolean; // true if card is boss-exclusive in stacked deck context (from Prohibited Library data)
  isDisabled: boolean; // true if the card has been drop-disabled
  inPool: boolean; // true if card has an availability row for the current league (always true when no league is set)
  game: "poe1" | "poe2";
  createdAt: string;
  updatedAt: string;
}

export interface DivinationCardSearchDTO {
  cards: DivinationCardDTO[];
  total: number;
}

export type DivinationCardsSortField = "name" | "rarity" | "stackSize";
export type CardsViewMode = "grid" | "table";
export type CardsViewModeResultDTO =
  | { success: true; viewMode: CardsViewMode }
  | { success: false; error: string };
export type DivinationCardsSortDirection = "asc" | "desc";

export interface DivinationCardsPageOptionsDTO {
  searchQuery: string;
  rarityFilter: Rarity | "all";
  bossOnly: boolean;
  disabledOnly: boolean;
  hiddenOnly: boolean;
  sortField: DivinationCardsSortField;
  sortDirection: DivinationCardsSortDirection;
  currentPage: number;
  pageSize: number;
}

export interface DivinationCardPageRowDTO extends DivinationCardDTO {
  hideIndefinitely: boolean;
}

export interface DivinationCardsQueryContextDTO {
  league: string | null;
  raritySource: RaritySource;
  filterId: string | null;
}

export interface DivinationCardsBulkOptionsDTO
  extends DivinationCardsPageOptionsDTO {
  context: DivinationCardsQueryContextDTO;
}

export interface DivinationCardsPageDTO {
  context: DivinationCardsQueryContextDTO;
  cards: DivinationCardPageRowDTO[];
  totalCards: number;
  filteredCount: number;
  hiddenCount: number;
  currentPage: number;
  totalPages: number;
}

export type DivinationCardsPageResultDTO =
  | ({ success: true } & DivinationCardsPageDTO)
  | { success: false; error: string };

export type DivinationCardsResultDTO =
  | DivinationCardDTO[]
  | { success: false; error: string };

export interface DivinationCardStatsDTO {
  game: "poe1" | "poe2";
  totalCards: number;
  lastUpdated: string;
}
