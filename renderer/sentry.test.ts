import * as Sentry from "@sentry/electron/renderer";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.unmock("~/renderer/sentry");

describe("renderer Sentry initialization", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
  });

  it("keeps crash reporting disabled when the user opts out", async () => {
    const { initSentry } = await import("./sentry");

    initSentry(false);

    expect(Sentry.init).not.toHaveBeenCalled();
  });

  it("preserves the previous collection policy with Sentry 8", async () => {
    const { initSentry } = await import("./sentry");

    initSentry();

    expect(Sentry.init).toHaveBeenCalledWith(
      expect.objectContaining({
        dsn: import.meta.env.VITE_SENTRY_DSN,
        dataCollection: {
          userInfo: false,
          cookies: false,
          httpHeaders: {
            deny: ["forwarded", "-ip", "remote-", "via", "-user"],
          },
          httpBodies: [],
          urlQueryParams: {
            deny: ["forwarded", "-ip", "remote-", "via", "-user"],
          },
          genAI: { inputs: false, outputs: false },
          databaseQueryData: false,
          queues: false,
          graphQL: { document: false, variables: false },
        },
      }),
    );
  });

  it("initializes once and allows opt-in after an earlier opt-out", async () => {
    const { initSentry } = await import("./sentry");

    initSentry(false);
    initSentry(true);
    initSentry(true);

    expect(Sentry.init).toHaveBeenCalledTimes(1);
  });

  it("continues scrubbing GGG usernames from console breadcrumbs", async () => {
    const { initSentry } = await import("./sentry");
    initSentry();
    const options = vi.mocked(Sentry.init).mock.calls[0][0];
    const breadcrumb = {
      category: "console",
      message: "GGG username=example, loaded",
    };

    expect(options?.beforeBreadcrumb?.(breadcrumb, {})).toEqual({
      category: "console",
      message: "GGG username=[redacted], loaded",
    });
  });

  it("preserves unrelated breadcrumbs and missing messages", async () => {
    const { initSentry } = await import("./sentry");
    initSentry();
    const options = vi.mocked(Sentry.init).mock.calls[0][0];
    const breadcrumbs = [
      { category: "navigation", message: "username=example" },
      { category: "console", message: "Application ready" },
      { category: "console" },
    ];

    for (const breadcrumb of breadcrumbs) {
      expect(options?.beforeBreadcrumb?.(breadcrumb, {})).toBe(breadcrumb);
    }
  });
});
