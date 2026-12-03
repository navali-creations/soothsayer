import { useMemo } from "react";

import type { DivinationCardPageRowDTO } from "~/main/modules/divination-cards/DivinationCards.dto";
import { HideIndefinitelyToggle } from "~/renderer/components/HideIndefinitelyToggle/HideIndefinitelyToggle";
import RarityBadge from "~/renderer/components/RarityBadge/RarityBadge";
import SessionCardName from "~/renderer/components/Table/cells/SessionCardName/SessionCardName";
import {
  useCardsSelector,
  useCurrentSessionSelector,
  useRarityInsightsSelector,
  useSettingsSelector,
} from "~/renderer/store";
import { toCardMetadata } from "~/renderer/utils";
import { getEffectiveRarity } from "~/renderer/utils/get-effective-rarity";

import { CardsBooleanBadge } from "../CardsBooleanBadge/CardsBooleanBadge";

export const CardsTableRow = ({ card }: { card: DivinationCardPageRowDTO }) => {
  const raritySource = useSettingsSelector((settings) => settings.raritySource);
  const isCurrentGame = useSettingsSelector(
    (settings) => settings.getSelectedGame() === card.game,
  );
  const canEdit = useCardsSelector((cards) => cards.getCanEditHiddenCards());
  const blockedReason = useCurrentSessionSelector((session) =>
    session.getHiddenCardEditBlockedReason(),
  );
  const filterTheme = useRarityInsightsSelector(
    (rarityInsights) => rarityInsights.activeFilterTheme,
  );
  const pendingHidden = useCardsSelector(
    (cards) => cards.pendingHiddenCards[`${card.game}:${card.name}`],
  );
  const isSaving = pendingHidden !== undefined;
  const hidden = pendingHidden ?? card.hideIndefinitely;
  const setCardHidden = useCardsSelector((cards) => cards.setCardHidden);
  const rarity = getEffectiveRarity(card, raritySource);
  const entry = useMemo(
    () => ({
      name: card.name,
      count: 0,
      divinationCard: toCardMetadata(card, { rarity }),
    }),
    [card, rarity],
  );
  const handleHiddenChange = () => void setCardHidden(card, !hidden);
  return (
    <tr className="hover:bg-base-200/50">
      <th scope="row" className="font-normal">
        <SessionCardName card={entry} hidden={false} />
      </th>
      <td>
        <RarityBadge rarity={rarity} filterTheme={filterTheme} />
      </td>
      <td>
        <CardsBooleanBadge value={card.fromBoss} />
      </td>
      <td>
        <CardsBooleanBadge value={card.isDisabled} />
      </td>
      <td>
        <div className="flex items-center gap-3">
          <HideIndefinitelyToggle
            pressed={hidden}
            label={`Hide ${card.name} indefinitely`}
            tooltip={
              blockedReason ??
              (hidden
                ? "Stop hiding this card indefinitely in future sessions."
                : "Hide this card indefinitely in future sessions.")
            }
            disabled={!canEdit || isSaving || !isCurrentGame}
            busy={isSaving}
            onToggle={handleHiddenChange}
          />
          <CardsBooleanBadge value={hidden} />
        </div>
      </td>
    </tr>
  );
};
