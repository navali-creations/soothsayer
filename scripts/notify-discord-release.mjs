import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";

function parseUrl(value, label) {
  try {
    return new URL(value);
  } catch {
    throw new Error(`${label} is missing or invalid.`);
  }
}

export function createReleaseAnnouncement({ version, releaseUrl, notes = "" }) {
  if (
    !/^\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?$/.test(version) ||
    version.length > 80
  ) {
    throw new Error("Release version is missing or invalid.");
  }
  const url = parseUrl(releaseUrl, "Release URL");
  if (
    url.protocol !== "https:" ||
    url.hostname !== "github.com" ||
    url.username ||
    url.password
  ) {
    throw new Error("Release URL must point to a GitHub release.");
  }
  if (!url.pathname.startsWith("/navali-creations/soothsayer/releases/tag/")) {
    throw new Error("Release URL must point to a Soothsayer release.");
  }
  const link = `\n\n[Full release notes and downloads](${url.href})`;
  const budget = 4096 - link.length;
  let summary = notes.trim();
  if (summary.length > budget) {
    summary = summary.slice(0, budget - 1);
    // Avoid splitting an emoji's UTF-16 surrogate pair at the truncation point.
    if (/[\uD800-\uDBFF]$/.test(summary)) summary = summary.slice(0, -1);
    summary += "…";
  }
  return {
    allowed_mentions: { parse: [] },
    embeds: [
      {
        title: `Soothsayer v${version} is available`,
        url: url.href,
        description: `${summary}${link}`,
        color: 0x9b59b6,
      },
    ],
  };
}

export async function notifyDiscordRelease(
  { webhookUrl, ...release },
  { fetchImpl = fetch, wait = sleep } = {},
) {
  const url = parseUrl(webhookUrl, "Discord release webhook");
  if (
    url.protocol !== "https:" ||
    url.hostname !== "discord.com" ||
    url.port ||
    url.username ||
    url.password ||
    !/^\/api\/webhooks\/\d+\/[\w-]+$/.test(url.pathname)
  ) {
    throw new Error("Discord release webhook is invalid.");
  }
  url.searchParams.set("wait", "true");
  const body = JSON.stringify(createReleaseAnnouncement(release));
  for (let attempt = 0; attempt < 3; attempt++) {
    let response;
    try {
      response = await fetchImpl(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        redirect: "error",
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      // Fetch errors can include the secret URL. Never print the original error.
      throw new Error("Unable to deliver the Discord release announcement.");
    }
    if (response.ok) {
      await response.body?.cancel();
      return;
    }
    if (response.status !== 429 || attempt === 2) {
      throw new Error(
        `Discord release announcement failed (HTTP ${response.status}).`,
      );
    }
    const data = await response.json().catch(() => ({}));
    const retryAfter = Number(
      data.retry_after ?? response.headers.get("Retry-After") ?? 1,
    );
    if (!Number.isFinite(retryAfter) || retryAfter < 0 || retryAfter > 30) {
      throw new Error(
        "Discord rate limit exceeds the announcement retry window.",
      );
    }
    await wait(retryAfter * 1000);
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    await notifyDiscordRelease({
      webhookUrl: process.env.DISCORD_RELEASE_WEBHOOK_URL,
      version: process.env.RELEASE_VERSION,
      releaseUrl: process.env.RELEASE_URL,
      notes: process.env.RELEASE_NOTES,
    });
    console.log("Discord release announcement delivered.");
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
