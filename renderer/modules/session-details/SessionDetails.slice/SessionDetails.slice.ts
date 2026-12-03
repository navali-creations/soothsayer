import type { StateCreator } from "zustand";

import type { BoundStore } from "~/renderer/store/store.types";
import type {
  AggregatedTimeline,
  CardPriceSnapshot,
  DetailedDivinationCardStats,
} from "~/types/data-stores";

import type { CardEntry } from "../SessionDetails.types";

export interface SessionDetailsSlice {
  sessionDetails: {
    // State
    session: DetailedDivinationCardStats | null;
    timeline: AggregatedTimeline | null;
    isLoading: boolean;
    error: string | null;
    isSavingCardVisibility: boolean;
    cardVisibilityError: string | null;

    // Actions
    loadSession: (sessionId: string) => Promise<void>;
    clearSession: () => void;
    toggleCardPriceVisibility: (cardName: string) => Promise<void>;
    toggleCardHiddenIndefinitely: (cardName: string) => Promise<void>;

    // Getters
    getSession: () => DetailedDivinationCardStats | null;
    getTimeline: () => AggregatedTimeline | null;
    getIsLoading: () => boolean;
    getError: () => string | null;
    getCardData: () => CardEntry[];
    getPriceData: () => {
      chaosToDivineRatio: number;
      cardPrices: Record<string, CardPriceSnapshot>;
    };
    getTotalProfit: () => number;
    getNetProfit: () => { netProfit: number; totalDeckCost: number };
    getDuration: () => string;
    getHasTimeline: () => boolean;
  };
}

export const createSessionDetailsSlice: StateCreator<
  BoundStore,
  [["zustand/devtools", never], ["zustand/immer", never]],
  [],
  SessionDetailsSlice
