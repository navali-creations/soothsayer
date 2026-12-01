import { MdLocationDisabled } from "react-icons/md";

import Tooltip from "~/renderer/components/Tooltip/Tooltip";

const SessionHideIndefinitelyHeader = () => (
  <Tooltip
    as="div"
    content="Keep hidden cards excluded from totals in future sessions"
    className="inline-flex size-6 items-center justify-center"
  >
    <MdLocationDisabled
      role="img"
      aria-label="Hide indefinitely"
      className="size-4 shrink-0 opacity-50"
    />
  </Tooltip>
);

export default SessionHideIndefinitelyHeader;
