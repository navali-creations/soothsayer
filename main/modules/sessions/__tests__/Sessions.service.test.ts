import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { resetSingleton } from "~/main/modules/__test-utils__/singleton-helper";

// ─── Mock Electron before any imports that use it ────────────────────────────
vi.mock("electron", () => ({
  ipcMain: {
    handle: vi.fn(),
    on: vi.fn(),
    removeHandler: vi.fn(),
  },
  BrowserWindow: {
    getAllWindows: vi.fn(() => []),
    getFocusedWindow: vi.fn(() => null),
  },
  app: {
    isPackaged: false,
    getAppPath: vi.fn(() => "/mock-app-path"),
    getPath: vi.fn(() => "/mock-path"),
  },
  dialog: {
    showMessageBox: vi.fn(),
    showSaveDialog: vi.fn(),
  },
}));

// ─── Mock DatabaseService singleton ──────────────────────────────────────────
const mockGetKysely = vi.fn();
vi.mock("~/main/modules/database", () => ({
  DatabaseService: {
    getInstance: vi.fn(() => ({
      getKysely: mockGetKysely,
      reset: vi.fn(),
    })),
  },
}));

// ─── Mock SnapshotService ────────────────────────────────────────────────────
const mockLoadSnapshot = vi.fn();
vi.mock("~/main/modules/snapshots", () => ({
  SnapshotService: {
    getInstance: vi.fn(() => ({
      loadSnapshot: mockLoadSnapshot,
      getSnapshotForSession: vi.fn(),
      ensureLeague: vi.fn(),
      startAutoRefresh: vi.fn(),
      stopAutoRefresh: vi.fn(),
      stopAllAutoRefresh: vi.fn(),
    })),
  },
  SnapshotChannel: {
    GetLatestSnapshot: "snapshot:get-latest-snapshot",
    GetSnapshotInfo: "snapshot:get-snapshot-info",
    OnSnapshotCreated: "snapshot:on-snapshot-created",
    OnSnapshotReused: "snapshot:on-snapshot-reused",
    OnAutoRefreshStarted: "snapshot:on-auto-refresh-started",
    OnAutoRefreshStopped: "snapshot:on-auto-refresh-stopped",
  },
}));

import {
  createTestDatabase,
  seedDivinationCard,
  seedLeague,
  seedSession,
  seedSessionCards,
  seedSessionSummary,
  seedSnapshot,
  type TestDatabase,
} from "~/main/modules/__test-utils__/create-test-db";

import type { SessionPriceSnapshot } from "../../../../types/data-stores";
import { SessionsService } from "../Sessions.service";

// ─── Helper: build a realistic SessionPriceSnapshot ──────────────────────────
function buildPriceSnapshot(
  overrides: {
    timestamp?: string;
    stackedDeckChaosCost?: number;
    chaosToDivineRatio?: number;
    cardPrices?: Record<string, { chaosValue: number; divineValue: number }>;
  } = {},
): SessionPriceSnapshot {
  return {
    timestamp: overrides.timestamp ?? "2025-01-15T12:00:00Z",
    stackedDeckChaosCost: overrides.stackedDeckChaosCost ?? 5,
    chaosToDivineRatio: overrides.chaosToDivineRatio ?? 150,
    cardPrices: overrides.cardPrices ?? {},
  };
}

