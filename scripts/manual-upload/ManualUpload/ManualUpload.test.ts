import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import test from "node:test";
import { setTimeout } from "node:timers/promises";

import { createClient } from "@supabase/supabase-js";
import { render } from "ink-testing-library";
import { createElement } from "react";

import { ManualUploadService } from "../ManualUpload.service";
import { parseDataset } from "../ManualUpload.utils";
import { ManualUpload } from "./ManualUpload";

for (const scenario of [
  "upload",
  "dry-run",
  "escape-after-error",
  "ctrl-c-after-error",
  "cancel-after-error",
  "ctrl-c-during-upload",
] as const) {
  test(`Ink wizard: ${scenario}`, async () => {
    const dryRun = scenario === "dry-run";
    const uncertain = scenario.endsWith("after-error");
    const interrupted = scenario === "ctrl-c-during-upload";
    const directory = await mkdtemp(join(tmpdir(), "manual-ink-"));
    const path = join(directory, "counts.json");
    await writeFile(path, '{"The Doctor":14}');
    const service = new ManualUploadService(
      createClient("https://test.supabase.co", "key"),
    );
    const league = {
      id: "league-1",
      game: "poe1",
      name: "Current",
      is_active: true,
      start_at: null,
      end_at: null,
    };
    service.leagues = async () => [league];
    service.review = async (_dataset, _league, label, key, note) => ({
      dataset: parseDataset({ "The Doctor": 14 }),
      league,
      label,
      key,
      note,
      existingLabel: null,
      existingTotal: 0,
      mergedTotal: 14,
      warnings: [],
    });
    let writes = 0;
    service.upload = async () => {
      writes++;
      if (interrupted) return new Promise<never>(() => {});
      if (uncertain)
        throw new Error(
          "Upload was not acknowledged. Its commit status may be unknown.",
        );
      return {
        upload_id: "upload-1",
        total_cards: 14,
        unique_cards: 1,
        suspicion_reasons: [],
      };
    };
    const app = render(
      createElement(ManualUpload, {
        service,
        target: "local-test",
        initialFile: path,
        dryRun,
      }),
    );
    async function waitFor(text: string) {
      for (let attempt = 0; attempt < 200; attempt++) {
        if (app.frames.some((frame) => frame.includes(text))) {
          await setTimeout(20);
          return;
        }
        await setTimeout(10);
      }
      assert.fail(`Expected ${text}, received ${app.frames.join("\n")}`);
    }
    try {
      await waitFor("JSON file path:");
      app.stdin.write("\r");
      await waitFor("Current league:");
      app.stdin.write("\r");
      await waitFor("Contributor label");
      app.stdin.write("Alice");
      await setTimeout(20);
      app.stdin.write("\r");
      await waitFor("Stable contributor key");
      app.stdin.write("\r");
      await waitFor("Source reference");
      app.stdin.write("\r");
      await waitFor("merged: 14");
      assert.equal(writes, 0);
      assert.match(app.lastFrame() ?? "", /Manual upload · Unverified/);
      app.stdin.write("y");
      if (interrupted) {
        app.stdin.write("\u0003");
        await waitFor("A previous request may have committed");
      } else if (uncertain) {
        await waitFor("commit status may be unknown");
        if (scenario === "escape-after-error") {
          for (let step = 0; step < 6; step++) {
            app.stdin.write("\u001b");
            await setTimeout(80);
          }
        } else
          app.stdin.write(scenario === "ctrl-c-after-error" ? "\u0003" : "n");
        await waitFor("A previous request may have committed");
        assert.ok(
          !app.frames.some((frame) =>
            frame.includes("No upload was requested"),
          ),
        );
      } else
        await waitFor(dryRun ? "Preview complete" : "Acknowledged: upload-1");
      assert.equal(writes, dryRun ? 0 : 1);
    } finally {
      app.unmount();
      assert.equal(dirname(directory), resolve(tmpdir()));
      assert.ok(basename(directory).startsWith("manual-ink-"));
      await rm(directory, { recursive: true, force: true });
    }
  });
}

test("Escape cancels before loading a file or requesting an upload", async () => {
  const service = new ManualUploadService(
    createClient("https://test.supabase.co", "key"),
  );
  let requests = 0;
  service.leagues = async () => {
    requests++;
    return [];
  };
  service.upload = async () => {
    requests++;
    throw new Error("Unexpected write");
  };
  const app = render(
    createElement(ManualUpload, { service, target: "local-test" }),
  );
  try {
    await setTimeout(50);
    app.stdin.write("\u001b");
    for (
      let attempt = 0;
      attempt < 200 &&
      !app.frames.some((frame) => frame.includes("Cancelled."));
      attempt++
    )
      await setTimeout(10);
    assert.ok(
      app.frames.some((frame) =>
        frame.includes("Cancelled. No upload was requested."),
      ),
    );
    assert.equal(requests, 0);
  } finally {
    app.unmount();
  }
});
