import { useCardsSelector } from "~/renderer/store";

export const CardsFilterStatus = () => {
  const message = useCardsSelector((cards) => cards.filterConfigMessage);
  const error = useCardsSelector((cards) => cards.filterConfigError);

  return (
    <div role="status" className="text-right text-xs">
      {error ? <span className="text-error">{error}</span> : message}
    </div>
  );
};
