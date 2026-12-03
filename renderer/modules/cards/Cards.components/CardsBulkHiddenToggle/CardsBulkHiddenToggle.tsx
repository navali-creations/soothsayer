import { HideIndefinitelyToggle } from "~/renderer/components/HideIndefinitelyToggle/HideIndefinitelyToggle";
import { useCardsSelector, useCurrentSessionSelector } from "~/renderer/store";

export const CardsBulkHiddenToggle = () => {
  const count = useCardsSelector((cards) => cards.page.filteredCount);
  const hiddenCount = useCardsSelector((cards) => cards.page.hiddenCount);
  const canEdit = useCardsSelector((cards) => cards.getCanEditHiddenCards());
  const blockedReason = useCurrentSessionSelector((session) =>
    session.getHiddenCardEditBlockedReason(),
  );
  const isSaving = useCardsSelector((cards) => cards.isSavingFilteredHidden);
  const pending = useCardsSelector(
    (cards) => Object.keys(cards.pendingHiddenCards).length > 0,
  );
  const isLoading = useCardsSelector((cards) => cards.isLoading);
  const setFilteredHidden = useCardsSelector(
    (cards) => cards.setFilteredHidden,
  );
  const allHidden = count > 0 && hiddenCount === count;
  const label = allHidden
    ? "Stop hiding all matching cards indefinitely"
    : "Hide all matching cards indefinitely";
  const handleToggle = () => void setFilteredHidden(!allHidden);
  const tooltip =
    blockedReason ??
    `${label} (${count} ${count === 1 ? "card" : "cards"} across all pages).`;
  return (
    <div className="flex items-center gap-3">
      <HideIndefinitelyToggle
        pressed={allHidden ? true : hiddenCount > 0 ? "mixed" : false}
        label={label}
        tooltip={tooltip}
        disabled={!canEdit || isSaving || pending || isLoading || count === 0}
        busy={isSaving}
        onToggle={handleToggle}
      />
      <span>Indefinitely hidden</span>
    </div>
  );
};
