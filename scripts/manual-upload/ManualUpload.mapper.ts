import { type League, MAX_TOTAL } from "./ManualUpload.utils";

const UUID = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function text(value: unknown, max: number): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= max &&
    value === value.trim() &&
    !/[\p{Cc}\p{Cf}]/u.test(value)
  );
}

function date(value: unknown): value is string | null {
  return (
    value === null || (text(value, 40) && Number.isFinite(Date.parse(value)))
  );
}

function integer(value: unknown, max: number): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    value <= max
  );
}

function reasons(value: unknown): value is string[] | null {
  return (
    value === null ||
    (Array.isArray(value) &&
      value.length <= 100 &&
      value.every((reason) => text(reason, 200)))
  );
}

export function parseLeagues(value: unknown): League[] {
  if (!Array.isArray(value) || value.length > 1000)
    throw new Error(
      "Invalid league response. Refresh the league list or check the database schema.",
    );
  return value.map((row) => {
    if (
      !record(row) ||
      !text(row.id, 36) ||
      !UUID.test(row.id) ||
      !text(row.name, 200) ||
      (row.game !== "poe1" && row.game !== "poe2") ||
      typeof row.is_active !== "boolean" ||
      !date(row.start_at) ||
      !date(row.end_at)
    ) {
      throw new Error(
        "Invalid league response. Refresh the league list or check the database schema.",
      );
    }
    return {
      id: row.id,
      name: row.name,
      game: row.game,
      is_active: row.is_active,
      start_at: row.start_at,
      end_at: row.end_at,
    };
  });
}

export function parseExistingUpload(value: unknown) {
  if (value === null) return null;
  if (
    !record(value) ||
    !text(value.id, 36) ||
    !UUID.test(value.id) ||
    (value.contributor_label !== null && !text(value.contributor_label, 200)) ||
    !integer(value.total_cards_uploaded, MAX_TOTAL) ||
    !reasons(value.suspicion_reasons)
  ) {
    throw new Error(
      "Invalid existing contribution metadata. Review the stored contribution before importing.",
    );
  }
  return {
    id: value.id,
    contributor_label: value.contributor_label,
    total_cards_uploaded: value.total_cards_uploaded,
    suspicion_reasons: value.suspicion_reasons ?? [],
  };
}

export function parseExistingCounts(value: unknown) {
  if (!Array.isArray(value) || value.length > 1000)
    throw new Error(
      "Invalid existing card counts. Review the stored contribution before importing.",
    );
  const counts = new Map<string, number>();
  for (const row of value) {
    const card =
      record(row) && Array.isArray(row.cards)
        ? row.cards.length === 1
          ? row.cards[0]
          : null
        : record(row)
          ? row.cards
          : null;
    if (
      !record(row) ||
      !record(card) ||
      !text(card.name, 200) ||
      !integer(row.count, 10_000_000) ||
      row.count === 0 ||
      counts.has(card.name)
    ) {
      throw new Error(
        "Invalid existing card counts. Review the stored contribution before importing.",
      );
    }
    counts.set(card.name, row.count);
  }
  return counts;
}
