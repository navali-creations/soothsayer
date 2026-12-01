import type Database from "better-sqlite3";

import type { Migration } from "./Migration.interface";

export const migration_20261130_120000_add_card_price_preferences: Migration = {
  id: "20261130_120000_add_card_price_preferences",
  description: "Remember cards excluded from prices across sessions",
  up(db: Database.Database): void {
    db.exec(`
      CREATE TABLE IF NOT EXISTS card_price_preferences (
        game TEXT NOT NULL CHECK (game IN ('poe1', 'poe2')),
        card_name TEXT NOT NULL,
        hide_indefinitely INTEGER NOT NULL DEFAULT 0 CHECK (hide_indefinitely IN (0, 1)),
        PRIMARY KEY (game, card_name)
      )
    `);
  },
  down(db: Database.Database): void {
    db.exec("DROP TABLE IF EXISTS card_price_preferences");
  },
};
