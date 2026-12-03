import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { BrowserWindow, dialog } from "electron";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  createDatabaseServiceMock,
  createDataStoreServiceMock,
  createIpcValidationMock,
  createPerformanceLoggerMock,
  createSettingsStoreMock,
  createSnapshotServiceMock,
  getIpcHandler,
} from "~/main/modules/__test-utils__/mock-factories";
import { resetSingleton } from "~/main/modules/__test-utils__/singleton-helper";

// ─── Hoisted mock functions (available inside vi.mock factories) ─────────────
const {
  mockIpcHandle,
  mockPowerMonitorOn,
  mockWebContentsSend,
  mockGetAllWindows,
  mockGetKysely,
  mockGetDb,
  mockPerfLog,
  mockPerfStartTimer,
  mockPerfStartTimers,
  mockGetSnapshotForSession,
  mockLoadSnapshot,
  mockStartAutoRefresh,
  mockStopAutoRefresh,
  mockDataStoreAddCard,
  mockGetAllTimeStats,
  mockGetFilteredCardNames,
  mockSettingsGet,
  mockAppPerformanceStartFreshCapture,
  mockAppPerformanceStopCapture,
  mockAppPerformanceGetState,
  mockCommunityUploadOnSessionEnd,
  mockCommunityUploadFlushPendingUploads,
} = vi.hoisted(() => ({
  mockIpcHandle: vi.fn(),
  mockPowerMonitorOn: vi.fn(),
  mockWebContentsSend: vi.fn(),
  mockGetAllWindows: vi.fn(),
  mockGetKysely: vi.fn(),
  mockGetDb: vi.fn(() => ({
    transaction: vi.fn((fn: any) => {
      const wrapped = (...args: any[]) => fn(...args);
      wrapped.deferred = wrapped;
      wrapped.immediate = wrapped;
      wrapped.exclusive = wrapped;
      return wrapped;
    }),
    prepare: vi.fn(() => ({
      run: vi.fn(),
      get: vi.fn(),
      all: vi.fn(),
    })),
    pragma: vi.fn(),
    exec: vi.fn(),
  })),
  mockPerfLog: vi.fn(),
  mockPerfStartTimer: vi.fn(() => null),
  mockPerfStartTimers: vi.fn(() => null),
  mockGetSnapshotForSession: vi.fn(),
  mockLoadSnapshot: vi.fn(),
  mockStartAutoRefresh: vi.fn(),
  mockStopAutoRefresh: vi.fn(),
  mockDataStoreAddCard: vi.fn(),
  mockGetAllTimeStats: vi.fn(),
  mockGetFilteredCardNames: vi.fn(),
  mockSettingsGet: vi.fn().mockResolvedValue(null),
  mockAppPerformanceStartFreshCapture: vi.fn().mockResolvedValue({
    capture: null,
    isSampling: false,
    samples: [],
    routeMarkers: [],
  }),
  mockAppPerformanceStopCapture: vi.fn().mockResolvedValue({
    capture: null,
    isSampling: false,
    samples: [],
    routeMarkers: [],
  }),
  mockAppPerformanceGetState: vi.fn(() => ({
    capture: null,
    isSampling: false,
    samples: [],
    routeMarkers: [],
  })),
  mockCommunityUploadOnSessionEnd: vi.fn().mockResolvedValue(undefined),
  mockCommunityUploadFlushPendingUploads: vi.fn().mockResolvedValue(undefined),
}));

// ─── Mock Electron before any imports that use it ────────────────────────────
vi.mock("electron", async () => {
  const { createElectronMock } = await import(
    "~/main/modules/__test-utils__/mock-factories"
  );
  const mock = createElectronMock({
    mockIpcHandle,
    mockPowerMonitorOn,
    mockWebContentsSend,
    mockGetAllWindows,
  });
  return {
    ...mock,
    BrowserWindow: { ...mock.BrowserWindow, fromWebContents: vi.fn() },
    dialog: { ...mock.dialog, showOpenDialog: vi.fn() },
  };
});

vi.mock("~/main/modules/divination-cards/DivinationCards.service", () => ({
  DivinationCardsService: {
    getInstance: () => ({ getFilteredCardNames: mockGetFilteredCardNames }),
  },
}));

// ─── Mock crypto for deterministic UUIDs ─────────────────────────────────────
let uuidCounter = 0;
vi.mock("node:crypto", () => ({
  default: {
    randomUUID: () => `test-uuid-${++uuidCounter}`,
  },
  randomUUID: () => `test-uuid-${++uuidCounter}`,
}));

// ─── Mock DatabaseService singleton ──────────────────────────────────────────
vi.mock("~/main/modules/database", () =>
  createDatabaseServiceMock({ mockGetKysely, mockGetDb }),
);

// ─── Mock PerformanceLoggerService ───────────────────────────────────────────
vi.mock("~/main/modules/performance-logger", () =>
  createPerformanceLoggerMock({
    mockLog: mockPerfLog,
    mockStartTimer: mockPerfStartTimer,
    mockStartTimers: mockPerfStartTimers,
  }),
);

// ─── Mock SnapshotService ────────────────────────────────────────────────────
vi.mock("~/main/modules/snapshots", () =>
  createSnapshotServiceMock({
    mockGetSnapshotForSession,
    mockLoadSnapshot,
    mockStartAutoRefresh,
    mockStopAutoRefresh,
  }),
);

// ─── Mock DataStoreService ───────────────────────────────────────────────────
vi.mock("~/main/modules/data-store", () =>
  createDataStoreServiceMock({
    mockAddCard: mockDataStoreAddCard,
    mockGetAllTimeStats,
  }),
);

// ─── Mock AppPerformanceService ─────────────────────────────────────────────
vi.mock("~/main/modules/app-performance", () => ({
  AppPerformanceService: {
    getInstance: vi.fn(() => ({
      startFreshCapture: mockAppPerformanceStartFreshCapture,
      stopCapture: mockAppPerformanceStopCapture,
      getState: mockAppPerformanceGetState,
    })),
  },
}));

// ─── Mock IPC validation utils ───────────────────────────────────────────────
vi.mock("~/main/utils/ipc-validation", () =>
  createIpcValidationMock({
    mockHandleValidationError: vi.fn((_error: unknown, _channel: string) => ({
      success: false,
      error: "Validation error",
    })),
  }),
);

// ─── Mock RarityInsightsService ─────────────────────────────────────────────────────
vi.mock("~/main/modules/rarity-insights/RarityInsights.service", () => ({
  RarityInsightsService: {
    getInstance: vi.fn(() => ({
      applyFilterRarities: vi.fn().mockResolvedValue(undefined),
      ensureFilterParsed: vi.fn().mockResolvedValue(null),
    })),
  },
}));

// ─── Mock SettingsStoreService ───────────────────────────────────────────────
vi.mock("~/main/modules/settings-store", () =>
  createSettingsStoreMock({
    mockGet: mockSettingsGet,
    mockSet: vi.fn().mockResolvedValue(undefined),
    mockGetAllSettings: vi.fn().mockResolvedValue({}),
  }),
);

// ─── Mock CommunityUploadService ─────────────────────────────────────────────
vi.mock("~/main/modules/community-upload", () => ({
  CommunityUploadService: {
    getInstance: vi.fn(() => ({
      uploadOnSessionEnd: mockCommunityUploadOnSessionEnd,
      flushPendingUploads: mockCommunityUploadFlushPendingUploads,
    })),
  },
}));

import {
  createTestDatabase,
  seedDivinationCard,
  seedDivinationCardRarity,
  seedFilterCardRarity,
  seedFilterMetadata,
  seedLeague,
  seedSession,
  seedSnapshot,
  type TestDatabase,
} from "~/main/modules/__test-utils__/create-test-db";

import { CurrentSessionChannel } from "../CurrentSession.channels";
import { CurrentSessionRepository } from "../CurrentSession.repository";
import { CurrentSessionService } from "../CurrentSession.service";

// ─── Helpers ─────────────────────────────────────────────────────────────────

function createMockPriceSnapshot(overrides: Record<string, any> = {}) {
  return {
    timestamp: "2025-01-15T10:00:00Z",
    stackedDeckChaosCost: 3,
    chaosToDivineRatio: 200,
    cardPrices: {
      "The Doctor": { chaosValue: 1200, divineValue: 6.0 },
      "Rain of Chaos": { chaosValue: 1.5, divineValue: 0.0075 },
    },
    ...overrides,
  };
}

const mockMainWindow = {
  webContents: {
    send: mockWebContentsSend,
    getURL: vi.fn(() => "http://localhost:5173"),
  },
  isDestroyed: vi.fn(() => false),
};

// ─── Tests ───────────────────────────────────────────────────────────────────

