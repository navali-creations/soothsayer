import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

import { statisticalWarnings } from "../functions/_shared/community-upload-statistics.ts";
import { statisticalFixtures } from "../functions/tests/fixtures/community-upload-statistics.ts";
import { verifyConcurrentManualUploads } from "./helpers/manual-upload-concurrency.mjs";
import { createManualUploadDatabase } from "./helpers/manual-upload-db.mjs";

for (const mode of ["fresh", "upgrade"]) {
  test(`manual upload ${mode} migration, ownership, current leagues, maxima and category aggregates`, async () => {
    const db = await createManualUploadDatabase();
    const database = "postgres";
    const sql = (_database, statement) => db.sql(statement);
    try {
      const migrationName = "20261130120000_manual_community_uploads.sql";
      const migrationsDir = new URL("../migrations/", import.meta.url);
      const files = readdirSync(migrationsDir)
        .filter((name) => name.endsWith(".sql"))
        .sort();
      assert.ok(files.includes(migrationName));
      for (const name of files.filter((name) => name < migrationName)) {
        try {
          sql(database, readFileSync(new URL(name, migrationsDir), "utf8"));
        } catch (error) {
          throw new Error(`Repository migration ${name} failed`, {
            cause: error,
          });
        }
      }
      const migration = readFileSync(
        new URL(
          "../migrations/20261130120000_manual_community_uploads.sql",
          import.meta.url,
        ),
        "utf8",
      );
      if (mode === "fresh") sql(database, migration);
      const legacyLeague = "f2000000-0000-4000-8000-000000000001";
      sql(
        database,
        `INSERT INTO poe_leagues(id,game,league_id,name,is_active) VALUES ('${legacyLeague}','poe1','upgrade-fixture','Upgrade Fixture',true);
      SELECT merge_community_upload_data('${legacyLeague}','existing-app',NULL,NULL,false,'[{"card_name":"Rain of Chaos","count":7}]'::jsonb);`,
      );
      sql(database, migration);
      sql(database, migration);
      assert.equal(
        sql(
          database,
          `SELECT upload_source||','||total_cards_uploaded FROM community_uploads WHERE device_id='existing-app';`,
        ),
        "app,7",
      );
      const league = "f1000000-0000-4000-8000-000000000001";
      sql(
        database,
        `INSERT INTO poe_leagues(id,game,league_id,name,is_active) VALUES ('${league}','poe1','manual-test','Manual Test',true);`,
      );
      const cards = `'[{"card_name":"Rain of Chaos","count":100},{"card_name":"The Doctor","count":25}]'::jsonb`;
      const upload = (key = "contributor", counts = cards) =>
        `import_manual_community_upload('${league}','${key}','Contributor','source note',${counts})`;
      const result = JSON.parse(sql(database, `SELECT ${upload()};`));
      assert.equal(result.total_cards, 125);
      assert.equal(result.is_verified, false);
      assert.equal(result.upload_source, "manual");
      assert.equal(result.unique_cards, 2);
      assert.equal(
        JSON.parse(sql(database, `SELECT ${upload()};`)).total_cards,
        125,
      );
      sql(
        database,
        `SELECT merge_community_upload_data('${league}','verified-app','account-a','Account',true,${cards});`,
      );
      assert.equal(
        sql(
          database,
          `SELECT observed_total||','||verified_observed_total||','||manual_observed_total||','||contributors||','||manual_contributors FROM community_league_estimates WHERE league_id='${league}' AND aggregate_scope='all';`,
        ),
        "250,125,125,2,1",
      );
      assert.equal(
        sql(
          database,
          `SELECT manual_count||','||manual_contributors||','||manual_community_estimated_weight FROM community_league_card_estimates e JOIN cards c ON c.id=e.card_id WHERE league_id='${league}' AND aggregate_scope='all' AND c.name='The Doctor';`,
        ),
        "25,1,15175",
      );
      assert.equal(
        JSON.parse(
          sql(
            database,
            `SELECT ${upload("contributor", `'[{"card_name":"Rain of Chaos","count":90},{"card_name":"The Doctor","count":30}]'::jsonb`)};`,
          ),
        ).total_cards,
        130,
      );
      assert.equal(
        sql(
          database,
          `SELECT manual_observed_total FROM community_league_estimates WHERE league_id='${league}' AND aggregate_scope='all';`,
        ),
        "130",
      );
      const identity = sql(
        database,
        `SELECT device_id FROM community_uploads WHERE id='${result.upload_id}';`,
      );
      function rejects(statement, message) {
        sql(
          database,
          `DO $$ BEGIN BEGIN ${statement} RAISE EXCEPTION 'expected rejection'; EXCEPTION WHEN SQLSTATE '${message}' THEN NULL; END; END $$;`,
        );
      }
      rejects(
        `PERFORM merge_community_upload_data('${league}','${identity}',NULL,NULL,false,${cards});`,
        "42501",
      );
      rejects(
        `PERFORM ingest_community_drop_events('${league}','${identity}','[]'::jsonb);`,
        "42501",
      );
      rejects(
        `UPDATE community_uploads SET upload_source='app' WHERE id='${result.upload_id}';`,
        "42501",
      );
      for (const patch of [
        "is_active=false",
        "name='Standard'",
        "end_at=now()-interval '1 second'",
        "start_at=now()+interval '1 day'",
      ]) {
        sql(database, `UPDATE poe_leagues SET ${patch} WHERE id='${league}';`);
        rejects(`PERFORM ${upload("new-contributor")};`, "22023");
        sql(
          database,
          `UPDATE poe_leagues SET is_active=true,name='Manual Test',end_at=NULL,start_at=NULL WHERE id='${league}';`,
        );
      }
      rejects(
        `PERFORM ${upload("invalid", `'[{"card_name":"The Doctor","count":-1}]'::jsonb`)};`,
        "22023",
      );
      for (const invalidCount of [0, 1.5, "2", null, 10000001]) {
        const payload = JSON.stringify([
          { card_name: "The Doctor", count: invalidCount },
        ]);
        rejects(
          `PERFORM ${upload("invalid", `'${payload}'::jsonb`)};`,
          "22023",
        );
      }
      rejects(
        `PERFORM import_manual_community_upload('${league}','invalid','Invalid',repeat('x',2001),${cards});`,
        "22023",
      );
      assert.equal(
        sql(
          database,
          "SELECT has_function_privilege('service_role','public.refresh_community_league_card_estimates_base(uuid)','EXECUTE');",
        ),
        "f",
      );
      assert.equal(
        sql(
          database,
          `SELECT COUNT(*) FROM community_uploads WHERE league_id='${league}';`,
        ),
        "2",
      );
      sql(
        database,
        `UPDATE community_uploads SET is_suspicious=true WHERE id='${result.upload_id}';`,
      );
      assert.equal(
        sql(
          database,
          `SELECT manual_observed_total FROM community_league_estimates WHERE league_id='${league}' AND aggregate_scope='non_suspicious';`,
        ),
        "0",
      );
      for (const role of ["anon", "authenticated"]) {
        assert.equal(
          sql(
            database,
            `SELECT has_function_privilege('${role}','public.import_manual_community_upload(uuid,text,text,text,jsonb)','EXECUTE');`,
          ),
          "f",
        );
      }
      assert.equal(
        sql(
          database,
          "SELECT has_function_privilege('service_role','public.import_manual_community_upload(uuid,text,text,text,jsonb)','EXECUTE');",
        ),
        "t",
      );
      const roundCards = Array.from({ length: 10 }, (_, i) => ({
        card_name: `Round Test ${i}`,
        count: 100,
      }));
      const suspicious = JSON.parse(
        sql(
          database,
          `SELECT ${upload("round-test", `'${JSON.stringify(roundCards)}'::jsonb`)};`,
        ),
      );
      assert.deepEqual(suspicious.suspicion_reasons, [
        "excessive_round_numbers",
      ]);
      for (const [index, fixture] of statisticalFixtures.entries()) {
        const payload = JSON.stringify(
          fixture.counts.map((count, card) => ({
            card_name: `Statistics Fixture ${card}`,
            count,
          })),
        );
        const result = JSON.parse(
          sql(
            database,
            `SELECT ${upload(`statistics-${index}`, `'${payload}'::jsonb`)};`,
          ),
        );
        const total = fixture.counts.reduce((sum, count) => sum + count, 0);
        assert.deepEqual(
          [...result.suspicion_reasons].sort(),
          [...statisticalWarnings(fixture.counts, total)].sort(),
          fixture.name,
        );
      }
      await verifyConcurrentManualUploads(db);
      if (process.env.MANUAL_UPLOAD_FIXTURE_PATH) {
        const dataset = Object.entries(
          JSON.parse(
            readFileSync(process.env.MANUAL_UPLOAD_FIXTURE_PATH, "utf8"),
          ),
        ).map(([card_name, count]) => ({ card_name, count }));
        const payload = JSON.stringify(dataset).replaceAll("'", "''");
        const imported = JSON.parse(
          sql(
            database,
            `SELECT ${upload("downloaded-fixture", `'${payload}'::jsonb`)};`,
          ),
        );
        assert.equal(
          imported.total_cards,
          dataset.reduce((sum, card) => sum + card.count, 0),
        );
        assert.deepEqual(imported.suspicion_reasons, []);
      }
    } finally {
      db.close();
    }
  });
}
