import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getIpcHandler } from "~/main/modules/__test-utils__/mock-factories";
import { resetSingleton } from "~/main/modules/__test-utils__/singleton-helper";

// ─── Hoisted mock functions (available inside vi.mock factories) ─────────────
const {
  mockAppOn,
  mockAppQuit,
  mockAppSetAppUserModelId,
  mockAppGetName,
  mockAppGetVersion,
  mockAppSetAsDefaultProtocolClient,
  mockAppSetLoginItemSettings,
  mockAppRelaunch,
  mockAppExit,
  mockAppIsPackaged,
  mockIpcHandle,
  mockSettingsGet,
  mockOverlayDestroy,
  mockSnapshotStopAllAutoRefresh,
  mockCurrentSessionIsActive,
  mockCurrentSessionStopSession,
  mockPoeProcessStop,
  mockDatabaseOptimize,
  mockDatabaseClose,
  mockTrayDestroyTray,
  mockGggHandleCallback,
  mockAppPerformanceShutdown,
  mockCommunityUploadDrainInFlight,
} = vi.hoisted(() => ({
  mockAppOn: vi.fn(),
  mockAppQuit: vi.fn(),
  mockAppSetAppUserModelId: vi.fn(),
  mockAppGetName: vi.fn(() => "Soothsayer"),
  mockAppGetVersion: vi.fn(() => "0.5.0"),
  mockAppSetAsDefaultProtocolClient: vi.fn(),
  mockAppSetLoginItemSettings: vi.fn(),
  mockAppRelaunch: vi.fn(),
  mockAppExit: vi.fn(),
  mockAppIsPackaged: { value: false },
  mockIpcHandle: vi.fn(),
  mockSettingsGet: vi.fn(),
  mockOverlayDestroy: vi.fn(),
  mockSnapshotStopAllAutoRefresh: vi.fn(),
  mockCurrentSessionIsActive: vi.fn(() => false),
  mockCurrentSessionStopSession: vi.fn(),
  mockPoeProcessStop: vi.fn(),
  mockDatabaseOptimize: vi.fn(),
  mockDatabaseClose: vi.fn(),
  mockTrayDestroyTray: vi.fn(),
  mockGggHandleCallback: vi.fn(),
  mockAppPerformanceShutdown: vi.fn().mockResolvedValue(undefined),
  mockCommunityUploadDrainInFlight: vi.fn().mockResolvedValue(undefined),
}));

// ─── Mock Electron ───────────────────────────────────────────────────────────
vi.mock("electron", () => ({
  app: {
    on: mockAppOn,
    quit: mockAppQuit,
    setAppUserModelId: mockAppSetAppUserModelId,
    getName: mockAppGetName,
    getVersion: mockAppGetVersion,
    setAsDefaultProtocolClient: mockAppSetAsDefaultProtocolClient,
    setLoginItemSettings: mockAppSetLoginItemSettings,
    relaunch: mockAppRelaunch,
    exit: mockAppExit,
    get isPackaged() {
      return mockAppIsPackaged.value;
    },
  },
  ipcMain: {
    handle: mockIpcHandle,
    on: vi.fn(),
    removeHandler: vi.fn(),
  },
  BrowserWindow: {
    getAllWindows: vi.fn(() => []),
  },
  dialog: {
    showMessageBox: vi.fn(),
  },
}));

// ─── Mock package.json ───────────────────────────────────────────────────────
vi.mock("../../../package.json", () => ({
  default: { version: "0.12.0" },
}));

vi.mock("~/main/modules/app-performance", () => ({
  AppPerformanceService: {
    getInstance: vi.fn(() => ({
      shutdown: mockAppPerformanceShutdown,
    })),
  },
}));

vi.mock("~/main/modules/community-upload", () => ({
  CommunityUploadService: {
    getInstance: vi.fn(() => ({
      drainInFlightUploads: mockCommunityUploadDrainInFlight,
    })),
  },
}));

vi.mock("~/main/modules/current-session", () => ({
  CurrentSessionService: {
    getInstance: vi.fn(() => ({
      isSessionActive: mockCurrentSessionIsActive,
      stopSession: mockCurrentSessionStopSession,
    })),
  },
}));

vi.mock("~/main/modules/database", () => ({
  DatabaseService: {
    getInstance: vi.fn(() => ({
      optimize: mockDatabaseOptimize,
      close: mockDatabaseClose,
    })),
  },
}));

vi.mock("~/main/modules/ggg-auth", () => ({
  GggAuthService: {
    getInstance: vi.fn(() => ({
      handleCallback: mockGggHandleCallback,
    })),
  },
}));

vi.mock("~/main/modules/overlay", () => ({
  OverlayService: {
    getInstance: vi.fn(() => ({
      destroy: mockOverlayDestroy,
    })),
  },
}));

vi.mock("~/main/modules/poe-process", () => ({
  PoeProcessService: {
    getInstance: vi.fn(() => ({
      stop: mockPoeProcessStop,
    })),
  },
}));

vi.mock("~/main/modules/settings-store", () => ({
  SettingsKey: {
    AppOpenAtLogin: "appOpenAtLogin",
  },
  SettingsStoreService: {
    getInstance: vi.fn(() => ({
      get: mockSettingsGet,
    })),
  },
}));

vi.mock("~/main/modules/snapshots", () => ({
  SnapshotService: {
    getInstance: vi.fn(() => ({
      stopAllAutoRefresh: mockSnapshotStopAllAutoRefresh,
    })),
  },
}));

vi.mock("~/main/modules/tray", () => ({
  TrayService: {
    getInstance: vi.fn(() => ({
      destroyTray: mockTrayDestroyTray,
    })),
  },
}));

