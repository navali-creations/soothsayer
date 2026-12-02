import { useNavigate } from "@tanstack/react-router";
import { motion } from "motion/react";
import { useCallback } from "react";
import { GiCardRandom } from "react-icons/gi";

import { useCardsSelector, useSettingsSelector } from "~/renderer/store";
import { cardNameToSlug } from "~/renderer/utils";

import CardGridItem from "../CardGridItem/CardGridItem";

export const CardsGrid = () => {
  const navigate = useNavigate();
  const cards = useCardsSelector((state) => state.page.cards);
  const error = useCardsSelector((state) => state.error);
  const isLoading = useCardsSelector((state) => state.isLoading);
  const loadCards = useCardsSelector((state) => state.loadCards);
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

  const handleRetry = () => void loadCards();
  if (error)
    return (
      <div role="alert" className="p-6 text-center">
        <p>{error}</p>
        <button type="button" className="btn btn-sm mt-3" onClick={handleRetry}>
          Retry
        </button>
      </div>
    );
  if (isLoading && cards.length === 0)
    return (
      <div role="status" className="p-6 text-center">
        Loading cards...
      </div>
    );

  if (cards.length === 0) {
    return (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 1 }}
        className="flex items-center justify-center h-full"
      >
        <div className="text-center">
          <GiCardRandom className="text-6xl mx-auto mb-4 text-base-content/50" />
          <h2 className="text-xl font-bold mb-2">No Cards Found</h2>
          <p className="text-sm text-base-content/70">
            Try adjusting your filters
          </p>
        </div>
      </motion.div>
    );
  }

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
