import { vi } from "vitest";

/**
 * Creates the mock factory object for `vi.mock("~/renderer/store", ...)`.
 *
 * Because `vi.mock()` is hoisted above imports by Vitest, each test file must
 * still call `vi.mock()` itself. However, instead of duplicating the ~30-line
 * factory inline, tests can delegate to this function:
 *
 * ```ts
 * import { createStoreMock } from "~/renderer/__test-setup__/store-mock";
 *
 * const { useBoundStore, ...storeMock } = vi.hoisted(() => createStoreMock());
 *
 * vi.mock("~/renderer/store", () => storeMock);
 * ```
 *
 * `useBoundStore` is a `vi.fn()` that tests can configure per-test via
 * `vi.mocked(useBoundStore).mockReturnValue({ ... })`.
 */
export function createStoreMock() {
  const useBoundStore = vi.fn();
  const createBannersMock = () => ({
    dismissedIds: new Set<string>(),
    loadStatus: "ready",
    loadDismissed: vi.fn(),
    dismiss: vi.fn(),
    markDismissed: vi.fn(),
    ...useBoundStore().banners,
  });
  const createCommunityUploadMock = () => ({
    dropContextConsent: null,
    dropContextConsentLoaded: true,
    isSavingDropContextConsent: false,
    dropContextConsentError: null,
    fetchDropContextConsent: vi.fn(),
    setDropContextConsent: vi.fn(),
    backfillLeagues: [],
    isBackfilling: false,
    backfillError: null,
    dropContextUploadStatus: {
      pendingEvents: 0,
      isUploading: false,
      revision: 0,
    },
    checkBackfill: vi.fn(),
    triggerBackfill: vi.fn(),
    dismissBackfillBanner: vi.fn(),
    ...useBoundStore().communityUpload,
  });

  const storeMock = {
    useBoundStore,
    useAppPerformance: () => useBoundStore().appPerformance,
    useAppPerformanceSelector: (selector: any) =>
      selector(useBoundStore().appPerformance),
    useAppPerformanceShallow: (selector: any) =>
      selector(useBoundStore().appPerformance),
    useCurrentSession: () => useBoundStore().currentSession,
    useCurrentSessionSelector: (selector: any) =>
      selector(useBoundStore().currentSession),
    useRarityInsightsSelector: (selector: any) =>
      selector(useBoundStore().rarityInsights),
    useSettings: () => useBoundStore().settings,
    useSettingsSelector: (selector: any) => selector(useBoundStore().settings),
    useSettingsShallow: (selector: any) => selector(useBoundStore().settings),
    usePoeNinja: () => useBoundStore().poeNinja,
    useSessionDetails: () => useBoundStore().sessionDetails,
    useOverlay: () => useBoundStore().overlay,
    useAppMenu: () => useBoundStore().appMenu,
    useSetup: () => useBoundStore().setup,
    useStorage: () => useBoundStore().storage,
    useGameInfo: () => useBoundStore().gameInfo,
    useLeagues: () => useBoundStore().leagues,
    useCardDetails: () => useBoundStore().cardDetails,
    useCardsSelector: (selector: any) => selector(useBoundStore().cards),
    useSessions: () => useBoundStore().sessions,
    useChangelog: () => useBoundStore().changelog,
    useStatistics: () => useBoundStore().statistics,
    useOnboarding: () => useBoundStore().onboarding,
    useOnboardingState: () => {
      const onboarding = useBoundStore().onboarding;
      return {
        dismissedBeacons: onboarding.dismissedBeacons,
        isLoading: onboarding.isLoading,
        error: onboarding.error,
        beaconHostRefreshKey: onboarding.beaconHostRefreshKey,
      };
    },
    useOnboardingActions: () => {
      const onboarding = useBoundStore().onboarding;
      return {
        hydrate: onboarding.hydrate,
        isDismissed: onboarding.isDismissed,
        dismiss: onboarding.dismiss,
        dismissAll: onboarding.dismissAll,
        reset: onboarding.reset,
        resetOne: onboarding.resetOne,
        resetAll: onboarding.resetAll,
        refreshBeaconHost: onboarding.refreshBeaconHost,
        getAllBeaconStates: onboarding.getAllBeaconStates,
      };
    },
    useUpdater: () => useBoundStore().updater,
    useProfitForecast: () => useBoundStore().profitForecast,
    useRarityInsights: () => useBoundStore().rarityInsights,
    useRarityInsightsComparison: () => useBoundStore().rarityInsightsComparison,
    useBanners: createBannersMock,
    useBannersShallow: (selector: any) => selector(createBannersMock()),
    useCommunityUpload: createCommunityUploadMock,
    useCommunityUploadShallow: (selector: any) =>
      selector(createCommunityUploadMock()),
    useRootActions: () => {
      const s = useBoundStore();
      return {
        hydrate: s.hydrate,
        startListeners: s.startListeners,
        reset: s.reset,
      };
    },
    useSlice: (key: string) => useBoundStore()?.[key],
  };

  return storeMock;
}
