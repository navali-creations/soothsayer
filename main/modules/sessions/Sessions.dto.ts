/**
 * Data Transfer Objects for Sessions module
 */

import type { GameType, SessionTotals } from "../../../types/data-stores";

export interface SessionSummaryDTO {
  sessionId: string;
  game: string;
  league: string;
  startedAt: string;
  endedAt: string;
  durationMinutes: number;
  totalDecksOpened: number;
  totalValue: number;
  netProfit: number | null;
  chaosToDivineRatio: number;
  stackedDeckChaosCost: number;
  isActive: boolean;
  /** Number of this specific card found in the session (only set by searchByCard) */
  cardCount?: number;
}

export interface SessionsPageDTO {
  sessions: SessionSummaryDTO[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface SessionDetailsDTO {
  id: string;
  game: GameType;
  leagueId: string;
  league: string;
  snapshotId: string | null;
  startedAt: string;
  endedAt: string | null;
  totalCount: number;
  isActive: boolean;
  persistedTotals?: SessionTotals;
  stackedDeckPriceOverride?: number | null;
}

export interface SessionCardDetailsDTO {
  cardName: string;
  count: number;
  hidePrice: boolean;
  hideIndefinitely?: boolean;
  divinationCard?: {
    id: string;
    stackSize?: number | null;
    description?: string | null;
    rewardHtml?: string | null;
    artSrc?: string | null;
    flavourHtml?: string | null;
    rarity?: number;
  };
}

export interface SessionHighlightDTO {
  sessionId: string;
  date: string;
  league: string;
}

export interface MostProfitableSessionDTO extends SessionHighlightDTO {
  profit: number;
  chaosPerDivine: number;
  totalDecksOpened: number;
}

export interface LongestSessionDTO extends SessionHighlightDTO {
  durationMinutes: number;
  totalDecksOpened: number;
}

export interface MostDecksOpenedDTO extends SessionHighlightDTO {
  totalDecksOpened: number;
  durationMinutes: number | null;
}

interface SessionProfitHighlightDTO extends SessionHighlightDTO {
  totalDecksOpened: number;
  profit: number;
  chaosPerDivine: number;
}

export type BiggestLetdownSessionDTO = SessionProfitHighlightDTO;
export type LuckyBreakSessionDTO = SessionProfitHighlightDTO;

export interface TotalNetProfitDTO {
  totalProfit: number;
  avgChaosPerDivine: number;
  avgDeckCost: number;
}

export interface SessionAveragesDTO {
  avgProfit: number;
  avgDecksOpened: number;
  avgDurationMinutes: number;
  avgChaosPerDivine: number;
  sessionCount: number;
}

export interface TotalTimeSpentDTO {
  totalMinutes: number;
}

export interface WinRateDTO {
  profitableSessions: number;
  totalSessions: number;
  winRate: number;
}

/** Lightweight per-session data point for the Statistics page charts. */
export interface SessionChartDataPointDTO {
  sessionIndex: number;
  sessionDate: string;
  league: string;
  durationMinutes: number;
  totalDecksOpened: number;
  exchangeNetProfit: number;
  chaosPerDivine: number;
}

/** Lightweight sparkline point for session cards. */
export interface SparklinePointDTO {
  x: number;
  profit: number;
}

export interface CardPoolBreakdownDTO {
  total: number;
  bossOnly: number;
  disabled: number;
  droppable: number;
}
