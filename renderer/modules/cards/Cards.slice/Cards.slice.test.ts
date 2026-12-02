import { beforeEach, describe, expect, it, vi } from "vitest";

import type { DivinationCardsPageDTO } from "~/main/modules/divination-cards/DivinationCards.dto";
import type { ElectronMock } from "~/renderer/__test-setup__/electron-mock";
import { createTestStore } from "~/renderer/__test-setup__/test-store";

let store: ReturnType<typeof createTestStore>;
let electron: ElectronMock;
const page = (
  overrides: Partial<DivinationCardsPageDTO> = {},
): DivinationCardsPageDTO => ({
  cards: [],
  totalCards: 50,
  filteredCount: 40,
  currentPage: 1,
  totalPages: 2,
  ...overrides,
});
beforeEach(() => {
  store = createTestStore();
  electron = window.electron as unknown as ElectronMock;
  electron.divinationCards.getPage.mockResolvedValue(page());
});

describe("Cards prepared-page state", () => {
  it("loads a prepared page instead of fetching the full catalogue", async () => {
    await store.getState().cards.loadCards();
    expect(electron.divinationCards.getPage).toHaveBeenCalledWith(
      "poe1",
      expect.objectContaining({
        currentPage: 1,
        pageSize: 20,
        rarityFilter: "all",
      }),
    );
    expect(electron.divinationCards.getAll).not.toHaveBeenCalled();
    expect(store.getState().cards.page).toEqual(page());
    expect(store.getState().cards.isLoading).toBe(false);
  });
  it("coalesces duplicate in-flight requests and refreshes on a later visit", async () => {
    let finish!: (value: DivinationCardsPageDTO) => void;
    electron.divinationCards.getPage.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const first = store.getState().cards.loadCards();
    const second = store.getState().cards.loadCards();
    expect(store.getState().cards.isLoading).toBe(true);
    expect(electron.divinationCards.getPage).toHaveBeenCalledTimes(1);
    finish(page());
    await Promise.all([first, second]);
    await store.getState().cards.loadCards();
    expect(electron.divinationCards.getPage).toHaveBeenCalledTimes(2);
  });
  it("accepts the clamped page when refreshed hidden rules shrink the result", async () => {
    store.setState((s) => {
      s.cards.hiddenOnly = true;
      s.cards.currentPage = 3;
    });
    electron.divinationCards.getPage.mockResolvedValue(
      page({ currentPage: 2 }),
    );
    await store.getState().cards.loadCards();
    expect(store.getState().cards.currentPage).toBe(2);
    expect(store.getState().cards.page.totalPages).toBe(2);
  });
  it("handles an IPC failure without corrupting the last prepared page", async () => {
    await store.getState().cards.loadCards();
    electron.divinationCards.getPage.mockRejectedValue(
      new Error("private database details"),
    );
    await store.getState().cards.loadCards();
    expect(store.getState().cards.page).toEqual(page());
    expect(store.getState().cards.error).toBe(
      "Unable to load cards. Please try again.",
    );
    expect(store.getState().cards.isLoading).toBe(false);
  });
  it.each([false, true])(
    "ignores stale metadata responses, including failures: %s",
    async (rejectOld) => {
      let finish!: (value: DivinationCardsPageDTO) => void;
      let fail!: (error: Error) => void;
      electron.divinationCards.getPage.mockReturnValueOnce(
        new Promise((resolve, reject) => {
          finish = resolve;
          fail = reject;
        }),
      );
      const old = store.getState().cards.loadCards();
      store.setState((s) => {
        s.settings.selectedGame = "poe2";
      });
      electron.divinationCards.getPage.mockResolvedValue(
        page({ totalCards: 2 }),
      );
      await store.getState().cards.loadCards();
      if (rejectOld) fail(new Error("old error"));
      else finish(page({ totalCards: 99 }));
      await old;
      expect(store.getState().cards.page.totalCards).toBe(2);
      expect(store.getState().cards.error).toBeNull();
    },
  );
  it("ignores an earlier query when filters change within the same game", async () => {
    let finish!: (value: DivinationCardsPageDTO) => void;
    electron.divinationCards.getPage.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const old = store.getState().cards.loadCards();
    store.getState().cards.setBossOnly(true);
    await store.getState().cards.loadCards();
    finish(page({ totalCards: 999 }));
    await old;
    expect(store.getState().cards.page.totalCards).toBe(50);
  });
  it.each([
    ["setSearchQuery", "doctor", "searchQuery"],
    ["setRarityFilter", 2, "rarityFilter"],
    ["setBossOnly", true, "bossOnly"],
    ["setDisabledOnly", true, "disabledOnly"],
    ["setHiddenOnly", true, "hiddenOnly"],
    ["setCurrentPage", 3, "currentPage"],
  ])("%s sends the updated query to main", async (action, value, field) => {
    const invoke = (
      store.getState().cards as unknown as Record<
        string,
        (value: unknown) => void
      >
    )[action as string] as (value: unknown) => void;
    invoke(value);
    await store.getState().cards.loadCards();
    expect(electron.divinationCards.getPage).toHaveBeenLastCalledWith(
      "poe1",
      expect.objectContaining({ [field]: value }),
    );
  });
});

