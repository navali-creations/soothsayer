import { describe, expect, it } from "vitest";

import { MigrationRunner, migrations } from "../migrations";
import { migration_20261130_120000_add_card_price_preferences as migration } from "../migrations/20261130_120000_add_card_price_preferences";
import { createBaselineSchema, setupMigrationDb } from "./migrations-shared";

describe("card price preferences migration", () => {
  const { getDb } = setupMigrationDb();

  it("creates preferences on a fresh install with a false default", () => {
    const db = getDb();
    migration.up(db);
    db.prepare(
      "INSERT INTO card_price_preferences (game, card_name) VALUES (?, ?)",
    ).run("poe1", "The Doctor");
    expect(
      db.prepare("SELECT hide_indefinitely FROM card_price_preferences").get(),
    ).toEqual({
      hide_indefinitely: 0,
    });
  });

  it("upgrades an existing database without changing session visibility", () => {
    const db = getDb();
    createBaselineSchema(db);
    new MigrationRunner(db).runMigrations(
      migrations.filter((entry) => entry.id !== migration.id),
    );
    db.exec(
      `INSERT INTO leagues (id, name, game) VALUES ('league', 'Standard', 'poe1');
       INSERT INTO sessions (id, game, league_id, started_at) VALUES ('session', 'poe1', 'league', '2026-01-01');
       INSERT INTO session_cards (session_id, card_name, count, hide_price, first_seen_at, last_seen_at)
       VALUES ('session', 'The Doctor', 1, 1, '2026-01-01', '2026-01-01'),
              ('session', 'The Nurse', 2, 0, '2026-01-01', '2026-01-01')`,
    );
    migration.up(db);
    expect(
      db
        .prepare(
          "SELECT card_name, count, hide_price FROM session_cards ORDER BY card_name",
        )
        .all(),
    ).toEqual([
      { card_name: "The Doctor", count: 1, hide_price: 1 },
      { card_name: "The Nurse", count: 2, hide_price: 0 },
    ]);
    expect(db.prepare("SELECT * FROM card_price_preferences").all()).toEqual(
      [],
    );
  });

  it("preserves saved preferences on rerun and scopes them per game", () => {
    const db = getDb();
    migration.up(db);
    const insert = db.prepare(
      "INSERT INTO card_price_preferences VALUES (?, ?, ?)",
    );
    insert.run("poe1", "The Doctor", 1);
    insert.run("poe2", "The Doctor", 0);
    migration.up(db);
    expect(
      db.prepare("SELECT * FROM card_price_preferences ORDER BY game").all(),
    ).toEqual([
      { game: "poe1", card_name: "The Doctor", hide_indefinitely: 1 },
      { game: "poe2", card_name: "The Doctor", hide_indefinitely: 0 },
    ]);
    expect(() => insert.run("invalid", "The Nurse", 1)).toThrow();
    expect(() => insert.run("poe1", "The Nurse", 2)).toThrow();
    expect(() => insert.run("poe1", "The Doctor", 0)).toThrow();
    migration.down(db);
    migration.down(db);
    migration.up(db);
    expect(db.prepare("SELECT * FROM card_price_preferences").all()).toEqual(
      [],
    );
  });
});
