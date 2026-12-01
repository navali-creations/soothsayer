import { ipcMain } from "electron";

import { DatabaseService } from "~/main/modules/database";
import { SnapshotService } from "~/main/modules/snapshots";
import { cleanWikiMarkup } from "~/main/utils/cleanWikiMarkup";
import {
  assertCardName,
  assertGameType,
  assertOptionalString,
  assertPage,
  assertPageSize,
  assertSessionId,
  assertStringArray,
  handleValidationError,
} from "~/main/utils/ipc-validation";

import type {
  CardEntry,
  DetailedDivinationCardStats,
  GameType,
} from "../../../types/data-stores";
import { SessionsChannel } from "./Sessions.channels";
import type { SessionSummaryDTO, SessionsPageDTO } from "./Sessions.dto";
import { SessionsRepository } from "./Sessions.repository";

type DeleteSessionsResult =
  | { success: true; deletedCount: number }
  | { success: false; error: string };

class SessionsService {
  private static _instance: SessionsService;
  private repository: SessionsRepository;
  private snapshotService: SnapshotService;

  static getInstance(): SessionsService {
    if (!SessionsService._instance) {
      SessionsService._instance = new SessionsService();
    }
    return SessionsService._instance;
  }

  private constructor() {
    const db = DatabaseService.getInstance();
    this.repository = new SessionsRepository(db.getKysely());
    this.snapshotService = SnapshotService.getInstance();
    this.setupHandlers();
  }