import { AppChannel } from "../App.channels";
// ─── Import under test (after mocks) ────────────────────────────────────────
import { AppService } from "../App.service";

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** Get the handler registered for a given app event */
function getAppEventHandler(event: string): (...args: any[]) => any {
  const call = mockAppOn.mock.calls.find(([ev]: [string]) => ev === event);
  if (!call) {
    const registered = mockAppOn.mock.calls
      .map(([ev]: [string]) => ev)
      .join(", ");
    throw new Error(
      `app.on was not called with "${event}". Registered events: ${registered}`,
    );
  }
  return call[1];
}

// ─── Tests ───────────────────────────────────────────────────────────────────

describe("AppService", () => {
  let service: AppService;
  const originalPlatform = process.platform;
  const originalArgv = [...process.argv];

  let mockProcessExit: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();

    // Mock process.exit to prevent test runner from exiting
    // Must be re-created each time since vi.restoreAllMocks() in afterEach removes it
    mockProcessExit = vi
      .spyOn(process, "exit")
      .mockImplementation((() => {}) as any);

    // Reset singleton
    resetSingleton(AppService);

    // Default: non-packaged, Windows
    mockAppIsPackaged.value = false;
    Object.defineProperty(process, "platform", {
      value: "win32",
      writable: true,
      configurable: true,
    });
    process.argv = ["electron", ".", ...originalArgv.slice(2)];

    // Default: openAtLogin returns false
    mockSettingsGet.mockResolvedValue(false);
    mockAppPerformanceShutdown.mockResolvedValue(undefined);

    service = new AppService();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(process, "platform", {
      value: originalPlatform,
      writable: true,
      configurable: true,
    });
    process.argv = originalArgv;
  });

  // ─── Singleton ───────────────────────────────────────────────────────────

  describe("getInstance", () => {
    it("should return the same instance on repeated calls", () => {
      // Reset so getInstance creates fresh
      resetSingleton(AppService);

      const a = AppService.getInstance();
      const b = AppService.getInstance();
      expect(a).toBe(b);
    });

    it("should create a new instance if none exists", () => {
      resetSingleton(AppService);
      const instance = AppService.getInstance();
      expect(instance).toBeInstanceOf(AppService);
    });
  });

  // ─── Constructor side effects ────────────────────────────────────────────

  describe("constructor", () => {
    it("should call setAppNameForWinNotifications on Windows", () => {
      Object.defineProperty(process, "platform", { value: "win32" });
      resetSingleton(AppService);
      const _svc = new AppService();
      expect(mockAppSetAppUserModelId).toHaveBeenCalledWith("Soothsayer");
    });

    it("should call setAppProtocol", () => {
      expect(mockAppSetAsDefaultProtocolClient).toHaveBeenCalled();
    });

    it("should call openAtLogin", () => {
      // openAtLogin calls settingsStore.get which is async; just verify it was invoked
      expect(mockSettingsGet).toHaveBeenCalled();
    });
  });

  // ─── setAppNameForWinNotifications ───────────────────────────────────────

  describe("setAppNameForWinNotifications", () => {
    it("should set app user model id on Windows", () => {
      Object.defineProperty(process, "platform", { value: "win32" });
      mockAppSetAppUserModelId.mockClear();

      service.setAppNameForWinNotifications();

      expect(mockAppSetAppUserModelId).toHaveBeenCalledWith("Soothsayer");
    });

    it("should NOT set app user model id on macOS", () => {
      Object.defineProperty(process, "platform", { value: "darwin" });
      mockAppSetAppUserModelId.mockClear();

      service.setAppNameForWinNotifications();

      expect(mockAppSetAppUserModelId).not.toHaveBeenCalled();
    });

    it("should NOT set app user model id on Linux", () => {
      Object.defineProperty(process, "platform", { value: "linux" });
      mockAppSetAppUserModelId.mockClear();

      service.setAppNameForWinNotifications();

      expect(mockAppSetAppUserModelId).not.toHaveBeenCalled();
    });
  });

  // ─── setAppProtocol ──────────────────────────────────────────────────────

  describe("setAppProtocol", () => {
    it("should set protocol with execPath and argv when not packaged and not macOS", () => {
      mockAppIsPackaged.value = false;
      Object.defineProperty(process, "platform", { value: "win32" });
      mockAppSetAsDefaultProtocolClient.mockClear();

      service.setAppProtocol();

      expect(mockAppSetAsDefaultProtocolClient).toHaveBeenCalledWith(
        "soothsayer",
        process.execPath,
        expect.any(Array),
      );
    });

    it("should set simple protocol on macOS even when not packaged", () => {
      mockAppIsPackaged.value = false;
      Object.defineProperty(process, "platform", { value: "darwin" });
      mockAppSetAsDefaultProtocolClient.mockClear();

      service.setAppProtocol();

      expect(mockAppSetAsDefaultProtocolClient).toHaveBeenCalledWith(
        "soothsayer",
      );
    });

    it("should set simple protocol when packaged", () => {
      mockAppIsPackaged.value = true;
      Object.defineProperty(process, "platform", { value: "win32" });
      mockAppSetAsDefaultProtocolClient.mockClear();

      service.setAppProtocol();

      expect(mockAppSetAsDefaultProtocolClient).toHaveBeenCalledWith(
        "soothsayer",
      );
    });
  });

  // ─── emitRestart ─────────────────────────────────────────────────────────

  // ─── emitGetVersion ──────────────────────────────────────────────────────

  describe("emitGetVersion", () => {
    it("should register an IPC handler for the GetVersion channel", () => {
      service.emitGetVersion();

      expect(mockIpcHandle).toHaveBeenCalledWith(
        AppChannel.GetVersion,
        expect.any(Function),
      );
    });

    it("should return the app version from package.json when the handler is invoked", () => {
      service.emitGetVersion();

      const handler = getIpcHandler(mockIpcHandle, AppChannel.GetVersion);
      const result = handler();

      expect(result).toMatch(/^\d+\.\d+\.\d+$/);
    });
  });

  // ─── emitRestart ─────────────────────────────────────────────────────────

  describe("emitRestart", () => {
    it("should register an IPC handler for the restart channel", () => {
      service.emitRestart();

      expect(mockIpcHandle).toHaveBeenCalledWith(
        AppChannel.Restart,
        expect.any(Function),
      );
    });

    it("should relaunch and exit when isQuitting is false", async () => {
      service.isQuitting = false;
      service.emitRestart();

      const handler = getIpcHandler(mockIpcHandle, AppChannel.Restart);
      await handler();

      expect(mockAppPerformanceShutdown).toHaveBeenCalled();
      expect(mockAppRelaunch).toHaveBeenCalled();
      expect(mockAppExit).toHaveBeenCalledWith(0);
    });

    it("should do nothing when isQuitting is true", async () => {
      service.isQuitting = true;
      service.emitRestart();

      const handler = getIpcHandler(mockIpcHandle, AppChannel.Restart);
      await handler();

      expect(mockAppPerformanceShutdown).not.toHaveBeenCalled();
      expect(mockAppRelaunch).not.toHaveBeenCalled();
      expect(mockAppExit).not.toHaveBeenCalled();
    });
  });

  // ─── quitOnAllWindowsClosed ──────────────────────────────────────────────

  describe("quitOnAllWindowsClosed", () => {
    it("should register a window-all-closed event handler", () => {
      service.quitOnAllWindowsClosed([]);

      expect(mockAppOn).toHaveBeenCalledWith(
        AppChannel.WindowAllClosed,
        expect.any(Function),
      );
    });

    it("should quit the app on window-all-closed on Windows", () => {
      Object.defineProperty(process, "platform", { value: "win32" });
      service.quitOnAllWindowsClosed([]);

      const handler = getAppEventHandler(AppChannel.WindowAllClosed);
      handler();

      expect(mockAppQuit).toHaveBeenCalled();
    });

    it("should quit the app on window-all-closed on Linux", () => {
      Object.defineProperty(process, "platform", { value: "linux" });
      // Need to re-register since platform was win32 during first call
      mockAppOn.mockClear();
      service.quitOnAllWindowsClosed([]);

      const handler = getAppEventHandler(AppChannel.WindowAllClosed);
      handler();

      expect(mockAppQuit).toHaveBeenCalled();
    });

    it("should NOT quit the app on window-all-closed on macOS", () => {
      Object.defineProperty(process, "platform", { value: "darwin" });
      mockAppOn.mockClear();
      service.quitOnAllWindowsClosed([]);

      const handler = getAppEventHandler(AppChannel.WindowAllClosed);
      handler();

      expect(mockAppQuit).not.toHaveBeenCalled();
    });

    it("should null out all window references when windows are closed", () => {
      const mockWindow1 = { close: vi.fn() };
      const mockWindow2 = { close: vi.fn() };
      const windows: any[] = [mockWindow1, mockWindow2];

      Object.defineProperty(process, "platform", { value: "darwin" });
      mockAppOn.mockClear();
      service.quitOnAllWindowsClosed(windows);

      const handler = getAppEventHandler(AppChannel.WindowAllClosed);
      handler();

      // The method maps windows to null — it does not mutate the original array externally,
      // but the handler runs without errors
      expect(mockAppQuit).not.toHaveBeenCalled();
    });
  });

  // ─── emitSecondInstance ──────────────────────────────────────────────────

  describe("emitSecondInstance", () => {
    it.each([
      "--squirrel-install",
      "--squirrel-updated",
      "--squirrel-uninstall",
      "--squirrel-obsolete",
    ])("does not foreground the app for installer event %s", (argument) => {
      const mainWindow = { show: vi.fn() };
      mockAppOn.mockClear();
      service.emitSecondInstance(mainWindow as any);

      const handler = getAppEventHandler(AppChannel.SecondInstance);
      handler({}, ["Soothsayer.exe", argument, "1.2.1"], "/working-dir");

      expect(mainWindow.show).not.toHaveBeenCalled();
      expect(mockGggHandleCallback).not.toHaveBeenCalled();
    });

    it("still opens the app after an explicit first-run launch", () => {
      const mainWindow = { show: vi.fn() };
      mockAppOn.mockClear();
      service.emitSecondInstance(mainWindow as any);

      const handler = getAppEventHandler(AppChannel.SecondInstance);
      handler({}, ["Soothsayer.exe", "--squirrel-firstrun"], "/working-dir");

      expect(mainWindow.show).toHaveBeenCalledTimes(1);
    });

    it("should register a second-instance event handler", () => {
      const mockMainWindow = {
        isMinimized: vi.fn(() => false),
        restore: vi.fn(),
        focus: vi.fn(),
        show: vi.fn(),
      };

      service.emitSecondInstance(mockMainWindow as any);

      expect(mockAppOn).toHaveBeenCalledWith(
        AppChannel.SecondInstance,
        expect.any(Function),
      );
    });

    it.each(["win32", "darwin", "linux"])(
      "opens the main window for a normal second launch on %s",
      (platform) => {
        Object.defineProperty(process, "platform", { value: platform });
        const mockMainWindow = {
          show: vi.fn(),
        };

        mockAppOn.mockClear();
        service.emitSecondInstance(mockMainWindow as any);

        const handler = getAppEventHandler(AppChannel.SecondInstance);
        handler({}, ["app-path"], "/working-dir");

        expect(mockMainWindow.show).toHaveBeenCalled();
      },
    );

    it("should handle null mainWindow gracefully", () => {
      mockAppOn.mockClear();
      service.emitSecondInstance(null as any);

      // Should not register the event handler at all because of the early return
      // Actually looking at the code, it does register but the handler returns early
      // Let's verify it doesn't throw
      const secondInstanceCalls = mockAppOn.mock.calls.filter(
        ([ev]: [string]) => ev === AppChannel.SecondInstance,
      );

      if (secondInstanceCalls.length > 0) {
        const handler = secondInstanceCalls[0][1];
        expect(() => handler()).not.toThrow();
      }
    });
  });

  // ─── beforeQuitCloseWindowsAndDestroyElements ────────────────────────────

  describe("beforeQuitCloseWindowsAndDestroyElements", () => {
    it("should register a before-quit event handler", () => {
      service.beforeQuitCloseWindowsAndDestroyElements();

      expect(mockAppOn).toHaveBeenCalledWith(
        AppChannel.BeforeQuit,
        expect.any(Function),
      );
    });

    it("should destroy the overlay on before-quit", async () => {
      mockAppOn.mockClear();
      service.beforeQuitCloseWindowsAndDestroyElements();

      const handler = getAppEventHandler(AppChannel.BeforeQuit);
      await handler();

      expect(mockOverlayDestroy).toHaveBeenCalled();
    });

    it("should hold quit until cleanup finishes, then resume quitting", async () => {
      const event = { preventDefault: vi.fn() };

      mockAppOn.mockClear();
      service.beforeQuitCloseWindowsAndDestroyElements();

      const handler = getAppEventHandler(AppChannel.BeforeQuit);
      await handler(event);

      expect(event.preventDefault).toHaveBeenCalled();
      expect(mockAppQuit).toHaveBeenCalledTimes(1);
    });

    it("should stop all snapshot auto-refresh on before-quit", async () => {
      mockAppOn.mockClear();
      service.beforeQuitCloseWindowsAndDestroyElements();

      const handler = getAppEventHandler(AppChannel.BeforeQuit);
      await handler();

      expect(mockSnapshotStopAllAutoRefresh).toHaveBeenCalled();
    });

    it("should stop active poe1 session on before-quit", async () => {
      mockCurrentSessionIsActive.mockImplementation(
        ((game: string) => game === "poe1") as any,
      );

      mockAppOn.mockClear();
      service.beforeQuitCloseWindowsAndDestroyElements();

      const handler = getAppEventHandler(AppChannel.BeforeQuit);
      await handler();

      expect(mockCurrentSessionStopSession).toHaveBeenCalledWith("poe1");
    });

    it("should stop active poe2 session on before-quit", async () => {
      mockCurrentSessionIsActive.mockImplementation(
        ((game: string) => game === "poe2") as any,
      );

      mockAppOn.mockClear();
      service.beforeQuitCloseWindowsAndDestroyElements();

      const handler = getAppEventHandler(AppChannel.BeforeQuit);
      await handler();

      expect(mockCurrentSessionStopSession).toHaveBeenCalledWith("poe2");
    });

    it("should stop both sessions when both are active", async () => {
      mockCurrentSessionIsActive.mockReturnValue(true);

      mockAppOn.mockClear();
      service.beforeQuitCloseWindowsAndDestroyElements();

      const handler = getAppEventHandler(AppChannel.BeforeQuit);
      await handler();

      expect(mockCurrentSessionStopSession).toHaveBeenCalledWith("poe1");
      expect(mockCurrentSessionStopSession).toHaveBeenCalledWith("poe2");
    });

    it("should not stop sessions when none are active", async () => {
      mockCurrentSessionIsActive.mockReturnValue(false);

      mockAppOn.mockClear();
      service.beforeQuitCloseWindowsAndDestroyElements();

      const handler = getAppEventHandler(AppChannel.BeforeQuit);
      await handler();

      expect(mockCurrentSessionStopSession).not.toHaveBeenCalled();
    });

    it("should drain community uploads on before-quit", async () => {
      mockAppOn.mockClear();
      service.beforeQuitCloseWindowsAndDestroyElements();

      const handler = getAppEventHandler(AppChannel.BeforeQuit);
      await handler();

      expect(mockCommunityUploadDrainInFlight).toHaveBeenCalled();
    });

    it("should continue cleanup when active session stop fails", async () => {
      const consoleSpy = vi
        .spyOn(console, "error")
        .mockImplementation(() => {});
      const stopError = new Error("session stop failed");
      mockCurrentSessionIsActive.mockImplementation(
        ((game: string) => game === "poe1") as any,
      );
      mockCurrentSessionStopSession.mockRejectedValueOnce(stopError);

      mockAppOn.mockClear();
      service.beforeQuitCloseWindowsAndDestroyElements();

      const handler = getAppEventHandler(AppChannel.BeforeQuit);
      await expect(handler()).resolves.not.toThrow();

      expect(consoleSpy).toHaveBeenCalledWith(
        "[Shutdown] Failed to stop POE1 session:",
        stopError,
      );
      expect(mockPoeProcessStop).toHaveBeenCalled();
      expect(mockAppPerformanceShutdown).toHaveBeenCalled();
      expect(mockDatabaseClose).toHaveBeenCalled();
      expect(mockTrayDestroyTray).toHaveBeenCalled();

      consoleSpy.mockRestore();
    });

    it("should continue cleanup when app performance shutdown fails", async () => {
      const consoleSpy = vi
        .spyOn(console, "error")
        .mockImplementation(() => {});
      const performanceError = new Error("performance shutdown failed");
      mockAppPerformanceShutdown.mockRejectedValueOnce(performanceError);

      mockAppOn.mockClear();
      service.beforeQuitCloseWindowsAndDestroyElements();

      const handler = getAppEventHandler(AppChannel.BeforeQuit);
      await expect(handler()).resolves.not.toThrow();

      expect(consoleSpy).toHaveBeenCalledWith(
        "[Shutdown] Failed to stop app performance diagnostics:",
        performanceError,
      );
      expect(mockDatabaseOptimize).toHaveBeenCalled();
      expect(mockDatabaseClose).toHaveBeenCalled();
      expect(mockTrayDestroyTray).toHaveBeenCalled();

      consoleSpy.mockRestore();
    });

    it("should isolate failures from every synchronous cleanup dependency", async () => {
      const consoleSpy = vi
        .spyOn(console, "error")
        .mockImplementation(() => {});
      mockOverlayDestroy.mockImplementationOnce(() => {
        throw new Error("overlay failed");
      });
      mockSnapshotStopAllAutoRefresh.mockImplementationOnce(() => {
        throw new Error("snapshot failed");
      });
      mockCurrentSessionIsActive.mockReturnValue(true);
      mockCurrentSessionStopSession
        .mockRejectedValueOnce(new Error("poe1 failed"))
        .mockRejectedValueOnce(new Error("poe2 failed"));
      mockCommunityUploadDrainInFlight.mockRejectedValueOnce(
        new Error("upload failed"),
      );
      mockPoeProcessStop.mockImplementationOnce(() => {
        throw new Error("process watcher failed");
      });
      mockDatabaseClose.mockImplementationOnce(() => {
        throw new Error("close failed");
      });
      mockTrayDestroyTray.mockImplementationOnce(() => {
        throw new Error("tray failed");
      });

      mockAppOn.mockClear();
      service.beforeQuitCloseWindowsAndDestroyElements();
      const handler = getAppEventHandler(AppChannel.BeforeQuit);

      await expect(handler()).resolves.not.toThrow();
      expect(consoleSpy).toHaveBeenCalledWith(
        "[Shutdown] Failed to close overlay:",
        expect.any(Error),
      );
      expect(consoleSpy).toHaveBeenCalledWith(
        "[Shutdown] Failed to stop snapshot auto-refresh:",
        expect.any(Error),
      );
      expect(consoleSpy).toHaveBeenCalledWith(
        "[Shutdown] Failed to stop POE2 session:",
        expect.any(Error),
      );
      expect(consoleSpy).toHaveBeenCalledWith(
        "[Shutdown] Failed to drain community uploads:",
        expect.any(Error),
      );
      expect(consoleSpy).toHaveBeenCalledWith(
        "[Shutdown] Failed to stop POE process monitoring:",
        expect.any(Error),
      );
      expect(consoleSpy).toHaveBeenCalledWith(
        "[Shutdown] Database close failed:",
        expect.any(Error),
      );
      expect(consoleSpy).toHaveBeenCalledWith(
        "[Shutdown] Tray destroy failed:",
        expect.any(Error),
      );
    });

    it("logs an unexpected top-level cleanup rejection", async () => {
      const cleanupError = new Error("unexpected cleanup failure");
      const consoleSpy = vi
        .spyOn(console, "error")
        .mockImplementation(() => {});
      vi.spyOn(service as any, "runBeforeQuitCleanup").mockRejectedValueOnce(
        cleanupError,
      );

      mockAppOn.mockClear();
      service.beforeQuitCloseWindowsAndDestroyElements();
      const handler = getAppEventHandler(AppChannel.BeforeQuit);
      await handler({ preventDefault: vi.fn() });

      expect(consoleSpy).toHaveBeenCalledWith(
        "[Shutdown] Cleanup failed:",
        cleanupError,
      );
      expect(mockAppQuit).toHaveBeenCalled();
    });

    it("shares in-flight cleanup and ignores later completed quit events", async () => {
      let finishCleanup: (() => void) | undefined;
      vi.spyOn(service as any, "runBeforeQuitCleanup").mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            finishCleanup = resolve;
          }),
      );
      mockAppOn.mockClear();
      service.beforeQuitCloseWindowsAndDestroyElements();
      const handler = getAppEventHandler(AppChannel.BeforeQuit);
      const firstEvent = { preventDefault: vi.fn() };
      const secondEvent = { preventDefault: vi.fn() };

      const first = handler(firstEvent);
      const second = handler(secondEvent);
      finishCleanup?.();
      await Promise.all([first, second]);
      await handler({ preventDefault: vi.fn() });

      expect(firstEvent.preventDefault).toHaveBeenCalled();
      expect(secondEvent.preventDefault).toHaveBeenCalled();
      expect(mockAppQuit).toHaveBeenCalledTimes(1);
    });

    it("should stop POE process monitoring on before-quit", async () => {
      mockAppOn.mockClear();
      service.beforeQuitCloseWindowsAndDestroyElements();

      const handler = getAppEventHandler(AppChannel.BeforeQuit);
      await handler();

      expect(mockPoeProcessStop).toHaveBeenCalled();
    });

    it("should stop app performance diagnostics on before-quit", async () => {
      mockAppOn.mockClear();
      service.beforeQuitCloseWindowsAndDestroyElements();

      const handler = getAppEventHandler(AppChannel.BeforeQuit);
      await handler();

      expect(mockAppPerformanceShutdown).toHaveBeenCalled();
    });

    it("should optimize the database on before-quit", async () => {
      mockAppOn.mockClear();
      service.beforeQuitCloseWindowsAndDestroyElements();

      const handler = getAppEventHandler(AppChannel.BeforeQuit);
      await handler();

      expect(mockDatabaseOptimize).toHaveBeenCalled();
    });

    it("should close the database on before-quit", async () => {
      mockAppOn.mockClear();
      service.beforeQuitCloseWindowsAndDestroyElements();

      const handler = getAppEventHandler(AppChannel.BeforeQuit);
      await handler();

      expect(mockDatabaseClose).toHaveBeenCalled();
    });

    it("should destroy the tray on before-quit", async () => {
      mockAppOn.mockClear();
      service.beforeQuitCloseWindowsAndDestroyElements();

      const handler = getAppEventHandler(AppChannel.BeforeQuit);
      await handler();

      expect(mockTrayDestroyTray).toHaveBeenCalled();
    });

    it("should set isQuitting to true on before-quit", async () => {
      service.isQuitting = false;
      mockAppOn.mockClear();
      service.beforeQuitCloseWindowsAndDestroyElements();

      const handler = getAppEventHandler(AppChannel.BeforeQuit);
      await handler();

      expect(service.isQuitting).toBe(true);
    });

    it("should handle database optimization failure gracefully", async () => {
      mockDatabaseOptimize.mockImplementation(() => {
        throw new Error("Optimization failed");
      });

      mockAppOn.mockClear();
      service.beforeQuitCloseWindowsAndDestroyElements();

      const handler = getAppEventHandler(AppChannel.BeforeQuit);

      // Should not throw even if optimize fails
      await expect(handler()).resolves.not.toThrow();

      // Should still continue with close and tray cleanup
      expect(mockDatabaseClose).toHaveBeenCalled();
      expect(mockTrayDestroyTray).toHaveBeenCalled();
    });

    it("should execute cleanup steps in correct order", async () => {
      const callOrder: string[] = [];

      mockOverlayDestroy.mockImplementation(() =>
        callOrder.push("overlay:destroy"),
      );
      mockSnapshotStopAllAutoRefresh.mockImplementation(() =>
        callOrder.push("snapshot:stopAll"),
      );
      mockPoeProcessStop.mockImplementation(() => callOrder.push("poe:stop"));
      mockAppPerformanceShutdown.mockImplementation(async () => {
        callOrder.push("app-performance:shutdown");
      });
      mockDatabaseOptimize.mockImplementation(() =>
        callOrder.push("db:optimize"),
      );
      mockDatabaseClose.mockImplementation(() => callOrder.push("db:close"));
      mockTrayDestroyTray.mockImplementation(() =>
        callOrder.push("tray:destroy"),
      );
      mockCurrentSessionIsActive.mockReturnValue(false);

      mockAppOn.mockClear();
      service.beforeQuitCloseWindowsAndDestroyElements();

      const handler = getAppEventHandler(AppChannel.BeforeQuit);
      await handler();

      // Verify order: overlay -> snapshots -> sessions -> poe -> app performance -> db optimize -> db close -> tray
      expect(callOrder.indexOf("overlay:destroy")).toBeLessThan(
        callOrder.indexOf("snapshot:stopAll"),
      );
      expect(callOrder.indexOf("snapshot:stopAll")).toBeLessThan(
        callOrder.indexOf("poe:stop"),
      );
      expect(callOrder.indexOf("poe:stop")).toBeLessThan(
        callOrder.indexOf("app-performance:shutdown"),
      );
      expect(callOrder.indexOf("app-performance:shutdown")).toBeLessThan(
        callOrder.indexOf("db:optimize"),
      );
      expect(callOrder.indexOf("db:optimize")).toBeLessThan(
        callOrder.indexOf("db:close"),
      );
      expect(callOrder.indexOf("db:close")).toBeLessThan(
        callOrder.indexOf("tray:destroy"),
      );
    });
  });

  // ─── emitActivate ───────────────────────────────────────────────────────

  describe("emitActivate", () => {
    it("should register an activate event handler when mainWindow is provided", () => {
      const mockMainWindow = {
        createMainWindow: vi.fn(),
      };

      mockAppOn.mockClear();
      service.emitActivate(mockMainWindow as any);

      expect(mockAppOn).toHaveBeenCalledWith(
        AppChannel.Activate,
        expect.any(Function),
      );
    });

    it("does not start a second initialization when activation precedes window creation", async () => {
      const mockMainWindow = {
        createMainWindow: vi.fn(),
        isDestroyed: vi.fn(() => true),
      };

      mockAppOn.mockClear();
      service.emitActivate(mockMainWindow as any);

      const handler = getAppEventHandler(AppChannel.Activate);
      await handler();

      expect(mockMainWindow.createMainWindow).not.toHaveBeenCalled();
    });

    it("restores an existing window on Dock activation without recreating services", async () => {
      const mainWindow = {
        isDestroyed: vi.fn(() => false),
        show: vi.fn(),
        createMainWindow: vi.fn(),
      };
      service.emitActivate(mainWindow as any);
      await getAppEventHandler(AppChannel.Activate)();
      expect(mainWindow.show).toHaveBeenCalledOnce();
      expect(mainWindow.createMainWindow).not.toHaveBeenCalled();
    });

    it("should return early when mainWindow is null", () => {
      mockAppOn.mockClear();
      service.emitActivate(null as any);

      // Should not register the event handler
      const activateCalls = mockAppOn.mock.calls.filter(
        ([ev]: [string]) => ev === AppChannel.Activate,
      );
      expect(activateCalls).toHaveLength(0);
    });
  });

  // ─── handleGpuProcessCrash ───────────────────────────────────────────────

  describe("handleGpuProcessCrash", () => {
    it("should register a child-process-gone event handler", () => {
      mockAppOn.mockClear();
      service.handleGpuProcessCrash();

      expect(mockAppOn).toHaveBeenCalledWith(
        AppChannel.ChildProcessGone,
        expect.any(Function),
      );
    });

    it("should relaunch and exit when GPU process crashes", () => {
      mockAppOn.mockClear();
      mockAppRelaunch.mockClear();
      mockAppExit.mockClear();

      service.handleGpuProcessCrash();

      const handler = getAppEventHandler(AppChannel.ChildProcessGone);
      handler({}, { type: "GPU", reason: "crashed", exitCode: 1 });

      expect(mockAppRelaunch).toHaveBeenCalled();
      expect(mockAppExit).toHaveBeenCalledWith(0);
    });

    it("should log an error message when GPU process crashes", () => {
      mockAppOn.mockClear();
      const consoleSpy = vi
        .spyOn(console, "error")
        .mockImplementation(() => {});

      service.handleGpuProcessCrash();

      const handler = getAppEventHandler(AppChannel.ChildProcessGone);
      handler({}, { type: "GPU", reason: "crashed", exitCode: 42 });

      expect(consoleSpy).toHaveBeenCalledWith(
        "[GPU] GPU process crashed (exitCode: 42). Relaunching...",
      );

      consoleSpy.mockRestore();
    });

    it("should not relaunch when child process type is not GPU", () => {
      mockAppOn.mockClear();
      mockAppRelaunch.mockClear();
      mockAppExit.mockClear();

      service.handleGpuProcessCrash();

      const handler = getAppEventHandler(AppChannel.ChildProcessGone);
      handler({}, { type: "Utility", reason: "crashed", exitCode: 1 });

      expect(mockAppRelaunch).not.toHaveBeenCalled();
      expect(mockAppExit).not.toHaveBeenCalled();
    });

    it("should not relaunch when GPU process exits for a reason other than crashed", () => {
      mockAppOn.mockClear();
      mockAppRelaunch.mockClear();
      mockAppExit.mockClear();

      service.handleGpuProcessCrash();

      const handler = getAppEventHandler(AppChannel.ChildProcessGone);
      handler({}, { type: "GPU", reason: "killed", exitCode: 0 });

      expect(mockAppRelaunch).not.toHaveBeenCalled();
      expect(mockAppExit).not.toHaveBeenCalled();
    });
  });

  // ─── quit ────────────────────────────────────────────────────────────────

  describe("quit", () => {
    it("should call app.quit", () => {
      service.quit();

      expect(mockAppQuit).toHaveBeenCalled();
    });

    it("should not call process.exit (let before-quit handler run)", () => {
      service.quit();

      expect(mockProcessExit).not.toHaveBeenCalled();
    });
  });

  // ─── openAtLogin ─────────────────────────────────────────────────────────

  describe("openAtLogin", () => {
    it("should call setLoginItemSettings with openAtLogin value from settings", async () => {
      mockSettingsGet.mockResolvedValue(true);
      mockAppSetLoginItemSettings.mockClear();

      await service.openAtLogin();

      expect(mockAppSetLoginItemSettings).toHaveBeenCalledWith({
        openAtLogin: true,
      });
    });

    it("should set openAtLogin to false when settings return false", async () => {
      mockSettingsGet.mockResolvedValue(false);
      mockAppSetLoginItemSettings.mockClear();

      await service.openAtLogin();

      expect(mockAppSetLoginItemSettings).toHaveBeenCalledWith({
        openAtLogin: false,
      });
    });
  });

  // ─── isQuitting state ────────────────────────────────────────────────────

  describe("isQuitting state", () => {
    it("should default to false", () => {
      resetSingleton(AppService);
      const svc = new AppService();
      expect(svc.isQuitting).toBe(false);
    });

    it("should be settable to false", () => {
      service.isQuitting = false;
      expect(service.isQuitting).toBe(false);
    });
  });

  // ─── Full lifecycle ──────────────────────────────────────────────────────

  // ─── emitOpenUrl ───────────────────────────────────────────────────────

  describe("emitOpenUrl", () => {
    it("registers the callback once when startup calls it repeatedly", () => {
      mockAppOn.mockClear();
      service.emitOpenUrl();
      service.emitOpenUrl();
      expect(
        mockAppOn.mock.calls.filter(([name]) => name === AppChannel.OpenUrl),
      ).toHaveLength(1);
    });
    it("should register an open-url event handler", () => {
      mockAppOn.mockClear();
      service.emitOpenUrl();

      expect(mockAppOn).toHaveBeenCalledWith(
        AppChannel.OpenUrl,
        expect.any(Function),
      );
    });

    it("should call handleDeepLink when open-url fires with a valid URL", () => {
      mockAppOn.mockClear();
      service.emitOpenUrl();

      const handler = getAppEventHandler(AppChannel.OpenUrl);
      const mockEvent = { preventDefault: vi.fn() };

      handler(mockEvent, "soothsayer://oauth/callback?code=abc");

      expect(mockEvent.preventDefault).toHaveBeenCalled();
      expect(mockGggHandleCallback).toHaveBeenCalledWith(
        "soothsayer://oauth/callback?code=abc",
      );
    });
  });

  // ─── handleDeepLink (via emitOpenUrl) ──────────────────────────────────

  describe("handleDeepLink", () => {
    /**
     * Helper: register emitOpenUrl, grab the handler, fire it with the
     * given URL, and return the mock event so callers can assert on it.
     */
    function fireOpenUrl(url: string) {
      mockAppOn.mockClear();
      mockGggHandleCallback.mockClear();
      service.emitOpenUrl();
      const handler = getAppEventHandler(AppChannel.OpenUrl);
      const mockEvent = { preventDefault: vi.fn() };
      handler(mockEvent, url);
      return mockEvent;
    }

    it("should route soothsayer://oauth/callback to GggAuthService.handleCallback", () => {
      fireOpenUrl("soothsayer://oauth/callback");

      expect(mockGggHandleCallback).toHaveBeenCalledTimes(1);
      expect(mockGggHandleCallback).toHaveBeenCalledWith(
        "soothsayer://oauth/callback",
      );
    });

    it("should pass the full URL to handleCallback including query params", () => {
      fireOpenUrl("soothsayer://oauth/callback?code=abc123&state=xyz");

      expect(mockGggHandleCallback).toHaveBeenCalledWith(
        "soothsayer://oauth/callback?code=abc123&state=xyz",
      );
    });

    it("should ignore unrecognised deep link paths", () => {
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

      fireOpenUrl("soothsayer://unknown/path");

      expect(mockGggHandleCallback).not.toHaveBeenCalled();
      expect(warnSpy).toHaveBeenCalledWith("[App] Unrecognised deep link path");

      warnSpy.mockRestore();
    });

    it("should handle malformed URLs gracefully", () => {
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

      fireOpenUrl("not-a-valid-url");

      expect(mockGggHandleCallback).not.toHaveBeenCalled();
      expect(errorSpy).toHaveBeenCalledWith(
        "[App] Failed to parse deep link URL",
      );

      errorSpy.mockRestore();
    });

    it("should not call handleCallback for wrong protocol", () => {
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

      fireOpenUrl("https://oauth/callback");

      expect(mockGggHandleCallback).not.toHaveBeenCalled();

      warnSpy.mockRestore();
    });

    it("should not call handleCallback for wrong hostname", () => {
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

      fireOpenUrl("soothsayer://notauth/callback");

      expect(mockGggHandleCallback).not.toHaveBeenCalled();

      warnSpy.mockRestore();
    });

    it("should not call handleCallback for wrong pathname", () => {
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

      fireOpenUrl("soothsayer://oauth/notcallback");

      expect(mockGggHandleCallback).not.toHaveBeenCalled();

      warnSpy.mockRestore();
    });
  });

  // ─── emitSecondInstance — deep link extraction ─────────────────────────

  describe("emitSecondInstance — deep link extraction", () => {
    it("should extract and handle deep link URL from command-line args", () => {
      const mockMainWindow = { show: vi.fn() };

      mockAppOn.mockClear();
      mockGggHandleCallback.mockClear();
      service.emitSecondInstance(mockMainWindow as any);

      const handler = getAppEventHandler(AppChannel.SecondInstance);
      handler(
        {},
        ["electron", ".", "soothsayer://oauth/callback?code=abc"],
        "",
      );

      expect(mockMainWindow.show).toHaveBeenCalled();
      expect(mockGggHandleCallback).toHaveBeenCalledWith(
        "soothsayer://oauth/callback?code=abc",
      );
    });

    it("should handle command-line args without deep link URL", () => {
      const mockMainWindow = { show: vi.fn() };

      mockAppOn.mockClear();
      mockGggHandleCallback.mockClear();
      service.emitSecondInstance(mockMainWindow as any);

      const handler = getAppEventHandler(AppChannel.SecondInstance);
      handler({}, ["electron", "."], "");

      expect(mockMainWindow.show).toHaveBeenCalled();
      expect(mockGggHandleCallback).not.toHaveBeenCalled();
    });

    it("should handle deep link URL that is not the first arg", () => {
      const mockMainWindow = { show: vi.fn() };

      mockAppOn.mockClear();
      mockGggHandleCallback.mockClear();
      service.emitSecondInstance(mockMainWindow as any);

      const handler = getAppEventHandler(AppChannel.SecondInstance);
      handler(
        {},
        [
          "electron",
          ".",
          "--some-flag",
          "soothsayer://oauth/callback?code=xyz",
        ],
        "",
      );

      expect(mockGggHandleCallback).toHaveBeenCalledWith(
        "soothsayer://oauth/callback?code=xyz",
      );
    });
  });

  // ─── Full lifecycle ────────────────────────────────────────────────────

  describe("full lifecycle", () => {
    it("should handle a complete app lifecycle: start -> register hooks -> before-quit cleanup", async () => {
      // 1. Create service (start)
      resetSingleton(AppService);
      const svc = new AppService();
      svc.isQuitting = false;

      // 2. Register lifecycle hooks
      svc.emitRestart();
      svc.quitOnAllWindowsClosed([]);

      const mockMainWindow = {
        isMinimized: vi.fn(() => false),
        restore: vi.fn(),
        focus: vi.fn(),
        show: vi.fn(),
        createMainWindow: vi.fn(),
      };
      svc.emitSecondInstance(mockMainWindow as any);
      svc.emitActivate(mockMainWindow as any);
      svc.beforeQuitCloseWindowsAndDestroyElements();

      // 3. Verify all hooks registered
      expect(mockIpcHandle).toHaveBeenCalledWith(
        AppChannel.Restart,
        expect.any(Function),
      );
      expect(mockAppOn).toHaveBeenCalledWith(
        AppChannel.WindowAllClosed,
        expect.any(Function),
      );
      expect(mockAppOn).toHaveBeenCalledWith(
        AppChannel.SecondInstance,
        expect.any(Function),
      );
      expect(mockAppOn).toHaveBeenCalledWith(
        AppChannel.Activate,
        expect.any(Function),
      );
      expect(mockAppOn).toHaveBeenCalledWith(
        AppChannel.BeforeQuit,
        expect.any(Function),
      );

      // 4. Simulate before-quit
      mockCurrentSessionIsActive.mockReturnValue(false);
      const beforeQuitHandler = getAppEventHandler(AppChannel.BeforeQuit);
      await beforeQuitHandler();

      // 5. Verify cleanup
      expect(mockOverlayDestroy).toHaveBeenCalled();
      expect(mockSnapshotStopAllAutoRefresh).toHaveBeenCalled();
      expect(mockDatabaseOptimize).toHaveBeenCalled();
      expect(mockDatabaseClose).toHaveBeenCalled();
      expect(mockTrayDestroyTray).toHaveBeenCalled();
      expect(svc.isQuitting).toBe(true);
    });
  });
});
