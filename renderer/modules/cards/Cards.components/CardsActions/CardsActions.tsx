import { type ChangeEvent, useCallback, useMemo } from "react";
import { FiRefreshCw } from "react-icons/fi";

import {
  type RaritySourceGroup,
  type RaritySourceOption,
  RaritySourceSelect,
  Search,
} from "~/renderer/components";
import Tooltip from "~/renderer/components/Tooltip/Tooltip";
import { useRaritySourceChange } from "~/renderer/hooks/useRaritySourceChange/useRaritySourceChange";
import {
  useCardsSelector,
  useRarityInsights,
  useSettings,
} from "~/renderer/store";
import { encodeRaritySourceValue } from "~/renderer/utils";
import type { Rarity } from "~/types/data-stores";

import { CardsFilterMenu } from "../CardsFilterMenu/CardsFilterMenu";
import { CardsFilterStatus } from "../CardsFilterStatus/CardsFilterStatus";
import { CardsToggles } from "../CardsToggles/CardsToggles";
import { CardsViewSwitch } from "../CardsViewSwitch/CardsViewSwitch";

interface CardsActionsProps {
  onFilterChange?: () => void;
}

export const CardsActions = ({ onFilterChange }: CardsActionsProps) => {
  const searchQuery = useCardsSelector((cards) => cards.searchQuery);
  const rarityFilter = useCardsSelector((cards) => cards.rarityFilter);
  const setSearchQuery = useCardsSelector((cards) => cards.setSearchQuery);
  const setRarityFilter = useCardsSelector((cards) => cards.setRarityFilter);
  const loadCards = useCardsSelector((cards) => cards.loadCards);
  const { raritySource, selectedFilterId } = useSettings();
  const {
    isScanning,
    lastScannedAt,
    scanFilters,
    getLocalFilters,
    getOnlineFilters,
  } = useRarityInsights();
  const handleRaritySourceChange = useRaritySourceChange();

  const localFilters = getLocalFilters();
  const onlineFilters = getOnlineFilters();

  const handleDropdownChange = useCallback(
    async (value: string) => {
      await handleRaritySourceChange(value);
      await loadCards();
      onFilterChange?.();
    },
    [handleRaritySourceChange, loadCards, onFilterChange],
  );

  const dropdownValue = encodeRaritySourceValue(raritySource, selectedFilterId);

  const groups = useMemo<RaritySourceGroup[]>(() => {
    const result: RaritySourceGroup[] = [
      {
        label: "Dataset Driven",
        options: [
          {
            value: "poe.ninja",
            label: "poe.ninja",
            menuLabel: (
              <Tooltip
                className="border-b border-dotted border-b-current"
                content="Price based rarity from poe.ninja market data"
              >
                poe.ninja <sup>?</sup>
              </Tooltip>
            ),
          },
          {
            value: "prohibited-library",
            label: "Prohibited Library",
            menuLabel: (
              <Tooltip
                className="border-b border-dotted border-b-current"
                content="Weight based rarity from community-collected drop data"
              >
                Prohibited Library <sup>?</sup>
              </Tooltip>
            ),
          },
        ],
      },
    ];

    // Build filter options from discovered filters
    const filterOptions: RaritySourceOption[] = [
      ...onlineFilters.map((filter) => ({
        value: `filter:${filter.id}`,
        label: filter.name,
        outdated: filter.isOutdated,
      })),
      ...localFilters.map((filter) => ({
        value: `filter:${filter.id}`,
        label: filter.name,
        outdated: filter.isOutdated,
      })),
    ];

    // Always show the Loot Filters group — with a scan action when
    // filters haven't been scanned yet or need to be rescanned.
    const needsScan = !lastScannedAt && !isScanning;
    result.push({
      label: "Loot Filters",
      options: filterOptions,
      action: needsScan
        ? {
            label: "Scan for filters",
            onClick: scanFilters,
            icon: <FiRefreshCw className="w-3 h-3" />,
          }
        : isScanning
          ? {
              label: "Scanning...",
              onClick: () => {},
              loading: true,
              loadingLabel: "Scanning...",
            }
          : filterOptions.length === 0
            ? {
                label: "Rescan filters",
                onClick: scanFilters,
                icon: <FiRefreshCw className="w-3 h-3" />,
              }
            : undefined,
    });

    return result;
  }, [onlineFilters, localFilters, lastScannedAt, isScanning, scanFilters]);

  const handleRarityFilterChange = (event: ChangeEvent<HTMLSelectElement>) => {
    setRarityFilter(
      event.target.value === "all"
        ? "all"
        : (parseInt(event.target.value, 10) as Rarity),
    );
    onFilterChange?.();
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {/* Rarity Source */}
        <div className="flex items-center gap-1">
          <RaritySourceSelect
            value={dropdownValue}
            onChange={handleDropdownChange}
            groups={groups}
            width="w-50"
          />
        </div>

        {/* Search */}
        <Search
          size="sm"
          placeholder="Search cards..."
          className="flex-1 w-37.5"
          value={searchQuery}
          onChange={setSearchQuery}
        />

        {/* Rarity Filter */}
        <select
          className="select select-sm select-bordered w-37.5"
          value={rarityFilter}
          aria-label="Card rarity"
          onChange={handleRarityFilterChange}
        >
          <option value="all">All Rarities</option>
          <option value="1">Extremely Rare</option>
          <option value="2">Rare</option>
          <option value="3">Less Common</option>
          <option value="4">Common</option>
        </select>
        <CardsViewSwitch />
        <CardsFilterMenu />
      </div>

      <CardsToggles onFilterChange={onFilterChange} />
      <CardsFilterStatus />
    </div>
  );
};
