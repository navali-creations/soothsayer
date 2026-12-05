import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { resetSingleton } from "~/main/modules/__test-utils__/singleton-helper";

// ─── Hoisted mock functions (available inside vi.mock factories) ─────────────
const {
  mockIpcHandle,
  mockAppPerformanceInitialize,
  mockAppPerformanceRecordOverlayMarker,
  mockSettingsGet,
  mockSettingsSet,
  mockOverlayDestroy,
  mockOverlayOnVisibilityChange,
  mockBrowserWindowMinimize,
  mockBrowserWindowMaximize,
  mockBrowserWindowUnmaximize,
  mockBrowserWindowIsMaximized,
  mockBrowserWindowIsMinimized,
  mockBrowserWindowClose,
  mockBrowserWindowHide,
  mockBrowserWindowShow,
  mockBrowserWindowRestore,
  mockBrowserWindowFocus,
  mockBrowserWindowLoadURL,
  mockBrowserWindowLoadFile,
  mockBrowserWindowOnce,
  mockBrowserWindowOn,
  mockBrowserWindowIsDestroyed,
  mockBrowserWindowWebContentsSend,
  mockBrowserWindowWebContentsOn,
  mockBrowserWindowWebContentsSetWindowOpenHandler,
  mockBrowserWindowWebContentsOpenDevTools,
  mockBrowserWindowWebContentsGetURL,
  mockNativeImageCreateFromPath,
  mockAppIsPackaged,
  mockAppGetAppPath,
  mockShellOpenExternal,
  mockDialogShowOpenDialog,
  mockValidateFileDialogOptions,
  mockAssertTrustedSender,
  MockIpcValidationError,
  mockAppServiceIsQuitting,
  mockAppServiceQuit,
  mockScreenGetAllDisplays,
  mockSupabaseIsConfigured,
  mockClientLogOn,
  mockClientLogGetInstance,
  mockClientLogBackfill,
  mockCommunityUploadFlush,
} = vi.hoisted(() => {
  class _MockIpcValidationError extends Error {
    detail: string;
    constructor(channel: string, detail: string) {
      super(`[IPC Validation] ${channel}: ${detail}`);
      this.name = "IpcValidationError";
      this.detail = detail;
    }
  }

  return {
    mockAppServiceQuit: vi.fn(),
    mockIpcHandle: vi.fn(),
    mockAppPerformanceInitialize: vi.fn().mockResolvedValue(undefined),
    mockAppPerformanceRecordOverlayMarker: vi.fn(),
    mockSettingsGet: vi.fn(),
    mockSettingsSet: vi.fn().mockResolvedValue(undefined),
    mockOverlayDestroy: vi.fn(),
    mockOverlayOnVisibilityChange: vi.fn(() => vi.fn()),
    mockBrowserWindowMinimize: vi.fn(),
    mockBrowserWindowMaximize: vi.fn(),
    mockBrowserWindowUnmaximize: vi.fn(),
    mockBrowserWindowIsMaximized: vi.fn(() => false),
    mockBrowserWindowIsMinimized: vi.fn(() => false),
    mockBrowserWindowClose: vi.fn(),
    mockBrowserWindowHide: vi.fn(),
    mockBrowserWindowShow: vi.fn(),
    mockBrowserWindowRestore: vi.fn(),
    mockBrowserWindowFocus: vi.fn(),
    mockBrowserWindowLoadURL: vi.fn(),
    mockBrowserWindowLoadFile: vi.fn(),
    mockBrowserWindowOnce: vi.fn(),
    mockBrowserWindowOn: vi.fn(),
    mockBrowserWindowIsDestroyed: vi.fn(() => false),
    mockBrowserWindowWebContentsSend: vi.fn(),
    mockBrowserWindowWebContentsOn: vi.fn(),
    mockBrowserWindowWebContentsSetWindowOpenHandler: vi.fn(),
    mockBrowserWindowWebContentsOpenDevTools: vi.fn(),
    mockBrowserWindowWebContentsGetURL: vi.fn(() => "http://localhost:5173"),
    mockNativeImageCreateFromPath: vi.fn(() => ({
      isEmpty: vi.fn(() => false),
    })),
    mockAppIsPackaged: { value: false },
    mockAppGetAppPath: vi.fn(() => "/mock-app-path"),
    mockShellOpenExternal: vi.fn(),
    mockDialogShowOpenDialog: vi.fn(() =>
      Promise.resolve({ canceled: false, filePaths: ["/mock/path/file.txt"] }),
    ),
    mockValidateFileDialogOptions: vi.fn((raw: any, _channel: string) => ({
      title: raw?.title ?? "Select File",
      filters: raw?.filters ?? [],
      properties: raw?.properties ?? ["openFile"],
    })),
    mockAppServiceIsQuitting: { value: false },
    mockScreenGetAllDisplays: vi.fn(() => [
      { workArea: { x: 0, y: 0, width: 1920, height: 1080 } },
    ]),
    mockAssertTrustedSender: vi.fn(),
    MockIpcValidationError: _MockIpcValidationError,
    mockSupabaseIsConfigured: vi.fn(() => true),
    mockClientLogOn: vi.fn().mockReturnThis(),
    mockClientLogBackfill: vi.fn().mockResolvedValue({
      status: "complete",
      enrichedEvents: 0,
    }),
    mockClientLogGetInstance: vi.fn(() =>
      Promise.resolve({
        on: mockClientLogOn,
        runHistoricalContextBackfillOnce: mockClientLogBackfill,
      }),
    ),
    mockCommunityUploadFlush: vi.fn().mockResolvedValue(undefined),
  };
});

// ─── Track BrowserWindow instances ───────────────────────────────────────────
let browserWindowInstances: any[] = [];
let browserWindowOptions: Electron.BrowserWindowConstructorOptions[] = [];

// ─── Mock Electron ───────────────────────────────────────────────────────────
vi.mock("electron", () => {
  class MockBrowserWindow {
    minimize = mockBrowserWindowMinimize;
    maximize = mockBrowserWindowMaximize;
    unmaximize = mockBrowserWindowUnmaximize;
    isMaximized = mockBrowserWindowIsMaximized;
    isMinimized = mockBrowserWindowIsMinimized;
    close = mockBrowserWindowClose;
    hide = mockBrowserWindowHide;
    show = mockBrowserWindowShow;
    restore = mockBrowserWindowRestore;
    focus = mockBrowserWindowFocus;
    loadURL = mockBrowserWindowLoadURL;
    loadFile = mockBrowserWindowLoadFile;
    once = mockBrowserWindowOnce;
    on = mockBrowserWindowOn;
    isDestroyed = mockBrowserWindowIsDestroyed;
    webContents = {
      send: mockBrowserWindowWebContentsSend,
      on: mockBrowserWindowWebContentsOn,
      setWindowOpenHandler: mockBrowserWindowWebContentsSetWindowOpenHandler,
      openDevTools: mockBrowserWindowWebContentsOpenDevTools,
      getURL: mockBrowserWindowWebContentsGetURL,
    };

    constructor(opts: Electron.BrowserWindowConstructorOptions) {
      browserWindowInstances.push(this);
      browserWindowOptions.push(opts);
    }

    static getAllWindows = vi.fn(() => []);
  }

  return {
    BrowserWindow: MockBrowserWindow,
    ipcMain: {
      handle: mockIpcHandle,
      on: vi.fn(),
      removeHandler: vi.fn(),
    },
    app: {
      get isPackaged() {
        return mockAppIsPackaged.value;
      },
      getAppPath: mockAppGetAppPath,
    },
    nativeImage: {
      createFromPath: mockNativeImageCreateFromPath,
    },
    screen: {
      getAllDisplays: mockScreenGetAllDisplays,
    },
    shell: {
      openExternal: mockShellOpenExternal,
    },
    dialog: {
      showOpenDialog: mockDialogShowOpenDialog,
    },
  };
});

