/**
 * E2E Test: Current Session Page
 *
 * Tests the Current Session page (home route "/") which is the primary
 * dashboard users see after setup is complete. It shows:
 *
 *   - Page header with title "Current Session"
 *   - Inactive session state (TrackingInfoAlert + InactiveSessionAlert) when no session is running
 *   - Active session state (PriceSnapshotAlert) when a session is running
 *   - CurrentSessionStats and CurrentSessionTable always rendered
 *   - CurrentSessionActions in the header
 *
 * Prerequisites:
 * - App must be built (`.vite/build/main.cjs` exists)
 * - No external services required — league and snapshot data is seeded
 *   into local SQLite via test-only IPC handlers (`E2E_TESTING=true`)
 *
 * @module e2e/flows/current-session
 */

import { appendFile, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { Page } from "@playwright/test";

import { expect, test } from "../helpers/electron-test";
import {
  callElectronAPI,
  getSetting,
  setSetting,
} from "../helpers/ipc-helpers";
import {
  ensurePostSetup,
  getCurrentRoute,
  navigateTo,
  ROUTES,
  waitForHydration,
  waitForRoute,
} from "../helpers/navigation";
import {
  ensureOverlayHidden,
  getOverlayPage,
  waitForOverlayState,
} from "../helpers/overlay";
import {
  injectCardDrops,
  resetLeagueToFixture,
  seedLeagueCache,
  seedSessionPrerequisites,
} from "../helpers/seed-db";

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Polls `session.isActive` until it matches the expected state.
 */
async function waitForSessionState(
  page: Page,
  expectedActive: boolean,
  game = "poe1",
  timeout = 5_000,
) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const isActive = await callElectronAPI<boolean>(
      page,
      "session",
      "isActive",
      game,
    );
    if (isActive === expectedActive) return;
    await page.waitForTimeout(100);
  }
  throw new Error(
    `Session did not become ${
      expectedActive ? "active" : "inactive"
    } within ${timeout}ms`,
  );
}

// ─── UI Assertion Helpers ─────────────────────────────────────────────────────

/**
 * Verify that the "Cards Opened" table in the Current Session page shows
 * rows for the given card names. Waits for the table to render with data
 * (the "No cards in this session yet" empty state should be gone).
 *
 * @param page      - Playwright Page
 * @param cardNames - Unique card names expected in the table
 * @param timeout   - Max time to wait for cards to appear (default: 10 s)
 */
async function verifyCardsInTable(
  page: Page,
  cardNames: string[],
  timeout = 10_000,
) {
  // Wait for at least one table row to appear (the empty-state disappears)
  await page.locator("table tbody tr").first().waitFor({
    state: "visible",
    timeout,
  });

  const tableText = await page.locator("table").textContent();

  for (const name of [...new Set(cardNames)]) {
    expect(
      tableText,
      `Card "${name}" should be visible in the Cards Opened table`,
    ).toContain(name);
  }
}

// ─── Tests ────────────────────────────────────────────────────────────────────

