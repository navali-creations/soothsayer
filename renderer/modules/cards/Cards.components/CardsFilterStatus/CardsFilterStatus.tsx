import { useCardsSelector } from "~/renderer/store";

export const CardsFilterStatus = () => {
  const message = useCardsSelector((cards) => cards.filterConfigMessage);
  const error = useCardsSelector((cards) => cards.filterConfigError);
  const viewError = useCardsSelector((cards) => cards.viewModeError);
  const hiddenError = useCardsSelector((cards) => cards.hiddenCardError);

  return (
    <div role="status" className="text-right text-xs">
      {hiddenError && <p className="text-error">{hiddenError}</p>}
      {viewError && <p className="text-error">{viewError}</p>}
      {error && <p className="text-error">{error}</p>}
      {message && <p>{message}</p>}
    </div>
  );
};