  private setupHandlers() {
    ipcMain.handle(
      SessionsChannel.GetAll,
      async (
        _event,
        game: "poe1" | "poe2",
        page: number = 1,
        pageSize: number = 20,
        league?: string,
      ): Promise<SessionsPageDTO | { success: false; error: string }> => {
        try {
          assertGameType(game, SessionsChannel.GetAll);
          assertOptionalString(league, "league", SessionsChannel.GetAll, 256);
          const validatedPage = assertPage(page, SessionsChannel.GetAll);
          const validatedPageSize = assertPageSize(
            pageSize,
            SessionsChannel.GetAll,
          );
          const leagueFilter = league && league !== "all" ? league : undefined;
          return this.getAllSessions(
            game,
            validatedPage,
            validatedPageSize,
            leagueFilter,
          );
        } catch (error) {
          return handleValidationError(error, SessionsChannel.GetAll);
        }
      },
    );

    ipcMain.handle(
      SessionsChannel.GetLeagues,
      async (_event, game: "poe1" | "poe2") => {
        try {
          assertGameType(game, SessionsChannel.GetLeagues);
          return this.repository.getSessionLeagues(game);
        } catch (error) {
          return handleValidationError(error, SessionsChannel.GetLeagues);
        }
      },
    );

    ipcMain.handle(
      SessionsChannel.GetById,
      async (_event, sessionId: string) => {
        try {
          assertSessionId(sessionId, SessionsChannel.GetById);
          return this.getSessionById(sessionId);
        } catch (error) {
          return handleValidationError(error, SessionsChannel.GetById);
        }
      },
    );

    ipcMain.handle(
      SessionsChannel.SearchByCard,
      async (
        _event,
        game: "poe1" | "poe2",
        cardName: string,
        page: number = 1,
        pageSize: number = 20,
        league?: string,
        sortColumn?: string,
        sortDirection?: string,
      ): Promise<SessionsPageDTO | { success: false; error: string }> => {
        try {
          assertGameType(game, SessionsChannel.SearchByCard);
          assertOptionalString(
            league,
            "league",
            SessionsChannel.SearchByCard,
            256,
          );
          assertCardName(cardName, SessionsChannel.SearchByCard);
          const validatedPage = assertPage(page, SessionsChannel.SearchByCard);
          const validatedPageSize = assertPageSize(
            pageSize,
            SessionsChannel.SearchByCard,
          );
          // Normalize league: "all" or empty → undefined (no filter)
          const leagueFilter = league && league !== "all" ? league : undefined;
          return this.searchSessionsByCard(
            game,
            cardName,
            validatedPage,
            validatedPageSize,
            leagueFilter,
            sortColumn as
              | "date"
              | "league"
              | "found"
              | "duration"
              | "decks"
              | undefined,
            sortDirection as "asc" | "desc" | undefined,
          );
        } catch (error) {
          return handleValidationError(error, SessionsChannel.SearchByCard);
        }
      },
    );

    ipcMain.handle(
      SessionsChannel.GetMostProfitable,
      async (_event, game: "poe1" | "poe2", league?: string) => {
        try {
          assertGameType(game, SessionsChannel.GetMostProfitable);
          assertOptionalString(
            league,
            "league",
            SessionsChannel.GetMostProfitable,
            256,
          );
          const leagueFilter = league && league !== "all" ? league : undefined;
          return this.repository.getMostProfitableSession(game, leagueFilter);
        } catch (error) {
          return handleValidationError(
            error,
            SessionsChannel.GetMostProfitable,
          );
        }
      },
    );

    ipcMain.handle(
      SessionsChannel.GetLongestSession,
      async (_event, game: "poe1" | "poe2", league?: string) => {
        try {
          assertGameType(game, SessionsChannel.GetLongestSession);
          assertOptionalString(
            league,
            "league",
            SessionsChannel.GetLongestSession,
            256,
          );
          const leagueFilter = league && league !== "all" ? league : undefined;
          return this.repository.getLongestSession(game, leagueFilter);
        } catch (error) {
          return handleValidationError(
            error,
            SessionsChannel.GetLongestSession,
          );
        }
      },
    );

    ipcMain.handle(
      SessionsChannel.GetSessionAverages,
      async (_event, game: "poe1" | "poe2", league?: string) => {
        try {
          assertGameType(game, SessionsChannel.GetSessionAverages);
          assertOptionalString(
            league,
            "league",
            SessionsChannel.GetSessionAverages,
            256,
          );
          const leagueFilter = league && league !== "all" ? league : undefined;
          return this.repository.getSessionAverages(game, leagueFilter);
        } catch (error) {
          return handleValidationError(
            error,
            SessionsChannel.GetSessionAverages,
          );
        }
      },
    );

    ipcMain.handle(
      SessionsChannel.GetTotalNetProfit,
      async (_event, game: "poe1" | "poe2", league?: string) => {
        try {
          assertGameType(game, SessionsChannel.GetTotalNetProfit);
          assertOptionalString(
            league,
            "league",
            SessionsChannel.GetTotalNetProfit,
            256,
          );
          const leagueFilter = league && league !== "all" ? league : undefined;
          return this.repository.getTotalNetProfit(game, leagueFilter);
        } catch (error) {
          return handleValidationError(
            error,
            SessionsChannel.GetTotalNetProfit,
          );
        }
      },
    );

    ipcMain.handle(
      SessionsChannel.GetMostDecksOpened,
      async (_event, game: "poe1" | "poe2", league?: string) => {
        try {
          assertGameType(game, SessionsChannel.GetMostDecksOpened);
          assertOptionalString(
            league,
            "league",
            SessionsChannel.GetMostDecksOpened,
            256,
          );
          const leagueFilter = league && league !== "all" ? league : undefined;
          return this.repository.getMostDecksOpenedSession(game, leagueFilter);
        } catch (error) {
          return handleValidationError(
            error,
            SessionsChannel.GetMostDecksOpened,
          );
        }
      },
    );

    ipcMain.handle(
      SessionsChannel.GetBiggestLetdown,
      async (_event, game: "poe1" | "poe2", league?: string) => {
        try {
          assertGameType(game, SessionsChannel.GetBiggestLetdown);
          assertOptionalString(
            league,
            "league",
            SessionsChannel.GetBiggestLetdown,
            256,
          );
          const leagueFilter = league && league !== "all" ? league : undefined;
          return this.repository.getBiggestLetdownSession(game, leagueFilter);
        } catch (error) {
          return handleValidationError(
            error,
            SessionsChannel.GetBiggestLetdown,
          );
        }
      },
    );

    ipcMain.handle(
      SessionsChannel.GetLuckyBreak,
      async (_event, game: "poe1" | "poe2", league?: string) => {
        try {
          assertGameType(game, SessionsChannel.GetLuckyBreak);
          assertOptionalString(
            league,
            "league",
            SessionsChannel.GetLuckyBreak,
            256,
          );
          const leagueFilter = league && league !== "all" ? league : undefined;
          return this.repository.getLuckyBreakSession(game, leagueFilter);
        } catch (error) {
          return handleValidationError(error, SessionsChannel.GetLuckyBreak);
        }
      },
    );

    ipcMain.handle(
      SessionsChannel.GetTotalDecksOpened,
      async (_event, game: "poe1" | "poe2", league?: string) => {
        try {
          assertGameType(game, SessionsChannel.GetTotalDecksOpened);
          assertOptionalString(
            league,
            "league",
            SessionsChannel.GetTotalDecksOpened,
            256,
          );
          const leagueFilter = league && league !== "all" ? league : undefined;
          return this.repository.getTotalDecksOpened(game, leagueFilter);
        } catch (error) {
          return handleValidationError(
            error,
            SessionsChannel.GetTotalDecksOpened,
          );
        }
      },
    );

    ipcMain.handle(
      SessionsChannel.GetStackedDeckCardCount,
      async (_event, game: GameType, league?: string) => {
        try {
          assertGameType(game, SessionsChannel.GetStackedDeckCardCount);
          assertOptionalString(
            league,
            "league",
            SessionsChannel.GetStackedDeckCardCount,
            256,
          );
          return this.repository.getStackedDeckCardCount(game, league);
        } catch (error) {
          return handleValidationError(
            error,
            SessionsChannel.GetStackedDeckCardCount,
          );
        }
      },
    );

    ipcMain.handle(
      SessionsChannel.GetStackedDeckCardNames,
      async (_event, game: GameType, league?: string) => {
        try {
          assertGameType(game, SessionsChannel.GetStackedDeckCardNames);
          assertOptionalString(
            league,
            "league",
            SessionsChannel.GetStackedDeckCardNames,
            256,
          );
          return this.repository.getStackedDeckCardNames(game, league);
        } catch (error) {
          return handleValidationError(
            error,
            SessionsChannel.GetStackedDeckCardNames,
          );
        }
      },
    );

    ipcMain.handle(
      SessionsChannel.GetUncollectedCardNames,
      async (_event, game: GameType, league?: string) => {
        try {
          assertGameType(game, SessionsChannel.GetUncollectedCardNames);
          assertOptionalString(
            league,
            "league",
            SessionsChannel.GetUncollectedCardNames,
            256,
          );
          return this.repository.getUncollectedCardNames(game, league);
        } catch (error) {
          return handleValidationError(
            error,
            SessionsChannel.GetUncollectedCardNames,
          );
        }
      },
    );

    ipcMain.handle(
      SessionsChannel.GetChartData,
      async (_event, game: "poe1" | "poe2", league?: string) => {
        try {
          assertGameType(game, SessionsChannel.GetChartData);
          assertOptionalString(
            league,
            "league",
            SessionsChannel.GetChartData,
            256,
          );
          const leagueFilter = league && league !== "all" ? league : undefined;
          return this.repository.getSessionChartData(game, leagueFilter);
        } catch (error) {
          return handleValidationError(error, SessionsChannel.GetChartData);
        }
      },
    );

    ipcMain.handle(
      SessionsChannel.GetTotalTimeSpent,
      async (_event, game: "poe1" | "poe2", league?: string) => {
        try {
          assertGameType(game, SessionsChannel.GetTotalTimeSpent);
          assertOptionalString(
            league,
            "league",
            SessionsChannel.GetTotalTimeSpent,
            256,
          );
          const leagueFilter = league && league !== "all" ? league : undefined;
          return this.repository.getTotalTimeSpent(game, leagueFilter);
        } catch (error) {
          return handleValidationError(
            error,
            SessionsChannel.GetTotalTimeSpent,
          );
        }
      },
    );

    ipcMain.handle(
      SessionsChannel.GetWinRate,
      async (_event, game: "poe1" | "poe2", league?: string) => {
        try {
          assertGameType(game, SessionsChannel.GetWinRate);
          assertOptionalString(
            league,
            "league",
            SessionsChannel.GetWinRate,
            256,
          );
          const leagueFilter = league && league !== "all" ? league : undefined;
          return this.repository.getWinRate(game, leagueFilter);
        } catch (error) {
          return handleValidationError(error, SessionsChannel.GetWinRate);
        }
      },
    );

    ipcMain.handle(
      SessionsChannel.GetSparklines,
      async (_event, sessionIds: string[]) => {
        try {
          assertStringArray(
            sessionIds,
            "sessionIds",
            SessionsChannel.GetSparklines,
            {
              maxLength: 100,
              maxItemLength: 256,
            },
          );
          return this.getSparklines(sessionIds);
        } catch (error) {
          return handleValidationError(error, SessionsChannel.GetSparklines);
        }
      },
    );

    ipcMain.handle(
      SessionsChannel.GetCardPoolBreakdown,
      async (_event, game: "poe1" | "poe2", league?: string) => {
        try {
          assertGameType(game, SessionsChannel.GetCardPoolBreakdown);
          assertOptionalString(
            league,
            "league",
            SessionsChannel.GetCardPoolBreakdown,
            256,
          );
          const leagueFilter = league && league !== "all" ? league : undefined;
          return this.repository.getCardPoolBreakdown(game, leagueFilter);
        } catch (error) {
          return handleValidationError(
            error,
            SessionsChannel.GetCardPoolBreakdown,
          );
        }
      },
    );

    ipcMain.handle(
      SessionsChannel.GetCardDropsForSessions,
      async (_event, game: unknown, sessionIds: string[]) => {
        try {
          assertGameType(game, SessionsChannel.GetCardDropsForSessions);
          assertStringArray(
            sessionIds,
            "sessionIds",
            SessionsChannel.GetCardDropsForSessions,
            {
              maxLength: 200,
              maxItemLength: 256,
            },
          );
          return this.repository.getCardDropsForSessions(game, sessionIds);
        } catch (error) {
          return handleValidationError(
            error,
            SessionsChannel.GetCardDropsForSessions,
          );
        }
      },
    );

    ipcMain.handle(
      SessionsChannel.GetRichExportRows,
      async (_event, game: unknown, sessionIds?: unknown) => {
        try {
          assertGameType(game, SessionsChannel.GetRichExportRows);
          const exportSessionIds = sessionIds ?? null;
          if (exportSessionIds !== null) {
            assertStringArray(
              exportSessionIds,
              "sessionIds",
              SessionsChannel.GetRichExportRows,
              {
                maxLength: 5000,
                maxItemLength: 256,
              },
            );
          }
          return this.repository.getSessionsForExport(game, exportSessionIds);
        } catch (error) {
          return handleValidationError(
            error,
            SessionsChannel.GetRichExportRows,
          );
        }
      },
    );

    ipcMain.handle(
      SessionsChannel.GetSimpleExportRows,
      async (_event, game: unknown, sessionIds?: unknown) => {
        try {
          assertGameType(game, SessionsChannel.GetSimpleExportRows);
          const exportSessionIds = sessionIds ?? null;
          if (exportSessionIds !== null) {
            assertStringArray(
              exportSessionIds,
              "sessionIds",
              SessionsChannel.GetSimpleExportRows,
              {
                maxLength: 5000,
                maxItemLength: 256,
              },
            );
          }
          return this.repository.getCardDropsForExport(game, exportSessionIds);
        } catch (error) {
          return handleValidationError(
            error,
            SessionsChannel.GetSimpleExportRows,
          );
        }
      },
    );

    ipcMain.handle(
      SessionsChannel.GetAllSessionIds,
      async (_event, game: unknown, league?: string, cardName?: string) => {
        try {
          assertGameType(game, SessionsChannel.GetAllSessionIds);
          assertOptionalString(
            league,
            "league",
            SessionsChannel.GetAllSessionIds,
            256,
          );
          assertOptionalString(
            cardName,
            "cardName",
            SessionsChannel.GetAllSessionIds,
            256,
          );
          const leagueFilter = league && league !== "all" ? league : undefined;
          const cardNameFilter = cardName?.trim() ? cardName.trim() : undefined;
          return this.repository.getAllSessionIds(
            game,
            leagueFilter,
            cardNameFilter,
          );
        } catch (error) {
          return handleValidationError(error, SessionsChannel.GetAllSessionIds);
        }
      },
    );

    ipcMain.handle(
      SessionsChannel.DeleteSessions,
      async (
        _event,
        game: unknown,
        sessionIds: unknown,
      ): Promise<DeleteSessionsResult> => {
        try {
          assertGameType(game, SessionsChannel.DeleteSessions);
          assertStringArray(
            sessionIds,
            "sessionIds",
            SessionsChannel.DeleteSessions,
            {
              maxLength: 5000,
              maxItemLength: 256,
            },
          );
          if (sessionIds.length === 0) {
            return {
              success: false,
              error:
                "Invalid input: sessionIds must contain at least one session ID",
            };
          }

          return await this.repository.deleteSessions(game, sessionIds);
        } catch (error) {
          try {
            return handleValidationError(error, SessionsChannel.DeleteSessions);
          } catch (repositoryError) {
            console.error("[SessionsService] Failed to delete sessions:", {
              error: repositoryError,
            });
            return {
              success: false,
              error: "Failed to delete sessions.",
            };
          }
        }
      },
    );
  }

