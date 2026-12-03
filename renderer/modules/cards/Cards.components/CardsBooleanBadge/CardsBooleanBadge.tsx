import clsx from "clsx";

import Badge from "~/renderer/components/Badge/Badge";

export const CardsBooleanBadge = ({ value }: { value: boolean }) => (
  <Badge
    soft
    variant={value ? "success" : "error"}
    className={clsx({
      "text-green-400 bg-green-400/10 border-green-400/20": value,
      "text-red-400 bg-red-400/10 border-red-400/20": !value,
    })}
  >
    {value ? "True" : "False"}
  </Badge>
);
