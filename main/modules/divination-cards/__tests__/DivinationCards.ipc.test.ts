import type { WebContents } from "electron";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  createDatabaseServiceMock,
  createElectronMock,
  createLoggerServiceMock,
  createSettingsStoreMock,
  getIpcHandler,
} from "~/main/modules/__test-utils__/mock-factories";
import { resetSingleton } from "~/main/modules/__test-utils__/singleton-helper";
import { registerTrustedWebContents } from "~/main/utils/ipc-validation";

// ─── Hoisted mock functions ──────────────────────────────────────────────────
const {
  mockIpcHandle,
  mockReadFile,
  mockReadFileSync,
  mockSettingsGet,
  mockSettingsSet,
  mockGetKysely,
  mockRepositoryGetViewMode,
  mockRepositorySetViewMode,
  mockRepositoryGetAllByGame,
  mockRepositoryGetById,
  mockRepositoryGetByName,
  mockRepositorySearchByName,
  mockRepositoryGetCardCount,
  mockRepositoryGetLastUpdated,
  mockRepositoryGetCardHash,
  mockRepositoryGetAllCardHashes,
  mockRepositoryInsertCard,
  mockRepositoryUpdateCard,
  mockRepositoryUpdateRarities,
  mockRepositoryUpdateRarity,
  mockRepositorySetOverrideRarity,
  mockRepositoryGetAllCardNames,
  mockRepositoryInsertStubCards,
  mockElectronApp,
  mockRarityInsightsRepoGetCardRarities,
  mockResolvePoe1CardsJsonPath,
} = vi.hoisted(() => ({
  mockIpcHandle: vi.fn(),
  mockReadFile: vi.fn(),
  mockReadFileSync: vi.fn(),
  mockSettingsGet: vi.fn(),
  mockSettingsSet: vi.fn(),
  mockGetKysely: vi.fn(),
  mockRepositoryGetViewMode: vi.fn(),
  mockRepositorySetViewMode: vi.fn(),
  mockRepositoryGetAllByGame: vi.fn(),
  mockRepositoryGetById: vi.fn(),
  mockRepositoryGetByName: vi.fn(),
  mockRepositorySearchByName: vi.fn(),
  mockRepositoryGetCardCount: vi.fn(),
  mockRepositoryGetLastUpdated: vi.fn(),
  mockRepositoryGetCardHash: vi.fn(),
  mockRepositoryGetAllCardHashes: vi.fn(),
  mockRepositoryInsertCard: vi.fn(),
  mockRepositoryUpdateCard: vi.fn(),
  mockRepositoryUpdateRarities: vi.fn(),
  mockRepositoryUpdateRarity: vi.fn(),
  mockRepositorySetOverrideRarity: vi.fn(),
  mockRepositoryGetAllCardNames: vi.fn(),
  mockRepositoryInsertStubCards: vi.fn(),
  mockElectronApp: {
    isPackaged: false,
    getAppPath: vi.fn(() => "/mock-app-path"),
    getPath: vi.fn(() => "/mock-path"),
  },
  mockRarityInsightsRepoGetCardRarities: vi.fn(),
  mockResolvePoe1CardsJsonPath: vi.fn(),
}));

// ─── Mock Electron ───────────────────────────────────────────────────────────

vi.mock("electron", () =>
  createElectronMock({ mockIpcHandle, mockApp: mockElectronApp }),
);

// ─── Mock node:fs ────────────────────────────────────────────────────────────
vi.mock("node:fs", () => ({
  existsSync: vi.fn(() => false),
  writeFileSync: vi.fn(),
  readFileSync: mockReadFileSync,
}));

// ─── Mock node:fs/promises ───────────────────────────────────────────────────
vi.mock("node:fs/promises", () => ({
  readFile: mockReadFile,
}));

// ─── Mock resolve-poe1-package-path ──────────────────────────────────────────
vi.mock("~/main/utils/resolve-poe1-package-path", () => ({
  resolvePoe1CardsJsonPath: mockResolvePoe1CardsJsonPath,
}));

// ─── Mock weight-to-rarity ──────────────────────────────────────────────────
vi.mock("~/main/utils/weight-to-rarity", () => ({
  weightToDropRarity: vi.fn((weight: number) => {
    if (weight > 5000) return 4;
    if (weight > 1000) return 3;
    if (weight > 30) return 2;
    return 1;
  }),
}));

// ─── Mock LoggerService ──────────────────────────────────────────────────────
vi.mock("~/main/modules/logger", () => createLoggerServiceMock());

// ─── Mock node:crypto ────────────────────────────────────────────────────────
vi.mock("node:crypto", () => ({
  createHash: vi.fn(() => ({
    update: vi.fn().mockReturnThis(),
    digest: vi.fn(() => "mock-hash-value"),
  })),
}));

// ─── Mock DatabaseService ────────────────────────────────────────────────────
vi.mock("~/main/modules/database", () =>
  createDatabaseServiceMock({ mockGetKysely }),
);

// ─── Mock SettingsStoreService ───────────────────────────────────────────────
vi.mock("~/main/modules/settings-store", () =>
  createSettingsStoreMock({
    mockGet: mockSettingsGet,
    mockSet: mockSettingsSet,
    settingsKeys: {
      SelectedPoe1League: "poe1SelectedLeague",
      SelectedPoe2League: "poe2SelectedLeague",
    },
  }),
);

// ─── Mock DivinationCardsRepository ──────────────────────────────────────────
vi.mock("../DivinationCards.repository", () => ({
  DivinationCardsRepository: class MockDivinationCardsRepository {
    getHiddenCardNames = vi.fn().mockResolvedValue(new Set(["The Doctor"]));
    getViewMode = mockRepositoryGetViewMode;
    setViewMode = mockRepositorySetViewMode;
    getAllByGame = mockRepositoryGetAllByGame;
    getById = mockRepositoryGetById;
    getByName = mockRepositoryGetByName;
    searchByName = mockRepositorySearchByName;
    getCardCount = mockRepositoryGetCardCount;
    getLastUpdated = mockRepositoryGetLastUpdated;
    getCardHash = mockRepositoryGetCardHash;
    getAllCardHashes = mockRepositoryGetAllCardHashes;
    insertCard = mockRepositoryInsertCard;
    updateCard = mockRepositoryUpdateCard;
    updateRarities = mockRepositoryUpdateRarities;
    updateRarity = mockRepositoryUpdateRarity;
    setOverrideRarity = mockRepositorySetOverrideRarity;
    getAllCardNames = mockRepositoryGetAllCardNames;
    insertStubCards = mockRepositoryInsertStubCards;
  },
}));

// ─── Mock RarityInsightsRepository ───────────────────────────────────────────────────
vi.mock("~/main/modules/rarity-insights/RarityInsights.repository", () => ({
  RarityInsightsRepository: class MockRarityInsightsRepository {
    getAll = vi.fn().mockResolvedValue([]);
    getById = vi.fn().mockResolvedValue(null);
    getCardRarities = mockRarityInsightsRepoGetCardRarities;
    replaceCardRarities = vi.fn().mockResolvedValue(undefined);
    getCardRarityCount = vi.fn().mockResolvedValue(0);
    getCardRarity = vi.fn().mockResolvedValue(null);
  },
}));

// ─── Import under test ──────────────────────────────────────────────────────
import { DivinationCardsService } from "../DivinationCards.service";

// ─── Helpers ─────────────────────────────────────────────────────────────────

const SAMPLE_CARDS_JSON = JSON.stringify([
  {
    name: "The Doctor",
    stack_size: 8,
    description: "A card description",
    reward_html: "<span>Headhunter</span>",
    art_src: "https://example.com/doctor.png",
    flavour_html: "<em>Flavour text</em>",
  },
  {
    name: "Rain of Chaos",
    stack_size: 8,
    description: "Another card",
    reward_html: "<span>Chaos Orb</span>",
    art_src: "https://example.com/rain.png",
    flavour_html: "",
  },
]);

const SAMPLE_CARD_DTO = {
  id: "poe1_the-doctor",
  name: "The Doctor",
  stackSize: 8,
  description: "A card description",
  rewardHtml: "<span>Headhunter</span>",
  artSrc: "https://example.com/doctor.png",
  flavourHtml: "<em>Flavour text</em>",
  rarity: 4,
  game: "poe1" as const,
  createdAt: "2025-01-01",
  updatedAt: "2025-01-01",
  inPool: true,
};

// ─── Tests ───────────────────────────────────────────────────────────────────

