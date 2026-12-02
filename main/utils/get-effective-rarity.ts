import type { Rarity, RaritySource } from "~/types/data-stores";

interface CardWithRarities {
  rarity: Rarity;
  filterRarity: Rarity | null;
  prohibitedLibraryRarity: Rarity | null;
}

export function getEffectiveRarity(
  card: CardWithRarities,
  raritySource: RaritySource,
): Rarity {
  if (raritySource === "filter") return card.filterRarity ?? card.rarity;
  if (raritySource === "prohibited-library")
    return card.prohibitedLibraryRarity ?? card.rarity;
  return card.rarity;
}