// ─── Mock IPC validation ─────────────────────────────────────────────────────
vi.mock("~/main/utils/ipc-validation", () => ({
  assertTrustedSender: mockAssertTrustedSender,
  registerTrustedWebContents: vi.fn(),
  validateFileDialogOptions: mockValidateFileDialogOptions,
}));

vi.mock("~/main/modules/app-performance", () => ({
  AppPerformanceService: {
    getInstance: vi.fn(() => ({
      initialize: mockAppPerformanceInitialize,
      recordOverlayMarker: mockAppPerformanceRecordOverlayMarker,
    })),
  },
}));

vi.mock("~/main/modules/analytics", () => ({
  AnalyticsService: {
    getInstance: vi.fn(() => ({})),
  },
}));

vi.mock("~/main/modules/app", () => ({
  AppService: {
    getInstance: vi.fn(() => ({
      get isQuitting() {
        return mockAppServiceIsQuitting.value;
      },
      set isQuitting(val: boolean) {
        mockAppServiceIsQuitting.value = val;
      },
      emitOpenUrl: vi.fn(),
      quit: mockAppServiceQuit,
    })),
  },
}));

vi.mock("~/main/modules/banners", () => ({
  BannersService: {
    getInstance: vi.fn(() => ({})),
  },
}));

vi.mock("~/main/modules/card-details", () => ({
  CardDetailsService: {
    getInstance: vi.fn(() => ({})),
  },
}));

vi.mock("~/main/modules/client-log-reader", () => ({
  ClientLogReaderEvent: {
    HistoricalContextQueued: "historical-context-queued",
  },
  ClientLogReaderService: {
    getInstance: mockClientLogGetInstance,
  },
}));

vi.mock("~/main/modules/community-upload", () => ({
  CommunityUploadService: {
    getInstance: vi.fn(() => ({
      flushPendingUploads: mockCommunityUploadFlush,
    })),
  },
}));

vi.mock("~/main/modules/csv", () => ({
  CsvService: {
    getInstance: vi.fn(() => ({})),
  },
}));

vi.mock("~/main/modules/current-session", () => ({
  CurrentSessionService: {
    getInstance: vi.fn(() => ({
      initialize: vi.fn().mockResolvedValue(undefined),
    })),
  },
}));

vi.mock("~/main/modules/database", () => ({
  DatabaseService: {
    getInstance: vi.fn(() => ({
      getPath: vi.fn(() => "/mock/db/path"),
    })),
  },
}));

vi.mock("~/main/modules/divination-cards", () => ({
  DivinationCardsService: {
    getInstance: vi.fn(() => ({
      initialize: vi.fn().mockResolvedValue(undefined),
    })),
  },
}));

vi.mock("~/main/modules/ggg-auth", () => ({
  GggAuthService: {
    getInstance: vi.fn(() => ({})),
  },
}));

vi.mock("~/main/modules/overlay", () => ({
  OverlayService: {
    getInstance: vi.fn(() => ({
      destroy: mockOverlayDestroy,
      onVisibilityChange: mockOverlayOnVisibilityChange,
    })),
  },
}));

vi.mock("~/main/modules/poe-leagues", () => ({
  PoeLeaguesService: {
    getInstance: vi.fn(() => ({})),
  },
}));

vi.mock("~/main/modules/poe-process", () => ({
  PoeProcessService: {
    getInstance: vi.fn(() => ({
      initialize: vi.fn(),
    })),
  },
}));

vi.mock("~/main/modules/sessions", () => ({
  SessionsService: {
    getInstance: vi.fn(() => ({})),
  },
}));

vi.mock("~/main/modules/settings-store", () => ({
  SettingsKey: {
    AppExitAction: "appExitAction",
    AppOpenAtLogin: "appOpenAtLogin",
    AppOpenAtLoginMinimized: "appOpenAtLoginMinimized",
    MainWindowBounds: "mainWindowBounds",
  },
  SettingsStoreService: {
    getInstance: vi.fn(() => ({
      get: mockSettingsGet,
      set: mockSettingsSet,
    })),
  },
}));

vi.mock("~/main/modules/snapshots", () => ({
  SnapshotService: {
    getInstance: vi.fn(() => ({})),
  },
}));

vi.mock("~/main/modules/supabase", () => ({
  SupabaseClientService: {
    getInstance: vi.fn(() => ({
      isConfigured: mockSupabaseIsConfigured,
    })),
  },
}));

vi.mock("~/main/modules/tray", () => ({
  TrayService: {
    getInstance: vi.fn(() => ({
      createTray: vi.fn(),
    })),
  },
}));

vi.mock("~/main/modules/updater", () => ({
  UpdaterService: {
    getInstance: vi.fn(() => ({
      initialize: vi.fn(),
      destroy: vi.fn(),
    })),
  },
}));

// ─── Global constants injected by Vite at build time ─────────────────────────
// @ts-expect-error — injected by Vite at build time
globalThis.MAIN_WINDOW_VITE_DEV_SERVER_URL = "http://localhost:5173";
// @ts-expect-error — injected by Vite at build time
globalThis.MAIN_WINDOW_VITE_NAME = "main_window";

import { CommunityUploadService } from "~/main/modules/community-upload";

import { MainWindowService } from "../MainWindow.service";

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** Get the IPC handler registered for a given channel */
function getIpcHandler(
  channel: string,
  calls?: any[][],
): (...args: any[]) => any {
  const source = calls ?? mockIpcHandle.mock.calls;
  const call = source.find(([ch]: [string]) => ch === channel);
  if (!call) {
    const registered = source.map(([ch]: [string]) => ch).join(", ");
    throw new Error(
      `ipcMain.handle was not called with "${channel}". Registered channels: ${registered}`,
    );
  }
  return call[1];
}

/** Capture all IPC handler registrations (snapshot of call history) */
function captureIpcHandlers(): any[][] {
  return [...mockIpcHandle.mock.calls];
}

/** Get handler registered on BrowserWindow via .on(event, handler) */
function getWindowOnHandler(event: string): (...args: any[]) => any {
  const call = mockBrowserWindowOn.mock.calls.find(
    ([ev]: [string]) => ev === event,
  );
  if (!call) {
    const registered = mockBrowserWindowOn.mock.calls
      .map(([ev]: [string]) => ev)
      .join(", ");
    throw new Error(
      `window.on was not called with "${event}". Registered events: ${registered}`,
    );
  }
  return call[1];
}

/** Get handler registered on BrowserWindow via .once(event, handler) */
function getWindowOnceHandler(event: string): (...args: any[]) => any {
  const call = mockBrowserWindowOnce.mock.calls.find(
    ([ev]: [string]) => ev === event,
  );
  if (!call) {
    const registered = mockBrowserWindowOnce.mock.calls
      .map(([ev]: [string]) => ev)
      .join(", ");
    throw new Error(
      `window.once was not called with "${event}". Registered events: ${registered}`,
    );
  }
  return call[1];
}

/** Get handler registered on webContents via .on(event, handler) */
function getWebContentsOnHandler(event: string): (...args: any[]) => any {
  const call = mockBrowserWindowWebContentsOn.mock.calls.find(
    ([ev]: [string]) => ev === event,
  );
  if (!call) {
    const registered = mockBrowserWindowWebContentsOn.mock.calls
      .map(([ev]: [string]) => ev)
      .join(", ");
    throw new Error(
      `webContents.on was not called with "${event}". Registered events: ${registered}`,
    );
  }
  return call[1];
}

