import { useCardsSelector } from "~/renderer/store";

import { CardsBulkHiddenToggle } from "../CardsBulkHiddenToggle/CardsBulkHiddenToggle";
import { CardsTableRow } from "../CardsTableRow/CardsTableRow";

export const CardsTable = () => {
  const cards = useCardsSelector((state) => state.page.cards);
  const isLoading = useCardsSelector((state) => state.isLoading);
  return (
    <div
      role="region"
      aria-label="Cards table"
      tabIndex={0}
      className="rounded-lg border border-base-300 focus-visible:outline focus-visible:outline-primary"
    >
      <table
        className="table table-sm table-zebra w-full min-w-170"
        aria-busy={isLoading}
      >
        <caption className="sr-only">Divination cards</caption>
        <thead className="sticky top-0 z-10 bg-base-200">
          <tr>
            <th scope="col">Card name</th>
            <th scope="col">Rarity</th>
            <th scope="col">Boss card</th>
            <th scope="col">Disabled</th>
            <th scope="col">
              <CardsBulkHiddenToggle />
            </th>
          </tr>
        </thead>
        <tbody>
          {cards.map((card) => (
            <CardsTableRow key={`${card.game}:${card.id}`} card={card} />
          ))}
        </tbody>
      </table>
    </div>
  );
};
