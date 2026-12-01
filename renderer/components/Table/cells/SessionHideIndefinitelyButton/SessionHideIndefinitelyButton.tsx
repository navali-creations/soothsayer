import clsx from "clsx";
import { MdLocationDisabled } from "react-icons/md";

import Tooltip from "~/renderer/components/Tooltip/Tooltip";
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
    kind === "current"
      ? state.currentSession.toggleCardHiddenIndefinitely
      : state.sessionDetails.toggleCardHiddenIndefinitely,
  );
  const disabled = useBoundStore((state) => {
    const session =
      kind === "current" ? state.currentSession : state.sessionDetails;
    return (
      session.isLoading ||
      (kind === "current"
        ? state.currentSession.getIsSavingCardVisibility()
        : state.sessionDetails.isSavingCardVisibility) ||
      !session.getSession()?.priceSnapshot
    );
  });
  if (!hidden) return null;

  const tooltip = hideIndefinitely
    ? "Stop hiding this card in future sessions (keeps it hidden this session)"
    : "Hide this card indefinitely in future sessions";
  const handleToggle = () => void toggle(cardName);

  return (
    <Tooltip as="div" content={tooltip} describeChild>
      <button
        type="button"
        aria-label={tooltip}
        aria-pressed={hideIndefinitely}
        className="btn btn-ghost btn-xs btn-square"
        disabled={disabled}
        onClick={handleToggle}
      >
        <MdLocationDisabled
          className={clsx("size-4 shrink-0", {
            "text-orange-400": hideIndefinitely,
            "text-base-content/40": !hideIndefinitely,
          })}
        />
      </button>
    </Tooltip>
  );
};

export default SessionHideIndefinitelyButton;
