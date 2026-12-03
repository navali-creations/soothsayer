import { HideIndefinitelyToggle } from "~/renderer/components/HideIndefinitelyToggle/HideIndefinitelyToggle";
import { useBoundStore } from "~/renderer/store";

import type { SessionTableKind } from "../../Table.utils";

interface SessionHideIndefinitelyButtonProps {
  kind: SessionTableKind;
  cardName: string;
  hidden: boolean;
  hideIndefinitely: boolean;
}

const SessionHideIndefinitelyButton = ({
  kind,
  cardName,
  hidden,
  hideIndefinitely,
}: SessionHideIndefinitelyButtonProps) => {
  const toggle = useBoundStore((state) =>
    kind === "details"
      ? state.sessionDetails.toggleCardHiddenIndefinitely
      : undefined,
  );
  const disabled = useBoundStore(
    (state) =>
      kind === "current" ||
      state.sessionDetails.isLoading ||
      !state.sessionDetails.getSession()?.priceSnapshot,
  );
  const busy = useBoundStore(
    (state) =>
      kind === "details" && state.sessionDetails.isSavingCardVisibility,
  );
  const blockedReason = useBoundStore((state) =>
    state.currentSession.getHiddenCardEditBlockedReason(),
  );
  if (!hidden) return null;

  const tooltip = hideIndefinitely
    ? "Stop hiding this card in future sessions (keeps it hidden this session)"
    : "Hide this card indefinitely in future sessions";
  const handleToggle = () => void toggle?.(cardName);

  return (
    <HideIndefinitelyToggle
      pressed={hideIndefinitely}
      label={tooltip}
      tooltip={blockedReason ?? tooltip}
      disabled={disabled || busy || blockedReason !== null}
      busy={busy}
      onToggle={toggle ? handleToggle : undefined}
    />
  );
};

export default SessionHideIndefinitelyButton;
