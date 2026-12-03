import { useNavigate } from "@tanstack/react-router";
import { useCallback } from "react";

import { useCardsSelector, useSettingsSelector } from "~/renderer/store";
import { cardNameToSlug } from "~/renderer/utils";

import CardGridItem from "../CardGridItem/CardGridItem";

export const CardsGrid = () => {
  const navigate = useNavigate();
  const cards = useCardsSelector((state) => state.page.cards);
  const isLoading = useCardsSelector((state) => state.isLoading);
  const raritySource = useSettingsSelector((settings) => settings.raritySource);
  const gridKey = useCardsSelector(
    (state) =>
      `${state.currentPage}-${state.searchQuery}-${state.rarityFilter}-${state.bossOnly}-${state.disabledOnly}-${state.hiddenOnly}-${state.sortField}-${state.sortDirection}`,
  );

  const handleNavigate = useCallback(
    (cardName: string) => {
      navigate({
        to: "/cards/$cardSlug",
        params: { cardSlug: cardNameToSlug(cardName) },
      });
    },
    [navigate],
  );

  return (
    <ul
      key={gridKey}
      aria-label="Divination cards"
      aria-busy={isLoading}
      className="p-1.5 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-6 pb-4 overflow-hidden"
    >
      {cards.map((card) => (
        <CardGridItem
          key={`${gridKey}-${card.id}`}
          card={card}
          raritySource={raritySource}
          gridKey={gridKey}
          onNavigate={handleNavigate}
        />
      ))}
    </ul>
  );
};
