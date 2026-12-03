import { motion } from "motion/react";
import { GiCardRandom } from "react-icons/gi";

import { useCardsSelector } from "~/renderer/store";

import { CardsGrid } from "../CardsGrid/CardsGrid";
import { CardsTable } from "../CardsTable/CardsTable";

export const CardsResults = () => {
  const cards = useCardsSelector((state) => state.page.cards);
  const error = useCardsSelector((state) => state.error);
  const isLoading = useCardsSelector((state) => state.isLoading);
  const loadCards = useCardsSelector((state) => state.loadCards);
  const viewMode = useCardsSelector((state) => state.viewMode);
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

  return viewMode === "table" ? <CardsTable /> : <CardsGrid />;
};