describe("Hidden-card transfers", () => {
  it.each([
    {
      action: "export",
      count: 1,
      skipped: 0,
      message: "Exported 1 hidden card.",
    },
    {
      action: "export",
      count: 2,
      skipped: 0,
      message: "Exported 2 hidden cards.",
    },
    { action: "import", count: 1, skipped: 0, message: "Added 1 hidden card." },
    {
      action: "import",
      count: 2,
      skipped: 1,
      message: "Added 2 hidden cards. Skipped 1 unknown card.",
    },
  ] as const)(
    "reports $message",
    async ({ action, count, skipped, message }) => {
      const api =
        action === "export"
          ? electron.session.exportCardFilterConfig
          : electron.session.importCardFilterConfig;
      api.mockResolvedValue({ success: true, count, skipped });
      await store.getState().cards.transferFilterConfig(action);
      expect(store.getState().cards.filterConfigMessage).toBe(message);
      expect(store.getState().cards.filterConfigError).toBeNull();
      expect(store.getState().cards.isTransferringConfig).toBe(false);
    },
  );

  it.each(["export", "import"] as const)(
    "provides a fallback when a failed %s has no error message",
    async (action) => {
      const api =
        action === "export"
          ? electron.session.exportCardFilterConfig
          : electron.session.importCardFilterConfig;
      api.mockResolvedValue({ success: false });
      await store.getState().cards.transferFilterConfig(action);
      expect(store.getState().cards.filterConfigError).toBe(
        `Unable to ${action} config`,
      );
      expect(store.getState().cards.filterConfigMessage).toBeNull();
      expect(electron.divinationCards.getPage).not.toHaveBeenCalled();
      expect(store.getState().cards.isTransferringConfig).toBe(false);
    },
  );

  it("does not announce an import in a different game after its page refresh finishes", async () => {
    const loading = Promise.withResolvers<DivinationCardsPageDTO>();
    electron.session.importCardFilterConfig.mockResolvedValue({
      success: true,
      count: 1,
      skipped: 0,
    });
    electron.divinationCards.getPage.mockReturnValueOnce(loading.promise);
    const transfer = store.getState().cards.transferFilterConfig("import");
    await vi.waitFor(() =>
      expect(electron.divinationCards.getPage).toHaveBeenCalledOnce(),
    );
    store.setState((s) => {
      s.settings.selectedGame = "poe2";
    });
    loading.resolve(page());
    await transfer;
    expect(store.getState().cards.filterConfigMessage).toBeNull();
    expect(store.getState().cards.filterConfigError).toBeNull();
    expect(store.getState().cards.isTransferringConfig).toBe(false);
  });

  it("ignores a transfer failure after switching games and releases the transfer lock", async () => {
    const pending = Promise.withResolvers<never>();
    electron.session.exportCardFilterConfig.mockReturnValueOnce(
      pending.promise,
    );
    const transfer = store.getState().cards.transferFilterConfig("export");
    store.setState((s) => {
      s.settings.selectedGame = "poe2";
    });
    pending.reject(new Error("private path"));
    await transfer;
    expect(store.getState().cards.filterConfigError).toBeNull();
    expect(store.getState().cards.filterConfigMessage).toBeNull();
    expect(store.getState().cards.isTransferringConfig).toBe(false);
  });
  it("disallows import during an active session, but still allows export", async () => {
    store.setState((s) => {
      s.currentSession.poe1SessionInfo = {
        league: "Standard",
        startedAt: "now",
      };
    });
    expect(store.getState().cards.getCanImportConfig()).toBe(false);
    await store.getState().cards.transferFilterConfig("import");
    expect(electron.session.importCardFilterConfig).not.toHaveBeenCalled();
    expect(store.getState().cards.filterConfigError).toContain(
      "Finish the current session",
    );
    await store.getState().cards.transferFilterConfig("export");
    expect(electron.session.exportCardFilterConfig).toHaveBeenCalledWith(
      "poe1",
    );
  });
  it("disallows import while session state is loading", () => {
    store.setState((s) => {
      s.currentSession.isLoading = true;
    });
    expect(store.getState().cards.getCanImportConfig()).toBe(false);
  });
  it("refreshes the first prepared page after importing", async () => {
    store.setState((s) => {
      s.cards.currentPage = 3;
    });
    electron.session.importCardFilterConfig.mockResolvedValue({
      success: true,
      count: 1,
      skipped: 2,
    });
    await store.getState().cards.transferFilterConfig("import");
    expect(electron.divinationCards.getPage).toHaveBeenCalledWith(
      "poe1",
      expect.objectContaining({ currentPage: 1 }),
    );
    expect(store.getState().cards.filterConfigMessage).toBe(
      "Added 1 hidden card. Skipped 2 unknown cards.",
    );
    expect(store.getState().cards.isTransferringConfig).toBe(false);
  });
  it("cancels without refreshing or changing the page", async () => {
    electron.session.importCardFilterConfig.mockResolvedValue({
      success: false,
      canceled: true,
    });
    await store.getState().cards.transferFilterConfig("import");
    expect(electron.divinationCards.getPage).not.toHaveBeenCalled();
    expect(store.getState().cards.filterConfigError).toBeNull();
  });
  it("replaces a pending pre-import page and ignores its stale hidden flags", async () => {
    const oldPage = Promise.withResolvers<DivinationCardsPageDTO>();
    electron.divinationCards.getPage.mockReturnValueOnce(oldPage.promise);
    const loading = store.getState().cards.loadCards();
    electron.session.importCardFilterConfig.mockResolvedValue({
      success: true,
      count: 1,
      skipped: 0,
    });
    electron.divinationCards.getPage.mockResolvedValue(
      page({ filteredCount: 1 }),
    );
    await store.getState().cards.transferFilterConfig("import");
    expect(electron.divinationCards.getPage).toHaveBeenCalledTimes(2);
    oldPage.resolve(page({ filteredCount: 0 }));
    await loading;
    expect(store.getState().cards.page.filteredCount).toBe(1);
  });
  it("shows a safe failure and releases the transfer lock", async () => {
    electron.session.exportCardFilterConfig.mockRejectedValue(
      new Error("private path"),
    );
    await store.getState().cards.transferFilterConfig("export");
    expect(store.getState().cards.filterConfigError).toBe(
      "Unable to export hidden-card config",
    );
    expect(store.getState().cards.isTransferringConfig).toBe(false);
  });
  it("reports a rejected import without changing the displayed page", async () => {
    electron.session.importCardFilterConfig.mockResolvedValue({
      success: false,
      error: "Different game",
    });
    await store.getState().cards.transferFilterConfig("import");
    expect(store.getState().cards.filterConfigError).toBe("Different game");
    expect(electron.divinationCards.getPage).not.toHaveBeenCalled();
  });
  it("prevents overlapping transfers and ignores completion in another game", async () => {
    let finish!: (value: {
      success: true;
      count: number;
      skipped: number;
    }) => void;
    electron.session.exportCardFilterConfig.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const pending = store.getState().cards.transferFilterConfig("export");
    await store.getState().cards.transferFilterConfig("import");
    expect(electron.session.importCardFilterConfig).not.toHaveBeenCalled();
    store.setState((s) => {
      s.settings.selectedGame = "poe2";
    });
    finish({ success: true, count: 3, skipped: 0 });
    await pending;
    expect(store.getState().cards.filterConfigMessage).toBeNull();
    expect(store.getState().cards.isTransferringConfig).toBe(false);
  });
});
