import clsx from "clsx";
import { useMemo } from "react";

import {
  createCardCountColumn,
  createCardNameColumn,
  Table,
} from "~/renderer/components";
import { useCurrentSession } from "~/renderer/store";

import { createCurrentSessionHideIndefinitelyColumn } from "./CurrentSessionHideIndefinitelyCell/createCurrentSessionHideIndefinitelyColumn";
import {
  createCurrentSessionChaosValueColumn,
  createCurrentSessionHidePriceColumn,
  createCurrentSessionRatioColumn,
  createCurrentSessionTotalValueColumn,
} from "./columns/columns";

const CurrentSessionTable = () => {
  const { getIsCurrentSessionActive, getSession, getCardVisibilityError } =
    useCurrentSession();
  const isCurrentSessionActive = getIsCurrentSessionActive();
  const sessionData = getSession();
  const cardVisibilityError = getCardVisibilityError();
  const cardData = useMemo(
    () => sessionData?.cards || [],
    [sessionData?.cards],
  );
  const hasHiddenCards = cardData.some((card) => card.price?.hidePrice);

  const columns = useMemo(
    () => [
      createCurrentSessionHidePriceColumn(),
      ...(hasHiddenCards ? [createCurrentSessionHideIndefinitelyColumn()] : []),
      createCardNameColumn(),
      createCardCountColumn(),
      createCurrentSessionRatioColumn(),
      createCurrentSessionChaosValueColumn(),
      createCurrentSessionTotalValueColumn(),
    ],
    [hasHiddenCards],
  );

  return (
    <div className="card bg-base-200 shadow-xl">
      <div className="card-body">
        <h2 className="card-title">Cards Opened</h2>
        {cardVisibilityError && (
          <p role="alert" className="text-error text-sm">
            {cardVisibilityError}
          </p>
        )}

        {cardData.length === 0 ? (
          <div className="text-center py-12 text-base-content/50">
            <p className="text-lg">No cards in this session yet</p>
            <p className="text-sm">
              {isCurrentSessionActive
                ? "Start opening stacked decks in Path of Exile!"
                : "Start a session to begin tracking"}
            </p>
          </div>
        ) : (
          <div className="mt-3">
            <Table
              data={cardData}
              columns={columns}
              className={clsx({
                "[&_:is(th,td):nth-child(2)]:px-1": hasHiddenCards,
              })}
              enableSorting={true}
              enablePagination={true}
              pageSize={20}
              hoverable={true}
              initialSorting={[{ id: "totalValue", desc: true }]}
            />
          </div>
        )}
      </div>
    </div>
  );
};

export default CurrentSessionTable;