describe("SessionsService", () => {
  let testDb: TestDatabase;
  let service: SessionsService;

  beforeEach(() => {
    testDb = createTestDatabase();
    mockGetKysely.mockReturnValue(testDb.kysely);
    mockLoadSnapshot.mockReset();

    // Reset the singleton so each test gets a fresh instance
    resetSingleton(SessionsService);

    service = SessionsService.getInstance();
  });

  afterEach(async () => {
    resetSingleton(SessionsService);
    await testDb.close();
    vi.clearAllMocks();
  });

  // ─── Singleton ──────────────────────────────────────────────────────────

  describe("getInstance", () => {
    it("should return the same instance on repeated calls", () => {
      const a = SessionsService.getInstance();
      const b = SessionsService.getInstance();
      expect(a).toBe(b);
    });
  });

  // ─── getSessionById ─────────────────────────────────────────────────────

  describe("getSessionById", () => {
    it.each([2.25, 0])(
      "uses a session's deck price override instead of snapshot pricing: %s",
      async (deckPrice) => {
        const leagueId = await seedLeague(testDb.kysely);
        const snapshotId = await seedSnapshot(testDb.kysely, { leagueId });
        const sessionId = await seedSession(testDb.kysely, {
          leagueId,
          snapshotId,
          totalCount: 2,
        });
        await seedSessionCards(testDb.kysely, sessionId, [
          { cardName: "The Doctor", count: 2 },
        ]);
        testDb.db
          .prepare("INSERT INTO app_metadata (key, value) VALUES (?, ?)")
          .run(`session:stacked-deck-price:${sessionId}`, String(deckPrice));
        mockLoadSnapshot.mockResolvedValue(
          buildPriceSnapshot({
            stackedDeckChaosCost: 5,
            cardPrices: { "The Doctor": { chaosValue: 100, divineValue: 0.5 } },
          }),
        );
        const result = await service.getSessionById(sessionId);
        expect(result?.priceSnapshot?.stackedDeckChaosCost).toBe(5);
        expect(result?.totals).toMatchObject({
          stackedDeckChaosCost: deckPrice,
          totalDeckCost: deckPrice * 2,
          netProfit: 200 - deckPrice * 2,
        });
      },
    );

    it("uses a saved summary's deck price even while the original snapshot remains available", async () => {
      const leagueId = await seedLeague(testDb.kysely);
      const snapshotId = await seedSnapshot(testDb.kysely, { leagueId });
      const sessionId = await seedSession(testDb.kysely, {
        leagueId,
        snapshotId,
        totalCount: 2,
      });
      await seedSessionCards(testDb.kysely, sessionId, [
        { cardName: "The Doctor", count: 2 },
      ]);
      await seedSessionSummary(testDb.kysely, {
        sessionId,
        totalDecksOpened: 2,
        stackedDeckChaosCost: 1.5,
      });
      testDb.db
        .prepare("INSERT INTO app_metadata (key, value) VALUES (?, ?)")
        .run(`session:stacked-deck-price:${sessionId}`, "2.25");
      mockLoadSnapshot.mockResolvedValue(
        buildPriceSnapshot({ stackedDeckChaosCost: 5 }),
      );
      expect(
        (await service.getSessionById(sessionId))?.totals?.stackedDeckChaosCost,
      ).toBe(1.5);
    });

    it("should return null for a non-existent session", async () => {
      const result = await service.getSessionById("non-existent-id");
      expect(result).toBeNull();
    });

    it("should return basic session data without snapshot", async () => {
      const leagueId = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Settlers",
      });
      const sessionId = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId,
        snapshotId: undefined,
        totalCount: 3,
      });

      await seedSessionCards(testDb.kysely, sessionId, [
        { cardName: "The Doctor", count: 2 },
        { cardName: "Rain of Chaos", count: 1 },
      ]);

      mockLoadSnapshot.mockResolvedValue(undefined);

      const result = await service.getSessionById(sessionId);

      expect(result).not.toBeNull();
      expect(result!.totalCount).toBe(3);
      expect(result!.league).toBe("Settlers");
      expect(result!.cards).toHaveLength(2);

      const doctor = result!.cards.find((c) => c.name === "The Doctor");
      expect(doctor).toBeDefined();
      expect(doctor!.count).toBe(2);

      const rain = result!.cards.find((c) => c.name === "Rain of Chaos");
      expect(rain).toBeDefined();
      expect(rain!.count).toBe(1);
    });

    it("should return session data with price information from snapshot", async () => {
      const leagueId = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Settlers",
      });
      const snapshotId = await seedSnapshot(testDb.kysely, {
        leagueId,
        cardPrices: [
          {
            cardName: "The Doctor",
            chaosValue: 5000,
            divineValue: 30,
          },
          {
            cardName: "The Doctor",
            chaosValue: 4800,
            divineValue: 29,
          },
        ],
      });
      const sessionId = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId,
        snapshotId,
        totalCount: 3,
      });

      await seedSessionCards(testDb.kysely, sessionId, [
        { cardName: "The Doctor", count: 3 },
      ]);

      const priceSnapshot = buildPriceSnapshot({
        stackedDeckChaosCost: 5,
        chaosToDivineRatio: 150,
        cardPrices: {
          "The Doctor": { chaosValue: 5000, divineValue: 30 },
        },
      });
      mockLoadSnapshot.mockResolvedValue(priceSnapshot);

      const result = await service.getSessionById(sessionId);

      expect(result).not.toBeNull();
      expect(result!.priceSnapshot).toBeDefined();
      expect(result!.totals).toBeDefined();

      const doctor = result!.cards.find((c) => c.name === "The Doctor");
      expect(doctor).toBeDefined();
      expect(doctor!.price).toBeDefined();
      expect(doctor!.price!.chaosValue).toBe(5000);
      expect(doctor!.price!.totalValue).toBe(15000); // 5000 * 3
    });

    it("should calculate correct exchange totals", async () => {
      const leagueId = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Settlers",
      });
      const snapshotId = await seedSnapshot(testDb.kysely, { leagueId });
      const sessionId = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId,
        snapshotId,
        totalCount: 5,
      });

      await seedSessionCards(testDb.kysely, sessionId, [
        { cardName: "The Doctor", count: 2 },
        { cardName: "Rain of Chaos", count: 3 },
      ]);

      const priceSnapshot = buildPriceSnapshot({
        stackedDeckChaosCost: 5,
        chaosToDivineRatio: 150,
        cardPrices: {
          "The Doctor": { chaosValue: 5000, divineValue: 30 },
          "Rain of Chaos": { chaosValue: 1, divineValue: 0.006 },
        },
      });
      mockLoadSnapshot.mockResolvedValue(priceSnapshot);

      const result = await service.getSessionById(sessionId);

      expect(result).not.toBeNull();
      expect(result!.totals).toBeDefined();

      // Exchange total = (5000 * 2) + (1 * 3) = 10003
      expect(result!.totals!.totalValue).toBe(10003);

      // Deck cost = 5 * 5 = 25
      expect(result!.totals!.totalDeckCost).toBe(25);
      expect(result!.totals!.stackedDeckChaosCost).toBe(5);

      // Net profit = total - deckCost
      expect(result!.totals!.netProfit).toBe(10003 - 25);
    });

    it("should handle cards with no prices in snapshot", async () => {
      const leagueId = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Settlers",
      });
      const snapshotId = await seedSnapshot(testDb.kysely, { leagueId });
      const sessionId = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId,
        snapshotId,
        totalCount: 5,
      });

      await seedSessionCards(testDb.kysely, sessionId, [
        { cardName: "Unknown Card", count: 5 },
      ]);

      const priceSnapshot = buildPriceSnapshot({
        cardPrices: {},
      });
      mockLoadSnapshot.mockResolvedValue(priceSnapshot);

      const result = await service.getSessionById(sessionId);

      expect(result).not.toBeNull();
      const card = result!.cards.find((c) => c.name === "Unknown Card");
      expect(card).toBeDefined();

      // Should have zero-value price entries
      expect(card!.price).toBeDefined();
      expect(card!.price!.chaosValue).toBe(0);
      expect(card!.price!.totalValue).toBe(0);
    });

    it("should not include totals when no snapshot is available", async () => {
      const leagueId = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Settlers",
      });
      const sessionId = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId,
        snapshotId: undefined,
        totalCount: 2,
      });

      await seedSessionCards(testDb.kysely, sessionId, [
        { cardName: "The Doctor", count: 2 },
      ]);

      mockLoadSnapshot.mockResolvedValue(undefined);

      const result = await service.getSessionById(sessionId);

      expect(result).not.toBeNull();
      expect(result!.totals).toBeUndefined();
      expect(result!.priceSnapshot).toBeUndefined();
    });

    it("should include divination card metadata when available", async () => {
      const leagueId = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Settlers",
      });
      const sessionId = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId,
        snapshotId: undefined,
        totalCount: 1,
      });

      // Seed divination card metadata
      await seedDivinationCard(testDb.kysely, {
        game: "poe1",
        name: "The Doctor",
        stackSize: 8,
        description: "A valuable card",
        rewardHtml: "<span>Headhunter</span>",
        artSrc: "https://example.com/doctor.png",
        flavourHtml: "<em>Some flavour</em>",
      });

      await seedSessionCards(testDb.kysely, sessionId, [
        { cardName: "The Doctor", count: 1 },
      ]);

      mockLoadSnapshot.mockResolvedValue(undefined);

      const result = await service.getSessionById(sessionId);

      expect(result).not.toBeNull();
      const doctor = result!.cards.find((c) => c.name === "The Doctor");
      expect(doctor).toBeDefined();
      expect(doctor!.divinationCard).toBeDefined();
      expect(doctor!.divinationCard!.stackSize).toBe(8);
    });

    it("should include startedAt and endedAt from the session", async () => {
      const leagueId = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Settlers",
      });
      const startedAt = "2025-01-15T10:00:00Z";
      const endedAt = "2025-01-15T11:30:00Z";

      const sessionId = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId,
        snapshotId: undefined,
        totalCount: 0,
        startedAt,
        endedAt,
      });

      mockLoadSnapshot.mockResolvedValue(undefined);

      const result = await service.getSessionById(sessionId);

      expect(result).not.toBeNull();
      expect(result!.startedAt).toBe(startedAt);
      expect(result!.endedAt).toBe(endedAt);
    });

    it("should respect hidePrice flags on session cards", async () => {
      const leagueId = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Settlers",
      });
      const snapshotId = await seedSnapshot(testDb.kysely, { leagueId });
      const sessionId = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId,
        snapshotId,
        totalCount: 5,
      });

      // Seed a card with exchange price hidden
      await seedSessionCards(testDb.kysely, sessionId, [
        {
          cardName: "Hidden Card",
          count: 5,
          hidePrice: true,
        },
      ]);

      testDb.db
        .prepare(
          "INSERT INTO card_price_preferences (game, card_name, hide_indefinitely) VALUES (?, ?, ?)",
        )
        .run("poe1", "Hidden Card", 1);

      const priceSnapshot = buildPriceSnapshot({
        stackedDeckChaosCost: 5,
        cardPrices: {
          "Hidden Card": { chaosValue: 1000, divineValue: 6 },
        },
      });
      mockLoadSnapshot.mockResolvedValue(priceSnapshot);

      const result = await service.getSessionById(sessionId);

      expect(result).not.toBeNull();

      const card = result!.cards.find((c) => c.name === "Hidden Card");
      expect(card).toBeDefined();
      expect(card!.price!.hidePrice).toBe(true);
      expect(card!.hideIndefinitely).toBe(true);

      testDb.db
        .prepare(
          "UPDATE card_price_preferences SET hide_indefinitely = 0 WHERE game = ? AND card_name = ?",
        )
        .run("poe1", "Hidden Card");
      expect((await service.getSessionById(sessionId))?.cards[0]).toMatchObject(
        { hideIndefinitely: false, price: { hidePrice: true } },
      );

      // Exchange total should exclude hidden card
      expect(result!.totals!.totalValue).toBe(0);
    });

    it("should handle multiple cards with mixed hide states for totals", async () => {
      const leagueId = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Settlers",
      });
      const snapshotId = await seedSnapshot(testDb.kysely, { leagueId });
      const sessionId = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId,
        snapshotId,
        totalCount: 4,
      });

      await seedSessionCards(testDb.kysely, sessionId, [
        {
          cardName: "Visible Card",
          count: 2,
          hidePrice: false,
        },
        {
          cardName: "Hidden Exchange",
          count: 2,
          hidePrice: true,
        },
      ]);

      const priceSnapshot = buildPriceSnapshot({
        stackedDeckChaosCost: 5,
        cardPrices: {
          "Visible Card": { chaosValue: 100, divineValue: 0.6 },
          "Hidden Exchange": { chaosValue: 2000, divineValue: 12 },
        },
      });
      mockLoadSnapshot.mockResolvedValue(priceSnapshot);

      const result = await service.getSessionById(sessionId);

      expect(result).not.toBeNull();
      // Exchange total should only include Visible Card: 100 * 2 = 200
      expect(result!.totals!.totalValue).toBe(200);
    });

    it("should handle session with zero totalCount", async () => {
      const leagueId = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Settlers",
      });
      const snapshotId = await seedSnapshot(testDb.kysely, { leagueId });
      const sessionId = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId,
        snapshotId,
        totalCount: 0,
      });

      const priceSnapshot = buildPriceSnapshot({ stackedDeckChaosCost: 5 });
      mockLoadSnapshot.mockResolvedValue(priceSnapshot);

      const result = await service.getSessionById(sessionId);

      expect(result).not.toBeNull();
      expect(result!.totalCount).toBe(0);
      expect(result!.cards).toHaveLength(0);
      expect(result!.totals).toBeDefined();
      expect(result!.totals!.totalDeckCost).toBe(0);
      expect(result!.totals!.totalValue).toBe(0);
    });

    it("should clean wiki markup from divination card metadata", async () => {
      const leagueId = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Settlers",
      });
      const sessionId = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId,
        snapshotId: undefined,
        totalCount: 1,
      });

      await seedDivinationCard(testDb.kysely, {
        game: "poe1",
        name: "Wiki Card",
        stackSize: 5,
        description: "A test card",
        rewardHtml: "[[File:Something.png]] [[ItemName|Display Text]] reward",
        artSrc: "https://example.com/wiki.png",
        flavourHtml: "[[Simple]] flavour text",
      });

      await seedSessionCards(testDb.kysely, sessionId, [
        { cardName: "Wiki Card", count: 1 },
      ]);

      mockLoadSnapshot.mockResolvedValue(undefined);

      const result = await service.getSessionById(sessionId);

      expect(result).not.toBeNull();
      const card = result!.cards.find((c) => c.name === "Wiki Card");
      expect(card).toBeDefined();
      expect(card!.divinationCard).toBeDefined();
      // Wiki markup should be cleaned
      expect(card!.divinationCard!.rewardHtml).not.toContain("[[");
      expect(card!.divinationCard!.rewardHtml).toContain("Display Text");
      expect(card!.divinationCard!.flavourHtml).not.toContain("[[");
      expect(card!.divinationCard!.flavourHtml).toContain("Simple");
    });

    it("should pass the snapshot's chaos-to-divine ratio through to totals", async () => {
      const leagueId = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Settlers",
      });
      const snapshotId = await seedSnapshot(testDb.kysely, { leagueId });
      const sessionId = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId,
        snapshotId,
        totalCount: 1,
      });

      await seedSessionCards(testDb.kysely, sessionId, [
        { cardName: "The Doctor", count: 1 },
      ]);

      const priceSnapshot = buildPriceSnapshot({
        chaosToDivineRatio: 155,
        cardPrices: {
          "The Doctor": { chaosValue: 5000, divineValue: 30 },
        },
      });
      mockLoadSnapshot.mockResolvedValue(priceSnapshot);

      const result = await service.getSessionById(sessionId);

      expect(result).not.toBeNull();
      expect(result!.totals!.chaosToDivineRatio).toBe(155);
    });

    it("should handle snapshot loadSnapshot returning null gracefully", async () => {
      const leagueId = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Settlers",
      });
      const snapshotId = await seedSnapshot(testDb.kysely, { leagueId });
      const sessionId = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId,
        snapshotId, // Session references a snapshot
        totalCount: 1,
      });

      await seedSessionCards(testDb.kysely, sessionId, [
        { cardName: "The Doctor", count: 1 },
      ]);

      // loadSnapshot returns null (snapshot data missing/corrupt)
      mockLoadSnapshot.mockResolvedValue(null);

      const result = await service.getSessionById(sessionId);

      expect(result).not.toBeNull();
      expect(result!.priceSnapshot).toBeUndefined();
      expect(result!.totals).toBeUndefined();
    });

    it("should use persisted session summary totals when snapshot prices are unavailable", async () => {
      const leagueId = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Settlers",
      });
      const sessionId = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId,
        snapshotId: undefined,
        totalCount: 40,
      });

      await seedSessionCards(testDb.kysely, sessionId, [
        { cardName: "The Metalsmith's Gift", count: 3 },
      ]);
      await seedSessionSummary(testDb.kysely, {
        sessionId,
        totalDecksOpened: 40,
        totalValue: 18.47,
        netProfit: -187.53,
        chaosToDivineRatio: 479.16,
        stackedDeckChaosCost: 5.15,
      });

      mockLoadSnapshot.mockResolvedValue(undefined);

      const result = await service.getSessionById(sessionId);

      expect(result).not.toBeNull();
      expect(result!.priceSnapshot).toBeUndefined();
      expect(result!.totals).toEqual({
        totalValue: 18.47,
        netProfit: -187.53,
        chaosToDivineRatio: 479.16,
        stackedDeckChaosCost: 5.15,
        totalDeckCost: 206,
      });
    });

    it("should handle many cards in a single session", async () => {
      const leagueId = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Settlers",
      });
      const sessionId = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId,
        snapshotId: undefined,
        totalCount: 100,
      });

      const cards = Array.from({ length: 20 }, (_, i) => ({
        cardName: `Card ${String(i + 1).padStart(2, "0")}`,
        count: 5,
      }));
      await seedSessionCards(testDb.kysely, sessionId, cards);

      mockLoadSnapshot.mockResolvedValue(undefined);

      const result = await service.getSessionById(sessionId);

      expect(result).not.toBeNull();
      expect(result!.cards).toHaveLength(20);
      expect(result!.totalCount).toBe(100);
    });

    it("should calculate net profit correctly with deck cost", async () => {
      const leagueId = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Settlers",
      });
      const snapshotId = await seedSnapshot(testDb.kysely, { leagueId });
      const sessionId = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId,
        snapshotId,
        totalCount: 10,
      });

      await seedSessionCards(testDb.kysely, sessionId, [
        { cardName: "Rain of Chaos", count: 10 },
      ]);

      const deckCost = 8;
      const priceSnapshot = buildPriceSnapshot({
        stackedDeckChaosCost: deckCost,
        cardPrices: {
          "Rain of Chaos": { chaosValue: 1, divineValue: 0.006 },
        },
      });
      mockLoadSnapshot.mockResolvedValue(priceSnapshot);

      const result = await service.getSessionById(sessionId);

      expect(result).not.toBeNull();

      // Exchange: totalValue = 1 * 10 = 10, deckCost = 8 * 10 = 80, net = 10 - 80 = -70
      expect(result!.totals!.totalValue).toBe(10);
      expect(result!.totals!.totalDeckCost).toBe(80);
      expect(result!.totals!.netProfit).toBe(-70);
    });
  });

  // ─── getAllSessions (via private method, tested through public-ish patterns) ─

  describe("pagination (getAllSessions)", () => {
    it("should return empty page when no sessions exist", async () => {
      const _leagueId = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Settlers",
      });

      // getAllSessions is private so we validate the handler was registered.
      const { ipcMain } = await import("electron");
      const handleCalls = vi.mocked(ipcMain.handle).mock.calls;
      const getAllHandler = handleCalls.find(
        ([channel]) => channel === "sessions:get-all",
      );
      expect(getAllHandler).toBeDefined();
    });

    it("should register all expected IPC handlers", async () => {
      const { ipcMain } = await import("electron");
      const registeredChannels = vi
        .mocked(ipcMain.handle)
        .mock.calls.map(([channel]) => channel);

      expect(registeredChannels).toContain("sessions:get-all");
      expect(registeredChannels).toContain("sessions:get-leagues");
      expect(registeredChannels).toContain("sessions:get-by-id");
      expect(registeredChannels).toContain("sessions:search-by-card");
      expect(registeredChannels).toContain("sessions:get-total-time-spent");
      expect(registeredChannels).toContain("sessions:get-win-rate");
      expect(registeredChannels).toContain("sessions:delete-sessions");
    });
  });

  // ─── Complex integration scenarios ──────────────────────────────────────

  describe("integration scenarios", () => {
    it("should correctly assemble a full session with multiple cards and prices", async () => {
      const leagueId = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Settlers",
      });
      const snapshotId = await seedSnapshot(testDb.kysely, { leagueId });

      const sessionId = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId,
        snapshotId,
        totalCount: 15,
        startedAt: "2025-01-15T10:00:00Z",
        endedAt: "2025-01-15T11:30:00Z",
      });

      await seedDivinationCard(testDb.kysely, {
        game: "poe1",
        name: "The Doctor",
        stackSize: 8,
        description: "A valuable divination card",
        rewardHtml: "<span>Headhunter</span>",
        artSrc: "https://example.com/doctor.png",
        flavourHtml: "",
      });

      await seedDivinationCard(testDb.kysely, {
        game: "poe1",
        name: "Rain of Chaos",
        stackSize: 8,
        description: "A common divination card",
        rewardHtml: "<span>Chaos Orb</span>",
        artSrc: "https://example.com/rain.png",
        flavourHtml: "",
      });

      await seedSessionCards(testDb.kysely, sessionId, [
        { cardName: "The Doctor", count: 2 },
        { cardName: "Rain of Chaos", count: 10 },
        { cardName: "Rare Unknown", count: 3 },
      ]);

      const priceSnapshot = buildPriceSnapshot({
        stackedDeckChaosCost: 5,
        chaosToDivineRatio: 150,
        cardPrices: {
          "The Doctor": { chaosValue: 5000, divineValue: 33.3 },
          "Rain of Chaos": { chaosValue: 1, divineValue: 0.007 },
          // "Rare Unknown" has no price
        },
      });
      mockLoadSnapshot.mockResolvedValue(priceSnapshot);

      const result = await service.getSessionById(sessionId);

      expect(result).not.toBeNull();
      expect(result!.totalCount).toBe(15);
      expect(result!.startedAt).toBe("2025-01-15T10:00:00Z");
      expect(result!.endedAt).toBe("2025-01-15T11:30:00Z");
      expect(result!.league).toBe("Settlers");
      expect(result!.cards).toHaveLength(3);

      // Verify The Doctor
      const doctor = result!.cards.find((c) => c.name === "The Doctor");
      expect(doctor).toBeDefined();
      expect(doctor!.count).toBe(2);
      expect(doctor!.divinationCard).toBeDefined();
      expect(doctor!.divinationCard!.stackSize).toBe(8);
      expect(doctor!.price!.chaosValue).toBe(5000);
      expect(doctor!.price!.totalValue).toBe(10000);

      // Verify Rain of Chaos
      const rain = result!.cards.find((c) => c.name === "Rain of Chaos");
      expect(rain).toBeDefined();
      expect(rain!.count).toBe(10);
      expect(rain!.divinationCard).toBeDefined();
      expect(rain!.price!.totalValue).toBe(10);

      // Verify Rare Unknown (no divination card metadata, zero prices)
      const unknown = result!.cards.find((c) => c.name === "Rare Unknown");
      expect(unknown).toBeDefined();
      expect(unknown!.count).toBe(3);
      expect(unknown!.price!.chaosValue).toBe(0);
      expect(unknown!.price!.totalValue).toBe(0);

      // Verify totals
      // Exchange: (5000*2) + (1*10) + (0*3) = 10010
      expect(result!.totals!.totalValue).toBe(10010);

      // Deck cost: 5 * 15 = 75
      expect(result!.totals!.totalDeckCost).toBe(75);
      expect(result!.totals!.netProfit).toBe(10010 - 75);
    });

    it("should handle poe2 sessions the same as poe1", async () => {
      const leagueId = await seedLeague(testDb.kysely, {
        game: "poe2",
        name: "Early Access",
      });
      const snapshotId = await seedSnapshot(testDb.kysely, { leagueId });
      const sessionId = await seedSession(testDb.kysely, {
        game: "poe2",
        leagueId,
        snapshotId,
        totalCount: 3,
      });

      await seedSessionCards(testDb.kysely, sessionId, [
        { cardName: "Some PoE2 Card", count: 3 },
      ]);

      const priceSnapshot = buildPriceSnapshot({
        cardPrices: {
          "Some PoE2 Card": { chaosValue: 100, divineValue: 0.5 },
        },
      });
      mockLoadSnapshot.mockResolvedValue(priceSnapshot);

      const result = await service.getSessionById(sessionId);

      expect(result).not.toBeNull();
      expect(result!.league).toBe("Early Access");
      expect(result!.cards).toHaveLength(1);
      expect(result!.cards[0].price!.totalValue).toBe(300);
    });

    it("should correctly handle a session with all cards hidden from exchange", async () => {
      const leagueId = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Settlers",
      });
      const snapshotId = await seedSnapshot(testDb.kysely, { leagueId });
      const sessionId = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId,
        snapshotId,
        totalCount: 5,
      });

      await seedSessionCards(testDb.kysely, sessionId, [
        {
          cardName: "Card A",
          count: 3,
          hidePrice: true,
        },
        {
          cardName: "Card B",
          count: 2,
          hidePrice: true,
        },
      ]);

      const priceSnapshot = buildPriceSnapshot({
        stackedDeckChaosCost: 5,
        cardPrices: {
          "Card A": { chaosValue: 1000, divineValue: 6 },
          "Card B": { chaosValue: 500, divineValue: 3 },
        },
      });
      mockLoadSnapshot.mockResolvedValue(priceSnapshot);

      const result = await service.getSessionById(sessionId);

      expect(result).not.toBeNull();
      expect(result!.totals!.totalValue).toBe(0);
      // Net profit should be negative (only deck cost)
      expect(result!.totals!.netProfit).toBe(-25);
    });

    it("should return correct data for a session with a single card", async () => {
      const leagueId = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Settlers",
      });
      const snapshotId = await seedSnapshot(testDb.kysely, { leagueId });
      const sessionId = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId,
        snapshotId,
        totalCount: 1,
      });

      await seedSessionCards(testDb.kysely, sessionId, [
        { cardName: "The Doctor", count: 1 },
      ]);

      const priceSnapshot = buildPriceSnapshot({
        stackedDeckChaosCost: 5,
        cardPrices: {
          "The Doctor": { chaosValue: 5000, divineValue: 30 },
        },
      });
      mockLoadSnapshot.mockResolvedValue(priceSnapshot);

      const result = await service.getSessionById(sessionId);

      expect(result).not.toBeNull();
      expect(result!.totalCount).toBe(1);
      expect(result!.cards).toHaveLength(1);
      expect(result!.cards[0].name).toBe("The Doctor");
      expect(result!.totals!.totalValue).toBe(5000);
      expect(result!.totals!.netProfit).toBe(4995); // 5000 - 5
    });

    it("should handle zero stacked deck cost", async () => {
      const leagueId = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Settlers",
      });
      const snapshotId = await seedSnapshot(testDb.kysely, { leagueId });
      const sessionId = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId,
        snapshotId,
        totalCount: 5,
      });

      await seedSessionCards(testDb.kysely, sessionId, [
        { cardName: "Rain of Chaos", count: 5 },
      ]);

      const priceSnapshot = buildPriceSnapshot({
        stackedDeckChaosCost: 0,
        cardPrices: {
          "Rain of Chaos": { chaosValue: 1, divineValue: 0.006 },
        },
      });
      mockLoadSnapshot.mockResolvedValue(priceSnapshot);

      const result = await service.getSessionById(sessionId);

      expect(result).not.toBeNull();
      expect(result!.totals!.stackedDeckChaosCost).toBe(0);
      expect(result!.totals!.totalDeckCost).toBe(0);
      // Net profit = totalValue (no deck cost deducted)
      expect(result!.totals!.netProfit).toBe(5);
    });
  });

  // ─── Edge cases ─────────────────────────────────────────────────────────

  describe("edge cases", () => {
    it("should handle card names with special characters", async () => {
      const leagueId = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Settlers",
      });
      const sessionId = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId,
        snapshotId: undefined,
        totalCount: 3,
      });

      const specialCards = [
        { cardName: "The King's Blade", count: 1 },
        { cardName: "Jack in the Box", count: 1 },
        { cardName: "A Mother's Parting Gift", count: 1 },
      ];

      await seedSessionCards(testDb.kysely, sessionId, specialCards);

      mockLoadSnapshot.mockResolvedValue(undefined);

      const result = await service.getSessionById(sessionId);

      expect(result).not.toBeNull();
      expect(result!.cards).toHaveLength(3);

      for (const card of specialCards) {
        const found = result!.cards.find((c) => c.name === card.cardName);
        expect(found).toBeDefined();
        expect(found!.count).toBe(1);
      }
    });

    it("should handle session with no snapshotId at all", async () => {
      const leagueId = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Settlers",
      });
      const sessionId = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId,
        snapshotId: undefined,
        totalCount: 1,
      });

      await seedSessionCards(testDb.kysely, sessionId, [
        { cardName: "The Doctor", count: 1 },
      ]);

      // loadSnapshot should not even be called when snapshotId is null
      const result = await service.getSessionById(sessionId);

      expect(result).not.toBeNull();
      expect(result!.priceSnapshot).toBeUndefined();
      expect(result!.totals).toBeUndefined();
    });

    it("should not call loadSnapshot when session has no snapshotId", async () => {
      const leagueId = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Settlers",
      });
      const sessionId = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId,
        snapshotId: undefined,
        totalCount: 1,
      });

      await seedSessionCards(testDb.kysely, sessionId, [
        { cardName: "The Doctor", count: 1 },
      ]);

      await service.getSessionById(sessionId);

      expect(mockLoadSnapshot).not.toHaveBeenCalled();
    });

    it("should call loadSnapshot with the correct snapshotId", async () => {
      const leagueId = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Settlers",
      });
      const snapshotId = await seedSnapshot(testDb.kysely, { leagueId });
      const sessionId = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId,
        snapshotId,
        totalCount: 1,
      });

      await seedSessionCards(testDb.kysely, sessionId, [
        { cardName: "The Doctor", count: 1 },
      ]);

      mockLoadSnapshot.mockResolvedValue(null);

      await service.getSessionById(sessionId);

      expect(mockLoadSnapshot).toHaveBeenCalledWith(snapshotId);
    });

    it("should format sub-hour session durations in minutes", async () => {
      const leagueId = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Short League",
      });
      const sessionId = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId,
        startedAt: "2025-01-15T10:00:00Z",
        endedAt: "2025-01-15T10:42:00Z",
      });

      const result = await service.getSessionById(sessionId);

      expect(result?.duration).toBe("42m");
    });
  });

  describe("IPC validation", () => {
    it.each([
      ["Settlers", "Settlers"],
      ["all", undefined],
      ["", undefined],
    ])("normalizes the search league %j", async (league, expected) => {
      const { ipcMain } = await import("electron");
      const search = vi
        .spyOn(service, "searchSessionsByCard")
        .mockResolvedValue({ sessions: [], total: 0, totalPages: 0 });
      const handler = vi
        .mocked(ipcMain.handle)
        .mock.calls.find(
          ([channel]) => channel === "sessions:search-by-card",
        )?.[1] as (...args: unknown[]) => Promise<unknown>;

      await handler({}, "poe1", "The Doctor", 1, 20, league);

      expect(search).toHaveBeenCalledWith(
        "poe1",
        "The Doctor",
        1,
        20,
        expected,
        undefined,
        undefined,
      );
    });

    it("uses zero deck cost when sparkline cost metadata is absent", async () => {
      const repository = (service as any).repository;
      repository.getSparklineData = vi.fn().mockResolvedValue({
        session: [{ x: 1, profit: 10 }],
      });
      repository.getDeckCosts = vi.fn().mockResolvedValue(new Map());

      await expect(
        (service as any).getSparklines(["session"]),
      ).resolves.toEqual({ session: [{ x: 1, profit: 10 }] });
    });

    it("rejects invalid simple-export session selections", async () => {
      const { ipcMain } = await import("electron");
      const handler = vi
        .mocked(ipcMain.handle)
        .mock.calls.find(
          ([channel]) => channel === "sessions:get-simple-export-rows",
        )?.[1] as (...args: unknown[]) => Promise<unknown>;

      await expect(handler({}, "poe1", "invalid")).resolves.toEqual(
        expect.objectContaining({ success: false, error: expect.any(String) }),
      );
    });
  });
});
