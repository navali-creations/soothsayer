import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  createDatabaseServiceMock,
  createDataStoreServiceMock,
  createElectronMock,
  createIpcValidationMock,
  createPerformanceLoggerMock,
  createSettingsStoreMock,
  createSnapshotServiceMock,
  getIpcHandler,
} from "~/main/modules/__test-utils__/mock-factories";
import { resetSingleton } from "~/main/modules/__test-utils__/singleton-helper";

// ─── Hoisted mock functions ──────────────────────────────────────────────────
const {
  mockIpcHandle,
  mockGetAllWindows,
  mockWebContentsSend,
  mockGetKysely,
  mockGetDb,
  mockRepoCreateSession,
  mockRepoUpdateSession,
  mockRepoGetActiveSession,
  mockRepoGetSessionById,
  mockRepoDeactivateAllSessions,
  mockRepoGetSessionTotalCount,
  mockRepoGetSessionCards,
  mockRepoUpdateCardPriceVisibility,
  mockRepoGetProcessedIds,
  mockRepoGetRecentDrops,
  mockRepoClearRecentDrops,
  mockRepoGetLeagueId,
  mockRepoCreateSessionSummary,
  mockPerfLog,
  mockPerfStartTimer,
  mockPerfStartTimers,
  mockGetSnapshotForSession,
  mockLoadSnapshot,
  mockStartAutoRefresh,
  mockStopAutoRefresh,
  mockDataStoreAddCard,
  mockGetAllTimeStats,
  mockAssertGameType,
  mockAssertTrustedSender,
  mockAssertString,
  mockAssertBoundedString,
  mockAssertBoolean,
  mockAssertCardName,
  mockAssertSessionId,
  mockHandleValidationError,
  MockIpcValidationError,
  mockAppPerformanceStartFreshCapture,
  mockAppPerformanceStopCapture,
  mockAppPerformanceGetState,
} = vi.hoisted(() => {
  class _MockIpcValidationError extends Error {
    detail: string;
    constructor(channel: string, detail: string) {
      super(`[IPC Validation] ${channel}: ${detail}`);
      this.name = "IpcValidationError";
      this.detail = detail;
    }
  }

  return {
    mockIpcHandle: vi.fn(),
    mockGetAllWindows: vi.fn(),
    mockWebContentsSend: vi.fn(),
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
    mockRepoCreateSession: vi.fn(),
    mockRepoUpdateSession: vi.fn(),
    mockRepoGetActiveSession: vi.fn(),
    mockRepoGetSessionById: vi.fn(),
    mockRepoDeactivateAllSessions: vi.fn(),
    mockRepoGetSessionTotalCount: vi.fn(),
    mockRepoGetSessionCards: vi.fn(),
    mockRepoUpdateCardPriceVisibility: vi.fn(),
    mockRepoGetProcessedIds: vi.fn(),
    mockRepoGetRecentDrops: vi.fn(),
    mockRepoClearRecentDrops: vi.fn(),
    mockRepoGetLeagueId: vi.fn(),
    mockRepoCreateSessionSummary: vi.fn(),
    mockPerfLog: vi.fn(),
    mockPerfStartTimer: vi.fn(),
    mockPerfStartTimers: vi.fn(),
    mockGetSnapshotForSession: vi.fn(),
    mockLoadSnapshot: vi.fn(),
    mockStartAutoRefresh: vi.fn(),
    mockStopAutoRefresh: vi.fn(),
    mockDataStoreAddCard: vi.fn(),
    mockGetAllTimeStats: vi.fn(),
    mockAssertGameType: vi.fn(),
    mockAssertTrustedSender: vi.fn(),
    mockAssertString: vi.fn(),
    mockAssertBoundedString: vi.fn(),
    mockAssertBoolean: vi.fn(),
    mockAssertCardName: vi.fn(),
    mockAssertSessionId: vi.fn(),
    mockHandleValidationError: vi.fn(),
    MockIpcValidationError: _MockIpcValidationError,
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
  };
});

// ─── Mock Electron ───────────────────────────────────────────────────────────
vi.mock("electron", () =>
  createElectronMock({
    mockIpcHandle,
    mockGetAllWindows,
    mockWebContentsSend,
  }),
);

// ─── Mock node:crypto ────────────────────────────────────────────────────────
let uuidCounter = 0;
vi.mock("node:crypto", () => ({
  default: { randomUUID: () => `uuid-${++uuidCounter}` },
  randomUUID: () => `uuid-${++uuidCounter}`,
}));

// ─── Mock DatabaseService ────────────────────────────────────────────────────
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
    mockGetAllTimeStats: mockGetAllTimeStats,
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

