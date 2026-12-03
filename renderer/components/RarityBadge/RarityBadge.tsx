import {
  type FilterTheme,
  getRarityStyles,
  RARITY_LABELS,
} from "~/renderer/utils";
import type { Rarity } from "~/types/data-stores";

const RarityBadge = ({
  rarity,
  filterTheme,
}: {
  rarity: Rarity;
  filterTheme?: FilterTheme | null;
}) => {
  const styles = getRarityStyles(rarity, undefined, filterTheme);
  return (
    <span
      className="badge badge-sm whitespace-nowrap"
      style={{
        backgroundColor: styles.badgeBg,
        color: styles.badgeText,
        borderColor: styles.badgeBorder,
        borderWidth: "1px",
        borderStyle: "solid",
      }}
    >
      {RARITY_LABELS[rarity]}
    </span>
  );
};

export default RarityBadge;
