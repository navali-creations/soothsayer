import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import test from "node:test";

import {
  contributorIdentity,
  contributorKey,
  defaultContributorKey,
  isCurrentLeague,
  type League,
  mergePreview,
  parseDataset,
  readDataset,
} from "./ManualUpload.utils";

export const currentLeague: League = {
  id: "league-1",
  game: "poe1",
  name: "Current",
  is_active: true,
  start_at: null,
  end_at: null,
};

test("validates canonical card counts and rejects corrupt snapshots", () => {
  assert.equal(
    parseDataset({ "Rain of Chaos": 100, "The Doctor": 25 }).total,
    125,
  );
  for (const invalid of [
    null,
    [],
    {},
    { unknown: 1 },
    { "The Doctor": 0 },
    { "The Doctor": -1 },
    { "The Doctor": 1.2 },
    { "The Doctor": "2" },
    { "The Doctor": 10_000_001 },
    { " The Doctor": 1 },
  ]) {
    assert.throws(() => parseDataset(invalid));
  }
});
test("stable contributor identities do not depend on filenames or labels", () => {
  assert.equal(contributorIdentity("Alice"), contributorIdentity(" alice "));
  assert.match(contributorIdentity("alice"), /^manual:[a-f0-9]{64}$/);
  assert.notEqual(contributorIdentity("alice"), contributorIdentity("bob"));
  assert.equal(defaultContributorKey("Ąlice Smith"), "alice-smith");
  for (const key of ["", "a b", "../alice", "a\u001b"])
    assert.throws(() => contributorKey(key));
});
test("current challenge leagues exclude permanent, future, ended and unsupported games", () => {
  assert.ok(isCurrentLeague(currentLeague, 1000));
  for (const patch of [
    { name: "Standard" },
    { is_active: false },
    { game: "poe2" },
    { start_at: new Date(2000).toISOString() },
    { end_at: new Date(1000).toISOString() },
    { end_at: "invalid" },
  ]) {
    assert.equal(isCurrentLeague({ ...currentLeague, ...patch }, 1000), false);
  }
});
test("preview retains omitted cards and maxima rather than adding repeated snapshots", () => {
  const input = parseDataset({ "Rain of Chaos": 90, "The Doctor": 30 });
  const previous = new Map([
    ["Rain of Chaos", 100],
    ["The Doctor", 25],
    ["The Lover", 3],
  ]);
  assert.equal(mergePreview(input, previous).total, 133);
  assert.equal(previous.get("The Doctor"), 25);
  assert.deepEqual(
    mergePreview(
      parseDataset({ "The Doctor": 1 }),
      new Map([
        ...Array.from({ length: 10 }, (_, i) => [`Card ${i}`, 100] as const),
      ]),
    ).warnings,
    ["excessive_round_numbers"],
  );
  assert.deepEqual(mergePreview(input, new Map()).warnings, []);
});
test("reads bounded files with quoted paths, spaces, BOM, and useful failures", async () => {
  const directory = await mkdtemp(join(tmpdir(), "manual-upload-"));
  try {
    const path = join(directory, "card counts.json");
    await writeFile(path, '\uFEFF{"The Doctor":14}');
    assert.equal((await readDataset(`"${path}"`)).total, 14);
    await writeFile(path, "invalid");
    await assert.rejects(readDataset(path), /not valid JSON/);
    await writeFile(path, Buffer.alloc(1_048_577));
    await assert.rejects(readDataset(path), /no larger than/);
    await assert.rejects(
      readDataset(join(directory, "missing.json")),
      /Cannot open/,
    );
  } finally {
    assert.equal(dirname(directory), resolve(tmpdir()));
    assert.ok(basename(directory).startsWith("manual-upload-"));
    await rm(directory, { recursive: true, force: true });
  }
});
