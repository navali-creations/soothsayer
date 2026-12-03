import { useCallback, useEffect, useRef } from "react";

import { PageContainer } from "~/renderer/components";
import { useCardsSelector, useSettingsSelector } from "~/renderer/store";

import { CardsActions, CardsPagination } from "../Cards.components";
import { CardsResults } from "../Cards.components/CardsResults/CardsResults";

const CardsPage = () => {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const loadCards = useCardsSelector((cards) => cards.loadCards);
  const loadViewMode = useCardsSelector((cards) => cards.loadViewMode);
  useEffect(() => {
    void loadViewMode();
  }, [loadViewMode]);
  const totalCards = useCardsSelector((cards) => cards.page.totalCards);
  const filteredCount = useCardsSelector((cards) => cards.page.filteredCount);
  const context = useSettingsSelector(
    (settings) =>
      `${settings.getSelectedGame()}:${settings.getActiveGameViewSelectedLeague()}:${settings.raritySource}:${settings.selectedFilterId}`,
  );

  const scrollToTop = useCallback(() => {
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  // Fetch cards on mount
  // biome-ignore lint/correctness/useExhaustiveDependencies: A metadata context change must reload the prepared page even though loadCards reads that context from the store.
  useEffect(() => {
    loadCards();
  }, [loadCards, context]);

  return (
    <PageContainer>
      <PageContainer.Header
        title="Divination Cards"
        subtitle={`${filteredCount} of ${totalCards} cards`}
        actions={<CardsActions onFilterChange={scrollToTop} />}
      />
      <PageContainer.Content className="!overflow-y-hidden flex flex-col">
        <div ref={scrollContainerRef} className="min-h-0 flex-1 overflow-auto">
          <CardsResults />
        </div>
        <CardsPagination onPageChange={scrollToTop} />
      </PageContainer.Content>
    </PageContainer>
  );
};

export default CardsPage;
