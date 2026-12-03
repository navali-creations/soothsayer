import * as Sentry from "@sentry/electron/renderer";

let initialized = false;

/**
 * Initialize Sentry in the renderer process.
 *
 * @param enabled  When `false`, initialization is skipped entirely.
 *                 Defaults to `true` for backward compatibility.
 */
export function initSentry(enabled = true) {
  if (!enabled) {
    console.info("[Sentry] Crash reporting disabled by user preference");
    return;
  }

  if (initialized) {
    return;
  }

  Sentry.init({
    dsn: import.meta.env.VITE_SENTRY_DSN,

    // Apply the same Sentry 7 collection policy as the main process.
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

    // L7: Scrub GGG usernames from renderer console breadcrumbs
    beforeBreadcrumb(breadcrumb) {
      if (
        breadcrumb.category === "console" &&
        breadcrumb.message?.includes("username=")
      ) {
        breadcrumb.message = breadcrumb.message.replace(
          /username=[^\s,)]+/g,
          "username=[redacted]",
        );
      }
      return breadcrumb;
    },
  });

  initialized = true;
}
