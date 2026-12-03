import * as fs from "node:fs/promises";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { IpcMainInvokeEvent, WebContents } from "electron";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { registerTrustedWebContents } from "~/main/utils/ipc-validation";

import { CurrentSessionChannel as Channel } from "../CurrentSession.channels";
import {
  CardFilterImportBlockedError,
  CurrentSessionCardFilterService,
} from "../CurrentSessionCardFilter.service";

const { handlers, saveDialog, openDialog, fromWebContents, appGetPath } =
  vi.hoisted(() => ({
    handlers: new Map<string, (...args: any[]) => any>(),
    saveDialog: vi.fn(),
    openDialog: vi.fn(),
    fromWebContents: vi.fn(),
    appGetPath: vi.fn(),
  }));

vi.mock("electron", () => ({
  ipcMain: {
    handle: (channel: string, handler: (...args: any[]) => any) =>
      handlers.set(channel, handler),
  },
  BrowserWindow: { fromWebContents },
  app: { getPath: appGetPath },
  dialog: { showSaveDialog: saveDialog, showOpenDialog: openDialog },
}));

vi.mock("node:fs/promises", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs/promises")>();
  return { ...actual, open: vi.fn(actual.open) };
});

const event = { sender: { id: 42 } } as IpcMainInvokeEvent;
const setFilteredCardsHidden = vi.fn();
const setCardHidden = vi.fn();
const getCards = vi.fn();
const importCards = vi.fn();
const getExportDirectory = vi.fn();
const isSessionActive = vi.fn();
let directory: string;
let configPath: string;

const config = (overrides: Record<string, unknown> = {}) => ({
  format: "soothsayer-hidden-cards",
  version: 1,
  game: "poe1",
  cards: ["The Doctor"],
  ...overrides,
});
const invoke = (channel: Channel, game: unknown = "poe1", source = event) =>
  handlers.get(channel)!(source, game);
const importConfig = async (value: unknown) => {
  await writeFile(configPath, JSON.stringify(value));
  return invoke(Channel.ImportCardFilterConfig);
};

beforeEach(async () => {
  vi.resetAllMocks();
  const actual =
    await vi.importActual<typeof import("node:fs/promises")>(
      "node:fs/promises",
    );
  vi.mocked(fs.open).mockImplementation(actual.open);
  handlers.clear();
  directory = await mkdtemp(join(tmpdir(), "soothsayer-card-filter-"));
  configPath = join(directory, "config.json");
  appGetPath.mockReturnValue(directory);
  isSessionActive.mockReturnValue(false);
  getExportDirectory.mockResolvedValue(join(directory, "exports"));
  registerTrustedWebContents({ id: 42 } as WebContents);
  fromWebContents.mockReturnValue({});
  saveDialog.mockResolvedValue({ canceled: false, filePath: configPath });
  openDialog.mockResolvedValue({ canceled: false, filePaths: [configPath] });
  getCards.mockReturnValue(["The Nurse", "The Doctor"]);
  importCards.mockResolvedValue({ count: 1, skipped: 0 });
  setFilteredCardsHidden.mockResolvedValue({ success: true, count: 25 });
  setCardHidden.mockResolvedValue({ success: true });
  new CurrentSessionCardFilterService({
    setCardHidden,
    setFilteredCardsHidden,
    getCards,
    isSessionActive,
    onTransferStateChanged: vi.fn(),
    importCards,
    getExportDirectory,
  });
});

afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

