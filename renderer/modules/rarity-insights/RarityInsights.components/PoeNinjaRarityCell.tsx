import { memo } from "react";
import { FiAlertTriangle } from "react-icons/fi";

import RarityBadge from "~/renderer/components/RarityBadge/RarityBadge";
import Tooltip from "~/renderer/components/Tooltip/Tooltip";
import type { Rarity } from "~/types/data-stores";

interface PoeNinjaRarityCellProps {
  rarity: Rarity;
  cardName: string;
}

/**
 * Memoized cell renderer for the poe.ninja rarity column.
 *
 * Each cell renders a styled rarity badge plus a warning icon for
 * low-confidence data. Extracting this into a React.memo component
 * (with a custom comparator) prevents style computations, SVG icons,
 * and DOM elements from being re-created every time the columns memo
 * rebuilds (e.g. when toggling a filter in the sidebar).
 */
const PoeNinjaRarityCell = memo(
  ({ rarity }: PoeNinjaRarityCellProps) => {
    return (
      <span className="inline-flex items-center gap-1">
        {rarity === 0 && (
          <Tooltip
            as="div"
            content="Low confidence or no pricing data from poe.ninja"
          >
            <FiAlertTriangle className="w-3.5 h-3.5 text-warning" />
          </Tooltip>
        )}
        <RarityBadge rarity={rarity} />
      </span>
    );
  },
  (prev, next) =>
    prev.rarity === next.rarity && prev.cardName === next.cardName,
);

PoeNinjaRarityCell.displayName = "PoeNinjaRarityCell";

export default PoeNinjaRarityCell;
