import { vi } from "vitest";

// ─── Helper: creates an event listener mock that returns an unsubscribe fn ───

function mockListener() {
  return vi.fn().mockReturnValue(vi.fn());
}

// ─── window.electron mock factory ──────────────────────────────────────────
//
// Every invoke-style method is a vi.fn() that resolves to undefined by default.
// Every event-listener method (on*) returns a cleanup/unsubscribe function.
//
// Tests can override return values per-test:
//   mock.appSetup.getSetupState.mockResolvedValue({ ... });
//

export function createElectronMock() {
  return {
    platform: "win32" as NodeJS.Platform,
    selectFile: vi.fn().mockResolvedValue(undefined),

    clientLogReader: {
      runHistoricalContextBackfill: vi.fn().mockResolvedValue({
        status: "already-completed",
        enrichedEvents: 0,
      }),
    },

    communityUpload: {
      getDropContextConsent: vi
        .fn()
        .mockResolvedValue({ success: true, consent: null }),
      setDropContextConsent: vi
        .fn()
        .mockImplementation(async (enabled: boolean) => ({
          success: true,
          consent: enabled,
        })),
      getBackfillLeagues: vi.fn().mockResolvedValue({
        success: true,
        leagues: [],
      }),
      getDropContextUploadStatus: vi.fn().mockResolvedValue({
        success: true,
        status: { pendingEvents: 0, isUploading: false, revision: 0 },
      }),
      triggerBackfill: vi.fn().mockResolvedValue({ success: true }),
      onDropContextUploadStatusChanged: mockListener(),
    },

    gggAuth: {
      getAuthStatus: vi.fn().mockResolvedValue({
        authenticated: false,
        username: null,
        accountId: null,
      }),
      authenticate: vi.fn().mockResolvedValue({ success: false }),
      logout: vi.fn().mockResolvedValue({ success: true }),
      onAuthStatusChanged: mockListener(),
    },

    // ── App ────────────────────────────────────────────────────────────
    app: {
      restart: vi.fn().mockResolvedValue(undefined),
      quit: vi.fn().mockResolvedValue(undefined),
      minimizeToTray: vi.fn().mockResolvedValue(undefined),
      getVersion: vi.fn().mockResolvedValue("0.0.0-test"),
    },

    // ── App Performance Diagnostics ─────────────────────────────────
    appPerformance: {
      getState: vi.fn().mockResolvedValue({
        capture: null,
        isSampling: false,
        samples: [],
        routeMarkers: [],
      }),
      listCaptures: vi.fn().mockResolvedValue({
        captures: [],
        total: 0,
        page: 1,
        pageSize: 5,
        totalPages: 1,
      }),
      getCaptureState: vi.fn().mockResolvedValue({
        capture: null,
        isSampling: false,
        samples: [],
        routeMarkers: [],
      }),
      deleteCapture: vi
        .fn()
        .mockResolvedValue({ success: true, deleted: true }),
      deleteCaptures: vi
        .fn()
        .mockResolvedValue({ success: true, deletedCount: 0 }),
      startCapture: vi.fn().mockResolvedValue({
        capture: null,
        isSampling: false,
        samples: [],
        routeMarkers: [],
      }),
      stopCapture: vi.fn().mockResolvedValue({
        capture: null,
        isSampling: false,
        samples: [],
        routeMarkers: [],
      }),
      recordRendererMetrics: vi.fn().mockResolvedValue({ success: true }),
      recordRouteMarker: vi.fn().mockResolvedValue(null),
      applyRetentionCleanup: vi.fn().mockResolvedValue(0),
      exportReport: vi.fn().mockResolvedValue({ success: true }),
      onStateChanged: mockListener(),
      onSampleAdded: mockListener(),
      onRouteMarkerAdded: mockListener(),
    },

    // ── App Setup (wizard) ─────────────────────────────────────────────
    appSetup: {
      getSetupState: vi.fn().mockResolvedValue(null),
      isSetupComplete: vi.fn().mockResolvedValue(false),
      advanceStep: vi.fn().mockResolvedValue({ success: true }),
      goToStep: vi.fn().mockResolvedValue({ success: true }),
      validateCurrentStep: vi
        .fn()
        .mockResolvedValue({ isValid: true, errors: [] }),
      completeSetup: vi.fn().mockResolvedValue({ success: true }),
      resetSetup: vi.fn().mockResolvedValue(undefined),
      skipSetup: vi.fn().mockResolvedValue(undefined),
    },

    // ── Settings Store ─────────────────────────────────────────────────
    settings: {
      getAll: vi.fn().mockResolvedValue({}),
      get: vi.fn().mockResolvedValue(undefined),
      set: vi.fn().mockResolvedValue(undefined),
      getPoe1ClientPath: vi.fn().mockResolvedValue(null),
      setPoe1ClientPath: vi.fn().mockResolvedValue(undefined),
      getPoe2ClientPath: vi.fn().mockResolvedValue(null),
      setPoe2ClientPath: vi.fn().mockResolvedValue(undefined),
      getAppExitBehavior: vi.fn().mockResolvedValue("exit"),
      setAppExitBehavior: vi.fn().mockResolvedValue(undefined),
      getLaunchOnStartup: vi.fn().mockResolvedValue(false),
      setLaunchOnStartup: vi.fn().mockResolvedValue(undefined),
      getStartMinimized: vi.fn().mockResolvedValue(false),
      setStartMinimized: vi.fn().mockResolvedValue(undefined),
      getActiveGame: vi.fn().mockResolvedValue("poe1"),
      setActiveGame: vi.fn().mockResolvedValue(undefined),
      getInstalledGames: vi.fn().mockResolvedValue(["poe1"]),
      setInstalledGames: vi.fn().mockResolvedValue(undefined),
      getSelectedPoe1League: vi.fn().mockResolvedValue(""),
      setSelectedPoe1League: vi.fn().mockResolvedValue(undefined),
      getSelectedPoe2League: vi.fn().mockResolvedValue(""),
      setSelectedPoe2League: vi.fn().mockResolvedValue(undefined),
      scanCustomSounds: vi.fn().mockResolvedValue([]),
      getCustomSoundData: vi.fn().mockResolvedValue(null),
      openCustomSoundsFolder: vi
        .fn()
        .mockResolvedValue({ success: true, path: "" }),
      resetDatabase: vi.fn().mockResolvedValue({ success: true }),
    },

    // ── Current Session ────────────────────────────────────────────────
    session: {
      getCardRuleEditState: vi
        .fn()
        .mockResolvedValue({ isTransferring: false, isStopping: false }),
      onCardRuleEditStateChanged: mockListener(),
      setCatalogueCardHidden: vi.fn().mockResolvedValue({ success: true }),
      setFilteredCardsHidden: vi
        .fn()
        .mockResolvedValue({ success: true, count: 0 }),
      start: vi.fn().mockResolvedValue({ success: true }),
      stop: vi.fn().mockResolvedValue({ success: true }),
      isActive: vi.fn().mockResolvedValue(false),
      getCurrent: vi.fn().mockResolvedValue(null),
      getInfo: vi.fn().mockResolvedValue(null),
      onStateChanged: mockListener(),
      onDataUpdated: mockListener(),
      onDataInvalidated: mockListener(),
      onTimelineDelta: mockListener(),
      onCardDelta: mockListener(),
      onPricingUpdated: mockListener(),
      getTimeline: vi.fn().mockResolvedValue(null),
      updateCardPriceVisibility: vi.fn().mockResolvedValue({ success: true }),
      setCardHiddenIndefinitely: vi.fn().mockResolvedValue({ success: true }),
      exportCardFilterConfig: vi
        .fn()
        .mockResolvedValue({ success: true, count: 0, skipped: 0 }),
      importCardFilterConfig: vi
        .fn()
        .mockResolvedValue({ success: true, count: 0, skipped: 0 }),
      getCardPriceThreshold: vi.fn().mockResolvedValue(0),
      getStackedDeckPriceOverride: vi.fn().mockResolvedValue(null),
      setStackedDeckPriceOverride: vi.fn().mockResolvedValue({ success: true }),
      setCardPriceThreshold: vi.fn().mockResolvedValue({ success: true }),
      getAll: vi.fn().mockResolvedValue([]),
      getById: vi.fn().mockResolvedValue(null),
    },

    // ── Sessions (history) ─────────────────────────────────────────────
    sessions: {
      getAll: vi.fn().mockResolvedValue({
        sessions: [],
        total: 0,
        page: 1,
        pageSize: 10,
        totalPages: 0,
      }),
      getLeagues: vi.fn().mockResolvedValue([]),
      getById: vi.fn().mockResolvedValue(null),
      searchByCard: vi.fn().mockResolvedValue({
        sessions: [],
        total: 0,
        page: 1,
        pageSize: 10,
        totalPages: 0,
      }),
      getMostProfitable: vi.fn().mockResolvedValue(null),
      getLongestSession: vi.fn().mockResolvedValue(null),
      getMostDecksOpened: vi.fn().mockResolvedValue(null),
      getBiggestLetdown: vi.fn().mockResolvedValue(null),
      getTotalDecksOpened: vi.fn().mockResolvedValue(0),
      getLuckyBreak: vi.fn().mockResolvedValue(null),
      getSessionAverages: vi.fn().mockResolvedValue(null),
      getTotalNetProfit: vi.fn().mockResolvedValue(null),
      getTotalTimeSpent: vi.fn().mockResolvedValue(null),
      getWinRate: vi.fn().mockResolvedValue(null),
      getCardPoolBreakdown: vi.fn().mockResolvedValue({
        total: 0,
        bossOnly: 0,
        disabled: 0,
        droppable: 0,
      }),
      getStackedDeckCardCount: vi.fn().mockResolvedValue(0),
      getStackedDeckCardNames: vi.fn().mockResolvedValue([]),
      getUncollectedCardNames: vi.fn().mockResolvedValue([]),
      getChartData: vi.fn().mockResolvedValue([]),
      getSparklines: vi.fn().mockResolvedValue({}),
      getCardDropsForSessions: vi.fn().mockResolvedValue({}),
      getRichExportRows: vi.fn().mockResolvedValue([]),
      getSimpleExportRows: vi.fn().mockResolvedValue({}),
      getAllSessionIds: vi.fn().mockResolvedValue([]),
      deleteSessions: vi
        .fn()
        .mockResolvedValue({ success: true, deletedCount: 0 }),
    },

    // ── Snapshots (poe.ninja prices) ───────────────────────────────────
    snapshots: {
      getLatestSnapshot: vi.fn().mockResolvedValue(null),
      refreshPrices: vi.fn().mockResolvedValue({
        snapshotId: "",
        fetchedAt: "",
        refreshableAt: "",
      }),
      getRefreshStatus: vi.fn().mockResolvedValue({
        fetchedAt: null,
        refreshableAt: null,
      }),
      onSnapshotCreated: mockListener(),
      onSnapshotReused: mockListener(),
      onAutoRefreshStarted: mockListener(),
      onAutoRefreshStopped: mockListener(),
    },

    // ── Main Window ────────────────────────────────────────────────────
    mainWindow: {
      minimize: vi.fn().mockResolvedValue(undefined),
      maximize: vi.fn().mockResolvedValue(undefined),
      unmaximize: vi.fn().mockResolvedValue(undefined),
      isMaximized: vi.fn().mockResolvedValue(false),
      close: vi.fn().mockResolvedValue(undefined),
    },

    // ── Overlay ────────────────────────────────────────────────────────
    overlay: {
      show: vi.fn().mockResolvedValue(undefined),
      hide: vi.fn().mockResolvedValue(undefined),
      toggle: vi.fn().mockResolvedValue(undefined),
      isVisible: vi.fn().mockResolvedValue(false),
      setLocked: vi.fn().mockResolvedValue(undefined),
      setPosition: vi.fn().mockResolvedValue(undefined),
      setSize: vi.fn().mockResolvedValue(undefined),
      getBounds: vi.fn().mockResolvedValue(null),
      restoreDefaults: vi.fn().mockResolvedValue(undefined),
      getSessionData: vi.fn().mockResolvedValue({
        isActive: false,
        totalCount: 0,
        totalProfit: 0,
        chaosToDivineRatio: 0,
        cards: [],
        recentDrops: [],
      }),
      getActiveGame: vi.fn().mockResolvedValue("poe1"),
      onVisibilityChanged: mockListener(),
      onSettingsChanged: mockListener(),
    },

    // ── PoE Leagues ────────────────────────────────────────────────────
    poeLeagues: {
      fetchLeagues: vi.fn().mockResolvedValue([]),
      getAllLeagues: vi.fn().mockResolvedValue([]),
      getSelected: vi.fn().mockResolvedValue(null),
      setSelected: vi.fn().mockResolvedValue(undefined),
    },

    // ── PoE Process ────────────────────────────────────────────────────
    poeProcess: {
      getSnapshot: vi.fn().mockResolvedValue(null),
      onSnapshot: mockListener(),
    },

    // ── Data Store ─────────────────────────────────────────────────────
    dataStore: {
      getAllTime: vi.fn().mockResolvedValue(null),
      getLeague: vi.fn().mockResolvedValue(null),
      getLeagues: vi.fn().mockResolvedValue([]),
      getGlobal: vi.fn().mockResolvedValue(null),
    },

    // ── Divination Cards ───────────────────────────────────────────────
    divinationCards: {
      getViewMode: vi.fn().mockResolvedValue("grid"),
      setViewMode: vi.fn().mockResolvedValue(undefined),
      getPage: vi.fn().mockResolvedValue({
        cards: [],
        totalCards: 0,
        filteredCount: 0,
        hiddenCount: 0,
        context: { league: null, raritySource: "poe.ninja", filterId: null },
        currentPage: 1,
        totalPages: 0,
      }),
      getAll: vi.fn().mockResolvedValue([]),
      getById: vi.fn().mockResolvedValue(null),
      getByName: vi.fn().mockResolvedValue(null),
      searchByName: vi.fn().mockResolvedValue({ results: [], total: 0 }),
      getCount: vi.fn().mockResolvedValue(0),
      getStats: vi.fn().mockResolvedValue(null),
      updateRarity: vi.fn().mockResolvedValue({ success: true }),
    },

    // ── Analytics ──────────────────────────────────────────────────────
    analytics: {
      getMostCommonCards: vi.fn().mockResolvedValue([]),
      getHighestValueCards: vi.fn().mockResolvedValue([]),
      getCardPriceHistory: vi.fn().mockResolvedValue(null),
      getLeagueAnalytics: vi.fn().mockResolvedValue(null),
      compareSessions: vi.fn().mockResolvedValue(null),
      getOccurrenceRatios: vi.fn().mockResolvedValue(null),
    },

    // ── Diag Log ───────────────────────────────────────────────────────
    diagLog: {
      revealLogFile: vi.fn().mockResolvedValue({ success: true, path: "" }),
    },

    // ── CSV Export ─────────────────────────────────────────────────────
    csv: {
      exportAll: vi.fn().mockResolvedValue({ success: true }),
      exportIncremental: vi.fn().mockResolvedValue({ success: true }),
      exportSession: vi.fn().mockResolvedValue({ success: true }),
      getSnapshotMeta: vi.fn().mockResolvedValue({
        exists: false,
        exportedAt: null,
        totalCount: 0,
        newCardCount: 0,
        newTotalDrops: 0,
      }),
    },

    // ── Updater ────────────────────────────────────────────────────────
    updater: {
      checkForUpdates: vi.fn().mockResolvedValue(null),
      getUpdateInfo: vi.fn().mockResolvedValue(null),
      downloadUpdate: vi.fn().mockResolvedValue({ success: true }),
      installUpdate: vi.fn().mockResolvedValue({ success: true }),
      getRecentReleases: vi.fn().mockResolvedValue([]),
      getChangelog: vi.fn().mockResolvedValue({ success: true, releases: [] }),
      onUpdateAvailable: mockListener(),
      onDownloadProgress: mockListener(),
    },

    // ── Rarity Insights ────────────────────────────────────────────────
    rarityInsights: {
      scan: vi
        .fn()
        .mockResolvedValue({ filters: [], totalFilters: 0, errors: [] }),
      getAll: vi.fn().mockResolvedValue([]),
      get: vi.fn().mockResolvedValue(null),
      parse: vi.fn().mockResolvedValue({ cards: [], totalCards: 0 }),
      getFilterTheme: vi.fn().mockResolvedValue([]),
      select: vi.fn().mockResolvedValue(undefined),
      getSelected: vi.fn().mockResolvedValue(null),
      getRaritySource: vi.fn().mockResolvedValue("poe.ninja"),
      setRaritySource: vi.fn().mockResolvedValue(undefined),
      updateCardRarity: vi.fn().mockResolvedValue({ success: true }),
      applyRarities: vi
        .fn()
        .mockResolvedValue({ success: true, totalCards: 0, filterName: "" }),
      onFilterRaritiesApplied: mockListener(),
    },

    // ── Profit Forecast ────────────────────────────────────────────────
    profitForecast: {
      getData: vi.fn().mockResolvedValue({
        rows: [],
        totalWeight: 0,
        evPerDeck: 0,
        snapshotFetchedAt: null,
        chaosToDivineRatio: 0,
        stackedDeckChaosCost: 0,
        baseRate: 0,
        baseRateSource: "none",
      }),
      compute: vi.fn().mockResolvedValue({
        rowFields: {},
        totalCost: 0,
        pnlCurve: [],
        confidenceInterval: { estimated: 0, optimistic: 0 },
        batchPnL: {
          revenue: 0,
          cost: 0,
          netPnL: 0,
          confidence: { estimated: 0, optimistic: 0 },
        },
      }),
    },

    // ── Storage ────────────────────────────────────────────────────────
    storage: {
      getInfo: vi.fn().mockResolvedValue(null),
      getLeagueUsage: vi.fn().mockResolvedValue([]),
      deleteLeagueData: vi.fn().mockResolvedValue({ success: true }),
      checkDiskSpace: vi
        .fn()
        .mockResolvedValue({ isDiskLow: false, freeBytes: 0, totalBytes: 0 }),
      revealPaths: vi.fn().mockResolvedValue({ appDataPath: "" }),
    },

    // ── Card Details ───────────────────────────────────────────────────
    cardDetails: {
      getPersonalAnalytics: vi.fn().mockResolvedValue(null),
      getCommunityDropRate: vi.fn().mockResolvedValue(null),
      resolveCardBySlug: vi.fn().mockResolvedValue(null),
      openCardInMainWindow: vi.fn().mockResolvedValue(undefined),
      onNavigateToCard: mockListener(),
    },
  };
}

// ─── Type helper ───────────────────────────────────────────────────────────

export type ElectronMock = ReturnType<typeof createElectronMock>;

// ─── Install / reset helpers ───────────────────────────────────────────────

/**
 * Install a fresh `window.electron` mock and return it for assertions.
 * Call this in `beforeEach` to get a clean mock per test.
 */
export function installElectronMock(): ElectronMock {
  const mock = createElectronMock();
  (window as any).electron = mock;
  return mock;
}

/**
 * Remove `window.electron` — useful in `afterEach` cleanup.
 */
export function removeElectronMock(): void {
  delete (window as any).electron;
}
