import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// ─── Hoisted mock functions (available inside vi.mock factories) ─────────────
const {
  mockSquirrelStartup,
  mockSentryInitialize,
  mockSentryDisable,
  mockSentryGetInstance,
  mockSentryCaptureException,
  mockAppGetInstance,
  mockAppQuit,
  mockElectronAppQuit,
  mockAppEmitSecondInstance,
  mockAppEmitRestart,
  mockAppEmitGetVersion,
  mockAppEmitOpenUrl,
  mockAppEmitActivate,
  mockAppQuitOnAllWindowsClosed,
  mockAppBeforeQuitCloseWindowsAndDestroyElements,
  mockAppIsQuitting,
  mockMainWindowGetInstance,
  mockMainWindowCreateMainWindow,
  mockOverlayGetInstance,
  mockAppSetupGetInstance,
  mockRarityInsightsServiceGetInstance,
  mockProfitForecastGetInstance,
  mockStorageServiceGetInstance,
  mockSupabaseGetInstance,
  mockSupabaseConfigure,
  mockSettingsGet,
  mockRequestSingleInstanceLock,
  mockWhenReady,
  mockIsPackaged,
  mockInstallExtension,
  mockREDUX_DEVTOOLS,
} = vi.hoisted(() => ({
  mockSquirrelStartup: { value: false },
  mockSentryInitialize: vi.fn().mockResolvedValue(undefined),
  mockSentryDisable: vi.fn().mockResolvedValue(undefined),
  mockSentryGetInstance: vi.fn(),
  mockSentryCaptureException: vi.fn(),
  mockAppGetInstance: vi.fn(),
  mockAppQuit: vi.fn(),
  mockElectronAppQuit: vi.fn(),
  mockAppEmitSecondInstance: vi.fn(),
  mockAppEmitRestart: vi.fn(),
  mockAppEmitGetVersion: vi.fn(),
  mockAppEmitOpenUrl: vi.fn(),
  mockAppEmitActivate: vi.fn(),
  mockAppQuitOnAllWindowsClosed: vi.fn(),
  mockAppBeforeQuitCloseWindowsAndDestroyElements: vi.fn(),
  mockAppIsQuitting: { value: true },
  mockMainWindowGetInstance: vi.fn(),
  mockMainWindowCreateMainWindow: vi.fn(),
  mockOverlayGetInstance: vi.fn(),
  mockAppSetupGetInstance: vi.fn(),
  mockRarityInsightsServiceGetInstance: vi.fn(),
  mockProfitForecastGetInstance: vi.fn(),
  mockStorageServiceGetInstance: vi.fn(),
  mockSupabaseGetInstance: vi.fn(),
  mockSupabaseConfigure: vi.fn(),
  mockSettingsGet: vi.fn().mockResolvedValue(true),
  mockRequestSingleInstanceLock: vi.fn(() => true),
  mockWhenReady: vi.fn(() => Promise.resolve()),
  mockIsPackaged: { value: false },
  mockInstallExtension: vi.fn(() =>
    Promise.resolve({ name: "Redux DevTools" }),
  ),
  mockREDUX_DEVTOOLS: "REDUX_DEVTOOLS_ID",
}));

// ─── Hoisted env vars holder ─────────────────────────────────────────────────
const mockEnv = vi.hoisted(() => ({
  VITE_SUPABASE_URL: "https://test.supabase.co",
  VITE_SUPABASE_PUBLISHABLE_KEY: "test-publishable-key",
  VITE_SUPABASE_ANON_KEY: "test-anon-key",
  VITE_SENTRY_DSN: "https://sentry.example.com/123",
}));

// ─── Mock electron-squirrel-startup ──────────────────────────────────────────
vi.mock("electron-squirrel-startup", () => ({
  get default() {
    return mockSquirrelStartup.value;
  },
}));

// ─── Mock SentryService (must be first — imported at top of main.ts) ────────
vi.mock("~/main/modules/sentry", () => {
  const sentryInstance = {
    initialize: mockSentryInitialize,
    disable: mockSentryDisable,
  };
  mockSentryGetInstance.mockReturnValue(sentryInstance);
  return {
    SentryService: {
      getInstance: mockSentryGetInstance,
    },
  };
});

