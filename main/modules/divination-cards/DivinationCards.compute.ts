import { getEffectiveRarity } from "~/main/utils/get-effective-rarity";
import {
  assertBoolean,
  assertBoundedString,
  assertEnum,
  assertInteger,
  IpcValidationError,
} from "~/main/utils/ipc-validation";
import type { RaritySource } from "~/types/data-stores";

import type {
  DivinationCardDTO,
  DivinationCardsBulkOptionsDTO,
  DivinationCardsPageDTO,
  DivinationCardsPageOptionsDTO,
  DivinationCardsQueryContextDTO,
} from "./DivinationCards.dto";

export function parseCardsPageOptions(
  value: unknown,
  channel: string,
): DivinationCardsPageOptionsDTO {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new IpcValidationError(channel, "Expected card page options");
  const options = value as Record<string, unknown>;
  assertBoundedString(options.searchQuery, "searchQuery", channel, 256);
  assertBoolean(options.bossOnly, "bossOnly", channel);
  assertBoolean(options.disabledOnly, "disabledOnly", channel);
  assertBoolean(options.hiddenOnly, "hiddenOnly", channel);
  assertEnum(options.sortField, "sortField", channel, [
    "name",
    "rarity",
    "stackSize",
  ] as const);
  assertEnum(options.sortDirection, "sortDirection", channel, [
    "asc",
    "desc",
  ] as const);
  if (options.rarityFilter !== "all")
    assertInteger(options.rarityFilter, "rarityFilter", channel, {
      min: 0,
      max: 4,
    });
  assertInteger(options.currentPage, "currentPage", channel, {
    min: 1,
    max: 100000,
  });
  assertInteger(options.pageSize, "pageSize", channel, { min: 1, max: 200 });
  return {
    searchQuery: options.searchQuery,
    bossOnly: options.bossOnly,
    disabledOnly: options.disabledOnly,
    hiddenOnly: options.hiddenOnly,
    sortField: options.sortField,
    sortDirection: options.sortDirection,
    rarityFilter:
      options.rarityFilter as DivinationCardsPageOptionsDTO["rarityFilter"],
    currentPage: options.currentPage,
    pageSize: options.pageSize,
  };
}

export function parseCardsBulkOptions(
  value: unknown,
  channel: string,
): DivinationCardsBulkOptionsDTO {
  const options = parseCardsPageOptions(value, channel);
  const context = (value as Record<string, unknown>).context;
  if (!context || typeof context !== "object" || Array.isArray(context))
    throw new IpcValidationError(channel, "Expected card query context");
  const { league, raritySource, filterId } = context as Record<string, unknown>;
  if (league !== null) assertBoundedString(league, "league", channel, 256);
  if (filterId !== null)
    assertBoundedString(filterId, "filterId", channel, 256);
  assertEnum(raritySource, "raritySource", channel, [
    "poe.ninja",
    "filter",
    "prohibited-library",
  ] as const);
  return { ...options, context: { league, raritySource, filterId } };
}

export function filterCardsForPage(
  cards: readonly DivinationCardDTO[],
  hiddenNames: ReadonlySet<string>,
  raritySource: RaritySource,
  options: DivinationCardsPageOptionsDTO,
): DivinationCardDTO[] {
  const query = options.searchQuery.toLowerCase();
  return cards.filter(
    (card) =>
      card.inPool &&
      (!options.hiddenOnly || hiddenNames.has(card.name)) &&
      (!(options.bossOnly || options.disabledOnly) ||
        (options.bossOnly && card.fromBoss) ||
        (options.disabledOnly && card.isDisabled)) &&
      (!query || card.name.toLowerCase().includes(query)) &&
      (options.rarityFilter === "all" ||
        getEffectiveRarity(card, raritySource) === options.rarityFilter),
  );
}

export function prepareCardsPage(
  cards: readonly DivinationCardDTO[],
  hiddenNames: ReadonlySet<string>,
  raritySource: RaritySource,
  options: DivinationCardsPageOptionsDTO,
  context: DivinationCardsQueryContextDTO = {
    league: null,
    filterId: null,
    raritySource,
  },
): DivinationCardsPageDTO {
  const filtered = filterCardsForPage(
    cards,
    hiddenNames,
    raritySource,
    options,
  );
  const direction = options.sortDirection === "asc" ? 1 : -1;
  filtered.sort((a, b) => {
    const aValue =
      options.sortField === "rarity"
        ? getEffectiveRarity(a, raritySource)
        : options.sortField === "name"
          ? a.name.toLowerCase()
          : a.stackSize;
    const bValue =
      options.sortField === "rarity"
        ? getEffectiveRarity(b, raritySource)
        : options.sortField === "name"
          ? b.name.toLowerCase()
          : b.stackSize;
    return (aValue < bValue ? -1 : aValue > bValue ? 1 : 0) * direction;
  });
  const totalPages = Math.ceil(filtered.length / options.pageSize);
  const currentPage = Math.min(options.currentPage, Math.max(1, totalPages));
  const start = (currentPage - 1) * options.pageSize;
  return {
    context,
    cards: filtered.slice(start, start + options.pageSize).map((card) => ({
      ...card,
      hideIndefinitely: hiddenNames.has(card.name),
    })),
    totalCards: cards.length,
    filteredCount: filtered.length,
    hiddenCount: filtered.filter((card) => hiddenNames.has(card.name)).length,
    currentPage,
    totalPages,
  };
}