// ─── Mock CurrentSessionRepository ───────────────────────────────────────────
vi.mock("../CurrentSession.repository", () => ({
  CurrentSessionRepository: class MockCurrentSessionRepository {
    createSession = mockRepoCreateSession;
    updateSession = mockRepoUpdateSession;
    getActiveSession = mockRepoGetActiveSession;
    getSessionById = mockRepoGetSessionById;
    deactivateAllSessions = mockRepoDeactivateAllSessions;
    getSessionTotalCount = mockRepoGetSessionTotalCount;
    getSessionCards = mockRepoGetSessionCards;
    updateCardPriceVisibility = mockRepoUpdateCardPriceVisibility;
    getIndefinitelyHiddenCards = vi.fn(() => new Set<string>());
    setCardHiddenIndefinitely = vi.fn();
    getCardPriceThreshold = vi.fn(() => 0);
    saveCardPriceThreshold = vi.fn();
    getStackedDeckPriceOverride = vi.fn(() => null);
    saveStackedDeckPriceOverride = vi.fn();
    getProcessedIds = mockRepoGetProcessedIds;
    getRecentDrops = mockRepoGetRecentDrops;
    clearRecentDrops = mockRepoClearRecentDrops;
    getLeagueId = mockRepoGetLeagueId;
    createSessionSummary = mockRepoCreateSessionSummary;
    getAllCardEvents = vi.fn().mockResolvedValue([]);
  },
}));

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
vi.mock("~/main/modules/settings-store", () => createSettingsStoreMock());

// ─── Mock CommunityUploadService ─────────────────────────────────────────────
vi.mock("~/main/modules/community-upload", () => ({
  CommunityUploadService: {
    getInstance: vi.fn(() => ({
      uploadOnSessionEnd: vi.fn().mockResolvedValue(undefined),
    })),
  },
}));

// ─── Mock cleanWikiMarkup ────────────────────────────────────────────────────
vi.mock("~/main/utils/cleanWikiMarkup", () => ({
  cleanWikiMarkup: (html: string | null | undefined) => html ?? "",
}));

// ─── Mock IPC validation utils ───────────────────────────────────────────────
vi.mock("~/main/utils/ipc-validation", () =>
  createIpcValidationMock({
    mockAssertGameType,
    mockAssertTrustedSender,
    mockAssertString,
    mockAssertBoundedString,
    mockAssertBoolean,
    mockAssertCardName,
    mockAssertSessionId,
    mockHandleValidationError,
    MockIpcValidationError,
  }),
);

// ─── Import under test ──────────────────────────────────────────────────────
import { CurrentSessionChannel } from "../CurrentSession.channels";
import { CurrentSessionService } from "../CurrentSession.service";

// ─── Helpers ─────────────────────────────────────────────────────────────────

const MOCK_SNAPSHOT = {
  snapshotId: "snap-1",
  data: {
    timestamp: "2025-01-15T10:00:00Z",
    stackedDeckChaosCost: 3,
    chaosToDivineRatio: 200,
    cardPrices: {
      "The Doctor": { chaosValue: 1200, divineValue: 6.0 },
    },
  },
};

const mockMainWindow = {
  webContents: { send: mockWebContentsSend },
  isDestroyed: vi.fn(() => false),
};

// ─── Tests ───────────────────────────────────────────────────────────────────