vi.mock("~/main/modules/sentry/Sentry.reporter", () => ({
  captureSentryException: mockSentryCaptureException,
}));

// ─── Mock Electron ───────────────────────────────────────────────────────────
vi.mock("electron", () => ({
  app: {
    quit: mockElectronAppQuit,
    requestSingleInstanceLock: mockRequestSingleInstanceLock,
    whenReady: mockWhenReady,
    get isPackaged() {
      return mockIsPackaged.value;
    },
  },
}));

// ─── Mock electron-devtools-installer ────────────────────────────────────────
vi.mock("electron-devtools-installer", () => ({
  installExtension: mockInstallExtension,
  REDUX_DEVTOOLS: mockREDUX_DEVTOOLS,
}));

vi.mock("~/main/modules/app", () => {
  const mockAppInstance = {
    quit: mockAppQuit,
    emitSecondInstance: mockAppEmitSecondInstance,
    emitRestart: mockAppEmitRestart,
    emitGetVersion: mockAppEmitGetVersion,
    emitOpenUrl: mockAppEmitOpenUrl,
    emitActivate: mockAppEmitActivate,
    quitOnAllWindowsClosed: mockAppQuitOnAllWindowsClosed,
    beforeQuitCloseWindowsAndDestroyElements:
      mockAppBeforeQuitCloseWindowsAndDestroyElements,
    get isQuitting() {
      return mockAppIsQuitting.value;
    },
  };
  mockAppGetInstance.mockReturnValue(mockAppInstance);

  return {
    AppService: { getInstance: mockAppGetInstance },
  };
});

vi.mock("~/main/modules/main-window", () => {
  const mockMainWindowInstance = {
    createMainWindow: mockMainWindowCreateMainWindow,
  };
  mockMainWindowGetInstance.mockReturnValue(mockMainWindowInstance);

  return {
    MainWindowService: { getInstance: mockMainWindowGetInstance },
  };
});

vi.mock("~/main/modules/overlay", () => {
  const mockOverlayInstance = {};
  mockOverlayGetInstance.mockReturnValue(mockOverlayInstance);

  return {
    OverlayService: { getInstance: mockOverlayGetInstance },
  };
});

vi.mock("~/main/modules/app-setup", () => {
  const mockAppSetupInstance = {};
  mockAppSetupGetInstance.mockReturnValue(mockAppSetupInstance);

  return {
    AppSetupService: { getInstance: mockAppSetupGetInstance },
  };
});

vi.mock("~/main/modules/rarity-insights", () => {
  const mockRarityInsightsServiceInstance = {};
  mockRarityInsightsServiceGetInstance.mockReturnValue(
    mockRarityInsightsServiceInstance,
  );

  return {
    RarityInsightsService: {
      getInstance: mockRarityInsightsServiceGetInstance,
    },
  };
});

vi.mock("~/main/modules/supabase", () => {
  const mockSupabaseInstance = {
    configure: mockSupabaseConfigure,
  };
  mockSupabaseGetInstance.mockReturnValue(mockSupabaseInstance);

  return {
    SupabaseClientService: { getInstance: mockSupabaseGetInstance },
  };
});

vi.mock("~/main/modules/diag-log", () => ({
  DiagLogService: { getInstance: vi.fn(() => ({})) },
}));

vi.mock("~/main/modules/profit-forecast", () => ({
  ProfitForecastService: { getInstance: mockProfitForecastGetInstance },
}));

vi.mock("~/main/modules/settings-store", () => ({
  SettingsKey: {
    TelemetryCrashReporting: "telemetryCrashReporting",
  },
  SettingsStoreService: {
    getInstance: vi.fn(() => ({
      get: mockSettingsGet,
    })),
  },
}));

vi.mock("~/main/modules/storage", () => ({
  StorageService: { getInstance: mockStorageServiceGetInstance },
}));

// ─── Helpers ─────────────────────────────────────────────────────────────────