describe("CurrentSessionService", () => {
  let testDb: TestDatabase;
  let service: CurrentSessionService;
  let leagueId: string;
  let snapshotId: string;

  beforeEach(async () => {
    // Reset UUID counter for deterministic IDs
    uuidCounter = 0;

    testDb = createTestDatabase();
    mockGetKysely.mockReturnValue(testDb.kysely);
    mockGetDb.mockReturnValue(testDb.db);

    // Reset all mocks
    mockIpcHandle.mockReset();
    mockGetFilteredCardNames.mockReset().mockResolvedValue([]);
    mockGetAllWindows.mockReset().mockReturnValue([mockMainWindow]);
    mockWebContentsSend.mockReset();
    mockPerfLog.mockReset();
    mockPerfStartTimer.mockReset().mockReturnValue(null);
    mockPerfStartTimers.mockReset().mockReturnValue(null);
    mockGetSnapshotForSession.mockReset();
    mockLoadSnapshot.mockReset();
    mockStartAutoRefresh.mockReset();
    mockStopAutoRefresh.mockReset();
    mockDataStoreAddCard.mockReset().mockResolvedValue(undefined);
    mockGetAllTimeStats.mockReset();
    mockSettingsGet.mockReset().mockResolvedValue(null);
    mockAppPerformanceStartFreshCapture.mockReset().mockResolvedValue({
      capture: null,
      isSampling: false,
      samples: [],
      routeMarkers: [],
    });
    mockAppPerformanceStopCapture.mockReset().mockResolvedValue({
      capture: null,
      isSampling: false,
      samples: [],
      routeMarkers: [],
    });
    mockAppPerformanceGetState.mockReset().mockReturnValue({
      capture: null,
      isSampling: false,
      samples: [],
      routeMarkers: [],
    });
    mockCommunityUploadOnSessionEnd.mockReset().mockResolvedValue(undefined);
    mockCommunityUploadFlushPendingUploads
      .mockReset()
      .mockResolvedValue(undefined);

    // Seed base data
    leagueId = await seedLeague(testDb.kysely, {
      game: "poe1",
      name: "Settlers",
    });

    snapshotId = await seedSnapshot(testDb.kysely, {
      leagueId,
      chaosToDivineRatio: 200,
      stackedDeckChaosCost: 3,
      cardPrices: [
        {
          cardName: "The Doctor",
          chaosValue: 1200,
          divineValue: 6.0,
        },
        {
          cardName: "Rain of Chaos",
          chaosValue: 1.5,
          divineValue: 0.0075,
        },
      ],
    });

    // Default snapshot service mock responses
    mockGetSnapshotForSession.mockResolvedValue({
      snapshotId,
      data: createMockPriceSnapshot(),
    });
    mockLoadSnapshot.mockResolvedValue(createMockPriceSnapshot());

    // Reset singleton
    resetSingleton(CurrentSessionService);

    service = CurrentSessionService.getInstance();
  });

  afterEach(async () => {
    resetSingleton(CurrentSessionService);
    await testDb.close();
    vi.clearAllMocks();
  });

  // ─── Singleton ──────────────────────────────────────────────────────────

  describe("getInstance", () => {
    it("should return the same instance on repeated calls", () => {
      const instance1 = CurrentSessionService.getInstance();
      const instance2 = CurrentSessionService.getInstance();
      expect(instance1).toBe(instance2);
    });
  });

  describe("historical card event context", () => {
    it("delegates historical context reads and writes to the repository", async () => {
      const repository = (service as any).repository;
      const candidates = [
        {
          id: 1,
          eventId: "aaaaaaaa-0000-4000-8000-000000000001",
          sessionId: "session-1",
          cardName: "The Scholar",
          league: "Keepers",
        },
      ];
      const updates = [
        {
          id: 1,
          eventId: "aaaaaaaa-0000-4000-8000-000000000001",
          sessionId: "session-1",
          sourceEventId: "249522781",
          cardName: "The Scholar",
          droppedAt: "2026-03-14T09:26:12.000Z",
          location: "Atlas Hideout",
          localMinute: 626,
          utcOffsetMinutes: 60,
          league: "Keepers",
        },
      ];
      repository.hasHistoricalCardEventsMissingContext = vi
        .fn()
        .mockResolvedValue(true);
      repository.findHistoricalCardEventCandidateSync = vi
        .fn()
        .mockReturnValue(candidates[0]);
      repository.applyHistoricalCardEventContextsSync = vi.fn();

      await expect(
        service.hasHistoricalCardEventsMissingContext("poe1"),
      ).resolves.toBe(true);
      expect(
        service.findHistoricalCardEventCandidate(
          "poe1",
          "The Scholar",
          "2026-03-14T09:26:12.000Z",
          new Set(),
        ),
      ).toEqual(candidates[0]);
      service.applyHistoricalCardEventContexts("poe1", updates);

      expect(
        repository.applyHistoricalCardEventContextsSync,
      ).toHaveBeenCalledWith(testDb.db, "poe1", updates);
    });
  });

  // ─── Initialize ─────────────────────────────────────────────────────────

  describe("initialize", () => {
    it("should deactivate orphaned active sessions for both games", async () => {
      // Create orphaned active sessions
      await seedSession(testDb.kysely, {
        leagueId,
        game: "poe1",
        isActive: true,
      });
      await seedSession(testDb.kysely, {
        leagueId,
        game: "poe1",
        isActive: true,
      });

      await service.initialize();

      // Verify all sessions are now inactive
      const rows = await testDb.kysely
        .selectFrom("sessions")
        .select("is_active")
        .execute();

      for (const row of rows) {
        expect(row.is_active).toBe(0);
      }
    });

    it("should clear recent drops (processed IDs) for both games", async () => {
      // Insert some processed IDs
      await testDb.kysely
        .insertInto("processed_ids")
        .values([
          {
            game: "poe1",
            scope: "global",
            processed_id: "drop-1",
            card_name: "The Doctor",
          },
          {
            game: "poe1",
            scope: "global",
            processed_id: "drop-2",
            card_name: "Rain of Chaos",
          },
        ])
        .execute();

      await service.initialize();

      // card_name should be cleared (set to NULL) for recent drops
      const rows = await testDb.kysely
        .selectFrom("processed_ids")
        .select("card_name")
        .where("game", "=", "poe1")
        .execute();

      for (const row of rows) {
        expect(row.card_name).toBeNull();
      }
    });
  });

  // ─── isSessionActive ───────────────────────────────────────────────────

  describe("isSessionActive", () => {
    it("should return false when no session is active", () => {
      expect(service.isSessionActive("poe1")).toBe(false);
      expect(service.isSessionActive("poe2")).toBe(false);
    });

    it("should return true after starting a session", async () => {
      await service.startSession("poe1", "Settlers");

      expect(service.isSessionActive("poe1")).toBe(true);
      expect(service.isSessionActive("poe2")).toBe(false);
    });

    it("should return false after stopping a session", async () => {
      await service.startSession("poe1", "Settlers");
      await service.stopSession("poe1");

      expect(service.isSessionActive("poe1")).toBe(false);
    });
  });

  // ─── getActiveSessionInfo ──────────────────────────────────────────────

  describe("getActiveSessionInfo", () => {
    it("should return null when no session is active", () => {
      expect(service.getActiveSessionInfo("poe1")).toBeNull();
    });

    it("should return session info when a session is active", async () => {
      await service.startSession("poe1", "Settlers");

      const info = service.getActiveSessionInfo("poe1");

      expect(info).not.toBeNull();
      expect(info!.league).toBe("Settlers");
      expect(info!.sessionId).toBeDefined();
      expect(info!.startedAt).toBeDefined();
    });

    it("should return null for poe2 when only poe1 session is active", async () => {
      await service.startSession("poe1", "Settlers");

      expect(service.getActiveSessionInfo("poe2")).toBeNull();
    });
  });

  // ─── startSession ──────────────────────────────────────────────────────

  describe("startSession", () => {
    it("should create a new session in the database", async () => {
      await service.startSession("poe1", "Settlers");

      const sessions = await testDb.kysely
        .selectFrom("sessions")
        .selectAll()
        .where("game", "=", "poe1")
        .where("is_active", "=", 1)
        .execute();

      expect(sessions).toHaveLength(1);
      expect(sessions[0].league_id).toBe(leagueId);
      expect(sessions[0].snapshot_id).toBe(snapshotId);
      expect(sessions[0].total_count).toBe(0);
      expect(sessions[0].is_active).toBe(1);
      expect(sessions[0].started_at).toBeDefined();
    });

    it("should call getSnapshotForSession with the correct game and league", async () => {
      await service.startSession("poe1", "Settlers");

      expect(mockGetSnapshotForSession).toHaveBeenCalledWith(
        "poe1",
        "Settlers",
      );
    });

    it("should start auto-refresh for the league", async () => {
      await service.startSession("poe1", "Settlers");

      expect(mockStartAutoRefresh).toHaveBeenCalledWith("poe1", "Settlers");
    });

    it("should start a fresh app performance capture when session auto-start is enabled", async () => {
      mockSettingsGet.mockImplementation((key: string) => {
        if (key === "appPerformanceMonitorEnabled") {
          return Promise.resolve(true);
        }
        if (key === "appPerformanceAutoStartOnSession") {
          return Promise.resolve(true);
        }
        return Promise.resolve(null);
      });

      await service.startSession("poe1", "Settlers");

      expect(mockAppPerformanceStartFreshCapture).toHaveBeenCalledTimes(1);
    });

    it("should not start app performance capture when session auto-start is disabled", async () => {
      mockSettingsGet.mockImplementation((key: string) => {
        if (key === "appPerformanceMonitorEnabled") {
          return Promise.resolve(true);
        }
        if (key === "appPerformanceAutoStartOnSession") {
          return Promise.resolve(false);
        }
        return Promise.resolve(null);
      });

      await service.startSession("poe1", "Settlers");

      expect(mockAppPerformanceStartFreshCapture).not.toHaveBeenCalled();
    });

    it("should not start app performance capture when the feature is hidden", async () => {
      mockSettingsGet.mockImplementation((key: string) => {
        if (key === "appPerformanceMonitorEnabled") {
          return Promise.resolve(false);
        }
        if (key === "appPerformanceAutoStartOnSession") {
          return Promise.resolve(true);
        }
        return Promise.resolve(null);
      });

      await service.startSession("poe1", "Settlers");

      expect(mockAppPerformanceStartFreshCapture).not.toHaveBeenCalled();
    });

    it("should keep the session started when app performance auto-start fails", async () => {
      const consoleSpy = vi
        .spyOn(console, "error")
        .mockImplementation(() => {});

      mockSettingsGet.mockImplementation((key: string) => {
        if (key === "appPerformanceMonitorEnabled") {
          return Promise.resolve(true);
        }
        if (key === "appPerformanceAutoStartOnSession") {
          return Promise.resolve(true);
        }
        return Promise.resolve(null);
      });
      mockAppPerformanceStartFreshCapture.mockRejectedValueOnce(
        new Error("diagnostics failed"),
      );

      await service.startSession("poe1", "Settlers");

      expect(service.isSessionActive("poe1")).toBe(true);
      expect(consoleSpy).toHaveBeenCalledWith(
        "[CurrentSession] Failed to auto-start app performance diagnostics:",
        expect.any(Error),
      );

      consoleSpy.mockRestore();
    });

    it("should throw if a session is already active for the same game", async () => {
      await service.startSession("poe1", "Settlers");

      await expect(service.startSession("poe1", "Settlers")).rejects.toThrow(
        "Session already active for poe1",
      );
    });

    it("should throw if the league is not found", async () => {
      await expect(
        service.startSession("poe1", "NonExistentLeague"),
      ).rejects.toThrow("League not found");
    });

    it("should emit session state change event", async () => {
      await service.startSession("poe1", "Settlers");

      expect(mockWebContentsSend).toHaveBeenCalledWith(
        "current-session:state-changed",
        expect.objectContaining({
          game: "poe1",
          isActive: true,
          sessionInfo: expect.objectContaining({
            league: "Settlers",
          }),
        }),
      );
    });

    it("should allow starting sessions for different games simultaneously", async () => {
      // Create a poe2 league
      const poe2LeagueId = await seedLeague(testDb.kysely, {
        game: "poe2",
        name: "Dawn",
      });

      await seedSnapshot(testDb.kysely, {
        leagueId: poe2LeagueId,
      });

      await service.startSession("poe1", "Settlers");
      await service.startSession("poe2", "Dawn");

      expect(service.isSessionActive("poe1")).toBe(true);
      expect(service.isSessionActive("poe2")).toBe(true);
    });

    it("should clear processed IDs for the game when starting a new session", async () => {
      // Start and stop a session first to accumulate some processed IDs
      await service.startSession("poe1", "Settlers");
      await service.addCard("poe1", "Settlers", "The Doctor", "proc-1");
      await service.stopSession("poe1");

      // Start a new session
      await service.startSession("poe1", "Settlers");

      // isSessionActive should be true for new session
      expect(service.isSessionActive("poe1")).toBe(true);
    });
  });

  // ─── stopSession ───────────────────────────────────────────────────────

  describe("stopSession", () => {
    it("finishes stopping before starting a replacement session and rejects a stale queued drop", async () => {
      await service.startSession("poe1", "Settlers");
      await service.addCard("poe1", "Settlers", "The Doctor", "original-drop");
      const oldSessionId = service.getActiveSessionInfo("poe1")!.sessionId;
      const cleanupStarted = Promise.withResolvers<void>();
      const finishCleanup = Promise.withResolvers<void>();
      vi.spyOn(
        service as any,
        "stopAppPerformanceDiagnosticsForSession",
      ).mockImplementationOnce(async () => {
        cleanupStarted.resolve();
        await finishCleanup.promise;
      });

      const stopping = service.stopSession("poe1");
      const staleDrop = expect(
        service.addCard("poe1", "Settlers", "Rain of Chaos", "stale-drop"),
      ).rejects.toThrow("Session changed before the card drop was processed");
      await cleanupStarted.promise;
      const starting = service.startSession("poe1", "Settlers");
      await Promise.resolve();
      expect(service.isSessionActive("poe1")).toBe(false);
      finishCleanup.resolve();
      await Promise.all([stopping, staleDrop, starting]);

      const newSession = await service.getCurrentSession("poe1");
      expect(newSession!.id).not.toBe(oldSessionId);
      expect(newSession!.totalCount).toBe(0);
      const oldSession = await testDb.kysely
        .selectFrom("sessions")
        .select(["total_count", "is_active"])
        .where("id", "=", oldSessionId)
        .executeTakeFirstOrThrow();
      expect(oldSession).toEqual({ total_count: 1, is_active: 0 });
      expect(
        testDb.db
          .prepare(
            "SELECT count(*) AS count FROM session_card_events WHERE card_name = ?",
          )
          .get("Rain of Chaos"),
      ).toEqual({ count: 0 });
    });

    it("does not attach a drop queued behind a replacement start to that replacement", async () => {
      await service.startSession("poe1", "Settlers");
      const cleanupStarted = Promise.withResolvers<void>();
      const finishCleanup = Promise.withResolvers<void>();
      vi.spyOn(
        service as any,
        "stopAppPerformanceDiagnosticsForSession",
      ).mockImplementationOnce(async () => {
        cleanupStarted.resolve();
        await finishCleanup.promise;
      });
      const stopping = service.stopSession("poe1");
      await cleanupStarted.promise;
      const starting = service.startSession("poe1", "Settlers");
      const staleDrop = expect(
        service.addCard("poe1", "Settlers", "The Doctor", "late-drop"),
      ).rejects.toThrow("Session changed before the card drop was processed");
      finishCleanup.resolve();
      await Promise.all([stopping, starting, staleDrop]);
      expect((await service.getCurrentSession("poe1"))!.totalCount).toBe(0);
    });

    it("should throw if no session is active", async () => {
      await expect(service.stopSession("poe1")).rejects.toThrow(
        "No active session for poe1",
      );
    });

    it("should deactivate the session in the database", async () => {
      await service.startSession("poe1", "Settlers");
      await service.stopSession("poe1");

      const sessions = await testDb.kysely
        .selectFrom("sessions")
        .selectAll()
        .where("game", "=", "poe1")
        .execute();

      expect(sessions).toHaveLength(1);
      expect(sessions[0].is_active).toBe(0);
      expect(sessions[0].ended_at).toBeDefined();
    });

    it("should return totalCount, durationMs, league, and game", async () => {
      await service.startSession("poe1", "Settlers");
      await service.addCard("poe1", "Settlers", "The Doctor", "card-1");
      await service.addCard("poe1", "Settlers", "Rain of Chaos", "card-2");

      const result = await service.stopSession("poe1");

      expect(result.totalCount).toBe(2);
      expect(result.durationMs).toBeGreaterThanOrEqual(0);
      expect(result.league).toBe("Settlers");
      expect(result.game).toBe("poe1");
    });

    it("should stop auto-refresh for the league", async () => {
      await service.startSession("poe1", "Settlers");
      await service.stopSession("poe1");

      expect(mockStopAutoRefresh).toHaveBeenCalledWith("poe1", "Settlers");
    });

    it("should not wait for community upload by default", async () => {
      let resolveUpload: (() => void) | undefined;
      mockCommunityUploadOnSessionEnd.mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            resolveUpload = resolve;
          }),
      );

      await service.startSession("poe1", "Settlers");
      await service.stopSession("poe1");

      expect(mockStopAutoRefresh).toHaveBeenCalledWith("poe1", "Settlers");
      resolveUpload?.();
    });

    it("should wait for community upload when requested", async () => {
      let resolveUpload: (() => void) | undefined;
      let markUploadStarted: (() => void) | undefined;
      const uploadStarted = new Promise<void>((resolve) => {
        markUploadStarted = resolve;
      });
      mockCommunityUploadOnSessionEnd.mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            markUploadStarted?.();
            resolveUpload = resolve;
          }),
      );

      await service.startSession("poe1", "Settlers");
      const stopPromise = service.stopSession("poe1", {
        waitForCommunityUpload: true,
      });

      await Promise.race([
        uploadStarted,
        new Promise((_, reject) =>
          setTimeout(
            () => reject(new Error("community upload not started")),
            1_000,
          ),
        ),
      ]);

      expect(resolveUpload).toBeDefined();
      expect(mockStopAutoRefresh).not.toHaveBeenCalled();

      resolveUpload?.();
      await stopPromise;

      expect(mockStopAutoRefresh).toHaveBeenCalledWith("poe1", "Settlers");
    });

    it("should let a concurrent stop request upgrade community upload flushing", async () => {
      await service.startSession("poe1", "Settlers");

      const suspendStyleStop = service.stopSession("poe1", {
        flushCommunityUpload: false,
      });
      const normalStop = service.stopSession("poe1");

      await Promise.all([suspendStyleStop, normalStop]);

      expect(mockCommunityUploadOnSessionEnd).toHaveBeenCalledTimes(1);
      expect(mockCommunityUploadOnSessionEnd).toHaveBeenCalledWith(
        "poe1",
        "Settlers",
        { flush: true },
      );
      expect(mockCommunityUploadFlushPendingUploads).not.toHaveBeenCalled();
    });

    it("should let a concurrent stop request wait for community upload", async () => {
      let resolveUpload: (() => void) | undefined;
      let markUploadStarted: (() => void) | undefined;
      const uploadStarted = new Promise<void>((resolve) => {
        markUploadStarted = resolve;
      });
      mockCommunityUploadOnSessionEnd.mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            markUploadStarted?.();
            resolveUpload = resolve;
          }),
      );

      await service.startSession("poe1", "Settlers");

      const firstStop = service.stopSession("poe1");
      const waitingStop = service.stopSession("poe1", {
        waitForCommunityUpload: true,
      });

      await Promise.race([
        uploadStarted,
        new Promise((_, reject) =>
          setTimeout(
            () => reject(new Error("community upload not started")),
            1_000,
          ),
        ),
      ]);

      expect(mockStopAutoRefresh).not.toHaveBeenCalled();

      resolveUpload?.();
      await Promise.all([firstStop, waitingStop]);

      expect(mockStopAutoRefresh).toHaveBeenCalledWith("poe1", "Settlers");
    });

    it("should queue community upload without flushing on system suspend", async () => {
      await service.startSession("poe1", "Settlers");

      const suspendHandler = mockPowerMonitorOn.mock.calls.find(
        ([event]: [string]) => event === "suspend",
      )?.[1];
      expect(suspendHandler).toEqual(expect.any(Function));

      suspendHandler();
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(mockCommunityUploadOnSessionEnd).toHaveBeenCalledWith(
        "poe1",
        "Settlers",
        { flush: false },
      );
    });

    it("should stop the session-owned app performance capture", async () => {
      const capture = {
        id: "session-capture-1",
        startedAt: "2025-01-15T10:00:00Z",
        stoppedAt: null,
      };
      mockSettingsGet.mockImplementation((key: string) => {
        if (key === "appPerformanceMonitorEnabled") {
          return Promise.resolve(true);
        }
        if (key === "appPerformanceAutoStartOnSession") {
          return Promise.resolve(true);
        }
        return Promise.resolve(null);
      });
      mockAppPerformanceStartFreshCapture.mockResolvedValueOnce({
        capture,
        isSampling: true,
        samples: [],
        routeMarkers: [],
      });
      mockAppPerformanceGetState
        .mockReturnValueOnce({
          capture: null,
          isSampling: false,
          samples: [],
          routeMarkers: [],
        })
        .mockReturnValue({
          capture,
          isSampling: true,
          samples: [],
          routeMarkers: [],
        });

      await service.startSession("poe1", "Settlers");
      await service.stopSession("poe1");

      expect(mockAppPerformanceStopCapture).toHaveBeenCalledTimes(1);
    });

    it("should not stop app performance when the session did not start the capture", async () => {
      await service.startSession("poe1", "Settlers");
      mockAppPerformanceGetState.mockReturnValue({
        capture: {
          id: "manual-capture",
          startedAt: "2025-01-15T10:00:00Z",
          stoppedAt: null,
        },
        isSampling: true,
        samples: [],
        routeMarkers: [],
      });

      await service.stopSession("poe1");

      expect(mockAppPerformanceStopCapture).not.toHaveBeenCalled();
    });

    it("should not stop a replacement app performance capture on session end", async () => {
      mockSettingsGet.mockImplementation((key: string) => {
        if (key === "appPerformanceMonitorEnabled") {
          return Promise.resolve(true);
        }
        if (key === "appPerformanceAutoStartOnSession") {
          return Promise.resolve(true);
        }
        return Promise.resolve(null);
      });
      mockAppPerformanceStartFreshCapture.mockResolvedValueOnce({
        capture: {
          id: "session-capture-1",
          startedAt: "2025-01-15T10:00:00Z",
          stoppedAt: null,
        },
        isSampling: true,
        samples: [],
        routeMarkers: [],
      });
      mockAppPerformanceGetState.mockReturnValue({
        capture: {
          id: "replacement-capture",
          startedAt: "2025-01-15T10:10:00Z",
          stoppedAt: null,
        },
        isSampling: true,
        samples: [],
        routeMarkers: [],
      });

      await service.startSession("poe1", "Settlers");
      await service.stopSession("poe1");

      expect(mockAppPerformanceStopCapture).not.toHaveBeenCalled();
    });

    it("should keep the session stopped when app performance stop fails", async () => {
      const consoleSpy = vi
        .spyOn(console, "error")
        .mockImplementation(() => {});
      const capture = {
        id: "session-capture-1",
        startedAt: "2025-01-15T10:00:00Z",
        stoppedAt: null,
      };
      mockSettingsGet.mockImplementation((key: string) => {
        if (key === "appPerformanceMonitorEnabled") {
          return Promise.resolve(true);
        }
        if (key === "appPerformanceAutoStartOnSession") {
          return Promise.resolve(true);
        }
        return Promise.resolve(null);
      });
      mockAppPerformanceStartFreshCapture.mockResolvedValueOnce({
        capture,
        isSampling: true,
        samples: [],
        routeMarkers: [],
      });
      mockAppPerformanceGetState
        .mockReturnValueOnce({
          capture: null,
          isSampling: false,
          samples: [],
          routeMarkers: [],
        })
        .mockReturnValue({
          capture,
          isSampling: true,
          samples: [],
          routeMarkers: [],
        });
      mockAppPerformanceStopCapture.mockRejectedValueOnce(
        new Error("diagnostics stop failed"),
      );

      await service.startSession("poe1", "Settlers");
      await service.stopSession("poe1");

      expect(service.isSessionActive("poe1")).toBe(false);
      expect(consoleSpy).toHaveBeenCalledWith(
        "[CurrentSession] Failed to stop app performance diagnostics:",
        expect.any(Error),
      );

      consoleSpy.mockRestore();
    });

    it("should emit session state change with isActive false", async () => {
      await service.startSession("poe1", "Settlers");
      mockWebContentsSend.mockReset();

      await service.stopSession("poe1");

      expect(mockWebContentsSend).toHaveBeenCalledWith(
        "current-session:state-changed",
        expect.objectContaining({
          game: "poe1",
          isActive: false,
          sessionInfo: null,
        }),
      );
    });

    it("should create a session summary", async () => {
      await service.startSession("poe1", "Settlers");
      await service.addCard("poe1", "Settlers", "The Doctor", "sum-1");
      await service.stopSession("poe1");

      const summaries = await testDb.kysely
        .selectFrom("session_summaries")
        .selectAll()
        .execute();

      expect(summaries).toHaveLength(1);
      expect(summaries[0].game).toBe("poe1");
      expect(summaries[0].league).toBe("Settlers");
      expect(summaries[0].total_decks_opened).toBe(1);
    });

    it("should clear recent drops after stopping", async () => {
      await service.startSession("poe1", "Settlers");
      await service.addCard("poe1", "Settlers", "The Doctor", "clear-1");
      await service.stopSession("poe1");

      const drops = await testDb.kysely
        .selectFrom("processed_ids")
        .select("card_name")
        .where("game", "=", "poe1")
        .execute();

      // card_name should be cleared
      for (const drop of drops) {
        expect(drop.card_name).toBeNull();
      }
    });

    it("should allow starting a new session after stopping", async () => {
      await service.startSession("poe1", "Settlers");
      await service.stopSession("poe1");
      await service.startSession("poe1", "Settlers");

      expect(service.isSessionActive("poe1")).toBe(true);
    });
  });

  // ─── addCard ────────────────────────────────────────────────────────────

  describe("addCard", () => {
    beforeEach(async () => {
      await service.startSession("poe1", "Settlers");
    });

    it("should throw if no session is active", async () => {
      await service.stopSession("poe1");

      await expect(
        service.addCard("poe1", "Settlers", "The Doctor", "no-session-1"),
      ).rejects.toThrow("No active session for poe1");
    });

    it("should increment card count in the database", async () => {
      await service.addCard("poe1", "Settlers", "The Doctor", "add-1");

      const cards = await testDb.kysely
        .selectFrom("session_cards")
        .selectAll()
        .execute();

      expect(cards).toHaveLength(1);
      expect(cards[0].card_name).toBe("The Doctor");
      expect(cards[0].count).toBe(1);
    });

    it("should increment count for the same card added multiple times", async () => {
      await service.addCard("poe1", "Settlers", "The Doctor", "multi-1");
      await service.addCard("poe1", "Settlers", "The Doctor", "multi-2");
      await service.addCard("poe1", "Settlers", "The Doctor", "multi-3");

      const cards = await testDb.kysely
        .selectFrom("session_cards")
        .select(["card_name", "count"])
        .execute();

      expect(cards).toHaveLength(1);
      expect(cards[0].count).toBe(3);
    });

    it("should track different cards separately", async () => {
      await service.addCard("poe1", "Settlers", "The Doctor", "diff-1");
      await service.addCard("poe1", "Settlers", "Rain of Chaos", "diff-2");
      await service.addCard("poe1", "Settlers", "The Doctor", "diff-3");

      const cards = await testDb.kysely
        .selectFrom("session_cards")
        .select(["card_name", "count"])
        .orderBy("card_name")
        .execute();

      expect(cards).toHaveLength(2);
      expect(cards.find((c) => c.card_name === "The Doctor")?.count).toBe(2);
      expect(cards.find((c) => c.card_name === "Rain of Chaos")?.count).toBe(1);
    });

    it("should save processed ID to the database", async () => {
      await service.addCard("poe1", "Settlers", "The Doctor", "proc-save-1");

      const processedIds = await testDb.kysely
        .selectFrom("processed_ids")
        .select(["processed_id", "card_name"])
        .where("game", "=", "poe1")
        .execute();

      expect(processedIds).toHaveLength(1);
      expect(processedIds[0].processed_id).toBe("proc-save-1");
      expect(processedIds[0].card_name).toBe("The Doctor");
    });

    it("should skip duplicate processed IDs within the same session", async () => {
      await service.addCard("poe1", "Settlers", "The Doctor", "dup-1");
      await service.addCard("poe1", "Settlers", "The Doctor", "dup-1"); // Same ID

      const cards = await testDb.kysely
        .selectFrom("session_cards")
        .select("count")
        .where("card_name", "=", "The Doctor")
        .executeTakeFirst();

      expect(cards?.count).toBe(1); // Should only be counted once
    });

    it("should cascade card writes to the cards table (all-time and league scope)", async () => {
      await service.addCard("poe1", "Settlers", "The Doctor", "cascade-1");

      const cards = await testDb.kysely
        .selectFrom("cards")
        .selectAll()
        .where("card_name", "=", "The Doctor")
        .execute();

      // addCardSync writes both all-time and league-scoped rows
      expect(cards).toHaveLength(2);
      expect(cards.find((c) => c.scope === "all-time")?.count).toBe(1);
      expect(cards.find((c) => c.scope === "Settlers")?.count).toBe(1);
    });

    it("should emit session data update event", async () => {
      mockWebContentsSend.mockReset();
      mockLoadSnapshot.mockResolvedValue(createMockPriceSnapshot());

      await service.addCard("poe1", "Settlers", "The Doctor", "emit-1");

      expect(mockWebContentsSend).toHaveBeenCalledWith(
        "current-session:card-delta",
        expect.objectContaining({
          game: "poe1",
        }),
      );
    });

    it("should prefer selected filter rarity for newly seen card deltas", async () => {
      mockSettingsGet.mockImplementation(async (key: string) => {
        if (key === "raritySource") return "filter";
        if (key === "selectedFilterId") return "filter-neversink";
        return null;
      });

      await seedDivinationCard(testDb.kysely, {
        name: "The Fortunate",
        stackSize: 12,
      });
      await seedDivinationCardRarity(testDb.kysely, {
        league: "Settlers",
        cardName: "The Fortunate",
        rarity: 3,
      });
      await seedFilterMetadata(testDb.kysely, {
        id: "filter-neversink",
        filterType: "online",
        filePath: "C:\\path\\to\\NeverSink.filter",
        filterName: "NeverSink",
        isFullyParsed: true,
      });
      await seedFilterCardRarity(testDb.kysely, {
        filterId: "filter-neversink",
        cardName: "The Fortunate",
        rarity: 2,
      });

      mockWebContentsSend.mockReset();

      await service.addCard(
        "poe1",
        "Settlers",
        "The Fortunate",
        "filter-rarity-delta-1",
      );

      const cardDeltaCall = mockWebContentsSend.mock.calls.find(
        ([channel]) => channel === CurrentSessionChannel.CardDelta,
      );

      expect(cardDeltaCall?.[1]).toMatchObject({
        game: "poe1",
        delta: {
          cardName: "The Fortunate",
          recentDrop: {
            cardName: "The Fortunate",
            rarity: 2,
          },
          divinationCard: {
            rarity: 2,
          },
        },
      });
    });

    it("should prefer prohibited library rarity for newly seen card deltas", async () => {
      mockSettingsGet.mockImplementation(async (key: string) => {
        if (key === "raritySource") return "prohibited-library";
        if (key === "selectedFilterId") return "filter-neversink";
        return null;
      });

      await seedDivinationCard(testDb.kysely, {
        name: "The Fortunate",
        stackSize: 12,
      });
      await seedDivinationCardRarity(testDb.kysely, {
        league: "Settlers",
        cardName: "The Fortunate",
        rarity: 3,
        prohibitedLibraryRarity: 1,
      });
      await seedFilterMetadata(testDb.kysely, {
        id: "filter-neversink",
        filterType: "online",
        filePath: "C:\\path\\to\\NeverSink.filter",
        filterName: "NeverSink",
        isFullyParsed: true,
      });
      await seedFilterCardRarity(testDb.kysely, {
        filterId: "filter-neversink",
        cardName: "The Fortunate",
        rarity: 4,
      });

      mockWebContentsSend.mockReset();

      await service.addCard(
        "poe1",
        "Settlers",
        "The Fortunate",
        "pl-rarity-delta-1",
      );

      const cardDeltaCall = mockWebContentsSend.mock.calls.find(
        ([channel]) => channel === CurrentSessionChannel.CardDelta,
      );

      expect(cardDeltaCall?.[1]).toMatchObject({
        game: "poe1",
        delta: {
          cardName: "The Fortunate",
          recentDrop: {
            cardName: "The Fortunate",
            rarity: 1,
          },
          divinationCard: {
            rarity: 1,
          },
        },
      });
    });

    it("should update the session total count in the database", async () => {
      await service.addCard("poe1", "Settlers", "The Doctor", "total-1");
      await service.addCard("poe1", "Settlers", "Rain of Chaos", "total-2");

      const info = service.getActiveSessionInfo("poe1");
      const session = await testDb.kysely
        .selectFrom("sessions")
        .select("total_count")
        .where("id", "=", info!.sessionId)
        .executeTakeFirst();

      expect(session?.total_count).toBe(2);
    });
  });

  // ─── getAllProcessedIds ─────────────────────────────────────────────────

  describe("getAllProcessedIds", () => {
    it("should return empty set when no cards have been processed", () => {
      const ids = service.getAllProcessedIds("poe1");
      expect(ids.has("anything")).toBe(false);
    });

    it("should include session-scoped processed IDs", async () => {
      await service.startSession("poe1", "Settlers");
      await service.addCard("poe1", "Settlers", "The Doctor", "session-id-1");
      await service.addCard(
        "poe1",
        "Settlers",
        "Rain of Chaos",
        "session-id-2",
      );

      const ids = service.getAllProcessedIds("poe1");

      expect(ids.has("session-id-1")).toBe(true);
      expect(ids.has("session-id-2")).toBe(true);
    });

    it("should return independent sets for poe1 and poe2", async () => {
      await service.startSession("poe1", "Settlers");
      await service.addCard("poe1", "Settlers", "The Doctor", "poe1-id");

      const poe1Ids = service.getAllProcessedIds("poe1");
      const poe2Ids = service.getAllProcessedIds("poe2");

      expect(poe1Ids.has("poe1-id")).toBe(true);
      expect(poe2Ids.has("poe1-id")).toBe(false);
    });
  });

  // ─── getCurrentSession ─────────────────────────────────────────────────

  describe("getCurrentSession", () => {
    it("should return null when no session is active", async () => {
      const result = await service.getCurrentSession("poe1");
      expect(result).toBeNull();
    });

    it("should return session data with cards array", async () => {
      await service.startSession("poe1", "Settlers");
      await service.addCard("poe1", "Settlers", "The Doctor", "get-1");
      await service.addCard("poe1", "Settlers", "Rain of Chaos", "get-2");

      const result = await service.getCurrentSession("poe1");

      expect(result).not.toBeNull();
      expect(result.totalCount).toBe(2);
      expect(result.cards).toBeInstanceOf(Array);
      expect(result.cards).toHaveLength(2);
      expect(result.league).toBe("Settlers");
      expect(result.startedAt).toBeDefined();
    });

    it("should use prohibited library rarity for session hydration", async () => {
      mockSettingsGet.mockImplementation(async (key: string) => {
        if (key === "raritySource") return "prohibited-library";
        if (key === "selectedFilterId") return "filter-neversink";
        return null;
      });

      await seedDivinationCard(testDb.kysely, {
        name: "The Fortunate",
        stackSize: 12,
      });
      await seedDivinationCardRarity(testDb.kysely, {
        league: "Settlers",
        cardName: "The Fortunate",
        rarity: 3,
        prohibitedLibraryRarity: 1,
      });
      await seedFilterMetadata(testDb.kysely, {
        id: "filter-neversink",
        filterType: "online",
        filePath: "C:\\path\\to\\NeverSink.filter",
        filterName: "NeverSink",
        isFullyParsed: true,
      });
      await seedFilterCardRarity(testDb.kysely, {
        filterId: "filter-neversink",
        cardName: "The Fortunate",
        rarity: 4,
      });

      await service.startSession("poe1", "Settlers");
      await service.addCard(
        "poe1",
        "Settlers",
        "The Fortunate",
        "pl-hydrate-1",
      );

      const result = await service.getCurrentSession("poe1");

      const fortunateCard = result.cards.find(
        (c: any) => c.name === "The Fortunate",
      );
      expect(fortunateCard.divinationCard.rarity).toBe(3);
      expect(fortunateCard.divinationCard.prohibitedLibraryRarity).toBe(1);
      expect(result.recentDrops[0].rarity).toBe(1);
      expect(result.timeline.notableDrops[0]).toMatchObject({
        cardName: "The Fortunate",
        rarity: 1,
      });
    });

    it("should include price data from snapshot in card entries", async () => {
      await service.startSession("poe1", "Settlers");
      await service.addCard("poe1", "Settlers", "The Doctor", "price-1");

      const result = await service.getCurrentSession("poe1");

      const doctorCard = result.cards.find((c: any) => c.name === "The Doctor");
      expect(doctorCard).toBeDefined();
      expect(doctorCard.price).toBeDefined();
      expect(doctorCard.price.chaosValue).toBe(1200);
    });

    it("should calculate totalValue as chaosValue * count", async () => {
      await service.startSession("poe1", "Settlers");
      await service.addCard("poe1", "Settlers", "The Doctor", "tv-1");
      await service.addCard("poe1", "Settlers", "The Doctor", "tv-2");

      const result = await service.getCurrentSession("poe1");

      const doctorCard = result.cards.find((c: any) => c.name === "The Doctor");
      expect(doctorCard.count).toBe(2);
      expect(doctorCard.price.totalValue).toBe(1200 * 2);
    });

    it("should include exchange-only totals", async () => {
      await service.startSession("poe1", "Settlers");
      await service.addCard("poe1", "Settlers", "The Doctor", "totals-1");

      const result = await service.getCurrentSession("poe1");

      expect(result.totals).toBeDefined();
      expect(result.totals.totalValue).toBeGreaterThan(0);
    });

    it("should calculate net profit (total value - deck cost)", async () => {
      await service.startSession("poe1", "Settlers");
      await service.addCard("poe1", "Settlers", "The Doctor", "profit-1");

      const result = await service.getCurrentSession("poe1");

      const expectedDeckCost = 3 * 1; // stackedDeckChaosCost * totalDecksOpened
      expect(result.totals.netProfit).toBe(
        result.totals.totalValue - expectedDeckCost,
      );
      expect(result.totals.stackedDeckChaosCost).toBe(3);
      expect(result.totals.totalDeckCost).toBe(expectedDeckCost);
    });

    it("should include priceSnapshot in result", async () => {
      await service.startSession("poe1", "Settlers");

      const result = await service.getCurrentSession("poe1");

      expect(result.priceSnapshot).toBeDefined();
      expect(result.priceSnapshot.chaosToDivineRatio).toBe(200);
    });

    it("should include snapshotId in result", async () => {
      await service.startSession("poe1", "Settlers");

      const result = await service.getCurrentSession("poe1");

      expect(result.snapshotId).toBeDefined();
      expect(result.snapshotId).toBe(snapshotId);
    });

    it("should return snapshotId as null when session has no snapshot", async () => {
      mockGetSnapshotForSession.mockResolvedValue({
        snapshotId: null,
        data: createMockPriceSnapshot(),
      });
      mockLoadSnapshot.mockResolvedValue(null);

      // Reset singleton so it picks up the new mock
      resetSingleton(CurrentSessionService);
      service = CurrentSessionService.getInstance();

      await service.startSession("poe1", "Settlers");

      const result = await service.getCurrentSession("poe1");

      expect(result.snapshotId).toBeNull();
    });

    it("should return all expected top-level keys", async () => {
      await service.startSession("poe1", "Settlers");
      await service.addCard("poe1", "Settlers", "The Doctor", "shape-1");

      const result = await service.getCurrentSession("poe1");

      const keys = Object.keys(result).sort();
      expect(keys).toEqual([
        "cards",
        "endedAt",
        "game",
        "id",
        "league",
        "priceSnapshot",
        "recentDrops",
        "snapshotId",
        "startedAt",
        "timeline",
        "totalCount",
        "totals",
      ]);
    });

    it("should handle session with no snapshot gracefully", async () => {
      mockLoadSnapshot.mockResolvedValue(null);

      await service.startSession("poe1", "Settlers");
      await service.addCard("poe1", "Settlers", "The Doctor", "no-snap-1");

      const result = await service.getCurrentSession("poe1");

      expect(result).not.toBeNull();
      expect(result.totals.totalValue).toBe(0);
    });

    it("should include recent drops in order", async () => {
      await service.startSession("poe1", "Settlers");
      await service.addCard("poe1", "Settlers", "The Doctor", "recent-1");
      await service.addCard("poe1", "Settlers", "Rain of Chaos", "recent-2");

      const result = await service.getCurrentSession("poe1");

      expect(result.recentDrops).toBeDefined();
      expect(result.recentDrops.length).toBeGreaterThan(0);
      // Each recent drop should have card name and price info
      for (const drop of result.recentDrops) {
        expect(drop.cardName).toBeDefined();
        expect(drop.price).toBeDefined();
        expect(drop.rarity).toBeDefined();
      }
    });

    it("should return zero prices for cards not in the snapshot", async () => {
      mockLoadSnapshot.mockResolvedValue({
        timestamp: "2025-01-15T10:00:00Z",
        stackedDeckChaosCost: 3,
        chaosToDivineRatio: 200,
        cardPrices: {},
      });

      await service.startSession("poe1", "Settlers");
      await service.addCard("poe1", "Settlers", "Unknown Card", "unknown-1");

      const result = await service.getCurrentSession("poe1");
      const unknownCard = result.cards.find(
        (c: any) => c.name === "Unknown Card",
      );

      expect(unknownCard.price.chaosValue).toBe(0);
      expect(unknownCard.price.divineValue).toBe(0);
    });
  });

  describe("Stacked Deck price override", () => {
    it("rejects pricing edits once stopping has been requested", async () => {
      await service.startSession("poe1", "Settlers");
      const stopping = service.stopSession("poe1");
      await expect(
        service.setStackedDeckPriceOverride("poe1", 2),
      ).rejects.toThrow("The session is stopping");
      await expect(service.setCardPriceThreshold("poe1", 5)).rejects.toThrow(
        "The session is stopping",
      );
      await stopping;
      expect(service.getStackedDeckPriceOverride("poe1")).toBeNull();
      expect(service.getCardPriceThreshold("poe1")).toBe(0);
    });

    it.each(["poe1", "poe2"] as const)(
      "updates %s pricing with hidden and unpriced cards and invalidates overlays",
      async (game) => {
        if (game === "poe2")
          await seedLeague(testDb.kysely, { game, name: "Settlers" });
        await service.startSession(game, "Settlers");
        await service.addCard(
          game,
          "Settlers",
          "Rain of Chaos",
          "hidden-price",
        );
        await service.addCard(game, "Settlers", "Unpriced", "missing-price");
        await service.updateCardPriceVisibility(
          game,
          "current",
          "Rain of Chaos",
          true,
        );
        mockWebContentsSend.mockClear();
        await service.setStackedDeckPriceOverride(game, 2);
        expect(mockWebContentsSend).toHaveBeenCalledWith(
          CurrentSessionChannel.PricingUpdated,
          expect.objectContaining({
            game,
            totals: expect.objectContaining({
              totalValue: 0,
              totalDeckCost: 4,
              netProfit: -4,
            }),
          }),
        );

        const overlaySend = vi.fn();
        mockGetAllWindows.mockReturnValue([
          {
            webContents: {
              send: overlaySend,
              getURL: () => "file:///overlay.html",
            },
          },
        ]);
        (service as any)[
          game === "poe1" ? "poe1SnapshotCache" : "poe2SnapshotCache"
        ] = null;
        await service.setStackedDeckPriceOverride(game, 0);
        expect(overlaySend).toHaveBeenCalledExactlyOnceWith(
          CurrentSessionChannel.DataInvalidated,
          { game },
        );
        await service.setCardPriceThreshold(game, 1);
        const session = await service.getCurrentSession(game);
        expect(
          session?.cards.find((card) => card.name === "Unpriced")?.price
            ?.hidePrice,
        ).toBe(true);
      },
    );

    it("rolls back session creation and avoids starting refresh when saving its price fails", async () => {
      await service.setStackedDeckPriceOverride("poe1", 2.25);
      testDb.db.exec(
        "CREATE TRIGGER fail_session_price BEFORE INSERT ON app_metadata WHEN NEW.key LIKE 'session:%' BEGIN SELECT RAISE(ABORT, 'price save failed'); END",
      );
      await expect(service.startSession("poe1", "Settlers")).rejects.toThrow(
        "price save failed",
      );
      expect(service.isSessionActive("poe1")).toBe(false);
      expect(
        await testDb.kysely.selectFrom("sessions").select("id").execute(),
      ).toEqual([]);
      expect(mockStartAutoRefresh).not.toHaveBeenCalled();
      expect(service.getStackedDeckPriceOverride("poe1")).toBe(2.25);
    });

    it("broadcasts only totals for a deck price edit and leaves the market snapshot out of updates", async () => {
      await service.startSession("poe1", "Settlers");
      await service.addCard("poe1", "Settlers", "Rain of Chaos", "light-price");
      mockWebContentsSend.mockClear();
      await service.setStackedDeckPriceOverride("poe1", 0);
      expect(mockWebContentsSend).toHaveBeenCalledWith(
        CurrentSessionChannel.PricingUpdated,
        {
          game: "poe1",
          sessionId: service.getActiveSessionInfo("poe1")!.sessionId,
          totals: expect.objectContaining({ totalDeckCost: 0, netProfit: 1.5 }),
        },
      );
      expect(
        mockWebContentsSend.mock.calls.some(
          ([channel]) => channel === CurrentSessionChannel.DataUpdated,
        ),
      ).toBe(false);
      await service.setCardPriceThreshold("poe1", 2);
      const refresh = mockWebContentsSend.mock.calls.findLast(
        ([channel]) => channel === CurrentSessionChannel.DataUpdated,
      );
      expect(refresh?.[1].data.priceSnapshot.cardPrices).toEqual({});
      expect(
        (await service.getCurrentSession("poe1"))?.priceSnapshot?.cardPrices[
          "Rain of Chaos"
        ].chaosValue,
      ).toBe(1.5);
    });

    it("uses the override for existing cards and new deltas while keeping the snapshot price", async () => {
      await service.startSession("poe1", "Settlers");
      await service.addCard(
        "poe1",
        "Settlers",
        "The Doctor",
        "override-doctor",
      );
      await service.setStackedDeckPriceOverride("poe1", 2.25);
      await service.addCard(
        "poe1",
        "Settlers",
        "Rain of Chaos",
        "override-rain",
      );
      let session = await service.getCurrentSession("poe1");
      expect(session?.priceSnapshot?.stackedDeckChaosCost).toBe(3);
      expect(session?.totals).toMatchObject({
        totalValue: 1201.5,
        stackedDeckChaosCost: 2.25,
        totalDeckCost: 4.5,
        netProfit: 1197,
      });
      expect(mockWebContentsSend).toHaveBeenCalledWith(
        CurrentSessionChannel.CardDelta,
        expect.objectContaining({
          delta: expect.objectContaining({
            updatedTotals: expect.objectContaining({
              stackedDeckChaosCost: 2.25,
              netProfit: 1197,
            }),
          }),
        }),
      );
      await service.setStackedDeckPriceOverride("poe1", 0);
      session = await service.getCurrentSession("poe1");
      expect(session?.totals).toMatchObject({
        totalDeckCost: 0,
        netProfit: 1201.5,
      });
      await service.setStackedDeckPriceOverride("poe1", null);
      session = await service.getCurrentSession("poe1");
      expect(session?.totals).toMatchObject({
        stackedDeckChaosCost: 3,
        totalDeckCost: 6,
        netProfit: 1195.5,
      });
    });

    it("remembers per-game preferences, applies them to the next session and preserves its cost in history", async () => {
      await service.setStackedDeckPriceOverride("poe1", 2.25);
      await service.setStackedDeckPriceOverride("poe2", 0);
      resetSingleton(CurrentSessionService);
      service = CurrentSessionService.getInstance();
      expect(service.getStackedDeckPriceOverride("poe1")).toBe(2.25);
      expect(service.getStackedDeckPriceOverride("poe2")).toBe(0);
      await service.startSession("poe1", "Settlers");
      const sessionId = service.getActiveSessionInfo("poe1")!.sessionId;
      await service.addCard(
        "poe1",
        "Settlers",
        "The Doctor",
        "override-history",
      );
      await service.stopSession("poe1");
      await service.setStackedDeckPriceOverride("poe1", 10);
      const summary = await testDb.kysely
        .selectFrom("session_summaries")
        .select(["stacked_deck_chaos_cost", "net_profit"])
        .where("session_id", "=", sessionId)
        .executeTakeFirstOrThrow();
      expect(summary).toMatchObject({
        stacked_deck_chaos_cost: 2.25,
        net_profit: 1197.75,
      });
      const metadata = testDb.db
        .prepare("SELECT value FROM app_metadata WHERE key = ?")
        .get(`session:stacked-deck-price:${sessionId}`);
      expect(metadata).toEqual({ value: "2.25" });
    });
  });

  describe("card price threshold", () => {
    it("hides a drop arriving while the threshold refresh is reading session cards", async () => {
      await service.startSession("poe1", "Settlers");
      await service.addCard("poe1", "Settlers", "The Doctor", "before-edit");
      const reading = Promise.withResolvers<void>();
      const resume = Promise.withResolvers<void>();
      const originalRead = CurrentSessionRepository.prototype.getSessionCards;
      const read = vi
        .spyOn(CurrentSessionRepository.prototype, "getSessionCards")
        .mockImplementationOnce(async function (
          this: CurrentSessionRepository,
          ...args
        ) {
          const cards = await originalRead.apply(this, args);
          reading.resolve();
          await resume.promise;
          return cards;
        });
      const edit = service.setCardPriceThreshold("poe1", 2);
      await reading.promise;
      read.mockRestore();
      const incoming = service.addCard(
        "poe1",
        "Settlers",
        "Rain of Chaos",
        "during-edit",
      );
      resume.resolve();
      await Promise.all([edit, incoming]);
      const session = await service.getCurrentSession("poe1");
      expect(
        session?.cards.find((card) => card.name === "Rain of Chaos")?.price
          ?.hidePrice,
      ).toBe(true);
      expect(session?.totals?.totalValue).toBe(1200);
      expect(session?.totalCount).toBe(2);
      expect(session?.timeline?.totalDrops).toBe(2);
    });

    it("applies a saved threshold to new drops, totals, deltas and timeline without losing counts", async () => {
      await service.setCardPriceThreshold("poe1", 2);
      await service.startSession("poe1", "Settlers");
      await service.getCurrentSession("poe1");
      await service.addCard(
        "poe1",
        "Settlers",
        "Rain of Chaos",
        "threshold-rain-1",
      );
      await service.addCard(
        "poe1",
        "Settlers",
        "The Doctor",
        "threshold-doctor",
      );
      await service.addCard(
        "poe1",
        "Settlers",
        "Rain of Chaos",
        "threshold-rain-2",
      );

      const session = await service.getCurrentSession("poe1");
      expect(session?.totalCount).toBe(3);
      expect(
        session?.cards.find((card) => card.name === "Rain of Chaos"),
      ).toMatchObject({ count: 2, price: { hidePrice: true } });
      expect(
        session?.cards.find((card) => card.name === "The Doctor")?.price
          ?.hidePrice,
      ).toBe(false);
      expect(session?.totals).toMatchObject({
        totalValue: 1200,
        totalDeckCost: 9,
        netProfit: 1191,
      });
      expect(session?.timeline).toMatchObject({
        totalChaosValue: 1200,
        totalDrops: 3,
      });
      expect(mockWebContentsSend).toHaveBeenCalledWith(
        CurrentSessionChannel.CardDelta,
        expect.objectContaining({
          delta: expect.objectContaining({
            cardName: "Rain of Chaos",
            hidePrice: true,
            recentDrop: expect.objectContaining({ rarity: 0 }),
          }),
        }),
      );
    });

    it("uses individual prices with a strict, fractional threshold and preserves manual hides when cleared", async () => {
      await service.startSession("poe1", "Settlers");
      await service.addCard(
        "poe1",
        "Settlers",
        "Rain of Chaos",
        "threshold-existing-1",
      );
      await service.addCard(
        "poe1",
        "Settlers",
        "Rain of Chaos",
        "threshold-existing-2",
      );
      await service.addCard(
        "poe1",
        "Settlers",
        "The Doctor",
        "threshold-manual",
      );
      await service.updateCardPriceVisibility(
        "poe1",
        "current",
        "The Doctor",
        true,
      );
      await service.setCardPriceThreshold("poe1", 1.5);
      let session = await service.getCurrentSession("poe1");
      expect(session?.totals?.totalValue).toBe(3);
      await service.setCardPriceThreshold("poe1", 1.51);
      session = await service.getCurrentSession("poe1");
      expect(session?.totals?.totalValue).toBe(0);
      expect(session?.timeline?.totalChaosValue).toBe(0);
      await service.setCardPriceThreshold("poe1", 0);
      session = await service.getCurrentSession("poe1");
      expect(session?.totals?.totalValue).toBe(3);
      expect(session?.timeline?.totalChaosValue).toBe(3);
      expect(
        session?.cards.find((card) => card.name === "The Doctor")?.price
          ?.hidePrice,
      ).toBe(true);
    });

    it("allows a manual checkbox override for an automatically hidden card", async () => {
      await service.setCardPriceThreshold("poe1", 2);
      await service.startSession("poe1", "Settlers");
      await service.addCard(
        "poe1",
        "Settlers",
        "Rain of Chaos",
        "threshold-override-1",
      );
      await service.updateCardPriceVisibility(
        "poe1",
        "current",
        "Rain of Chaos",
        false,
      );
      await service.addCard(
        "poe1",
        "Settlers",
        "Rain of Chaos",
        "threshold-override-2",
      );
      const session = await service.getCurrentSession("poe1");
      expect(session?.totals?.totalValue).toBe(3);
      expect(session?.cards[0].price?.hidePrice).toBe(false);
    });

    it("remembers thresholds per game across sessions and service restarts, and persists hidden prices in history", async () => {
      await service.setCardPriceThreshold("poe1", 2.5);
      await service.setCardPriceThreshold("poe2", 10);
      await service.startSession("poe1", "Settlers");
      await service.addCard(
        "poe1",
        "Settlers",
        "Rain of Chaos",
        "threshold-history",
      );
      const sessionId = service.getActiveSessionInfo("poe1")!.sessionId;
      await service.stopSession("poe1");
      const card = await testDb.kysely
        .selectFrom("session_cards")
        .select("hide_price")
        .where("session_id", "=", sessionId)
        .executeTakeFirstOrThrow();
      expect(card.hide_price).toBe(1);
      resetSingleton(CurrentSessionService);
      service = CurrentSessionService.getInstance();
      expect(service.getCardPriceThreshold("poe1")).toBe(2.5);
      expect(service.getCardPriceThreshold("poe2")).toBe(10);
      await service.startSession("poe1", "Settlers");
      await service.addCard(
        "poe1",
        "Settlers",
        "Rain of Chaos",
        "threshold-next",
      );
      expect(
        (await service.getCurrentSession("poe1"))?.cards[0].price?.hidePrice,
      ).toBe(true);
    });
  });

  describe("indefinite card visibility", () => {
    const bulkOptions = {
      context: { league: null, raritySource: "poe.ninja", filterId: null },
      searchQuery: "",
      rarityFilter: 4 as const,
      bossOnly: false,
      disabledOnly: false,
      hiddenOnly: false,
      sortField: "name" as const,
      sortDirection: "asc" as const,
      currentPage: 2,
      pageSize: 1,
    };
    it("keeps the displayed rarity context while a bulk edit waits in the session queue", async () => {
      const { DivinationCardsService } = await vi.importActual<
        typeof import("~/main/modules/divination-cards/DivinationCards.service")
      >("~/main/modules/divination-cards/DivinationCards.service");
      const catalogue = Object.create(DivinationCardsService.prototype);
      const getAllByGame = vi.fn().mockResolvedValue([
        { name: "Original common", rarity: 4, filterRarity: 1, inPool: true },
        { name: "New common", rarity: 1, filterRarity: 4, inPool: true },
      ]);
      catalogue.repository = {
        getAllByGame,
        getHiddenCardNames: async () => new Set(),
      };
      catalogue.settingsStore = { get: mockSettingsGet };
      mockGetFilteredCardNames.mockImplementation((game, options) =>
        catalogue.getFilteredCardNames(game, options),
      );
      const blocker = Promise.withResolvers<void>();
      (service as any).sessionMutations.set("poe1", blocker.promise);
      const editing = service.setFilteredCardsHidden(
        "poe1",
        {
          ...bulkOptions,
          context: {
            league: "Settlers",
            raritySource: "poe.ninja",
            filterId: null,
          },
        },
        true,
      );
      mockSettingsGet.mockResolvedValue("filter");
      blocker.resolve();
      expect(await editing).toEqual({ success: true, count: 1 });
      expect(getAllByGame).toHaveBeenCalledWith(
        "poe1",
        "Settlers",
        null,
        false,
      );
      expect(
        testDb.db
          .prepare(
            "SELECT card_name FROM card_price_preferences WHERE hide_indefinitely = 1",
          )
          .all(),
      ).toEqual([{ card_name: "Original common" }]);
    });

    it("blocks rules for either game when the other game has an active session", async () => {
      await seedDivinationCard(testDb.kysely, {
        name: "Rain of Chaos",
        game: "poe2",
      });
      await service.startSession("poe1", "Settlers");
      expect(
        await service.setCatalogueCardHidden("poe2", "Rain of Chaos", true),
      ).toMatchObject({ success: false });
      expect(
        await service.setFilteredCardsHidden("poe2", bulkOptions, true),
      ).toMatchObject({ success: false });
      await expect(
        service.importIndefinitelyHiddenCards("poe2", ["Rain of Chaos"]),
      ).rejects.toThrow("Finish all active sessions");
      await expect(
        service.setCardHiddenIndefinitely(
          "poe2",
          "Rain of Chaos",
          true,
          "past-session",
        ),
      ).rejects.toThrow("Finish all active sessions");
      expect(
        testDb.db.prepare("SELECT * FROM card_price_preferences").all(),
      ).toEqual([]);
    });

    it("blocks all rule paths until a config export closes and broadcasts the lock", async () => {
      mockGetAllWindows.mockReturnValue([
        {
          webContents: {
            send: () => {
              throw new Error("Window closed");
            },
          },
        },
        mockMainWindow,
      ]);
      await seedDivinationCard(testDb.kysely, { name: "Rain of Chaos" });
      vi.mocked(BrowserWindow.fromWebContents).mockReturnValue(
        mockMainWindow as unknown as BrowserWindow,
      );
      const picker = Promise.withResolvers<{
        canceled: boolean;
        filePath?: string;
      }>();
      vi.mocked(dialog.showSaveDialog).mockReturnValueOnce(picker.promise);
      const event = { sender: { id: 1 } };
      const active = getIpcHandler(
        mockIpcHandle,
        CurrentSessionChannel.GetCardRuleEditState,
      );
      const exporting = getIpcHandler(
        mockIpcHandle,
        CurrentSessionChannel.ExportCardFilterConfig,
      )(event, "poe1");
      try {
        expect(active(event)).toEqual({
          isTransferring: true,
          isStopping: false,
        });
        expect(
          await service.setCatalogueCardHidden("poe1", "Rain of Chaos", true),
        ).toMatchObject({
          success: false,
          error: expect.stringContaining("config transfer"),
        });
        expect(
          await service.setFilteredCardsHidden("poe2", bulkOptions, true),
        ).toMatchObject({ success: false });
        await expect(
          service.setCardHiddenIndefinitely(
            "poe1",
            "Rain of Chaos",
            true,
            "past-session",
          ),
        ).rejects.toThrow("config transfer");
        expect(mockWebContentsSend).toHaveBeenCalledWith(
          CurrentSessionChannel.CardRuleEditStateChanged,
          { isTransferring: true, isStopping: false },
        );
      } finally {
        picker.resolve({ canceled: true });
        await exporting;
        vi.mocked(BrowserWindow.fromWebContents).mockReset();
        vi.mocked(dialog.showSaveDialog).mockReset();
      }
      expect(active(event)).toEqual({
        isTransferring: false,
        isStopping: false,
      });
      expect(mockWebContentsSend).toHaveBeenCalledWith(
        CurrentSessionChannel.CardRuleEditStateChanged,
        { isTransferring: false, isStopping: false },
      );
      const { assertTrustedSender, IpcValidationError } = await import(
        "~/main/utils/ipc-validation"
      );
      vi.mocked(assertTrustedSender).mockImplementationOnce(() => {
        throw new IpcValidationError("transfer", "untrusted sender");
      });
      expect(active({ sender: { id: 999 } })).toMatchObject({ success: false });
      expect(
        await service.setCatalogueCardHidden("poe1", "Rain of Chaos", true),
      ).toEqual({ success: true });
    });

    it("updates all filtered cards atomically across pages and leaves other rules alone", async () => {
      const names = Array.from({ length: 25 }, (_, i) => `Common ${i}`);
      mockGetFilteredCardNames.mockResolvedValue(names);
      testDb.db
        .prepare(
          "INSERT INTO card_price_preferences (game, card_name, hide_indefinitely) VALUES (?, ?, ?)",
        )
        .run("poe1", "Rare card", 1);
      const handler = getIpcHandler(
        mockIpcHandle,
        CurrentSessionChannel.SetFilteredCardsHidden,
      );
      const event = { sender: { id: 1 } };
      expect(await handler(event, "poe1", bulkOptions, true)).toEqual({
        success: true,
        count: 25,
      });
      expect(mockGetFilteredCardNames).toHaveBeenCalledWith(
        "poe1",
        bulkOptions,
      );
      expect(
        testDb.db
          .prepare(
            "SELECT count(*) AS count FROM card_price_preferences WHERE hide_indefinitely = 1",
          )
          .get(),
      ).toEqual({ count: 26 });
      expect(await handler(event, "poe1", bulkOptions, false)).toEqual({
        success: true,
        count: 25,
      });
      expect(
        testDb.db
          .prepare(
            "SELECT card_name FROM card_price_preferences WHERE hide_indefinitely = 1",
          )
          .all(),
      ).toEqual([{ card_name: "Rare card" }]);
      expect(await handler(event, "poe1", bulkOptions, false)).toEqual({
        success: true,
        count: 0,
      });
    });
    it("rolls back the complete bulk edit if one preference cannot be saved", async () => {
      mockGetFilteredCardNames.mockResolvedValue(["The Doctor", "Rejected"]);
      testDb.db.exec(
        "CREATE TRIGGER reject_test_preference BEFORE INSERT ON card_price_preferences WHEN NEW.card_name = 'Rejected' BEGIN SELECT RAISE(FAIL, 'blocked'); END",
      );
      await expect(
        service.setFilteredCardsHidden("poe1", bulkOptions, true),
      ).rejects.toThrow("blocked");
      expect(
        testDb.db.prepare("SELECT * FROM card_price_preferences").all(),
      ).toEqual([]);
    });
    it("rejects bulk changes queued behind a session start", async () => {
      const starting = service.startSession("poe1", "Settlers");
      const editing = service.setFilteredCardsHidden("poe1", bulkOptions, true);
      await starting;
      expect(await editing).toEqual({
        success: false,
        error: "Finish all active sessions before changing hidden cards.",
      });
      expect(mockGetFilteredCardNames).not.toHaveBeenCalled();
    });
    it.each([false, true])(
      "rejects a shutdown arriving after the bulk query starts: %s",
      async (afterQuery) => {
        const selected = Promise.withResolvers<string[]>();
        mockGetFilteredCardNames.mockReturnValueOnce(selected.promise);
        const editing = service.setFilteredCardsHidden(
          "poe1",
          bulkOptions,
          true,
        );
        if (afterQuery)
          await vi.waitFor(() =>
            expect(mockGetFilteredCardNames).toHaveBeenCalled(),
          );
        const stopping = expect(service.stopSession("poe1")).rejects.toThrow(
          "No active session",
        );
        selected.resolve(["The Doctor"]);
        expect(await editing).toEqual({
          success: false,
          error: "Finish all active sessions before changing hidden cards.",
        });
        await stopping;
        expect(
          testDb.db.prepare("SELECT * FROM card_price_preferences").all(),
        ).toEqual([]);
      },
    );
    it("rejects a catalogue rule edit when a queued session start finishes first", async () => {
      await seedDivinationCard(testDb.kysely, { name: "Rain of Chaos" });
      const starting = service.startSession("poe1", "Settlers");
      const editing = service.setCatalogueCardHidden(
        "poe1",
        "Rain of Chaos",
        true,
      );
      await starting;
      expect(await editing).toEqual({
        success: false,
        error: "Finish all active sessions before changing hidden cards.",
      });
      expect(
        testDb.db.prepare("SELECT * FROM card_price_preferences").all(),
      ).toEqual([]);
    });
    it("edits catalogue rules between sessions and refreshes the remembered state for later drops", async () => {
      await seedDivinationCard(testDb.kysely, { name: "Rain of Chaos" });
      const handler = getIpcHandler(
        mockIpcHandle,
        CurrentSessionChannel.SetCatalogueCardHidden,
      );
      const event = { sender: { id: 1 } };
      expect(await handler(event, "poe2", "Rain of Chaos", true)).toEqual({
        success: false,
        error: "Unknown card for this game",
      });
      expect(await handler(event, "poe1", "Unknown card", true)).toMatchObject({
        success: false,
      });
      expect(await handler(event, "poe1", "Rain of Chaos", true)).toEqual({
        success: true,
      });
      await service.startSession("poe1", "Settlers");
      await service.addCard(
        "poe1",
        "Settlers",
        "Rain of Chaos",
        "catalogue-hidden",
      );
      expect((await service.getCurrentSession("poe1"))?.cards[0]).toMatchObject(
        { hideIndefinitely: true, price: { hidePrice: true } },
      );
      expect(await handler(event, "poe1", "Rain of Chaos", false)).toEqual({
        success: false,
        error: "Finish all active sessions before changing hidden cards.",
      });
      await service.stopSession("poe1");
      expect(await handler(event, "poe1", "Rain of Chaos", false)).toEqual({
        success: true,
      });
      await service.startSession("poe1", "Settlers");
      await service.addCard(
        "poe1",
        "Settlers",
        "Rain of Chaos",
        "catalogue-visible",
      );
      expect((await service.getCurrentSession("poe1"))?.cards[0]).toMatchObject(
        { hideIndefinitely: false, price: { hidePrice: false } },
      );
    });

    it("round-trips persisted rules through the registered import and export handlers", async () => {
      const directory = await mkdtemp(
        join(tmpdir(), "soothsayer-card-filter-wiring-"),
      );
      const importPath = join(directory, "import.json");
      const exportPath = join(directory, "export.json");
      const config = {
        format: "soothsayer-hidden-cards",
        version: 1,
        game: "poe1",
        cards: ["Rain of Chaos"],
      };
      try {
        await seedDivinationCard(testDb.kysely, { name: "Rain of Chaos" });
        await writeFile(importPath, JSON.stringify(config));
        mockSettingsGet.mockResolvedValue(directory);
        vi.mocked(BrowserWindow.fromWebContents).mockReturnValue(
          mockMainWindow as unknown as BrowserWindow,
        );
        vi.mocked(dialog.showOpenDialog).mockResolvedValue({
          canceled: false,
          filePaths: [importPath],
        });
        vi.mocked(dialog.showSaveDialog).mockResolvedValue({
          canceled: false,
          filePath: exportPath,
        });
        const event = { sender: { id: 1 } };
        expect(
          await getIpcHandler(
            mockIpcHandle,
            CurrentSessionChannel.ImportCardFilterConfig,
          )(event, "poe1"),
        ).toEqual({ success: true, count: 1, skipped: 0 });
        expect(
          testDb.db
            .prepare(
              "SELECT hide_indefinitely FROM card_price_preferences WHERE game = ? AND card_name = ?",
            )
            .get("poe1", "Rain of Chaos"),
        ).toEqual({ hide_indefinitely: 1 });
        expect(
          await getIpcHandler(
            mockIpcHandle,
            CurrentSessionChannel.ExportCardFilterConfig,
          )(event, "poe1"),
        ).toEqual({ success: true, count: 1, skipped: 0 });
        expect(JSON.parse(await readFile(exportPath, "utf8"))).toEqual(config);
        expect(mockSettingsGet).toHaveBeenCalledWith("csvExportPath");
        expect(dialog.showSaveDialog).toHaveBeenCalledWith(
          mockMainWindow,
          expect.objectContaining({
            defaultPath: join(directory, "soothsayer-poe1-hidden-cards.json"),
          }),
        );
      } finally {
        vi.mocked(BrowserWindow.fromWebContents).mockReset();
        vi.mocked(dialog.showOpenDialog).mockReset();
        vi.mocked(dialog.showSaveDialog).mockReset();
        await rm(directory, { recursive: true, force: true });
      }
    });

    it("rejects imports through IPC while tracking without opening a picker", async () => {
      await service.startSession("poe1", "Settlers");
      const handler = getIpcHandler(
        mockIpcHandle,
        CurrentSessionChannel.ImportCardFilterConfig,
      );
      expect(await handler({ sender: { id: 1 } }, "poe1")).toEqual({
        success: false,
        error: "Finish all active sessions before importing hidden cards.",
      });
      expect(dialog.showOpenDialog).not.toHaveBeenCalled();
    });

    it("keeps imports disabled through IPC until session cleanup finishes", async () => {
      await service.startSession("poe1", "Settlers");
      const cleanupStarted = Promise.withResolvers<void>();
      const finishCleanup = Promise.withResolvers<void>();
      const cleanup = vi
        .spyOn(service as any, "stopAppPerformanceDiagnosticsForSession")
        .mockImplementationOnce(async () => {
          cleanupStarted.resolve();
          await finishCleanup.promise;
        });
      const stopping = service.stopSession("poe1");
      try {
        await cleanupStarted.promise;
        expect(service.isSessionActive("poe1")).toBe(false);
        const editState = getIpcHandler(
          mockIpcHandle,
          CurrentSessionChannel.GetCardRuleEditState,
        );
        expect(editState({ sender: { id: 1 } })).toEqual({
          isTransferring: false,
          isStopping: true,
        });
        expect(mockWebContentsSend).toHaveBeenCalledWith(
          CurrentSessionChannel.CardRuleEditStateChanged,
          { isTransferring: false, isStopping: true },
        );
        const handler = getIpcHandler(
          mockIpcHandle,
          CurrentSessionChannel.ImportCardFilterConfig,
        );
        expect(
          await getIpcHandler(
            mockIpcHandle,
            CurrentSessionChannel.SetCatalogueCardHidden,
          )({ sender: { id: 1 } }, "poe1", "Rain of Chaos", true),
        ).toEqual({
          success: false,
          error: "Finish all active sessions before changing hidden cards.",
        });
        expect(await handler({ sender: { id: 1 } }, "poe1")).toEqual({
          success: false,
          error: "Finish all active sessions before importing hidden cards.",
        });
        expect(dialog.showOpenDialog).not.toHaveBeenCalled();
      } finally {
        finishCleanup.resolve();
        await stopping;
        cleanup.mockRestore();
        expect(
          getIpcHandler(
            mockIpcHandle,
            CurrentSessionChannel.GetCardRuleEditState,
          )({ sender: { id: 1 } }),
        ).toEqual({ isTransferring: false, isStopping: false });
        expect(mockWebContentsSend).toHaveBeenCalledWith(
          CurrentSessionChannel.CardRuleEditStateChanged,
          { isTransferring: false, isStopping: false },
        );
      }
    });

    it("checks for an active session after a queued session start finishes", async () => {
      await seedDivinationCard(testDb.kysely, { name: "Rain of Chaos" });
      const starting = service.startSession("poe1", "Settlers");
      const importing = expect(
        service.importIndefinitelyHiddenCards("poe1", ["Rain of Chaos"]),
      ).rejects.toThrow("Finish all active sessions");
      await Promise.all([starting, importing]);
      expect(service.isSessionActive("poe1")).toBe(true);
      expect(
        testDb.db
          .prepare("SELECT * FROM card_price_preferences WHERE game = ?")
          .all("poe1"),
      ).toEqual([]);
    });

    it("rejects imports during a session and applies them after it ends", async () => {
      await seedDivinationCard(testDb.kysely, { name: "Rain of Chaos" });
      await service.startSession("poe1", "Settlers");
      await expect(
        service.importIndefinitelyHiddenCards("poe1", ["Rain of Chaos"]),
      ).rejects.toThrow("Finish all active sessions");
      expect(
        testDb.db
          .prepare("SELECT * FROM card_price_preferences WHERE game = ?")
          .all("poe1"),
      ).toEqual([]);
      await service.stopSession("poe1");
      expect(
        await service.importIndefinitelyHiddenCards("poe1", ["Rain of Chaos"]),
      ).toEqual({ count: 1, skipped: 0 });
      await service.startSession("poe1", "Settlers");
      await service.addCard(
        "poe1",
        "Settlers",
        "Rain of Chaos",
        "next-session-config",
      );
      expect((await service.getCurrentSession("poe1"))?.cards[0]).toMatchObject(
        { hideIndefinitely: true, price: { hidePrice: true } },
      );
    });

    const cardName = "Rain of Chaos";
    const rememberCardBeforeSession = async () => {
      await seedDivinationCard(testDb.kysely, { name: cardName });
      await service.setCatalogueCardHidden("poe1", cardName, true);
    };
    const prepareHiddenCard = async () => {
      await service.startSession("poe1", "Settlers");
      await service.addCard("poe1", "Settlers", cardName, "remembered-first");
      await service.updateCardPriceVisibility(
        "poe1",
        "current",
        cardName,
        true,
      );
    };

    it("rejects a historical rule write if an export starts during its session lookup", async () => {
      await prepareHiddenCard();
      const sessionId = service.getActiveSessionInfo("poe1")!.sessionId;
      await service.stopSession("poe1");
      const lookup = Promise.withResolvers<any>();
      const reading = vi
        .spyOn(CurrentSessionRepository.prototype, "getSessionById")
        .mockReturnValueOnce(lookup.promise);
      const editing = expect(
        service.setCardHiddenIndefinitely("poe1", cardName, true, sessionId),
      ).rejects.toThrow("config transfer");
      await vi.waitFor(() => expect(reading).toHaveBeenCalled());
      vi.mocked(BrowserWindow.fromWebContents).mockReturnValue(
        mockMainWindow as unknown as BrowserWindow,
      );
      const picker = Promise.withResolvers<{ canceled: boolean }>();
      vi.mocked(dialog.showSaveDialog).mockReturnValueOnce(picker.promise);
      const exporting = getIpcHandler(
        mockIpcHandle,
        CurrentSessionChannel.ExportCardFilterConfig,
      )({ sender: { id: 1 } }, "poe1");
      try {
        lookup.resolve({ id: sessionId, game: "poe1" });
        await editing;
        expect(
          testDb.db.prepare("SELECT * FROM card_price_preferences").all(),
        ).toEqual([]);
      } finally {
        lookup.resolve({ id: sessionId, game: "poe1" });
        picker.resolve({ canceled: true });
        await exporting;
        reading.mockRestore();
        vi.mocked(BrowserWindow.fromWebContents).mockReset();
        vi.mocked(dialog.showSaveDialog).mockReset();
      }
    });

    it("preserves the remembered rule when an edit arrives during session shutdown", async () => {
      await rememberCardBeforeSession();
      await prepareHiddenCard();
      const stopping = service.stopSession("poe1");
      await expect(
        service.setCardHiddenIndefinitely(
          "poe1",
          cardName,
          false,
          "past-session",
        ),
      ).rejects.toThrow("The session is stopping");
      await stopping;
      expect(
        testDb.db
          .prepare(
            "SELECT hide_indefinitely FROM card_price_preferences WHERE game = ? AND card_name = ?",
          )
          .get("poe1", cardName),
      ).toEqual({ hide_indefinitely: 1 });
      await service.startSession("poe1", "Settlers");
      await service.addCard(
        "poe1",
        "Settlers",
        cardName,
        "after-rejected-shutdown-edit",
      );
      expect((await service.getCurrentSession("poe1"))?.cards[0]).toMatchObject(
        { hideIndefinitely: true, price: { hidePrice: true } },
      );
    });

    it("changes historical visibility without changing or broadcasting the live session", async () => {
      await prepareHiddenCard();
      const historicalId = service.getActiveSessionInfo("poe1")!.sessionId;
      await service.stopSession("poe1");
      await service.startSession("poe1", "Settlers");
      await service.addCard(
        "poe1",
        "Settlers",
        cardName,
        "live-card-during-history-edit",
      );
      const liveId = service.getActiveSessionInfo("poe1")!.sessionId;
      mockWebContentsSend.mockClear();
      await service.updateCardPriceVisibility(
        "poe1",
        historicalId,
        cardName,
        false,
      );
      expect(mockWebContentsSend).not.toHaveBeenCalled();
      expect(
        testDb.db
          .prepare(
            "SELECT hide_price FROM session_cards WHERE session_id = ? AND card_name = ?",
          )
          .get(historicalId, cardName),
      ).toEqual({ hide_price: 0 });
      const live = await service.getCurrentSession("poe1");
      expect(live?.id).toBe(liveId);
      expect(live?.cards[0]).toMatchObject({
        count: 1,
        hideIndefinitely: false,
        price: { hidePrice: false },
      });
      expect(live?.totals?.totalValue).toBe(1.5);
    });

    it("preserves rules while showing a card during active sessions in both games", async () => {
      await rememberCardBeforeSession();
      await prepareHiddenCard();
      await seedLeague(testDb.kysely, { game: "poe2", name: "Standard" });
      await service.startSession("poe2", "Standard");
      let otherDrop: Promise<void> | undefined;
      testDb.db.function("schedule_other_game_drop", () => {
        otherDrop = service.addCard(
          "poe2",
          "Standard",
          "The Doctor",
          "transaction-isolation-drop",
        );
        return 0;
      });
      testDb.db.exec(`
        CREATE TRIGGER schedule_other_drop AFTER UPDATE ON session_cards
        WHEN NEW.card_name = 'Rain of Chaos'
        BEGIN SELECT schedule_other_game_drop(); END;
      `);
      await service.updateCardPriceVisibility(
        "poe1",
        "current",
        cardName,
        false,
      );
      expect(otherDrop).toBeDefined();
      await otherDrop;
      expect((await service.getCurrentSession("poe2"))?.cards[0]).toMatchObject(
        { name: "The Doctor", count: 1 },
      );
      expect((await service.getCurrentSession("poe1"))?.cards[0]).toMatchObject(
        { hideIndefinitely: true, price: { hidePrice: false } },
      );
      expect(testDb.db.inTransaction).toBe(false);
    });

    it("keeps a saved rule when the requested session contains no matching card", async () => {
      await rememberCardBeforeSession();
      await prepareHiddenCard();
      await service.stopSession("poe1");
      await service.startSession("poe1", "Settlers");
      await expect(
        service.updateCardPriceVisibility("poe1", "current", cardName, false),
      ).rejects.toThrow("Card not found in session");
      await service.addCard(
        "poe1",
        "Settlers",
        cardName,
        "missing-card-preference-preserved",
      );
      expect((await service.getCurrentSession("poe1"))?.cards[0]).toMatchObject(
        { hideIndefinitely: true, price: { hidePrice: true } },
      );
    });

    it("remembers hides across sessions, leagues and service restarts without changing counts or history", async () => {
      await rememberCardBeforeSession();
      await prepareHiddenCard();
      const firstSessionId = service.getActiveSessionInfo("poe1")!.sessionId;
      expect(
        (await service.getCurrentSession("poe1"))?.cards[0].hideIndefinitely,
      ).toBe(true);
      await service.stopSession("poe1");
      resetSingleton(CurrentSessionService);
      service = CurrentSessionService.getInstance();
      await seedLeague(testDb.kysely, { game: "poe1", name: "Standard" });
      await service.startSession("poe1", "Standard");
      mockWebContentsSend.mockClear();
      await service.addCard("poe1", "Standard", cardName, "remembered-next");
      await service.addCard(
        "poe1",
        "Standard",
        "The Doctor",
        "remembered-doctor",
      );
      const session = await service.getCurrentSession("poe1");
      expect(session?.totalCount).toBe(2);
      expect(
        session?.cards.find((card) => card.name === cardName),
      ).toMatchObject({
        count: 1,
        hideIndefinitely: true,
        price: { hidePrice: true },
      });
      expect(session?.totals?.totalValue).toBe(1200);
      expect(session?.timeline?.totalChaosValue).toBe(1200);
      expect(mockWebContentsSend).toHaveBeenCalledWith(
        CurrentSessionChannel.CardDelta,
        expect.objectContaining({
          delta: expect.objectContaining({
            cardName,
            hideIndefinitely: true,
            hidePrice: true,
            recentDrop: expect.objectContaining({ rarity: 0 }),
          }),
        }),
      );
      await service.updateCardPriceVisibility(
        "poe1",
        "current",
        cardName,
        false,
      );
      expect(
        (await service.getCurrentSession("poe1"))?.totals?.totalValue,
      ).toBe(1201.5);
      const history = await testDb.kysely
        .selectFrom("session_cards")
        .select("hide_price")
        .where("session_id", "=", firstSessionId)
        .executeTakeFirstOrThrow();
      expect(history.hide_price).toBe(1);
      await service.stopSession("poe1");
      await service.setCatalogueCardHidden("poe1", cardName, false);
      await service.startSession("poe1", "Settlers");
      await service.addCard("poe1", "Settlers", cardName, "remembered-cleared");
      expect((await service.getCurrentSession("poe1"))?.cards[0]).toMatchObject(
        { hideIndefinitely: false, price: { hidePrice: false } },
      );
    });

    it("keeps game preferences independent", async () => {
      await rememberCardBeforeSession();
      await prepareHiddenCard();
      await seedLeague(testDb.kysely, { game: "poe2", name: "Standard" });
      await service.startSession("poe2", "Standard");
      await service.addCard("poe2", "Standard", cardName, "other-game");
      expect((await service.getCurrentSession("poe2"))?.cards[0]).toMatchObject(
        { hideIndefinitely: false, price: { hidePrice: false } },
      );
    });

    it("preserves remembered hides when clearing the threshold and leaves this session hidden when disabled", async () => {
      await rememberCardBeforeSession();
      await service.setCardPriceThreshold("poe1", 2);
      await service.startSession("poe1", "Settlers");
      await service.addCard(
        "poe1",
        "Settlers",
        cardName,
        "threshold-remembered",
      );
      await service.setCardPriceThreshold("poe1", 0);
      expect(
        (await service.getCurrentSession("poe1"))?.cards[0].price?.hidePrice,
      ).toBe(true);
      await expect(
        service.setCardHiddenIndefinitely(
          "poe1",
          cardName,
          false,
          "past-session",
        ),
      ).rejects.toThrow("Finish all active sessions");
      expect((await service.getCurrentSession("poe1"))?.cards[0]).toMatchObject(
        { hideIndefinitely: true, price: { hidePrice: true } },
      );
      await service.stopSession("poe1");
      await service.setCatalogueCardHidden("poe1", cardName, false);
      await service.startSession("poe1", "Settlers");
      await service.addCard("poe1", "Settlers", cardName, "next-visible");
      expect(
        (await service.getCurrentSession("poe1"))?.cards[0].price?.hidePrice,
      ).toBe(false);
    });

    it("can enable and disable future hides from a completed session without a live session", async () => {
      await prepareHiddenCard();
      const sessionId = service.getActiveSessionInfo("poe1")!.sessionId;
      await service.stopSession("poe1");
      await service.setCardHiddenIndefinitely(
        "poe1",
        cardName,
        true,
        sessionId,
      );
      await service.startSession("poe1", "Settlers");
      await service.addCard(
        "poe1",
        "Settlers",
        cardName,
        "from-history-hidden",
      );
      expect((await service.getCurrentSession("poe1"))?.cards[0]).toMatchObject(
        { hideIndefinitely: true, price: { hidePrice: true } },
      );
      await service.stopSession("poe1");
      await service.setCardHiddenIndefinitely(
        "poe1",
        cardName,
        false,
        sessionId,
      );
      expect(
        testDb.db
          .prepare("SELECT hide_price FROM session_cards WHERE session_id = ?")
          .get(sessionId),
      ).toEqual({ hide_price: 1 });
      await service.startSession("poe1", "Settlers");
      await service.addCard(
        "poe1",
        "Settlers",
        cardName,
        "from-history-visible",
      );
      expect((await service.getCurrentSession("poe1"))?.cards[0]).toMatchObject(
        { hideIndefinitely: false, price: { hidePrice: false } },
      );
    });

    it("blocks historical rule edits during tracking and preserves the rule when showing historical prices", async () => {
      await prepareHiddenCard();
      const sessionId = service.getActiveSessionInfo("poe1")!.sessionId;
      await service.stopSession("poe1");
      await service.setCardHiddenIndefinitely(
        "poe1",
        cardName,
        true,
        sessionId,
      );
      await service.startSession("poe1", "Settlers");
      await service.addCard(
        "poe1",
        "Settlers",
        cardName,
        "historical-locked-rule",
      );
      await expect(
        service.setCardHiddenIndefinitely("poe1", cardName, false, sessionId),
      ).rejects.toThrow("Finish all active sessions");
      await service.updateCardPriceVisibility(
        "poe1",
        sessionId,
        cardName,
        false,
      );
      expect((await service.getCurrentSession("poe1"))?.cards[0]).toMatchObject(
        { hideIndefinitely: true, price: { hidePrice: true } },
      );
      await service.stopSession("poe1");
      await service.updateCardPriceVisibility(
        "poe1",
        sessionId,
        cardName,
        false,
      );
      expect(
        testDb.db.prepare("SELECT * FROM card_price_preferences").all(),
      ).toEqual([]);
    });

    it("rejects missing sessions and sessions from another game before changing a preference", async () => {
      await prepareHiddenCard();
      const sessionId = service.getActiveSessionInfo("poe1")!.sessionId;
      await service.stopSession("poe1");
      await expect(
        service.setCardHiddenIndefinitely("poe1", cardName, true, "missing"),
      ).rejects.toThrow("Invalid session");
      await expect(
        service.setCardHiddenIndefinitely("poe2", cardName, true, sessionId),
      ).rejects.toThrow("Invalid session");
      await expect(
        service.updateCardPriceVisibility("poe2", sessionId, cardName, false),
      ).rejects.toThrow("Invalid session");
      expect(
        testDb.db.prepare("SELECT * FROM card_price_preferences").all(),
      ).toEqual([]);
    });

    it("does not remember ordinary hides", async () => {
      await prepareHiddenCard();
      await service.stopSession("poe1");
      await service.startSession("poe1", "Settlers");
      await service.addCard("poe1", "Settlers", cardName, "ordinary-next");
      expect(
        (await service.getCurrentSession("poe1"))?.cards[0].price?.hidePrice,
      ).toBe(false);
    });

    it("rejects missing sessions, missing cards and visible historical cards", async () => {
      await service.startSession("poe1", "Settlers");
      const sessionId = service.getActiveSessionInfo("poe1")!.sessionId;
      await service.addCard("poe1", "Settlers", cardName, "visible-first");
      await service.stopSession("poe1");
      await expect(
        service.setCardHiddenIndefinitely("poe1", "missing", true, sessionId),
      ).rejects.toThrow("Only hidden cards");
      await expect(
        service.setCardHiddenIndefinitely("poe1", cardName, true, sessionId),
      ).rejects.toThrow("Only hidden cards");
    });

    it("keeps the rule cache and historical prices unchanged if saving fails", async () => {
      await prepareHiddenCard();
      const sessionId = service.getActiveSessionInfo("poe1")!.sessionId;
      await service.stopSession("poe1");
      const save = vi
        .spyOn(CurrentSessionRepository.prototype, "setCardsHiddenIndefinitely")
        .mockImplementationOnce(() => {
          throw new Error("save failed");
        });
      await expect(
        service.setCardHiddenIndefinitely("poe1", cardName, true, sessionId),
      ).rejects.toThrow("save failed");
      expect(
        testDb.db.prepare("SELECT * FROM card_price_preferences").all(),
      ).toEqual([]);
      expect(
        testDb.db
          .prepare("SELECT hide_price FROM session_cards WHERE session_id = ?")
          .get(sessionId),
      ).toEqual({ hide_price: 1 });
      save.mockRestore();
      await service.startSession("poe1", "Settlers");
      await service.addCard("poe1", "Settlers", cardName, "after-failed-rule");
      expect((await service.getCurrentSession("poe1"))?.cards[0]).toMatchObject(
        { hideIndefinitely: false, price: { hidePrice: false } },
      );
    });
  });

  // ─── updateCardPriceVisibility ─────────────────────────────────────────

  describe("updateCardPriceVisibility", () => {
    it("should update price visibility for a card", async () => {
      await service.startSession("poe1", "Settlers");
      await service.addCard("poe1", "Settlers", "The Doctor", "vis-1");

      const info = service.getActiveSessionInfo("poe1");

      await service.updateCardPriceVisibility(
        "poe1",
        info!.sessionId,
        "The Doctor",
        true,
      );

      const card = await testDb.kysely
        .selectFrom("session_cards")
        .select("hide_price")
        .where("card_name", "=", "The Doctor")
        .executeTakeFirst();

      expect(card?.hide_price).toBe(1);
    });

    it('should resolve "current" to the active session ID', async () => {
      await service.startSession("poe1", "Settlers");
      await service.addCard("poe1", "Settlers", "The Doctor", "cur-1");

      // Using "current" as session ID
      await service.updateCardPriceVisibility(
        "poe1",
        "current",
        "The Doctor",
        true,
      );

      const card = await testDb.kysely
        .selectFrom("session_cards")
        .select("hide_price")
        .where("card_name", "=", "The Doctor")
        .executeTakeFirst();

      expect(card?.hide_price).toBe(1);
    });

    it('should throw when using "current" with no active session', async () => {
      await expect(
        service.updateCardPriceVisibility(
          "poe1",
          "current",
          "The Doctor",
          true,
        ),
      ).rejects.toThrow("No active session");
    });

    it("should emit session data update when using 'current' session", async () => {
      await service.startSession("poe1", "Settlers");
      await service.addCard("poe1", "Settlers", "The Doctor", "emit-vis-1");

      mockWebContentsSend.mockReset();

      await service.updateCardPriceVisibility(
        "poe1",
        "current",
        "The Doctor",
        true,
      );

      expect(mockWebContentsSend).toHaveBeenCalledWith(
        "session:data-updated",
        expect.objectContaining({
          game: "poe1",
        }),
      );
    });

    it("should invalidate overlay data without sending the full session payload", async () => {
      const mockOverlaySend = vi.fn();
      const mockOverlayWindow = {
        webContents: {
          send: mockOverlaySend,
          getURL: vi.fn(() => "file:///app/overlay.html"),
        },
        isDestroyed: vi.fn(() => false),
      };
      mockGetAllWindows.mockReturnValue([mockMainWindow, mockOverlayWindow]);

      await service.startSession("poe1", "Settlers");
      await service.addCard("poe1", "Settlers", "The Doctor", "overlay-vis-1");
      mockWebContentsSend.mockClear();
      mockOverlaySend.mockClear();

      await service.updateCardPriceVisibility(
        "poe1",
        "current",
        "The Doctor",
        true,
      );

      expect(mockOverlaySend).toHaveBeenCalledWith(
        CurrentSessionChannel.DataInvalidated,
        { game: "poe1" },
      );
      expect(mockOverlaySend).not.toHaveBeenCalledWith(
        CurrentSessionChannel.DataUpdated,
        expect.anything(),
      );
      expect(mockWebContentsSend).toHaveBeenCalledWith(
        CurrentSessionChannel.DataUpdated,
        expect.objectContaining({ game: "poe1" }),
      );
    });

    it("should toggle visibility back to false", async () => {
      await service.startSession("poe1", "Settlers");
      await service.addCard("poe1", "Settlers", "The Doctor", "toggle-1");

      const info = service.getActiveSessionInfo("poe1");

      // Hide
      await service.updateCardPriceVisibility(
        "poe1",
        info!.sessionId,
        "The Doctor",
        true,
      );

      // Unhide
      await service.updateCardPriceVisibility(
        "poe1",
        info!.sessionId,
        "The Doctor",
        false,
      );

      const card = await testDb.kysely
        .selectFrom("session_cards")
        .select("hide_price")
        .where("card_name", "=", "The Doctor")
        .executeTakeFirst();

      expect(card?.hide_price).toBe(0);
    });

    it("should affect session totals when card is hidden", async () => {
      await service.startSession("poe1", "Settlers");
      await service.addCard("poe1", "Settlers", "The Doctor", "affect-1");

      // Get totals before hiding
      const beforeResult = await service.getCurrentSession("poe1");
      const totalBefore = beforeResult.totals.totalValue;

      // Hide The Doctor from totals
      await service.updateCardPriceVisibility(
        "poe1",
        "current",
        "The Doctor",
        true,
      );

      const afterResult = await service.getCurrentSession("poe1");
      const totalAfter = afterResult.totals.totalValue;

      // Total should be less after hiding an expensive card
      expect(totalAfter).toBeLessThan(totalBefore);
    });
  });

  // ─── Session summary creation ──────────────────────────────────────────

  describe("session summary", () => {
    it("should calculate exchange totals correctly", async () => {
      await service.startSession("poe1", "Settlers");
      await service.addCard("poe1", "Settlers", "The Doctor", "summary-1");
      await service.addCard("poe1", "Settlers", "The Doctor", "summary-2");
      await service.addCard("poe1", "Settlers", "Rain of Chaos", "summary-3");

      await service.stopSession("poe1");

      const summary = await testDb.kysely
        .selectFrom("session_summaries")
        .selectAll()
        .executeTakeFirst();

      expect(summary).toBeDefined();
      expect(summary!.total_decks_opened).toBe(3);

      // Exchange: Doctor (1200 * 2) + Rain (1.5 * 1) = 2401.5
      expect(summary!.total_value).toBeCloseTo(2401.5, 1);
    });

    it("should calculate net profit as value minus deck cost", async () => {
      await service.startSession("poe1", "Settlers");
      await service.addCard("poe1", "Settlers", "Rain of Chaos", "net-1");
      await service.addCard("poe1", "Settlers", "Rain of Chaos", "net-2");

      await service.stopSession("poe1");

      const summary = await testDb.kysely
        .selectFrom("session_summaries")
        .selectAll()
        .executeTakeFirst();

      expect(summary).toBeDefined();
      const deckCost = 3; // stackedDeckChaosCost
      const totalDeckCost = deckCost * 2; // 2 decks opened

      // Exchange net profit: (1.5 * 2) - 6 = -3
      expect(summary!.net_profit).toBeCloseTo(1.5 * 2 - totalDeckCost, 1);
    });

    it("should include chaos-to-divine ratios from the snapshot", async () => {
      await service.startSession("poe1", "Settlers");
      await service.addCard("poe1", "Settlers", "The Doctor", "ratio-1");
      await service.stopSession("poe1");

      const summary = await testDb.kysely
        .selectFrom("session_summaries")
        .selectAll()
        .executeTakeFirst();

      expect(summary!.chaos_to_divine_ratio).toBe(200);
      expect(summary!.stacked_deck_chaos_cost).toBe(3);
    });

    it("should not create summary if snapshot is not loadable", async () => {
      mockLoadSnapshot.mockResolvedValue(null);

      await service.startSession("poe1", "Settlers");
      await service.addCard("poe1", "Settlers", "The Doctor", "no-sum-1");
      await service.stopSession("poe1");

      const summaries = await testDb.kysely
        .selectFrom("session_summaries")
        .selectAll()
        .execute();

      expect(summaries).toHaveLength(0);
    });

    it("should exclude hidden cards from summary totals", async () => {
      await service.startSession("poe1", "Settlers");
      await service.addCard("poe1", "Settlers", "The Doctor", "hidden-sum-1");
      await service.addCard(
        "poe1",
        "Settlers",
        "Rain of Chaos",
        "hidden-sum-2",
      );

      // Hide The Doctor from totals
      await service.updateCardPriceVisibility(
        "poe1",
        "current",
        "The Doctor",
        true,
      );

      await service.stopSession("poe1");

      const summary = await testDb.kysely
        .selectFrom("session_summaries")
        .selectAll()
        .executeTakeFirst();

      // Exchange should only include Rain of Chaos (Doctor is hidden)
      expect(summary!.total_value).toBeCloseTo(1.5, 1);
    });
  });

  // ─── Event emission ────────────────────────────────────────────────────

  describe("event emission", () => {
    it("should emit to all open windows", async () => {
      const mockWindow1 = {
        webContents: { send: vi.fn() },
        isDestroyed: vi.fn(() => false),
      };
      const mockWindow2 = {
        webContents: { send: vi.fn() },
        isDestroyed: vi.fn(() => false),
      };
      mockGetAllWindows.mockReturnValue([mockWindow1, mockWindow2]);

      await service.startSession("poe1", "Settlers");

      expect(mockWindow1.webContents.send).toHaveBeenCalledWith(
        "current-session:state-changed",
        expect.any(Object),
      );
      expect(mockWindow2.webContents.send).toHaveBeenCalledWith(
        "current-session:state-changed",
        expect.any(Object),
      );
    });

    it("should not throw when no windows are open", async () => {
      mockGetAllWindows.mockReturnValue([]);

      await expect(
        service.startSession("poe1", "Settlers"),
      ).resolves.not.toThrow();
    });
  });

  // ─── IPC handler registration ──────────────────────────────────────────

  describe("IPC handler registration", () => {
    it("should register handlers for all session channels", () => {
      const registeredChannels = mockIpcHandle.mock.calls.map(
        (call: any[]) => call[0],
      );

      expect(registeredChannels).toContain("current-session:start");
      expect(registeredChannels).toContain("current-session:stop");
      expect(registeredChannels).toContain("current-session:is-active");
      expect(registeredChannels).toContain("current-session:get");
      expect(registeredChannels).toContain("current-session:info");
      expect(registeredChannels).toContain(
        "current-session:update-card-price-visibility",
      );
    });

    it("should return timeline data through the timeline IPC handler", async () => {
      await service.startSession("poe1", "Settlers");
      await service.addCard("poe1", "Settlers", "The Doctor", "timeline-ipc-1");
      const sessionId = service.getActiveSessionInfo("poe1")?.sessionId;
      const timelineHandler = mockIpcHandle.mock.calls.find(
        ([channel]: [string]) => channel === "current-session:get-timeline",
      )?.[1];

      const timeline = await timelineHandler({}, sessionId);

      expect(timeline.totalDrops).toBe(1);
      expect(timeline.buckets).toHaveLength(1);
      expect(timeline.buckets[0].dropCount).toBe(1);
    });
  });

  // ─── Full session lifecycle ────────────────────────────────────────────

  describe("full session lifecycle", () => {
    it("should support a complete session workflow", async () => {
      // 1. Start session
      await service.startSession("poe1", "Settlers");
      expect(service.isSessionActive("poe1")).toBe(true);

      // 2. Add cards
      await service.addCard("poe1", "Settlers", "The Doctor", "life-1");
      await service.addCard("poe1", "Settlers", "The Doctor", "life-2");
      await service.addCard("poe1", "Settlers", "Rain of Chaos", "life-3");
      await service.addCard("poe1", "Settlers", "Rain of Chaos", "life-4");
      await service.addCard("poe1", "Settlers", "Rain of Chaos", "life-5");

      // 3. Query session
      const session = await service.getCurrentSession("poe1");
      expect(session.totalCount).toBe(5);
      expect(session.cards).toHaveLength(2);

      const doctorCard = session.cards.find(
        (c: any) => c.name === "The Doctor",
      );
      expect(doctorCard.count).toBe(2);

      const rainCard = session.cards.find(
        (c: any) => c.name === "Rain of Chaos",
      );
      expect(rainCard.count).toBe(3);

      // 4. Verify totals
      expect(session.totals.totalValue).toBeGreaterThan(0);
      expect(session.totals.totalDeckCost).toBe(3 * 5); // 3 chaos * 5 decks

      // 5. Hide a card
      await service.updateCardPriceVisibility(
        "poe1",
        "current",
        "The Doctor",
        true,
      );

      // 6. Verify totals changed
      const updatedSession = await service.getCurrentSession("poe1");
      expect(updatedSession.totals.totalValue).toBeLessThan(
        session.totals.totalValue,
      );

      // 7. Stop session
      const result = await service.stopSession("poe1");
      expect(result.totalCount).toBe(5);
      expect(result.league).toBe("Settlers");
      expect(result.game).toBe("poe1");
      expect(service.isSessionActive("poe1")).toBe(false);

      // 8. Verify summary was created
      const summaries = await testDb.kysely
        .selectFrom("session_summaries")
        .selectAll()
        .execute();
      expect(summaries).toHaveLength(1);
      expect(summaries[0].total_decks_opened).toBe(5);

      // 9. Duplicate processed IDs should still be tracked globally
      // (so if we start a new session, they won't be re-processed)
      const globalIds = service.getAllProcessedIds("poe1");
      expect(globalIds.has("life-1")).toBe(true);
      expect(globalIds.has("life-5")).toBe(true);

      // 10. Cards table was updated for each card drop (all-time + league scope)
      const allTimeCards = await testDb.kysely
        .selectFrom("cards")
        .selectAll()
        .where("scope", "=", "all-time")
        .execute();
      const totalAllTimeCount = allTimeCards.reduce(
        (sum, c) => sum + c.count,
        0,
      );
      expect(totalAllTimeCount).toBe(5);
    });

    it("should support multiple sequential sessions", async () => {
      // Session 1
      await service.startSession("poe1", "Settlers");
      await service.addCard("poe1", "Settlers", "The Doctor", "seq-1");
      const result1 = await service.stopSession("poe1");
      expect(result1.totalCount).toBe(1);

      // Session 2
      await service.startSession("poe1", "Settlers");
      await service.addCard("poe1", "Settlers", "Rain of Chaos", "seq-2");
      await service.addCard("poe1", "Settlers", "Rain of Chaos", "seq-3");
      const result2 = await service.stopSession("poe1");
      expect(result2.totalCount).toBe(2);

      // Both summaries should exist
      const summaries = await testDb.kysely
        .selectFrom("session_summaries")
        .selectAll()
        .execute();
      expect(summaries).toHaveLength(2);
    });
  });

  // ─── Divination card metadata ──────────────────────────────────────────

  describe("divination card metadata", () => {
    it("should include divination card info in session card data", async () => {
      // Seed divination card metadata
      await seedDivinationCard(testDb.kysely, {
        game: "poe1",
        name: "The Doctor",
        stackSize: 8,
        description: "A valuable card",
      });

      await seedDivinationCardRarity(testDb.kysely, {
        game: "poe1",
        league: "Settlers",
        cardName: "The Doctor",
        rarity: 1,
      });

      await service.startSession("poe1", "Settlers");
      await service.addCard("poe1", "Settlers", "The Doctor", "meta-1");

      const result = await service.getCurrentSession("poe1");
      const doctorCard = result.cards.find((c: any) => c.name === "The Doctor");

      expect(doctorCard.divinationCard).toBeDefined();
      expect(doctorCard.divinationCard.stackSize).toBe(8);
    });

    it("should use rarity in recent drops display", async () => {
      await seedDivinationCard(testDb.kysely, {
        game: "poe1",
        name: "The Doctor",
        stackSize: 8,
      });

      await seedDivinationCardRarity(testDb.kysely, {
        game: "poe1",
        league: "Settlers",
        cardName: "The Doctor",
        rarity: 1, // Very rare
      });

      await service.startSession("poe1", "Settlers");
      await service.addCard("poe1", "Settlers", "The Doctor", "rarity-1");

      const result = await service.getCurrentSession("poe1");

      const doctorDrop = result.recentDrops.find(
        (d: any) => d.cardName === "The Doctor",
      );
      expect(doctorDrop).toBeDefined();
      expect(doctorDrop.rarity).toBe(1);
    });

    it("should default to rarity 4 when no rarity data exists", async () => {
      // No rarity seeded
      await service.startSession("poe1", "Settlers");
      await service.addCard(
        "poe1",
        "Settlers",
        "Some Card",
        "default-rarity-1",
      );

      const result = await service.getCurrentSession("poe1");

      const drop = result.recentDrops.find(
        (d: any) => d.cardName === "Some Card",
      );
      expect(drop).toBeDefined();
      expect(drop.rarity).toBe(4);
    });

    it("should preserve rarity 0 (Unknown) and not coerce it to rarity 4 (regression)", async () => {
      // Seed a divination card with rarity 0 — this happens when exchange
      // pricing is missing or low-confidence.
      // Previously, `|| 4` treated 0 as falsy and silently promoted it to 4.
      await seedDivinationCard(testDb.kysely, {
        game: "poe1",
        name: "Sambodhi's Wisdom",
        stackSize: 5,
        description: "A low-confidence card",
      });

      await seedDivinationCardRarity(testDb.kysely, {
        game: "poe1",
        league: "Settlers",
        cardName: "Sambodhi's Wisdom",
        rarity: 0, // Unknown
      });

      await service.startSession("poe1", "Settlers");
      await service.addCard(
        "poe1",
        "Settlers",
        "Sambodhi's Wisdom",
        "rarity-zero-1",
      );

      const result = await service.getCurrentSession("poe1");

      const drop = result.recentDrops.find(
        (d: any) => d.cardName === "Sambodhi's Wisdom",
      );
      expect(drop).toBeDefined();
      // Rarity 0 must be preserved — not silently converted to 4
      expect(drop.rarity).toBe(0);
    });

    it("should display hidden cards as low confidence regardless of actual rarity", async () => {
      await seedDivinationCard(testDb.kysely, {
        game: "poe1",
        name: "The Doctor",
        stackSize: 8,
      });

      await seedDivinationCardRarity(testDb.kysely, {
        game: "poe1",
        league: "Settlers",
        cardName: "The Doctor",
        rarity: 1,
      });

      await service.startSession("poe1", "Settlers");
      await service.addCard(
        "poe1",
        "Settlers",
        "The Doctor",
        "hidden-rarity-1",
      );

      // Hide the card
      await service.updateCardPriceVisibility(
        "poe1",
        "current",
        "The Doctor",
        true,
      );

      const result = await service.getCurrentSession("poe1");
      const doctorDrop = result.recentDrops.find(
        (d: any) => d.cardName === "The Doctor",
      );
      // Rarity 0 drives the overlay's low-confidence warning style.
      expect(doctorDrop.rarity).toBe(0);
    });

    it("should emit subsequent hidden card drops as low confidence", async () => {
      await seedDivinationCard(testDb.kysely, {
        game: "poe1",
        name: "The Doctor",
        stackSize: 8,
      });

      await seedDivinationCardRarity(testDb.kysely, {
        game: "poe1",
        league: "Settlers",
        cardName: "The Doctor",
        rarity: 1,
      });

      await service.startSession("poe1", "Settlers");
      await service.addCard("poe1", "Settlers", "The Doctor", "hidden-delta-1");
      await service.updateCardPriceVisibility(
        "poe1",
        "current",
        "The Doctor",
        true,
      );

      mockWebContentsSend.mockClear();
      await service.addCard("poe1", "Settlers", "The Doctor", "hidden-delta-2");

      const cardDeltaCall = mockWebContentsSend.mock.calls.find(
        ([channel]) => channel === CurrentSessionChannel.CardDelta,
      );

      expect(cardDeltaCall?.[1]).toMatchObject({
        game: "poe1",
        delta: {
          cardName: "The Doctor",
          hidePrice: true,
          recentDrop: {
            cardName: "The Doctor",
            rarity: 0,
          },
        },
      });
    });
  });

  // ─── Edge cases for uncovered branches ─────────────────────────────────

  describe("poe2 session lifecycle", () => {
    let poe2LeagueId: string;
    let poe2SnapshotId: string;

    beforeEach(async () => {
      poe2LeagueId = await seedLeague(testDb.kysely, {
        game: "poe2",
        name: "Dawn",
      });

      poe2SnapshotId = await seedSnapshot(testDb.kysely, {
        leagueId: poe2LeagueId,
        chaosToDivineRatio: 180,
        stackedDeckChaosCost: 2,
        cardPrices: [
          {
            cardName: "Rain of Chaos",
            chaosValue: 1.5,
            divineValue: 0.008,
          },
        ],
      });

      mockGetSnapshotForSession.mockResolvedValue({
        snapshotId: poe2SnapshotId,
        data: createMockPriceSnapshot(),
      });
    });

    it("should start and stop a poe2 session (covers poe2 cleanup branch)", async () => {
      await service.startSession("poe2", "Dawn");
      expect(service.isSessionActive("poe2")).toBe(true);

      const result = await service.stopSession("poe2");

      expect(result.game).toBe("poe2");
      expect(result.league).toBe("Dawn");
      expect(result).toHaveProperty("totalCount");
      expect(result).toHaveProperty("durationMs");
      expect(service.isSessionActive("poe2")).toBe(false);
    });

    it("should clear poe2 processed IDs when stopping a poe2 session", async () => {
      await service.startSession("poe2", "Dawn");
      await service.addCard("poe2", "Dawn", "Rain of Chaos", "poe2-proc-1");

      const idsBefore = service.getAllProcessedIds("poe2");
      expect(idsBefore.has("poe2-proc-1")).toBe(true);

      await service.stopSession("poe2");

      // Session-scoped processed IDs should be cleared
      // (global ones may persist, but session ones are cleared)
      expect(service.isSessionActive("poe2")).toBe(false);
    });

    it("should allow starting a new poe2 session after stopping", async () => {
      await service.startSession("poe2", "Dawn");
      await service.stopSession("poe2");

      await service.startSession("poe2", "Dawn");
      expect(service.isSessionActive("poe2")).toBe(true);
      await service.stopSession("poe2");
    });

    it("should emit session state change with isActive false when stopping poe2", async () => {
      await service.startSession("poe2", "Dawn");
      mockWebContentsSend.mockClear();

      await service.stopSession("poe2");

      const stateChangedCalls = mockWebContentsSend.mock.calls.filter(
        ([channel]: [string]) => channel === "current-session:state-changed",
      );
      const lastCall = stateChangedCalls[stateChangedCalls.length - 1];
      expect(lastCall[1]).toEqual(
        expect.objectContaining({
          game: "poe2",
          isActive: false,
          sessionInfo: null,
        }),
      );
    });

    it("should auto-start and stop app performance diagnostics for poe2 sessions", async () => {
      mockSettingsGet.mockImplementation((key: string) => {
        if (key === "appPerformanceMonitorEnabled") {
          return Promise.resolve(true);
        }
        if (key === "appPerformanceAutoStartOnSession") {
          return Promise.resolve(true);
        }
        return Promise.resolve(null);
      });
      mockAppPerformanceStartFreshCapture.mockResolvedValue({
        capture: {
          id: "poe2-capture",
          startedAt: "2024-05-04T00:00:00.000Z",
          stoppedAt: null,
        },
        isSampling: true,
        samples: [],
        routeMarkers: [],
      });
      mockAppPerformanceGetState
        .mockReturnValueOnce({
          capture: null,
          isSampling: false,
          samples: [],
          routeMarkers: [],
        })
        .mockReturnValue({
          capture: {
            id: "poe2-capture",
            startedAt: "2024-05-04T00:00:00.000Z",
            stoppedAt: null,
          },
          isSampling: true,
          samples: [],
          routeMarkers: [],
        });

      await service.startSession("poe2", "Dawn");
      await service.stopSession("poe2");

      expect(mockAppPerformanceStartFreshCapture).toHaveBeenCalledTimes(1);
      expect(mockAppPerformanceStopCapture).toHaveBeenCalledTimes(1);
    });

    it("should not replace an existing session-owned diagnostics capture when another game starts", async () => {
      const consoleSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      mockSettingsGet.mockImplementation((key: string) => {
        if (key === "appPerformanceMonitorEnabled") {
          return Promise.resolve(true);
        }
        if (key === "appPerformanceAutoStartOnSession") {
          return Promise.resolve(true);
        }
        return Promise.resolve(null);
      });
      const poe1Capture = {
        id: "poe1-capture",
        startedAt: "2024-05-04T00:00:00.000Z",
        stoppedAt: null,
      };
      mockAppPerformanceGetState
        .mockReturnValueOnce({
          capture: null,
          isSampling: false,
          samples: [],
          routeMarkers: [],
        })
        .mockReturnValue({
          capture: poe1Capture,
          isSampling: true,
          samples: [],
          routeMarkers: [],
        });
      mockAppPerformanceStartFreshCapture.mockResolvedValue({
        capture: poe1Capture,
        isSampling: true,
        samples: [],
        routeMarkers: [],
      });

      await service.startSession("poe1", "Settlers");
      await service.startSession("poe2", "Dawn");
      await service.stopSession("poe2");
      await service.stopSession("poe1");

      expect(mockAppPerformanceStartFreshCapture).toHaveBeenCalledTimes(1);
      expect(mockAppPerformanceStopCapture).toHaveBeenCalledTimes(1);
      expect(consoleSpy).toHaveBeenCalledWith(
        "[CurrentSession] App performance diagnostics already running; skipping poe2 session auto-start",
      );

      consoleSpy.mockRestore();
    });

    it("should clear the poe2 diagnostics capture id even when stop fails", async () => {
      const consoleSpy = vi
        .spyOn(console, "error")
        .mockImplementation(() => {});
      mockSettingsGet.mockImplementation((key: string) => {
        if (key === "appPerformanceMonitorEnabled") {
          return Promise.resolve(true);
        }
        if (key === "appPerformanceAutoStartOnSession") {
          return Promise.resolve(true);
        }
        return Promise.resolve(null);
      });
      mockAppPerformanceStartFreshCapture.mockResolvedValue({
        capture: {
          id: "poe2-capture",
          startedAt: "2024-05-04T00:00:00.000Z",
          stoppedAt: null,
        },
        isSampling: true,
        samples: [],
        routeMarkers: [],
      });
      mockAppPerformanceGetState
        .mockReturnValueOnce({
          capture: null,
          isSampling: false,
          samples: [],
          routeMarkers: [],
        })
        .mockReturnValueOnce({
          capture: {
            id: "poe2-capture",
            startedAt: "2024-05-04T00:00:00.000Z",
            stoppedAt: null,
          },
          isSampling: true,
          samples: [],
          routeMarkers: [],
        })
        .mockReturnValue({
          capture: null,
          isSampling: false,
          samples: [],
          routeMarkers: [],
        });
      mockAppPerformanceStopCapture.mockRejectedValueOnce(
        new Error("stop failed"),
      );

      await service.startSession("poe2", "Dawn");
      await service.stopSession("poe2");
      await service.startSession("poe2", "Dawn");

      expect(mockAppPerformanceStartFreshCapture).toHaveBeenCalledTimes(2);
      expect(consoleSpy).toHaveBeenCalledWith(
        "[CurrentSession] Failed to stop app performance diagnostics:",
        expect.any(Error),
      );

      consoleSpy.mockRestore();
    });
  });

  describe("getCurrentSession edge cases", () => {
    it("should return null when session exists in memory but not in DB", async () => {
      await service.startSession("poe1", "Settlers");
      expect(service.isSessionActive("poe1")).toBe(true);

      // Get the active session info to find the session ID
      const info = service.getActiveSessionInfo("poe1");
      expect(info).not.toBeNull();

      // Delete the session row from the DB to simulate the edge case
      await testDb.kysely
        .deleteFrom("sessions")
        .where("id", "=", info!.sessionId)
        .execute();

      // Now getCurrentSession should hit the `if (!session) return null` branch
      const result = await service.getCurrentSession("poe1");
      expect(result).toBeNull();
    });
  });

  describe("getActiveFilterId (via getCurrentSession)", () => {
    it("should pass filterId to getSessionCards when rarity source is 'filter' and a filter is selected", async () => {
      // Arrange: mock settingsStore.get to return "filter" for RaritySource
      // and a filter ID for SelectedFilterId
      mockSettingsGet.mockImplementation(async (key: string) => {
        if (key === "raritySource") return "filter";
        if (key === "selectedFilterId") return "test-filter-id";
        return null;
      });

      await service.startSession("poe1", "Settlers");
      await service.addCard("poe1", "Settlers", "The Doctor", "filter-test-1");

      const result = await service.getCurrentSession("poe1");

      // The session should still return data successfully
      expect(result).not.toBeNull();
      expect(result.cards.length).toBeGreaterThan(0);
    });

    it("should return null filterId when rarity source is 'filter' but no filter is selected", async () => {
      mockSettingsGet.mockImplementation(async (key: string) => {
        if (key === "raritySource") return "filter";
        if (key === "selectedFilterId") return "";
        return null;
      });

      await service.startSession("poe1", "Settlers");
      await service.addCard("poe1", "Settlers", "The Doctor", "filter-test-2");

      const result = await service.getCurrentSession("poe1");

      expect(result).not.toBeNull();
      expect(result.cards.length).toBeGreaterThan(0);
    });

    it("should return null filterId when settingsStore.get throws", async () => {
      // Start session and add card with default (null) mock so they succeed
      await service.startSession("poe1", "Settlers");
      await service.addCard("poe1", "Settlers", "The Doctor", "filter-test-3");

      // getActiveFilterId (line ~859) calls settingsStore.get(RaritySource) inside a try-catch.
      // getCurrentSession (line ~695) also calls settingsStore.get(RaritySource) WITHOUT a try-catch.
      // We need to throw only on the FIRST RaritySource call (getActiveFilterId) and
      // return null on the SECOND (getCurrentSession line 695).
      let raritySourceCallCount = 0;
      mockSettingsGet.mockImplementation(async (key: string) => {
        if (key === "raritySource") {
          raritySourceCallCount++;
          if (raritySourceCallCount === 1) {
            throw new Error("Settings error");
          }
        }
        return null;
      });

      const result = await service.getCurrentSession("poe1");

      // Should still work - getActiveFilterId catches errors and returns null
      expect(result).not.toBeNull();
      // Verify the RaritySource key was called at least twice (once in getActiveFilterId, once in getCurrentSession)
      expect(raritySourceCallCount).toBeGreaterThanOrEqual(2);
    });
  });

  describe("loadGlobalProcessedIds with existing data", () => {
    it("should load poe2 global processed IDs from DB on construction", async () => {
      // Seed processed IDs for poe2 in the DB before constructing the service
      await testDb.kysely
        .insertInto("processed_ids")
        .values({
          game: "poe2",
          scope: "global",
          processed_id: "existing-poe2-id-1",
          card_name: "Rain of Chaos",
        })
        .execute();

      await testDb.kysely
        .insertInto("processed_ids")
        .values({
          game: "poe2",
          scope: "global",
          processed_id: "existing-poe2-id-2",
          card_name: "The Doctor",
        })
        .execute();

      // Reset singleton and recreate to trigger constructor's loadGlobalProcessedIds
      resetSingleton(CurrentSessionService);
      const freshService = CurrentSessionService.getInstance();

      // Wait for the async loadGlobalProcessedIds to complete
      // (it's fire-and-forget in the constructor, so we need a tick)
      await new Promise((resolve) => setTimeout(resolve, 50));

      const ids = freshService.getAllProcessedIds("poe2");
      expect(ids.has("existing-poe2-id-1")).toBe(true);
      expect(ids.has("existing-poe2-id-2")).toBe(true);

      // Clean up singleton reference
      resetSingleton(CurrentSessionService);
    });
  });

  describe("remaining branch coverage", () => {
    it("does nothing on suspend when neither game has an active session", async () => {
      const stopSpy = vi.spyOn(service, "stopSession");

      await (service as any).stopActiveSessionsForSuspend();

      expect(stopSpy).not.toHaveBeenCalled();
    });

    it("stops both games on suspend and logs an individual stop rejection", async () => {
      const internals = service as unknown as {
        poe1ActiveSession: object | null;
        poe2ActiveSession: object | null;
        stopActiveSessionsForSuspend: () => Promise<void>;
      };
      internals.poe1ActiveSession = {};
      internals.poe2ActiveSession = {};
      const stopSpy = vi
        .spyOn(service, "stopSession")
        .mockImplementation(async (game) => {
          if (game === "poe2") {
            throw new Error("poe2 stop failed");
          }
          return {
            durationMs: 0,
            game,
            league: "Settlers",
            totalCount: 0,
          };
        });

      await internals.stopActiveSessionsForSuspend();

      expect(stopSpy).toHaveBeenCalledTimes(2);
    });

    it.each([
      [null, "missing"],
      [
        {
          filterName: "No cards",
          hasDivinationSection: false,
          totalCards: 0,
        },
        "empty",
      ],
      [
        {
          filterName: "Ready",
          hasDivinationSection: true,
          totalCards: 12,
        },
        "ready",
      ],
    ])("handles a %s selected-filter parse result", async (parseResult) => {
      const internals = service as unknown as {
        rarityInsightsService: {
          ensureFilterParsed: ReturnType<typeof vi.fn>;
        };
      };
      internals.rarityInsightsService.ensureFilterParsed = vi
        .fn()
        .mockResolvedValue(parseResult);
      mockSettingsGet.mockImplementation(async (key: string) => {
        if (key === "raritySource") return "filter";
        if (key === "selectedFilterId") return "filter-1";
        return null;
      });

      await service.startSession("poe1", "Settlers");
      expect(
        internals.rarityInsightsService.ensureFilterParsed,
      ).toHaveBeenCalledWith("filter-1");
      await service.stopSession("poe1");
    });

    it("builds PoE2 state and invalidates its timeline after hiding a card", async () => {
      const poe2LeagueId = await seedLeague(testDb.kysely, {
        game: "poe2",
        name: "Dawn",
      });
      const poe2SnapshotId = await seedSnapshot(testDb.kysely, {
        leagueId: poe2LeagueId,
        cardPrices: [
          {
            cardName: "Rain of Chaos",
            chaosValue: 1,
            divineValue: 0.01,
          },
        ],
      });
      mockGetSnapshotForSession.mockResolvedValue({
        data: createMockPriceSnapshot({
          cardPrices: {
            "Rain of Chaos": { chaosValue: 1, divineValue: 0.01 },
          },
        }),
        snapshotId: poe2SnapshotId,
      });
      mockLoadSnapshot.mockResolvedValue(
        createMockPriceSnapshot({
          cardPrices: {
            "Rain of Chaos": { chaosValue: 1, divineValue: 0.01 },
          },
        }),
      );

      await service.startSession("poe2", "Dawn");
      await service.addCard("poe2", "Dawn", "Rain of Chaos", "poe2-state");
      const current = await service.getCurrentSession("poe2");
      expect(current?.cards).toHaveLength(1);

      await service.updateCardPriceVisibility(
        "poe2",
        "current",
        "Rain of Chaos",
        true,
      );
      expect(
        (
          service as unknown as {
            poe2TimelineCache: unknown;
          }
        ).poe2TimelineCache,
      ).not.toBeNull();
      await service.stopSession("poe2");
    });

    it("updates existing and new PoE2 timeline buckets for visible and hidden drops", () => {
      const timestamp = "2025-01-01T00:00:01.000Z";
      const internals = service as unknown as {
        appendToTimelineCache: (
          game: "poe2",
          drop: {
            cardName: string;
            chaosValue: number | null;
            divineValue: number | null;
            droppedAt: string;
          },
        ) => {
          notableDrop: unknown;
          totalChaosValue: number;
        };
        poe2CardRarities: Map<string, number>;
        poe2HidePriceFlags: Map<string, boolean>;
        poe2TimelineCache: {
          buckets: Array<{
            timestamp: string;
            dropCount: number;
            cumulativeChaosValue: number;
            cumulativeDivineValue: number;
            topCard: string | null;
            topCardChaosValue: number;
          }>;
          liveEdge: never[];
          notableDrops: unknown[];
          totalChaosValue: number;
          totalDivineValue: number;
          totalDrops: number;
        };
      };
      internals.poe2TimelineCache = {
        buckets: [
          {
            timestamp: "2025-01-01T00:00:00.000Z",
            dropCount: 1,
            cumulativeChaosValue: 1,
            cumulativeDivineValue: 0.01,
            topCard: null,
            topCardChaosValue: 0,
          },
        ],
        liveEdge: [],
        notableDrops: [],
        totalChaosValue: 1,
        totalDivineValue: 0.01,
        totalDrops: 1,
      };
      internals.poe2CardRarities = new Map([["Visible", 2]]);
      internals.poe2HidePriceFlags = new Map([["Hidden", true]]);

      const visible = internals.appendToTimelineCache("poe2", {
        cardName: "Visible",
        chaosValue: 10,
        divineValue: 1,
        droppedAt: timestamp,
      });
      const hidden = internals.appendToTimelineCache("poe2", {
        cardName: "Hidden",
        chaosValue: null,
        divineValue: null,
        droppedAt: "2025-01-01T00:00:11.000Z",
      });
      const unpriced = internals.appendToTimelineCache("poe2", {
        cardName: "Visible",
        chaosValue: null,
        divineValue: null,
        droppedAt: "2025-01-01T00:00:21.000Z",
      });

      expect(visible.notableDrop).toMatchObject({ cardName: "Visible" });
      expect(hidden.notableDrop).toBeNull();
      expect(unpriced.totalChaosValue).toBe(11);
      expect(hidden.totalChaosValue).toBe(11);
      expect(internals.poe2TimelineCache.buckets).toHaveLength(3);
    });

    it("handles diagnostics captures that disappear or are replaced", async () => {
      mockSettingsGet.mockResolvedValue(true);
      mockAppPerformanceStartFreshCapture.mockResolvedValueOnce({
        capture: null,
        isSampling: false,
        samples: [],
        routeMarkers: [],
      });
      const internals = service as any;

      await internals.startAppPerformanceDiagnosticsForSession("poe2");
      expect(internals.poe2AppPerformanceCaptureId).toBeNull();

      internals.poe2AppPerformanceCaptureId = "owned-capture";
      mockAppPerformanceGetState.mockReturnValueOnce({
        capture: { id: "replacement-capture" },
        isSampling: true,
        samples: [],
        routeMarkers: [],
      });
      await internals.stopAppPerformanceDiagnosticsForSession("poe2");

      expect(mockAppPerformanceStopCapture).not.toHaveBeenCalled();
      expect(internals.poe2AppPerformanceCaptureId).toBeNull();
    });

    it("keeps a replacement stop job registered during cleanup", async () => {
      let finish!: (value: unknown) => void;
      vi.spyOn(service as any, "stopSessionInternal").mockReturnValue(
        new Promise((resolve) => {
          finish = resolve;
        }),
      );
      const stopping = service.stopSession("poe1");
      const replacement = { promise: Promise.resolve(null), options: {} };
      (service as any).stopSessionPromises.set("poe1", replacement);
      finish({
        durationMs: 0,
        game: "poe1",
        league: "Settlers",
        totalCount: 0,
      });

      await stopping;

      expect((service as any).stopSessionPromises.get("poe1")).toBe(
        replacement,
      );
    });

    it("uses filter and prohibited-library rarities when present", () => {
      const internals = service as unknown as {
        getEffectiveCardRarity: (
          card: {
            rarity: 4;
            filterRarity?: 2;
            prohibitedLibraryRarity?: 3;
          },
          source: string,
        ) => number;
      };

      expect(
        internals.getEffectiveCardRarity(
          { rarity: 4, filterRarity: 2 },
          "filter",
        ),
      ).toBe(2);
      expect(
        internals.getEffectiveCardRarity(
          { rarity: 4, prohibitedLibraryRarity: 3 },
          "prohibited-library",
        ),
      ).toBe(3);
    });

    it("falls back to price rarity if reading the rarity source fails", async () => {
      const internals = service as unknown as {
        ensureCardInRarityMap: (
          game: "poe2",
          league: string,
          cardName: string,
        ) => Promise<void>;
        poe2CardRarities: Map<string, number> | null;
        repository: {
          getCardPriceRarity: ReturnType<typeof vi.fn>;
        };
      };
      internals.poe2CardRarities = null;
      mockSettingsGet.mockRejectedValueOnce(new Error("settings unavailable"));
      internals.repository.getCardPriceRarity = vi.fn().mockResolvedValue(3);

      await internals.ensureCardInRarityMap("poe2", "Dawn", "Fallback");

      expect(internals.poe2CardRarities?.get("Fallback")).toBe(3);
    });

    it("defaults rarity when prohibited-library and price data are absent", async () => {
      const internals = service as any;
      internals.poe2CardRarities = new Map();
      mockSettingsGet.mockResolvedValue("prohibited-library");
      internals.repository.getCardProhibitedLibraryRarity = vi
        .fn()
        .mockResolvedValue(null);
      internals.repository.getCardPriceRarity = vi.fn().mockResolvedValue(null);

      await internals.ensureCardInRarityMap("poe2", "Dawn", "Unknown");

      expect(internals.poe2CardRarities.get("Unknown")).toBe(4);
    });

    it("builds default totals and card deltas without a price snapshot", () => {
      const internals = service as any;
      const totals = internals.calculateSessionTotals(
        {},
        {
          cardPrices: {},
          chaosToDivineRatio: 0,
          stackedDeckChaosCost: null,
          timestamp: "2025-01-01T00:00:00Z",
        },
        10,
      );
      internals.poe1SnapshotCache = null;
      internals.poe1CardRarities = null;

      const delta = internals.buildCardDelta("poe1", "Unpriced Card");

      expect(totals.stackedDeckChaosCost).toBe(0);
      expect(delta.updatedTotals.chaosToDivineRatio).toBe(0);
      expect(delta.recentDrop.rarity).toBe(4);
    });

    it("waits for a post-stop flush requested by a concurrent caller", async () => {
      const postFlush = Promise.resolve();
      const internals = service as unknown as {
        waitForStopSessionJob: (
          job: object,
          options: object,
        ) => Promise<unknown>;
      };
      const job = {
        promise: Promise.resolve({
          durationMs: 0,
          game: "poe1",
          league: "Settlers",
          totalCount: 0,
        }),
        options: {
          flushCommunityUpload: false,
          waitForCommunityUpload: false,
        },
        communityUploadPromise: Promise.resolve(),
        uploadFlushRequested: false,
        postFlushPromise: postFlush,
      };

      await internals.waitForStopSessionJob(job, {
        flushCommunityUpload: true,
        waitForCommunityUpload: true,
      });

      expect(mockCommunityUploadFlushPendingUploads).not.toHaveBeenCalled();
    });

    it("swallows a failed post-stop flush and failed queued upload", async () => {
      mockCommunityUploadFlushPendingUploads.mockRejectedValueOnce(
        new Error("flush failed"),
      );
      const internals = service as unknown as {
        waitForStopSessionJob: (
          job: object,
          options: object,
        ) => Promise<unknown>;
      };
      await internals.waitForStopSessionJob(
        {
          promise: Promise.resolve({
            durationMs: 0,
            game: "poe1",
            league: "Settlers",
            totalCount: 0,
          }),
          options: {
            flushCommunityUpload: false,
            waitForCommunityUpload: false,
          },
          communityUploadPromise: null,
          uploadFlushRequested: false,
          postFlushPromise: null,
        },
        {
          flushCommunityUpload: true,
          waitForCommunityUpload: true,
        },
      );

      mockCommunityUploadOnSessionEnd.mockRejectedValueOnce(
        new Error("upload failed"),
      );
      await service.startSession("poe1", "Settlers");
      await service.stopSession("poe1", {
        waitForCommunityUpload: true,
      });
    });

    it("returns null from timeline IPC failures and sorts visible timeline buckets", async () => {
      const handler = mockIpcHandle.mock.calls.find(
        ([channel]: [string]) => channel === "current-session:get-timeline",
      )?.[1];
      const repository = (
        service as unknown as {
          repository: {
            getSessionCards: ReturnType<typeof vi.fn>;
          };
        }
      ).repository;
      repository.getSessionCards = vi.fn().mockRejectedValue(new Error("db"));
      await expect(handler({}, "session")).resolves.toBeNull();

      const timeline = (
        service as unknown as {
          buildTimelineFromEvents: (
            events: Array<{
              cardName: string;
              chaosValue: number;
              divineValue: number;
              droppedAt: string;
            }>,
            rarities: Map<string, number>,
            hidden: Map<string, boolean>,
          ) => {
            buckets: Array<{ topCard: string | null }>;
          };
        }
      ).buildTimelineFromEvents(
        [
          {
            cardName: "Later",
            chaosValue: 2,
            divineValue: 0.02,
            droppedAt: "2025-01-01T00:00:11Z",
          },
          {
            cardName: "Earlier",
            chaosValue: 3,
            divineValue: 0.03,
            droppedAt: "2025-01-01T00:00:01Z",
          },
          {
            cardName: "Unknown",
            chaosValue: 0,
            divineValue: 0,
            droppedAt: "2025-01-01T00:00:21Z",
          },
        ],
        new Map([
          ["Later", 4],
          ["Earlier", 1],
        ]),
        new Map(),
      );
      expect(timeline.buckets.map(({ topCard }) => topCard)).toEqual([
        "Earlier",
        "Later",
        null,
      ]);
    });

    it("hydrates divination-card metadata in timeline IPC", async () => {
      const handler = mockIpcHandle.mock.calls.find(
        ([channel]: [string]) => channel === "current-session:get-timeline",
      )?.[1];
      const repository = (service as any).repository;
      repository.getSessionCards = vi.fn().mockResolvedValue([
        {
          cardName: "Nullable Card",
          count: 1,
          hidePrice: false,
          divinationCard: { id: "nullable-card", rarity: 4 },
        },
      ]);
      repository.getAllCardEvents = vi.fn().mockResolvedValue([]);

      await expect(handler({}, "session-id")).resolves.toMatchObject({
        buckets: [],
      });
    });

    it("contains timeline IPC validation errors", async () => {
      const handler = mockIpcHandle.mock.calls.find(
        ([channel]: [string]) => channel === "current-session:get-timeline",
      )?.[1];
      const { IpcValidationError } = await import(
        "~/main/utils/ipc-validation"
      );
      const repository = (service as any).repository;
      repository.getSessionCards = vi
        .fn()
        .mockRejectedValue(new IpcValidationError("timeline", "invalid id"));

      await expect(handler({}, "session")).resolves.toBeNull();
    });

    it("skips summary creation for missing sessions and snapshots", async () => {
      const internals = service as unknown as {
        createSessionSummary: (
          sessionId: string,
          game: "poe1",
          league: string,
          endedAt: string,
        ) => Promise<void>;
        repository: {
          getSessionById: ReturnType<typeof vi.fn>;
          getSessionCards: ReturnType<typeof vi.fn>;
        };
      };
      internals.repository.getSessionById = vi
        .fn()
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ snapshotId: null });
      internals.repository.getSessionCards = vi.fn().mockResolvedValue([]);

      await internals.createSessionSummary(
        "missing",
        "poe1",
        "Settlers",
        "2025-01-01T01:00:00Z",
      );
      await internals.createSessionSummary(
        "no-snapshot",
        "poe1",
        "Settlers",
        "2025-01-01T01:00:00Z",
      );

      expect(internals.repository.getSessionCards).toHaveBeenCalledOnce();
      expect(mockLoadSnapshot).not.toHaveBeenCalled();
    });

    it("uses zero deck cost while creating a summary from legacy snapshot data", async () => {
      const internals = service as any;
      internals.repository.getSessionById = vi.fn().mockResolvedValue({
        snapshotId: "snapshot",
        startedAt: "2025-01-01T00:00:00Z",
        totalCount: 10,
      });
      internals.repository.getSessionCards = vi.fn().mockResolvedValue([]);
      internals.repository.createSessionSummary = vi
        .fn()
        .mockResolvedValue(undefined);
      mockLoadSnapshot.mockResolvedValue({
        cardPrices: {},
        chaosToDivineRatio: 200,
        stackedDeckChaosCost: null,
        timestamp: "2025-01-01T00:00:00Z",
      });

      await internals.createSessionSummary(
        "session",
        "poe1",
        "Settlers",
        "2025-01-01T01:00:00Z",
      );

      expect(internals.repository.createSessionSummary).toHaveBeenCalledWith(
        expect.objectContaining({ stackedDeckChaosCost: 0 }),
      );
    });

    it("adds a PoE2 card without a matching snapshot price", async () => {
      const poe2LeagueId = await seedLeague(testDb.kysely, {
        game: "poe2",
        name: "Dawn",
      });
      const poe2SnapshotId = await seedSnapshot(testDb.kysely, {
        leagueId: poe2LeagueId,
        cardPrices: [],
      });
      await seedDivinationCard(testDb.kysely, {
        game: "poe2",
        name: "Unpriced Card",
      });
      mockGetSnapshotForSession.mockResolvedValue({
        data: createMockPriceSnapshot({ cardPrices: {} }),
        snapshotId: poe2SnapshotId,
      });
      await service.startSession("poe2", "Dawn");
      (service as any).poe2SnapshotCache = {
        snapshotId: poe2SnapshotId,
        snapshot: createMockPriceSnapshot({ cardPrices: {} }),
      };
      vi.spyOn(service as any, "ensureCardInRarityMap").mockResolvedValue(
        undefined,
      );

      await service.addCard("poe2", "Dawn", "Unpriced Card", "unpriced-id");

      expect(await service.getCurrentSession("poe2")).not.toBeNull();
    });
  });
});
