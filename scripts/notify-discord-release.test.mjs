import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import {
  createReleaseAnnouncement,
  notifyDiscordRelease,
} from "./notify-discord-release.mjs";

const release = {
  version: "1.4.1",
  releaseUrl:
    "https://github.com/navali-creations/soothsayer/releases/tag/v1.4.1",
  notes: "**Fixed:** Cards animate in order.\n\n@everyone <@1234>",
};
const webhookUrl =
  "https://discord.com/api/webhooks/123456789012345678/test-token";

test("announces the published version, notes and download link without mentions", () => {
  const payload = createReleaseAnnouncement(release);
  assert.deepEqual(payload.allowed_mentions, { parse: [] });
  assert.equal(payload.embeds[0].title, "Soothsayer v1.4.1 is available");
  assert.equal(payload.embeds[0].url, release.releaseUrl);
  assert.ok(payload.embeds[0].description.includes(release.notes));
  assert.ok(payload.embeds[0].description.endsWith(`(${release.releaseUrl})`));
});

test("bounds long release notes and keeps the full-release link", () => {
  const description = createReleaseAnnouncement({
    ...release,
    notes: "x".repeat(10_000),
  }).embeds[0].description;
  assert.equal(description.length, 4096);
  assert.ok(description.includes("…"));
  assert.ok(description.endsWith(`(${release.releaseUrl})`));
});

test("does not split an emoji at the release-note length limit", () => {
  const link = `\n\n[Full release notes and downloads](${release.releaseUrl})`;
  const prefix = "x".repeat(4096 - link.length - 2);
  const description = createReleaseAnnouncement({
    ...release,
    notes: `${prefix}😀${"x".repeat(50)}`,
  }).embeds[0].description;
  assert.equal(description, `${prefix}…${link}`);
});

test("handles releases without notes", () => {
  assert.ok(
    createReleaseAnnouncement({
      ...release,
      notes: undefined,
    }).embeds[0].description.includes(release.releaseUrl),
  );
});

test("rejects invalid versions and release destinations", () => {
  for (const version of [undefined, "", "latest", "1.0.0\nInjected"]) {
    assert.throws(
      () => createReleaseAnnouncement({ ...release, version }),
      /version/,
    );
  }
  for (const releaseUrl of [
    undefined,
    "invalid",
    "http://github.com/release",
    "https://example.com/release",
    "https://github.com/other/project/releases/tag/v1.0.0",
  ]) {
    assert.throws(
      () => createReleaseAnnouncement({ ...release, releaseUrl }),
      /Release URL/,
    );
  }
});

test("waits for Discord to confirm delivery", async () => {
  let calls = 0;
  await notifyDiscordRelease(
    { webhookUrl, ...release },
    {
      fetchImpl: async (url, options) => {
        calls++;
        assert.equal(url.searchParams.get("wait"), "true");
        assert.equal(options.method, "POST");
        assert.equal(options.redirect, "error");
        assert.ok(options.signal instanceof AbortSignal);
        assert.deepEqual(
          JSON.parse(options.body),
          createReleaseAnnouncement(release),
        );
        return new Response("{}", { status: 200 });
      },
    },
  );
  assert.equal(calls, 1);
});

test("rejects missing or invalid webhook URLs before making a request", async () => {
  for (const webhookUrl of [
    undefined,
    "invalid",
    "http://discord.com/api/webhooks/123/token",
    "https://example.com/api/webhooks/123/token",
    "https://discord.com/api/webhooks/not-a-number/token",
  ]) {
    await assert.rejects(
      notifyDiscordRelease(
        { webhookUrl, ...release },
        { fetchImpl: () => assert.fail("must not send") },
      ),
      /webhook/,
    );
  }
});

test("honors a Discord rate limit and then retries", async () => {
  let calls = 0;
  const waits = [];
  await notifyDiscordRelease(
    { webhookUrl, ...release },
    {
      fetchImpl: async () =>
        ++calls === 1
          ? Response.json({ retry_after: 0.25 }, { status: 429 })
          : new Response("{}"),
      wait: async (ms) => waits.push(ms),
    },
  );
  assert.equal(calls, 2);
  assert.deepEqual(waits, [250]);
});

test("limits retries and rejects excessive rate-limit delays", async () => {
  let calls = 0;
  await assert.rejects(
    notifyDiscordRelease(
      { webhookUrl, ...release },
      {
        fetchImpl: async () => {
          calls++;
          return Response.json({ retry_after: 0 }, { status: 429 });
        },
        wait: async () => {},
      },
    ),
    /HTTP 429/,
  );
  assert.equal(calls, 3);
  await assert.rejects(
    notifyDiscordRelease(
      { webhookUrl, ...release },
      {
        fetchImpl: async () =>
          Response.json({ retry_after: 60 }, { status: 429 }),
        wait: () => assert.fail("must not wait"),
      },
    ),
    /retry window/,
  );
});

test("does not retry rejected messages or expose response bodies and secrets", async () => {
  let calls = 0;
  await assert.rejects(
    notifyDiscordRelease(
      { webhookUrl, ...release },
      {
        fetchImpl: async () => {
          calls++;
          return new Response(webhookUrl, { status: 400 });
        },
      },
    ),
    { message: "Discord release announcement failed (HTTP 400)." },
  );
  assert.equal(calls, 1);
  await assert.rejects(
    notifyDiscordRelease(
      { webhookUrl, ...release },
      {
        fetchImpl: async () => {
          throw new Error(`Request failed: ${webhookUrl}`);
        },
      },
    ),
    { message: "Unable to deliver the Discord release announcement." },
  );
});

test("the workflow command exits unsuccessfully with safe configuration errors", () => {
  for (const [webhook, version, expected] of [
    ["", release.version, "Discord release webhook is missing or invalid."],
    [webhookUrl, "", "Release version is missing or invalid."],
  ]) {
    const result = spawnSync(
      process.execPath,
      [fileURLToPath(new URL("./notify-discord-release.mjs", import.meta.url))],
      {
        env: {
          ...process.env,
          DISCORD_RELEASE_WEBHOOK_URL: webhook,
          RELEASE_VERSION: version,
          RELEASE_URL: release.releaseUrl,
          RELEASE_NOTES: release.notes,
        },
        encoding: "utf8",
        timeout: 5000,
        windowsHide: true,
      },
    );
    assert.ifError(result.error);
    assert.equal(result.status, 1);
    assert.ok(result.stderr.includes(expected));
    assert.ok(!result.stderr.includes(webhookUrl));
    assert.equal(result.stdout, "");
  }
});
