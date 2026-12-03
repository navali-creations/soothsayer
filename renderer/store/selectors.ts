import { useShallow } from "zustand/react/shallow";

import { useBoundStore } from "./store";
import type { BoundStore } from "./store.types";

// ── Generic slice selector ───────────────────────────────────────────────────

/**
 * Select a single top-level slice from the store with shallow equality.
 * Components using this will only re-render when the selected slice actually
 * changes, instead of on every store mutation.
 *
 * @example
 * ```ts
 * const { overlay } = useBoundStore(); // ❌ subscribes to EVERYTHING
 * const overlay = useSlice("overlay"); // ✅ re-renders only when `overlay` changes
 * ```
 */
export function useSlice<K extends keyof BoundStore>(key: K): BoundStore[K] {
  return useBoundStore(useShallow((state) => state[key]));
}

// ── Per-slice convenience hooks ──────────────────────────────────────────────

/** Select the `settings` slice. */
export const useSettings = () => useSlice("settings");

/** Select a focused value from the `settings` slice. */
export const useSettingsSelector = <T>(
  selector: (settings: BoundStore["settings"]) => T,
) => useBoundStore((state) => selector(state.settings));

/** Select a focused object from the `settings` slice with shallow equality. */
export const useSettingsShallow = <T>(
  selector: (settings: BoundStore["settings"]) => T,
) => useBoundStore(useShallow((state) => selector(state.settings)));

/** Select the `appPerformance` slice. */
export const useAppPerformance = () => useSlice("appPerformance");

/** Select a focused value from the `appPerformance` slice. */
export const useAppPerformanceSelector = <T>(
  selector: (appPerformance: BoundStore["appPerformance"]) => T,
) => useBoundStore((state) => selector(state.appPerformance));

/** Select a focused object from the `appPerformance` slice with shallow equality. */
export const useAppPerformanceShallow = <T>(
  selector: (appPerformance: BoundStore["appPerformance"]) => T,
) => useBoundStore(useShallow((state) => selector(state.appPerformance)));

/** Select the `storage` slice. */
export const useStorage = () => useSlice("storage");

/** Select the `setup` slice. */
export const useSetup = () => useSlice("setup");

/** Select the `currentSession` slice. */
export const useCurrentSession = () => useSlice("currentSession");
export const useCurrentSessionSelector = <T>(
  selector: (session: BoundStore["currentSession"]) => T,
) => useBoundStore((state) => selector(state.currentSession));
export const useRarityInsightsSelector = <T>(
  selector: (rarity: BoundStore["rarityInsights"]) => T,
) => useBoundStore((state) => selector(state.rarityInsights));

/** Select the `sessions` slice. */
export const useSessions = () => useSlice("sessions");

/** Select the `sessionDetails` slice. */
export const useSessionDetails = () => useSlice("sessionDetails");

/** Select the `cardDetails` slice. */
export const useCardDetails = () => useSlice("cardDetails");

export const useCommunityDropRate = () =>
  useBoundStore((state) => state.cardDetails.communityDropRate);

export const useIsLoadingCommunityDropRate = () =>
  useBoundStore((state) => state.cardDetails.isLoadingCommunityDropRate);

/** Select the `appMenu` slice. */
export const useAppMenu = () => useSlice("appMenu");

/** Select the `banners` slice. */
export const useBanners = () => useSlice("banners");

/** Select a focused object from the `banners` slice with shallow equality. */
export const useBannersShallow = <T>(
  selector: (banners: BoundStore["banners"]) => T,
) => useBoundStore(useShallow((state) => selector(state.banners)));

/** Select the `gameInfo` slice. */
export const useGameInfo = () => useSlice("gameInfo");

/** Select the `leagues` slice. */
export const useLeagues = () => useSlice("leagues");

/** Select the `overlay` slice. */
export const useOverlay = () => useSlice("overlay");

/** Select the `changelog` slice. */
export const useChangelog = () => useSlice("changelog");

export const useCardsSelector = <T>(
  selector: (cards: BoundStore["cards"]) => T,
) => useBoundStore((state) => selector(state.cards));

/** Select the `poeNinja` slice. */
export const usePoeNinja = () => useSlice("poeNinja");

/** Select the `statistics` slice. */
export const useStatistics = () => useSlice("statistics");

/** Select the `onboarding` slice. */
export const useOnboarding = () => useSlice("onboarding");

/**
 * `useOnboarding()` is valid, but it subscribes to the whole onboarding slice.
 * These narrower hooks are used where a component only needs a subset of state
 * or just the actions, to avoid re-rendering on unrelated onboarding changes.
 */
export const useOnboardingState = () =>
  useBoundStore(
    useShallow((state) => ({
      dismissedBeacons: state.onboarding.dismissedBeacons,
      isLoading: state.onboarding.isLoading,
      error: state.onboarding.error,
      beaconHostRefreshKey: state.onboarding.beaconHostRefreshKey,
    })),
  );

export const useOnboardingActions = () =>
  useBoundStore(
    useShallow((state) => ({
      hydrate: state.onboarding.hydrate,
      isDismissed: state.onboarding.isDismissed,
      dismiss: state.onboarding.dismiss,
      dismissAll: state.onboarding.dismissAll,
      reset: state.onboarding.reset,
      resetOne: state.onboarding.resetOne,
      resetAll: state.onboarding.resetAll,
      refreshBeaconHost: state.onboarding.refreshBeaconHost,
      getAllBeaconStates: state.onboarding.getAllBeaconStates,
    })),
  );

/** Select the `updater` slice. */
export const useUpdater = () => useSlice("updater");

/** Select the `profitForecast` slice. */
export const useProfitForecast = () => useSlice("profitForecast");

/** Select the `rarityInsights` slice. */
export const useRarityInsights = () => useSlice("rarityInsights");

/** Select the `rarityInsightsComparison` slice. */
export const useRarityInsightsComparison = () =>
  useSlice("rarityInsightsComparison");

/** Select the `communityUpload` slice. */
export const useCommunityUpload = () => useSlice("communityUpload");

/** Select a focused object from `communityUpload` with shallow equality. */
export const useCommunityUploadShallow = <T>(
  selector: (communityUpload: BoundStore["communityUpload"]) => T,
) => useBoundStore(useShallow((state) => selector(state.communityUpload)));

// ── Root actions ─────────────────────────────────────────────────────────────

/**
 * Select the root-level actions (`hydrate`, `startListeners`, `reset`).
 * These are stable functions so shallow comparison keeps re-renders minimal.
 */
export const useRootActions = () =>
  useBoundStore(
    useShallow((state) => ({
      hydrate: state.hydrate,
      startListeners: state.startListeners,
      reset: state.reset,
    })),
  );