describe("CurrentSessionService — IPC handlers", () => {
  let _service: CurrentSessionService;

  beforeEach(() => {
    uuidCounter = 0;
    vi.clearAllMocks();

    // Reset singleton
    resetSingleton(CurrentSessionService);

    // Reset validation mocks to no-op implementations
    // (clearAllMocks does not reset implementations set via mockImplementation)
    mockAssertGameType.mockImplementation(() => {});
    mockAssertString.mockImplementation(() => {});
    mockAssertBoundedString.mockImplementation(() => {});
    mockAssertBoolean.mockImplementation(() => {});
    mockAssertCardName.mockImplementation(() => {});
    mockAssertSessionId.mockImplementation(() => {});
    mockHandleValidationError.mockImplementation(() => ({
      success: false,
      error: "Validation error",
    }));

    // Default mock return values
    mockRepoGetProcessedIds.mockResolvedValue([]);
    mockRepoCreateSession.mockResolvedValue(undefined);
    mockRepoUpdateSession.mockResolvedValue(undefined);
    mockRepoDeactivateAllSessions.mockResolvedValue(undefined);
    mockRepoClearRecentDrops.mockResolvedValue(undefined);
    mockRepoGetLeagueId.mockResolvedValue("league-1");
    mockRepoGetSessionById.mockResolvedValue({
      id: "uuid-1",
      game: "poe1",
      leagueId: "league-1",
      snapshotId: "snap-1",
      startedAt: "2025-01-15T10:00:00Z",
      endedAt: null,
      totalCount: 0,
      isActive: true,
    });
    mockRepoGetSessionTotalCount.mockResolvedValue(0);
    mockRepoGetSessionCards.mockResolvedValue([]);
    mockRepoUpdateCardPriceVisibility.mockReturnValue(undefined);
    mockRepoCreateSessionSummary.mockResolvedValue(undefined);
    mockRepoGetRecentDrops.mockResolvedValue([]);
    mockGetSnapshotForSession.mockResolvedValue(MOCK_SNAPSHOT);
    mockLoadSnapshot.mockResolvedValue(MOCK_SNAPSHOT.data);
    mockStartAutoRefresh.mockReturnValue(undefined);
    mockStopAutoRefresh.mockReturnValue(undefined);
    mockDataStoreAddCard.mockResolvedValue(undefined);
    mockGetAllWindows.mockReturnValue([mockMainWindow]);
    mockPerfStartTimer.mockReturnValue(null);
    mockPerfStartTimers.mockReturnValue(null);
    mockAppPerformanceStartFreshCapture.mockResolvedValue({
      capture: null,
      isSampling: false,
      samples: [],
      routeMarkers: [],
    });
    mockAppPerformanceStopCapture.mockResolvedValue({
      capture: null,
      isSampling: false,
      samples: [],
      routeMarkers: [],
    });
    mockAppPerformanceGetState.mockReturnValue({
      capture: null,
      isSampling: false,
      samples: [],
      routeMarkers: [],
    });

    _service = CurrentSessionService.getInstance();
  });

  afterEach(() => {
    resetSingleton(CurrentSessionService);
    vi.restoreAllMocks();
  });

  // ─── Handler registration ────────────────────────────────────────────────

  describe("handler registration", () => {
    it("should register handlers for all current session channels", () => {
      const registeredChannels = mockIpcHandle.mock.calls.map(
        ([ch]: [string]) => ch,
      );

      expect(registeredChannels).toContain(CurrentSessionChannel.Start);
      expect(registeredChannels).toContain(CurrentSessionChannel.Stop);
      expect(registeredChannels).toContain(CurrentSessionChannel.IsActive);
      expect(registeredChannels).toContain(CurrentSessionChannel.Get);
      expect(registeredChannels).toContain(CurrentSessionChannel.Info);
      expect(registeredChannels).toContain(
        CurrentSessionChannel.UpdateCardPriceVisibility,
      );
    });
  });

  describe("Stacked Deck price override handlers", () => {
    it.each([
      CurrentSessionChannel.GetStackedDeckPriceOverride,
      CurrentSessionChannel.GetCardPriceThreshold,
    ])("rejects an invalid game when reading %s", async (channel) => {
      const error = new MockIpcValidationError(channel, "bad game");
      mockAssertGameType.mockImplementationOnce(() => {
        throw error;
      });
      expect(
        await getIpcHandler(mockIpcHandle, channel)(null, "invalid"),
      ).toEqual({ success: false, error: "Validation error" });
      expect(mockHandleValidationError).toHaveBeenCalledWith(error, channel);
    });

    it.each([
      CurrentSessionChannel.SetCardPriceThreshold,
      CurrentSessionChannel.SetStackedDeckPriceOverride,
    ])("rejects untrusted writes on %s before mutation", async (channel) => {
      mockAssertTrustedSender.mockImplementationOnce(() => {
        throw new MockIpcValidationError(channel, "Untrusted sender");
      });
      const threshold = vi.spyOn(_service, "setCardPriceThreshold");
      const price = vi.spyOn(_service, "setStackedDeckPriceOverride");
      const handler = getIpcHandler(mockIpcHandle, channel);
      expect(await handler({ sender: { id: 999 } }, "poe1", 2)).toMatchObject({
        success: false,
        error: expect.stringContaining("Untrusted sender"),
      });
      expect(threshold).not.toHaveBeenCalled();
      expect(price).not.toHaveBeenCalled();
    });

    it("validates the game and returns the default price override", async () => {
      const handler = getIpcHandler(
        mockIpcHandle,
        CurrentSessionChannel.GetStackedDeckPriceOverride,
      );
      expect(await handler(null, "poe1")).toBeNull();
      expect(mockAssertGameType).toHaveBeenCalledWith(
        "poe1",
        CurrentSessionChannel.GetStackedDeckPriceOverride,
      );
    });
    it.each([2.25, 998.99, 999, 0, null])(
      "accepts a fractional, free or cleared price: %s",
      async (value) => {
        const handler = getIpcHandler(
          mockIpcHandle,
          CurrentSessionChannel.SetStackedDeckPriceOverride,
        );
        expect(await handler(null, "poe1", value)).toEqual({ success: true });
        expect(_service.getStackedDeckPriceOverride("poe1")).toBe(value);
      },
    );
    it.each([-1, NaN, Infinity, -Infinity, 999.01, 1000, "2", undefined])(
      "rejects invalid price %s",
      async (value) => {
        const setter = vi.spyOn(_service, "setStackedDeckPriceOverride");
        const handler = getIpcHandler(
          mockIpcHandle,
          CurrentSessionChannel.SetStackedDeckPriceOverride,
        );
        expect(await handler(null, "poe1", value)).toMatchObject({
          success: false,
          error: expect.stringContaining("Invalid input:"),
        });
        expect(setter).not.toHaveBeenCalled();
      },
    );
    it("sanitizes save failures", async () => {
      vi.spyOn(_service, "setStackedDeckPriceOverride").mockRejectedValue(
        new Error("private path"),
      );
      const handler = getIpcHandler(
        mockIpcHandle,
        CurrentSessionChannel.SetStackedDeckPriceOverride,
      );
      expect(await handler(null, "poe1", 2)).toEqual({
        success: false,
        error: "Unable to update the Stacked Deck price",
      });
    });
  });

  describe("indefinite visibility handler", () => {
    const channel = CurrentSessionChannel.SetCardHiddenIndefinitely;

    it("validates the sender and every input before saving", async () => {
      const save = vi
        .spyOn(_service, "setCardHiddenIndefinitely")
        .mockResolvedValue();
      const handler = getIpcHandler(mockIpcHandle, channel);
      const event = { sender: "trusted" };
      expect(
        await handler(event, "poe1", "The Doctor", true, "past-session"),
      ).toEqual({
        success: true,
      });
      expect(mockAssertTrustedSender).toHaveBeenCalledWith(event, channel);
      expect(mockAssertGameType).toHaveBeenCalledWith("poe1", channel);
      expect(mockAssertCardName).toHaveBeenCalledWith("The Doctor", channel);
      expect(mockAssertBoolean).toHaveBeenCalledWith(true, "hidden", channel);
      expect(mockAssertSessionId).toHaveBeenCalledWith("past-session", channel);
      expect(save).toHaveBeenCalledWith(
        "poe1",
        "The Doctor",
        true,
        "past-session",
      );
    });

    it("forwards a historical session ID after validating it", async () => {
      const save = vi
        .spyOn(_service, "setCardHiddenIndefinitely")
        .mockResolvedValue();
      const handler = getIpcHandler(mockIpcHandle, channel);
      expect(
        await handler(null, "poe1", "The Doctor", true, "past-session"),
      ).toEqual({ success: true });
      expect(mockAssertSessionId).toHaveBeenCalledWith("past-session", channel);
      expect(save).toHaveBeenCalledWith(
        "poe1",
        "The Doctor",
        true,
        "past-session",
      );
    });

    it.each(["sender", "game", "card", "hidden", "session"])(
      "rejects invalid %s before saving",
      async (input) => {
        const validators = {
          sender: mockAssertTrustedSender,
          game: mockAssertGameType,
          card: mockAssertCardName,
          hidden: mockAssertBoolean,
          session: mockAssertSessionId,
        };
        validators[input as keyof typeof validators].mockImplementationOnce(
          () => {
            throw new MockIpcValidationError(channel, "invalid input");
          },
        );
        const save = vi
          .spyOn(_service, "setCardHiddenIndefinitely")
          .mockResolvedValue();
        const handler = getIpcHandler(mockIpcHandle, channel);
        expect(await handler(null, "poe1", "The Doctor", true)).toMatchObject({
          success: false,
        });
        expect(save).not.toHaveBeenCalled();
      },
    );

    it("returns a safe error if persistence fails", async () => {
      vi.spyOn(_service, "setCardHiddenIndefinitely").mockRejectedValue(
        new Error("private database path"),
      );
      const handler = getIpcHandler(mockIpcHandle, channel);
      expect(await handler(null, "poe1", "The Doctor", false)).toEqual({
        success: false,
        error: "Unable to save card visibility",
      });
    });
  });

  describe("card price threshold handlers", () => {
    it("returns the saved threshold after validating the game", async () => {
      const handler = getIpcHandler(
        mockIpcHandle,
        CurrentSessionChannel.GetCardPriceThreshold,
      );
      expect(await handler(null, "poe1")).toBe(0);
      expect(mockAssertGameType).toHaveBeenCalledWith(
        "poe1",
        CurrentSessionChannel.GetCardPriceThreshold,
      );
    });

    it("accepts fractional thresholds when no session is active", async () => {
      const handler = getIpcHandler(
        mockIpcHandle,
        CurrentSessionChannel.SetCardPriceThreshold,
      );
      expect(await handler(null, "poe1", 1.25)).toEqual({ success: true });
      expect(_service.getCardPriceThreshold("poe1")).toBe(1.25);
    });

    it.each([-1, NaN, Infinity, -Infinity, 999.01, 1000, "2", null, undefined])(
      "rejects an invalid threshold: %s",
      async (value) => {
        const setter = vi.spyOn(_service, "setCardPriceThreshold");
        const handler = getIpcHandler(
          mockIpcHandle,
          CurrentSessionChannel.SetCardPriceThreshold,
        );
        expect(await handler(null, "poe1", value)).toEqual({
          success: false,
          error: expect.stringContaining("Invalid input:"),
        });
        expect(setter).not.toHaveBeenCalled();
      },
    );

    it("rejects invalid games before saving", async () => {
      mockAssertGameType.mockImplementationOnce(() => {
        throw new MockIpcValidationError(
          CurrentSessionChannel.SetCardPriceThreshold,
          "bad game",
        );
      });
      const setter = vi.spyOn(_service, "setCardPriceThreshold");
      const handler = getIpcHandler(
        mockIpcHandle,
        CurrentSessionChannel.SetCardPriceThreshold,
      );
      expect(await handler(null, "invalid", 1)).toMatchObject({
        success: false,
      });
      expect(setter).not.toHaveBeenCalled();
    });

    it("returns a safe error on save failure", async () => {
      vi.spyOn(_service, "setCardPriceThreshold").mockRejectedValue(
        new Error("private database path"),
      );
      const handler = getIpcHandler(
        mockIpcHandle,
        CurrentSessionChannel.SetCardPriceThreshold,
      );
      expect(await handler(null, "poe1", 1)).toEqual({
        success: false,
        error: "Unable to update the card price threshold",
      });
    });
  });

  // ─── Start handler ──────────────────────────────────────────────────────

  describe("Start handler", () => {
    it("should validate inputs and return success on valid start", async () => {
      const handler = getIpcHandler(mockIpcHandle, CurrentSessionChannel.Start);
      const result = await handler(null, "poe1", "Settlers");

      expect(mockAssertGameType).toHaveBeenCalledWith(
        "poe1",
        CurrentSessionChannel.Start,
      );
      expect(mockAssertBoundedString).toHaveBeenCalledWith(
        "Settlers",
        "league",
        CurrentSessionChannel.Start,
        256,
      );
      expect(result).toEqual({ success: true });
    });

    it("should call startSession with validated game and league", async () => {
      const handler = getIpcHandler(mockIpcHandle, CurrentSessionChannel.Start);
      await handler(null, "poe1", "Settlers");

      // startSession internally calls getLeagueId, createSession, etc.
      expect(mockRepoGetLeagueId).toHaveBeenCalledWith("poe1", "Settlers");
      expect(mockRepoCreateSession).toHaveBeenCalled();
    });

    it("should return error with detail when IpcValidationError is thrown", async () => {
      mockAssertGameType.mockImplementation(() => {
        throw new MockIpcValidationError(
          CurrentSessionChannel.Start,
          'Expected "game" to be one of [poe1, poe2], got "bad"',
        );
      });

      const handler = getIpcHandler(mockIpcHandle, CurrentSessionChannel.Start);
      const result = await handler(null, "bad", "Settlers");

      expect(result).toEqual({
        success: false,
        error: expect.stringContaining("Invalid input:"),
      });
      expect(result.error).toContain("Expected");
    });

    it("should return error message for generic errors", async () => {
      // Make startSession throw a generic Error (e.g., league not found)
      mockRepoGetLeagueId.mockResolvedValue(null);

      const handler = getIpcHandler(mockIpcHandle, CurrentSessionChannel.Start);
      const result = await handler(null, "poe1", "NonExistentLeague");

      expect(result).toEqual({
        success: false,
        error: expect.any(String),
      });
    });

    it("returns a safe error for non-Error throws", async () => {
      mockRepoGetLeagueId.mockRejectedValue("string-error");

      const handler = getIpcHandler(mockIpcHandle, CurrentSessionChannel.Start);
      const result = await handler(null, "poe1", "Settlers");

      expect(result).toEqual({
        success: false,
        error: "Unknown error",
      });
    });

    it("should not call handleValidationError (uses custom error handling)", async () => {
      mockAssertGameType.mockImplementation(() => {
        throw new MockIpcValidationError(CurrentSessionChannel.Start, "bad");
      });

      const handler = getIpcHandler(mockIpcHandle, CurrentSessionChannel.Start);
      await handler(null, "bad", "Settlers");

      // Start handler does NOT use handleValidationError, it handles errors directly
      expect(mockHandleValidationError).not.toHaveBeenCalled();
    });

    it("should handle assertBoundedString validation errors", async () => {
      mockAssertBoundedString.mockImplementation(() => {
        throw new MockIpcValidationError(
          CurrentSessionChannel.Start,
          'Expected "league" to be a string, got number',
        );
      });

      const handler = getIpcHandler(mockIpcHandle, CurrentSessionChannel.Start);
      const result = await handler(null, "poe1", 12345);

      expect(result).toEqual({
        success: false,
        error: expect.stringContaining("Invalid input:"),
      });
    });
  });

  // ─── Stop handler ───────────────────────────────────────────────────────

  describe("Stop handler", () => {
    async function startASession(game = "poe1") {
      const startHandler = getIpcHandler(
        mockIpcHandle,
        CurrentSessionChannel.Start,
      );
      await startHandler(null, game, "Settlers");
    }

    it("should validate game type and return success with session data", async () => {
      await startASession();

      const handler = getIpcHandler(mockIpcHandle, CurrentSessionChannel.Stop);
      const result = await handler(null, "poe1");

      expect(mockAssertGameType).toHaveBeenCalledWith(
        "poe1",
        CurrentSessionChannel.Stop,
      );
      expect(result.success).toBe(true);
      expect(result).toHaveProperty("totalCount");
      expect(result).toHaveProperty("durationMs");
      expect(result).toHaveProperty("league");
      expect(result).toHaveProperty("game");
    });

    it("should return error with detail when IpcValidationError is thrown", async () => {
      mockAssertGameType
        .mockImplementationOnce(() => {}) // for start
        .mockImplementationOnce(() => {
          throw new MockIpcValidationError(
            CurrentSessionChannel.Stop,
            "bad game",
          );
        });

      await startASession();
      const handler = getIpcHandler(mockIpcHandle, CurrentSessionChannel.Stop);
      const result = await handler(null, "bad");

      expect(result).toEqual({
        success: false,
        error: expect.stringContaining("Invalid input:"),
      });
    });

    it("should return error message for generic errors (no active session)", async () => {
      // Don't start a session → stopSession will throw "No active session"
      const handler = getIpcHandler(mockIpcHandle, CurrentSessionChannel.Stop);
      const result = await handler(null, "poe1");

      expect(result).toEqual({
        success: false,
        error: expect.stringContaining("No active session"),
      });
    });

    it("should return 'Unknown error' for non-Error throws", async () => {
      await startASession();

      // Make stopSession throw a non-Error
      mockRepoGetSessionTotalCount.mockRejectedValue(42);

      const handler = getIpcHandler(mockIpcHandle, CurrentSessionChannel.Stop);
      const result = await handler(null, "poe1");

      expect(result).toEqual({
        success: false,
        error: "Unknown error",
      });
    });

    it("should not call handleValidationError (uses custom error handling)", async () => {
      mockAssertGameType.mockImplementation(() => {
        throw new MockIpcValidationError(CurrentSessionChannel.Stop, "bad");
      });

      const handler = getIpcHandler(mockIpcHandle, CurrentSessionChannel.Stop);
      await handler(null, "bad");

      expect(mockHandleValidationError).not.toHaveBeenCalled();
    });
  });

  // ─── IsActive handler ──────────────────────────────────────────────────

  describe("IsActive handler", () => {
    it("should validate game type and return false when no session is active", () => {
      const handler = getIpcHandler(
        mockIpcHandle,
        CurrentSessionChannel.IsActive,
      );
      const result = handler(null, "poe1");

      expect(mockAssertGameType).toHaveBeenCalledWith(
        "poe1",
        CurrentSessionChannel.IsActive,
      );
      expect(result).toBe(false);
    });

    it("should return true when a session is active", async () => {
      const startHandler = getIpcHandler(
        mockIpcHandle,
        CurrentSessionChannel.Start,
      );
      await startHandler(null, "poe1", "Settlers");

      const handler = getIpcHandler(
        mockIpcHandle,
        CurrentSessionChannel.IsActive,
      );
      const result = handler(null, "poe1");

      expect(result).toBe(true);
    });

    it("should delegate to handleValidationError on validation failure", () => {
      const validationError = new Error("Invalid game");
      mockAssertGameType.mockImplementation(() => {
        throw validationError;
      });

      const handler = getIpcHandler(
        mockIpcHandle,
        CurrentSessionChannel.IsActive,
      );
      handler(null, "bad");

      expect(mockHandleValidationError).toHaveBeenCalledWith(
        validationError,
        CurrentSessionChannel.IsActive,
      );
    });

    it("should return the result from handleValidationError", () => {
      const errorPayload = { success: false, error: "Bad game type" };
      mockHandleValidationError.mockReturnValue(errorPayload);
      mockAssertGameType.mockImplementation(() => {
        throw new Error("bad");
      });

      const handler = getIpcHandler(
        mockIpcHandle,
        CurrentSessionChannel.IsActive,
      );
      const result = handler(null, "bad");

      expect(result).toEqual(errorPayload);
    });
  });

  // ─── Get handler ────────────────────────────────────────────────────────

  describe("Get handler", () => {
    it("should validate game type and return null when no session is active", async () => {
      const handler = getIpcHandler(mockIpcHandle, CurrentSessionChannel.Get);
      const result = await handler(null, "poe1");

      expect(mockAssertGameType).toHaveBeenCalledWith(
        "poe1",
        CurrentSessionChannel.Get,
      );
      expect(result).toBeNull();
    });

    it("should return session data when a session is active", async () => {
      const startHandler = getIpcHandler(
        mockIpcHandle,
        CurrentSessionChannel.Start,
      );
      await startHandler(null, "poe1", "Settlers");

      const handler = getIpcHandler(mockIpcHandle, CurrentSessionChannel.Get);
      const result = await handler(null, "poe1");

      expect(result).not.toBeNull();
      expect(result).toHaveProperty("totalCount");
      expect(result).toHaveProperty("cards");
      expect(result).toHaveProperty("league", "Settlers");
    });

    it("should delegate to handleValidationError on validation failure", async () => {
      const validationError = new Error("Invalid game");
      mockAssertGameType.mockImplementation(() => {
        throw validationError;
      });

      const handler = getIpcHandler(mockIpcHandle, CurrentSessionChannel.Get);
      await handler(null, "bad");

      expect(mockHandleValidationError).toHaveBeenCalledWith(
        validationError,
        CurrentSessionChannel.Get,
      );
    });

    it("should return the result from handleValidationError", async () => {
      const errorPayload = { success: false, error: "Game type invalid" };
      mockHandleValidationError.mockReturnValue(errorPayload);
      mockAssertGameType.mockImplementation(() => {
        throw new Error("bad");
      });

      const handler = getIpcHandler(mockIpcHandle, CurrentSessionChannel.Get);
      const result = await handler(null, "bad");

      expect(result).toEqual(errorPayload);
    });
  });

  // ─── Info handler ───────────────────────────────────────────────────────

  describe("Info handler", () => {
    it("should validate game type and return null when no session is active", () => {
      const handler = getIpcHandler(mockIpcHandle, CurrentSessionChannel.Info);
      const result = handler(null, "poe1");

      expect(mockAssertGameType).toHaveBeenCalledWith(
        "poe1",
        CurrentSessionChannel.Info,
      );
      expect(result).toBeNull();
    });

    it("should return session info when a session is active", async () => {
      const startHandler = getIpcHandler(
        mockIpcHandle,
        CurrentSessionChannel.Start,
      );
      await startHandler(null, "poe1", "Settlers");

      const handler = getIpcHandler(mockIpcHandle, CurrentSessionChannel.Info);
      const result = handler(null, "poe1");

      expect(result).toEqual(
        expect.objectContaining({
          league: "Settlers",
          sessionId: expect.any(String),
          startedAt: expect.any(String),
        }),
      );
    });

    it("should delegate to handleValidationError on validation failure", () => {
      const validationError = new Error("Invalid game");
      mockAssertGameType.mockImplementation(() => {
        throw validationError;
      });

      const handler = getIpcHandler(mockIpcHandle, CurrentSessionChannel.Info);
      handler(null, "bad");

      expect(mockHandleValidationError).toHaveBeenCalledWith(
        validationError,
        CurrentSessionChannel.Info,
      );
    });

    it("should return the result from handleValidationError", () => {
      const errorPayload = { success: false, error: "Bad game" };
      mockHandleValidationError.mockReturnValue(errorPayload);
      mockAssertGameType.mockImplementation(() => {
        throw new Error("bad");
      });

      const handler = getIpcHandler(mockIpcHandle, CurrentSessionChannel.Info);
      const result = handler(null, "bad");

      expect(result).toEqual(errorPayload);
    });
  });

  // ─── UpdateCardPriceVisibility handler ──────────────────────────────────

  describe("UpdateCardPriceVisibility handler", () => {
    it("rejects secondary senders before invoking a visibility mutation", async () => {
      const channel = CurrentSessionChannel.UpdateCardPriceVisibility;
      mockAssertTrustedSender.mockImplementationOnce(() => {
        throw new MockIpcValidationError(channel, "untrusted sender");
      });
      const update = vi.spyOn(_service, "updateCardPriceVisibility");
      const handler = getIpcHandler(mockIpcHandle, channel);
      const event = { sender: { id: 2 } };
      expect(
        await handler(event, "poe1", "current", "The Doctor", false),
      ).toMatchObject({ success: false });
      expect(mockAssertTrustedSender).toHaveBeenCalledWith(event, channel);
      expect(update).not.toHaveBeenCalled();
      expect(mockRepoUpdateCardPriceVisibility).not.toHaveBeenCalled();
    });

    it("does not expose persistence error details to the renderer", async () => {
      vi.spyOn(_service, "updateCardPriceVisibility").mockRejectedValueOnce(
        new Error("private database path"),
      );
      const handler = getIpcHandler(
        mockIpcHandle,
        CurrentSessionChannel.UpdateCardPriceVisibility,
      );
      expect(
        await handler(null, "poe1", "current", "The Doctor", false),
      ).toEqual({ success: false, error: "Unable to save card visibility" });
    });
    async function startASession() {
      const startHandler = getIpcHandler(
        mockIpcHandle,
        CurrentSessionChannel.Start,
      );
      await startHandler(null, "poe1", "Settlers");
    }

    it("should validate all inputs and return success", async () => {
      await startASession();

      const handler = getIpcHandler(
        mockIpcHandle,
        CurrentSessionChannel.UpdateCardPriceVisibility,
      );
      const result = await handler(null, "poe1", "current", "The Doctor", true);

      expect(mockAssertGameType).toHaveBeenCalledWith(
        "poe1",
        CurrentSessionChannel.UpdateCardPriceVisibility,
      );
      expect(mockAssertSessionId).toHaveBeenCalledWith(
        "current",
        CurrentSessionChannel.UpdateCardPriceVisibility,
      );
      expect(mockAssertCardName).toHaveBeenCalledWith(
        "The Doctor",
        CurrentSessionChannel.UpdateCardPriceVisibility,
      );
      expect(mockAssertBoolean).toHaveBeenCalledWith(
        true,
        "hidePrice",
        CurrentSessionChannel.UpdateCardPriceVisibility,
      );
      expect(result).toEqual({ success: true, hideIndefinitely: false });
    });

    it("should call updateCardPriceVisibility on the repository", async () => {
      await startASession();

      const handler = getIpcHandler(
        mockIpcHandle,
        CurrentSessionChannel.UpdateCardPriceVisibility,
      );
      await handler(null, "poe1", "current", "The Doctor", true);

      expect(mockRepoUpdateCardPriceVisibility).toHaveBeenCalled();
    });

    it("should return error with detail when IpcValidationError is thrown for game", async () => {
      mockAssertGameType.mockImplementation(() => {
        throw new MockIpcValidationError(
          CurrentSessionChannel.UpdateCardPriceVisibility,
          "bad game",
        );
      });

      const handler = getIpcHandler(
        mockIpcHandle,
        CurrentSessionChannel.UpdateCardPriceVisibility,
      );
      const result = await handler(null, "bad", "session-1", "Card", true);

      expect(result).toEqual({
        success: false,
        error: expect.stringContaining("Invalid input:"),
      });
    });

    it("should return error with detail when IpcValidationError is thrown for sessionId", async () => {
      mockAssertSessionId.mockImplementation(() => {
        throw new MockIpcValidationError(
          CurrentSessionChannel.UpdateCardPriceVisibility,
          "bad session ID",
        );
      });

      const handler = getIpcHandler(
        mockIpcHandle,
        CurrentSessionChannel.UpdateCardPriceVisibility,
      );
      const result = await handler(null, "poe1", 123, "Card", true);

      expect(result).toEqual({
        success: false,
        error: expect.stringContaining("Invalid input:"),
      });
    });

    it("should return error with detail when IpcValidationError is thrown for cardName", async () => {
      mockAssertCardName.mockImplementation(() => {
        throw new MockIpcValidationError(
          CurrentSessionChannel.UpdateCardPriceVisibility,
          "bad card name",
        );
      });

      const handler = getIpcHandler(
        mockIpcHandle,
        CurrentSessionChannel.UpdateCardPriceVisibility,
      );
      const result = await handler(null, "poe1", "session-1", 999, true);

      expect(result).toEqual({
        success: false,
        error: expect.stringContaining("Invalid input:"),
      });
    });

    it("should return error with detail when IpcValidationError is thrown for hidePrice", async () => {
      mockAssertBoolean.mockImplementation(() => {
        throw new MockIpcValidationError(
          CurrentSessionChannel.UpdateCardPriceVisibility,
          "bad boolean",
        );
      });

      const handler = getIpcHandler(
        mockIpcHandle,
        CurrentSessionChannel.UpdateCardPriceVisibility,
      );
      const result = await handler(
        null,
        "poe1",
        "session-1",
        "Card",
        "not-a-bool",
      );

      expect(result).toEqual({
        success: false,
        error: expect.stringContaining("Invalid input:"),
      });
    });

    it("should return generic error for non-validation errors", async () => {
      // "current" sessionId with no active session → throws generic Error
      const handler = getIpcHandler(
        mockIpcHandle,
        CurrentSessionChannel.UpdateCardPriceVisibility,
      );
      const result = await handler(null, "poe1", "current", "The Doctor", true);

      expect(result).toEqual({
        success: false,
        error: expect.any(String),
      });
    });

    it("should return 'Unknown error' for non-Error throws", async () => {
      await startASession();

      mockRepoUpdateCardPriceVisibility.mockImplementation(() => {
        throw "kaboom";
      });

      const handler = getIpcHandler(
        mockIpcHandle,
        CurrentSessionChannel.UpdateCardPriceVisibility,
      );
      const result = await handler(null, "poe1", "current", "The Doctor", true);

      expect(result).toEqual({
        success: false,
        error: "Unable to save card visibility",
      });
    });

    it("should not call handleValidationError (uses custom error handling)", async () => {
      mockAssertGameType.mockImplementation(() => {
        throw new MockIpcValidationError(
          CurrentSessionChannel.UpdateCardPriceVisibility,
          "bad",
        );
      });

      const handler = getIpcHandler(
        mockIpcHandle,
        CurrentSessionChannel.UpdateCardPriceVisibility,
      );
      await handler(null, "bad", "s", "Card", true);

      expect(mockHandleValidationError).not.toHaveBeenCalled();
    });
  });

  // ─── Cross-cutting concerns ──────────────────────────────────────────────

  describe("cross-cutting concerns", () => {
    it("handlers with handleValidationError pattern should all use it consistently", () => {
      const validationError = new Error("bad");
      mockAssertGameType.mockImplementation(() => {
        throw validationError;
      });

      const isActiveHandler = getIpcHandler(
        mockIpcHandle,
        CurrentSessionChannel.IsActive,
      );
      isActiveHandler(null, "bad");
      expect(mockHandleValidationError).toHaveBeenCalledWith(
        validationError,
        CurrentSessionChannel.IsActive,
      );

      mockHandleValidationError.mockClear();

      const infoHandler = getIpcHandler(
        mockIpcHandle,
        CurrentSessionChannel.Info,
      );
      infoHandler(null, "bad");
      expect(mockHandleValidationError).toHaveBeenCalledWith(
        validationError,
        CurrentSessionChannel.Info,
      );
    });

    it("handlers with custom error handling should differentiate IpcValidationError from other errors", async () => {
      // Test Start handler with IpcValidationError
      mockAssertGameType.mockImplementationOnce(() => {
        throw new MockIpcValidationError(CurrentSessionChannel.Start, "bad");
      });

      const startHandler = getIpcHandler(
        mockIpcHandle,
        CurrentSessionChannel.Start,
      );
      const ipcResult = await startHandler(null, "bad", "Settlers");
      expect(ipcResult.error).toContain("Invalid input:");

      // Test Start handler with generic Error
      mockAssertGameType.mockImplementationOnce(() => {}); // pass validation
      mockRepoGetLeagueId.mockResolvedValueOnce(null); // cause generic error

      const genericResult = await startHandler(null, "poe1", "MissingLeague");
      expect(genericResult.error).not.toContain("Invalid input:");
    });
  });
});
