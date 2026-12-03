import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  createTestDatabase,
  seedCards,
  seedCsvExportSnapshot,
  seedDivinationCard,
  seedDivinationCardAvailability,
  seedDivinationCardRarity,
  seedLeague,
  seedSession,
  seedSessionCardEvents,
  seedSessionCards,
  seedSessionSummary,
  seedSnapshot,
  type TestDatabase,
} from "~/main/modules/__test-utils__/create-test-db";
import { CurrentSessionRepository } from "~/main/modules/current-session/CurrentSession.repository";

import { SessionsRepository } from "../Sessions.repository";

describe("SessionsRepository", () => {
  let testDb: TestDatabase;
  let repository: SessionsRepository;

  beforeEach(() => {
    testDb = createTestDatabase();
    repository = new SessionsRepository(testDb.kysely);
  });

  afterEach(async () => {
    await testDb.close();
  });

  it("uses per-session deck price overrides for sparkline costs, including zero", async () => {
    const leagueId = await seedLeague(testDb.kysely);
    const snapshotId = await seedSnapshot(testDb.kysely, {
      leagueId,
      stackedDeckChaosCost: 5,
    });
    for (const [id, price] of [
      ["custom-cost", 2.25],
      ["free-cost", 0],
    ] as const) {
      await seedSession(testDb.kysely, { id, leagueId, snapshotId });
      testDb.db
        .prepare("INSERT INTO app_metadata (key, value) VALUES (?, ?)")
        .run(`session:stacked-deck-price:${id}`, String(price));
    }
    expect(await repository.getDeckCosts(["custom-cost", "free-cost"])).toEqual(
      new Map([
        ["custom-cost", 2.25],
        ["free-cost", 0],
      ]),
    );
  });

  it("uses the saved deck price consistently in interrupted-session history and statistics", async () => {
    const leagueId = await seedLeague(testDb.kysely);
    const snapshotId = await seedSnapshot(testDb.kysely, {
      leagueId,
      stackedDeckChaosCost: 3,
      cardPrices: [{ cardName: "Audit", chaosValue: 2.5, divineValue: 0.025 }],
    });
    const sessionId = await seedSession(testDb.kysely, {
      leagueId,
      snapshotId,
      totalCount: 10,
      isActive: false,
    });
    await seedSessionCards(testDb.kysely, sessionId, [
      { cardName: "Audit", count: 10 },
    ]);
    testDb.db
      .prepare("INSERT INTO app_metadata (key, value) VALUES (?, ?)")
      .run(`session:stacked-deck-price:${sessionId}`, "2");
    expect((await repository.getSessionsPage("poe1", 10, 0))[0]).toMatchObject({
      netProfit: 5,
      stackedDeckChaosCost: 2,
    });
    expect(
      (await repository.getSessionsForExport("poe1", [sessionId]))[0],
    ).toMatchObject({ netProfit: 5, stackedDeckChaosCost: 2 });
    expect(await repository.getTotalNetProfit("poe1")).toMatchObject({
      totalProfit: 5,
      avgDeckCost: 2,
    });
    expect(await repository.getMostProfitableSession("poe1")).toMatchObject({
      profit: 5,
    });
    expect(await repository.getWinRate("poe1")).toMatchObject({ winRate: 1 });
    expect((await repository.getDeckCosts([sessionId])).get(sessionId)).toBe(2);
    await seedSessionSummary(testDb.kysely, {
      sessionId,
      totalDecksOpened: 10,
      stackedDeckChaosCost: 2,
      netProfit: 5,
    });
    expect(await repository.getTotalNetProfit("poe1")).toMatchObject({
      totalProfit: 5,
      avgDeckCost: 2,
    });
  });

  it.each([
    ["0", 0],
    ["2.25", 2.25],
    ["999", 999],
    ["1e-2", 0.01],
    ["invalid", null],
    ["", null],
    ["null", null],
    ["true", null],
    ["[]", null],
    ['"2"', null],
    ["-1", null],
    ["1000", null],
    ["Infinity", null],
    ["1e999", null],
  ])(
    "parses persisted price %s consistently for live and historical sessions",
    async (raw, expected) => {
      const leagueId = await seedLeague(testDb.kysely);
      const snapshotId = await seedSnapshot(testDb.kysely, {
        leagueId,
        stackedDeckChaosCost: 5,
      });
      const sessionId = await seedSession(testDb.kysely, {
        leagueId,
        snapshotId,
      });
      const save = testDb.db.prepare(
        "INSERT INTO app_metadata (key, value) VALUES (?, ?)",
      );
      save.run(`session:stacked-deck-price:${sessionId}`, raw);
      save.run("current-session:stacked-deck-price:poe1", raw);
      save.run("current-session:hide-below-chaos:poe1", raw);
      const live = new CurrentSessionRepository(testDb.kysely);
      expect(live.getStackedDeckPriceOverride(testDb.db, "poe1")).toBe(
        expected,
      );
      expect(live.getCardPriceThreshold(testDb.db, "poe1")).toBe(expected ?? 0);
      expect(
        (await repository.getSessionById(sessionId))?.stackedDeckPriceOverride,
      ).toBe(expected);
      expect((await repository.getDeckCosts([sessionId])).get(sessionId)).toBe(
        expected ?? 5,
      );
    },
  );

  describe("empty-input fast paths", () => {
    it("returns no export sessions for an empty selection", async () => {
      await expect(
        repository.getSessionsForExport("poe1", []),
      ).resolves.toEqual([]);
    });

    it("skips aggregate recomputation when no scopes are affected", async () => {
      await expect(
        (repository as any).recomputeCardAggregates(testDb.kysely, "poe1", []),
      ).resolves.toBeUndefined();
    });

    it("recomputes a league scope without the all-time scope", async () => {
      await expect(
        (repository as any).recomputeCardAggregates(testDb.kysely, "poe1", [
          "Settlers",
        ]),
      ).resolves.toBeUndefined();
    });

    it("recomputes the all-time scope without league scopes", async () => {
      await expect(
        (repository as any).recomputeCardAggregates(testDb.kysely, "poe1", [
          "all-time",
        ]),
      ).resolves.toBeUndefined();
    });
  });

  // ─── getSessionCount ─────────────────────────────────────────────────

  describe("getSessionCount", () => {
    it("should return 0 when no sessions exist", async () => {
      const count = await repository.getSessionCount("poe1");
      expect(count).toBe(0);
    });

    it("should return the count of sessions for a given game", async () => {
      const leagueId = await seedLeague(testDb.kysely, { game: "poe1" });
      await seedSession(testDb.kysely, { game: "poe1", leagueId });
      await seedSession(testDb.kysely, { game: "poe1", leagueId });
      await seedSession(testDb.kysely, { game: "poe1", leagueId });

      const count = await repository.getSessionCount("poe1");
      expect(count).toBe(3);
    });

    it("should filter the session count by league when provided", async () => {
      const mirageLeague = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Mirage",
      });
      const keepersLeague = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Keepers",
      });

      await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId: mirageLeague,
      });
      await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId: mirageLeague,
      });
      await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId: keepersLeague,
      });

      await expect(repository.getSessionCount("poe1", "Mirage")).resolves.toBe(
        2,
      );
      await expect(repository.getSessionCount("poe1", "Keepers")).resolves.toBe(
        1,
      );
    });

    it("should only count sessions for the specified game", async () => {
      const poe1League = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Settlers",
      });
      const poe2League = await seedLeague(testDb.kysely, {
        game: "poe2",
        name: "Dawn",
      });

      await seedSession(testDb.kysely, { game: "poe1", leagueId: poe1League });
      await seedSession(testDb.kysely, { game: "poe1", leagueId: poe1League });
      await seedSession(testDb.kysely, { game: "poe2", leagueId: poe2League });

      const poe1Count = await repository.getSessionCount("poe1");
      const poe2Count = await repository.getSessionCount("poe2");

      expect(poe1Count).toBe(2);
      expect(poe2Count).toBe(1);
    });

    it("should count both active and inactive sessions", async () => {
      const leagueId = await seedLeague(testDb.kysely, { game: "poe1" });
      await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId,
        isActive: true,
      });
      await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId,
        isActive: false,
        endedAt: "2025-01-15T12:00:00Z",
      });

      const count = await repository.getSessionCount("poe1");
      expect(count).toBe(2);
    });
  });

  // ─── getSessionLeagues ───────────────────────────────────────────────

  describe("getSessionLeagues", () => {
    it("should return empty array when no sessions exist", async () => {
      await expect(repository.getSessionLeagues("poe1")).resolves.toEqual([]);
    });

    it("should return distinct leagues that have sessions for a game", async () => {
      const mirageLeague = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Mirage",
      });
      const keepersLeague = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Keepers",
      });
      const poe2League = await seedLeague(testDb.kysely, {
        game: "poe2",
        name: "Dawn",
      });

      await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId: mirageLeague,
      });
      await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId: mirageLeague,
      });
      await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId: keepersLeague,
      });
      await seedSession(testDb.kysely, {
        game: "poe2",
        leagueId: poe2League,
      });

      await expect(repository.getSessionLeagues("poe1")).resolves.toEqual([
        "Keepers",
        "Mirage",
      ]);
    });
  });

  // ─── getSessionById ──────────────────────────────────────────────────

  describe("getSessionById", () => {
    it("should return null for a non-existent session", async () => {
      const result = await repository.getSessionById("non-existent-id");
      expect(result).toBeNull();
    });

    it("should return session details with correctly mapped fields", async () => {
      const leagueId = await seedLeague(testDb.kysely, {
        id: "league-1",
        game: "poe1",
        name: "Settlers",
      });
      const snapshotId = await seedSnapshot(testDb.kysely, {
        id: "snap-1",
        leagueId,
      });
      const sessionId = await seedSession(testDb.kysely, {
        id: "session-1",
        game: "poe1",
        leagueId,
        snapshotId,
        startedAt: "2025-01-15T10:00:00Z",
        endedAt: "2025-01-15T11:30:00Z",
        totalCount: 150,
        isActive: false,
      });

      const result = await repository.getSessionById(sessionId);

      expect(result).not.toBeNull();
      expect(result!.id).toBe("session-1");
      expect(result!.game).toBe("poe1");
      expect(result!.leagueId).toBe("league-1");
      expect(result!.league).toBe("Settlers");
      expect(result!.snapshotId).toBe("snap-1");
      expect(result!.startedAt).toBe("2025-01-15T10:00:00Z");
      expect(result!.endedAt).toBe("2025-01-15T11:30:00Z");
      expect(result!.totalCount).toBe(150);
      expect(result!.isActive).toBe(false);
    });

    it("should include persisted summary pricing totals when present", async () => {
      const leagueId = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Settlers",
      });
      const sessionId = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId,
        totalCount: 40,
      });
      await seedSessionSummary(testDb.kysely, {
        sessionId,
        totalDecksOpened: 40,
        totalValue: 18.47,
        netProfit: -187.53,
        chaosToDivineRatio: 479.16,
        stackedDeckChaosCost: 5.15,
      });

      const result = await repository.getSessionById(sessionId);

      expect(result).not.toBeNull();
      expect(result!.persistedTotals).toEqual({
        totalValue: 18.47,
        netProfit: -187.53,
        chaosToDivineRatio: 479.16,
        stackedDeckChaosCost: 5.15,
        totalDeckCost: 206,
      });
    });

    it("should derive persisted net profit when a legacy summary omits it", async () => {
      const leagueId = await seedLeague(testDb.kysely);
      const sessionId = await seedSession(testDb.kysely, {
        leagueId,
        totalCount: 10,
      });
      await seedSessionSummary(testDb.kysely, {
        sessionId,
        totalDecksOpened: 10,
        totalValue: 100,
        netProfit: null,
        stackedDeckChaosCost: 2,
      });
      await testDb.kysely
        .updateTable("session_summaries")
        .set({ net_profit: null })
        .where("session_id", "=", sessionId)
        .execute();

      const result = await repository.getSessionById(sessionId);

      expect(result?.persistedTotals?.netProfit).toBe(80);
    });

    it("should convert isActive from integer to boolean (active)", async () => {
      const leagueId = await seedLeague(testDb.kysely);
      const sessionId = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId,
        isActive: true,
      });

      const result = await repository.getSessionById(sessionId);

      expect(result).not.toBeNull();
      expect(result!.isActive).toBe(true);
      expect(typeof result!.isActive).toBe("boolean");
    });

    it("should convert isActive from integer to boolean (inactive)", async () => {
      const leagueId = await seedLeague(testDb.kysely);
      const sessionId = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId,
        isActive: false,
      });

      const result = await repository.getSessionById(sessionId);

      expect(result).not.toBeNull();
      expect(result!.isActive).toBe(false);
      expect(typeof result!.isActive).toBe("boolean");
    });

    it("should handle null snapshotId", async () => {
      const leagueId = await seedLeague(testDb.kysely);
      const sessionId = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId,
        // no snapshotId — defaults to null
      });

      const result = await repository.getSessionById(sessionId);

      expect(result).not.toBeNull();
      expect(result!.snapshotId).toBeNull();
    });

    it("should handle null endedAt for active sessions", async () => {
      const leagueId = await seedLeague(testDb.kysely);
      const sessionId = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId,
        isActive: true,
        endedAt: null,
      });

      const result = await repository.getSessionById(sessionId);

      expect(result).not.toBeNull();
      expect(result!.endedAt).toBeNull();
      expect(result!.isActive).toBe(true);
    });
  });

  // ─── getSessionsPage ────────────────────────────────────────────────

  describe("getSessionsPage", () => {
    it("should return empty array when no sessions exist", async () => {
      const sessions = await repository.getSessionsPage("poe1", 10, 0);
      expect(sessions).toEqual([]);
    });

    it("should return sessions for the specified game only", async () => {
      const poe1League = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Settlers",
      });
      const poe2League = await seedLeague(testDb.kysely, {
        game: "poe2",
        name: "Dawn",
      });

      await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId: poe1League,
        totalCount: 10,
        isActive: false,
      });
      await seedSession(testDb.kysely, {
        game: "poe2",
        leagueId: poe2League,
        totalCount: 20,
        isActive: false,
      });

      const poe1Sessions = await repository.getSessionsPage("poe1", 10, 0);
      const poe2Sessions = await repository.getSessionsPage("poe2", 10, 0);

      expect(poe1Sessions).toHaveLength(1);
      expect(poe2Sessions).toHaveLength(1);
      expect(poe1Sessions[0].game).toBe("poe1");
      expect(poe2Sessions[0].game).toBe("poe2");
    });

    it("should filter sessions by league when provided", async () => {
      const mirageLeague = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Mirage",
      });
      const keepersLeague = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Keepers",
      });

      await seedSession(testDb.kysely, {
        id: "mirage-new",
        game: "poe1",
        leagueId: mirageLeague,
        startedAt: "2025-01-03T10:00:00Z",
      });
      await seedSession(testDb.kysely, {
        id: "keepers-session",
        game: "poe1",
        leagueId: keepersLeague,
        startedAt: "2025-01-04T10:00:00Z",
      });
      await seedSession(testDb.kysely, {
        id: "mirage-old",
        game: "poe1",
        leagueId: mirageLeague,
        startedAt: "2025-01-01T10:00:00Z",
      });

      const sessions = await repository.getSessionsPage(
        "poe1",
        10,
        0,
        "Mirage",
      );

      expect(sessions.map((session) => session.sessionId)).toEqual([
        "mirage-new",
        "mirage-old",
      ]);
      expect(sessions.every((session) => session.league === "Mirage")).toBe(
        true,
      );
    });

    it("should order sessions by started_at descending", async () => {
      const leagueId = await seedLeague(testDb.kysely);

      await seedSession(testDb.kysely, {
        id: "oldest",
        game: "poe1",
        leagueId,
        startedAt: "2025-01-10T10:00:00Z",
        isActive: false,
      });
      await seedSession(testDb.kysely, {
        id: "newest",
        game: "poe1",
        leagueId,
        startedAt: "2025-01-15T10:00:00Z",
        isActive: false,
      });
      await seedSession(testDb.kysely, {
        id: "middle",
        game: "poe1",
        leagueId,
        startedAt: "2025-01-12T10:00:00Z",
        isActive: false,
      });

      const sessions = await repository.getSessionsPage("poe1", 10, 0);

      expect(sessions).toHaveLength(3);
      expect(sessions[0].sessionId).toBe("newest");
      expect(sessions[1].sessionId).toBe("middle");
      expect(sessions[2].sessionId).toBe("oldest");
    });

    it("should respect limit parameter", async () => {
      const leagueId = await seedLeague(testDb.kysely);

      for (let i = 0; i < 5; i++) {
        await seedSession(testDb.kysely, {
          game: "poe1",
          leagueId,
          startedAt: `2025-01-${String(10 + i).padStart(2, "0")}T10:00:00Z`,
          isActive: false,
        });
      }

      const sessions = await repository.getSessionsPage("poe1", 3, 0);
      expect(sessions).toHaveLength(3);
    });

    it("should respect offset parameter for pagination", async () => {
      const leagueId = await seedLeague(testDb.kysely);

      for (let i = 0; i < 5; i++) {
        await seedSession(testDb.kysely, {
          id: `session-${i}`,
          game: "poe1",
          leagueId,
          startedAt: `2025-01-${String(10 + i).padStart(2, "0")}T10:00:00Z`,
          isActive: false,
        });
      }

      const page1 = await repository.getSessionsPage("poe1", 2, 0);
      const page2 = await repository.getSessionsPage("poe1", 2, 2);
      const page3 = await repository.getSessionsPage("poe1", 2, 4);

      expect(page1).toHaveLength(2);
      expect(page2).toHaveLength(2);
      expect(page3).toHaveLength(1);

      // Sessions are ordered by started_at desc, so session-4 is newest
      expect(page1[0].sessionId).toBe("session-4");
      expect(page1[1].sessionId).toBe("session-3");
      expect(page2[0].sessionId).toBe("session-2");
      expect(page2[1].sessionId).toBe("session-1");
      expect(page3[0].sessionId).toBe("session-0");
    });

    it("should convert isActive to boolean in results", async () => {
      const leagueId = await seedLeague(testDb.kysely);

      await seedSession(testDb.kysely, {
        id: "active-session",
        game: "poe1",
        leagueId,
        isActive: true,
        startedAt: "2025-01-15T10:00:00Z",
      });
      await seedSession(testDb.kysely, {
        id: "inactive-session",
        game: "poe1",
        leagueId,
        isActive: false,
        startedAt: "2025-01-14T10:00:00Z",
        endedAt: "2025-01-14T11:00:00Z",
      });

      const sessions = await repository.getSessionsPage("poe1", 10, 0);

      expect(sessions).toHaveLength(2);
      expect(sessions[0].sessionId).toBe("active-session");
      expect(sessions[0].isActive).toBe(true);
      expect(typeof sessions[0].isActive).toBe("boolean");
      expect(sessions[1].sessionId).toBe("inactive-session");
      expect(sessions[1].isActive).toBe(false);
      expect(typeof sessions[1].isActive).toBe("boolean");
    });

    it("should include league name from joined leagues table", async () => {
      const leagueId = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Settlers of Kalguur",
      });

      await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId,
        isActive: false,
      });

      const sessions = await repository.getSessionsPage("poe1", 10, 0);

      expect(sessions).toHaveLength(1);
      expect(sessions[0].league).toBe("Settlers of Kalguur");
    });

    // ─── Summary vs Computed Values ──────────────────────────────────

    describe("with session_summaries (COALESCE priority)", () => {
      it("should prefer summary values when session_summaries row exists", async () => {
        const leagueId = await seedLeague(testDb.kysely, {
          game: "poe1",
          name: "Settlers",
        });
        const snapshotId = await seedSnapshot(testDb.kysely, {
          leagueId,
          chaosToDivineRatio: 180,
          stackedDeckChaosCost: 2,
        });

        const sessionId = await seedSession(testDb.kysely, {
          game: "poe1",
          leagueId,
          snapshotId,
          startedAt: "2025-01-15T10:00:00Z",
          endedAt: "2025-01-15T11:00:00Z",
          totalCount: 100,
          isActive: false,
        });

        // Summary row with different values — these should take priority
        await seedSessionSummary(testDb.kysely, {
          sessionId,
          game: "poe1",
          league: "Settlers",
          startedAt: "2025-01-15T10:00:00Z",
          endedAt: "2025-01-15T11:00:00Z",
          durationMinutes: 60,
          totalDecksOpened: 100,
          totalValue: 5000,
          netProfit: 4700,
          chaosToDivineRatio: 200,
          stackedDeckChaosCost: 3,
        });

        const sessions = await repository.getSessionsPage("poe1", 10, 0);

        expect(sessions).toHaveLength(1);
        const s = sessions[0];

        expect(s.durationMinutes).toBe(60);
        expect(s.totalDecksOpened).toBe(100);
        expect(s.totalValue).toBe(5000);
        expect(s.netProfit).toBe(4700);
        // Summary chaos-to-divine should take priority over snapshot
        expect(s.chaosToDivineRatio).toBe(200);
        expect(s.stackedDeckChaosCost).toBe(3);
      });

      it("should handle null net profit in summary", async () => {
        const leagueId = await seedLeague(testDb.kysely, {
          game: "poe1",
          name: "Settlers",
        });
        const sessionId = await seedSession(testDb.kysely, {
          game: "poe1",
          leagueId,
          isActive: false,
          startedAt: "2025-01-15T10:00:00Z",
          endedAt: "2025-01-15T11:00:00Z",
        });

        await seedSessionSummary(testDb.kysely, {
          sessionId,
          netProfit: null,
        });

        const sessions = await repository.getSessionsPage("poe1", 10, 0);
        expect(sessions).toHaveLength(1);
        // When summary has null, COALESCE falls through to computed value
        // Since no snapshot/session_cards, computed value will be 0 - 0 = 0
        expect(sessions[0].netProfit).not.toBeUndefined();
      });
    });

    describe("without session_summaries (computed values)", () => {
      it("should compute totalDecksOpened from session total_count", async () => {
        const leagueId = await seedLeague(testDb.kysely);
        await seedSession(testDb.kysely, {
          game: "poe1",
          leagueId,
          totalCount: 250,
          isActive: false,
          startedAt: "2025-01-15T10:00:00Z",
          endedAt: "2025-01-15T11:30:00Z",
        });

        const sessions = await repository.getSessionsPage("poe1", 10, 0);

        expect(sessions).toHaveLength(1);
        expect(sessions[0].totalDecksOpened).toBe(250);
      });

      it("should compute durationMinutes from startedAt and endedAt", async () => {
        const leagueId = await seedLeague(testDb.kysely);
        await seedSession(testDb.kysely, {
          game: "poe1",
          leagueId,
          startedAt: "2025-01-15T10:00:00Z",
          endedAt: "2025-01-15T11:30:00Z",
          isActive: false,
        });

        const sessions = await repository.getSessionsPage("poe1", 10, 0);

        expect(sessions).toHaveLength(1);
        expect(sessions[0].durationMinutes).toBe(90);
      });

      it("should return null durationMinutes when endedAt is null", async () => {
        const leagueId = await seedLeague(testDb.kysely);
        await seedSession(testDb.kysely, {
          game: "poe1",
          leagueId,
          startedAt: "2025-01-15T10:00:00Z",
          endedAt: null,
          isActive: true,
        });

        const sessions = await repository.getSessionsPage("poe1", 10, 0);

        expect(sessions).toHaveLength(1);
        expect(sessions[0].durationMinutes).toBeNull();
      });

      it("should compute exchange value from session_cards and snapshot_card_prices", async () => {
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
              divineValue: 25,
            },
            {
              cardName: "Rain of Chaos",
              chaosValue: 2,
              divineValue: 0.01,
            },
          ],
        });

        const sessionId = await seedSession(testDb.kysely, {
          game: "poe1",
          leagueId,
          snapshotId,
          totalCount: 50,
          isActive: false,
          startedAt: "2025-01-15T10:00:00Z",
          endedAt: "2025-01-15T11:00:00Z",
        });

        await seedSessionCards(testDb.kysely, sessionId, [
          { cardName: "The Doctor", count: 2 },
          { cardName: "Rain of Chaos", count: 10 },
        ]);

        const sessions = await repository.getSessionsPage("poe1", 10, 0);

        expect(sessions).toHaveLength(1);
        // Exchange value = (2 * 5000) + (10 * 2) = 10020
        expect(sessions[0].totalValue).toBe(10020);
      });

      it("should exclude hidden exchange-priced cards from exchange value", async () => {
        const leagueId = await seedLeague(testDb.kysely);
        const snapshotId = await seedSnapshot(testDb.kysely, {
          leagueId,
          cardPrices: [
            {
              cardName: "The Doctor",
              chaosValue: 5000,
              divineValue: 25,
            },
            {
              cardName: "Rain of Chaos",
              chaosValue: 2,
              divineValue: 0.01,
            },
          ],
        });

        const sessionId = await seedSession(testDb.kysely, {
          game: "poe1",
          leagueId,
          snapshotId,
          totalCount: 50,
          isActive: false,
          startedAt: "2025-01-15T10:00:00Z",
          endedAt: "2025-01-15T11:00:00Z",
        });

        await seedSessionCards(testDb.kysely, sessionId, [
          { cardName: "The Doctor", count: 2, hidePrice: true },
          { cardName: "Rain of Chaos", count: 10 },
        ]);

        const sessions = await repository.getSessionsPage("poe1", 10, 0);

        expect(sessions).toHaveLength(1);
        // Only Rain of Chaos counted: 10 * 2 = 20
        expect(sessions[0].totalValue).toBe(20);
      });

      it("should compute net profit as value minus deck cost", async () => {
        const leagueId = await seedLeague(testDb.kysely);
        const snapshotId = await seedSnapshot(testDb.kysely, {
          leagueId,
          stackedDeckChaosCost: 3,
          cardPrices: [
            {
              cardName: "The Doctor",
              chaosValue: 5000,
              divineValue: 25,
            },
            {
              cardName: "The Doctor",
              chaosValue: 4800,
              divineValue: 24,
            },
          ],
        });

        const sessionId = await seedSession(testDb.kysely, {
          game: "poe1",
          leagueId,
          snapshotId,
          totalCount: 100,
          isActive: false,
          startedAt: "2025-01-15T10:00:00Z",
          endedAt: "2025-01-15T11:00:00Z",
        });

        await seedSessionCards(testDb.kysely, sessionId, [
          { cardName: "The Doctor", count: 1 },
        ]);

        const sessions = await repository.getSessionsPage("poe1", 10, 0);

        expect(sessions).toHaveLength(1);
        // Exchange net profit = 5000 - (3 * 100) = 4700
        expect(sessions[0].netProfit).toBe(4700);
      });

      it("should use snapshot chaos-to-divine ratios when no summary exists", async () => {
        const leagueId = await seedLeague(testDb.kysely);
        const snapshotId = await seedSnapshot(testDb.kysely, {
          leagueId,
          chaosToDivineRatio: 210,
          stackedDeckChaosCost: 4,
        });

        await seedSession(testDb.kysely, {
          game: "poe1",
          leagueId,
          snapshotId,
          totalCount: 50,
          isActive: false,
          startedAt: "2025-01-15T10:00:00Z",
          endedAt: "2025-01-15T11:00:00Z",
        });

        const sessions = await repository.getSessionsPage("poe1", 10, 0);

        expect(sessions).toHaveLength(1);
        expect(sessions[0].chaosToDivineRatio).toBe(210);
        expect(sessions[0].stackedDeckChaosCost).toBe(4);
      });

      it("should default to 0 for chaos-to-divine when no snapshot exists", async () => {
        const leagueId = await seedLeague(testDb.kysely);
        await seedSession(testDb.kysely, {
          game: "poe1",
          leagueId,
          // no snapshotId
          isActive: false,
          startedAt: "2025-01-15T10:00:00Z",
          endedAt: "2025-01-15T11:00:00Z",
        });

        const sessions = await repository.getSessionsPage("poe1", 10, 0);

        expect(sessions).toHaveLength(1);
        expect(sessions[0].chaosToDivineRatio).toBe(0);
        expect(sessions[0].stackedDeckChaosCost).toBe(0);
      });

      it("should return 0 for values when session has no cards and no snapshot", async () => {
        const leagueId = await seedLeague(testDb.kysely);
        await seedSession(testDb.kysely, {
          game: "poe1",
          leagueId,
          totalCount: 0,
          isActive: false,
          startedAt: "2025-01-15T10:00:00Z",
          endedAt: "2025-01-15T11:00:00Z",
        });

        const sessions = await repository.getSessionsPage("poe1", 10, 0);

        expect(sessions).toHaveLength(1);
        expect(sessions[0].totalValue).toBe(0);
      });
    });

    describe("DTO structure", () => {
      it("should return DTOs with all expected fields", async () => {
        const leagueId = await seedLeague(testDb.kysely, {
          game: "poe1",
          name: "Settlers",
        });
        await seedSession(testDb.kysely, {
          game: "poe1",
          leagueId,
          isActive: false,
          startedAt: "2025-01-15T10:00:00Z",
          endedAt: "2025-01-15T11:00:00Z",
        });

        const sessions = await repository.getSessionsPage("poe1", 10, 0);

        expect(sessions).toHaveLength(1);
        const s = sessions[0];

        const expectedKeys = [
          "sessionId",
          "game",
          "league",
          "startedAt",
          "endedAt",
          "durationMinutes",
          "totalDecksOpened",
          "totalValue",
          "netProfit",
          "chaosToDivineRatio",
          "stackedDeckChaosCost",
          "isActive",
        ];

        expect(Object.keys(s).sort()).toEqual(expectedKeys.sort());
      });
    });
  });

  // ─── getSessionCards ─────────────────────────────────────────────────

  describe("getSessionCards", () => {
    it("loads current future-session preferences for the session's game", async () => {
      const leagueId = await seedLeague(testDb.kysely, { game: "poe1" });
      const sessionId = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId,
      });
      await seedSessionCards(testDb.kysely, sessionId, [
        { cardName: "The Doctor", count: 1, hidePrice: true },
        { cardName: "The Nurse", count: 1 },
      ]);
      const preferences = new CurrentSessionRepository(testDb.kysely);
      preferences.setCardsHiddenIndefinitely(
        testDb.db,
        "poe1",
        ["The Doctor"],
        true,
      );
      preferences.setCardsHiddenIndefinitely(
        testDb.db,
        "poe2",
        ["The Nurse"],
        true,
      );
      const cards = await repository.getSessionCards(sessionId);
      expect(
        cards.find((card) => card.cardName === "The Doctor"),
      ).toMatchObject({ hideIndefinitely: true, hidePrice: true });
      expect(cards.find((card) => card.cardName === "The Nurse")).toMatchObject(
        { hideIndefinitely: false, hidePrice: false },
      );
    });

    it("should return empty array when session has no cards", async () => {
      const leagueId = await seedLeague(testDb.kysely);
      const sessionId = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId,
      });

      const cards = await repository.getSessionCards(sessionId);
      expect(cards).toEqual([]);
    });

    it("should return empty array for non-existent session", async () => {
      const cards = await repository.getSessionCards("non-existent");
      expect(cards).toEqual([]);
    });

    it("should return cards with correctly mapped fields", async () => {
      const leagueId = await seedLeague(testDb.kysely, { name: "Settlers" });
      const sessionId = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId,
      });

      await seedSessionCards(testDb.kysely, sessionId, [
        { cardName: "The Doctor", count: 3 },
        { cardName: "Rain of Chaos", count: 15 },
      ]);

      const cards = await repository.getSessionCards(sessionId);

      expect(cards).toHaveLength(2);

      const doctor = cards.find((c) => c.cardName === "The Doctor");
      const rain = cards.find((c) => c.cardName === "Rain of Chaos");

      expect(doctor).toBeDefined();
      expect(doctor!.count).toBe(3);
      expect(rain).toBeDefined();
      expect(rain!.count).toBe(15);
    });

    it("should include divination card metadata when available", async () => {
      const leagueId = await seedLeague(testDb.kysely, { name: "Settlers" });
      const sessionId = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId,
      });

      await seedDivinationCard(testDb.kysely, {
        game: "poe1",
        name: "The Doctor",
        stackSize: 8,
        description: "A powerful card",
        rewardHtml: "<span>Headhunter</span>",
        artSrc: "https://example.com/doctor.png",
        flavourHtml: "<i>Trust me</i>",
      });

      await seedDivinationCardRarity(testDb.kysely, {
        game: "poe1",
        league: "Settlers",
        cardName: "The Doctor",
        rarity: 1,
      });

      await seedSessionCards(testDb.kysely, sessionId, [
        { cardName: "The Doctor", count: 2 },
      ]);

      const cards = await repository.getSessionCards(sessionId);

      expect(cards).toHaveLength(1);
      expect(cards[0].divinationCard).toBeDefined();
      expect(cards[0].divinationCard!.stackSize).toBe(8);
      expect(cards[0].divinationCard!.description).toBe("A powerful card");
      expect(cards[0].divinationCard!.rewardHtml).toBe(
        "<span>Headhunter</span>",
      );
      expect(cards[0].divinationCard!.artSrc).toBe(
        "https://example.com/doctor.png",
      );
      expect(cards[0].divinationCard!.flavourHtml).toBe("<i>Trust me</i>");
      expect(cards[0].divinationCard!.rarity).toBe(1);
    });

    it("should default rarity to 4 when no rarity data exists", async () => {
      const leagueId = await seedLeague(testDb.kysely, { name: "Settlers" });
      const sessionId = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId,
      });

      await seedDivinationCard(testDb.kysely, {
        game: "poe1",
        name: "The Doctor",
        stackSize: 8,
      });
      // No rarity data seeded

      await seedSessionCards(testDb.kysely, sessionId, [
        { cardName: "The Doctor", count: 1 },
      ]);

      const cards = await repository.getSessionCards(sessionId);

      expect(cards).toHaveLength(1);
      expect(cards[0].divinationCard).toBeDefined();
      expect(cards[0].divinationCard!.rarity).toBe(4);
    });

    it("should set divinationCard to undefined when no matching div card exists", async () => {
      const leagueId = await seedLeague(testDb.kysely, { name: "Settlers" });
      const sessionId = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId,
      });

      await seedSessionCards(testDb.kysely, sessionId, [
        { cardName: "Unknown Card", count: 1 },
      ]);

      const cards = await repository.getSessionCards(sessionId);

      expect(cards).toHaveLength(1);
      expect(cards[0].cardName).toBe("Unknown Card");
      expect(cards[0].divinationCard).toBeUndefined();
    });

    it("should only return cards for the specified session", async () => {
      const leagueId = await seedLeague(testDb.kysely);
      const session1 = await seedSession(testDb.kysely, {
        id: "s1",
        game: "poe1",
        leagueId,
      });
      const session2 = await seedSession(testDb.kysely, {
        id: "s2",
        game: "poe1",
        leagueId,
      });

      await seedSessionCards(testDb.kysely, session1, [
        { cardName: "The Doctor", count: 1 },
        { cardName: "Rain of Chaos", count: 5 },
      ]);
      await seedSessionCards(testDb.kysely, session2, [
        { cardName: "The Fiend", count: 2 },
      ]);

      const cards1 = await repository.getSessionCards(session1);
      const cards2 = await repository.getSessionCards(session2);

      expect(cards1).toHaveLength(2);
      expect(cards2).toHaveLength(1);
      expect(cards1.map((c) => c.cardName).sort()).toEqual([
        "Rain of Chaos",
        "The Doctor",
      ]);
      expect(cards2[0].cardName).toBe("The Fiend");
    });

    it("should match divination card by game correctly", async () => {
      const poe1League = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Settlers",
      });
      const poe2League = await seedLeague(testDb.kysely, {
        game: "poe2",
        name: "Dawn",
      });

      // Card exists for poe1 but not poe2
      await seedDivinationCard(testDb.kysely, {
        game: "poe1",
        name: "The Doctor",
        stackSize: 8,
      });

      const poe1Session = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId: poe1League,
      });
      const poe2Session = await seedSession(testDb.kysely, {
        game: "poe2",
        leagueId: poe2League,
      });

      await seedSessionCards(testDb.kysely, poe1Session, [
        { cardName: "The Doctor", count: 1 },
      ]);
      await seedSessionCards(testDb.kysely, poe2Session, [
        { cardName: "The Doctor", count: 1 },
      ]);

      const poe1Cards = await repository.getSessionCards(poe1Session);
      const poe2Cards = await repository.getSessionCards(poe2Session);

      // poe1 should find divination card metadata
      expect(poe1Cards[0].divinationCard).toBeDefined();
      expect(poe1Cards[0].divinationCard!.stackSize).toBe(8);

      // poe2 should NOT find divination card metadata (it's only in poe1)
      expect(poe2Cards[0].divinationCard).toBeUndefined();
    });
  });

  // ─── searchSessionsByCard ────────────────────────────────────────────

  describe("searchSessionsByCard", () => {
    it("should return empty array when no sessions contain the card", async () => {
      const leagueId = await seedLeague(testDb.kysely);
      const sessionId = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId,
        totalCount: 10,
        isActive: false,
      });
      await seedSessionCards(testDb.kysely, sessionId, [
        { cardName: "Rain of Chaos", count: 5 },
      ]);

      const results = await repository.searchSessionsByCard(
        "poe1",
        "The Doctor",
        10,
        0,
      );
      expect(results).toEqual([]);
    });

    it("should find sessions containing a card by exact name", async () => {
      const leagueId = await seedLeague(testDb.kysely, { name: "Settlers" });
      const snapshotId = await seedSnapshot(testDb.kysely, { leagueId });
      const sessionId = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId,
        snapshotId,
        totalCount: 50,
        isActive: false,
        startedAt: "2025-01-15T10:00:00Z",
        endedAt: "2025-01-15T11:00:00Z",
      });

      await seedSessionCards(testDb.kysely, sessionId, [
        { cardName: "The Doctor", count: 2 },
        { cardName: "Rain of Chaos", count: 10 },
      ]);

      const results = await repository.searchSessionsByCard(
        "poe1",
        "The Doctor",
        10,
        0,
      );

      expect(results).toHaveLength(1);
      expect(results[0].sessionId).toBe(sessionId);
    });

    it("should perform partial matching (LIKE %name%)", async () => {
      const leagueId = await seedLeague(testDb.kysely, { name: "Settlers" });
      const sessionId = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId,
        totalCount: 50,
        isActive: false,
        startedAt: "2025-01-15T10:00:00Z",
        endedAt: "2025-01-15T11:00:00Z",
      });

      await seedSessionCards(testDb.kysely, sessionId, [
        { cardName: "The Doctor", count: 1 },
        { cardName: "Rain of Chaos", count: 5 },
      ]);

      // Searching with partial name
      const results = await repository.searchSessionsByCard(
        "poe1",
        "Doctor",
        10,
        0,
      );

      expect(results).toHaveLength(1);
    });

    it("should only return sessions for the specified game", async () => {
      const poe1League = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Settlers",
      });
      const poe2League = await seedLeague(testDb.kysely, {
        game: "poe2",
        name: "Dawn",
      });

      const poe1Session = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId: poe1League,
        totalCount: 10,
        isActive: false,
        startedAt: "2025-01-15T10:00:00Z",
        endedAt: "2025-01-15T11:00:00Z",
      });
      const poe2Session = await seedSession(testDb.kysely, {
        game: "poe2",
        leagueId: poe2League,
        totalCount: 20,
        isActive: false,
        startedAt: "2025-01-15T10:00:00Z",
        endedAt: "2025-01-15T11:00:00Z",
      });

      await seedSessionCards(testDb.kysely, poe1Session, [
        { cardName: "The Doctor", count: 1 },
      ]);
      await seedSessionCards(testDb.kysely, poe2Session, [
        { cardName: "The Doctor", count: 1 },
      ]);

      const poe1Results = await repository.searchSessionsByCard(
        "poe1",
        "The Doctor",
        10,
        0,
      );
      const poe2Results = await repository.searchSessionsByCard(
        "poe2",
        "The Doctor",
        10,
        0,
      );

      expect(poe1Results).toHaveLength(1);
      expect(poe1Results[0].game).toBe("poe1");
      expect(poe2Results).toHaveLength(1);
      expect(poe2Results[0].game).toBe("poe2");
    });

    it("should only return sessions with total_count > 0", async () => {
      const leagueId = await seedLeague(testDb.kysely, { name: "Settlers" });

      // Session with totalCount = 0 (empty session)
      const emptySession = await seedSession(testDb.kysely, {
        id: "empty",
        game: "poe1",
        leagueId,
        totalCount: 0,
        isActive: false,
        startedAt: "2025-01-14T10:00:00Z",
        endedAt: "2025-01-14T11:00:00Z",
      });

      // Session with totalCount > 0
      const fullSession = await seedSession(testDb.kysely, {
        id: "full",
        game: "poe1",
        leagueId,
        totalCount: 50,
        isActive: false,
        startedAt: "2025-01-15T10:00:00Z",
        endedAt: "2025-01-15T11:00:00Z",
      });

      await seedSessionCards(testDb.kysely, emptySession, [
        { cardName: "The Doctor", count: 1 },
      ]);
      await seedSessionCards(testDb.kysely, fullSession, [
        { cardName: "The Doctor", count: 2 },
      ]);

      const results = await repository.searchSessionsByCard(
        "poe1",
        "The Doctor",
        10,
        0,
      );

      expect(results).toHaveLength(1);
      expect(results[0].sessionId).toBe("full");
    });

    it("should order results by started_at descending", async () => {
      const leagueId = await seedLeague(testDb.kysely, { name: "Settlers" });

      const oldSession = await seedSession(testDb.kysely, {
        id: "old",
        game: "poe1",
        leagueId,
        totalCount: 10,
        isActive: false,
        startedAt: "2025-01-10T10:00:00Z",
        endedAt: "2025-01-10T11:00:00Z",
      });
      const newSession = await seedSession(testDb.kysely, {
        id: "new",
        game: "poe1",
        leagueId,
        totalCount: 20,
        isActive: false,
        startedAt: "2025-01-15T10:00:00Z",
        endedAt: "2025-01-15T11:00:00Z",
      });

      await seedSessionCards(testDb.kysely, oldSession, [
        { cardName: "The Doctor", count: 1 },
      ]);
      await seedSessionCards(testDb.kysely, newSession, [
        { cardName: "The Doctor", count: 2 },
      ]);

      const results = await repository.searchSessionsByCard(
        "poe1",
        "The Doctor",
        10,
        0,
      );

      expect(results).toHaveLength(2);
      expect(results[0].sessionId).toBe("new");
      expect(results[1].sessionId).toBe("old");
    });

    it("should respect limit and offset for pagination", async () => {
      const leagueId = await seedLeague(testDb.kysely, { name: "Settlers" });

      for (let i = 0; i < 5; i++) {
        const sessionId = await seedSession(testDb.kysely, {
          id: `session-${i}`,
          game: "poe1",
          leagueId,
          totalCount: 10,
          isActive: false,
          startedAt: `2025-01-${String(10 + i).padStart(2, "0")}T10:00:00Z`,
          endedAt: `2025-01-${String(10 + i).padStart(2, "0")}T11:00:00Z`,
        });
        await seedSessionCards(testDb.kysely, sessionId, [
          { cardName: "The Doctor", count: 1 },
        ]);
      }

      const page1 = await repository.searchSessionsByCard(
        "poe1",
        "The Doctor",
        2,
        0,
      );
      const page2 = await repository.searchSessionsByCard(
        "poe1",
        "The Doctor",
        2,
        2,
      );
      const page3 = await repository.searchSessionsByCard(
        "poe1",
        "The Doctor",
        2,
        4,
      );

      expect(page1).toHaveLength(2);
      expect(page2).toHaveLength(2);
      expect(page3).toHaveLength(1);

      expect(page1[0].sessionId).toBe("session-4");
      expect(page1[1].sessionId).toBe("session-3");
      expect(page2[0].sessionId).toBe("session-2");
      expect(page2[1].sessionId).toBe("session-1");
      expect(page3[0].sessionId).toBe("session-0");
    });

    it("should not return duplicate sessions when multiple cards match", async () => {
      const leagueId = await seedLeague(testDb.kysely, { name: "Settlers" });

      const sessionId = await seedSession(testDb.kysely, {
        id: "multi-card-session",
        game: "poe1",
        leagueId,
        totalCount: 50,
        isActive: false,
        startedAt: "2025-01-15T10:00:00Z",
        endedAt: "2025-01-15T11:00:00Z",
      });

      // Multiple cards that all match "Rain"
      await seedSessionCards(testDb.kysely, sessionId, [
        { cardName: "Rain of Chaos", count: 10 },
        { cardName: "Raining Cats", count: 5 },
      ]);

      const results = await repository.searchSessionsByCard(
        "poe1",
        "Rain",
        10,
        0,
      );

      // Should be deduplicated via GROUP BY
      expect(results).toHaveLength(1);
      expect(results[0].sessionId).toBe("multi-card-session");
    });

    it("should return session summary DTOs with all expected fields", async () => {
      const leagueId = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Settlers",
      });
      const snapshotId = await seedSnapshot(testDb.kysely, {
        leagueId,
        chaosToDivineRatio: 200,
        stackedDeckChaosCost: 3,
      });

      const sessionId = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId,
        snapshotId,
        totalCount: 100,
        isActive: false,
        startedAt: "2025-01-15T10:00:00Z",
        endedAt: "2025-01-15T11:30:00Z",
      });

      await seedSessionCards(testDb.kysely, sessionId, [
        { cardName: "The Doctor", count: 1 },
      ]);

      const results = await repository.searchSessionsByCard(
        "poe1",
        "The Doctor",
        10,
        0,
      );

      expect(results).toHaveLength(1);
      const s = results[0];

      const expectedKeys = [
        "sessionId",
        "game",
        "league",
        "startedAt",
        "endedAt",
        "durationMinutes",
        "totalDecksOpened",
        "totalValue",
        "netProfit",
        "chaosToDivineRatio",
        "stackedDeckChaosCost",
        "isActive",
        "cardCount",
      ];

      expect(Object.keys(s).sort()).toEqual(expectedKeys.sort());
    });

    it("should find sessions by partial card name match", async () => {
      const leagueId = await seedLeague(testDb.kysely);
      const s1 = await seedSession(testDb.kysely, {
        leagueId,
        isActive: false,
        totalCount: 5,
      });
      const s2 = await seedSession(testDb.kysely, {
        leagueId,
        isActive: false,
        totalCount: 3,
      });

      await seedSessionCards(testDb.kysely, s1, [
        { cardName: "The Doctor", count: 5 },
      ]);
      await seedSessionCards(testDb.kysely, s2, [
        { cardName: "Rain of Chaos", count: 3 },
      ]);

      await seedSessionSummary(testDb.kysely, { sessionId: s1 });
      await seedSessionSummary(testDb.kysely, { sessionId: s2 });

      const results = await repository.searchSessionsByCard(
        "poe1",
        "Doctor",
        10,
        0,
      );
      expect(results).toHaveLength(1);
      expect(results[0].sessionId).toBe(s1);
    });

    it("should escape % metacharacter so it is treated as a literal", async () => {
      const leagueId = await seedLeague(testDb.kysely);
      const s1 = await seedSession(testDb.kysely, {
        leagueId,
        isActive: false,
        totalCount: 5,
      });
      const s2 = await seedSession(testDb.kysely, {
        leagueId,
        isActive: false,
        totalCount: 3,
      });

      await seedSessionCards(testDb.kysely, s1, [
        { cardName: "The Doctor", count: 5 },
      ]);
      await seedSessionCards(testDb.kysely, s2, [
        { cardName: "Rain of Chaos", count: 3 },
      ]);

      await seedSessionSummary(testDb.kysely, { sessionId: s1 });
      await seedSessionSummary(testDb.kysely, { sessionId: s2 });

      // "%" in LIKE would normally match everything; escaped it should match nothing
      const results = await repository.searchSessionsByCard("poe1", "%", 10, 0);
      expect(results).toHaveLength(0);
    });

    it("should escape _ metacharacter so it is treated as a literal", async () => {
      const leagueId = await seedLeague(testDb.kysely);
      const s1 = await seedSession(testDb.kysely, {
        leagueId,
        isActive: false,
        totalCount: 5,
      });
      const s2 = await seedSession(testDb.kysely, {
        leagueId,
        isActive: false,
        totalCount: 3,
      });

      await seedSessionCards(testDb.kysely, s1, [
        { cardName: "The Doctor", count: 5 },
      ]);
      await seedSessionCards(testDb.kysely, s2, [
        { cardName: "Rain of Chaos", count: 3 },
      ]);

      await seedSessionSummary(testDb.kysely, { sessionId: s1 });
      await seedSessionSummary(testDb.kysely, { sessionId: s2 });

      // "_" in LIKE would normally match any single character; escaped it should match nothing
      const results = await repository.searchSessionsByCard("poe1", "_", 10, 0);
      expect(results).toHaveLength(0);
    });

    it("should escape %% so it does not match everything", async () => {
      const leagueId = await seedLeague(testDb.kysely);
      const s1 = await seedSession(testDb.kysely, {
        leagueId,
        isActive: false,
        totalCount: 5,
      });
      const s2 = await seedSession(testDb.kysely, {
        leagueId,
        isActive: false,
        totalCount: 3,
      });

      await seedSessionCards(testDb.kysely, s1, [
        { cardName: "The Doctor", count: 5 },
      ]);
      await seedSessionCards(testDb.kysely, s2, [
        { cardName: "Rain of Chaos", count: 3 },
      ]);

      await seedSessionSummary(testDb.kysely, { sessionId: s1 });
      await seedSessionSummary(testDb.kysely, { sessionId: s2 });

      const results = await repository.searchSessionsByCard(
        "poe1",
        "%%",
        10,
        0,
      );
      expect(results).toHaveLength(0);
    });
  });

  // ─── getSessionCountByCard ───────────────────────────────────────────

  describe("getSessionCountByCard", () => {
    it("should return 0 when no sessions contain the card", async () => {
      const count = await repository.getSessionCountByCard(
        "poe1",
        "The Doctor",
      );
      expect(count).toBe(0);
    });

    it("should return the count of sessions containing the card", async () => {
      const leagueId = await seedLeague(testDb.kysely, { name: "Settlers" });

      const session1 = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId,
        totalCount: 10,
        isActive: false,
        startedAt: "2025-01-14T10:00:00Z",
        endedAt: "2025-01-14T11:00:00Z",
      });
      const session2 = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId,
        totalCount: 20,
        isActive: false,
        startedAt: "2025-01-15T10:00:00Z",
        endedAt: "2025-01-15T11:00:00Z",
      });
      const session3 = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId,
        totalCount: 30,
        isActive: false,
        startedAt: "2025-01-16T10:00:00Z",
        endedAt: "2025-01-16T11:00:00Z",
      });

      await seedSessionCards(testDb.kysely, session1, [
        { cardName: "The Doctor", count: 1 },
      ]);
      await seedSessionCards(testDb.kysely, session2, [
        { cardName: "The Doctor", count: 2 },
        { cardName: "Rain of Chaos", count: 5 },
      ]);
      await seedSessionCards(testDb.kysely, session3, [
        { cardName: "Rain of Chaos", count: 10 },
      ]);

      const doctorCount = await repository.getSessionCountByCard(
        "poe1",
        "The Doctor",
      );
      const rainCount = await repository.getSessionCountByCard(
        "poe1",
        "Rain of Chaos",
      );

      expect(doctorCount).toBe(2);
      expect(rainCount).toBe(2);
    });

    it("should use partial matching (LIKE %name%)", async () => {
      const leagueId = await seedLeague(testDb.kysely, { name: "Settlers" });

      const sessionId = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId,
        totalCount: 10,
        isActive: false,
        startedAt: "2025-01-15T10:00:00Z",
        endedAt: "2025-01-15T11:00:00Z",
      });

      await seedSessionCards(testDb.kysely, sessionId, [
        { cardName: "The Doctor", count: 1 },
      ]);

      const count = await repository.getSessionCountByCard("poe1", "Doctor");
      expect(count).toBe(1);
    });

    it("should only count sessions for the specified game", async () => {
      const poe1League = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Settlers",
      });
      const poe2League = await seedLeague(testDb.kysely, {
        game: "poe2",
        name: "Dawn",
      });

      const poe1Session = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId: poe1League,
        totalCount: 10,
        isActive: false,
      });
      const poe2Session = await seedSession(testDb.kysely, {
        game: "poe2",
        leagueId: poe2League,
        totalCount: 20,
        isActive: false,
      });

      await seedSessionCards(testDb.kysely, poe1Session, [
        { cardName: "The Doctor", count: 1 },
      ]);
      await seedSessionCards(testDb.kysely, poe2Session, [
        { cardName: "The Doctor", count: 2 },
      ]);

      const poe1Count = await repository.getSessionCountByCard(
        "poe1",
        "The Doctor",
      );
      const poe2Count = await repository.getSessionCountByCard(
        "poe2",
        "The Doctor",
      );

      expect(poe1Count).toBe(1);
      expect(poe2Count).toBe(1);
    });

    it("should only count sessions with total_count > 0", async () => {
      const leagueId = await seedLeague(testDb.kysely, { name: "Settlers" });

      const emptySession = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId,
        totalCount: 0,
        isActive: false,
      });
      const fullSession = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId,
        totalCount: 50,
        isActive: false,
      });

      await seedSessionCards(testDb.kysely, emptySession, [
        { cardName: "The Doctor", count: 1 },
      ]);
      await seedSessionCards(testDb.kysely, fullSession, [
        { cardName: "The Doctor", count: 2 },
      ]);

      const count = await repository.getSessionCountByCard(
        "poe1",
        "The Doctor",
      );
      expect(count).toBe(1);
    });

    it("should not double-count sessions with multiple matching cards", async () => {
      const leagueId = await seedLeague(testDb.kysely, { name: "Settlers" });

      const sessionId = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId,
        totalCount: 50,
        isActive: false,
      });

      // Two cards both matching "Rain"
      await seedSessionCards(testDb.kysely, sessionId, [
        { cardName: "Rain of Chaos", count: 10 },
        { cardName: "Raining Cats", count: 5 },
      ]);

      const count = await repository.getSessionCountByCard("poe1", "Rain");
      // grouped by session id, so result.length should be 1
      expect(count).toBe(1);
    });

    it("should escape % metacharacter so it is treated as a literal", async () => {
      const leagueId = await seedLeague(testDb.kysely);
      const s1 = await seedSession(testDb.kysely, {
        leagueId,
        isActive: false,
        totalCount: 5,
      });
      const s2 = await seedSession(testDb.kysely, {
        leagueId,
        isActive: false,
        totalCount: 3,
      });

      await seedSessionCards(testDb.kysely, s1, [
        { cardName: "The Doctor", count: 5 },
      ]);
      await seedSessionCards(testDb.kysely, s2, [
        { cardName: "Rain of Chaos", count: 3 },
      ]);

      // "%" in LIKE would normally match everything; escaped it should match nothing
      const count = await repository.getSessionCountByCard("poe1", "%");
      expect(count).toBe(0);
    });

    it("should escape _ metacharacter so it is treated as a literal", async () => {
      const leagueId = await seedLeague(testDb.kysely);
      const s1 = await seedSession(testDb.kysely, {
        leagueId,
        isActive: false,
        totalCount: 5,
      });
      const s2 = await seedSession(testDb.kysely, {
        leagueId,
        isActive: false,
        totalCount: 3,
      });

      await seedSessionCards(testDb.kysely, s1, [
        { cardName: "The Doctor", count: 5 },
      ]);
      await seedSessionCards(testDb.kysely, s2, [
        { cardName: "Rain of Chaos", count: 3 },
      ]);

      // "_" in LIKE would normally match any single character; escaped it should match nothing
      const count = await repository.getSessionCountByCard("poe1", "_");
      expect(count).toBe(0);
    });

    it("should escape %% so it does not match everything", async () => {
      const leagueId = await seedLeague(testDb.kysely);
      const s1 = await seedSession(testDb.kysely, {
        leagueId,
        isActive: false,
        totalCount: 5,
      });
      const s2 = await seedSession(testDb.kysely, {
        leagueId,
        isActive: false,
        totalCount: 3,
      });

      await seedSessionCards(testDb.kysely, s1, [
        { cardName: "The Doctor", count: 5 },
      ]);
      await seedSessionCards(testDb.kysely, s2, [
        { cardName: "Rain of Chaos", count: 3 },
      ]);

      const count = await repository.getSessionCountByCard("poe1", "%%");
      expect(count).toBe(0);
    });
  });

  // ─── Integration / Realistic Scenarios ───────────────────────────────

  describe("integration scenarios", () => {
    it("should correctly compute all values for a full session with cards and snapshot", async () => {
      const leagueId = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Settlers",
      });
      const snapshotId = await seedSnapshot(testDb.kysely, {
        leagueId,
        chaosToDivineRatio: 200,
        stackedDeckChaosCost: 3,
        cardPrices: [
          {
            cardName: "The Doctor",
            chaosValue: 5000,
            divineValue: 25,
          },
          {
            cardName: "The Doctor",
            chaosValue: 4800,
            divineValue: 24,
          },
          {
            cardName: "Rain of Chaos",
            chaosValue: 2,
            divineValue: 0.01,
          },
          {
            cardName: "Rain of Chaos",
            chaosValue: 1.5,
            divineValue: 0.0075,
          },
        ],
      });

      const sessionId = await seedSession(testDb.kysely, {
        id: "full-session",
        game: "poe1",
        leagueId,
        snapshotId,
        startedAt: "2025-01-15T10:00:00Z",
        endedAt: "2025-01-15T11:30:00Z",
        totalCount: 200,
        isActive: false,
      });

      await seedSessionCards(testDb.kysely, sessionId, [
        { cardName: "The Doctor", count: 1 },
        { cardName: "Rain of Chaos", count: 50 },
      ]);

      const sessions = await repository.getSessionsPage("poe1", 10, 0);

      expect(sessions).toHaveLength(1);
      const s = sessions[0];

      expect(s.sessionId).toBe("full-session");
      expect(s.game).toBe("poe1");
      expect(s.league).toBe("Settlers");
      expect(s.startedAt).toBe("2025-01-15T10:00:00Z");
      expect(s.endedAt).toBe("2025-01-15T11:30:00Z");
      expect(s.durationMinutes).toBe(90);
      expect(s.totalDecksOpened).toBe(200);
      expect(s.isActive).toBe(false);

      // Exchange value: (1 * 5000) + (50 * 2) = 5100
      expect(s.totalValue).toBe(5100);

      // Exchange net profit: 5100 - (3 * 200) = 4500
      expect(s.netProfit).toBe(4500);

      expect(s.chaosToDivineRatio).toBe(200);
      expect(s.stackedDeckChaosCost).toBe(3);
    });

    it("should handle a session with negative net profit (bad luck run)", async () => {
      const leagueId = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Settlers",
      });
      const snapshotId = await seedSnapshot(testDb.kysely, {
        leagueId,
        stackedDeckChaosCost: 5,
        cardPrices: [
          {
            cardName: "Rain of Chaos",
            chaosValue: 2,
            divineValue: 0.01,
          },
          {
            cardName: "Rain of Chaos",
            chaosValue: 1.5,
            divineValue: 0.0075,
          },
        ],
      });

      const sessionId = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId,
        snapshotId,
        totalCount: 100,
        isActive: false,
        startedAt: "2025-01-15T10:00:00Z",
        endedAt: "2025-01-15T11:00:00Z",
      });

      await seedSessionCards(testDb.kysely, sessionId, [
        { cardName: "Rain of Chaos", count: 80 },
      ]);

      const sessions = await repository.getSessionsPage("poe1", 10, 0);

      expect(sessions).toHaveLength(1);
      // Exchange value: 80 * 2 = 160
      // Exchange net profit: 160 - (5 * 100) = -340
      expect(sessions[0].totalValue).toBe(160);
      expect(sessions[0].netProfit).toBe(-340);
    });

    it("should handle multiple sessions across different leagues", async () => {
      const settlersId = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Settlers",
      });
      const standardId = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Standard",
      });

      await seedSession(testDb.kysely, {
        id: "settlers-session",
        game: "poe1",
        leagueId: settlersId,
        totalCount: 100,
        isActive: false,
        startedAt: "2025-01-15T10:00:00Z",
        endedAt: "2025-01-15T11:00:00Z",
      });
      await seedSession(testDb.kysely, {
        id: "standard-session",
        game: "poe1",
        leagueId: standardId,
        totalCount: 50,
        isActive: false,
        startedAt: "2025-01-14T10:00:00Z",
        endedAt: "2025-01-14T11:00:00Z",
      });

      const sessions = await repository.getSessionsPage("poe1", 10, 0);

      expect(sessions).toHaveLength(2);
      expect(sessions[0].sessionId).toBe("settlers-session");
      expect(sessions[0].league).toBe("Settlers");
      expect(sessions[1].sessionId).toBe("standard-session");
      expect(sessions[1].league).toBe("Standard");
    });

    it("should support getSessionById + getSessionCards together", async () => {
      const leagueId = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Settlers",
      });
      const snapshotId = await seedSnapshot(testDb.kysely, { leagueId });

      const sessionId = await seedSession(testDb.kysely, {
        id: "detail-session",
        game: "poe1",
        leagueId,
        snapshotId,
        startedAt: "2025-01-15T10:00:00Z",
        endedAt: "2025-01-15T12:00:00Z",
        totalCount: 75,
        isActive: false,
      });

      await seedDivinationCard(testDb.kysely, {
        game: "poe1",
        name: "The Doctor",
        stackSize: 8,
      });

      await seedSessionCards(testDb.kysely, sessionId, [
        { cardName: "The Doctor", count: 2 },
        { cardName: "Rain of Chaos", count: 30 },
      ]);

      // Get session details
      const details = await repository.getSessionById(sessionId);
      expect(details).not.toBeNull();
      expect(details!.id).toBe("detail-session");
      expect(details!.league).toBe("Settlers");
      expect(details!.totalCount).toBe(75);

      // Get session cards
      const cards = await repository.getSessionCards(sessionId);
      expect(cards).toHaveLength(2);

      const doctor = cards.find((c) => c.cardName === "The Doctor");
      expect(doctor).toBeDefined();
      expect(doctor!.count).toBe(2);
      expect(doctor!.divinationCard).toBeDefined();
      expect(doctor!.divinationCard!.stackSize).toBe(8);

      const rain = cards.find((c) => c.cardName === "Rain of Chaos");
      expect(rain).toBeDefined();
      expect(rain!.count).toBe(30);
      expect(rain!.divinationCard).toBeUndefined();
    });

    it("should correctly count and paginate across all query methods", async () => {
      const leagueId = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Settlers",
      });

      // Create 5 sessions, 3 with "The Doctor"
      for (let i = 0; i < 5; i++) {
        const sessionId = await seedSession(testDb.kysely, {
          id: `session-${i}`,
          game: "poe1",
          leagueId,
          totalCount: 10 * (i + 1),
          isActive: false,
          startedAt: `2025-01-${String(10 + i).padStart(2, "0")}T10:00:00Z`,
          endedAt: `2025-01-${String(10 + i).padStart(2, "0")}T11:00:00Z`,
        });

        const cards =
          i < 3
            ? [
                { cardName: "The Doctor", count: 1 },
                { cardName: "Rain of Chaos", count: 5 },
              ]
            : [{ cardName: "Rain of Chaos", count: 10 }];

        await seedSessionCards(testDb.kysely, sessionId, cards);
      }

      // Total session count
      const totalCount = await repository.getSessionCount("poe1");
      expect(totalCount).toBe(5);

      // Total sessions with The Doctor
      const doctorCount = await repository.getSessionCountByCard(
        "poe1",
        "The Doctor",
      );
      expect(doctorCount).toBe(3);

      // Search for Doctor sessions, paginated
      const doctorPage1 = await repository.searchSessionsByCard(
        "poe1",
        "The Doctor",
        2,
        0,
      );
      const doctorPage2 = await repository.searchSessionsByCard(
        "poe1",
        "The Doctor",
        2,
        2,
      );

      expect(doctorPage1).toHaveLength(2);
      expect(doctorPage2).toHaveLength(1);

      // All sessions page
      const allSessions = await repository.getSessionsPage("poe1", 10, 0);
      expect(allSessions).toHaveLength(5);
    });
  });

  // ─── League Rotation / Card Dataset Changes ──────────────────────────

  describe("league rotation — viewing past sessions after card dataset changes", () => {
    it("should preserve card metadata for past sessions when syncCards only adds/updates (never deletes)", async () => {
      // ── Phase 1: "Settlers" league is active, card pool has The Doctor & Rain of Chaos ──
      const settlersLeagueId = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Settlers",
      });

      // Seed the divination cards that exist during Settlers
      await seedDivinationCard(testDb.kysely, {
        game: "poe1",
        name: "The Doctor",
        stackSize: 8,
        description: "A powerful card",
        rewardHtml: "<span>Headhunter</span>",
        artSrc: "https://example.com/doctor.png",
        flavourHtml: "<i>Do no harm</i>",
      });
      await seedDivinationCard(testDb.kysely, {
        game: "poe1",
        name: "Rain of Chaos",
        stackSize: 8,
        description: "A common card",
        rewardHtml: "<span>1x Chaos Orb</span>",
        artSrc: "https://example.com/rain.png",
        flavourHtml: "<i>Chaos reigns</i>",
      });
      // A card that will be "removed from drops" in the next league
      await seedDivinationCard(testDb.kysely, {
        game: "poe1",
        name: "A Chilling Wind",
        stackSize: 4,
        description: "A seasonal card",
        rewardHtml: "<span>Winterheart</span>",
        artSrc: "https://example.com/chilling.png",
        flavourHtml: "<i>Winter is coming</i>",
      });

      // Set rarities for Settlers league
      await seedDivinationCardRarity(testDb.kysely, {
        game: "poe1",
        league: "Settlers",
        cardName: "The Doctor",
        rarity: 1,
      });
      await seedDivinationCardRarity(testDb.kysely, {
        game: "poe1",
        league: "Settlers",
        cardName: "Rain of Chaos",
        rarity: 4,
      });
      await seedDivinationCardRarity(testDb.kysely, {
        game: "poe1",
        league: "Settlers",
        cardName: "A Chilling Wind",
        rarity: 2,
      });

      // Create a snapshot with prices from Settlers
      const settlersSnapshotId = await seedSnapshot(testDb.kysely, {
        leagueId: settlersLeagueId,
        chaosToDivineRatio: 200,
        stackedDeckChaosCost: 3,
        cardPrices: [
          {
            cardName: "The Doctor",
            chaosValue: 5000,
            divineValue: 25,
          },
          {
            cardName: "The Doctor",
            chaosValue: 4800,
            divineValue: 24,
          },
          {
            cardName: "Rain of Chaos",
            chaosValue: 2,
            divineValue: 0.01,
          },
          {
            cardName: "Rain of Chaos",
            chaosValue: 1.5,
            divineValue: 0.0075,
          },
          {
            cardName: "A Chilling Wind",
            chaosValue: 100,
            divineValue: 0.5,
          },
          {
            cardName: "A Chilling Wind",
            chaosValue: 90,
            divineValue: 0.45,
          },
        ],
      });

      // Play a session during Settlers — all 3 cards dropped
      const settlersSessionId = await seedSession(testDb.kysely, {
        id: "settlers-session-1",
        game: "poe1",
        leagueId: settlersLeagueId,
        snapshotId: settlersSnapshotId,
        startedAt: "2025-01-15T10:00:00Z",
        endedAt: "2025-01-15T11:30:00Z",
        totalCount: 150,
        isActive: false,
      });

      await seedSessionCards(testDb.kysely, settlersSessionId, [
        { cardName: "The Doctor", count: 1 },
        { cardName: "Rain of Chaos", count: 40 },
        { cardName: "A Chilling Wind", count: 3 },
      ]);

      // ── Phase 2: League rotates to "Keepers" ──
      // In production, syncCards() only inserts new cards and updates changed ones.
      // It NEVER deletes old cards. So "A Chilling Wind" stays in divination_cards
      // even though GGG removed it from the drop pool.
      //
      // Simulate: add a new card that only exists in Keepers
      const _keepersLeagueId = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Keepers",
      });

      await seedDivinationCard(testDb.kysely, {
        game: "poe1",
        name: "The Shimmering Void",
        stackSize: 6,
        description: "A new Keepers card",
        rewardHtml: "<span>Mageblood</span>",
        artSrc: "https://example.com/void.png",
        flavourHtml: "<i>Into the void</i>",
      });

      // New league gets new rarities (old Settlers rarities remain untouched)
      await seedDivinationCardRarity(testDb.kysely, {
        game: "poe1",
        league: "Keepers",
        cardName: "The Doctor",
        rarity: 1,
      });
      await seedDivinationCardRarity(testDb.kysely, {
        game: "poe1",
        league: "Keepers",
        cardName: "Rain of Chaos",
        rarity: 4,
      });
      await seedDivinationCardRarity(testDb.kysely, {
        game: "poe1",
        league: "Keepers",
        cardName: "The Shimmering Void",
        rarity: 1,
      });
      // Note: "A Chilling Wind" has NO rarity entry for "Keepers" — it no longer drops

      // ── Phase 3: View the old Settlers session — everything must still work ──
      const details = await repository.getSessionById(settlersSessionId);
      expect(details).not.toBeNull();
      expect(details!.league).toBe("Settlers");
      expect(details!.totalCount).toBe(150);

      const cards = await repository.getSessionCards(settlersSessionId);
      expect(cards).toHaveLength(3);

      // The Doctor: metadata intact, rarity from Settlers league
      const doctor = cards.find((c) => c.cardName === "The Doctor");
      expect(doctor).toBeDefined();
      expect(doctor!.count).toBe(1);
      expect(doctor!.divinationCard).toBeDefined();
      expect(doctor!.divinationCard!.id).toBe("poe1_the-doctor");
      expect(doctor!.divinationCard!.stackSize).toBe(8);
      expect(doctor!.divinationCard!.description).toBe("A powerful card");
      expect(doctor!.divinationCard!.artSrc).toBe(
        "https://example.com/doctor.png",
      );
      expect(doctor!.divinationCard!.rarity).toBe(1);

      // Rain of Chaos: metadata intact, rarity from Settlers league
      const rain = cards.find((c) => c.cardName === "Rain of Chaos");
      expect(rain).toBeDefined();
      expect(rain!.count).toBe(40);
      expect(rain!.divinationCard).toBeDefined();
      expect(rain!.divinationCard!.stackSize).toBe(8);
      expect(rain!.divinationCard!.rarity).toBe(4);

      // A Chilling Wind: card row still exists (syncCards never deletes),
      // so metadata should be intact even though it no longer drops
      const chilling = cards.find((c) => c.cardName === "A Chilling Wind");
      expect(chilling).toBeDefined();
      expect(chilling!.count).toBe(3);
      expect(chilling!.divinationCard).toBeDefined();
      expect(chilling!.divinationCard!.stackSize).toBe(4);
      expect(chilling!.divinationCard!.description).toBe("A seasonal card");
      expect(chilling!.divinationCard!.artSrc).toBe(
        "https://example.com/chilling.png",
      );
      // Rarity comes from Settlers league entry, which still exists
      expect(chilling!.divinationCard!.rarity).toBe(2);
    });

    it("should preserve snapshot prices for past sessions regardless of card dataset changes", async () => {
      // Session recorded during Settlers with a snapshot
      const leagueId = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Settlers",
      });

      const snapshotId = await seedSnapshot(testDb.kysely, {
        leagueId,
        chaosToDivineRatio: 200,
        stackedDeckChaosCost: 3,
        cardPrices: [
          {
            cardName: "The Doctor",
            chaosValue: 5000,
            divineValue: 25,
          },
          {
            cardName: "The Doctor",
            chaosValue: 4800,
            divineValue: 24,
          },
          {
            cardName: "Retired Card",
            chaosValue: 300,
            divineValue: 1.5,
          },
          {
            cardName: "Retired Card",
            chaosValue: 280,
            divineValue: 1.4,
          },
        ],
      });

      const sessionId = await seedSession(testDb.kysely, {
        id: "session-with-retired-card",
        game: "poe1",
        leagueId,
        snapshotId,
        startedAt: "2025-01-15T10:00:00Z",
        endedAt: "2025-01-15T11:00:00Z",
        totalCount: 100,
        isActive: false,
      });

      await seedSessionCards(testDb.kysely, sessionId, [
        { cardName: "The Doctor", count: 1 },
        { cardName: "Retired Card", count: 5 },
      ]);

      // "Retired Card" was never added to divination_cards (imagine it was deleted or never synced)
      // But prices were snapshotted at session time, so values should still compute correctly

      const sessions = await repository.getSessionsPage("poe1", 10, 0);
      expect(sessions).toHaveLength(1);

      const s = sessions[0];
      // Exchange value: (1 * 5000) + (5 * 300) = 6500
      expect(s.totalValue).toBe(6500);
      // Net profit: 6500 - (3 * 100) = 6200
      expect(s.netProfit).toBe(6200);
    });

    it("should gracefully handle session cards whose divination card row was deleted", async () => {
      // This tests the worst case: someone manually deletes a card from divination_cards.
      // The session card should still appear (with count), but divinationCard = undefined.
      const leagueId = await seedLeague(testDb.kysely, { name: "Settlers" });

      // Insert card, create session, then delete the card
      const cardId = await seedDivinationCard(testDb.kysely, {
        game: "poe1",
        name: "Ephemeral Card",
        stackSize: 3,
        description: "This card will be deleted",
      });

      await seedDivinationCardRarity(testDb.kysely, {
        game: "poe1",
        league: "Settlers",
        cardName: "Ephemeral Card",
        rarity: 3,
      });

      const sessionId = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId,
        startedAt: "2025-01-15T10:00:00Z",
        endedAt: "2025-01-15T11:00:00Z",
        totalCount: 50,
        isActive: false,
      });

      await seedSessionCards(testDb.kysely, sessionId, [
        { cardName: "Ephemeral Card", count: 7 },
        { cardName: "The Doctor", count: 1 },
      ]);

      // Simulate hard deletion of the card from the reference table
      await testDb.kysely
        .deleteFrom("divination_cards")
        .where("id", "=", cardId)
        .execute();

      const cards = await repository.getSessionCards(sessionId);
      expect(cards).toHaveLength(2);

      // Ephemeral Card: count preserved, but no metadata
      const ephemeral = cards.find((c) => c.cardName === "Ephemeral Card");
      expect(ephemeral).toBeDefined();
      expect(ephemeral!.count).toBe(7);
      expect(ephemeral!.divinationCard).toBeUndefined();

      // The Doctor: also no metadata (was never inserted in this test)
      const doctor = cards.find((c) => c.cardName === "The Doctor");
      expect(doctor).toBeDefined();
      expect(doctor!.count).toBe(1);
      expect(doctor!.divinationCard).toBeUndefined();
    });

    it("should show correct rarity per league when same card has different rarities across leagues", async () => {
      // The Doctor was rarity 1 in Settlers but got repriced to rarity 2 in Keepers
      const settlersId = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Settlers",
      });
      const keepersId = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Keepers",
      });

      await seedDivinationCard(testDb.kysely, {
        game: "poe1",
        name: "The Doctor",
        stackSize: 8,
      });

      // Different rarity per league
      await seedDivinationCardRarity(testDb.kysely, {
        game: "poe1",
        league: "Settlers",
        cardName: "The Doctor",
        rarity: 1,
      });
      await seedDivinationCardRarity(testDb.kysely, {
        game: "poe1",
        league: "Keepers",
        cardName: "The Doctor",
        rarity: 2,
      });

      // Session in Settlers
      const settlersSession = await seedSession(testDb.kysely, {
        id: "settlers-rarity-session",
        game: "poe1",
        leagueId: settlersId,
        startedAt: "2025-01-15T10:00:00Z",
        endedAt: "2025-01-15T11:00:00Z",
        totalCount: 50,
        isActive: false,
      });
      await seedSessionCards(testDb.kysely, settlersSession, [
        { cardName: "The Doctor", count: 2 },
      ]);

      // Session in Keepers
      const keepersSession = await seedSession(testDb.kysely, {
        id: "keepers-rarity-session",
        game: "poe1",
        leagueId: keepersId,
        startedAt: "2025-03-15T10:00:00Z",
        endedAt: "2025-03-15T11:00:00Z",
        totalCount: 80,
        isActive: false,
      });
      await seedSessionCards(testDb.kysely, keepersSession, [
        { cardName: "The Doctor", count: 3 },
      ]);

      // Viewing Settlers session should show rarity 1
      const settlersCards = await repository.getSessionCards(settlersSession);
      expect(settlersCards).toHaveLength(1);
      expect(settlersCards[0].divinationCard!.rarity).toBe(1);

      // Viewing Keepers session should show rarity 2
      const keepersCards = await repository.getSessionCards(keepersSession);
      expect(keepersCards).toHaveLength(1);
      expect(keepersCards[0].divinationCard!.rarity).toBe(2);
    });

    it("should default rarity when viewing a session from a league with no rarity data", async () => {
      // Card exists in divination_cards but has no rarity entry for the session's league
      const leagueId = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Forgotten League",
      });

      await seedDivinationCard(testDb.kysely, {
        game: "poe1",
        name: "The Doctor",
        stackSize: 8,
      });

      // Rarity exists for a *different* league, not "Forgotten League"
      await seedDivinationCardRarity(testDb.kysely, {
        game: "poe1",
        league: "Settlers",
        cardName: "The Doctor",
        rarity: 1,
      });

      const sessionId = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId,
        startedAt: "2025-01-15T10:00:00Z",
        endedAt: "2025-01-15T11:00:00Z",
        totalCount: 30,
        isActive: false,
      });

      await seedSessionCards(testDb.kysely, sessionId, [
        { cardName: "The Doctor", count: 1 },
      ]);

      const cards = await repository.getSessionCards(sessionId);
      expect(cards).toHaveLength(1);
      expect(cards[0].divinationCard).toBeDefined();
      expect(cards[0].divinationCard!.stackSize).toBe(8);
      // No rarity for "Forgotten League" → defaults to 4
      expect(cards[0].divinationCard!.rarity).toBe(4);
    });

    it("should compute correct session page values when card metadata is updated between leagues", async () => {
      // Card metadata (e.g. stack_size) can change via syncCards. Historical
      // session values come from snapshot_card_prices, not from divination_cards,
      // so the page summary should remain stable.
      const leagueId = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Settlers",
      });

      const snapshotId = await seedSnapshot(testDb.kysely, {
        leagueId,
        chaosToDivineRatio: 200,
        stackedDeckChaosCost: 3,
        cardPrices: [
          {
            cardName: "The Doctor",
            chaosValue: 5000,
            divineValue: 25,
          },
          {
            cardName: "The Doctor",
            chaosValue: 4800,
            divineValue: 24,
          },
        ],
      });

      const sessionId = await seedSession(testDb.kysely, {
        id: "pre-update-session",
        game: "poe1",
        leagueId,
        snapshotId,
        startedAt: "2025-01-15T10:00:00Z",
        endedAt: "2025-01-15T11:00:00Z",
        totalCount: 50,
        isActive: false,
      });

      await seedSessionCards(testDb.kysely, sessionId, [
        { cardName: "The Doctor", count: 2 },
      ]);

      // Verify values before any dataset change
      let sessions = await repository.getSessionsPage("poe1", 10, 0);
      expect(sessions).toHaveLength(1);
      // Exchange value: 2 * 5000 = 10000
      expect(sessions[0].totalValue).toBe(10000);
      // Exchange net: 10000 - (3 * 50) = 9850
      expect(sessions[0].netProfit).toBe(9850);

      // Simulate syncCards updating the card's metadata (description change, etc.)
      // This does NOT affect snapshot_card_prices
      await testDb.kysely
        .updateTable("divination_cards")
        .set({
          description: "Updated description for new league",
          stack_size: 10, // hypothetical stack size change
          data_hash: "new-hash-after-sync",
        })
        .where("name", "=", "The Doctor")
        .where("game", "=", "poe1")
        .execute();

      // Values should be identical — they come from snapshot, not divination_cards
      sessions = await repository.getSessionsPage("poe1", 10, 0);
      expect(sessions).toHaveLength(1);
      expect(sessions[0].totalValue).toBe(10000);
      expect(sessions[0].netProfit).toBe(9850);
    });
  });

  // ─── getDeckCosts ──────────────────────────────────────────────────────

  describe("getDeckCosts", () => {
    it("should return an empty map for empty sessionIds", async () => {
      const result = await repository.getDeckCosts([]);

      expect(result.size).toBe(0);
    });

    it("should read deck cost from the snapshot when no summary exists", async () => {
      const leagueId = await seedLeague(testDb.kysely);
      const snapshotId = await seedSnapshot(testDb.kysely, {
        leagueId,
        stackedDeckChaosCost: 4.25,
      });
      const sessionId = await seedSession(testDb.kysely, {
        leagueId,
        snapshotId,
      });

      const result = await repository.getDeckCosts([sessionId]);

      expect(result.get(sessionId)).toBe(4.25);
    });

    it("should prefer persisted summary deck cost over snapshot deck cost", async () => {
      const leagueId = await seedLeague(testDb.kysely);
      const snapshotId = await seedSnapshot(testDb.kysely, {
        leagueId,
        stackedDeckChaosCost: 3,
      });
      const sessionId = await seedSession(testDb.kysely, {
        leagueId,
        snapshotId,
      });
      await seedSessionSummary(testDb.kysely, {
        sessionId,
        stackedDeckChaosCost: 5.15,
      });

      const result = await repository.getDeckCosts([sessionId]);

      expect(result.get(sessionId)).toBe(5.15);
    });

    it("should use persisted summary deck cost when snapshot is unavailable", async () => {
      const leagueId = await seedLeague(testDb.kysely);
      const sessionId = await seedSession(testDb.kysely, { leagueId });
      await seedSessionSummary(testDb.kysely, {
        sessionId,
        stackedDeckChaosCost: 5.15,
      });

      const result = await repository.getDeckCosts([sessionId]);

      expect(result.get(sessionId)).toBe(5.15);
    });
  });

  // ─── getSparklineData ──────────────────────────────────────────────────

  describe("getSparklineData", () => {
    it("should return empty object for empty sessionIds", async () => {
      const result = await repository.getSparklineData([]);
      expect(result).toEqual({});
    });

    it("should return empty object when no events exist for given sessions", async () => {
      const leagueId = await seedLeague(testDb.kysely);
      const sessionId = await seedSession(testDb.kysely, { leagueId });

      const result = await repository.getSparklineData([sessionId]);
      expect(result).toEqual({});
    });

    it("should return sparkline data for a single session with events", async () => {
      const leagueId = await seedLeague(testDb.kysely);
      const sessionId = await seedSession(testDb.kysely, { leagueId });

      await seedSessionCardEvents(testDb.kysely, sessionId, [
        {
          cardName: "Rain of Chaos",
          chaosValue: 10,
          droppedAt: "2025-01-01T10:00:00Z",
        },
        {
          cardName: "The Doctor",
          chaosValue: 5000,
          droppedAt: "2025-01-01T10:00:05Z",
        },
      ]);

      const result = await repository.getSparklineData([sessionId]);

      expect(result[sessionId]).toBeDefined();
      // Origin point + one bucket (both events in same 10s bucket)
      expect(result[sessionId][0]).toEqual({ x: 0, profit: 0 });
      expect(result[sessionId].length).toBe(2);
      expect(result[sessionId][1].x).toBe(2); // 2 cumulative drops
      expect(result[sessionId][1].profit).toBe(5010); // 10 + 5000
    });

    it("should separate events into 10-second buckets", async () => {
      const leagueId = await seedLeague(testDb.kysely);
      const sessionId = await seedSession(testDb.kysely, { leagueId });

      await seedSessionCardEvents(testDb.kysely, sessionId, [
        {
          cardName: "Card1",
          chaosValue: 100,
          droppedAt: "2025-01-01T10:00:00Z",
        },
        {
          cardName: "Card2",
          chaosValue: 200,
          droppedAt: "2025-01-01T10:00:15Z",
        },
        {
          cardName: "Card3",
          chaosValue: 300,
          droppedAt: "2025-01-01T10:00:25Z",
        },
      ]);

      const result = await repository.getSparklineData([sessionId]);

      expect(result[sessionId]).toBeDefined();
      // Origin + 3 separate buckets (0s, 10s, 20s)
      expect(result[sessionId][0]).toEqual({ x: 0, profit: 0 });
      expect(result[sessionId].length).toBe(4);
    });

    it("should handle multiple sessions independently", async () => {
      const leagueId = await seedLeague(testDb.kysely);
      const s1 = await seedSession(testDb.kysely, { leagueId });
      const s2 = await seedSession(testDb.kysely, { leagueId });

      await seedSessionCardEvents(testDb.kysely, s1, [
        {
          cardName: "Card1",
          chaosValue: 100,
          droppedAt: "2025-01-01T10:00:00Z",
        },
      ]);
      await seedSessionCardEvents(testDb.kysely, s2, [
        {
          cardName: "Card2",
          chaosValue: 200,
          droppedAt: "2025-01-01T10:00:00Z",
        },
        {
          cardName: "Card3",
          chaosValue: 300,
          droppedAt: "2025-01-01T10:00:15Z",
        },
      ]);

      const result = await repository.getSparklineData([s1, s2]);

      expect(result[s1]).toBeDefined();
      expect(result[s2]).toBeDefined();
      expect(result[s1].length).toBe(2); // origin + 1 bucket
      expect(result[s2].length).toBe(3); // origin + 2 buckets
    });

    it("should treat null chaos_value as 0", async () => {
      const leagueId = await seedLeague(testDb.kysely);
      const sessionId = await seedSession(testDb.kysely, { leagueId });

      await seedSessionCardEvents(testDb.kysely, sessionId, [
        {
          cardName: "Card1",
          chaosValue: null,
          droppedAt: "2025-01-01T10:00:00Z",
        },
      ]);

      const result = await repository.getSparklineData([sessionId]);

      expect(result[sessionId]).toBeDefined();
      expect(result[sessionId][1].profit).toBe(0);
      expect(result[sessionId][1].x).toBe(1);
    });

    it("should compute cumulative chaos values", async () => {
      const leagueId = await seedLeague(testDb.kysely);
      const sessionId = await seedSession(testDb.kysely, { leagueId });

      await seedSessionCardEvents(testDb.kysely, sessionId, [
        {
          cardName: "Card1",
          chaosValue: 100,
          droppedAt: "2025-01-01T10:00:00Z",
        },
        {
          cardName: "Card2",
          chaosValue: 200,
          droppedAt: "2025-01-01T10:00:15Z",
        },
        {
          cardName: "Card3",
          chaosValue: 300,
          droppedAt: "2025-01-01T10:00:25Z",
        },
      ]);

      const result = await repository.getSparklineData([sessionId]);
      const points = result[sessionId];

      // Each bucket should have cumulative values
      expect(points[0]).toEqual({ x: 0, profit: 0 }); // origin
      expect(points[1].profit).toBe(100); // first event
      expect(points[2].profit).toBe(300); // 100 + 200
      expect(points[3].profit).toBe(600); // 100 + 200 + 300
    });

    it("should return sessions that have no events as missing keys", async () => {
      const leagueId = await seedLeague(testDb.kysely);
      const s1 = await seedSession(testDb.kysely, { leagueId });
      const s2 = await seedSession(testDb.kysely, { leagueId });

      // Only s1 has events
      await seedSessionCardEvents(testDb.kysely, s1, [
        {
          cardName: "Card1",
          chaosValue: 100,
          droppedAt: "2025-01-01T10:00:00Z",
        },
      ]);

      const result = await repository.getSparklineData([s1, s2]);

      expect(result[s1]).toBeDefined();
      expect(result[s2]).toBeUndefined();
    });
  });

  describe("getCardDropsForSessions", () => {
    it("should return an empty map for an empty session ID list", async () => {
      await expect(
        repository.getCardDropsForSessions("poe1", []),
      ).resolves.toEqual({});
    });

    it("should aggregate card counts across selected sessions", async () => {
      const leagueId = await seedLeague(testDb.kysely);
      const s1 = await seedSession(testDb.kysely, { leagueId });
      const s2 = await seedSession(testDb.kysely, { leagueId });
      const ignored = await seedSession(testDb.kysely, { leagueId });

      await seedSessionCards(testDb.kysely, s1, [
        { cardName: "The Doctor", count: 2 },
        { cardName: "Abandoned Wealth", count: 1 },
      ]);
      await seedSessionCards(testDb.kysely, s2, [
        { cardName: "The Doctor", count: 3 },
        { cardName: "House of Mirrors", count: 1 },
      ]);
      await seedSessionCards(testDb.kysely, ignored, [
        { cardName: "The Doctor", count: 99 },
      ]);

      const result = await repository.getCardDropsForSessions("poe1", [s1, s2]);

      expect(result).toEqual({
        "Abandoned Wealth": 1,
        "House of Mirrors": 1,
        "The Doctor": 5,
      });
    });

    it("should ignore requested session IDs from another game", async () => {
      const poe1League = await seedLeague(testDb.kysely, { game: "poe1" });
      const poe2League = await seedLeague(testDb.kysely, { game: "poe2" });
      const poe1Session = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId: poe1League,
      });
      const poe2Session = await seedSession(testDb.kysely, {
        game: "poe2",
        leagueId: poe2League,
      });

      await seedSessionCards(testDb.kysely, poe1Session, [
        { cardName: "The Doctor", count: 2 },
      ]);
      await seedSessionCards(testDb.kysely, poe2Session, [
        { cardName: "The Doctor", count: 99 },
      ]);

      const result = await repository.getCardDropsForSessions("poe1", [
        poe1Session,
        poe2Session,
      ]);

      expect(result).toEqual({ "The Doctor": 2 });
    });
  });

  describe("getCardDropsForExport", () => {
    it("should aggregate all card drops for a game when session IDs are null", async () => {
      const poe1League = await seedLeague(testDb.kysely, { game: "poe1" });
      const poe2League = await seedLeague(testDb.kysely, { game: "poe2" });
      const poe1Session = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId: poe1League,
      });
      const otherPoe1Session = await seedSession(testDb.kysely, {
        game: "poe1",
        leagueId: poe1League,
      });
      const poe2Session = await seedSession(testDb.kysely, {
        game: "poe2",
        leagueId: poe2League,
      });

      await seedSessionCards(testDb.kysely, poe1Session, [
        { cardName: "The Doctor", count: 2 },
      ]);
      await seedSessionCards(testDb.kysely, otherPoe1Session, [
        { cardName: "The Doctor", count: 3 },
        { cardName: "Humility", count: 5 },
      ]);
      await seedSessionCards(testDb.kysely, poe2Session, [
        { cardName: "The Doctor", count: 99 },
      ]);

      const result = await repository.getCardDropsForExport("poe1", null);

      expect(result).toEqual({
        Humility: 5,
        "The Doctor": 5,
      });
    });
  });

  describe("getSessionsForExport", () => {
    it("should return selected session summaries scoped to the requested game", async () => {
      const poe1League = await seedLeague(testDb.kysely, { game: "poe1" });
      const poe2League = await seedLeague(testDb.kysely, { game: "poe2" });
      const poe1Session = await seedSession(testDb.kysely, {
        id: "poe1-export",
        game: "poe1",
        leagueId: poe1League,
        startedAt: "2025-01-01T10:00:00Z",
      });
      const poe2Session = await seedSession(testDb.kysely, {
        id: "poe2-export",
        game: "poe2",
        leagueId: poe2League,
        startedAt: "2025-01-02T10:00:00Z",
      });

      const result = await repository.getSessionsForExport("poe1", [
        poe1Session,
        poe2Session,
      ]);

      expect(result.map((session) => session.sessionId)).toEqual([
        "poe1-export",
      ]);
    });

    it("should return all session summaries for a game when session IDs are null", async () => {
      const poe1League = await seedLeague(testDb.kysely, { game: "poe1" });
      const poe2League = await seedLeague(testDb.kysely, { game: "poe2" });
      await seedSession(testDb.kysely, {
        id: "old-export",
        game: "poe1",
        leagueId: poe1League,
        startedAt: "2025-01-01T10:00:00Z",
      });
      await seedSession(testDb.kysely, {
        id: "new-export",
        game: "poe1",
        leagueId: poe1League,
        startedAt: "2025-01-02T10:00:00Z",
      });
      await seedSession(testDb.kysely, {
        id: "ignored-export",
        game: "poe2",
        leagueId: poe2League,
        startedAt: "2025-01-03T10:00:00Z",
      });

      const result = await repository.getSessionsForExport("poe1", null);

      expect(result.map((session) => session.sessionId)).toEqual([
        "new-export",
        "old-export",
      ]);
    });
  });

  describe("getAllSessionIds", () => {
    it("should return all session IDs for a game ordered by newest first", async () => {
      const poe1League = await seedLeague(testDb.kysely, { game: "poe1" });
      const poe2League = await seedLeague(testDb.kysely, { game: "poe2" });

      await seedSession(testDb.kysely, {
        id: "old",
        game: "poe1",
        leagueId: poe1League,
        startedAt: "2025-01-01T10:00:00Z",
      });
      await seedSession(testDb.kysely, {
        id: "new",
        game: "poe1",
        leagueId: poe1League,
        startedAt: "2025-01-03T10:00:00Z",
      });
      await seedSession(testDb.kysely, {
        id: "middle",
        game: "poe1",
        leagueId: poe1League,
        startedAt: "2025-01-02T10:00:00Z",
      });
      await seedSession(testDb.kysely, {
        id: "poe2-session",
        game: "poe2",
        leagueId: poe2League,
        startedAt: "2025-01-04T10:00:00Z",
      });

      await expect(repository.getAllSessionIds("poe1")).resolves.toEqual([
        "new",
        "middle",
        "old",
      ]);
    });

    it("should filter session IDs by league when provided", async () => {
      const mirageLeague = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Mirage",
      });
      const keepersLeague = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Keepers",
      });

      await seedSession(testDb.kysely, {
        id: "mirage-old",
        game: "poe1",
        leagueId: mirageLeague,
        startedAt: "2025-01-01T10:00:00Z",
      });
      await seedSession(testDb.kysely, {
        id: "keepers",
        game: "poe1",
        leagueId: keepersLeague,
        startedAt: "2025-01-03T10:00:00Z",
      });
      await seedSession(testDb.kysely, {
        id: "mirage-new",
        game: "poe1",
        leagueId: mirageLeague,
        startedAt: "2025-01-04T10:00:00Z",
      });

      await expect(
        repository.getAllSessionIds("poe1", "Mirage"),
      ).resolves.toEqual(["mirage-new", "mirage-old"]);
    });

    it("should filter session IDs by card search when provided", async () => {
      const poe1League = await seedLeague(testDb.kysely, { game: "poe1" });

      await seedSession(testDb.kysely, {
        id: "doctor-session",
        game: "poe1",
        leagueId: poe1League,
        totalCount: 3,
        startedAt: "2025-01-03T10:00:00Z",
      });
      await seedSessionCards(testDb.kysely, "doctor-session", [
        { cardName: "The Doctor", count: 1 },
        { cardName: "Humility", count: 2 },
      ]);

      await seedSession(testDb.kysely, {
        id: "nurse-session",
        game: "poe1",
        leagueId: poe1League,
        totalCount: 1,
        startedAt: "2025-01-02T10:00:00Z",
      });
      await seedSessionCards(testDb.kysely, "nurse-session", [
        { cardName: "The Nurse", count: 1 },
      ]);

      await expect(
        repository.getAllSessionIds("poe1", undefined, "Doctor"),
      ).resolves.toEqual(["doctor-session"]);
    });

    it("should de-duplicate session IDs when a search matches multiple cards in the same session", async () => {
      const poe1League = await seedLeague(testDb.kysely, { game: "poe1" });

      await seedSession(testDb.kysely, {
        id: "rain-session",
        game: "poe1",
        leagueId: poe1League,
        totalCount: 2,
      });
      await seedSessionCards(testDb.kysely, "rain-session", [
        { cardName: "Rain of Chaos", count: 1 },
        { cardName: "Raining Cats", count: 1 },
      ]);

      await expect(
        repository.getAllSessionIds("poe1", undefined, "Rain"),
      ).resolves.toEqual(["rain-session"]);
    });
  });

  describe("deleteSessions", () => {
    it("should delete sessions and cascade session-owned rows while retaining shared data", async () => {
      await seedDivinationCard(testDb.kysely, {
        game: "poe1",
        name: "The Doctor",
      });
      await seedDivinationCardRarity(testDb.kysely, {
        game: "poe1",
        league: "Settlers",
        cardName: "The Doctor",
        rarity: 2,
      });
      await seedDivinationCardAvailability(testDb.kysely, {
        game: "poe1",
        league: "Settlers",
        cardName: "The Doctor",
      });
      await seedCsvExportSnapshot(testDb.kysely, [
        {
          game: "poe1",
          scope: "Settlers",
          cardName: "The Doctor",
          count: 1,
          totalCount: 1,
        },
      ]);

      const leagueId = await seedLeague(testDb.kysely, {
        id: "delete-retained-league",
        game: "poe1",
        name: "Settlers",
      });
      const snapshotId = await seedSnapshot(testDb.kysely, {
        id: "delete-retained-snapshot",
        leagueId,
        cardPrices: [
          {
            cardName: "The Doctor",
            chaosValue: 5000,
            divineValue: 25,
          },
        ],
      });
      const sessionId = await seedSession(testDb.kysely, {
        id: "delete-cascade-session",
        game: "poe1",
        leagueId,
        snapshotId,
        totalCount: 1,
        isActive: false,
        endedAt: "2025-01-01T11:00:00Z",
      });

      await seedSessionCards(testDb.kysely, sessionId, [
        { cardName: "The Doctor", count: 1 },
      ]);
      await seedSessionCardEvents(testDb.kysely, sessionId, [
        {
          cardName: "The Doctor",
          chaosValue: 5000,
          divineValue: 25,
          droppedAt: "2025-01-01T10:15:00Z",
        },
      ]);
      await testDb.kysely
        .insertInto("community_drop_event_outbox")
        .values({
          event_id: "aaaaaaaa-0000-4000-8000-000000000001",
          session_id: sessionId,
          game: "poe1",
          scope: "Settlers",
          card_name: "The Doctor",
          location: "Atlas Hideout",
          local_minute: 615,
          utc_offset_minutes: 0,
        })
        .execute();
      await seedSessionSummary(testDb.kysely, {
        sessionId,
        game: "poe1",
        league: "Settlers",
        totalDecksOpened: 1,
      });

      testDb.db
        .prepare("INSERT INTO app_metadata (key, value) VALUES (?, ?)")
        .run(`session:stacked-deck-price:${sessionId}`, "2.25");
      const result = await repository.deleteSessions("poe1", [sessionId]);

      expect(result).toEqual({ success: true, deletedCount: 1 });
      expect(
        testDb.db
          .prepare("SELECT value FROM app_metadata WHERE key = ?")
          .get(`session:stacked-deck-price:${sessionId}`),
      ).toBeUndefined();
      await expect(
        testDb.kysely
          .selectFrom("sessions")
          .select("id")
          .where("id", "=", sessionId)
          .executeTakeFirst(),
      ).resolves.toBeUndefined();

      const sessionCards = await testDb.kysely
        .selectFrom("session_cards")
        .select(({ fn }) => fn.countAll<number>().as("count"))
        .where("session_id", "=", sessionId)
        .executeTakeFirstOrThrow();
      const sessionEvents = await testDb.kysely
        .selectFrom("session_card_events")
        .select(({ fn }) => fn.countAll<number>().as("count"))
        .where("session_id", "=", sessionId)
        .executeTakeFirstOrThrow();
      const sessionSummaries = await testDb.kysely
        .selectFrom("session_summaries")
        .select(({ fn }) => fn.countAll<number>().as("count"))
        .where("session_id", "=", sessionId)
        .executeTakeFirstOrThrow();
      const dropEventOutbox = await testDb.kysely
        .selectFrom("community_drop_event_outbox")
        .select(({ fn }) => fn.countAll<number>().as("count"))
        .where("session_id", "=", sessionId)
        .executeTakeFirstOrThrow();

      expect(Number(sessionCards.count)).toBe(0);
      expect(Number(sessionEvents.count)).toBe(0);
      expect(Number(sessionSummaries.count)).toBe(0);
      expect(Number(dropEventOutbox.count)).toBe(0);

      const retainedCounts = await Promise.all([
        testDb.kysely
          .selectFrom("snapshots")
          .select(({ fn }) => fn.countAll<number>().as("count"))
          .where("id", "=", snapshotId)
          .executeTakeFirstOrThrow(),
        testDb.kysely
          .selectFrom("snapshot_card_prices")
          .select(({ fn }) => fn.countAll<number>().as("count"))
          .where("snapshot_id", "=", snapshotId)
          .executeTakeFirstOrThrow(),
        testDb.kysely
          .selectFrom("leagues")
          .select(({ fn }) => fn.countAll<number>().as("count"))
          .where("id", "=", leagueId)
          .executeTakeFirstOrThrow(),
        testDb.kysely
          .selectFrom("divination_card_rarities")
          .select(({ fn }) => fn.countAll<number>().as("count"))
          .where("game", "=", "poe1")
          .where("league", "=", "Settlers")
          .where("card_name", "=", "The Doctor")
          .executeTakeFirstOrThrow(),
        testDb.kysely
          .selectFrom("divination_card_availability")
          .select(({ fn }) => fn.countAll<number>().as("count"))
          .where("game", "=", "poe1")
          .where("league", "=", "Settlers")
          .where("card_name", "=", "The Doctor")
          .executeTakeFirstOrThrow(),
        testDb.kysely
          .selectFrom("csv_export_snapshots")
          .select(({ fn }) => fn.countAll<number>().as("count"))
          .where("game", "=", "poe1")
          .where("scope", "=", "Settlers")
          .where("card_name", "=", "The Doctor")
          .executeTakeFirstOrThrow(),
      ]);

      expect(retainedCounts.map((row) => Number(row.count))).toEqual([
        1, 1, 1, 1, 1, 1,
      ]);
    });

    it("should block the whole delete when any selected session is active", async () => {
      const leagueId = await seedLeague(testDb.kysely, { game: "poe1" });
      await seedSession(testDb.kysely, {
        id: "delete-active-session",
        game: "poe1",
        leagueId,
        isActive: true,
      });
      await seedSession(testDb.kysely, {
        id: "delete-completed-session",
        game: "poe1",
        leagueId,
        isActive: false,
        endedAt: "2025-01-01T11:00:00Z",
      });

      const result = await repository.deleteSessions("poe1", [
        "delete-active-session",
        "delete-completed-session",
      ]);

      expect(result).toEqual({
        success: false,
        error: "Active sessions cannot be deleted.",
      });

      const remaining = await testDb.kysely
        .selectFrom("sessions")
        .select("id")
        .where("id", "in", [
          "delete-active-session",
          "delete-completed-session",
        ])
        .orderBy("id", "asc")
        .execute();

      expect(remaining.map((session) => session.id)).toEqual([
        "delete-active-session",
        "delete-completed-session",
      ]);
    });

    it("should block the whole delete when selected sessions cross games", async () => {
      const poe1League = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Settlers",
      });
      const poe2League = await seedLeague(testDb.kysely, {
        game: "poe2",
        name: "Dawn",
      });
      await seedSession(testDb.kysely, {
        id: "delete-poe1-session",
        game: "poe1",
        leagueId: poe1League,
        isActive: false,
        endedAt: "2025-01-01T11:00:00Z",
      });
      await seedSession(testDb.kysely, {
        id: "delete-poe2-session",
        game: "poe2",
        leagueId: poe2League,
        isActive: false,
        endedAt: "2025-01-01T11:00:00Z",
      });

      const result = await repository.deleteSessions("poe1", [
        "delete-poe1-session",
        "delete-poe2-session",
      ]);

      expect(result).toEqual({
        success: false,
        error:
          "One or more selected sessions do not belong to the active game.",
      });

      const remaining = await testDb.kysely
        .selectFrom("sessions")
        .select("id")
        .where("id", "in", ["delete-poe1-session", "delete-poe2-session"])
        .orderBy("id", "asc")
        .execute();

      expect(remaining.map((session) => session.id)).toEqual([
        "delete-poe1-session",
        "delete-poe2-session",
      ]);
    });

    it("should recompute aggregate cards for affected scopes from remaining sessions", async () => {
      const settlersLeague = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Settlers",
      });
      const necropolisLeague = await seedLeague(testDb.kysely, {
        game: "poe1",
        name: "Necropolis",
      });
      const poe2League = await seedLeague(testDb.kysely, {
        game: "poe2",
        name: "Dawn",
      });

      const deletedSessionId = await seedSession(testDb.kysely, {
        id: "delete-aggregate-source",
        game: "poe1",
        leagueId: settlersLeague,
        isActive: false,
        endedAt: "2025-01-01T11:00:00Z",
      });
      const remainingSettlersSessionId = await seedSession(testDb.kysely, {
        id: "delete-aggregate-settlers-remaining",
        game: "poe1",
        leagueId: settlersLeague,
        isActive: false,
        endedAt: "2025-01-02T11:00:00Z",
      });
      const remainingNecropolisSessionId = await seedSession(testDb.kysely, {
        id: "delete-aggregate-necropolis-remaining",
        game: "poe1",
        leagueId: necropolisLeague,
        isActive: false,
        endedAt: "2025-01-03T11:00:00Z",
      });
      await seedSession(testDb.kysely, {
        id: "delete-aggregate-poe2-session",
        game: "poe2",
        leagueId: poe2League,
        isActive: false,
        endedAt: "2025-01-04T11:00:00Z",
      });

      await seedSessionCards(testDb.kysely, deletedSessionId, [
        { cardName: "The Doctor", count: 2 },
        { cardName: "Rain of Chaos", count: 1 },
      ]);
      await seedSessionCards(testDb.kysely, remainingSettlersSessionId, [
        { cardName: "The Doctor", count: 3 },
      ]);
      await seedSessionCards(testDb.kysely, remainingNecropolisSessionId, [
        { cardName: "Humility", count: 4 },
      ]);
      await seedCards(testDb.kysely, [
        { game: "poe1", scope: "all-time", cardName: "The Doctor", count: 999 },
        {
          game: "poe1",
          scope: "all-time",
          cardName: "Rain of Chaos",
          count: 999,
        },
        { game: "poe1", scope: "all-time", cardName: "Humility", count: 999 },
        { game: "poe1", scope: "Settlers", cardName: "The Doctor", count: 999 },
        {
          game: "poe1",
          scope: "Settlers",
          cardName: "Rain of Chaos",
          count: 999,
        },
        { game: "poe1", scope: "Necropolis", cardName: "Humility", count: 4 },
        { game: "poe2", scope: "all-time", cardName: "The Doctor", count: 8 },
      ]);

      const result = await repository.deleteSessions("poe1", [
        deletedSessionId,
      ]);

      expect(result).toEqual({ success: true, deletedCount: 1 });

      const cards = await testDb.kysely
        .selectFrom("cards")
        .select(["game", "scope", "card_name as cardName", "count"])
        .orderBy("game", "asc")
        .orderBy("scope", "asc")
        .orderBy("card_name", "asc")
        .execute();

      expect(cards).toEqual([
        {
          game: "poe1",
          scope: "Necropolis",
          cardName: "Humility",
          count: 4,
        },
        {
          game: "poe1",
          scope: "Settlers",
          cardName: "The Doctor",
          count: 3,
        },
        {
          game: "poe1",
          scope: "all-time",
          cardName: "Humility",
          count: 4,
        },
        {
          game: "poe1",
          scope: "all-time",
          cardName: "The Doctor",
          count: 3,
        },
        {
          game: "poe2",
          scope: "all-time",
          cardName: "The Doctor",
          count: 8,
        },
      ]);
    });

    it("should recompute totalStackedDecksOpened from remaining session totals", async () => {
      const poe1League = await seedLeague(testDb.kysely, { game: "poe1" });
      const poe2League = await seedLeague(testDb.kysely, { game: "poe2" });
      const deletedSessionId = await seedSession(testDb.kysely, {
        id: "delete-global-source",
        game: "poe1",
        leagueId: poe1League,
        totalCount: 5,
        isActive: false,
        endedAt: "2025-01-01T11:00:00Z",
      });
      await seedSession(testDb.kysely, {
        id: "delete-global-poe1-remaining",
        game: "poe1",
        leagueId: poe1League,
        totalCount: 7,
        isActive: false,
        endedAt: "2025-01-02T11:00:00Z",
      });
      await seedSession(testDb.kysely, {
        id: "delete-global-poe2-remaining",
        game: "poe2",
        leagueId: poe2League,
        totalCount: 11,
        isActive: false,
        endedAt: "2025-01-03T11:00:00Z",
      });

      await testDb.kysely
        .updateTable("global_stats")
        .set({ value: 999 })
        .where("key", "=", "totalStackedDecksOpened")
        .execute();

      await expect(
        repository.deleteSessions("poe1", [deletedSessionId]),
      ).resolves.toEqual({ success: true, deletedCount: 1 });

      const stat = await testDb.kysely
        .selectFrom("global_stats")
        .select("value")
        .where("key", "=", "totalStackedDecksOpened")
        .executeTakeFirstOrThrow();

      expect(stat.value).toBe(18);
    });
  });

  describe("getStackedDeckCardCount", () => {
    it("should return 0 when no availability rows exist for the league", async () => {
      const count = await repository.getStackedDeckCardCount(
        "poe1",
        "Settlers",
      );
      expect(count).toBe(0);
    });

    it("should count only non-boss, non-disabled cards", async () => {
      await seedDivinationCard(testDb.kysely, {
        game: "poe1",
        name: "Normal Card",
      });
      await seedDivinationCard(testDb.kysely, {
        game: "poe1",
        name: "Boss Card",
      });
      await seedDivinationCard(testDb.kysely, {
        game: "poe1",
        name: "Disabled Card",
      });
      await seedDivinationCard(testDb.kysely, {
        game: "poe1",
        name: "Boss Disabled Card",
      });

      await testDb.kysely
        .insertInto("divination_card_availability")
        .values({
          game: "poe1",
          league: "Settlers",
          card_name: "Normal Card",
          from_boss: 0,
          is_disabled: 0,
          weight: 500,
          updated_at: new Date().toISOString(),
        })
        .execute();

      await testDb.kysely
        .insertInto("divination_card_availability")
        .values({
          game: "poe1",
          league: "Settlers",
          card_name: "Boss Card",
          from_boss: 1,
          is_disabled: 0,
          weight: 500,
          updated_at: new Date().toISOString(),
        })
        .execute();

      await testDb.kysely
        .insertInto("divination_card_availability")
        .values({
          game: "poe1",
          league: "Settlers",
          card_name: "Disabled Card",
          from_boss: 0,
          is_disabled: 1,
          weight: 500,
          updated_at: new Date().toISOString(),
        })
        .execute();

      await testDb.kysely
        .insertInto("divination_card_availability")
        .values({
          game: "poe1",
          league: "Settlers",
          card_name: "Boss Disabled Card",
          from_boss: 1,
          is_disabled: 1,
          weight: 500,
          updated_at: new Date().toISOString(),
        })
        .execute();

      const count = await repository.getStackedDeckCardCount(
        "poe1",
        "Settlers",
      );
      expect(count).toBe(1);
    });

    it("should count only cards for the specified league", async () => {
      await seedDivinationCard(testDb.kysely, {
        game: "poe1",
        name: "Settlers Card A",
      });
      await seedDivinationCard(testDb.kysely, {
        game: "poe1",
        name: "Settlers Card B",
      });
      await seedDivinationCard(testDb.kysely, {
        game: "poe1",
        name: "Standard Card",
      });

      await testDb.kysely
        .insertInto("divination_card_availability")
        .values({
          game: "poe1",
          league: "Settlers",
          card_name: "Settlers Card A",
          from_boss: 0,
          is_disabled: 0,
          weight: 500,
          updated_at: new Date().toISOString(),
        })
        .execute();

      await testDb.kysely
        .insertInto("divination_card_availability")
        .values({
          game: "poe1",
          league: "Settlers",
          card_name: "Settlers Card B",
          from_boss: 0,
          is_disabled: 0,
          weight: 500,
          updated_at: new Date().toISOString(),
        })
        .execute();

      await testDb.kysely
        .insertInto("divination_card_availability")
        .values({
          game: "poe1",
          league: "Standard",
          card_name: "Standard Card",
          from_boss: 0,
          is_disabled: 0,
          weight: 500,
          updated_at: new Date().toISOString(),
        })
        .execute();

      const count = await repository.getStackedDeckCardCount(
        "poe1",
        "Settlers",
      );
      expect(count).toBe(2);
    });

    it("should count all divination_cards when no league is provided", async () => {
      await seedDivinationCard(testDb.kysely, {
        game: "poe1",
        name: "Card One",
      });
      await seedDivinationCard(testDb.kysely, {
        game: "poe1",
        name: "Card Two",
      });
      await seedDivinationCard(testDb.kysely, {
        game: "poe1",
        name: "Card Three",
      });

      const count = await repository.getStackedDeckCardCount("poe1");
      expect(count).toBe(3);
    });
  });

  describe("getCardPoolBreakdown", () => {
    it("should return all zeros when no availability rows exist for the league", async () => {
      const result = await repository.getCardPoolBreakdown("poe1", "Settlers");
      expect(result).toEqual({
        total: 0,
        bossOnly: 0,
        disabled: 0,
        droppable: 0,
      });
    });

    it("should return correct breakdown with mixed card types", async () => {
      await seedDivinationCard(testDb.kysely, {
        game: "poe1",
        name: "Normal A",
      });
      await seedDivinationCard(testDb.kysely, {
        game: "poe1",
        name: "Normal B",
      });
      await seedDivinationCard(testDb.kysely, {
        game: "poe1",
        name: "Boss Card",
      });
      await seedDivinationCard(testDb.kysely, {
        game: "poe1",
        name: "Disabled Card",
      });
      await seedDivinationCard(testDb.kysely, {
        game: "poe1",
        name: "Boss Disabled Card",
      });

      await testDb.kysely
        .insertInto("divination_card_availability")
        .values({
          game: "poe1",
          league: "Settlers",
          card_name: "Normal A",
          from_boss: 0,
          is_disabled: 0,
          weight: 500,
          updated_at: new Date().toISOString(),
        })
        .execute();

      await testDb.kysely
        .insertInto("divination_card_availability")
        .values({
          game: "poe1",
          league: "Settlers",
          card_name: "Normal B",
          from_boss: 0,
          is_disabled: 0,
          weight: 500,
          updated_at: new Date().toISOString(),
        })
        .execute();

      await testDb.kysely
        .insertInto("divination_card_availability")
        .values({
          game: "poe1",
          league: "Settlers",
          card_name: "Boss Card",
          from_boss: 1,
          is_disabled: 0,
          weight: 500,
          updated_at: new Date().toISOString(),
        })
        .execute();

      await testDb.kysely
        .insertInto("divination_card_availability")
        .values({
          game: "poe1",
          league: "Settlers",
          card_name: "Disabled Card",
          from_boss: 0,
          is_disabled: 1,
          weight: 500,
          updated_at: new Date().toISOString(),
        })
        .execute();

      await testDb.kysely
        .insertInto("divination_card_availability")
        .values({
          game: "poe1",
          league: "Settlers",
          card_name: "Boss Disabled Card",
          from_boss: 1,
          is_disabled: 1,
          weight: 500,
          updated_at: new Date().toISOString(),
        })
        .execute();

      const result = await repository.getCardPoolBreakdown("poe1", "Settlers");
      expect(result).toEqual({
        total: 5,
        bossOnly: 2,
        disabled: 2,
        droppable: 2,
      });
    });

    it("should return total count for all-time when no league is provided", async () => {
      await seedDivinationCard(testDb.kysely, {
        game: "poe1",
        name: "Card X",
      });
      await seedDivinationCard(testDb.kysely, {
        game: "poe1",
        name: "Card Y",
      });
      await seedDivinationCard(testDb.kysely, {
        game: "poe1",
        name: "Card Z",
      });

      const result = await repository.getCardPoolBreakdown("poe1");
      expect(result).toEqual({
        total: 3,
        bossOnly: 0,
        disabled: 0,
        droppable: 3,
      });
    });
  });

  describe("getStackedDeckCardNames", () => {
    it("should return empty array when no availability rows exist", async () => {
      const names = await repository.getStackedDeckCardNames(
        "poe1",
        "Settlers",
      );
      expect(names).toEqual([]);
    });

    it("should return only non-boss, non-disabled card names sorted alphabetically", async () => {
      await seedDivinationCard(testDb.kysely, {
        game: "poe1",
        name: "Zenith",
      });
      await seedDivinationCard(testDb.kysely, {
        game: "poe1",
        name: "Alpha",
      });
      await seedDivinationCard(testDb.kysely, {
        game: "poe1",
        name: "Boss Card",
      });
      await seedDivinationCard(testDb.kysely, {
        game: "poe1",
        name: "Disabled Card",
      });

      await testDb.kysely
        .insertInto("divination_card_availability")
        .values({
          game: "poe1",
          league: "Settlers",
          card_name: "Zenith",
          from_boss: 0,
          is_disabled: 0,
          weight: 500,
          updated_at: new Date().toISOString(),
        })
        .execute();

      await testDb.kysely
        .insertInto("divination_card_availability")
        .values({
          game: "poe1",
          league: "Settlers",
          card_name: "Alpha",
          from_boss: 0,
          is_disabled: 0,
          weight: 500,
          updated_at: new Date().toISOString(),
        })
        .execute();

      await testDb.kysely
        .insertInto("divination_card_availability")
        .values({
          game: "poe1",
          league: "Settlers",
          card_name: "Boss Card",
          from_boss: 1,
          is_disabled: 0,
          weight: 500,
          updated_at: new Date().toISOString(),
        })
        .execute();

      await testDb.kysely
        .insertInto("divination_card_availability")
        .values({
          game: "poe1",
          league: "Settlers",
          card_name: "Disabled Card",
          from_boss: 0,
          is_disabled: 1,
          weight: 500,
          updated_at: new Date().toISOString(),
        })
        .execute();

      const names = await repository.getStackedDeckCardNames(
        "poe1",
        "Settlers",
      );
      expect(names).toEqual(["Alpha", "Zenith"]);
    });

    it("should only return card names for the specified league", async () => {
      await seedDivinationCard(testDb.kysely, {
        game: "poe1",
        name: "Settlers Only",
      });
      await seedDivinationCard(testDb.kysely, {
        game: "poe1",
        name: "Standard Only",
      });

      await testDb.kysely
        .insertInto("divination_card_availability")
        .values({
          game: "poe1",
          league: "Settlers",
          card_name: "Settlers Only",
          from_boss: 0,
          is_disabled: 0,
          weight: 500,
          updated_at: new Date().toISOString(),
        })
        .execute();

      await testDb.kysely
        .insertInto("divination_card_availability")
        .values({
          game: "poe1",
          league: "Standard",
          card_name: "Standard Only",
          from_boss: 0,
          is_disabled: 0,
          weight: 500,
          updated_at: new Date().toISOString(),
        })
        .execute();

      const names = await repository.getStackedDeckCardNames(
        "poe1",
        "Settlers",
      );
      expect(names).toEqual(["Settlers Only"]);
    });
  });

  describe("getUncollectedCardNames", () => {
    it("should return all pool card names when none have been collected", async () => {
      await seedDivinationCard(testDb.kysely, {
        game: "poe1",
        name: "Alpha Card",
      });
      await seedDivinationCard(testDb.kysely, {
        game: "poe1",
        name: "Beta Card",
      });

      await testDb.kysely
        .insertInto("divination_card_availability")
        .values({
          game: "poe1",
          league: "Settlers",
          card_name: "Alpha Card",
          from_boss: 0,
          is_disabled: 0,
          weight: 500,
          updated_at: new Date().toISOString(),
        })
        .execute();

      await testDb.kysely
        .insertInto("divination_card_availability")
        .values({
          game: "poe1",
          league: "Settlers",
          card_name: "Beta Card",
          from_boss: 0,
          is_disabled: 0,
          weight: 500,
          updated_at: new Date().toISOString(),
        })
        .execute();

      const names = await repository.getUncollectedCardNames(
        "poe1",
        "Settlers",
      );
      expect(names).toEqual(["Alpha Card", "Beta Card"]);
    });

    it("should exclude collected card names from results", async () => {
      await seedDivinationCard(testDb.kysely, {
        game: "poe1",
        name: "Card A",
      });
      await seedDivinationCard(testDb.kysely, {
        game: "poe1",
        name: "Card B",
      });
      await seedDivinationCard(testDb.kysely, {
        game: "poe1",
        name: "Card C",
      });

      await testDb.kysely
        .insertInto("divination_card_availability")
        .values({
          game: "poe1",
          league: "Settlers",
          card_name: "Card A",
          from_boss: 0,
          is_disabled: 0,
          weight: 500,
          updated_at: new Date().toISOString(),
        })
        .execute();

      await testDb.kysely
        .insertInto("divination_card_availability")
        .values({
          game: "poe1",
          league: "Settlers",
          card_name: "Card B",
          from_boss: 0,
          is_disabled: 0,
          weight: 500,
          updated_at: new Date().toISOString(),
        })
        .execute();

      await testDb.kysely
        .insertInto("divination_card_availability")
        .values({
          game: "poe1",
          league: "Settlers",
          card_name: "Card C",
          from_boss: 0,
          is_disabled: 0,
          weight: 500,
          updated_at: new Date().toISOString(),
        })
        .execute();

      // Mark "Card B" as collected in the cards table
      await testDb.kysely
        .insertInto("cards")
        .values({
          game: "poe1",
          scope: "Settlers",
          card_name: "Card B",
          count: 3,
          last_updated: new Date().toISOString(),
        })
        .execute();

      const names = await repository.getUncollectedCardNames(
        "poe1",
        "Settlers",
      );
      expect(names).toEqual(["Card A", "Card C"]);
    });

    it("should return empty array when all cards are collected", async () => {
      await seedDivinationCard(testDb.kysely, {
        game: "poe1",
        name: "Card X",
      });
      await seedDivinationCard(testDb.kysely, {
        game: "poe1",
        name: "Card Y",
      });

      await testDb.kysely
        .insertInto("divination_card_availability")
        .values({
          game: "poe1",
          league: "Settlers",
          card_name: "Card X",
          from_boss: 0,
          is_disabled: 0,
          weight: 500,
          updated_at: new Date().toISOString(),
        })
        .execute();

      await testDb.kysely
        .insertInto("divination_card_availability")
        .values({
          game: "poe1",
          league: "Settlers",
          card_name: "Card Y",
          from_boss: 0,
          is_disabled: 0,
          weight: 500,
          updated_at: new Date().toISOString(),
        })
        .execute();

      // Mark both cards as collected
      await testDb.kysely
        .insertInto("cards")
        .values({
          game: "poe1",
          scope: "Settlers",
          card_name: "Card X",
          count: 1,
          last_updated: new Date().toISOString(),
        })
        .execute();

      await testDb.kysely
        .insertInto("cards")
        .values({
          game: "poe1",
          scope: "Settlers",
          card_name: "Card Y",
          count: 2,
          last_updated: new Date().toISOString(),
        })
        .execute();

      const names = await repository.getUncollectedCardNames(
        "poe1",
        "Settlers",
      );
      expect(names).toEqual([]);
    });
  });
});
