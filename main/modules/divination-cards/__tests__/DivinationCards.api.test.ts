import { beforeEach, describe, expect, it, vi } from "vitest";

import { DivinationCardsApi } from "../DivinationCards.api";
import type { DivinationCardsPageOptionsDTO } from "../DivinationCards.dto";

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("electron", () => ({ ipcRenderer: { invoke } }));
beforeEach(() => invoke.mockReset());

describe("divination card preload responses", () => {
  it("rejects resolved metadata errors instead of passing them to renderer state", async () => {
    invoke.mockResolvedValue({ success: false, error: "Unable to read cards" });
    await expect(DivinationCardsApi.getAll("poe1", false)).rejects.toThrow(
      "Unable to read cards",
    );
  });
  it("passes a valid catalogue through", async () => {
    invoke.mockResolvedValue([]);
    await expect(DivinationCardsApi.getAll("poe1", false)).resolves.toEqual([]);
  });
  it("unwraps a prepared page and rejects a failed query", async () => {
    const options: DivinationCardsPageOptionsDTO = {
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
    const page = {
      cards: [],
      totalCards: 0,
      filteredCount: 0,
      currentPage: 1,
      totalPages: 0,
    };
    invoke.mockResolvedValueOnce({ success: true, ...page });
    await expect(DivinationCardsApi.getPage("poe1", options)).resolves.toEqual(
      page,
    );
    invoke.mockResolvedValueOnce({
      success: false,
      error: "Unable to prepare cards",
    });
    await expect(DivinationCardsApi.getPage("poe1", options)).rejects.toThrow(
      "Unable to prepare cards",
    );
  });
});
