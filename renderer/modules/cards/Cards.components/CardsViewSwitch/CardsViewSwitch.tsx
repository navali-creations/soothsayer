import clsx from "clsx";
import { CiGrid41, CiViewTable } from "react-icons/ci";

import Tooltip from "~/renderer/components/Tooltip/Tooltip";
import { useCardsSelector } from "~/renderer/store";

export const CardsViewSwitch = () => {
  const viewMode = useCardsSelector((cards) => cards.viewMode);
  const setViewMode = useCardsSelector((cards) => cards.setViewMode);
  const handleGrid = () => void setViewMode("grid");
  const handleTable = () => void setViewMode("table");

  return (
    <div
      role="group"
      aria-label="Cards view"
      className="flex h-8 shrink-0 items-center gap-0.5 rounded-field bg-base-200"
    >
      <Tooltip content="Grid view" className="flex" describeChild>
        <button
          type="button"
          aria-label="Grid view"
          aria-pressed={viewMode === "grid"}
          onClick={handleGrid}
          className={clsx("btn btn-sm btn-square", {
            "btn-primary": viewMode === "grid",
            "btn-ghost": viewMode !== "grid",
          })}
        >
          <CiGrid41 size={20} aria-hidden="true" />
        </button>
      </Tooltip>
      <Tooltip content="Table view" className="flex" describeChild>
        <button
          type="button"
          aria-label="Table view"
          aria-pressed={viewMode === "table"}
          onClick={handleTable}
          className={clsx("btn btn-sm btn-square", {
            "btn-primary": viewMode === "table",
            "btn-ghost": viewMode !== "table",
          })}
        >
          <CiViewTable size={20} aria-hidden="true" />
        </button>
      </Tooltip>
    </div>
  );
};