> = (set, get) => {
  let visibilitySaveVersion = 0;
  const saveCardVisibility = async (
    sessionId: string,
    save: () => Promise<{ success: boolean }>,
    onSettled: (saved: boolean) => void,
  ) => {
    if (get().sessionDetails.isSavingCardVisibility) return;
    const version = ++visibilitySaveVersion;
    const isCurrentRequest = () =>
      version === visibilitySaveVersion &&
      get().sessionDetails.session?.id === sessionId;
    set(({ sessionDetails }) => {
      sessionDetails.isSavingCardVisibility = true;
      sessionDetails.cardVisibilityError = null;
    });
    try {
      const result = await save();
      if (!result.success) throw new Error("Save failed");
      if (isCurrentRequest()) onSettled(true);
    } catch {
      if (isCurrentRequest()) {
        onSettled(false);
        set(({ sessionDetails }) => {
          sessionDetails.cardVisibilityError =
            "Unable to save card visibility. Please try again.";
        });
      }
    } finally {
      if (version === visibilitySaveVersion) {
        set(({ sessionDetails }) => {
          sessionDetails.isSavingCardVisibility = false;
        });
      }
    }
  };
  return {
    sessionDetails: {
      // Initial state
      session: null,
      timeline: null,
      isLoading: false,
      error: null,
      isSavingCardVisibility: false,
      cardVisibilityError: null,

      // Load session by ID
      loadSession: async (sessionId: string) => {
        visibilitySaveVersion += 1;
        set(({ sessionDetails }) => {
          sessionDetails.isSavingCardVisibility = false;
          sessionDetails.isLoading = true;
          sessionDetails.error = null;
          sessionDetails.cardVisibilityError = null;
        });

        try {
          const session = await window.electron.sessions.getById(sessionId);
          const timeline = await window.electron.session.getTimeline(sessionId);

          set(({ sessionDetails }) => {
            sessionDetails.session = session;
            sessionDetails.timeline = timeline;
            sessionDetails.isLoading = false;
          });
        } catch (error) {
          console.error("[SessionDetailSlice] Failed to load session:", error);
          set(({ sessionDetails }) => {
            sessionDetails.error = (error as Error).message;
            sessionDetails.isLoading = false;
          });
        }
      },

      // Clear session when navigating away
      clearSession: () => {
        visibilitySaveVersion += 1;
        set(({ sessionDetails }) => {
          sessionDetails.isSavingCardVisibility = false;
          sessionDetails.session = null;
          sessionDetails.timeline = null;
          sessionDetails.error = null;
          sessionDetails.cardVisibilityError = null;
        });
      },

      // Toggle card price visibility
      toggleCardPriceVisibility: async (cardName: string) => {
        const { sessionDetails } = get();
        const session = sessionDetails.session;

        if (!session?.id) return;

        const card = session.cards.find((c) => c.name === cardName);
        if (!card) return;

        const currentHidePrice = card.price?.hidePrice || false;
        let hiddenIndefinitely = card.hideIndefinitely;

        const sessionId = session.id;
        await saveCardVisibility(
          sessionId,
          () => {
            // The shared handler rejects overlapping saves before this update.
            set(({ sessionDetails }) => {
              const card = sessionDetails.session?.cards?.find(
                (entry) => entry.name === cardName,
              );
              if (card?.price) card.price.hidePrice = !currentHidePrice;
            });
            return window.electron.session
              .updateCardPriceVisibility(
                session.game,
                sessionId,
                cardName,
                !currentHidePrice,
              )
              .then((result) => {
                hiddenIndefinitely =
                  result.hideIndefinitely ?? hiddenIndefinitely;
                return result;
              });
          },
          (saved) =>
            set(({ sessionDetails }) => {
              const card = sessionDetails.session?.cards.find(
                (entry) => entry.name === cardName,
              );
              if (!card) return;
              if (saved) card.hideIndefinitely = hiddenIndefinitely;
              if (!saved && card.price) card.price.hidePrice = currentHidePrice;
            }),
        );
      },

      toggleCardHiddenIndefinitely: async (cardName) => {
        const blocked = get().currentSession.getHiddenCardEditBlockedReason();
        if (blocked) {
          set(({ sessionDetails }) => {
            sessionDetails.cardVisibilityError = blocked;
          });
          return;
        }
        const { sessionDetails } = get();
        const session = sessionDetails.session;
        if (!session?.id) return;
        const sessionId = session.id;
        const card = session.cards.find((entry) => entry.name === cardName);
        if (!card?.price?.hidePrice) return;
        const hidden = !card.hideIndefinitely;
        await saveCardVisibility(
          sessionId,
          () =>
            window.electron.session.setCardHiddenIndefinitely(
              session.game,
              cardName,
              hidden,
              sessionId,
            ),
          (saved) => {
            if (!saved) return;
            set(({ sessionDetails }) => {
              const card = sessionDetails.session?.cards.find(
                (entry) => entry.name === cardName,
              );
              if (card) card.hideIndefinitely = hidden;
            });
          },
        );
      },

      // Getters
      getSession: () => get().sessionDetails.session,
      getTimeline: () => get().sessionDetails.timeline,
      getIsLoading: () => get().sessionDetails.isLoading,
      getError: () => get().sessionDetails.error,

      getCardData: () => {
        const { session } = get().sessionDetails;
        if (!session?.cards) return [];

        return session.cards
          .map((entry) => {
            const chaosValue = entry.price?.chaosValue || 0;
            const totalValue = entry.price?.totalValue || 0;
            const hidePrice = entry.price?.hidePrice || false;

            return {
              name: entry.name,
              count: entry.count,
              ratio: (entry.count / session.totalCount) * 100,
              chaosValue,
              totalValue,
              hidePrice,
              hideIndefinitely: entry.hideIndefinitely ?? false,
              divinationCard: entry.divinationCard,
            };
          })
          .sort((a, b) => b.count - a.count);
      },

      getPriceData: () => {
        const { session } = get().sessionDetails;
        if (!session?.priceSnapshot) {
          return {
            chaosToDivineRatio: session?.totals?.chaosToDivineRatio ?? 0,
            cardPrices: {},
          };
        }
        return {
          chaosToDivineRatio: session.priceSnapshot.chaosToDivineRatio,
          cardPrices: session.priceSnapshot.cardPrices,
        };
      },

      getTotalProfit: () => {
        const { session } = get().sessionDetails;
        if (!session) return 0;
        if (!session.priceSnapshot && session.totals) {
          return session.totals.totalValue;
        }

        const cardData = get().sessionDetails.getCardData();
        return cardData.reduce((sum, card) => {
          if (card.hidePrice) return sum;
          return sum + card.totalValue;
        }, 0);
      },

      getNetProfit: () => {
        const { session } = get().sessionDetails;
        if (!session) {
          return {
            netProfit: 0,
            totalDeckCost: 0,
          };
        }
        if (!session.priceSnapshot && session.totals) {
          return {
            netProfit: session.totals.netProfit,
            totalDeckCost: session.totals.totalDeckCost,
          };
        }

        const totalProfit = get().sessionDetails.getTotalProfit();
        const deckCost =
          session.totals?.stackedDeckChaosCost ??
          session.priceSnapshot?.stackedDeckChaosCost ??
          0;
        const deckCount = session.totalCount;
        const cost = deckCost * deckCount;
        return {
          netProfit: totalProfit - cost,
          totalDeckCost: cost,
        };
      },

      getDuration: () => {
        const session = get().sessionDetails.session;
        return session?.duration ?? "—";
      },

      getHasTimeline: () => {
        const timeline = get().sessionDetails.timeline;
        return !!(timeline && timeline.buckets.length > 0);
      },
    },
  };
};