/**
 * Dynamically import main.ts. Because main.ts executes code at module-level,
 * we need to re-import it fresh for each test (after resetting module registry).
 */
async function importMain() {
  const mainModule = await import("../main");
  await mainModule.mainReady;
}

/**
 * Captures and invokes the `whenReady().then(...)` callback so we can test
 * what happens inside it.
 */
function setupWhenReadyCapture(): { invoke: () => Promise<void> } {
  let thenCallback: (() => Promise<void>) | undefined;
  const thenablePromise = {
    // biome-ignore lint/suspicious/noThenProperty: intentionally creating a thenable to mock app.whenReady()
    then: vi.fn((cb: () => Promise<void>) => {
      thenCallback = cb;
      return thenablePromise; // allow chaining
    }),
  };
  mockWhenReady.mockReturnValue(thenablePromise as any);

  return {
    async invoke() {
      if (!thenCallback) {
        throw new Error("whenReady().then() was not called");
      }
      await thenCallback();
    },
  };
}

// ─── Tests ───────────────────────────────────────────────────────────────────

// Mutable reference to import.meta.env for test mutations
const env = import.meta.env as unknown as Record<string, string | undefined>;

function setMainEnvValue(key: string, value: string | undefined): void {
  if (value === undefined) {
    delete env[key];
    delete process.env[key];
    return;
  }

  env[key] = value;
  vi.stubEnv(key, value);
}