  /**
   * Get all sessions for a game with pagination
   */
  private async getAllSessions(
    game: "poe1" | "poe2",
    page: number = 1,
    pageSize: number = 20,
    league?: string,
  ): Promise<SessionsPageDTO> {
    // Get total count
    const total = await this.repository.getSessionCount(game, league);
    const totalPages = Math.ceil(total / pageSize);
    const effectivePage = totalPages === 0 ? 1 : Math.min(page, totalPages);
    const offset = (effectivePage - 1) * pageSize;

    // Get paginated sessions
    const sessions = await this.repository.getSessionsPage(
      game,
      pageSize,
      offset,
      league,
    );

    return {
      sessions,
      total,
      page: effectivePage,
      pageSize,
      totalPages,
    };
  }

  /**
   * Get a specific session by ID with full details
   */
  public async getSessionById(
    sessionId: string,
  ): Promise<DetailedDivinationCardStats | null> {
    // Get session details
    const session = await this.repository.getSessionById(sessionId);
    if (!session) return null;

    // Get session cards
    const cards = await this.repository.getSessionCards(sessionId);

    // Load snapshot
    const priceSnapshot = session.snapshotId
      ? (await this.snapshotService.loadSnapshot(session.snapshotId)) ||
        undefined
      : undefined;

    // Build cards object
    const cardsObject: Record<string, any> = {};

    for (const card of cards) {
      const cardEntry: any = {
        count: card.count,
        hideIndefinitely: card.hideIndefinitely ?? false,
        processedIds: [],
      };

      // Add divination card metadata if available
      if (card.divinationCard) {
        cardEntry.divinationCard = {
          id: card.divinationCard.id,
          stackSize: card.divinationCard.stackSize,
          description: card.divinationCard.description,
          rewardHtml: cleanWikiMarkup(card.divinationCard.rewardHtml),
          artSrc: card.divinationCard.artSrc,
          flavourHtml: cleanWikiMarkup(card.divinationCard.flavourHtml),
          rarity: card.divinationCard.rarity,
        };
      }

      // Add prices if snapshot available
      if (priceSnapshot) {
        const priceData = priceSnapshot.cardPrices[card.cardName];

        cardEntry.price = priceData
          ? {
              chaosValue: priceData.chaosValue,
              divineValue: priceData.divineValue,
              totalValue: priceData.chaosValue * card.count,
              hidePrice: card.hidePrice,
            }
          : {
              chaosValue: 0,
              divineValue: 0,
              totalValue: 0,
              hidePrice: card.hidePrice,
            };
      }

      cardsObject[card.cardName] = cardEntry;
    }

    // Calculate totals
    let totalValue = 0;

    for (const cardData of Object.values(cardsObject)) {
      if (cardData.price && !cardData.price.hidePrice) {
        totalValue += cardData.price.totalValue;
      }
    }

    const deckCost =
      session.persistedTotals?.stackedDeckChaosCost ??
      session.stackedDeckPriceOverride ??
      priceSnapshot?.stackedDeckChaosCost ??
      0;
    const totalDeckCost = deckCost * session.totalCount;

    const totals = priceSnapshot
      ? {
          totalValue,
          netProfit: totalValue - totalDeckCost,
          chaosToDivineRatio: priceSnapshot.chaosToDivineRatio,
          stackedDeckChaosCost: deckCost,
          totalDeckCost,
        }
      : session.persistedTotals;

    // Convert cards object to array
    // Type assertion: SessionCardData omits `fromBoss` on divinationCard (not
    // available in the session query), but the renderer defaults it to `false`.
    const cardsArray = Object.entries(cardsObject).map(([cardName, entry]) => ({
      ...entry,
      name: cardName,
    })) as CardEntry[];

    // Compute human-readable duration
    const computeDuration = (): string => {
      if (!session.endedAt) return "Unknown (Corrupted)";

      const start = new Date(session.startedAt);
      const end = new Date(session.endedAt);
      const diff = end.getTime() - start.getTime();

      const hours = Math.floor(diff / 3600000);
      const minutes = Math.floor((diff % 3600000) / 60000);

      if (hours > 0) {
        return `${hours}h ${minutes}m`;
      }
      return `${minutes}m`;
    };

    return {
      id: session.id,
      game: session.game,
      totalCount: session.totalCount,
      cards: cardsArray,
      startedAt: session.startedAt,
      endedAt: session.endedAt,
      duration: computeDuration(),
      league: session.league,
      snapshotId: session.snapshotId,
      priceSnapshot,
      totals,
    };
  }

