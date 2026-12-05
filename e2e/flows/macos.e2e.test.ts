import { expect, test } from "../helpers/electron-test";
import { resetSetup, setSetting } from "../helpers/ipc-helpers";
import { waitForHydration } from "../helpers/navigation";

test.describe("macOS integration", () => {
  test.skip(process.platform !== "darwin", "Apple Silicon macOS integration");

  test("restores the same main window on Dock activation", async ({
    app,
    page,
  }) => {
    await waitForHydration(page);
    expect(await page.evaluate(() => window.electron.platform)).toBe("darwin");
    const mainWindow = await app.browserWindow(page);
    const windowId = await mainWindow.evaluate((window) => {
      window.hide();
      return window.id;
    });
    await app.evaluate(({ app }) => app.emit("activate"));
    await expect
      .poll(() => mainWindow.evaluate((window) => window.isVisible()))
      .toBe(true);
    expect(await mainWindow.evaluate((window) => window.id)).toBe(windowId);
    expect(
      await app.evaluate(
        ({ BrowserWindow }) =>
          BrowserWindow.getAllWindows().filter(
            (window) => !window.webContents.getURL().includes("overlay.html"),
          ).length,
      ),
    ).toBe(1);
  });

  test("runs the native Mac process watcher", async ({ page }) => {
    await waitForHydration(page);
    await expect
      .poll(
        async () =>
          (await page.evaluate(() => window.electron.poeProcess.getSnapshot()))
            .status,
      )
      .toBe("watching");
  });

  test("configures the overlay for fullscreen Spaces", async ({
    app,
    page,
  }) => {
    await waitForHydration(page);
    await page.evaluate(() => window.electron.overlay.show());
    const options = await app.evaluate(({ BrowserWindow }) => {
      const overlay = BrowserWindow.getAllWindows().find((window) =>
        window.webContents.getURL().includes("overlay.html"),
      );
      return {
        allWorkspaces: overlay?.isVisibleOnAllWorkspaces(),
        fullscreenable: overlay?.isFullScreenable(),
        alwaysOnTop: overlay?.isAlwaysOnTop(),
      };
    });
    expect(options).toEqual({
      allWorkspaces: true,
      fullscreenable: false,
      alwaysOnTop: true,
    });
    await page.evaluate(() => window.electron.overlay.hide());
  });

  test("shows Mac log setup instructions", async ({ page }, testInfo) => {
    await waitForHydration(page);
    await resetSetup(page);
    await setSetting(page, "installedGames", ["poe1"]);
    await setSetting(page, "setupStep", 3);
    await page.reload();
    await expect(page.getByText("Finding your Mac client log:")).toBeVisible();
    await expect(page.getByText(/Command\+Shift\+G/)).toBeVisible();
    await expect(page.getByText(/C:\\Program Files/)).toHaveCount(0);
    await page.screenshot({ path: testInfo.outputPath("macos-setup.png") });
  });
});