describe("main.ts", () => {
  const originalEnv = { ...import.meta.env };

  beforeEach(() => {
    vi.clearAllMocks();
    // Reset module registry so main.ts can be re-imported fresh
    vi.resetModules();
    mockSquirrelStartup.value = false;

    // Default env with Supabase credentials present
    setMainEnvValue("VITE_SUPABASE_URL", mockEnv.VITE_SUPABASE_URL);
    setMainEnvValue(
      "VITE_SUPABASE_PUBLISHABLE_KEY",
      mockEnv.VITE_SUPABASE_PUBLISHABLE_KEY,
    );
    setMainEnvValue("VITE_SUPABASE_ANON_KEY", mockEnv.VITE_SUPABASE_ANON_KEY);
    // Default: single instance lock acquired, not packaged
    mockRequestSingleInstanceLock.mockReturnValue(true);
    mockIsPackaged.value = false;

    // Default: createMainWindow resolves
    mockMainWindowCreateMainWindow.mockResolvedValue(undefined);
    mockSentryInitialize.mockResolvedValue(undefined);
    mockSentryDisable.mockResolvedValue(undefined);
    mockSettingsGet.mockResolvedValue(true);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    // Restore env
    env.VITE_SUPABASE_URL = originalEnv.VITE_SUPABASE_URL;
    env.VITE_SUPABASE_PUBLISHABLE_KEY =
      originalEnv.VITE_SUPABASE_PUBLISHABLE_KEY;
    env.VITE_SUPABASE_ANON_KEY = originalEnv.VITE_SUPABASE_ANON_KEY;
  });

  it("exits installer helper launches before services or the single-instance lock start", async () => {
    mockSquirrelStartup.value = true;

    await importMain();

    expect(mockElectronAppQuit).toHaveBeenCalledTimes(1);
    expect(mockSentryInitialize).not.toHaveBeenCalled();
    expect(mockAppGetInstance).not.toHaveBeenCalled();
    expect(mockMainWindowGetInstance).not.toHaveBeenCalled();
    expect(mockRequestSingleInstanceLock).not.toHaveBeenCalled();
    expect(mockWhenReady).not.toHaveBeenCalled();
    expect(mockSentryCaptureException).not.toHaveBeenCalled();
  });

  // ─── Sentry Initialization ──────────────────────────────────────────────

  it("registers the Mac callback before asynchronous startup completes", async () => {
    let finishSentry: (() => void) | undefined;
    mockSentryInitialize.mockReturnValue(
      new Promise<void>((resolve) => {
        finishSentry = resolve;
      }),
    );
    const mainModule = await import("../main");
    expect(mockAppEmitOpenUrl).toHaveBeenCalledOnce();
    expect(mockWhenReady).not.toHaveBeenCalled();
    finishSentry?.();
    await mainModule.mainReady;
  });

  describe("Sentry initialization", () => {
    it("should get the SentryService singleton and call initialize at module load", async () => {
      const _capture = setupWhenReadyCapture();
      await importMain();

      expect(mockSentryGetInstance).toHaveBeenCalledTimes(1);
      expect(mockSentryInitialize).toHaveBeenCalledTimes(1);
    });

    it("should initialize Sentry before obtaining other service instances", async () => {
      const callOrder: string[] = [];
      mockSentryGetInstance.mockImplementation(() => {
        callOrder.push("sentry");
        return { initialize: mockSentryInitialize };
      });
      mockAppGetInstance.mockImplementation(() => {
        callOrder.push("app");
        return {
          quit: mockAppQuit,
          emitSecondInstance: mockAppEmitSecondInstance,
          emitRestart: mockAppEmitRestart,
          emitGetVersion: mockAppEmitGetVersion,
          emitOpenUrl: mockAppEmitOpenUrl,
          emitActivate: mockAppEmitActivate,
          quitOnAllWindowsClosed: mockAppQuitOnAllWindowsClosed,
          beforeQuitCloseWindowsAndDestroyElements:
            mockAppBeforeQuitCloseWindowsAndDestroyElements,
          get isQuitting() {
            return mockAppIsQuitting.value;
          },
        };
      });

      const _capture = setupWhenReadyCapture();
      await importMain();

      expect(callOrder[0]).toBe("sentry");
    });

    it("should NOT initialize Sentry when E2E_TESTING is set to 'true'", async () => {
      const originalE2E = process.env.E2E_TESTING;
      process.env.E2E_TESTING = "true";

      const _capture = setupWhenReadyCapture();
      await importMain();

      expect(mockSentryGetInstance).not.toHaveBeenCalled();
      expect(mockSentryInitialize).not.toHaveBeenCalled();

      // Restore
      if (originalE2E === undefined) {
        delete process.env.E2E_TESTING;
      } else {
        process.env.E2E_TESTING = originalE2E;
      }
    });
  });

  // ─── Service Instantiation ──────────────────────────────────────────────

  describe("service instantiation", () => {
    it("should get singleton instances of all required services", async () => {
      const _capture = setupWhenReadyCapture();
      await importMain();

      expect(mockAppGetInstance).toHaveBeenCalled();
      expect(mockMainWindowGetInstance).toHaveBeenCalled();
      expect(mockOverlayGetInstance).toHaveBeenCalled();
      expect(mockAppSetupGetInstance).toHaveBeenCalled();
      expect(mockSupabaseGetInstance).toHaveBeenCalled();
    });
  });

  // ─── Single Instance Lock ──────────────────────────────────────────────

  describe("single instance lock", () => {
    it("should request a single instance lock", async () => {
      const _capture = setupWhenReadyCapture();
      await importMain();

      expect(mockRequestSingleInstanceLock).toHaveBeenCalledTimes(1);
    });

    it("should quit the app when the single instance lock is NOT acquired", async () => {
      mockRequestSingleInstanceLock.mockReturnValue(false);

      await importMain();

      expect(mockAppQuit).toHaveBeenCalledTimes(1);
      // Should NOT call whenReady since we're quitting
      expect(mockWhenReady).not.toHaveBeenCalled();
    });

    it("should NOT quit when the single instance lock IS acquired", async () => {
      mockRequestSingleInstanceLock.mockReturnValue(true);
      const _capture = setupWhenReadyCapture();

      await importMain();

      expect(mockAppQuit).not.toHaveBeenCalled();
    });

    it("should register whenReady handler when lock is acquired", async () => {
      mockRequestSingleInstanceLock.mockReturnValue(true);
      const _capture = setupWhenReadyCapture();

      await importMain();

      expect(mockWhenReady).toHaveBeenCalledTimes(1);
    });

    it("should skip requestSingleInstanceLock when E2E_TESTING is set", async () => {
      const originalE2E = process.env.E2E_TESTING;
      process.env.E2E_TESTING = "true";

      const _capture = setupWhenReadyCapture();
      await importMain();

      // In E2E mode the lock is bypassed entirely so parallel workers
      // don't cause "Process failed to launch!" errors.
      expect(mockRequestSingleInstanceLock).not.toHaveBeenCalled();
      expect(mockAppQuit).not.toHaveBeenCalled();
      expect(mockWhenReady).toHaveBeenCalledTimes(1);

      // Restore
      if (originalE2E === undefined) {
        delete process.env.E2E_TESTING;
      } else {
        process.env.E2E_TESTING = originalE2E;
      }
    });
  });

  // ─── initializeSupabase ─────────────────────────────────────────────────

  describe("initializeSupabase", () => {
    it("should configure Supabase when both env vars are present", async () => {
      const capture = setupWhenReadyCapture();
      await importMain();
      await capture.invoke();

      expect(mockSupabaseConfigure).toHaveBeenCalledTimes(1);
      expect(mockSupabaseConfigure).toHaveBeenCalledWith(
        mockEnv.VITE_SUPABASE_URL,
        mockEnv.VITE_SUPABASE_PUBLISHABLE_KEY,
        mockEnv.VITE_SUPABASE_ANON_KEY,
      );
    });

    it("should fall back to the legacy anon key when the publishable key is missing", async () => {
      setMainEnvValue("VITE_SUPABASE_PUBLISHABLE_KEY", "");

      const capture = setupWhenReadyCapture();
      await importMain();
      await capture.invoke();

      expect(mockSupabaseConfigure).toHaveBeenCalledTimes(1);
      expect(mockSupabaseConfigure).toHaveBeenCalledWith(
        mockEnv.VITE_SUPABASE_URL,
        mockEnv.VITE_SUPABASE_ANON_KEY,
        mockEnv.VITE_SUPABASE_ANON_KEY,
      );
    });

    it("should NOT configure Supabase when VITE_SUPABASE_URL is missing", async () => {
      setMainEnvValue("VITE_SUPABASE_URL", "");

      const consoleSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

      const capture = setupWhenReadyCapture();
      await importMain();
      await capture.invoke();

      expect(mockSupabaseConfigure).not.toHaveBeenCalled();
      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining("Supabase credentials not found"),
      );
    });

    it("should NOT configure Supabase when both public API keys are missing", async () => {
      setMainEnvValue("VITE_SUPABASE_PUBLISHABLE_KEY", "");
      setMainEnvValue("VITE_SUPABASE_ANON_KEY", "");

      const consoleSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

      const capture = setupWhenReadyCapture();
      await importMain();
      await capture.invoke();

      expect(mockSupabaseConfigure).not.toHaveBeenCalled();
      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining("Supabase credentials not found"),
      );
    });

    it("should NOT configure Supabase when both env vars are missing", async () => {
      setMainEnvValue("VITE_SUPABASE_URL", "");
      setMainEnvValue("VITE_SUPABASE_PUBLISHABLE_KEY", "");
      setMainEnvValue("VITE_SUPABASE_ANON_KEY", "");

      const _consoleSpy = vi
        .spyOn(console, "warn")
        .mockImplementation(() => {});

      const capture = setupWhenReadyCapture();
      await importMain();
      await capture.invoke();

      expect(mockSupabaseConfigure).not.toHaveBeenCalled();
    });

    it("should NOT configure Supabase when env vars are deleted", async () => {
      setMainEnvValue("VITE_SUPABASE_URL", undefined);
      setMainEnvValue("VITE_SUPABASE_PUBLISHABLE_KEY", undefined);
      setMainEnvValue("VITE_SUPABASE_ANON_KEY", undefined);

      const consoleSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

      const capture = setupWhenReadyCapture();
      await importMain();
      await capture.invoke();

      expect(mockSupabaseConfigure).not.toHaveBeenCalled();
      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining("Supabase credentials not found"),
      );
    });

    it("should log a message when configuring Supabase from env vars", async () => {
      const consoleSpy = vi.spyOn(console, "log").mockImplementation(() => {});

      const capture = setupWhenReadyCapture();
      await importMain();
      await capture.invoke();

      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining(
          "Configuring Supabase from environment variables",
        ),
      );
    });

    it("should NOT configure Supabase when E2E_TESTING is set", async () => {
      const originalE2E = process.env.E2E_TESTING;
      process.env.E2E_TESTING = "true";

      const consoleSpy = vi.spyOn(console, "log").mockImplementation(() => {});

      const capture = setupWhenReadyCapture();
      await importMain();
      await capture.invoke();

      expect(mockSupabaseConfigure).not.toHaveBeenCalled();
      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining("E2E_TESTING detected"),
      );

      // Restore
      if (originalE2E === undefined) {
        delete process.env.E2E_TESTING;
      } else {
        process.env.E2E_TESTING = originalE2E;
      }
    });

    it("should catch and log error when configure rejects", async () => {
      mockSupabaseConfigure.mockRejectedValue(
        new Error("Auth failed after retries"),
      );

      const consoleSpy = vi
        .spyOn(console, "error")
        .mockImplementation(() => {});

      const capture = setupWhenReadyCapture();
      await importMain();
      await capture.invoke();

      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining("Supabase authentication failed"),
        expect.any(Error),
      );

      // App should continue — window creation should still happen
      expect(mockMainWindowCreateMainWindow).toHaveBeenCalledTimes(1);
    });
  });

  // ─── whenReady Lifecycle ────────────────────────────────────────────────

  describe("whenReady lifecycle", () => {
    it("should create the main window after whenReady resolves", async () => {
      const capture = setupWhenReadyCapture();
      await importMain();

      // Before invoking whenReady callback, window should not be created
      expect(mockMainWindowCreateMainWindow).not.toHaveBeenCalled();

      await capture.invoke();

      expect(mockMainWindowCreateMainWindow).toHaveBeenCalledTimes(1);
    });

    it("should call createMainWindow without arguments", async () => {
      const capture = setupWhenReadyCapture();
      await importMain();
      await capture.invoke();

      expect(mockMainWindowCreateMainWindow).toHaveBeenCalledWith();
    });

    it("should call emitSecondInstance with mainWindow after window creation", async () => {
      const capture = setupWhenReadyCapture();
      await importMain();
      await capture.invoke();

      expect(mockAppEmitSecondInstance).toHaveBeenCalledTimes(1);
      // It receives the mainWindow service instance
      expect(mockAppEmitSecondInstance).toHaveBeenCalledWith(
        mockMainWindowGetInstance(),
      );
    });

    it("should call emitRestart after window creation", async () => {
      const capture = setupWhenReadyCapture();
      await importMain();
      await capture.invoke();

      expect(mockAppEmitRestart).toHaveBeenCalledTimes(1);
    });

    it("should initialize Supabase before creating the main window", async () => {
      const callOrder: string[] = [];
      mockSupabaseConfigure.mockImplementation(async () => {
        callOrder.push("supabase");
      });
      mockMainWindowCreateMainWindow.mockImplementation(async () => {
        callOrder.push("createMainWindow");
      });

      const capture = setupWhenReadyCapture();
      await importMain();
      await capture.invoke();

      expect(callOrder).toEqual(["supabase", "createMainWindow"]);
    });

    it("should call emitSecondInstance, emitRestart, and emitGetVersion after createMainWindow resolves", async () => {
      const callOrder: string[] = [];
      mockMainWindowCreateMainWindow.mockImplementation(async () => {
        callOrder.push("createMainWindow");
      });
      mockAppEmitSecondInstance.mockImplementation(() => {
        callOrder.push("emitSecondInstance");
      });
      mockAppEmitRestart.mockImplementation(() => {
        callOrder.push("emitRestart");
      });
      mockAppEmitGetVersion.mockImplementation(() => {
        callOrder.push("emitGetVersion");
      });

      const capture = setupWhenReadyCapture();
      await importMain();
      await capture.invoke();

      expect(callOrder).toEqual([
        "createMainWindow",
        "emitSecondInstance",
        "emitRestart",
        "emitGetVersion",
      ]);
    });
  });

  // ─── DevTools Installation (Development Mode) ──────────────────────────

  describe("DevTools installation", () => {
    it("should install Redux DevTools extension when app is NOT packaged", async () => {
      mockIsPackaged.value = false;

      const capture = setupWhenReadyCapture();
      await importMain();
      await capture.invoke();

      expect(mockInstallExtension).toHaveBeenCalledTimes(1);
      expect(mockInstallExtension).toHaveBeenCalledWith(mockREDUX_DEVTOOLS);
    });

    it("should NOT install DevTools extension when app IS packaged", async () => {
      mockIsPackaged.value = true;

      const capture = setupWhenReadyCapture();
      await importMain();
      await capture.invoke();

      expect(mockInstallExtension).not.toHaveBeenCalled();
    });

    it("should log the extension name on successful install", async () => {
      mockIsPackaged.value = false;
      mockInstallExtension.mockResolvedValue({ name: "Redux DevTools" });

      const consoleSpy = vi.spyOn(console, "log").mockImplementation(() => {});

      const capture = setupWhenReadyCapture();
      await importMain();
      await capture.invoke();

      // Wait for the installExtension promise to settle
      await vi.waitFor(() => {
        expect(consoleSpy).toHaveBeenCalledWith(
          expect.stringContaining("Added Extension"),
        );
      });
    });

    it("should log an error if DevTools installation fails", async () => {
      mockIsPackaged.value = false;
      const testError = new Error("DevTools install failed");
      mockInstallExtension.mockRejectedValue(testError);

      const consoleSpy = vi.spyOn(console, "log").mockImplementation(() => {});

      const capture = setupWhenReadyCapture();
      await importMain();
      await capture.invoke();

      // Wait for the installExtension promise rejection to be handled
      await vi.waitFor(() => {
        expect(consoleSpy).toHaveBeenCalledWith(
          expect.stringContaining("An error occurred"),
          expect.any(Error),
        );
      });
    });

    it("should not block main window creation if DevTools install fails", async () => {
      mockIsPackaged.value = false;
      mockInstallExtension.mockRejectedValue(new Error("install error"));

      const capture = setupWhenReadyCapture();
      await importMain();
      await capture.invoke();

      // createMainWindow should still be called regardless of devtools failure
      expect(mockMainWindowCreateMainWindow).toHaveBeenCalledTimes(1);
    });
  });

  // ─── App Event Wiring (always runs) ────────────────────────────────────

  describe("app event wiring (always executed)", () => {
    it("should call emitActivate with the mainWindow instance", async () => {
      const _capture = setupWhenReadyCapture();
      await importMain();

      expect(mockAppEmitActivate).toHaveBeenCalledTimes(1);
      expect(mockAppEmitActivate).toHaveBeenCalledWith(
        mockMainWindowGetInstance(),
      );
    });

    it("should call quitOnAllWindowsClosed with mainWindow and overlay", async () => {
      const _capture = setupWhenReadyCapture();
      await importMain();

      expect(mockAppQuitOnAllWindowsClosed).toHaveBeenCalledTimes(1);
      expect(mockAppQuitOnAllWindowsClosed).toHaveBeenCalledWith([
        mockMainWindowGetInstance(),
        mockOverlayGetInstance(),
      ]);
    });

    it("should call beforeQuitCloseWindowsAndDestroyElements", async () => {
      const _capture = setupWhenReadyCapture();
      await importMain();

      expect(
        mockAppBeforeQuitCloseWindowsAndDestroyElements,
      ).toHaveBeenCalledTimes(1);
    });

    it("should wire app events even when single instance lock is NOT acquired", async () => {
      mockRequestSingleInstanceLock.mockReturnValue(false);

      await importMain();

      // These are always called regardless of lock status
      expect(mockAppEmitActivate).toHaveBeenCalledTimes(1);
      expect(mockAppQuitOnAllWindowsClosed).toHaveBeenCalledTimes(1);
      expect(
        mockAppBeforeQuitCloseWindowsAndDestroyElements,
      ).toHaveBeenCalledTimes(1);
    });
  });

  // ─── Full Lifecycle Integration ────────────────────────────────────────

  describe("full lifecycle integration", () => {
    it("should execute the complete startup sequence in correct order", async () => {
      mockIsPackaged.value = true; // skip devtools to simplify
      const callOrder: string[] = [];

      mockSentryInitialize.mockImplementation(() => {
        callOrder.push("sentry:initialize");
      });
      mockSupabaseConfigure.mockImplementation(async () => {
        callOrder.push("supabase:configure");
      });
      mockMainWindowCreateMainWindow.mockImplementation(async () => {
        callOrder.push("mainWindow:create");
      });
      mockAppEmitSecondInstance.mockImplementation(() => {
        callOrder.push("app:emitSecondInstance");
      });
      mockAppEmitRestart.mockImplementation(() => {
        callOrder.push("app:emitRestart");
      });
      mockAppEmitGetVersion.mockImplementation(() => {
        callOrder.push("app:emitGetVersion");
      });
      mockAppEmitActivate.mockImplementation(() => {
        callOrder.push("app:emitActivate");
      });
      mockAppQuitOnAllWindowsClosed.mockImplementation(() => {
        callOrder.push("app:quitOnAllWindowsClosed");
      });
      mockAppBeforeQuitCloseWindowsAndDestroyElements.mockImplementation(() => {
        callOrder.push("app:beforeQuit");
      });

      const capture = setupWhenReadyCapture();
      await importMain();
      await capture.invoke();

      // Module-level calls happen first (sentry init, event wiring)
      expect(callOrder).toContain("sentry:initialize");

      // After whenReady: supabase -> window -> second instance -> restart
      const supabaseIdx = callOrder.indexOf("supabase:configure");
      const windowIdx = callOrder.indexOf("mainWindow:create");
      const secondInstanceIdx = callOrder.indexOf("app:emitSecondInstance");
      const restartIdx = callOrder.indexOf("app:emitRestart");
      const getVersionIdx = callOrder.indexOf("app:emitGetVersion");

      expect(supabaseIdx).toBeLessThan(windowIdx);
      expect(windowIdx).toBeLessThan(secondInstanceIdx);
      expect(secondInstanceIdx).toBeLessThan(restartIdx);
      expect(restartIdx).toBeLessThan(getVersionIdx);
    });

    it("should handle the duplicate-instance case: quit and still wire events", async () => {
      mockRequestSingleInstanceLock.mockReturnValue(false);

      await importMain();

      // Should quit
      expect(mockAppQuit).toHaveBeenCalledTimes(1);

      // But event wiring still happens (outside the if/else block)
      expect(mockAppEmitActivate).toHaveBeenCalled();
      expect(mockAppQuitOnAllWindowsClosed).toHaveBeenCalled();
      expect(
        mockAppBeforeQuitCloseWindowsAndDestroyElements,
      ).toHaveBeenCalled();

      // No window creation
      expect(mockMainWindowCreateMainWindow).not.toHaveBeenCalled();
      expect(mockSupabaseConfigure).not.toHaveBeenCalled();
    });

    it("should handle missing Supabase env vars gracefully during full startup", async () => {
      setMainEnvValue("VITE_SUPABASE_URL", "");
      setMainEnvValue("VITE_SUPABASE_PUBLISHABLE_KEY", "");
      setMainEnvValue("VITE_SUPABASE_ANON_KEY", "");

      const _consoleSpy = vi
        .spyOn(console, "warn")
        .mockImplementation(() => {});

      const capture = setupWhenReadyCapture();
      await importMain();
      await capture.invoke();

      // Supabase NOT configured, but everything else proceeds
      expect(mockSupabaseConfigure).not.toHaveBeenCalled();
      expect(mockMainWindowCreateMainWindow).toHaveBeenCalledTimes(1);
      expect(mockAppEmitSecondInstance).toHaveBeenCalledTimes(1);
      expect(mockAppEmitRestart).toHaveBeenCalledTimes(1);
      expect(mockAppEmitGetVersion).toHaveBeenCalledTimes(1);
    });
  });
});
