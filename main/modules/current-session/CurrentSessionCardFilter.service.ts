import { open, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { BrowserWindow, dialog, ipcMain } from "electron";

import { parseCardsBulkOptions } from "~/main/modules/divination-cards/DivinationCards.compute";
import type { DivinationCardsBulkOptionsDTO } from "~/main/modules/divination-cards/DivinationCards.dto";
import { prepareExportDirectory } from "~/main/utils/export-directory";
import {
  assertBoolean,
  assertCardName,
  assertGameType,
  assertTrustedSender,
  handleValidationError,
  IpcValidationError,
} from "~/main/utils/ipc-validation";
import type { GameType } from "~/types/data-stores";

import { CurrentSessionChannel } from "./CurrentSession.channels";
import type {
  CardFilterImportSummaryDTO,
  CardFilterTransferResultDTO,
  CardHiddenBulkUpdateResultDTO,
  CardHiddenUpdateResultDTO,
} from "./CurrentSession.dto";
import {
  HIDDEN_CARD_EDIT_BLOCKED,
  HIDDEN_CARD_IMPORT_BLOCKED,
  HIDDEN_CARD_TRANSFER_BLOCKED,
} from "./CurrentSession.dto";

export class CardFilterImportBlockedError extends Error {
  constructor() {
    super(HIDDEN_CARD_IMPORT_BLOCKED);
  }
}

const CONFIG_FORMAT = "soothsayer-hidden-cards";
const MAX_CONFIG_BYTES = 1024 * 1024;
const MAX_CARDS = 5000;

interface CardFilterActions {
  setFilteredCardsHidden: (
    game: GameType,
    options: DivinationCardsBulkOptionsDTO,
    hidden: boolean,
  ) => Promise<CardHiddenBulkUpdateResultDTO>;
  setCardHidden: (
    game: GameType,
    cardName: string,
    hidden: boolean,
  ) => Promise<CardHiddenUpdateResultDTO>;
  isSessionActive: (game: GameType) => boolean;
  onTransferStateChanged: (active: boolean) => void;
  getExportDirectory: () => Promise<string | null>;
  getCards: (game: GameType) => string[];
  importCards: (
    game: GameType,
    cards: string[],
  ) => Promise<CardFilterImportSummaryDTO>;
}

/** File access stays in main; IPC never accepts a renderer-supplied path. */
export class CurrentSessionCardFilterService {
  private transferring = false;

  constructor(private readonly actions: CardFilterActions) {
    const bulkChannel = CurrentSessionChannel.SetFilteredCardsHidden;
    ipcMain.handle(
      bulkChannel,
      async (
        event,
        game: GameType,
        input: unknown,
        hidden: boolean,
      ): Promise<CardHiddenBulkUpdateResultDTO> => {
        try {
          assertTrustedSender(event, bulkChannel);
          assertGameType(game, bulkChannel);
          const options = parseCardsBulkOptions(input, bulkChannel);
          assertBoolean(hidden, "hidden", bulkChannel);
          if (this.isAnySessionActive())
            return { success: false, error: HIDDEN_CARD_EDIT_BLOCKED };
          if (this.transferring)
            return { success: false, error: HIDDEN_CARD_TRANSFER_BLOCKED };
          return await this.actions.setFilteredCardsHidden(
            game,
            options,
            hidden,
          );
        } catch (error) {
          if (error instanceof IpcValidationError)
            return handleValidationError(error, bulkChannel);
          return { success: false, error: "Unable to save hidden cards" };
        }
      },
    );
    const updateChannel = CurrentSessionChannel.SetCatalogueCardHidden;
    ipcMain.handle(
      updateChannel,
      async (
        event,
        game: GameType,
        cardName: string,
        hidden: boolean,
      ): Promise<CardHiddenUpdateResultDTO> => {
        try {
          assertTrustedSender(event, updateChannel);
          assertGameType(game, updateChannel);
          assertCardName(cardName, updateChannel);
          assertBoolean(hidden, "hidden", updateChannel);
          if (this.isAnySessionActive())
            return { success: false, error: HIDDEN_CARD_EDIT_BLOCKED };
          if (this.transferring)
            return { success: false, error: HIDDEN_CARD_TRANSFER_BLOCKED };
          return await this.actions.setCardHidden(game, cardName, hidden);
        } catch (error) {
          if (error instanceof IpcValidationError)
            return handleValidationError(error, updateChannel);
          return { success: false, error: "Unable to save card visibility" };
        }
      },
    );
    for (const action of ["export", "import"] as const) {
      const channel =
        action === "export"
          ? CurrentSessionChannel.ExportCardFilterConfig
          : CurrentSessionChannel.ImportCardFilterConfig;
      ipcMain.handle(
        channel,
        async (event, game: GameType): Promise<CardFilterTransferResultDTO> => {
          try {
            assertTrustedSender(event, channel);
            assertGameType(game, channel);
            if (action === "import" && this.isAnySessionActive()) {
              return { success: false, error: HIDDEN_CARD_IMPORT_BLOCKED };
            }
            if (this.transferring)
              return {
                success: false,
                error: "A config transfer is already in progress",
              };
            const window = BrowserWindow.fromWebContents(event.sender);
            if (!window)
              return { success: false, error: "Main window is unavailable" };
            this.transferring = true;
            try {
              this.actions.onTransferStateChanged(true);
              return action === "export"
                ? await this.exportConfig(window, game)
                : await this.importConfig(window, game);
            } finally {
              this.transferring = false;
              this.actions.onTransferStateChanged(false);
            }
          } catch (error) {
            if (error instanceof CardFilterImportBlockedError)
              return { success: false, error: error.message };
            if (error instanceof IpcValidationError)
              return handleValidationError(error, channel);
            return {
              success: false,
              error: `Unable to ${action} hidden-card config`,
            };
          }
        },
      );
    }
  }

  public getIsTransferring(): boolean {
    return this.transferring;
  }

  private isAnySessionActive(): boolean {
    return (
      this.actions.isSessionActive("poe1") ||
      this.actions.isSessionActive("poe2")
    );
  }

  private async exportConfig(
    window: BrowserWindow,
    game: GameType,
  ): Promise<CardFilterTransferResultDTO> {
    const exportDirectory = await prepareExportDirectory(
      await this.actions.getExportDirectory(),
    );
    const result = await dialog.showSaveDialog(window, {
      title: "Export indefinitely hidden cards",
      defaultPath: join(
        exportDirectory,
        `soothsayer-${game}-hidden-cards.json`,
      ),
      filters: [{ name: "Hidden-card config", extensions: ["json"] }],
    });
    if (result.canceled || !result.filePath)
      return { success: false, canceled: true };
    const cards = this.actions.getCards(game).sort();
    await writeFile(
      result.filePath,
      `${JSON.stringify({ format: CONFIG_FORMAT, version: 1, game, cards }, null, 2)}\n`,
      "utf8",
    );
    return { success: true, count: cards.length, skipped: 0 };
  }

  private async importConfig(
    window: BrowserWindow,
    game: GameType,
  ): Promise<CardFilterTransferResultDTO> {
    const result = await dialog.showOpenDialog(window, {
      title: "Import indefinitely hidden cards (adds to your list)",
      filters: [{ name: "Hidden-card config", extensions: ["json"] }],
      properties: ["openFile"],
    });
    if (result.canceled || !result.filePaths[0])
      return { success: false, canceled: true };
    const file = await open(result.filePaths[0], "r");
    let content: string;
    try {
      const stat = await file.stat();
      if (!stat.isFile() || stat.size > MAX_CONFIG_BYTES) {
        return {
          success: false,
          error: "Choose a JSON config smaller than 1 MB",
        };
      }
      const buffer = Buffer.alloc(MAX_CONFIG_BYTES + 1);
      let totalBytes = 0;
      while (totalBytes < buffer.length) {
        const { bytesRead } = await file.read(
          buffer,
          totalBytes,
          buffer.length - totalBytes,
          totalBytes,
        );
        if (bytesRead === 0) break;
        totalBytes += bytesRead;
      }
      if (totalBytes > MAX_CONFIG_BYTES)
        return { success: false, error: "Config is too large (maximum 1 MB)" };
      content = buffer.subarray(0, totalBytes).toString("utf8");
    } finally {
      await file.close();
    }
    let config: unknown;
    try {
      config = JSON.parse(content.replace(/^\uFEFF/, ""));
    } catch {
      return { success: false, error: "This file is not a valid JSON config" };
    }
    if (
      !config ||
      typeof config !== "object" ||
      !("format" in config) ||
      config.format !== CONFIG_FORMAT ||
      !("version" in config) ||
      config.version !== 1
    ) {
      return {
        success: false,
        error: "Unsupported hidden-card config format or version",
      };
    }
    if (!("game" in config) || config.game !== game) {
      return { success: false, error: "This config is for a different game" };
    }
    if (
      !("cards" in config) ||
      !Array.isArray(config.cards) ||
      config.cards.length > MAX_CARDS
    ) {
      return {
        success: false,
        error: "Config must contain a list of up to 5,000 card names",
      };
    }
    try {
      for (const name of config.cards) {
        assertCardName(name, CurrentSessionChannel.ImportCardFilterConfig);
        if (
          name.length === 0 ||
          name.trim() !== name ||
          [...name].some((character) => character.charCodeAt(0) < 32)
        )
          throw new Error("Invalid name");
      }
    } catch {
      return { success: false, error: "Config contains an invalid card name" };
    }
    const imported = await this.actions.importCards(game, [
      ...new Set<string>(config.cards),
    ]);
    return { success: true, ...imported };
  }
}
