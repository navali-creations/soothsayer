import type { ChangeEvent } from "react";
import { GiCrownedSkull } from "react-icons/gi";
import { MdBlock, MdLocationDisabled } from "react-icons/md";

import Tooltip from "~/renderer/components/Tooltip/Tooltip";
import { useCardsSelector } from "~/renderer/store";

interface CardsTogglesProps {
  onFilterChange?: () => void;
}

const BOSS_CARDS_DESCRIPTION =
  "Show cards whose drops may be restricted to specific content or encounters. These do not drop from Stacked Decks.";
const DISABLED_CARDS_DESCRIPTION =
  "Show cards that are currently drop-disabled and unavailable in the game.";

export const CardsToggles = ({ onFilterChange }: CardsTogglesProps) => {
  const hiddenOnly = useCardsSelector((cards) => cards.hiddenOnly);
  const bossOnly = useCardsSelector((cards) => cards.bossOnly);
  const disabledOnly = useCardsSelector((cards) => cards.disabledOnly);
  const setHiddenOnly = useCardsSelector((cards) => cards.setHiddenOnly);
  const setBossOnly = useCardsSelector((cards) => cards.setBossOnly);
  const setDisabledOnly = useCardsSelector((cards) => cards.setDisabledOnly);

  const handleHiddenOnly = (event: ChangeEvent<HTMLInputElement>) => {
    setHiddenOnly(event.target.checked);
    onFilterChange?.();
  };
  const handleBossCards = (event: ChangeEvent<HTMLInputElement>) => {
    setBossOnly(event.target.checked);
    onFilterChange?.();
  };
  const handleDisabledCards = (event: ChangeEvent<HTMLInputElement>) => {
    setDisabledOnly(event.target.checked);
    onFilterChange?.();
  };

  return (
    <div className="flex flex-wrap justify-end gap-x-4 gap-y-1">
      <Tooltip content="Only show cards hidden indefinitely. These cards also appear in the normal list.">
        <label
          className="label cursor-pointer gap-2"
          htmlFor="cards-hidden-only"
        >
          <input
            id="cards-hidden-only"
            type="checkbox"
            className="checkbox checkbox-xs checkbox-warning w-3.5 h-3.5 [--input-color:var(--color-orange-400)]"
            checked={hiddenOnly}
            onChange={handleHiddenOnly}
          />
          <span className="label-text text-sm inline-flex items-center gap-1">
            <MdLocationDisabled
              className="w-3.5 h-3.5 text-orange-400"
              aria-hidden="true"
            />
            Hidden only
          </span>
        </label>
      </Tooltip>
      <Tooltip content={BOSS_CARDS_DESCRIPTION}>
        <label className="label cursor-pointer gap-2" htmlFor="cards-boss-only">
          <input
            id="cards-boss-only"
            aria-description={BOSS_CARDS_DESCRIPTION}
            type="checkbox"
            className="checkbox checkbox-xs checkbox-warning w-3.5 h-3.5 [--input-color:var(--color-teal-400)]"
            checked={bossOnly}
            onChange={handleBossCards}
          />
          <span className="label-text text-sm inline-flex items-center gap-1">
            <GiCrownedSkull
              className="w-3.5 h-3.5 text-teal-400"
              aria-hidden="true"
            />
            Boss cards
          </span>
        </label>
      </Tooltip>
      <Tooltip content={DISABLED_CARDS_DESCRIPTION}>
        <label
          className="label cursor-pointer gap-2"
          htmlFor="cards-disabled-only"
        >
          <input
            id="cards-disabled-only"
            aria-description={DISABLED_CARDS_DESCRIPTION}
            type="checkbox"
            className="checkbox checkbox-xs checkbox-error w-3.5 h-3.5"
            checked={disabledOnly}
            onChange={handleDisabledCards}
          />
          <span className="label-text text-sm inline-flex items-center gap-1">
            <MdBlock className="w-3.5 h-3.5 text-error/70" aria-hidden="true" />
            Disabled cards
          </span>
        </label>
      </Tooltip>
    </div>
  );
};