describe("hidden-card config IPC", () => {
  const options = {
    context: { league: null, raritySource: "poe.ninja", filterId: null },
    searchQuery: "",
    rarityFilter: 4,
    bossOnly: false,
    disabledOnly: false,
    hiddenOnly: false,
    sortField: "name",
    sortDirection: "asc",
    currentPage: 2,
    pageSize: 20,
  };
  it("delegates a validated filtered bulk edit and blocks active sessions", async () => {
    const handler = handlers.get(Channel.SetFilteredCardsHidden)!;
    expect(await handler(event, "poe1", options, true)).toEqual({
      success: true,
      count: 25,
    });
    expect(setFilteredCardsHidden).toHaveBeenCalledWith("poe1", options, true);
    isSessionActive.mockReturnValue(true);
    expect(await handler(event, "poe1", options, false)).toEqual({
      success: false,
      error: "Finish all active sessions before changing hidden cards.",
    });
    expect(setFilteredCardsHidden).toHaveBeenCalledOnce();
  });
  it("validates bulk filters, target state, game and sender before persistence", async () => {
    const handler = handlers.get(Channel.SetFilteredCardsHidden)!;
    for (const [source, game, filters, hidden] of [
      [{ sender: { id: 99 } }, "poe1", options, true],
      [event, "invalid", options, true],
      [event, "poe1", { ...options, rarityFilter: 9 }, true],
      [event, "poe1", options, "true"],
    ])
      expect(await handler(source, game, filters, hidden)).toMatchObject({
        success: false,
      });
    expect(setFilteredCardsHidden).not.toHaveBeenCalled();
  });
  it("sanitizes bulk persistence failures", async () => {
    setFilteredCardsHidden.mockRejectedValueOnce(
      new Error("private database details"),
    );
    expect(
      await handlers.get(Channel.SetFilteredCardsHidden)!(
        event,
        "poe1",
        options,
        true,
      ),
    ).toEqual({ success: false, error: "Unable to save hidden cards" });
  });
  it("rejects catalogue and bulk edits while a config export is open", async () => {
    const picker = Promise.withResolvers<{ canceled: boolean }>();
    saveDialog.mockReturnValueOnce(picker.promise);
    const exporting = invoke(Channel.ExportCardFilterConfig);
    try {
      expect(
        await handlers.get(Channel.SetCatalogueCardHidden)!(
          event,
          "poe2",
          "The Doctor",
          true,
        ),
      ).toMatchObject({
        success: false,
        error: expect.stringContaining("config transfer"),
      });
      expect(
        await handlers.get(Channel.SetFilteredCardsHidden)!(
          event,
          "poe1",
          options,
          true,
        ),
      ).toMatchObject({
        success: false,
        error: expect.stringContaining("config transfer"),
      });
      expect(setCardHidden).not.toHaveBeenCalled();
      expect(setFilteredCardsHidden).not.toHaveBeenCalled();
    } finally {
      picker.resolve({ canceled: true });
      await exporting;
    }
    expect(
      await handlers.get(Channel.SetCatalogueCardHidden)!(
        event,
        "poe2",
        "The Doctor",
        true,
      ),
    ).toEqual({ success: true });
  });
  it("sets and clears a catalogue rule through the trusted handler", async () => {
    const handler = handlers.get(Channel.SetCatalogueCardHidden)!;
    for (const hidden of [true, false]) {
      expect(await handler(event, "poe1", "The Doctor", hidden)).toEqual({
        success: true,
      });
      expect(setCardHidden).toHaveBeenLastCalledWith(
        "poe1",
        "The Doctor",
        hidden,
      );
    }
  });
  it("rejects unsafe rule edits before calling the session service", async () => {
    const handler = handlers.get(Channel.SetCatalogueCardHidden)!;
    for (const [source, game, card, hidden] of [
      [{ sender: { id: 99 } }, "poe1", "The Doctor", true],
      [event, "invalid", "The Doctor", true],
      [event, "poe1", "x".repeat(257), true],
      [event, "poe1", "The Doctor", "true"],
    ])
      expect(await handler(source, game, card, hidden)).toMatchObject({
        success: false,
      });
    expect(setCardHidden).not.toHaveBeenCalled();
  });
  it("sanitizes failures when saving a catalogue rule", async () => {
    setCardHidden.mockRejectedValueOnce(new Error("private database details"));
    expect(
      await handlers.get(Channel.SetCatalogueCardHidden)!(
        event,
        "poe1",
        "The Doctor",
        true,
      ),
    ).toEqual({ success: false, error: "Unable to save card visibility" });
  });
  it.each([Channel.ExportCardFilterConfig, Channel.ImportCardFilterConfig])(
    "validates game and trusted sender for %s",
    async (channel) => {
      expect(await invoke(channel, "invalid")).toMatchObject({
        success: false,
      });
      expect(
        await invoke(channel, "poe1", {
          sender: { id: 99 },
        } as IpcMainInvokeEvent),
      ).toMatchObject({ success: false });
      expect(saveDialog).not.toHaveBeenCalled();
      expect(openDialog).not.toHaveBeenCalled();
      expect(importCards).not.toHaveBeenCalled();
      expect(getCards).not.toHaveBeenCalled();
    },
  );

  it("blocks imports before opening a file picker while a session is active", async () => {
    isSessionActive.mockReturnValue(true);
    expect(await invoke(Channel.ImportCardFilterConfig)).toMatchObject({
      success: false,
      error: expect.stringContaining("Finish all active sessions"),
    });
    expect(openDialog).not.toHaveBeenCalled();
    expect(importCards).not.toHaveBeenCalled();
    expect(await invoke(Channel.ExportCardFilterConfig)).toMatchObject({
      success: true,
    });
  });
  it("rejects an import if a session starts while its file picker is open", async () => {
    importCards.mockRejectedValue(new CardFilterImportBlockedError());
    expect(await importConfig(config())).toMatchObject({
      success: false,
      error: expect.stringContaining("Finish all active sessions"),
    });
  });

  it("round-trips an alphabetically sorted, game-specific config", async () => {
    expect(await invoke(Channel.ExportCardFilterConfig)).toEqual({
      success: true,
      count: 2,
      skipped: 0,
    });
    expect(JSON.parse(await readFile(configPath, "utf8"))).toEqual(
      config({ cards: ["The Doctor", "The Nurse"] }),
    );
    expect(await invoke(Channel.ImportCardFilterConfig)).toEqual({
      success: true,
      count: 1,
      skipped: 0,
    });
    expect(importCards).toHaveBeenCalledWith("poe1", [
      "The Doctor",
      "The Nurse",
    ]);
  });

  it("opens the JSON save dialog in the configured export folder", async () => {
    await invoke(Channel.ExportCardFilterConfig);
    expect(saveDialog).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        defaultPath: join(
          directory,
          "exports",
          "soothsayer-poe1-hidden-cards.json",
        ),
      }),
    );
  });

  it("uses the desktop exports folder when no folder is configured", async () => {
    getExportDirectory.mockResolvedValue(null);
    await invoke(Channel.ExportCardFilterConfig);
    expect(appGetPath).toHaveBeenCalledWith("desktop");
    expect(saveDialog).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        defaultPath: join(
          directory,
          "soothsayer-exports",
          "soothsayer-poe1-hidden-cards.json",
        ),
      }),
    );
  });

  it("reports an unusable export folder without opening the save dialog", async () => {
    await writeFile(configPath, "existing file");
    getExportDirectory.mockResolvedValue(configPath);
    expect(await invoke(Channel.ExportCardFilterConfig)).toEqual({
      success: false,
      error: "Unable to export hidden-card config",
    });
    expect(saveDialog).not.toHaveBeenCalled();
  });

  it("accepts an empty config and deduplicates card names", async () => {
    await importConfig(config({ cards: [] }));
    expect(importCards).toHaveBeenLastCalledWith("poe1", []);
    await importConfig(config({ cards: ["The Doctor", "The Doctor"] }));
    expect(importCards).toHaveBeenLastCalledWith("poe1", ["The Doctor"]);
  });

  it("accepts a UTF-8 byte order mark", async () => {
    await writeFile(configPath, `\uFEFF${JSON.stringify(config())}`);
    expect(await invoke(Channel.ImportCardFilterConfig)).toMatchObject({
      success: true,
    });
  });

  it.each([
    null,
    [],
    {},
    config({ format: "other" }),
    config({ version: 2 }),
    config({ game: "poe2" }),
    config({ cards: "The Doctor" }),
    config({ cards: Array(5001).fill("The Doctor") }),
    config({ cards: [""] }),
    config({ cards: [123] }),
    config({ cards: ["x".repeat(257)] }),
    config({ cards: [" The Doctor"] }),
    config({ cards: ["The\u0000Doctor"] }),
    config({ cards: ["The Doctor", null] }),
  ])(
    "rejects malformed, unsupported, or wrong-game configs atomically: %#",
    async (value) => {
      expect(await importConfig(value)).toMatchObject({
        success: false,
        error: expect.any(String),
      });
      expect(importCards).not.toHaveBeenCalled();
    },
  );

  it("rejects invalid JSON and oversized files without importing", async () => {
    await writeFile(configPath, "{broken");
    expect(await invoke(Channel.ImportCardFilterConfig)).toMatchObject({
      success: false,
      error: expect.stringContaining("JSON"),
    });
    await writeFile(configPath, "x".repeat(1024 * 1024 + 1));
    expect(await invoke(Channel.ImportCardFilterConfig)).toMatchObject({
      success: false,
      error: expect.stringContaining("1 MB"),
    });
    expect(importCards).not.toHaveBeenCalled();
  });

  it("rejects a file that grows beyond the limit after its initial size check", async () => {
    await writeFile(configPath, "x".repeat(1024 * 1024 + 1));
    const file = await fs.open(configPath, "r");
    const initialStat = await file.stat();
    initialStat.size = 1;
    const stat = vi.spyOn(file, "stat").mockResolvedValue(initialStat);
    const close = vi.spyOn(file, "close");
    const open = vi.mocked(fs.open).mockResolvedValueOnce(file);
    try {
      expect(await invoke(Channel.ImportCardFilterConfig)).toEqual({
        success: false,
        error: "Config is too large (maximum 1 MB)",
      });
      expect(importCards).not.toHaveBeenCalled();
      expect(close).toHaveBeenCalledOnce();
    } finally {
      open.mockReset();
      stat.mockRestore();
      close.mockRestore();
      await file.close();
    }
  });

  it("reports skipped unknown cards", async () => {
    importCards.mockResolvedValue({ count: 1, skipped: 2 });
    expect(await importConfig(config())).toEqual({
      success: true,
      count: 1,
      skipped: 2,
    });
  });

  it("cancels without reading or writing preferences", async () => {
    saveDialog.mockResolvedValue({ canceled: true });
    openDialog.mockResolvedValue({ canceled: true, filePaths: [] });
    expect(await invoke(Channel.ExportCardFilterConfig)).toEqual({
      success: false,
      canceled: true,
    });
    expect(await invoke(Channel.ImportCardFilterConfig)).toEqual({
      success: false,
      canceled: true,
    });
    expect(importCards).not.toHaveBeenCalled();
    expect(getCards).not.toHaveBeenCalled();
  });

  it("rejects an unavailable window without opening a dialog", async () => {
    fromWebContents.mockReturnValue(null);
    expect(await invoke(Channel.ExportCardFilterConfig)).toMatchObject({
      success: false,
    });
    expect(saveDialog).not.toHaveBeenCalled();
  });

  it("prevents overlapping dialogs and releases the lock after a failure", async () => {
    let reject!: (error: Error) => void;
    saveDialog.mockReturnValueOnce(
      new Promise((_, failure) => {
        reject = failure;
      }),
    );
    const pending = invoke(Channel.ExportCardFilterConfig);
    expect(await invoke(Channel.ImportCardFilterConfig)).toMatchObject({
      success: false,
      error: expect.stringContaining("in progress"),
    });
    await vi.waitFor(() => expect(saveDialog).toHaveBeenCalled());
    reject(new Error("private path"));
    expect(await pending).toEqual({
      success: false,
      error: "Unable to export hidden-card config",
    });
    expect(await invoke(Channel.ExportCardFilterConfig)).toMatchObject({
      success: true,
    });
  });

  it("sanitizes filesystem and persistence errors", async () => {
    expect(await invoke(Channel.ImportCardFilterConfig)).toEqual({
      success: false,
      error: "Unable to import hidden-card config",
    });
    importCards.mockRejectedValue(new Error("private database details"));
    expect(await importConfig(config())).toEqual({
      success: false,
      error: "Unable to import hidden-card config",
    });
    saveDialog.mockResolvedValue({ canceled: false, filePath: directory });
    expect(await invoke(Channel.ExportCardFilterConfig)).toEqual({
      success: false,
      error: "Unable to export hidden-card config",
    });
  });
});
