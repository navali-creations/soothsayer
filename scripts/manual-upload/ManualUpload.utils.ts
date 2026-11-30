import { createHash } from "node:crypto";
import { open } from "node:fs/promises";

import catalog from "@navali/poe1-divination-cards/data/cards.json" with {
  type: "json",
};

import { statisticalWarnings } from "../../supabase/functions/_shared/community-upload-statistics.ts";

export interface CardCount {
  card_name: string;
  count: number;
}
export interface Dataset {
  cards: CardCount[];
  total: number;
}
export interface League {
  id: string;
  game: string;
  name: string;
  is_active: boolean;
  start_at: string | null;
  end_at: string | null;
}

const MAX_FILE_BYTES = 1_048_576;
export const MAX_TOTAL = 2_147_483_647;
const knownNames = new Set(catalog.map((card) => card.name));

export function boundedText(
  value: string,
  label: string,
  max: number,
  optional = false,
) {
  const trimmed = value.trim();
  if (
    (!optional && !trimmed) ||
    trimmed.length > max ||
    /[\p{Cc}\p{Cf}]/u.test(trimmed)
  ) {
    throw new Error(
      `${label} must contain ${optional ? "0" : "1"}–${max} printable characters.`,
    );
  }
  return trimmed;
}

export function contributorKey(value: string) {
  const key = value.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9._-]{0,99}$/.test(key)) {
    throw new Error(
      "Contributor key must be 1–100 letters, digits, dots, underscores or hyphens.",
    );
  }
  return key;
}

export function defaultContributorKey(label: string) {
  return label
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 100);
}

export function contributorIdentity(key: string) {
  return `manual:${createHash("sha256").update(contributorKey(key)).digest("hex")}`;
}

export function isCurrentLeague(league: League, now = Date.now()) {
  return (
    league.game === "poe1" &&
    league.is_active === true &&
    league.name.toLowerCase() !== "standard" &&
    (!league.start_at || Date.parse(league.start_at) <= now) &&
    (!league.end_at || Date.parse(league.end_at) > now)
  );
}

export function parseDataset(value: unknown): Dataset {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(
      "Expected a JSON object mapping card names to cumulative counts.",
    );
  }
  const entries = Object.entries(value);
  if (!entries.length || entries.length > 1000)
    throw new Error("Expected 1–1000 card types.");
  let total = 0;
  const cards = entries.map(([name, count]) => {
    if (name !== name.trim() || !knownNames.has(name))
      throw new Error(
        "The file contains an unknown or noncanonical card name.",
      );
    if (
      typeof count !== "number" ||
      !Number.isSafeInteger(count) ||
      count < 1 ||
      count > 10_000_000
    ) {
      throw new Error(
        "Every card count must be an integer between 1 and 10,000,000.",
      );
    }
    total += count;
    return { card_name: name, count };
  });
  if (total > MAX_TOTAL)
    throw new Error("The file total exceeds the supported integer limit.");
  return {
    cards,
    total,
  };
}

export async function readDataset(input: string) {
  const path = input
    .trim()
    .replace(/^"(.*)"$/, "$1")
    .replace(/^'(.*)'$/, "$1");
  const handle = await open(path, "r").catch(() => {
    throw new Error("Cannot open the selected file.");
  });
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.size > MAX_FILE_BYTES)
      throw new Error("Choose a regular JSON file no larger than 1 MiB.");
    const buffer = Buffer.alloc(MAX_FILE_BYTES + 1);
    let length = 0;
    while (length < buffer.length) {
      const { bytesRead } = await handle.read(
        buffer,
        length,
        buffer.length - length,
        null,
      );
      if (!bytesRead) break;
      length += bytesRead;
    }
    if (length > MAX_FILE_BYTES)
      throw new Error("The selected file is too large.");
    let data: unknown;
    try {
      data = JSON.parse(
        buffer.toString("utf8", 0, length).replace(/^\uFEFF/, ""),
      );
    } catch {
      throw new Error("The selected file is not valid JSON.");
    }
    return parseDataset(data);
  } finally {
    await handle.close();
  }
}

export function mergePreview(dataset: Dataset, previous: Map<string, number>) {
  const merged = new Map(previous);
  for (const card of dataset.cards)
    merged.set(
      card.card_name,
      Math.max(merged.get(card.card_name) ?? 0, card.count),
    );
  const total = [...merged.values()].reduce((sum, count) => sum + count, 0);
  if (total > MAX_TOTAL)
    throw new Error(
      "The merged contribution would exceed the supported integer limit.",
    );
  return { total, warnings: statisticalWarnings([...merged.values()], total) };
}