  /**
   * Get sparkline data with deck-cost adjustment applied.
   * Returns ready-to-render sparkline points for each session.
   */
  private async getSparklines(
    sessionIds: string[],
  ): Promise<Record<string, { x: number; profit: number }[]>> {
    if (sessionIds.length === 0) return {};

    // Get raw sparkline data (cumulative chaos value per bucket)
    const rawSparklines = await this.repository.getSparklineData(sessionIds);

    // Look up deck costs for these sessions
    const deckCosts = await this.repository.getDeckCosts(sessionIds);

    // Apply deck-cost adjustment: profit = cumChaos - cumDrops * deckCost
    const result: Record<string, { x: number; profit: number }[]> = {};
    for (const [sid, points] of Object.entries(rawSparklines)) {
      const deckCost = deckCosts.get(sid) ?? 0;
      if (deckCost > 0) {
        result[sid] = points.map((p) => ({
          x: p.x,
          profit: p.profit - p.x * deckCost,
        }));
      } else {
        result[sid] = points;
      }
    }

    return result;
  }

  /**
   * Search sessions by card name with pagination
   */
  private async searchSessionsByCard(
    game: "poe1" | "poe2",
    cardName: string,
    page: number = 1,
    pageSize: number = 20,
    league?: string,
    sortColumn?: "date" | "league" | "found" | "duration" | "decks",
    sortDirection?: "asc" | "desc",
  ): Promise<SessionsPageDTO> {
    // Get total count
    const total = await this.repository.getSessionCountByCard(
      game,
      cardName,
      league,
    );
    const totalPages = Math.ceil(total / pageSize);
    const effectivePage = totalPages === 0 ? 1 : Math.min(page, totalPages);
    const offset = (effectivePage - 1) * pageSize;

    // Get paginated sessions
    const sessions = await this.repository.searchSessionsByCard(
      game,
      cardName,
      pageSize,
      offset,
      league,
      sortColumn,
      sortDirection,
    );

    return {
      sessions,
      total,
      page: effectivePage,
      pageSize,
      totalPages,
    };
  }
}

export type { SessionSummaryDTO, SessionsPageDTO };
export { SessionsService };
