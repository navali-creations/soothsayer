import type { CellContext } from "@tanstack/react-table";

import SessionHideIndefinitelyButton from "~/renderer/components/Table/cells/SessionHideIndefinitelyButton/SessionHideIndefinitelyButton";
import type { AppTableFeatures } from "~/renderer/components/Table/Table.utils";
import type { CardEntry } from "~/types/data-stores";

const CurrentSessionHideIndefinitelyCell = ({
  row,
}: CellContext<AppTableFeatures, CardEntry, string>) => {
  const card = row.original;

  return (
    <SessionHideIndefinitelyButton
      kind="current"
      cardName={card.name}
      hidden={card.price?.hidePrice ?? false}
      hideIndefinitely={card.hideIndefinitely ?? false}
    />
  );
};

export default CurrentSessionHideIndefinitelyCell;