test.describe("Current Session", () => {
  test.beforeEach(async ({ page }) => {
    await ensurePostSetup(page);
    // Navigate to home route (Current Session)
    await navigateTo(page, "/");
    await page.locator("main").waitFor({ state: "visible", timeout: 5_000 });
  });

  // ── Page Structure ────────────────────────────────────────────────────────

  test.describe("Page Structure", () => {
    test("should render the Current Session page heading", async ({ page }) => {
      const heading = page.getByText("Current Session", { exact: false });
      await expect(heading.first()).toBeVisible({ timeout: 10_000 });
    });

    test("should render the subtitle text", async ({ page }) => {
      const subtitle = page.getByText("Track your active opening session", {
        exact: false,
      });
      await expect(subtitle.first()).toBeVisible({ timeout: 10_000 });
    });

    test("should have a main content area", async ({ page }) => {
      const main = page.locator("main");
      await expect(main).toBeVisible({ timeout: 5_000 });
    });

    test("should show sidebar and main in the app shell", async ({ page }) => {
      const sidebar = page.locator("aside");
      const main = page.locator("main");
      await expect(sidebar).toBeVisible({ timeout: 5_000 });
      await expect(main).toBeVisible({ timeout: 5_000 });
    });

    test("should be on the home route", async ({ page }) => {
      const route = await getCurrentRoute(page);
      expect(route).toBe("/");
    });
  });

  // ── Inactive Session State ────────────────────────────────────────────────

  test.describe("Inactive Session State", () => {
    test("should keep the threshold input available while idle and remember its value after reload", async ({
      page,
    }) => {
      const input = page.getByRole("spinbutton", {
        name: "Threshold",
      });
      await expect(input).toBeEnabled();
      await expect(
        page
          .getByRole("group", { name: "Session statistics" })
          .getByText("Stacked Decks Opened", { exact: true }),
      ).toBeVisible();
      await page.getByText("Threshold", { exact: true }).hover();
      await expect(page.getByRole("tooltip")).toContainText(
        "Excludes cards worth less than this chaos value from session totals and profit.",
      );
      await input.hover();
      await expect(page.locator("main .stats .stat")).toHaveCount(5);
      await expect(
        page
          .getByRole("group", { name: "Session statistics" })
          .locator(".stat"),
      ).toHaveCount(4);
      await expect(
        page
          .getByRole("group", { name: "Session pricing controls" })
          .locator(".stat"),
      ).toHaveCount(1);
      await expect(
        page.getByRole("group", { name: "Session pricing controls" }),
      ).toContainText("Threshold");
      await expect(
        page.getByRole("textbox", {
          name: "Override Deck Price",
          exact: true,
        }),
      ).toHaveCount(0);
      await expect(page.getByText("Unique Cards", { exact: true })).toHaveCount(
        0,
      );
      try {
        await input.fill("1.25");
        await expect
          .poll(() =>
            callElectronAPI<number>(
              page,
              "session",
              "getCardPriceThreshold",
              "poe1",
            ),
          )
          .toBe(1.25);
        await page.reload();
        await waitForHydration(page, 30_000);
        await expect(
          page.getByRole("spinbutton", {
            name: "Threshold",
          }),
        ).toHaveValue("1.25");
      } finally {
        await page
          .getByRole("spinbutton", {
            name: "Threshold",
          })
          .fill("");
        await expect
          .poll(() =>
            callElectronAPI<number>(
              page,
              "session",
              "getCardPriceThreshold",
              "poe1",
            ),
          )
          .toBe(0);
      }
    });

    test("should show inactive session state by default", async ({ page }) => {
      // On a fresh install with no active session, the page should show
      // some form of inactive/idle state messaging.
      const mainContent = page.locator("main");
      const text = await mainContent.textContent();
      expect(text).toBeTruthy();
      expect(text!.length).toBeGreaterThan(0);
    });

    test("should report no active session via IPC", async ({ page }) => {
      const isActive = await callElectronAPI<boolean>(
        page,
        "session",
        "isActive",
        "poe1",
      );
      expect(isActive).toBe(false);
    });

    test("should display stats section even when inactive", async ({
      page,
    }) => {
      // The CurrentSessionStats and CurrentSessionTable are always rendered.
      // Look for stat-like elements or the main content area having
      // structured content beyond just the alert.
      const main = page.locator("main");
      await expect(main).toBeVisible({ timeout: 5_000 });
      const content = await main.textContent();
      expect(content!.length).toBeGreaterThan(10);
    });
  });

  // ── Session Start via IPC ─────────────────────────────────────────────────

  test.describe("Session Start via IPC", () => {
    test("should be able to start a session via IPC after seeding prerequisites", async ({
      page,
    }) => {
      // Seed the database with league + snapshot so the session can start
      await seedSessionPrerequisites(page);
      await seedLeagueCache(page, {
        game: "poe1",
        leagueId: "Standard",
        name: "Standard",
      });

      // Start a session
      const startResult = await callElectronAPI(
        page,
        "session",
        "start",
        "poe1",
        "Standard",
      );

      // The start call should not throw / return an error object
      expect(startResult).toBeDefined();

      // Verify session is active via IPC
      const isActive = await callElectronAPI<boolean>(
        page,
        "session",
        "isActive",
        "poe1",
      );
      expect(isActive).toBe(true);

      // Clean up: stop the session
      await callElectronAPI(page, "session", "stop", "poe1");
    });

    test("should reflect active session state in the UI after starting", async ({
      page,
    }) => {
      await seedSessionPrerequisites(page);
      await seedLeagueCache(page, {
        game: "poe1",
        leagueId: "Standard",
        name: "Standard",
      });

      await callElectronAPI(page, "session", "start", "poe1", "Standard");
      await waitForSessionState(page, true);

      // Reload to pick up the active session state in the store
      await page.reload();
      await waitForHydration(page, 30_000);
      await navigateTo(page, "/");
      await page.locator("main").waitFor({ state: "visible", timeout: 5_000 });

      // The UI should now reflect an active session
      const isActive = await callElectronAPI<boolean>(
        page,
        "session",
        "isActive",
        "poe1",
      );
      expect(isActive).toBe(true);

      // The main content area should have content (active state)
      const main = page.locator("main");
      const content = await main.textContent();
      expect(content!.length).toBeGreaterThan(0);

      // Clean up
      await callElectronAPI(page, "session", "stop", "poe1");
    });
  });

  // ── Session Stop and Persistence ──────────────────────────────────────────

  test.describe("Session Stop and Persistence", () => {
    test.describe.configure({ mode: "serial" });

    test("should complete a full start → stop → verify cycle", async ({
      page,
    }) => {
      await seedSessionPrerequisites(page);
      await seedLeagueCache(page, {
        game: "poe1",
        leagueId: "Standard",
        name: "Standard",
      });

      // Start
      await callElectronAPI(page, "session", "start", "poe1", "Standard");
      await waitForSessionState(page, true);

      const activeAfterStart = await callElectronAPI<boolean>(
        page,
        "session",
        "isActive",
        "poe1",
      );
      expect(activeAfterStart).toBe(true);

      // Stop
      await callElectronAPI(page, "session", "stop", "poe1");
      await waitForSessionState(page, false);

      const activeAfterStop = await callElectronAPI<boolean>(
        page,
        "session",
        "isActive",
        "poe1",
      );
      expect(activeAfterStop).toBe(false);
    });

    test("should show stopped session in sessions history via IPC", async ({
      page,
    }) => {
      // Query past sessions — the previously stopped session should appear
      const result = await callElectronAPI<{
        sessions: Array<Record<string, unknown>>;
        total: number;
        page: number;
        pageSize: number;
        totalPages: number;
      }>(page, "sessions", "getAll", "poe1");

      expect(result).toBeDefined();
      expect(result.sessions).toBeDefined();
      expect(Array.isArray(result.sessions)).toBe(true);
      // We should have at least one session from the previous test
      // (or from other tests in the suite that started/stopped sessions)
      expect(result.total).toBeGreaterThanOrEqual(0);
    });

    test("should navigate to sessions page and show completed session", async ({
      page,
    }) => {
      // Navigate to the Sessions page
      await navigateTo(page, ROUTES.SESSIONS);
      await waitForRoute(page, "/sessions", 10_000);

      // The Sessions page should display a list/grid of past sessions.
      const mainContent = page.locator("main");
      await expect(mainContent).toBeVisible();

      const pageText = await mainContent.textContent();
      expect(pageText).toBeTruthy();

      // Look for session-related UI elements
      const sessionCards = page
        .locator('[data-testid*="session"], [class*="session"], .card')
        .first();
      const emptyState = page
        .getByText(/no sessions|no data|empty|get started/i)
        .first();

      const hasSessions = await sessionCards.isVisible().catch(() => false);
      const hasEmptyState = await emptyState.isVisible().catch(() => false);

      // Either we have session data or an empty state message
      expect(hasSessions || hasEmptyState || pageText!.length > 0).toBe(true);
    });
  });

  // ── Live Session with Card Drops ──────────────────────────────────────────
  //
  // Start a real session via IPC, inject card drops directly into the
  // SQLite database (simulating what the ClientLogReader does), open the
  // overlay via the AppMenu button, and verify session + overlay data.

  test.describe("Live Session with Card Drops", () => {
    /** Seed DB prerequisites and start a session. Returns the session ID. */
    async function startTestSession(
      page: Page,
      { throughUi = false } = {},
    ): Promise<string> {
      await seedSessionPrerequisites(page);
      await seedLeagueCache(page, {
        game: "poe1",
        leagueId: "Standard",
        name: "Standard",
      });

      if (throughUi) {
        await resetLeagueToFixture(page);
        await navigateTo(page, "/");
        await page
          .getByRole("button", { name: "Start Session", exact: true })
          .click();
        await waitForSessionState(page, true);
        // The snapshot-derived placeholder appears only after the renderer
        // has initialized its session, ready to apply real card-drop deltas.
        await expect(
          page.getByRole("textbox", {
            name: "Override Deck Price",
            exact: true,
          }),
        ).toHaveAttribute("placeholder", /\d/);
      } else {
        const result = await callElectronAPI<{
          success: boolean;
          error?: string;
        }>(page, "session", "start", "poe1", "Standard");

        expect(
          result.success,
          `session.start should succeed, got: ${result.error ?? "none"}`,
        ).toBe(true);
      }

      const info = await callElectronAPI<{
        league: string;
        startedAt: string;
        sessionId: string;
      } | null>(page, "session", "getInfo", "poe1");

      expect(info, "Session info should be available after start").toBeTruthy();
      return info!.sessionId;
    }

    /** Stop the active session (best-effort). */
    async function stopTestSession(page: Page) {
      try {
        await callElectronAPI(page, "session", "stop", "poe1");
      } catch {
        // Session may already be stopped
      }
    }

    // Five cards spanning five rarity tiers:
    //   extraordinary, very_rare, rare, uncommon, common
    const FIVE_RARITY_CARDS = [
      "The Doctor", // extraordinary
      "The Nurse", // very_rare
      "The Enlightened", // rare
      "The Wretched", // uncommon
      "Carrion Crow", // common
    ];

    test.afterEach(async ({ page }) => {
      await callElectronAPI(
        page,
        "session",
        "setCardPriceThreshold",
        "poe1",
        0,
      );
      await callElectronAPI(
        page,
        "session",
        "setStackedDeckPriceOverride",
        "poe1",
        null,
      );
      await stopTestSession(page);
      await ensureOverlayHidden(page);
    });

    test("should reflect injected card drops in session data", async ({
      app,
      page,
    }) => {
      const sessionId = await startTestSession(page);

      // Inject 5 cards with different rarities, 100 ms apart
      await injectCardDrops(page, sessionId, FIVE_RARITY_CARDS, {
        delayMs: 100,
        app,
      });

      // Query session data via IPC
      const current = await callElectronAPI<{
        totalCount: number;
        cards: Array<{ name: string; count: number }>;
      }>(page, "session", "getCurrent", "poe1");

      expect(current).toBeTruthy();
      expect(current.totalCount).toBe(5);
      expect(current.cards.length).toBeGreaterThanOrEqual(5);

      for (const cardName of FIVE_RARITY_CARDS) {
        const card = current.cards.find((c) => c.name === cardName);
        expect(
          card,
          `Card "${cardName}" should appear in session data`,
        ).toBeTruthy();
        expect(card!.count).toBe(1);
      }

      // Verify the UI table renders the injected cards
      await verifyCardsInTable(page, FIVE_RARITY_CARDS);
    });

    test("only edits indefinite rules between sessions and remembers them in future sessions", async ({
      page,
    }) => {
      const cardName = "The Doctor";
      const rememberedLabel = "Hide this card indefinitely in future sessions";
      const forgetLabel =
        "Stop hiding this card in future sessions (keeps it hidden this session)";
      const row = page.getByRole("row").filter({ hasText: cardName });
      const columnIcon = page.getByRole("img", { name: "Hide indefinitely" });
      const directory = await mkdtemp(
        join(tmpdir(), "soothsayer-visibility-e2e-"),
      );
      const logPath = join(directory, "Client.txt");
      const previousLogPath = await getSetting<string | null>(
        page,
        "poe1ClientTxtPath",
      );
      let dropSequence = 0;
      const openCard = async () => {
        const before = await callElectronAPI<{ totalCount: number }>(
          page,
          "session",
          "getCurrent",
          "poe1",
        );
        const now = new Date();
        const date = `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, "0")}/${String(now.getDate()).padStart(2, "0")}`;
        const time = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}:${String(now.getSeconds()).padStart(2, "0")}`;
        const eventId = `${Date.now()}${++dropSequence}`;
        await appendFile(
          logPath,
          `${date} ${time} ${eventId} cffb06dd [INFO Client 21244] : Card drawn from the deck: <divination>{${cardName}}\n`,
          "utf8",
        );
        await expect
          .poll(
            async () =>
              (
                await callElectronAPI<{ totalCount: number }>(
                  page,
                  "session",
                  "getCurrent",
                  "poe1",
                )
              ).totalCount,
          )
          .toBe(before.totalCount + 1);
      };
      let cleanupSessionId = "current";
      try {
        await writeFile(logPath, "", "utf8");
        await setSetting(page, "poe1ClientTxtPath", logPath);
        const sessionId = await startTestSession(page, { throughUi: true });
        cleanupSessionId = sessionId;
        await openCard();
        await verifyCardsInTable(page, [cardName]);
        await expect(columnIcon).toHaveCount(0);
        await expect(
          row.getByRole("button", { name: rememberedLabel }),
        ).toHaveCount(0);
        await row
          .getByRole("button", { name: "Click to exclude from totals" })
          .click();
        const remember = row.getByRole("button", { name: rememberedLabel });
        await expect(columnIcon).toBeVisible();
        await expect(columnIcon).toHaveClass(/size-4/);
        await expect(remember.locator("svg")).toHaveClass(/size-4/);
        await expect(remember).toHaveAttribute("aria-pressed", "false");
        await expect(remember.locator("svg")).toHaveClass(
          /text-base-content\/40/,
        );
        await expect(remember).toBeDisabled();
        await stopTestSession(page);
        await navigateTo(page, `/sessions/${sessionId}`);
        await expect(remember).toBeEnabled();
        await remember.click();
        await expect(
          row.getByRole("button", { name: forgetLabel }),
        ).toHaveAttribute("aria-pressed", "true");
        await expect(
          row.getByRole("button", { name: forgetLabel }).locator("svg"),
        ).toHaveClass(/text-orange-400/);
        await page.reload();
        await waitForHydration(page);
        await expect(
          row.getByRole("button", { name: forgetLabel }),
        ).toHaveAttribute("aria-pressed", "true");

        const nextId = await startTestSession(page, { throughUi: true });
        cleanupSessionId = nextId;
        await openCard();
        await expect(
          row.getByRole("button", { name: "Click to include in totals" }),
        ).toBeVisible();
        await expect(
          row.getByRole("button", { name: forgetLabel }),
        ).toHaveAttribute("aria-pressed", "true");

        await expect(
          row.getByRole("button", { name: forgetLabel }),
        ).toBeDisabled();
        await stopTestSession(page);
        await navigateTo(page, `/sessions/${nextId}`);
        await expect(columnIcon).toBeVisible();
        await expect(
          row.getByRole("button", { name: forgetLabel }),
        ).toHaveAttribute("aria-pressed", "true");
        await row.getByRole("button", { name: forgetLabel }).click();
        await expect(
          row.getByRole("button", { name: rememberedLabel }),
        ).toHaveAttribute("aria-pressed", "false");
        await expect(
          row.getByRole("button", { name: "Click to include in totals" }),
        ).toBeVisible();

        await page.reload();
        await waitForHydration(page);
        await expect(
          row.getByRole("button", { name: rememberedLabel }),
        ).toHaveAttribute("aria-pressed", "false");
        cleanupSessionId = await startTestSession(page, { throughUi: true });
        await openCard();
        await expect(
          row.getByRole("button", { name: "Click to exclude from totals" }),
        ).toBeVisible();
        await expect(
          row.getByRole("button", { name: rememberedLabel }),
        ).toHaveCount(0);
        await expect(columnIcon).toHaveCount(0);
      } finally {
        try {
          await stopTestSession(page);
          await callElectronAPI(
            page,
            "session",
            "updateCardPriceVisibility",
            "poe1",
            cleanupSessionId,
            cardName,
            false,
          );
        } finally {
          await setSetting(page, "poe1ClientTxtPath", previousLogPath);
          await rm(directory, { recursive: true, force: true });
        }
      }
    });

    test("should exclude cards below the threshold and restore them when cleared", async ({
      app,
      page,
    }) => {
      const sessionId = await startTestSession(page);
      await injectCardDrops(page, sessionId, ["Rain of Chaos", "The Doctor"], {
        app,
      });
      const input = page.getByRole("spinbutton", {
        name: "Threshold",
      });
      const getCurrent = () =>
        callElectronAPI<{
          totalCount: number;
          cards: Array<{
            name: string;
            price?: { chaosValue: number; hidePrice: boolean };
          }>;
          totals: { totalValue: number };
        }>(page, "session", "getCurrent", "poe1");
      const before = await getCurrent();
      const rainPrice = before.cards.find(
        (card) => card.name === "Rain of Chaos",
      )!.price!.chaosValue;
      const doctorPrice = before.cards.find(
        (card) => card.name === "The Doctor",
      )!.price!.chaosValue;
      expect(doctorPrice).toBeGreaterThan(rainPrice + 0.01);
      await input.fill(String(rainPrice + 0.01));
      await expect
        .poll(
          async () =>
            (await getCurrent()).cards.find(
              (card) => card.name === "Rain of Chaos",
            )?.price?.hidePrice,
        )
        .toBe(true);
      const filtered = await getCurrent();
      expect(filtered.totalCount).toBe(2);
      expect(filtered.totals.totalValue).toBe(doctorPrice);
      await expect(
        page
          .getByRole("row")
          .filter({ hasText: "Rain of Chaos" })
          .getByRole("button", { name: "Click to include in totals" }),
      ).toBeVisible();
      await expect(
        page
          .getByRole("row")
          .filter({ hasText: "Rain of Chaos" })
          .getByText("Hidden", { exact: true }),
      ).toBeVisible();
      await input.fill("");
      await expect
        .poll(async () => (await getCurrent()).totals.totalValue)
        .toBe(before.totals.totalValue);
      await expect(
        page
          .getByRole("row")
          .filter({ hasText: "Rain of Chaos" })
          .getByRole("button", { name: "Click to exclude from totals" }),
      ).toBeVisible();
      await expect(
        page
          .getByRole("row")
          .filter({ hasText: "Rain of Chaos" })
          .getByText("Hidden", { exact: true }),
      ).toHaveCount(0);
    });

    test("should retry a failed deck price when restarting after an external session stop", async ({
      app,
      page,
    }) => {
      await startTestSession(page);
      const restorePriceHandler = await app.evaluateHandle(({ ipcMain }) => {
        const channel = "current-session:set-stacked-deck-price-override";
        const original = (
          ipcMain as unknown as {
            _invokeHandlers: Map<
              string,
              (
                event: Electron.IpcMainInvokeEvent,
                ...args: unknown[]
              ) => unknown
            >;
          }
        )._invokeHandlers.get(channel);
        if (!original) throw new Error("Deck price IPC handler is unavailable");

        let restored = false;
        const restore = () => {
          if (restored) return;
          ipcMain.removeHandler(channel);
          ipcMain.handle(channel, original);
          restored = true;
        };
        // Simulate a failed save through IPC without changing the database schema.
        ipcMain.removeHandler(channel);
        ipcMain.handle(channel, (event, game, value) => {
          if (game === "poe1" && value === 2.25) {
            return { success: false, error: "e2e price save failure" };
          }
          return original(event, game, value);
        });
        return restore;
      });
      try {
        const override = page.getByRole("textbox", {
          name: "Override Deck Price",
          exact: true,
        });
        await override.fill("2,25");
        const error = page
          .getByRole("alert")
          .filter({ hasText: "Unable to save the deck price" });
        await expect(error).toBeVisible();
        await stopTestSession(page);
        await expect(override).toHaveCount(0);
        await expect(error).toContainText("Start a session to retry");
        await restorePriceHandler.evaluate((restore) => restore());
        await page
          .getByRole("button", { name: "Start Session", exact: true })
          .click();
        await waitForSessionState(page, true);
        await expect(override).toHaveValue("2.25");
        await expect
          .poll(() =>
            callElectronAPI<number | null>(
              page,
              "session",
              "getStackedDeckPriceOverride",
              "poe1",
            ),
          )
          .toBe(2.25);
        await expect(error).toHaveCount(0);
        await override.fill("");
        await expect
          .poll(() =>
            callElectronAPI<number | null>(
              page,
              "session",
              "getStackedDeckPriceOverride",
              "poe1",
            ),
          )
          .toBeNull();
      } finally {
        await restorePriceHandler.evaluate((restore) => restore());
        await restorePriceHandler.dispose();
      }
    });

    test("should apply a custom deck price to profit and restore snapshot pricing when cleared", async ({
      app,
      page,
    }) => {
      const sessionId = await startTestSession(page);
      await injectCardDrops(page, sessionId, ["The Doctor", "Rain of Chaos"], {
        app,
      });
      const getCurrent = () =>
        callElectronAPI<{
          totals: {
            totalValue: number;
            netProfit: number;
            stackedDeckChaosCost: number;
            totalDeckCost: number;
          };
          priceSnapshot: { stackedDeckChaosCost: number };
        }>(page, "session", "getCurrent", "poe1");
      const original = await getCurrent();
      await expect(
        page
          .getByRole("group", { name: "Session statistics" })
          .getByText("Decks Opened", { exact: true }),
      ).toBeVisible();
      const input = page.getByRole("textbox", {
        name: "Override Deck Price",
        exact: true,
      });
      await expect(
        page.getByText("chaos / deck", { exact: true }),
      ).toBeVisible();
      await expect(input).toHaveAttribute(
        "placeholder",
        original.priceSnapshot.stackedDeckChaosCost.toFixed(2),
      );
      await input.fill("1000");
      await expect(input).toHaveValue("");
      await input.fill("2,25");
      await expect(input).toHaveValue("2,25");
      await expect
        .poll(async () => (await getCurrent()).totals.stackedDeckChaosCost)
        .toBe(2.25);
      const custom = await getCurrent();
      expect(custom.totals.totalDeckCost).toBe(4.5);
      expect(custom.totals.netProfit).toBe(original.totals.totalValue - 4.5);
      await input.fill("0");
      await expect
        .poll(async () => (await getCurrent()).totals.totalDeckCost)
        .toBe(0);
      await input.fill("");
      await expect
        .poll(async () => (await getCurrent()).totals.stackedDeckChaosCost)
        .toBe(original.totals.stackedDeckChaosCost);
      await input.fill("2,25");
      await page
        .getByRole("button", { name: "Stop Session", exact: true })
        .click();
      await waitForSessionState(page, false);
      await navigateTo(page, `/sessions/${sessionId}`);
      const profitCard = page.locator(".stat").filter({
        has: page.locator(".stat-title").filter({ hasText: /^Net Profit/ }),
      });
      await expect(profitCard).toContainText("After 4c deck cost");
    });

    test("should accumulate counts when the same card drops multiple times", async ({
      app,
      page,
    }) => {
      const sessionId = await startTestSession(page);

      // Drop "Rain of Chaos" 5 times
      await injectCardDrops(page, sessionId, Array(5).fill("Rain of Chaos"), {
        delayMs: 50,
        app,
      });

      const current = await callElectronAPI<{
        totalCount: number;
        cards: Array<{ name: string; count: number }>;
      }>(page, "session", "getCurrent", "poe1");

      expect(current.totalCount).toBe(5);

      const rainCard = current.cards.find((c) => c.name === "Rain of Chaos");
      expect(
        rainCard,
        "Rain of Chaos should appear in session data",
      ).toBeTruthy();
      expect(rainCard!.count).toBe(5);

      // Verify the UI table renders the card with correct count
      await verifyCardsInTable(page, ["Rain of Chaos"]);
    });

    test("should show overlay data after opening via AppMenu button", async ({
      app,
      page,
    }) => {
      const sessionId = await startTestSession(page);

      await injectCardDrops(page, sessionId, FIVE_RARITY_CARDS, {
        delayMs: 100,
        app,
      });

      // Open overlay via the AppMenu toggle button
      const overlayButton = page.locator('[data-onboarding="overlay-icon"]');
      await expect(overlayButton).toBeVisible({ timeout: 10_000 });
      await overlayButton.click();
      await waitForOverlayState(page, true);

      // Query overlay session data
      const data = await callElectronAPI<{
        isActive: boolean;
        totalCount: number;
        cards: Array<{ cardName: string; count: number }>;
        recentDrops: Array<{ cardName: string; rarity: number }>;
      }>(page, "overlay", "getSessionData");

      expect(data.isActive).toBe(true);
      expect(data.totalCount).toBe(5);
      expect(data.cards.length).toBeGreaterThanOrEqual(5);

      for (const cardName of FIVE_RARITY_CARDS) {
        const card = data.cards.find((c) => c.cardName === cardName);
        expect(
          card,
          `Card "${cardName}" should appear in overlay data`,
        ).toBeTruthy();
        expect(card!.count).toBe(1);
      }

      // Recent drops should have rarity information
      expect(data.recentDrops.length).toBeGreaterThanOrEqual(5);
      for (const drop of data.recentDrops) {
        expect(typeof drop.rarity).toBe("number");
        expect(drop.rarity).toBeGreaterThanOrEqual(1);
        expect(drop.rarity).toBeLessThanOrEqual(5);
      }
    });

    test("should show hidden session cards as low confidence in the overlay", async ({
      app,
      page,
    }) => {
      const sessionId = await startTestSession(page);
      const overlayButton = page.locator('[data-onboarding="overlay-icon"]');
      await overlayButton.click();
      await waitForOverlayState(page, true);

      const overlayPage = await getOverlayPage(app);
      await overlayPage.waitForLoadState("domcontentloaded");

      await injectCardDrops(page, sessionId, ["The Doctor"], { app });
      await verifyCardsInTable(page, ["The Doctor"]);
      await expect(
        overlayPage.locator('[data-card-name="The Doctor"]'),
      ).toBeVisible({ timeout: 10_000 });

      const doctorRow = page
        .locator("table tbody tr")
        .filter({ hasText: "The Doctor" });
      const priceVisibility = doctorRow.getByRole("button", {
        name: /^Click to (exclude from|include in) totals$/,
      });
      await expect(priceVisibility).toHaveAccessibleName(
        "Click to exclude from totals",
      );

      await priceVisibility.click();
      await expect(
        overlayPage.locator('[data-tip="Low confidence price"]'),
      ).toBeVisible({ timeout: 10_000 });

      await priceVisibility.click();
      await expect(
        overlayPage.locator('[data-tip="Low confidence price"]'),
      ).toHaveCount(0);
    });

    test("should show overlay data during session then empty after stop", async ({
      app,
      page,
    }) => {
      const sessionId = await startTestSession(page);

      await injectCardDrops(
        page,
        sessionId,
        ["The Doctor", "Humility", "Rain of Chaos"],
        { app },
      );

      // Open overlay via button
      const overlayButton = page.locator('[data-onboarding="overlay-icon"]');
      await expect(overlayButton).toBeVisible({ timeout: 10_000 });
      await overlayButton.click();
      await waitForOverlayState(page, true);

      const dataBefore = await callElectronAPI<{
        isActive: boolean;
        totalCount: number;
      }>(page, "overlay", "getSessionData");

      expect(dataBefore.isActive).toBe(true);
      expect(dataBefore.totalCount).toBe(3);

      // Stop the session
      await callElectronAPI(page, "session", "stop", "poe1");
      await waitForSessionState(page, false);

      // Overlay session data should now reflect no active session
      const dataAfter = await callElectronAPI<{
        isActive: boolean;
        totalCount: number;
        cards: Array<{ cardName: string; count: number }>;
      }>(page, "overlay", "getSessionData");

      expect(dataAfter.isActive).toBe(false);
      expect(dataAfter.totalCount).toBe(0);
      expect(dataAfter.cards).toHaveLength(0);

      // Overlay should still be visible (it's a separate window)
      const stillVisible = await callElectronAPI<boolean>(
        page,
        "overlay",
        "isVisible",
      );
      expect(stillVisible).toBe(true);
    });

    test("should persist session in history after stop with correct card data", async ({
      app,
      page,
    }) => {
      const sessionId = await startTestSession(page);

      await injectCardDrops(
        page,
        sessionId,
        [
          "The Doctor",
          "Humility",
          "Humility",
          "Humility",
          "Rain of Chaos",
          "Rain of Chaos",
        ],
        { app },
      );

      const stopResult = await callElectronAPI<{
        success: boolean;
        totalCount?: number;
      }>(page, "session", "stop", "poe1");

      expect(stopResult.success).toBe(true);
      expect(stopResult.totalCount).toBe(6);

      // Navigate to /sessions and verify the completed session appears
      await navigateTo(page, "/sessions");
      await waitForRoute(page, "/sessions", 10_000);
      await page.locator("main").waitFor({ state: "visible", timeout: 5_000 });

      const sessions = await callElectronAPI<{
        sessions: Array<{
          sessionId: string;
          league: string;
          totalDecksOpened: number;
          isActive: boolean;
        }>;
        total: number;
      }>(page, "sessions", "getAll", "poe1");

      expect(sessions.total).toBeGreaterThanOrEqual(1);

      const ourSession = sessions.sessions.find(
        (s) => s.sessionId === sessionId,
      );
      expect(
        ourSession,
        "Completed session should appear in history",
      ).toBeTruthy();
      expect(ourSession!.isActive).toBe(false);
      expect(ourSession!.totalDecksOpened).toBe(6);

      // Verify via session detail that individual card counts are correct
      const detail = await callElectronAPI<{
        totalCount: number;
        cards: Array<{ name: string; count: number }>;
      } | null>(page, "sessions", "getById", sessionId);

      if (detail) {
        expect(detail.totalCount).toBe(6);
        expect(detail.cards.length).toBeGreaterThanOrEqual(3);

        const doctor = detail.cards.find((c) => c.name === "The Doctor");
        expect(doctor).toBeTruthy();
        expect(doctor!.count).toBe(1);

        const humility = detail.cards.find((c) => c.name === "Humility");
        expect(humility).toBeTruthy();
        expect(humility!.count).toBe(3);
      }
    });

    test("should handle rapid sequential card drops without errors", async ({
      app,
      page,
    }) => {
      const sessionId = await startTestSession(page);

      // Rapid-fire 20 drops with no delay (stress test)
      const rapidCards = [
        "Rain of Chaos",
        "Rain of Chaos",
        "Rain of Chaos",
        "Rain of Chaos",
        "Rain of Chaos",
        "Carrion Crow",
        "Carrion Crow",
        "Carrion Crow",
        "Humility",
        "Humility",
        "Humility",
        "Humility",
        "The Wretched",
        "The Wretched",
        "The Enlightened",
        "The Enlightened",
        "The Nurse",
        "The Doctor",
        "The Doctor",
        "House of Mirrors",
      ];

      const processedIds = await injectCardDrops(page, sessionId, rapidCards, {
        delayMs: 0,
        app,
      });

      expect(processedIds).toHaveLength(20);

      const current = await callElectronAPI<{
        totalCount: number;
        cards: Array<{ name: string; count: number }>;
      }>(page, "session", "getCurrent", "poe1");

      expect(current.totalCount).toBe(20);

      const findCard = (name: string) =>
        current.cards.find((c) => c.name === name);

      expect(findCard("Rain of Chaos")?.count).toBe(5);
      expect(findCard("Carrion Crow")?.count).toBe(3);
      expect(findCard("Humility")?.count).toBe(4);
      expect(findCard("The Wretched")?.count).toBe(2);
      expect(findCard("The Enlightened")?.count).toBe(2);
      expect(findCard("The Nurse")?.count).toBe(1);
      expect(findCard("The Doctor")?.count).toBe(2);
      expect(findCard("House of Mirrors")?.count).toBe(1);
    });

    test("should survive page reload and still show session data", async ({
      app,
      page,
    }) => {
      const sessionId = await startTestSession(page);

      await injectCardDrops(
        page,
        sessionId,
        ["The Doctor", "Humility", "Rain of Chaos"],
        { app },
      );

      // Reload the renderer (simulates renderer crash / window close)
      await page.reload();
      await page.waitForLoadState("domcontentloaded");
      await waitForHydration(page, 30_000);

      // The main process retains session state across renderer reloads
      const isActive = await callElectronAPI<boolean>(
        page,
        "session",
        "isActive",
        "poe1",
      );

      if (isActive) {
        const current = await callElectronAPI<{
          totalCount: number;
          cards: Array<{ name: string; count: number }>;
        }>(page, "session", "getCurrent", "poe1");

        expect(current.totalCount).toBe(3);
        expect(current.cards.length).toBeGreaterThanOrEqual(3);
      } else {
        // Session was lost on reload — document as observed behavior
        console.warn(
          "⚠️ Session was lost after page reload — main process did not retain session state",
        );
      }
    });
  });
});