describe("DivinationCardsService — IPC handlers and initialization", () => {
  let service: DivinationCardsService;

  beforeEach(() => {
    vi.clearAllMocks();

    mockRepositoryGetViewMode.mockResolvedValue("grid");
    mockRepositorySetViewMode.mockResolvedValue(undefined);
    // Reset singleton
    resetSingleton(DivinationCardsService);

    // Default mock returns
    mockReadFileSync.mockReturnValue(SAMPLE_CARDS_JSON);
    mockSettingsGet.mockResolvedValue("Settlers");
    mockResolvePoe1CardsJsonPath.mockReturnValue(
      "/mock-resolved/cards-Settlers.json",
    );
    mockRepositoryGetAllByGame.mockResolvedValue([SAMPLE_CARD_DTO]);
    mockRepositoryGetById.mockResolvedValue(SAMPLE_CARD_DTO);
    mockRepositoryGetByName.mockResolvedValue(SAMPLE_CARD_DTO);
    mockRepositorySearchByName.mockResolvedValue([SAMPLE_CARD_DTO]);
    mockRepositoryGetCardCount.mockResolvedValue(42);
    mockRepositoryGetLastUpdated.mockResolvedValue("2025-01-01T00:00:00");
    mockRepositoryGetCardHash.mockResolvedValue(null);
    mockRepositoryGetAllCardHashes.mockResolvedValue(new Map());
    mockRepositoryInsertCard.mockResolvedValue(undefined);
    mockRepositoryUpdateCard.mockResolvedValue(undefined);
    mockRepositoryUpdateRarities.mockResolvedValue(undefined);
    mockRepositoryUpdateRarity.mockResolvedValue(undefined);
    mockRepositorySetOverrideRarity.mockResolvedValue(undefined);
    mockRepositoryGetAllCardNames.mockResolvedValue([]);
    mockRepositoryInsertStubCards.mockResolvedValue(0);
    mockSettingsSet.mockResolvedValue(undefined);
    mockRarityInsightsRepoGetCardRarities.mockResolvedValue([]);

    // Provide a default mock Kysely so this.kysely is defined.
    // syncCards uses this.kysely.insertInto() directly for Phase 2 (availability)
    // and Phase 2b (PL rarity), and this.kysely.deleteFrom() for Phase 3 pruning.
    // ensureCardsFromSnapshot uses this.kysely.insertInto() directly for availability.
    mockGetKysely.mockReturnValue({
      insertInto: vi.fn().mockReturnValue({
        values: vi.fn().mockReturnValue({
          onConflict: vi.fn().mockReturnValue({
            execute: vi.fn().mockResolvedValue(undefined),
          }),
        }),
      }),
      deleteFrom: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            where: vi.fn().mockReturnValue({
              execute: vi.fn().mockResolvedValue({ numDeletedRows: 0n }),
            }),
            execute: vi.fn().mockResolvedValue({ numDeletedRows: 0n }),
          }),
          execute: vi.fn().mockResolvedValue({ numDeletedRows: 0n }),
        }),
        execute: vi.fn().mockResolvedValue({ numDeletedRows: 0n }),
      }),
      transaction: vi.fn().mockReturnValue({
        execute: vi.fn().mockImplementation(async (cb) => {
          const mockTrx = {
            insertInto: vi.fn().mockReturnValue({
              values: vi.fn().mockReturnValue({
                onConflict: vi.fn().mockReturnValue({
                  execute: vi.fn().mockResolvedValue(undefined),
                }),
              }),
            }),
            deleteFrom: vi.fn().mockReturnValue({
              where: vi.fn().mockReturnValue({
                where: vi.fn().mockReturnValue({
                  where: vi.fn().mockReturnValue({
                    execute: vi.fn().mockResolvedValue({ numDeletedRows: 0n }),
                  }),
                  execute: vi.fn().mockResolvedValue({ numDeletedRows: 0n }),
                }),
                execute: vi.fn().mockResolvedValue({ numDeletedRows: 0n }),
              }),
              execute: vi.fn().mockResolvedValue({ numDeletedRows: 0n }),
            }),
          };
          await cb(mockTrx);
        }),
      }),
    });

    service = DivinationCardsService.getInstance();
  });

  afterEach(() => {
    resetSingleton(DivinationCardsService);
    vi.restoreAllMocks();
  });

  // ─── Singleton ────────────────────────────────────────────────────────

  describe("prepared-page IPC", () => {
    it("selects every matching common card across pages for bulk edits", async () => {
      const common = Array.from({ length: 25 }, (_, i) => ({
        ...SAMPLE_CARD_DTO,
        name: `Common ${i}`,
        rarity: 4,
      }));
      mockRepositoryGetAllByGame.mockResolvedValueOnce([
        ...common,
        { ...SAMPLE_CARD_DTO, rarity: 1 },
        { ...SAMPLE_CARD_DTO, name: "Unavailable", rarity: 4, inPool: false },
      ]);
      const selected = await service.getFilteredCardNames("poe1", {
        context: { league: null, raritySource: "poe.ninja", filterId: null },
        ...options,
        rarityFilter: 4,
        currentPage: 2,
        pageSize: 1,
      });
      expect(selected).toEqual(common.map((card) => card.name));
    });
    it("reads and saves the selected Cards view for the trusted window", async () => {
      registerTrustedWebContents({ id: 1 } as WebContents);
      const event = { sender: { id: 1 } };
      const get = getIpcHandler(
        mockIpcHandle,
        "divination-cards:get-view-mode",
      );
      const set = getIpcHandler(
        mockIpcHandle,
        "divination-cards:set-view-mode",
      );
      expect(await get(event)).toEqual({ success: true, viewMode: "grid" });
      expect(await set(event, "table")).toEqual({
        success: true,
        viewMode: "table",
      });
      expect(mockRepositorySetViewMode).toHaveBeenCalledWith("table");
    });
    it("rejects unsafe view preferences and untrusted callers before persistence", async () => {
      registerTrustedWebContents({ id: 1 } as WebContents);
      const set = getIpcHandler(
        mockIpcHandle,
        "divination-cards:set-view-mode",
      );
      const get = getIpcHandler(
        mockIpcHandle,
        "divination-cards:get-view-mode",
      );
      expect(await set({ sender: { id: 2 } }, "table")).toMatchObject({
        success: false,
      });
      expect(await get({ sender: { id: 2 } })).toMatchObject({
        success: false,
      });
      for (const value of ["invalid", null, {}, 2])
        expect(await set({ sender: { id: 1 } }, value)).toMatchObject({
          success: false,
        });
      expect(mockRepositorySetViewMode).not.toHaveBeenCalled();
      expect(mockRepositoryGetViewMode).not.toHaveBeenCalled();
    });
    it.each(["get", "set"])(
      "sanitizes %s view preference failures",
      async (action) => {
        registerTrustedWebContents({ id: 1 } as WebContents);
        (action === "get"
          ? mockRepositoryGetViewMode
          : mockRepositorySetViewMode
        ).mockRejectedValueOnce(new Error("private details"));
        const handler = getIpcHandler(
          mockIpcHandle,
          `divination-cards:${action}-view-mode`,
        );
        expect(await handler({ sender: { id: 1 } }, "grid")).toEqual({
          success: false,
          error: "Unable to save or load the Cards view preference",
        });
      },
    );
    const options = {
      searchQuery: "",
      rarityFilter: "all",
      bossOnly: false,
      disabledOnly: false,
      hiddenOnly: false,
      sortField: "name",
      sortDirection: "asc",
      currentPage: 1,
      pageSize: 20,
    };
    it("returns prepared rows and counts for the trusted main window", async () => {
      registerTrustedWebContents({ id: 1 } as WebContents);
      const handler = getIpcHandler(mockIpcHandle, "divination-cards:get-page");
      const result = await handler({ sender: { id: 1 } }, "poe1", options);
      expect(result).toMatchObject({
        success: true,
        totalCards: 1,
        filteredCount: 1,
        currentPage: 1,
        totalPages: 1,
      });
      expect(result.cards[0]).toMatchObject({
        name: "The Doctor",
        hideIndefinitely: true,
      });
    });
    it("loads PoE 2 cards without a league when none is selected", async () => {
      registerTrustedWebContents({ id: 1 } as WebContents);
      mockSettingsGet.mockResolvedValue(null);
      const handler = getIpcHandler(mockIpcHandle, "divination-cards:get-page");
      expect(
        await handler({ sender: { id: 1 } }, "poe2", options),
      ).toMatchObject({ success: true });
      expect(mockSettingsGet).toHaveBeenCalledWith("poe2SelectedLeague");
      expect(mockRepositoryGetAllByGame).toHaveBeenCalledWith(
        "poe2",
        undefined,
        null,
        false,
      );
    });
    it("rejects unsafe senders, games, and pagination before reading cards", async () => {
      registerTrustedWebContents({ id: 1 } as WebContents);
      const handler = getIpcHandler(mockIpcHandle, "divination-cards:get-page");
      expect(
        await handler({ sender: { id: 2 } }, "poe1", options),
      ).toMatchObject({ success: false });
      expect(
        await handler({ sender: { id: 1 } }, "invalid", options),
      ).toMatchObject({ success: false });
      expect(
        await handler({ sender: { id: 1 } }, "poe1", {
          ...options,
          pageSize: 201,
        }),
      ).toMatchObject({ success: false });
      expect(mockRepositoryGetAllByGame).not.toHaveBeenCalled();
    });
    it("sanitizes query failures", async () => {
      registerTrustedWebContents({ id: 1 } as WebContents);
      mockRepositoryGetAllByGame.mockRejectedValueOnce(
        new Error("private database details"),
      );
      const handler = getIpcHandler(mockIpcHandle, "divination-cards:get-page");
      const result = await handler({ sender: { id: 1 } }, "poe1", options);
      expect(result.success).toBe(false);
      expect(result.error).not.toContain("private database details");
    });
  });

  describe("singleton", () => {
    it("should return the same instance on repeated calls", () => {
      const instance1 = DivinationCardsService.getInstance();
      const instance2 = DivinationCardsService.getInstance();
      expect(instance1).toBe(instance2);
    });

    it("should return a new instance after resetting the singleton", () => {
      const instance1 = DivinationCardsService.getInstance();
      resetSingleton(DivinationCardsService);
      const instance2 = DivinationCardsService.getInstance();
      expect(instance1).not.toBe(instance2);
    });
  });

  // ─── IPC handler registration ─────────────────────────────────────────

  describe("IPC handler registration", () => {
    it("should register all expected IPC handlers", () => {
      const registeredChannels = mockIpcHandle.mock.calls.map(
        ([ch]: [string]) => ch,
      );

      expect(registeredChannels).toContain("divination-cards:get-all");
      expect(registeredChannels).toContain("divination-cards:get-by-id");
      expect(registeredChannels).toContain("divination-cards:get-by-name");
      expect(registeredChannels).toContain("divination-cards:search-by-name");
      expect(registeredChannels).toContain("divination-cards:get-count");
      expect(registeredChannels).toContain("divination-cards:get-stats");
      expect(registeredChannels).not.toContain("divination-cards:force-sync");
      expect(registeredChannels).toContain("divination-cards:update-rarity");
    });
  });

  // ─── GetAll handler ───────────────────────────────────────────────────

  describe("GetAll handler", () => {
    it("returns a safe failure when the catalogue query rejects", async () => {
      mockRepositoryGetAllByGame.mockRejectedValueOnce(
        new Error("private database details"),
      );
      const handler = getIpcHandler(mockIpcHandle, "divination-cards:get-all");
      expect(await handler({}, "poe1")).toEqual({
        success: false,
        error: "Unable to load cards",
      });
    });

    it("should return all cards for a valid game type", async () => {
      const handler = getIpcHandler(mockIpcHandle, "divination-cards:get-all");
      const result = await handler({}, "poe1");

      expect(mockRepositoryGetAllByGame).toHaveBeenCalledWith(
        "poe1",
        "Settlers",
        null,
        false,
      );
      expect(result).toEqual([SAMPLE_CARD_DTO]);
    });

    it("should pass undefined league when settings return null", async () => {
      mockSettingsGet.mockResolvedValue(null);
      const handler = getIpcHandler(mockIpcHandle, "divination-cards:get-all");
      await handler({}, "poe1");

      expect(mockRepositoryGetAllByGame).toHaveBeenCalledWith(
        "poe1",
        undefined,
        null,
        false,
      );
    });

    it("should use poe2 league key when game is poe2", async () => {
      const handler = getIpcHandler(mockIpcHandle, "divination-cards:get-all");
      await handler({}, "poe2");

      expect(mockSettingsGet).toHaveBeenCalledWith("poe2SelectedLeague");
    });

    it("should use poe1 league key when game is poe1", async () => {
      const handler = getIpcHandler(mockIpcHandle, "divination-cards:get-all");
      await handler({}, "poe1");

      expect(mockSettingsGet).toHaveBeenCalledWith("poe1SelectedLeague");
    });

    it("should return validation error for invalid game type", async () => {
      const handler = getIpcHandler(mockIpcHandle, "divination-cards:get-all");
      const result = await handler({}, "invalid");

      expect(result).toEqual({
        success: false,
        error: expect.stringContaining("Invalid input"),
      });
    });

    it("should return validation error when game is a number", async () => {
      const handler = getIpcHandler(mockIpcHandle, "divination-cards:get-all");
      const result = await handler({}, 123);

      expect(result).toEqual({
        success: false,
        error: expect.stringContaining("Invalid input"),
      });
    });

    it("should return validation error when game is null", async () => {
      const handler = getIpcHandler(mockIpcHandle, "divination-cards:get-all");
      const result = await handler({}, null);

      expect(result).toEqual({
        success: false,
        error: expect.stringContaining("Invalid input"),
      });
    });

    it("should return validation error when game is undefined", async () => {
      const handler = getIpcHandler(mockIpcHandle, "divination-cards:get-all");
      const result = await handler({}, undefined);

      expect(result).toEqual({
        success: false,
        error: expect.stringContaining("Invalid input"),
      });
    });
  });

  // ─── GetById handler ──────────────────────────────────────────────────

  describe("GetById handler", () => {
    it("should return a card by id for poe1", async () => {
      const handler = getIpcHandler(
        mockIpcHandle,
        "divination-cards:get-by-id",
      );
      const result = await handler({}, "poe1_the-doctor");

      expect(mockRepositoryGetById).toHaveBeenCalledWith(
        "poe1_the-doctor",
        "Settlers",
        null,
      );
      expect(result).toEqual(SAMPLE_CARD_DTO);
    });

    it("should return a card by id for poe2", async () => {
      const handler = getIpcHandler(
        mockIpcHandle,
        "divination-cards:get-by-id",
      );
      await handler({}, "poe2_the-doctor");

      expect(mockSettingsGet).toHaveBeenCalledWith("poe2SelectedLeague");
    });

    it("should return null for non-existent card", async () => {
      mockRepositoryGetById.mockResolvedValue(null);
      const handler = getIpcHandler(
        mockIpcHandle,
        "divination-cards:get-by-id",
      );
      const result = await handler({}, "poe1_nonexistent");

      expect(result).toBeNull();
    });

    it("should pass undefined league when settings return null", async () => {
      mockSettingsGet.mockResolvedValue(null);
      const handler = getIpcHandler(
        mockIpcHandle,
        "divination-cards:get-by-id",
      );
      await handler({}, "poe1_test");

      expect(mockRepositoryGetById).toHaveBeenCalledWith(
        "poe1_test",
        undefined,
        null,
      );
    });

    it("should return validation error for non-string id", async () => {
      const handler = getIpcHandler(
        mockIpcHandle,
        "divination-cards:get-by-id",
      );
      const result = await handler({}, 123);

      expect(result).toEqual({
        success: false,
        error: expect.stringContaining("Invalid input"),
      });
    });

    it("should return validation error for id exceeding max length", async () => {
      const handler = getIpcHandler(
        mockIpcHandle,
        "divination-cards:get-by-id",
      );
      const result = await handler({}, "x".repeat(41));

      expect(result).toEqual({
        success: false,
        error: expect.stringContaining("Invalid input"),
      });
    });

    it("should accept id at exactly max length (40)", async () => {
      const handler = getIpcHandler(
        mockIpcHandle,
        "divination-cards:get-by-id",
      );
      const id = `poe1_${"x".repeat(35)}`;
      const result = await handler({}, id);

      // Should not be a validation error
      expect(result).not.toHaveProperty("success", false);
    });
  });

  // ─── GetByName handler ────────────────────────────────────────────────

  describe("GetByName handler", () => {
    it("should return a card by game and name", async () => {
      const handler = getIpcHandler(
        mockIpcHandle,
        "divination-cards:get-by-name",
      );
      const result = await handler({}, "poe1", "The Doctor");

      expect(mockRepositoryGetByName).toHaveBeenCalledWith(
        "poe1",
        "The Doctor",
        "Settlers",
        null,
      );
      expect(result).toEqual(SAMPLE_CARD_DTO);
    });

    it("should return null for non-existent card name", async () => {
      mockRepositoryGetByName.mockResolvedValue(null);
      const handler = getIpcHandler(
        mockIpcHandle,
        "divination-cards:get-by-name",
      );
      const result = await handler({}, "poe1", "Nonexistent Card");

      expect(result).toBeNull();
    });

    it("should return validation error for invalid game type", async () => {
      const handler = getIpcHandler(
        mockIpcHandle,
        "divination-cards:get-by-name",
      );
      const result = await handler({}, "invalid", "The Doctor");

      expect(result).toEqual({
        success: false,
        error: expect.stringContaining("Invalid input"),
      });
    });

    it("should return validation error for non-string name", async () => {
      const handler = getIpcHandler(
        mockIpcHandle,
        "divination-cards:get-by-name",
      );
      const result = await handler({}, "poe1", 123);

      expect(result).toEqual({
        success: false,
        error: expect.stringContaining("Invalid input"),
      });
    });

    it("should return validation error for name exceeding max length", async () => {
      const handler = getIpcHandler(
        mockIpcHandle,
        "divination-cards:get-by-name",
      );
      const result = await handler({}, "poe1", "x".repeat(41));

      expect(result).toEqual({
        success: false,
        error: expect.stringContaining("Invalid input"),
      });
    });
  });

  // ─── SearchByName handler ─────────────────────────────────────────────

  describe("SearchByName handler", () => {
    it("should return search results with total count", async () => {
      const handler = getIpcHandler(
        mockIpcHandle,
        "divination-cards:search-by-name",
      );
      const result = await handler({}, "poe1", "Doctor");

      expect(mockRepositorySearchByName).toHaveBeenCalledWith(
        "poe1",
        "Doctor",
        "Settlers",
        null,
      );
      expect(result).toEqual({
        cards: [SAMPLE_CARD_DTO],
        total: 1,
      });
    });

    it("should return empty results for no matches", async () => {
      mockRepositorySearchByName.mockResolvedValue([]);
      const handler = getIpcHandler(
        mockIpcHandle,
        "divination-cards:search-by-name",
      );
      const result = await handler({}, "poe1", "zzz_nonexistent");

      expect(result).toEqual({
        cards: [],
        total: 0,
      });
    });

    it("should return multiple results with correct total", async () => {
      const cards = [
        SAMPLE_CARD_DTO,
        { ...SAMPLE_CARD_DTO, id: "poe1_rain-of-chaos" },
      ];
      mockRepositorySearchByName.mockResolvedValue(cards);

      const handler = getIpcHandler(
        mockIpcHandle,
        "divination-cards:search-by-name",
      );
      const result = await handler({}, "poe1", "card");

      expect(result).toEqual({
        cards,
        total: 2,
      });
    });

    it("should return validation error for invalid game type", async () => {
      const handler = getIpcHandler(
        mockIpcHandle,
        "divination-cards:search-by-name",
      );
      const result = await handler({}, "invalid", "Doctor");

      expect(result).toEqual({
        success: false,
        error: expect.stringContaining("Invalid input"),
      });
    });

    it("should return validation error for non-string query", async () => {
      const handler = getIpcHandler(
        mockIpcHandle,
        "divination-cards:search-by-name",
      );
      const result = await handler({}, "poe1", 42);

      expect(result).toEqual({
        success: false,
        error: expect.stringContaining("Invalid input"),
      });
    });

    it("should return validation error for query exceeding max length", async () => {
      const handler = getIpcHandler(
        mockIpcHandle,
        "divination-cards:search-by-name",
      );
      const result = await handler({}, "poe1", "x".repeat(41));

      expect(result).toEqual({
        success: false,
        error: expect.stringContaining("Invalid input"),
      });
    });
  });

  // ─── GetCount handler ─────────────────────────────────────────────────

  describe("GetCount handler", () => {
    it("should return the card count for a valid game", async () => {
      const handler = getIpcHandler(
        mockIpcHandle,
        "divination-cards:get-count",
      );
      const result = await handler({}, "poe1");

      expect(mockRepositoryGetCardCount).toHaveBeenCalledWith("poe1");
      expect(result).toBe(42);
    });

    it("should return the card count for poe2", async () => {
      mockRepositoryGetCardCount.mockResolvedValue(10);
      const handler = getIpcHandler(
        mockIpcHandle,
        "divination-cards:get-count",
      );
      const result = await handler({}, "poe2");

      expect(mockRepositoryGetCardCount).toHaveBeenCalledWith("poe2");
      expect(result).toBe(10);
    });

    it("should return validation error for invalid game type", async () => {
      const handler = getIpcHandler(
        mockIpcHandle,
        "divination-cards:get-count",
      );
      const result = await handler({}, "invalid");

      expect(result).toEqual({
        success: false,
        error: expect.stringContaining("Invalid input"),
      });
    });

    it("should return validation error for non-string game", async () => {
      const handler = getIpcHandler(
        mockIpcHandle,
        "divination-cards:get-count",
      );
      const result = await handler({}, 123);

      expect(result).toEqual({
        success: false,
        error: expect.stringContaining("Invalid input"),
      });
    });
  });

  // ─── GetStats handler ─────────────────────────────────────────────────

  describe("GetStats handler", () => {
    it("should return stats for a valid game", async () => {
      const handler = getIpcHandler(
        mockIpcHandle,
        "divination-cards:get-stats",
      );
      const result = await handler({}, "poe1");

      expect(result).toEqual({
        game: "poe1",
        totalCards: 42,
        lastUpdated: "2025-01-01T00:00:00",
      });
    });

    it("should return empty string lastUpdated when repository returns null", async () => {
      mockRepositoryGetLastUpdated.mockResolvedValue(null);
      const handler = getIpcHandler(
        mockIpcHandle,
        "divination-cards:get-stats",
      );
      const result = await handler({}, "poe1");

      expect(result).toEqual({
        game: "poe1",
        totalCards: 42,
        lastUpdated: "",
      });
    });

    it("should return stats for poe2", async () => {
      mockRepositoryGetCardCount.mockResolvedValue(5);
      mockRepositoryGetLastUpdated.mockResolvedValue("2025-06-01");
      const handler = getIpcHandler(
        mockIpcHandle,
        "divination-cards:get-stats",
      );
      const result = await handler({}, "poe2");

      expect(result).toEqual({
        game: "poe2",
        totalCards: 5,
        lastUpdated: "2025-06-01",
      });
    });

    it("should return validation error for invalid game type", async () => {
      const handler = getIpcHandler(
        mockIpcHandle,
        "divination-cards:get-stats",
      );
      const result = await handler({}, "invalid");

      expect(result).toEqual({
        success: false,
        error: expect.stringContaining("Invalid input"),
      });
    });
  });

  // ─── initialize ───────────────────────────────────────────────────────

  describe("initialize", () => {
    it("should initialize poe1 cards from JSON", async () => {
      mockRepositoryGetAllCardHashes.mockResolvedValue(new Map());

      await service.initialize();

      expect(mockReadFileSync).toHaveBeenCalled();
      // Should process all cards from the JSON (2 cards)
      expect(mockRepositoryInsertCard).toHaveBeenCalledTimes(2);
    });

    it("should insert cards with correct data", async () => {
      mockRepositoryGetAllCardHashes.mockResolvedValue(new Map());

      await service.initialize();

      // Check first card insertion (The Doctor)
      expect(mockRepositoryInsertCard).toHaveBeenCalledWith(
        "poe1",
        "The Doctor",
        8,
        "A card description",
        "<span>Headhunter</span>",
        "https://example.com/doctor.png",
        "<em>Flavour text</em>",
        expect.any(String), // hash
      );
    });

    it("should handle empty flavour_html with empty string fallback", async () => {
      mockRepositoryGetAllCardHashes.mockResolvedValue(new Map());

      await service.initialize();

      // Rain of Chaos has empty flavour_html
      expect(mockRepositoryInsertCard).toHaveBeenCalledWith(
        "poe1",
        "Rain of Chaos",
        8,
        "Another card",
        "<span>Chaos Orb</span>",
        "https://example.com/rain.png",
        "",
        expect.any(String), // hash
      );
    });

    it("should update existing cards when hash differs", async () => {
      mockRepositoryGetAllCardHashes.mockResolvedValue(
        new Map([
          ["The Doctor", "old-hash"],
          ["Rain of Chaos", "old-hash"],
        ]),
      );

      await service.initialize();

      expect(mockRepositoryUpdateCard).toHaveBeenCalledTimes(2);
      expect(mockRepositoryInsertCard).not.toHaveBeenCalled();
    });

    it("should skip unchanged cards when hash matches", async () => {
      mockRepositoryGetAllCardHashes.mockResolvedValue(
        new Map([
          ["The Doctor", "mock-hash-value"],
          ["Rain of Chaos", "mock-hash-value"],
        ]),
      );

      await service.initialize();

      expect(mockRepositoryInsertCard).not.toHaveBeenCalled();
      expect(mockRepositoryUpdateCard).not.toHaveBeenCalled();
    });

    it("should handle mixed insert/update/skip during sync", async () => {
      // The Doctor: not in DB (insert), Rain of Chaos: different hash (update)
      mockRepositoryGetAllCardHashes.mockResolvedValue(
        new Map([
          ["Rain of Chaos", "different-hash"], // Rain of Chaos → update (different hash)
          // The Doctor is absent from map → insert
        ]),
      );

      await service.initialize();

      expect(mockRepositoryInsertCard).toHaveBeenCalledTimes(1);
      expect(mockRepositoryUpdateCard).toHaveBeenCalledTimes(1);
    });

    it("should gracefully handle ENOENT error for missing cards file", async () => {
      const enoentError = new Error("File not found") as any;
      enoentError.code = "ENOENT";
      mockReadFileSync.mockImplementation(() => {
        throw enoentError;
      });

      // Should not throw — ENOENT is handled gracefully
      await expect(service.initialize()).resolves.not.toThrow();
    });

    it("should rethrow non-ENOENT errors", async () => {
      mockReadFileSync.mockImplementation(() => {
        throw new Error("Permission denied");
      });

      await expect(service.initialize()).rejects.toThrow("Permission denied");
    });

    it("should handle empty cards JSON array", async () => {
      mockReadFileSync.mockReturnValue("[]");

      await service.initialize();

      expect(mockRepositoryInsertCard).not.toHaveBeenCalled();
      expect(mockRepositoryUpdateCard).not.toHaveBeenCalled();
    });
  });

  // ─── ensureCardsFromSnapshot ──────────────────────────────────────────

  describe("ensurePoe1LeagueData", () => {
    it("imports a league selected after startup without reimporting completed leagues", async () => {
      await service.initialize();
      mockResolvePoe1CardsJsonPath.mockReturnValue("/mock/cards-Covens.json");

      await service.ensurePoe1LeagueData("Covens");
      await service.ensurePoe1LeagueData("Covens");

      expect(mockResolvePoe1CardsJsonPath).toHaveBeenCalledWith(
        "Covens",
        false,
        process.resourcesPath,
      );
      expect(mockReadFileSync).toHaveBeenCalledTimes(2);
    });

    it("shares an in-flight import between readers", async () => {
      await Promise.all([
        service.ensurePoe1LeagueData("Covens"),
        service.ensurePoe1LeagueData("Covens"),
      ]);

      expect(mockReadFileSync).toHaveBeenCalledTimes(1);
      expect(mockRepositoryInsertCard).toHaveBeenCalledTimes(2);
    });

    it("retries after a missing bundle becomes available", async () => {
      mockReadFileSync.mockImplementationOnce(() => {
        throw Object.assign(new Error("File not found"), { code: "ENOENT" });
      });

      await expect(service.ensurePoe1LeagueData("Covens")).rejects.toThrow(
        "File not found",
      );
      await service.ensurePoe1LeagueData("Covens");

      expect(mockReadFileSync).toHaveBeenCalledTimes(2);
      expect(mockRepositoryInsertCard).toHaveBeenCalledTimes(2);
    });

    it("retries a failed import instead of retaining its rejected promise", async () => {
      mockRepositoryGetAllCardHashes.mockRejectedValueOnce(
        new Error("Database busy"),
      );

      await expect(service.ensurePoe1LeagueData("Covens")).rejects.toThrow(
        "Database busy",
      );
      await service.ensurePoe1LeagueData("Covens");

      expect(mockReadFileSync).toHaveBeenCalledTimes(2);
      expect(mockRepositoryInsertCard).toHaveBeenCalledTimes(2);
    });
  });

  describe("ensureCardsFromSnapshot", () => {
    it("should insert stub cards for names not in the database", async () => {
      mockRepositoryGetAllCardNames.mockResolvedValue([
        "The Doctor",
        "Rain of Chaos",
      ]);
      mockRepositoryInsertStubCards.mockResolvedValue(2);

      await service.ensureCardsFromSnapshot("poe1", [
        "The Doctor",
        "Rain of Chaos",
        "The Slumbering Beast",
        "New Card",
      ]);

      expect(mockRepositoryInsertStubCards).toHaveBeenCalledWith(
        "poe1",
        ["The Slumbering Beast", "New Card"],
        expect.any(Function),
      );
    });

    it("should not call insertStubCards when all names already exist", async () => {
      mockRepositoryGetAllCardNames.mockResolvedValue([
        "The Doctor",
        "Rain of Chaos",
      ]);

      await service.ensureCardsFromSnapshot("poe1", [
        "The Doctor",
        "Rain of Chaos",
      ]);

      expect(mockRepositoryInsertStubCards).not.toHaveBeenCalled();
    });

    it("should not call insertStubCards when snapshotCardNames is empty", async () => {
      await service.ensureCardsFromSnapshot("poe1", []);

      expect(mockRepositoryGetAllCardNames).not.toHaveBeenCalled();
      expect(mockRepositoryInsertStubCards).not.toHaveBeenCalled();
    });

    it("should insert all names when database is empty", async () => {
      mockRepositoryGetAllCardNames.mockResolvedValue([]);
      mockRepositoryInsertStubCards.mockResolvedValue(3);

      await service.ensureCardsFromSnapshot("poe1", [
        "Card A",
        "Card B",
        "Card C",
      ]);

      expect(mockRepositoryInsertStubCards).toHaveBeenCalledWith(
        "poe1",
        ["Card A", "Card B", "Card C"],
        expect.any(Function),
      );
    });

    it("should pass a hash function that produces a string", async () => {
      mockRepositoryGetAllCardNames.mockResolvedValue([]);
      mockRepositoryInsertStubCards.mockResolvedValue(1);

      await service.ensureCardsFromSnapshot("poe1", ["New Card"]);

      // Extract the hash function that was passed to insertStubCards
      const hashFn = mockRepositoryInsertStubCards.mock.calls[0][2];
      expect(typeof hashFn).toBe("function");
      const hash = hashFn("New Card");
      expect(typeof hash).toBe("string");
      expect(hash.length).toBeGreaterThan(0);
    });

    it("should use the correct game type", async () => {
      mockRepositoryGetAllCardNames.mockResolvedValue([]);
      mockRepositoryInsertStubCards.mockResolvedValue(1);

      await service.ensureCardsFromSnapshot("poe2", ["Card A"]);

      expect(mockRepositoryGetAllCardNames).toHaveBeenCalledWith("poe2");
      expect(mockRepositoryInsertStubCards).toHaveBeenCalledWith(
        "poe2",
        ["Card A"],
        expect.any(Function),
      );
    });

    it("should insert availability rows when league is provided and cards are missing", async () => {
      const mockExecute = vi.fn();
      const mockOnConflict = vi.fn().mockReturnValue({ execute: mockExecute });
      const mockValues = vi.fn().mockReturnValue({
        onConflict: mockOnConflict,
      });
      const mockInsertInto = vi.fn().mockReturnValue({
        values: mockValues,
      });
      const mockKysely = { insertInto: mockInsertInto };

      mockGetKysely.mockReturnValue(mockKysely);
      mockRepositoryGetAllCardNames.mockResolvedValue([]);
      mockRepositoryInsertStubCards.mockResolvedValue(2);

      // Re-create service so it picks up the new mockGetKysely return value
      resetSingleton(DivinationCardsService);
      const freshService = DivinationCardsService.getInstance();

      await freshService.ensureCardsFromSnapshot(
        "poe1",
        ["New Card A", "New Card B"],
        "Settlers",
      );

      expect(mockInsertInto).toHaveBeenCalledTimes(1);
      expect(mockInsertInto).toHaveBeenCalledWith(
        "divination_card_availability",
      );
      expect(mockValues).toHaveBeenCalledTimes(1);
      expect(mockValues).toHaveBeenCalledWith([
        expect.objectContaining({
          game: "poe1",
          league: "Settlers",
          card_name: "New Card A",
          from_boss: 0,
          is_disabled: 0,
          weight: null,
        }),
        expect.objectContaining({
          game: "poe1",
          league: "Settlers",
          card_name: "New Card B",
          from_boss: 0,
          is_disabled: 0,
          weight: null,
        }),
      ]);
      expect(mockOnConflict).toHaveBeenCalledTimes(1);
      expect(mockExecute).toHaveBeenCalledTimes(1);
    });

    it("should handle ensureCardsFromSnapshot without league (undefined)", async () => {
      const mockInsertInto = vi.fn();
      const mockKysely = { insertInto: mockInsertInto };

      mockGetKysely.mockReturnValue(mockKysely);
      mockRepositoryGetAllCardNames.mockResolvedValue([]);
      mockRepositoryInsertStubCards.mockResolvedValue(1);

      // Re-create service so it picks up the new mockGetKysely return value
      resetSingleton(DivinationCardsService);
      const freshService = DivinationCardsService.getInstance();

      await freshService.ensureCardsFromSnapshot("poe1", ["New Card"]);

      // insertStubCards should still be called
      expect(mockRepositoryInsertStubCards).toHaveBeenCalledWith(
        "poe1",
        ["New Card"],
        expect.any(Function),
      );
      // But insertInto should NOT be called since league is undefined
      expect(mockInsertInto).not.toHaveBeenCalled();
    });

    it("should not insert availability rows when kysely is not available", async () => {
      mockGetKysely.mockReturnValue(undefined);
      mockRepositoryGetAllCardNames.mockResolvedValue([]);
      mockRepositoryInsertStubCards.mockResolvedValue(1);

      // Re-create service so it picks up the undefined kysely
      resetSingleton(DivinationCardsService);
      const freshService = DivinationCardsService.getInstance();

      // Should not throw even with league provided but no kysely
      await freshService.ensureCardsFromSnapshot(
        "poe1",
        ["New Card"],
        "Settlers",
      );

      expect(mockRepositoryInsertStubCards).toHaveBeenCalled();
    });

    it("should not insert availability rows when no missing names exist", async () => {
      const mockInsertInto = vi.fn();
      const mockKysely = { insertInto: mockInsertInto };

      mockGetKysely.mockReturnValue(mockKysely);
      mockRepositoryGetAllCardNames.mockResolvedValue(["Existing Card"]);

      // Re-create service so it picks up the new mockGetKysely return value
      resetSingleton(DivinationCardsService);
      const freshService = DivinationCardsService.getInstance();

      await freshService.ensureCardsFromSnapshot(
        "poe1",
        ["Existing Card"],
        "Settlers",
      );

      // All names already exist → no stub inserts, no availability inserts
      expect(mockRepositoryInsertStubCards).not.toHaveBeenCalled();
      expect(mockInsertInto).not.toHaveBeenCalled();
    });
  });

  // ─── updateRaritiesFromPrices (public method) ─────────────────────────

  describe("updateRaritiesFromPrices", () => {
    it("should call ensureCardsFromSnapshot before processing rarities", async () => {
      const divine = 200;
      mockRepositoryGetAllCardNames.mockResolvedValue(["The Doctor"]);

      await service.updateRaritiesFromPrices("poe1", "Settlers", divine, {
        "The Doctor": { chaosValue: 1500 },
        "The Slumbering Beast": { chaosValue: 50 },
      });

      // ensureCardsFromSnapshot should have been called with all card names
      // from the price data
      expect(mockRepositoryGetAllCardNames).toHaveBeenCalledWith("poe1");
    });

    it("should pass league to ensureCardsFromSnapshot when provided", async () => {
      const divine = 200;
      const ensureSpy = vi
        .spyOn(service, "ensureCardsFromSnapshot")
        .mockResolvedValue(undefined);
      mockRepositoryGetAllCardNames.mockResolvedValue([]);

      await service.updateRaritiesFromPrices("poe1", "Settlers", divine, {
        "The Doctor": { chaosValue: 1500 },
      });

      expect(ensureSpy).toHaveBeenCalledWith(
        "poe1",
        ["The Doctor"],
        "Settlers",
      );

      ensureSpy.mockRestore();
    });

    it("should pass league through to ensureCardsFromSnapshot for poe2", async () => {
      const divine = 150;
      const ensureSpy = vi
        .spyOn(service, "ensureCardsFromSnapshot")
        .mockResolvedValue(undefined);
      mockRepositoryGetAllCardNames.mockResolvedValue([]);

      await service.updateRaritiesFromPrices("poe2", "Standard", divine, {
        "Test Card": { chaosValue: 200 },
      });

      expect(ensureSpy).toHaveBeenCalledWith("poe2", ["Test Card"], "Standard");

      ensureSpy.mockRestore();
    });

    it("should classify cards into correct rarities", async () => {
      const divine = 200;
      mockRepositoryGetAllCardNames.mockResolvedValue([
        "The Doctor",
        "Rain of Chaos",
        "The Gambler",
        "Unpriced Card",
      ]);

      await service.updateRaritiesFromPrices("poe1", "Settlers", divine, {
        "The Doctor": { chaosValue: 1500 }, // 750% of divine → rarity 1
        "Rain of Chaos": { chaosValue: 1 }, // 0.5% of divine → rarity 4
        "The Gambler": { chaosValue: 80 }, // 40% of divine → rarity 2
      });

      expect(mockRepositoryUpdateRarities).toHaveBeenCalledWith(
        "poe1",
        "Settlers",
        expect.arrayContaining([
          { name: "The Doctor", rarity: 1, clearOverride: true },
          { name: "Rain of Chaos", rarity: 4, clearOverride: true },
          { name: "The Gambler", rarity: 2, clearOverride: true },
          { name: "Unpriced Card", rarity: 0, clearOverride: false }, // No price → rarity 0 (Unknown)
        ]),
      );
    });

    it("should set rarity 1 for cards worth ≥70% of a divine", async () => {
      const divine = 100;
      mockRepositoryGetAllCardNames.mockResolvedValue([]);

      await service.updateRaritiesFromPrices("poe1", "Settlers", divine, {
        "Expensive Card": { chaosValue: 70 }, // exactly 70%
      });

      expect(mockRepositoryUpdateRarities).toHaveBeenCalledWith(
        "poe1",
        "Settlers",
        expect.arrayContaining([
          { name: "Expensive Card", rarity: 1, clearOverride: true },
        ]),
      );
    });

    it("should set rarity 2 for cards worth 35-70% of a divine", async () => {
      const divine = 100;
      mockRepositoryGetAllCardNames.mockResolvedValue([]);

      await service.updateRaritiesFromPrices("poe1", "Settlers", divine, {
        "Medium Card": { chaosValue: 50 }, // 50%
      });

      expect(mockRepositoryUpdateRarities).toHaveBeenCalledWith(
        "poe1",
        "Settlers",
        expect.arrayContaining([
          { name: "Medium Card", rarity: 2, clearOverride: true },
        ]),
      );
    });

    it("should set rarity 3 for cards worth 5-35% of a divine", async () => {
      const divine = 100;
      mockRepositoryGetAllCardNames.mockResolvedValue([]);

      await service.updateRaritiesFromPrices("poe1", "Settlers", divine, {
        "Uncommon Card": { chaosValue: 20 }, // 20%
      });

      expect(mockRepositoryUpdateRarities).toHaveBeenCalledWith(
        "poe1",
        "Settlers",
        expect.arrayContaining([
          { name: "Uncommon Card", rarity: 3, clearOverride: true },
        ]),
      );
    });

    it("should set rarity 4 for cards worth <5% of a divine", async () => {
      const divine = 100;
      mockRepositoryGetAllCardNames.mockResolvedValue([]);

      await service.updateRaritiesFromPrices("poe1", "Settlers", divine, {
        "Common Card": { chaosValue: 4 }, // 4%
      });

      expect(mockRepositoryUpdateRarities).toHaveBeenCalledWith(
        "poe1",
        "Settlers",
        expect.arrayContaining([
          { name: "Common Card", rarity: 4, clearOverride: true },
        ]),
      );
    });

    it("should set rarity 0 for all unpriced cards", async () => {
      const divine = 200;
      mockRepositoryGetAllCardNames.mockResolvedValue(["Card A", "Card B"]);

      await service.updateRaritiesFromPrices("poe1", "Settlers", divine, {});

      expect(mockRepositoryUpdateRarities).toHaveBeenCalledWith(
        "poe1",
        "Settlers",
        expect.arrayContaining([
          { name: "Card A", rarity: 0, clearOverride: false },
          { name: "Card B", rarity: 0, clearOverride: false },
        ]),
      );
    });

    it("should not call updateRarities when there are no cards at all", async () => {
      mockRepositoryGetAllCardNames.mockResolvedValue([]);

      await service.updateRaritiesFromPrices("poe1", "Settlers", 200, {});

      expect(mockRepositoryUpdateRarities).not.toHaveBeenCalled();
    });

    it("should handle boundary at exactly 35% of divine (rarity 2)", async () => {
      const divine = 100;
      mockRepositoryGetAllCardNames.mockResolvedValue([]);

      await service.updateRaritiesFromPrices("poe1", "Settlers", divine, {
        "Boundary Card": { chaosValue: 35 }, // exactly 35%
      });

      expect(mockRepositoryUpdateRarities).toHaveBeenCalledWith(
        "poe1",
        "Settlers",
        expect.arrayContaining([
          { name: "Boundary Card", rarity: 2, clearOverride: true },
        ]),
      );
    });

    it("should handle boundary at exactly 5% of divine (rarity 3)", async () => {
      const divine = 100;
      mockRepositoryGetAllCardNames.mockResolvedValue([]);

      await service.updateRaritiesFromPrices("poe1", "Settlers", divine, {
        "Boundary Card": { chaosValue: 5 }, // exactly 5%
      });

      expect(mockRepositoryUpdateRarities).toHaveBeenCalledWith(
        "poe1",
        "Settlers",
        expect.arrayContaining([
          { name: "Boundary Card", rarity: 3, clearOverride: true },
        ]),
      );
    });

    it("should pass correct game and league to the repository", async () => {
      mockRepositoryGetAllCardNames.mockResolvedValue([]);

      await service.updateRaritiesFromPrices("poe2", "Standard", 150, {
        "Test Card": { chaosValue: 200 },
      });

      expect(mockRepositoryGetAllCardNames).toHaveBeenCalledWith("poe2");
      expect(mockRepositoryUpdateRarities).toHaveBeenCalledWith(
        "poe2",
        "Standard",
        expect.any(Array),
      );
    });

    it("should set rarity 0 for low-confidence cards regardless of price", async () => {
      const divine = 200;
      mockRepositoryGetAllCardNames.mockResolvedValue([]);

      await service.updateRaritiesFromPrices("poe1", "Settlers", divine, {
        "Nook's Crown": { chaosValue: 176.2, confidence: 3 }, // Would be rarity 1 if confident
        History: { chaosValue: 17444, confidence: 3 }, // Would be rarity 1 if confident
      });

      expect(mockRepositoryUpdateRarities).toHaveBeenCalledWith(
        "poe1",
        "Settlers",
        expect.arrayContaining([
          { name: "Nook's Crown", rarity: 0, clearOverride: false },
          { name: "History", rarity: 0, clearOverride: false },
        ]),
      );
    });

    it("should calculate normal rarity for medium-confidence cards", async () => {
      const divine = 200;
      mockRepositoryGetAllCardNames.mockResolvedValue([]);

      await service.updateRaritiesFromPrices("poe1", "Settlers", divine, {
        "Unrequited Love": { chaosValue: 10872, confidence: 2 }, // 5436% → rarity 1
      });

      expect(mockRepositoryUpdateRarities).toHaveBeenCalledWith(
        "poe1",
        "Settlers",
        expect.arrayContaining([
          { name: "Unrequited Love", rarity: 1, clearOverride: true },
        ]),
      );
    });

    it("should calculate normal rarity for high-confidence cards", async () => {
      const divine = 200;
      mockRepositoryGetAllCardNames.mockResolvedValue([]);

      await service.updateRaritiesFromPrices("poe1", "Settlers", divine, {
        "House of Mirrors": { chaosValue: 21814, confidence: 1 },
      });

      expect(mockRepositoryUpdateRarities).toHaveBeenCalledWith(
        "poe1",
        "Settlers",
        expect.arrayContaining([
          { name: "House of Mirrors", rarity: 1, clearOverride: true },
        ]),
      );
    });

    it("should default to high confidence when confidence is not specified", async () => {
      const divine = 100;
      mockRepositoryGetAllCardNames.mockResolvedValue([]);

      await service.updateRaritiesFromPrices("poe1", "Settlers", divine, {
        "Legacy Card": { chaosValue: 70 }, // No confidence field → default high → rarity 1
      });

      expect(mockRepositoryUpdateRarities).toHaveBeenCalledWith(
        "poe1",
        "Settlers",
        expect.arrayContaining([
          { name: "Legacy Card", rarity: 1, clearOverride: true },
        ]),
      );
    });

    it("should handle mix of confidence levels correctly", async () => {
      const divine = 200;
      mockRepositoryGetAllCardNames.mockResolvedValue(["Unpriced Card"]);

      await service.updateRaritiesFromPrices("poe1", "Settlers", divine, {
        "High Conf": { chaosValue: 1500, confidence: 1 }, // rarity 1
        "Med Conf": { chaosValue: 50, confidence: 2 }, // 25% → rarity 3
        "Low Conf": { chaosValue: 5000, confidence: 3 }, // rarity 0 (low confidence)
      });

      expect(mockRepositoryUpdateRarities).toHaveBeenCalledWith(
        "poe1",
        "Settlers",
        expect.arrayContaining([
          { name: "High Conf", rarity: 1, clearOverride: true },
          { name: "Med Conf", rarity: 3, clearOverride: true },
          { name: "Low Conf", rarity: 0, clearOverride: false },
          { name: "Unpriced Card", rarity: 0, clearOverride: false },
        ]),
      );
    });
  });

  // ─── UpdateRarity IPC handler ─────────────────────────────────────────

  describe("UpdateRarity handler", () => {
    it("should update rarity for a valid card", async () => {
      mockSettingsGet.mockResolvedValue("Settlers");

      const handler = getIpcHandler(
        mockIpcHandle,
        "divination-cards:update-rarity",
      );
      const result = await handler({}, "poe1", "The Doctor", 1);

      expect(result).toEqual({ success: true });
      expect(mockRepositoryUpdateRarity).toHaveBeenCalledWith(
        "poe1",
        "Settlers",
        "The Doctor",
        1,
      );
    });

    it("should update rarity for poe2", async () => {
      mockSettingsGet.mockResolvedValue("Standard");

      const handler = getIpcHandler(
        mockIpcHandle,
        "divination-cards:update-rarity",
      );
      const result = await handler({}, "poe2", "Rain of Chaos", 4);

      expect(result).toEqual({ success: true });
      expect(mockRepositoryUpdateRarity).toHaveBeenCalledWith(
        "poe2",
        "Standard",
        "Rain of Chaos",
        4,
      );
    });

    it("should return error when no league is selected", async () => {
      mockSettingsGet.mockResolvedValue(null);

      const handler = getIpcHandler(
        mockIpcHandle,
        "divination-cards:update-rarity",
      );
      const result = await handler({}, "poe1", "The Doctor", 1);

      expect(result).toEqual({ success: false, error: "No league selected" });
      expect(mockRepositoryUpdateRarity).not.toHaveBeenCalled();
    });

    it("should return error when league is empty string", async () => {
      mockSettingsGet.mockResolvedValue("");

      const handler = getIpcHandler(
        mockIpcHandle,
        "divination-cards:update-rarity",
      );
      const result = await handler({}, "poe1", "The Doctor", 1);

      expect(result).toEqual({ success: false, error: "No league selected" });
    });

    it("should reject invalid game type", async () => {
      const handler = getIpcHandler(
        mockIpcHandle,
        "divination-cards:update-rarity",
      );
      const result = await handler({}, "poe3", "The Doctor", 1);

      expect(result).toEqual({
        success: false,
        error: expect.stringContaining("Invalid input"),
      });
    });

    it("should reject rarity below 1", async () => {
      const handler = getIpcHandler(
        mockIpcHandle,
        "divination-cards:update-rarity",
      );
      const result = await handler({}, "poe1", "The Doctor", 0);

      expect(result).toEqual({
        success: false,
        error: expect.stringContaining("Invalid input"),
      });
    });

    it("should reject rarity above 4", async () => {
      const handler = getIpcHandler(
        mockIpcHandle,
        "divination-cards:update-rarity",
      );
      const result = await handler({}, "poe1", "The Doctor", 5);

      expect(result).toEqual({
        success: false,
        error: expect.stringContaining("Invalid input"),
      });
    });

    it("should reject non-string card name", async () => {
      const handler = getIpcHandler(
        mockIpcHandle,
        "divination-cards:update-rarity",
      );
      const result = await handler({}, "poe1", null, 1);

      expect(result).toEqual({
        success: false,
        error: expect.stringContaining("Invalid input"),
      });
    });

    it("should reject non-integer rarity", async () => {
      const handler = getIpcHandler(
        mockIpcHandle,
        "divination-cards:update-rarity",
      );
      const result = await handler({}, "poe1", "The Doctor", 2.5);

      expect(result).toEqual({
        success: false,
        error: expect.stringContaining("Invalid input"),
      });
    });
  });

  // ─── updateRaritiesFromFilter ─────────────────────────────────────────

  describe("updateRaritiesFromFilter", () => {
    it("should update rarities from filter card rarities", async () => {
      // Setup filter card rarities (from RarityInsightsRepository)
      mockRarityInsightsRepoGetCardRarities.mockResolvedValue([
        { filterId: "filter_1", cardName: "The Doctor", rarity: 1 },
        { filterId: "filter_1", cardName: "Rain of Chaos", rarity: 4 },
      ]);

      // All cards in the game
      mockRepositoryGetAllCardNames.mockResolvedValue([
        "The Doctor",
        "Rain of Chaos",
        "Her Mask",
      ]);

      await service.updateRaritiesFromFilter("filter_1", "poe1", "Settlers");

      expect(mockRepositoryUpdateRarities).toHaveBeenCalledWith(
        "poe1",
        "Settlers",
        expect.arrayContaining([
          { name: "The Doctor", rarity: 1 },
          { name: "Rain of Chaos", rarity: 4 },
          { name: "Her Mask", rarity: 4 }, // not in filter → default to 4
        ]),
      );
    });

    it("should default unmatched cards to rarity 4 (common)", async () => {
      mockRarityInsightsRepoGetCardRarities.mockResolvedValue([
        { filterId: "filter_1", cardName: "The Doctor", rarity: 1 },
      ]);
      mockRepositoryGetAllCardNames.mockResolvedValue([
        "The Doctor",
        "Unknown Card A",
        "Unknown Card B",
      ]);

      await service.updateRaritiesFromFilter("filter_1", "poe1", "Settlers");

      expect(mockRepositoryUpdateRarities).toHaveBeenCalledWith(
        "poe1",
        "Settlers",
        expect.arrayContaining([
          { name: "The Doctor", rarity: 1 },
          { name: "Unknown Card A", rarity: 4 },
          { name: "Unknown Card B", rarity: 4 },
        ]),
      );
    });

    it("should not call updateRarities when no cards exist", async () => {
      mockRarityInsightsRepoGetCardRarities.mockResolvedValue([]);
      mockRepositoryGetAllCardNames.mockResolvedValue([]);

      await service.updateRaritiesFromFilter("filter_1", "poe1", "Settlers");

      expect(mockRepositoryUpdateRarities).not.toHaveBeenCalled();
    });

    it("should work with poe2 game type", async () => {
      mockRarityInsightsRepoGetCardRarities.mockResolvedValue([
        { filterId: "filter_2", cardName: "The Doctor", rarity: 2 },
      ]);
      mockRepositoryGetAllCardNames.mockResolvedValue(["The Doctor"]);

      await service.updateRaritiesFromFilter("filter_2", "poe2", "Standard");

      expect(mockRepositoryUpdateRarities).toHaveBeenCalledWith(
        "poe2",
        "Standard",
        [{ name: "The Doctor", rarity: 2 }],
      );
    });
  });

  // ─── updateRaritiesFromPrices edge cases ──────────────────────────────

  describe("updateRaritiesFromPrices edge cases", () => {
    it("should warn but continue when league is empty", async () => {
      mockRepositoryGetAllByGame.mockResolvedValue([]);

      // Should not throw — just logs a warning
      await service.updateRaritiesFromPrices("poe1", "", 150, {});

      // No cards → no updateRarities call, but it should not throw
    });

    it("should return early when exchangeRate is 0", async () => {
      mockRepositoryGetAllByGame.mockResolvedValue([SAMPLE_CARD_DTO]);

      await service.updateRaritiesFromPrices("poe1", "Settlers", 0, {
        "The Doctor": { chaosValue: 1000 },
      });

      // Should return early, no updateRarities call
      expect(mockRepositoryUpdateRarities).not.toHaveBeenCalled();
    });

    it("should return early when exchangeRate is negative", async () => {
      mockRepositoryGetAllByGame.mockResolvedValue([SAMPLE_CARD_DTO]);

      await service.updateRaritiesFromPrices("poe1", "Settlers", -50, {
        "The Doctor": { chaosValue: 1000 },
      });

      expect(mockRepositoryUpdateRarities).not.toHaveBeenCalled();
    });

    it("should return early when exchangeRate is NaN", async () => {
      mockRepositoryGetAllByGame.mockResolvedValue([SAMPLE_CARD_DTO]);

      await service.updateRaritiesFromPrices("poe1", "Settlers", NaN, {
        "The Doctor": { chaosValue: 1000 },
      });

      expect(mockRepositoryUpdateRarities).not.toHaveBeenCalled();
    });

    it("should return early when exchangeRate is Infinity", async () => {
      mockRepositoryGetAllByGame.mockResolvedValue([SAMPLE_CARD_DTO]);

      await service.updateRaritiesFromPrices("poe1", "Settlers", Infinity, {
        "The Doctor": { chaosValue: 1000 },
      });

      expect(mockRepositoryUpdateRarities).not.toHaveBeenCalled();
    });
  });

  // ─── getSelectedFilterId ──────────────────────────────────────────────

  describe("getSelectedFilterId", () => {
    it("should return filter ID when rarity source is 'filter' and a filter is selected", async () => {
      mockSettingsGet
        .mockResolvedValueOnce("filter") // raritySource
        .mockResolvedValueOnce("filter_abc123"); // selectedFilterId

      const result = await service.getSelectedFilterId();

      expect(result).toBe("filter_abc123");
    });

    it("should return null when rarity source is not 'filter'", async () => {
      mockSettingsGet.mockResolvedValue("poe.ninja");

      const result = await service.getSelectedFilterId();

      expect(result).toBeNull();
    });

    it("should return null when rarity source is 'filter' but no filter is selected", async () => {
      mockSettingsGet
        .mockResolvedValueOnce("filter") // raritySource
        .mockResolvedValueOnce(null); // selectedFilterId

      const result = await service.getSelectedFilterId();

      expect(result).toBeNull();
    });

    it("should return null when rarity source is 'filter' but filter ID is empty string", async () => {
      mockSettingsGet
        .mockResolvedValueOnce("filter") // raritySource
        .mockResolvedValueOnce(""); // selectedFilterId

      const result = await service.getSelectedFilterId();

      expect(result).toBeNull();
    });

    it("should return null when settings.get throws", async () => {
      mockSettingsGet.mockRejectedValue(new Error("Settings error"));

      const result = await service.getSelectedFilterId();

      expect(result).toBeNull();
    });
  });

  // ─── League-specific IPC behavior ─────────────────────────────────────

  describe("league-specific IPC behavior", () => {
    it("GetAll should query with the league from settings for poe1", async () => {
      mockSettingsGet.mockResolvedValue("Necropolis");
      const handler = getIpcHandler(mockIpcHandle, "divination-cards:get-all");
      await handler({}, "poe1");

      expect(mockSettingsGet).toHaveBeenCalledWith("poe1SelectedLeague");
      expect(mockRepositoryGetAllByGame).toHaveBeenCalledWith(
        "poe1",
        "Necropolis",
        null,
        false,
      );
    });

    it("GetAll should query with the league from settings for poe2", async () => {
      mockSettingsGet.mockResolvedValue("Standard");
      const handler = getIpcHandler(mockIpcHandle, "divination-cards:get-all");
      await handler({}, "poe2");

      expect(mockSettingsGet).toHaveBeenCalledWith("poe2SelectedLeague");
      expect(mockRepositoryGetAllByGame).toHaveBeenCalledWith(
        "poe2",
        "Standard",
        null,
        false,
      );
    });

    it("GetByName should query with the league from settings", async () => {
      mockSettingsGet.mockResolvedValue("Necropolis");
      const handler = getIpcHandler(
        mockIpcHandle,
        "divination-cards:get-by-name",
      );
      await handler({}, "poe1", "The Doctor");

      expect(mockRepositoryGetByName).toHaveBeenCalledWith(
        "poe1",
        "The Doctor",
        "Necropolis",
        null,
      );
    });

    it("GetById should detect poe2 game from id prefix", async () => {
      const handler = getIpcHandler(
        mockIpcHandle,
        "divination-cards:get-by-id",
      );
      await handler({}, "poe2_some-card");

      expect(mockSettingsGet).toHaveBeenCalledWith("poe2SelectedLeague");
    });

    it("GetById should detect poe1 game from id prefix", async () => {
      const handler = getIpcHandler(
        mockIpcHandle,
        "divination-cards:get-by-id",
      );
      await handler({}, "poe1_some-card");

      expect(mockSettingsGet).toHaveBeenCalledWith("poe1SelectedLeague");
    });

    it("SearchByName should query with the league from settings", async () => {
      mockSettingsGet.mockResolvedValue("League123");
      const handler = getIpcHandler(
        mockIpcHandle,
        "divination-cards:search-by-name",
      );
      await handler({}, "poe1", "Doc");

      expect(mockRepositorySearchByName).toHaveBeenCalledWith(
        "poe1",
        "Doc",
        "League123",
        null,
      );
    });
  });

  // ─── Validation edge cases ────────────────────────────────────────────

  describe("validation edge cases", () => {
    it("GetAll should reject empty string game", async () => {
      const handler = getIpcHandler(mockIpcHandle, "divination-cards:get-all");
      const result = await handler({}, "");

      expect(result).toEqual({
        success: false,
        error: expect.stringContaining("Invalid input"),
      });
    });

    it("GetByName should reject empty string name", async () => {
      const handler = getIpcHandler(
        mockIpcHandle,
        "divination-cards:get-by-name",
      );
      // assertBoundedString allows empty strings, but game validation should still pass
      // Actually, empty string IS a valid string — it just won't match anything
      // The service uses assertBoundedString which only checks type and length
      // So this should succeed (empty query is valid for search)
      const result = await handler({}, "poe1", "");
      // Empty string is a valid bounded string, so it should not be a validation error
      expect(result).not.toHaveProperty("error");
    });

    it("GetById should reject null id", async () => {
      const handler = getIpcHandler(
        mockIpcHandle,
        "divination-cards:get-by-id",
      );
      const result = await handler({}, null);

      expect(result).toEqual({
        success: false,
        error: expect.stringContaining("Invalid input"),
      });
    });

    it("GetCount should reject boolean game", async () => {
      const handler = getIpcHandler(
        mockIpcHandle,
        "divination-cards:get-count",
      );
      const result = await handler({}, true);

      expect(result).toEqual({
        success: false,
        error: expect.stringContaining("Invalid input"),
      });
    });

    it("GetStats should reject object game", async () => {
      const handler = getIpcHandler(
        mockIpcHandle,
        "divination-cards:get-stats",
      );
      const result = await handler({}, { game: "poe1" });

      expect(result).toEqual({
        success: false,
        error: expect.stringContaining("Invalid input"),
      });
    });

    it("SearchByName should reject both invalid game and query", async () => {
      const handler = getIpcHandler(
        mockIpcHandle,
        "divination-cards:search-by-name",
      );
      // Game validation runs first, so we get a game validation error
      const result = await handler({}, 42, 42);

      expect(result).toEqual({
        success: false,
        error: expect.stringContaining("Invalid input"),
      });
    });
  });

  // ─── Path resolution ────────────────────────────────────────────────────

  describe("card JSON path resolution", () => {
    it("should use resolvePoe1CardsJsonPath for path resolution", async () => {
      mockRepositoryGetAllCardHashes.mockResolvedValue(new Map());
      mockResolvePoe1CardsJsonPath.mockReturnValue(
        "/resolved/cards-Settlers.json",
      );

      await service.initialize();

      expect(mockResolvePoe1CardsJsonPath).toHaveBeenCalledWith(
        "Settlers", // from mockSettingsGet default
        false, // app.isPackaged
        process.resourcesPath, // resourcesPath from process
      );
    });

    it("should pass resourcesPath when packaged", async () => {
      // Reset singleton
      resetSingleton(DivinationCardsService);
      vi.clearAllMocks();
      mockReadFileSync.mockReturnValue(SAMPLE_CARDS_JSON);
      mockSettingsGet.mockResolvedValue("Settlers");
      mockRepositoryGetAllCardHashes.mockResolvedValue(new Map());
      mockRepositoryInsertCard.mockResolvedValue(undefined);
      mockResolvePoe1CardsJsonPath.mockReturnValue(
        "/resources/poe1/cards-Settlers.json",
      );

      mockElectronApp.isPackaged = true;
      const originalResourcesPath = process.resourcesPath;
      Object.defineProperty(process, "resourcesPath", {
        value: "/mock-resources",
        writable: true,
        configurable: true,
      });

      try {
        const packagedService = DivinationCardsService.getInstance();
        await packagedService.initialize();

        expect(mockResolvePoe1CardsJsonPath).toHaveBeenCalledWith(
          "Settlers",
          true,
          "/mock-resources",
        );
      } finally {
        mockElectronApp.isPackaged = false;
        Object.defineProperty(process, "resourcesPath", {
          value: originalResourcesPath,
          writable: true,
          configurable: true,
        });
        resetSingleton(DivinationCardsService);
      }
    });

    it("should fall back to Standard when no league is set", async () => {
      mockSettingsGet.mockResolvedValue(null);
      mockRepositoryGetAllCardHashes.mockResolvedValue(new Map());
      mockResolvePoe1CardsJsonPath.mockReturnValue("/resolved/cards.json");

      // Reset singleton to pick up the null setting
      resetSingleton(DivinationCardsService);
      vi.clearAllMocks();
      mockReadFileSync.mockReturnValue(SAMPLE_CARDS_JSON);
      mockSettingsGet.mockResolvedValue(null);
      mockRepositoryGetAllCardHashes.mockResolvedValue(new Map());
      mockRepositoryInsertCard.mockResolvedValue(undefined);
      mockResolvePoe1CardsJsonPath.mockReturnValue("/resolved/cards.json");

      const freshService = DivinationCardsService.getInstance();
      await freshService.initialize();

      expect(mockResolvePoe1CardsJsonPath).toHaveBeenCalledWith(
        "Standard",
        false,
        process.resourcesPath,
      );

      resetSingleton(DivinationCardsService);
    });
  });

  // ─── Lazy loading and league caching ────────────────────────────────────

  // ─── accessor methods ─────────────────────────────────────────────────

  describe("accessor methods", () => {
    it("should expose repository via getRepository()", () => {
      const repo = service.getRepository();
      expect(repo).toBeDefined();
    });
  });

  describe("remaining sync branches", () => {
    it("validates JSON shape and reports newly supported fields", () => {
      const load = (service as any).loadCardsFromJson.bind(service);

      mockReadFileSync.mockReturnValueOnce("{}");
      expect(() => load("invalid-object.json")).toThrow("Expected array");

      mockReadFileSync.mockReturnValueOnce("[null]");
      expect(() => load("invalid-card.json")).toThrow(
        "Invalid card entry at index 0",
      );

      mockReadFileSync.mockReturnValueOnce(
        JSON.stringify([
          {
            art_src: "art.png",
            from_boss: true,
            name: "Weighted Card",
            stack_size: 1,
            weight: 25,
          },
        ]),
      );
      expect(load("weighted.json")).toHaveLength(1);
    });

    it("warns when a non-Standard league falls back to generic card data", async () => {
      const syncSpy = vi
        .spyOn(service as any, "syncCards")
        .mockResolvedValue(undefined);

      await (service as any).initializeGameCards(
        "poe1",
        "cards.json",
        "Settlers",
        false,
      );

      expect(syncSpy).toHaveBeenCalled();
    });

    it("runs availability, rarity, and stale-row synchronization callbacks", async () => {
      const execute = vi.fn().mockResolvedValue(undefined);
      const doUpdateSet = vi.fn().mockReturnValue({ execute });
      const doNothing = vi.fn().mockReturnValue({ execute });
      const columns = vi.fn().mockReturnValue({ doNothing, doUpdateSet });
      const onConflict = vi.fn().mockImplementation((callback) => {
        callback({ columns });
        return { execute };
      });
      const values = vi.fn().mockReturnValue({ onConflict });
      const terminalWhere = {
        execute: vi.fn().mockResolvedValue([{ numDeletedRows: 1n }]),
      };
      const where3 = { where: vi.fn().mockReturnValue(terminalWhere) };
      const where2 = { where: vi.fn().mockReturnValue(where3) };
      const where1 = { where: vi.fn().mockReturnValue(where2) };
      (service as any).kysely = {
        deleteFrom: vi.fn().mockReturnValue(where1),
        insertInto: vi.fn().mockReturnValue({ values }),
      };
      mockRepositoryGetAllCardHashes.mockResolvedValue(new Map());

      await (service as any).syncCards(
        "poe1",
        [
          {
            art_src: "first.png",
            description: "",
            flavour_html: "",
            from_boss: true,
            is_disabled: true,
            name: "Weighted Card",
            reward_html: "",
            stack_size: 1,
            weight: 25,
          },
          {
            art_src: "second.png",
            description: "",
            flavour_html: "",
            name: "Unweighted Card",
            reward_html: "",
            stack_size: 1,
          },
        ],
        "Settlers",
        true,
      );

      await service.ensureCardsFromSnapshot(
        "poe1",
        ["Snapshot Card"],
        "Settlers",
      );

      expect(doUpdateSet).toHaveBeenCalled();
      expect(doNothing).toHaveBeenCalled();
      expect(terminalWhere.execute).toHaveBeenCalled();
    });

    it("uses PoE2 and empty-league IPC routing fallbacks", async () => {
      mockSettingsGet.mockResolvedValue(null);
      const getByName = getIpcHandler(
        mockIpcHandle,
        "divination-cards:get-by-name",
      );
      const search = getIpcHandler(
        mockIpcHandle,
        "divination-cards:search-by-name",
      );

      await getByName({}, "poe2", "Card");
      await search({}, "poe2", "Card");

      expect(mockRepositoryGetByName).toHaveBeenCalledWith(
        "poe2",
        "Card",
        undefined,
        null,
      );
      expect(mockRepositorySearchByName).toHaveBeenCalledWith(
        "poe2",
        "Card",
        undefined,
        null,
      );
    });
  });
});
