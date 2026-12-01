import { createColumnHelper } from "@tanstack/react-table";

import SessionHideIndefinitelyHeader from "~/renderer/components/Table/SessionHideIndefinitelyHeader/SessionHideIndefinitelyHeader";
import type { AppTableFeatures } from "~/renderer/components/Table/Table.utils";
import type { CardEntry } from "~/types/data-stores";

import CurrentSessionHideIndefinitelyCell from "./CurrentSessionHideIndefinitelyCell";

const columnHelper = createColumnHelper<AppTableFeatures, CardEntry>();

export const createCurrentSessionHideIndefinitelyColumn = () =>
  columnHelper.accessor("name", {
    id: "hideIndefinitely",
    header: () => <SessionHideIndefinitelyHeader />,
    cell: (cellProps) => <CurrentSessionHideIndefinitelyCell {...cellProps} />,
    size: 32,
    minSize: 32,
    maxSize: 32,
    enableSorting: false,
  });