// ─── Tests ───────────────────────────────────────────────────────────────────

describe("MainWindowService", () => {
  let service: MainWindowService;
  const originalPlatform = process.platform;
  let ipcHandlerCalls: any[][];

  beforeEach(() => {
    vi.clearAllMocks();
    browserWindowInstances = [];
    browserWindowOptions = [];

    // Reset singleton
    resetSingleton(MainWindowService);

    // Default: development mode, Windows
    mockAppIsPackaged.value = false;
    mockAppGetAppPath.mockReturnValue("/mock-app-path");
    Object.defineProperty(process, "platform", {
      value: "win32",
      writable: true,
      configurable: true,
    });

    // Re-seed return values after clearAllMocks
    mockNativeImageCreateFromPath.mockReturnValue({
      isEmpty: vi.fn(() => false),
    });
    mockBrowserWindowIsMaximized.mockReturnValue(false);
    mockBrowserWindowIsDestroyed.mockReturnValue(false);
    mockAppServiceIsQuitting.value = false;
    mockDialogShowOpenDialog.mockResolvedValue({
      canceled: false,
      filePaths: ["/mock/path/file.txt"],
    });
    mockSettingsGet.mockResolvedValue(false);

    // Provide process.resourcesPath for production path tests
    if (!process.resourcesPath) {
      Object.defineProperty(process, "resourcesPath", {
        value: "/mock-resources",
        writable: true,
        configurable: true,
      });
    }

    service = MainWindowService.getInstance();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(process, "platform", {
      value: originalPlatform,
      writable: true,
      configurable: true,
    });
  });

  // ─── Singleton ───────────────────────────────────────────────────────────

  describe("getInstance", () => {
    it("should return the same instance on repeated calls", () => {
      const a = MainWindowService.getInstance();
      const b = MainWindowService.getInstance();
      expect(a).toBe(b);
    });

    it("should create a new instance if none exists", () => {
      resetSingleton(MainWindowService);
      const instance = MainWindowService.getInstance();
      expect(instance).toBeInstanceOf(MainWindowService);
    });
  });

  // ─── getWindow / isDestroyed / getWebContents before createMainWindow ───

  describe("before createMainWindow", () => {
    it("getWindow should return null before window is created", () => {
      resetSingleton(MainWindowService);
      const svc = MainWindowService.getInstance();
      expect(svc.getWindow()).toBeNull();
    });

    it("isDestroyed should return true before window is created", () => {
      resetSingleton(MainWindowService);
      const svc = MainWindowService.getInstance();
      expect(svc.isDestroyed()).toBe(true);
    });

    it("getWebContents should return undefined before window is created", () => {
      resetSingleton(MainWindowService);
      const svc = MainWindowService.getInstance();
      expect(svc.getWebContents()).toBeUndefined();
    });
  });

  // ─── createMainWindow ────────────────────────────────────────────────────

  describe("createMainWindow", () => {
    it("should create a BrowserWindow instance", async () => {
      await service.createMainWindow();
      expect(browserWindowInstances).toHaveLength(1);
    });

    it("should load the dev server URL in development mode", async () => {
      mockAppIsPackaged.value = false;
      await service.createMainWindow();

      expect(mockBrowserWindowLoadURL).toHaveBeenCalledWith(
        "http://localhost:5173",
      );
    });

    it("should use the E2E renderer URL when configured", async () => {
      vi.stubEnv("E2E_TESTING", "true");
      vi.stubEnv("SOOTHSAYER_E2E_RENDERER_URL", "http://localhost:4173");
      resetSingleton(MainWindowService);

      await MainWindowService.getInstance().createMainWindow();

      expect(mockBrowserWindowLoadURL).toHaveBeenCalledWith(
        "http://localhost:4173",
      );
      vi.unstubAllEnvs();
    });

    it("should fall back to the dev server URL when the E2E URL is absent", async () => {
      vi.stubEnv("E2E_TESTING", "true");
      delete process.env.SOOTHSAYER_E2E_RENDERER_URL;
      resetSingleton(MainWindowService);

      await MainWindowService.getInstance().createMainWindow();

      expect(mockBrowserWindowLoadURL).toHaveBeenCalledWith(
        "http://localhost:5173",
      );
      vi.unstubAllEnvs();
    });

    it("should NOT open DevTools in development mode", async () => {
      mockAppIsPackaged.value = false;
      await service.createMainWindow();

      expect(mockBrowserWindowWebContentsOpenDevTools).not.toHaveBeenCalled();
    });

    it("should load file in production mode", async () => {
      mockAppIsPackaged.value = true;
      // Set the URL to empty/null so the else branch runs
      // @ts-expect-error
      globalThis.MAIN_WINDOW_VITE_DEV_SERVER_URL = "";

      resetSingleton(MainWindowService);
      const svc = MainWindowService.getInstance();

      await svc.createMainWindow();

      expect(mockBrowserWindowLoadFile).toHaveBeenCalled();
      expect(mockBrowserWindowWebContentsOpenDevTools).not.toHaveBeenCalled();

      // Restore
      // @ts-expect-error
      globalThis.MAIN_WINDOW_VITE_DEV_SERVER_URL = "http://localhost:5173";
    });

    it("should skip loadFile/loadURL when app is already quitting", async () => {
      mockAppServiceIsQuitting.value = true;

      resetSingleton(MainWindowService);
      const svc = MainWindowService.getInstance();

      await svc.createMainWindow();

      expect(mockBrowserWindowLoadURL).not.toHaveBeenCalled();
      expect(mockBrowserWindowLoadFile).not.toHaveBeenCalled();

      // Restore
      mockAppServiceIsQuitting.value = false;
    });

    it("should skip loadFile/loadURL when window is already destroyed", async () => {
      mockBrowserWindowIsDestroyed.mockReturnValue(true);

      resetSingleton(MainWindowService);
      const svc = MainWindowService.getInstance();

      await svc.createMainWindow();

      expect(mockBrowserWindowLoadURL).not.toHaveBeenCalled();
      expect(mockBrowserWindowLoadFile).not.toHaveBeenCalled();

      // Restore
      mockBrowserWindowIsDestroyed.mockReturnValue(false);
    });

    it("should swallow ERR_FAILED when renderer is destroyed during loadURL", async () => {
      mockBrowserWindowLoadURL.mockRejectedValueOnce(
        new Error("ERR_FAILED (-2) loading 'file:///index.html'"),
      );

      // Should not throw
      await expect(service.createMainWindow()).resolves.not.toThrow();
    });

    it("should swallow ERR_ABORTED when renderer is destroyed during loadURL", async () => {
      mockBrowserWindowLoadURL.mockRejectedValueOnce(
        new Error("ERR_ABORTED (-3)"),
      );

      await expect(service.createMainWindow()).resolves.not.toThrow();
    });

    it("should rethrow non-ERR_FAILED errors from loadURL", async () => {
      mockBrowserWindowLoadURL.mockRejectedValueOnce(
        new Error("Something unexpected went wrong"),
      );

      await expect(service.createMainWindow()).rejects.toThrow(
        "Something unexpected went wrong",
      );
    });

    it("should register will-navigate security handler on webContents", async () => {
      await service.createMainWindow();

      expect(mockBrowserWindowWebContentsOn).toHaveBeenCalledWith(
        "will-navigate",
        expect.any(Function),
      );
    });

    it("should allow file navigation when no renderer URL is configured", async () => {
      (service as unknown as { url: string }).url = "";
      await service.createMainWindow();
      const handler = getWebContentsOnHandler("will-navigate");
      const event = { preventDefault: vi.fn() };

      handler(event, "file:///renderer/index.html");

      expect(event.preventDefault).not.toHaveBeenCalled();
    });

    it("should register window open handler for security", async () => {
      await service.createMainWindow();

      expect(
        mockBrowserWindowWebContentsSetWindowOpenHandler,
      ).toHaveBeenCalledWith(expect.any(Function));
    });

    it("should register a close handler on the window", async () => {
      await service.createMainWindow();

      expect(mockBrowserWindowOn).toHaveBeenCalledWith(
        "close",
        expect.any(Function),
      );
    });

    it("should register all expected IPC channels", async () => {
      await service.createMainWindow();
      ipcHandlerCalls = captureIpcHandlers();

      const channels = ipcHandlerCalls.map(([ch]: [string]) => ch);

      expect(channels).toContain("main-window:minimize");
      expect(channels).toContain("main-window:maximize");
      expect(channels).toContain("main-window:unmaximize");
      expect(channels).toContain("main-window:is-maximized");
      expect(channels).toContain("main-window:close");
      expect(channels).toContain("select-file");
    });

    it("should call CommunityUploadService.getInstance() during init", async () => {
      await service.createMainWindow();

      expect(CommunityUploadService.getInstance).toHaveBeenCalled();
    });

    it("waits for historical context enrichment before the startup upload", async () => {
      let finishBackfill: (() => void) | undefined;
      mockClientLogBackfill.mockReturnValueOnce(
        new Promise((resolve) => {
          finishBackfill = () =>
            resolve({ status: "complete", enrichedEvents: 1 });
        }),
      );

      await service.createMainWindow();
      expect(mockClientLogBackfill).toHaveBeenCalledTimes(1);
      expect(mockCommunityUploadFlush).not.toHaveBeenCalled();

      finishBackfill?.();
      await vi.waitFor(() => {
        expect(mockCommunityUploadFlush).toHaveBeenCalledTimes(1);
      });
    });

    it("flushes the existing queue when historical enrichment fails", async () => {
      mockClientLogBackfill.mockRejectedValueOnce(new Error("scan failed"));
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

      await service.createMainWindow();
      await vi.waitFor(() => {
        expect(mockCommunityUploadFlush).toHaveBeenCalledTimes(1);
      });
      expect(warn).toHaveBeenCalledWith(
        "[Init] Historical card context backfill failed; flushing the existing upload queue",
      );
    });

    it("flushes contextual events after historical backfill queues them", async () => {
      await service.createMainWindow();

      expect(mockClientLogOn).toHaveBeenCalledWith(
        "historical-context-queued",
        expect.any(Function),
      );
      const listener = mockClientLogOn.mock.calls.find(
        ([eventName]) => eventName === "historical-context-queued",
      )?.[1] as (() => void) | undefined;
      listener?.();

      expect(mockCommunityUploadFlush).toHaveBeenCalled();
    });

    it("registers the historical context listener only once across window recreation", async () => {
      await service.createMainWindow();
      await service.createMainWindow();

      expect(mockClientLogOn).toHaveBeenCalledTimes(1);
      expect(mockClientLogGetInstance).toHaveBeenCalledTimes(2);
    });

    it("should route overlay visibility markers through app-performance", async () => {
      await service.createMainWindow();

      expect(mockOverlayOnVisibilityChange).toHaveBeenCalledWith(
        expect.any(Function),
      );

      const listener = mockOverlayOnVisibilityChange.mock.calls.at(-1)?.[0] as
        | ((isVisible: boolean) => void)
        | undefined;
      expect(listener).toBeDefined();

      listener?.(true);
      listener?.(false);

      expect(mockAppPerformanceRecordOverlayMarker).toHaveBeenNthCalledWith(
        1,
        true,
      );
      expect(mockAppPerformanceRecordOverlayMarker).toHaveBeenNthCalledWith(
        2,
        false,
      );
    });

    it("getWindow should return the BrowserWindow after creation", async () => {
      await service.createMainWindow();

      const window = service.getWindow();
      expect(window).toBe(browserWindowInstances[0]);
    });

    it("isDestroyed should return false after window is created", async () => {
      await service.createMainWindow();

      expect(service.isDestroyed()).toBe(false);
    });

    it("getWebContents should return the webContents after creation", async () => {
      await service.createMainWindow();

      const wc = service.getWebContents();
      expect(wc).toBeDefined();
      expect(wc?.send).toBe(mockBrowserWindowWebContentsSend);
    });
  });

  // ─── IPC: caption events ─────────────────────────────────────────────────

  describe("IPC caption events", () => {
    beforeEach(async () => {
      await service.createMainWindow();
      ipcHandlerCalls = captureIpcHandlers();
    });

    describe("main-window:minimize", () => {
      it("should call minimize on the main window", async () => {
        const handler = getIpcHandler("main-window:minimize", ipcHandlerCalls);
        await handler();

        expect(mockBrowserWindowMinimize).toHaveBeenCalled();
      });
    });

    describe("main-window:maximize", () => {
      it("should call maximize on the main window", async () => {
        const handler = getIpcHandler("main-window:maximize", ipcHandlerCalls);
        await handler();

        expect(mockBrowserWindowMaximize).toHaveBeenCalled();
      });
    });

    describe("main-window:unmaximize", () => {
      it("should call unmaximize on the main window", async () => {
        const handler = getIpcHandler(
          "main-window:unmaximize",
          ipcHandlerCalls,
        );
        await handler();

        expect(mockBrowserWindowUnmaximize).toHaveBeenCalled();
      });
    });

    describe("main-window:is-maximized", () => {
      it("should return false when window is not maximized", async () => {
        mockBrowserWindowIsMaximized.mockReturnValue(false);
        const handler = getIpcHandler(
          "main-window:is-maximized",
          ipcHandlerCalls,
        );
        const result = await handler();

        expect(result).toBe(false);
      });

      it("should return true when window is maximized", async () => {
        mockBrowserWindowIsMaximized.mockReturnValue(true);
        const handler = getIpcHandler(
          "main-window:is-maximized",
          ipcHandlerCalls,
        );
        const result = await handler();

        expect(result).toBe(true);
      });

      it("should return false when the window method is unavailable", async () => {
        browserWindowInstances[0].isMaximized = undefined;
        const handler = getIpcHandler(
          "main-window:is-maximized",
          ipcHandlerCalls,
        );

        await expect(handler()).resolves.toBe(false);
      });
    });

    describe("main-window:close", () => {
      it("should close the window and destroy overlay when exit action is 'exit'", async () => {
        mockSettingsGet.mockResolvedValue("exit");

        const handler = getIpcHandler("main-window:close", ipcHandlerCalls);
        await handler();

        expect(mockOverlayDestroy).toHaveBeenCalled();
        expect(mockBrowserWindowClose).toHaveBeenCalled();
        expect(mockBrowserWindowHide).not.toHaveBeenCalled();
      });

      it("should hide the window when exit action is 'minimize'", async () => {
        mockSettingsGet.mockResolvedValue("minimize");

        const handler = getIpcHandler("main-window:close", ipcHandlerCalls);
        await handler();

        expect(mockBrowserWindowHide).toHaveBeenCalled();
        expect(mockOverlayDestroy).not.toHaveBeenCalled();
        expect(mockBrowserWindowClose).not.toHaveBeenCalled();
      });

      it("should default to quitting when exit action is undefined", async () => {
        mockSettingsGet.mockResolvedValue(undefined);

        const handler = getIpcHandler("main-window:close", ipcHandlerCalls);
        await handler();

        expect(mockOverlayDestroy).toHaveBeenCalled();
        expect(mockBrowserWindowClose).toHaveBeenCalled();
      });

      it("should default to quitting when exit action is null", async () => {
        mockSettingsGet.mockResolvedValue(null);

        const handler = getIpcHandler("main-window:close", ipcHandlerCalls);
        await handler();

        expect(mockOverlayDestroy).toHaveBeenCalled();
        expect(mockBrowserWindowClose).toHaveBeenCalled();
      });

      it("should default to quitting when exit action is an unknown string", async () => {
        mockSettingsGet.mockResolvedValue("unknown-action");

        const handler = getIpcHandler("main-window:close", ipcHandlerCalls);
        await handler();

        // Neither "exit" nor "minimize", so byDefaultQuitApp = true
        expect(mockOverlayDestroy).toHaveBeenCalled();
        expect(mockBrowserWindowClose).toHaveBeenCalled();
      });
    });
  });

  // ─── IPC: file dialog ────────────────────────────────────────────────────

  describe("IPC: select-file", () => {
    beforeEach(async () => {
      await service.createMainWindow();
      ipcHandlerCalls = captureIpcHandlers();
    });

    it("lets Mac users browse inside app bundles when selecting a log", async () => {
      Object.defineProperty(process, "platform", { value: "darwin" });
      await getIpcHandler("select-file", ipcHandlerCalls)({}, {});
      expect(mockDialogShowOpenDialog).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          properties: ["openFile", "treatPackageAsDirectory"],
        }),
      );
    });

    it("should validate options before showing the dialog", async () => {
      const handler = getIpcHandler("select-file", ipcHandlerCalls);
      const options = {
        title: "Pick a file",
        filters: [],
        properties: ["openFile"],
      };

      await handler({ sender: { id: 1 } }, options);

      expect(mockValidateFileDialogOptions).toHaveBeenCalledWith(
        options,
        "select-file",
      );
    });

    it("should return the first selected file path when not canceled", async () => {
      mockDialogShowOpenDialog.mockResolvedValue({
        canceled: false,
        filePaths: ["/selected/file.csv", "/other/file.csv"],
      });

      const handler = getIpcHandler("select-file", ipcHandlerCalls);
      const result = await handler({ sender: { id: 1 } }, {});

      expect(result).toBe("/selected/file.csv");
    });

    it("should return undefined when dialog is canceled", async () => {
      mockDialogShowOpenDialog.mockResolvedValue({
        canceled: true,
        filePaths: [],
      });

      const handler = getIpcHandler("select-file", ipcHandlerCalls);
      const result = await handler({ sender: { id: 1 } }, {});

      expect(result).toBeUndefined();
    });

    it("should pass validated options to showOpenDialog", async () => {
      mockValidateFileDialogOptions.mockReturnValue({
        title: "Validated Title",
        filters: [{ name: "CSV", extensions: ["csv"] }],
        properties: ["openFile"],
      });

      const handler = getIpcHandler("select-file", ipcHandlerCalls);
      await handler({ sender: { id: 1 } }, {});

      expect(mockDialogShowOpenDialog).toHaveBeenCalledWith(expect.anything(), {
        title: "Validated Title",
        filters: [{ name: "CSV", extensions: ["csv"] }],
        properties: ["openFile"],
      });
    });

    it("should reject select-file from untrusted sender", async () => {
      mockAssertTrustedSender.mockImplementation(() => {
        throw new MockIpcValidationError(
          "select-file",
          "[Security] IPC call from untrusted webContents (id=999)",
        );
      });

      const handler = getIpcHandler("select-file", ipcHandlerCalls);

      await expect(handler({ sender: { id: 999 } }, {})).rejects.toThrow(
        "untrusted webContents",
      );

      expect(mockAssertTrustedSender).toHaveBeenCalled();
      expect(mockDialogShowOpenDialog).not.toHaveBeenCalled();
    });
  });

  // ─── Security: will-navigate ─────────────────────────────────────────────

  describe("Mac exit behavior", () => {
    it("quits the app when the user chooses exit via the custom close button", async () => {
      Object.defineProperty(process, "platform", { value: "darwin" });
      await service.createMainWindow();
      mockSettingsGet.mockResolvedValue("exit");
      await getIpcHandler("main-window:close")();
      expect(mockAppServiceQuit).toHaveBeenCalledOnce();
    });

    it("keeps the app running when the user chooses hide", async () => {
      Object.defineProperty(process, "platform", { value: "darwin" });
      await service.createMainWindow();
      mockSettingsGet.mockResolvedValue("minimize");
      await getIpcHandler("main-window:close")();
      expect(mockBrowserWindowHide).toHaveBeenCalledOnce();
      expect(mockAppServiceQuit).not.toHaveBeenCalled();
    });

    it("quits after a native close when the exit preference is set", async () => {
      Object.defineProperty(process, "platform", { value: "darwin" });
      await service.createMainWindow();
      mockSettingsGet.mockResolvedValue("exit");
      await getWindowOnHandler("close")({ preventDefault: vi.fn() });
      expect(mockAppServiceQuit).toHaveBeenCalledOnce();
    });
  });

  describe("Security: will-navigate", () => {
    beforeEach(async () => {
      await service.createMainWindow();
    });

    it("should allow navigation to the dev server origin", () => {
      const navHandler = getWebContentsOnHandler("will-navigate");
      const mockEvent = { preventDefault: vi.fn() };

      navHandler(mockEvent, "http://localhost:5173/some-page");

      expect(mockEvent.preventDefault).not.toHaveBeenCalled();
    });

    it("should block navigation to untrusted URLs", () => {
      const consoleSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

      const navHandler = getWebContentsOnHandler("will-navigate");
      const mockEvent = { preventDefault: vi.fn() };

      navHandler(mockEvent, "https://evil-site.com/phishing");

      expect(mockEvent.preventDefault).toHaveBeenCalled();
      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining("Blocked navigation"),
      );
    });

    it("should block navigation to file:// URLs when using dev server", () => {
      const navHandler = getWebContentsOnHandler("will-navigate");
      const mockEvent = { preventDefault: vi.fn() };

      navHandler(mockEvent, "file:///etc/passwd");

      expect(mockEvent.preventDefault).toHaveBeenCalled();
    });
  });

  // ─── Security: window.open ───────────────────────────────────────────────

  describe("Security: window.open handler", () => {
    beforeEach(async () => {
      await service.createMainWindow();
    });

    it("should allow opening GitHub Discussions URLs externally", () => {
      const openHandler =
        mockBrowserWindowWebContentsSetWindowOpenHandler.mock.calls[0][0];

      const result = openHandler({
        url: "https://github.com/orgs/navali-creations/discussions",
      });

      expect(mockShellOpenExternal).toHaveBeenCalledWith(
        "https://github.com/orgs/navali-creations/discussions",
      );
      expect(result).toEqual({ action: "deny" });
    });

    it("should allow opening PoE OAuth URLs externally", () => {
      const openHandler =
        mockBrowserWindowWebContentsSetWindowOpenHandler.mock.calls[0][0];

      const result = openHandler({
        url: "https://www.pathofexile.com/oauth/authorize?client_id=foo",
      });

      expect(mockShellOpenExternal).toHaveBeenCalledWith(
        "https://www.pathofexile.com/oauth/authorize?client_id=foo",
      );
      expect(result).toEqual({ action: "deny" });
    });

    it("should allow opening Navali Creations GitHub URLs externally", () => {
      const openHandler =
        mockBrowserWindowWebContentsSetWindowOpenHandler.mock.calls[0][0];

      const result = openHandler({
        url: "https://github.com/navali-creations/soothsayer",
      });

      expect(mockShellOpenExternal).toHaveBeenCalledWith(
        "https://github.com/navali-creations/soothsayer",
      );
      expect(result).toEqual({ action: "deny" });
    });

    it("should allow opening PoEDB URLs externally", () => {
      const openHandler =
        mockBrowserWindowWebContentsSetWindowOpenHandler.mock.calls[0][0];
      const url = "https://poedb.tw/us/A_Chilling_Wind";

      const result = openHandler({ url });

      expect(mockShellOpenExternal).toHaveBeenCalledWith(url);
      expect(result).toEqual({ action: "deny" });
    });

    it("should allow opening PoE2DB URLs externally", () => {
      const openHandler =
        mockBrowserWindowWebContentsSetWindowOpenHandler.mock.calls[0][0];
      const url = "https://poe2db.tw/us/The_Doctor";

      const result = openHandler({ url });

      expect(mockShellOpenExternal).toHaveBeenCalledWith(url);
      expect(result).toEqual({ action: "deny" });
    });

    it.each([
      "https://poedb.tw.evil.example/us/A_Chilling_Wind",
      "https://wraeclast.cards.evil.example/path-of-exile",
      "https://github.com/navali-creations.evil.example/soothsayer",
      "https://github.com/orgs/navali-creations.evil.example/discussions",
      "https://www.pathofexile.com/oauth/authorize.evil",
      "not a valid url",
    ])("should deny allowlist lookalikes and malformed URLs", (url) => {
      const openHandler =
        mockBrowserWindowWebContentsSetWindowOpenHandler.mock.calls[0][0];

      const result = openHandler({ url });

      expect(mockShellOpenExternal).not.toHaveBeenCalled();
      expect(result).toEqual({ action: "deny" });
    });

    it("should block and log non-allowlisted URLs", () => {
      const consoleSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

      const openHandler =
        mockBrowserWindowWebContentsSetWindowOpenHandler.mock.calls[0][0];

      const result = openHandler({
        url: "https://malicious-site.com/steal-data",
      });

      expect(mockShellOpenExternal).not.toHaveBeenCalled();
      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining("Blocked window.open"),
      );
      expect(result).toEqual({ action: "deny" });
    });
  });

  // ─── emitOnMainWindowClose ───────────────────────────────────────────────

  describe("emitOnMainWindowClose", () => {
    it("should hide window when isQuitting is false and exit action is 'minimize'", async () => {
      mockAppServiceIsQuitting.value = false;
      await service.createMainWindow();

      const closeHandler = getWindowOnHandler("close");
      const mockEvent = { preventDefault: vi.fn() };

      mockSettingsGet.mockResolvedValue("minimize");
      await closeHandler(mockEvent);

      expect(mockEvent.preventDefault).toHaveBeenCalled();
      expect(mockBrowserWindowHide).toHaveBeenCalled();
      expect(mockBrowserWindowClose).not.toHaveBeenCalled();
    });

    it("should close and quit when isQuitting is false and exit action is 'exit'", async () => {
      mockAppServiceIsQuitting.value = false;
      await service.createMainWindow();

      const closeHandler = getWindowOnHandler("close");
      const mockEvent = { preventDefault: vi.fn() };

      mockSettingsGet.mockResolvedValue("exit");
      await closeHandler(mockEvent);

      expect(mockEvent.preventDefault).toHaveBeenCalled();
      expect(mockOverlayDestroy).toHaveBeenCalled();
      expect(mockBrowserWindowClose).toHaveBeenCalled();
      expect(mockBrowserWindowHide).not.toHaveBeenCalled();
    });

    it("should default to quitting when isQuitting is false and exit action is undefined", async () => {
      mockAppServiceIsQuitting.value = false;
      await service.createMainWindow();

      const closeHandler = getWindowOnHandler("close");
      const mockEvent = { preventDefault: vi.fn() };

      mockSettingsGet.mockResolvedValue(undefined);
      await closeHandler(mockEvent);

      expect(mockEvent.preventDefault).toHaveBeenCalled();
      expect(mockOverlayDestroy).toHaveBeenCalled();
      expect(mockBrowserWindowClose).toHaveBeenCalled();
    });

    it("should allow close when isQuitting is true", async () => {
      mockAppServiceIsQuitting.value = false;
      await service.createMainWindow();

      // Set isQuitting *after* window creation so all handlers are registered
      mockAppServiceIsQuitting.value = true;

      const closeHandler = getWindowOnHandler("close");
      const mockEvent = { preventDefault: vi.fn() };

      closeHandler(mockEvent);

      expect(mockEvent.preventDefault).not.toHaveBeenCalled();
      expect(mockBrowserWindowHide).not.toHaveBeenCalled();
    });
  });

  // ─── Combined: IPC close + native close interaction ──────────────────────

  describe("combined: IPC close handler + emitOnMainWindowClose interaction", () => {
    it("should allow app to quit even when user prefers minimize (isQuitting = true)", async () => {
      mockAppServiceIsQuitting.value = false;
      await service.createMainWindow();
      ipcHandlerCalls = captureIpcHandlers();

      // Get both handlers before any mock clearing
      const ipcCloseHandler = getIpcHandler(
        "main-window:close",
        ipcHandlerCalls,
      );
      const nativeCloseHandler = getWindowOnHandler("close");

      // Step 1: User clicks X with minimize preference → window hides
      mockSettingsGet.mockResolvedValue("minimize");
      await ipcCloseHandler();

      expect(mockBrowserWindowHide).toHaveBeenCalled();
      expect(mockBrowserWindowClose).not.toHaveBeenCalled();

      // Step 2: Later, the app is truly quitting (e.g. "Quit" from tray)
      mockAppServiceIsQuitting.value = true;
      mockBrowserWindowHide.mockClear();

      const mockEvent = { preventDefault: vi.fn() };
      nativeCloseHandler(mockEvent);

      // Native close should NOT be intercepted — app should quit
      expect(mockEvent.preventDefault).not.toHaveBeenCalled();
      expect(mockBrowserWindowHide).not.toHaveBeenCalled();
    });

    it("native close (Alt+F4) should hide when user prefers minimize", async () => {
      mockAppServiceIsQuitting.value = false;
      await service.createMainWindow();

      const nativeCloseHandler = getWindowOnHandler("close");
      const mockEvent = { preventDefault: vi.fn() };

      mockSettingsGet.mockResolvedValue("minimize");
      await nativeCloseHandler(mockEvent);

      expect(mockEvent.preventDefault).toHaveBeenCalled();
      expect(mockBrowserWindowHide).toHaveBeenCalled();
      expect(mockBrowserWindowClose).not.toHaveBeenCalled();
    });

    it("native close (Alt+F4) should quit when user prefers exit", async () => {
      mockAppServiceIsQuitting.value = false;
      await service.createMainWindow();

      const nativeCloseHandler = getWindowOnHandler("close");
      const mockEvent = { preventDefault: vi.fn() };

      mockSettingsGet.mockResolvedValue("exit");
      await nativeCloseHandler(mockEvent);

      expect(mockEvent.preventDefault).toHaveBeenCalled();
      expect(mockOverlayDestroy).toHaveBeenCalled();
      expect(mockBrowserWindowClose).toHaveBeenCalled();
      expect(mockBrowserWindowHide).not.toHaveBeenCalled();
    });

    it("should not intercept native close when user prefers exit and clicks X via IPC", async () => {
      mockAppServiceIsQuitting.value = false;
      await service.createMainWindow();
      ipcHandlerCalls = captureIpcHandlers();

      const ipcCloseHandler = getIpcHandler(
        "main-window:close",
        ipcHandlerCalls,
      );
      const nativeCloseHandler = getWindowOnHandler("close");

      // User clicks X with exit preference
      mockSettingsGet.mockResolvedValue("exit");
      await ipcCloseHandler();

      // IPC handler should call close() and destroy overlay
      expect(mockOverlayDestroy).toHaveBeenCalled();
      expect(mockBrowserWindowClose).toHaveBeenCalled();

      // Simulate what Electron does: close() triggers the native "close" event.
      // Since the user explicitly chose "exit", this should NOT be intercepted.
      const mockEvent = { preventDefault: vi.fn() };
      nativeCloseHandler(mockEvent);

      expect(mockEvent.preventDefault).not.toHaveBeenCalled();
      expect(mockBrowserWindowHide).not.toHaveBeenCalled();
    });
  });

  // ─── showAppOnceReadyToShow ──────────────────────────────────────────────

  describe("showAppOnceReadyToShow", () => {
    it("should ignore ready-to-show setup before a BrowserWindow exists", () => {
      expect(() => service.showAppOnceReadyToShow()).not.toThrow();
      expect(mockBrowserWindowOnce).not.toHaveBeenCalled();
    });

    it("should show the window when not set to open minimized", async () => {
      mockSettingsGet.mockResolvedValue(false);

      await service.createMainWindow();

      const readyHandler = getWindowOnceHandler("ready-to-show");
      await readyHandler();

      expect(mockBrowserWindowShow).toHaveBeenCalled();
    });

    it("should NOT show the window when openAtLogin AND openAtLoginMinimized are both true", async () => {
      await service.createMainWindow();

      // Reset show calls before testing the handler
      mockBrowserWindowShow.mockClear();

      // Clear any queued mock return values, then set fresh ones for the handler
      mockSettingsGet.mockReset();
      mockSettingsGet.mockResolvedValueOnce(true); // openAtLogin
      mockSettingsGet.mockResolvedValueOnce(true); // openAtLoginMinimized

      const readyHandler = getWindowOnceHandler("ready-to-show");
      await readyHandler();

      expect(mockBrowserWindowShow).not.toHaveBeenCalled();
    });

    it("should show the window when openAtLogin is true but minimized is false", async () => {
      await service.createMainWindow();

      mockBrowserWindowShow.mockClear();

      mockSettingsGet.mockResolvedValueOnce(true); // openAtLogin
      mockSettingsGet.mockResolvedValueOnce(false); // openAtLoginMinimized

      const readyHandler = getWindowOnceHandler("ready-to-show");
      await readyHandler();

      expect(mockBrowserWindowShow).toHaveBeenCalled();
    });
  });

  // ─── getAppIcon ──────────────────────────────────────────────────────────

  describe("getAppIcon (via createMainWindow)", () => {
    describe("in development mode", () => {
      beforeEach(() => {
        mockAppIsPackaged.value = false;
        mockAppGetAppPath.mockReturnValue("/mock-app-path");
      });

      it("should use windows icon path on win32", async () => {
        Object.defineProperty(process, "platform", { value: "win32" });

        resetSingleton(MainWindowService);
        const svc = MainWindowService.getInstance();
        mockNativeImageCreateFromPath.mockClear();

        await svc.createMainWindow();

        const iconPath = (
          mockNativeImageCreateFromPath.mock.calls as any[][]
        )[0][0] as string;
        const parts = iconPath.split(path.sep);

        expect(parts).toContain("renderer");
        expect(parts).toContain("logo");
        expect(parts).toContain("windows");
        expect(parts[parts.length - 1]).toBe("icon.ico");
      });

      it("should use macOS icon path on darwin", async () => {
        Object.defineProperty(process, "platform", { value: "darwin" });

        resetSingleton(MainWindowService);
        const svc = MainWindowService.getInstance();
        mockNativeImageCreateFromPath.mockClear();

        await svc.createMainWindow();

        const iconPath = (
          mockNativeImageCreateFromPath.mock.calls as any[][]
        )[0][0] as string;
        const parts = iconPath.split(path.sep);

        expect(parts).toContain("macos");
        expect(parts[parts.length - 1]).toBe("512x512.png");
      });

      it("should use linux icon path on linux", async () => {
        Object.defineProperty(process, "platform", { value: "linux" });

        resetSingleton(MainWindowService);
        const svc = MainWindowService.getInstance();
        mockNativeImageCreateFromPath.mockClear();

        await svc.createMainWindow();

        const iconPath = (
          mockNativeImageCreateFromPath.mock.calls as any[][]
        )[0][0] as string;
        const parts = iconPath.split(path.sep);

        expect(parts).toContain("linux");
        expect(parts).toContain("icons");
        expect(parts[parts.length - 1]).toBe("512x512.png");
      });
    });

    describe("in production mode", () => {
      let originalResourcesPath: string | undefined;

      beforeEach(() => {
        mockAppIsPackaged.value = true;
        originalResourcesPath = process.resourcesPath;
        Object.defineProperty(process, "resourcesPath", {
          value: "/mock-resources",
          writable: true,
          configurable: true,
        });
      });

      afterEach(() => {
        if (originalResourcesPath !== undefined) {
          Object.defineProperty(process, "resourcesPath", {
            value: originalResourcesPath,
            writable: true,
            configurable: true,
          });
        }
      });

      it("should use resourcesPath instead of appPath on win32", async () => {
        Object.defineProperty(process, "platform", { value: "win32" });

        resetSingleton(MainWindowService);
        const svc = MainWindowService.getInstance();
        mockNativeImageCreateFromPath.mockClear();

        await svc.createMainWindow();

        const iconPath = (
          mockNativeImageCreateFromPath.mock.calls as any[][]
        )[0][0] as string;
        expect(iconPath).toContain("mock-resources");
        expect(iconPath).not.toContain("renderer");
      });

      it("should use resourcesPath for macOS in production", async () => {
        Object.defineProperty(process, "platform", { value: "darwin" });

        resetSingleton(MainWindowService);
        const svc = MainWindowService.getInstance();
        mockNativeImageCreateFromPath.mockClear();

        await svc.createMainWindow();

        const iconPath = (
          mockNativeImageCreateFromPath.mock.calls as any[][]
        )[0][0] as string;
        expect(iconPath).toContain("mock-resources");
        const parts = iconPath.split(path.sep);
        expect(parts).toContain("macos");
      });

      it("should use resourcesPath for linux in production", async () => {
        Object.defineProperty(process, "platform", { value: "linux" });

        resetSingleton(MainWindowService);
        const svc = MainWindowService.getInstance();
        mockNativeImageCreateFromPath.mockClear();

        await svc.createMainWindow();

        const iconPath = (
          mockNativeImageCreateFromPath.mock.calls as any[][]
        )[0][0] as string;
        expect(iconPath).toContain("mock-resources");
        const parts = iconPath.split(path.sep);
        expect(parts).toContain("linux");
      });
    });
  });

  // ─── Edge cases ──────────────────────────────────────────────────────────

  describe("edge cases", () => {
    it("should handle isDestroyed when mainWindow is destroyed", async () => {
      await service.createMainWindow();

      // Simulate destroyed window — isDestroyed() returns !this.mainWindow || this.mainWindow.isDestroyed()
      // mainWindow exists, so it delegates to the mock's isDestroyed which we set to true
      mockBrowserWindowIsDestroyed.mockReturnValue(true);
      expect(service.isDestroyed()).toBe(true);
    });

    it("should log warning when Supabase is not configured", async () => {
      mockSupabaseIsConfigured.mockReturnValue(false);
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

      await service.createMainWindow();

      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining("Supabase (not configured"),
      );
      warnSpy.mockRestore();
      mockSupabaseIsConfigured.mockReturnValue(true);
    });
  });

  // ─── Full lifecycle ──────────────────────────────────────────────────────

  describe("full lifecycle", () => {
    it("should handle create -> use caption events -> security -> close", async () => {
      // 1. Create window
      await service.createMainWindow();
      ipcHandlerCalls = captureIpcHandlers();

      expect(browserWindowInstances).toHaveLength(1);
      expect(service.getWindow()).not.toBeNull();
      expect(service.isDestroyed()).toBe(false);

      // 2. Use minimize
      const minimizeHandler = getIpcHandler(
        "main-window:minimize",
        ipcHandlerCalls,
      );
      await minimizeHandler();
      expect(mockBrowserWindowMinimize).toHaveBeenCalled();

      // 3. Use maximize
      const maximizeHandler = getIpcHandler(
        "main-window:maximize",
        ipcHandlerCalls,
      );
      await maximizeHandler();
      expect(mockBrowserWindowMaximize).toHaveBeenCalled();

      // 4. Check is-maximized
      mockBrowserWindowIsMaximized.mockReturnValue(true);
      const isMaxHandler = getIpcHandler(
        "main-window:is-maximized",
        ipcHandlerCalls,
      );
      const isMaxResult = await isMaxHandler();
      expect(isMaxResult).toBe(true);

      // 5. Unmaximize
      const unmaximizeHandler = getIpcHandler(
        "main-window:unmaximize",
        ipcHandlerCalls,
      );
      await unmaximizeHandler();
      expect(mockBrowserWindowUnmaximize).toHaveBeenCalled();

      // 6. Test security: block malicious navigation
      const navHandler = getWebContentsOnHandler("will-navigate");
      const mockNavEvent = { preventDefault: vi.fn() };
      navHandler(mockNavEvent, "https://malicious.com");
      expect(mockNavEvent.preventDefault).toHaveBeenCalled();

      // 7. Test security: allow GitHub discussions
      const openHandler =
        mockBrowserWindowWebContentsSetWindowOpenHandler.mock.calls[0][0];
      openHandler({
        url: "https://github.com/orgs/navali-creations/discussions",
      });
      expect(mockShellOpenExternal).toHaveBeenCalledWith(
        "https://github.com/orgs/navali-creations/discussions",
      );

      // 8. Close with exit action
      mockSettingsGet.mockResolvedValue("exit");
      const closeHandler = getIpcHandler("main-window:close", ipcHandlerCalls);
      await closeHandler();
      expect(mockOverlayDestroy).toHaveBeenCalled();
      expect(mockBrowserWindowClose).toHaveBeenCalled();
    });
  });

  // ─── State management ────────────────────────────────────────────────────

  describe("state management", () => {
    it("should maintain singleton across createMainWindow calls", async () => {
      const instance1 = MainWindowService.getInstance();
      await instance1.createMainWindow();

      const instance2 = MainWindowService.getInstance();
      expect(instance1).toBe(instance2);
    });
  });

  // ─── show() ──────────────────────────────────────────────────────────────

  describe("show", () => {
    it("should do nothing when mainWindow is null (before create)", () => {
      service.show();

      expect(mockBrowserWindowShow).not.toHaveBeenCalled();
      expect(mockBrowserWindowFocus).not.toHaveBeenCalled();
    });

    it("should do nothing when mainWindow is destroyed", async () => {
      await service.createMainWindow();
      mockBrowserWindowIsDestroyed.mockReturnValue(true);

      service.show();

      expect(mockBrowserWindowShow).toHaveBeenCalledTimes(0);
      expect(mockBrowserWindowFocus).not.toHaveBeenCalled();

      mockBrowserWindowIsDestroyed.mockReturnValue(false);
    });

    it("should show and focus the window when not minimized", async () => {
      await service.createMainWindow();
      mockBrowserWindowShow.mockClear();
      mockBrowserWindowIsMinimized.mockReturnValue(false);

      service.show();

      expect(mockBrowserWindowRestore).not.toHaveBeenCalled();
      expect(mockBrowserWindowShow).toHaveBeenCalled();
      expect(mockBrowserWindowFocus).toHaveBeenCalled();
    });

    it("should restore, show, and focus the window when minimized", async () => {
      await service.createMainWindow();
      mockBrowserWindowShow.mockClear();
      mockBrowserWindowIsMinimized.mockReturnValue(true);

      service.show();

      expect(mockBrowserWindowRestore).toHaveBeenCalled();
      expect(mockBrowserWindowShow).toHaveBeenCalled();
      expect(mockBrowserWindowFocus).toHaveBeenCalled();

      mockBrowserWindowIsMinimized.mockReturnValue(false);
    });
  });

  // ─── Native window state persistence ─────────────────────────────────────

  describe("native window state persistence", () => {
    it("should enable Electron persistence with a stable window name", async () => {
      await service.createMainWindow();

      expect(browserWindowOptions[0]).toMatchObject({
        name: "soothsayer-main",
        windowStatePersistence: true,
        width: 1200,
        height: 800,
      });
    });

    it("should use visible legacy bounds as the initial fallback", async () => {
      const savedBounds = { x: 200, y: 150, width: 1400, height: 900 };
      mockSettingsGet.mockResolvedValueOnce(savedBounds);

      resetSingleton(MainWindowService);
      const svc = MainWindowService.getInstance();
      await svc.createMainWindow();

      expect(browserWindowOptions[0]).toMatchObject(savedBounds);
      expect(mockSettingsSet).toHaveBeenCalledWith("mainWindowBounds", null);
    });

    it("should ignore off-screen legacy bounds", async () => {
      const offScreenBounds = { x: 9999, y: 9999, width: 1200, height: 800 };
      mockSettingsGet.mockResolvedValueOnce(offScreenBounds);

      mockScreenGetAllDisplays.mockReturnValue([
        { workArea: { x: 0, y: 0, width: 1920, height: 1080 } },
      ]);

      resetSingleton(MainWindowService);
      const svc = MainWindowService.getInstance();
      await svc.createMainWindow();

      expect(browserWindowOptions[0]).toMatchObject({
        width: 1200,
        height: 800,
      });
      expect(browserWindowOptions[0]).not.toHaveProperty("x");
      expect(browserWindowOptions[0]).not.toHaveProperty("y");
      expect(mockSettingsSet).toHaveBeenCalledWith("mainWindowBounds", null);
    });

    it("should keep running when legacy bounds cleanup fails", async () => {
      mockSettingsGet.mockResolvedValueOnce({
        x: 200,
        y: 150,
        width: 1400,
        height: 900,
      });
      mockSettingsSet.mockRejectedValueOnce(new Error("settings unavailable"));
      const consoleWarn = vi
        .spyOn(console, "warn")
        .mockImplementation(() => {});

      await expect(service.createMainWindow()).resolves.toBeUndefined();

      expect(consoleWarn).toHaveBeenCalledWith(
        "[MainWindow] Failed to clear legacy window bounds:",
        expect.any(Error),
      );
    });
  });

  describe("remaining lifecycle failures", () => {
    it("contains overlay marker failures", async () => {
      await service.createMainWindow();
      mockAppPerformanceRecordOverlayMarker.mockImplementationOnce(() => {
        throw new Error("marker failed");
      });
      const visibilityHandler = mockOverlayOnVisibilityChange.mock.calls[0][0];

      expect(() => visibilityHandler(true)).not.toThrow();
    });

    it("handles non-Error interrupted renderer loads", async () => {
      mockBrowserWindowLoadURL.mockRejectedValueOnce("ERR_FAILED");

      await expect(service.createMainWindow()).resolves.toBeUndefined();
    });
  });
});
