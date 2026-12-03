import { memo } from "react";

import RarityBadge from "~/renderer/components/RarityBadge/RarityBadge";
import Tooltip from "~/renderer/components/Tooltip/Tooltip";
import type { Rarity } from "~/types/data-stores";

interface ProhibitedLibraryRarityCellProps {
  rarity: Rarity | null;
}

/**
 * Memoized cell renderer for the Prohibited Library rarity column.
 *
 * Renders a read-only rarity badge (no dropdown — PL rarities are not
 * user-editable). Handles three cases:
 *
 *   - `rarity` is `null` — card is absent from the PL dataset entirely.
 *   - `rarity` is `0` — card has no drop data yet (weight 0).
 *     Rendered as an "Unknown" badge.
 *   - `rarity` is `1–4` — card has a computed rarity from weight data.
 */
const ProhibitedLibraryRarityCell = memo(
  ({ rarity }: ProhibitedLibraryRarityCellProps) => {
    // Card is absent from the PL dataset entirely (LEFT JOIN miss)
    if (rarity == null) {
      return (
        <Tooltip
          as="div"
          content="Card not found in Prohibited Library dataset"
        >
          <span className="text-base-content/30">—</span>
        </Tooltip>
      );
    }

    return <RarityBadge rarity={rarity} />;
  },
  (prev, next) => prev.rarity === next.rarity,
);

ProhibitedLibraryRarityCell.displayName = "ProhibitedLibraryRarityCell";

export default ProhibitedLibraryRarityCell;
