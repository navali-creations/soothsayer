import clsx from "clsx";
import { MdLocationDisabled } from "react-icons/md";

import Tooltip from "~/renderer/components/Tooltip/Tooltip";

interface HideIndefinitelyToggleProps {
  pressed: boolean | "mixed";
  label: string;
  tooltip: string;
  disabled: boolean;
  busy?: boolean;
  onToggle?: () => void;
}

export const HideIndefinitelyToggle = ({
  pressed,
  label,
  tooltip,
  disabled,
  busy = false,
  onToggle,
}: HideIndefinitelyToggleProps) => (
  <Tooltip content={tooltip} describeChild className="flex">
    <button
      type="button"
      className="btn btn-ghost btn-xs btn-square"
      aria-label={label}
      aria-pressed={pressed}
      aria-busy={busy}
      disabled={disabled}
      onClick={onToggle}
    >
      <MdLocationDisabled
        aria-hidden="true"
        className={clsx("size-4 shrink-0", {
          "text-orange-400": pressed !== false,
          "text-base-content/40": pressed === false,
        })}
      />
    </button>
  </Tooltip>
);
