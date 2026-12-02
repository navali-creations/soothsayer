import { MdLocationDisabled } from "react-icons/md";

import Tooltip from "~/renderer/components/Tooltip/Tooltip";

interface CardHiddenIndicatorProps {
  hidden: boolean;
}

export const CardHiddenIndicator = ({ hidden }: CardHiddenIndicatorProps) => {
  if (!hidden) return null;

  return (
    <Tooltip
      as="div"
      className="bg-base-300 rounded-full p-3"
      content="Hidden indefinitely"
    >
      <MdLocationDisabled
        className="w-8 h-8 text-orange-400"
        role="img"
        aria-label="Hidden indefinitely"
      />
    </Tooltip>
  );
};
