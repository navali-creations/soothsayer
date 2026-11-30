import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

function upload(league, key, counts) {
  const cards = JSON.stringify(
    Object.entries(counts).map(([card_name, count]) => ({ card_name, count })),
  ).replaceAll("'", "''");
  return `SELECT import_manual_community_upload('${league}','${key}','Concurrent contributor',NULL,'${cards}'::jsonb);`;
}

async function overlap(db, firstStatement, secondStatement) {
  const first = db.sqlAsync(
    `BEGIN; ${firstStatement} SELECT pg_sleep(2); COMMIT;`,
    "manual-first",
  );
  let second;
  try {
    await db.waitFor("manual-first", "PgSleep");
    second = db.sqlAsync(`BEGIN; ${secondStatement} COMMIT;`, "manual-second");
    await db.waitFor("manual-second", "Lock");
    await Promise.all([first, second]);
  } finally {
    await Promise.allSettled([first, ...(second ? [second] : [])]);
  }
}

export async function verifyConcurrentManualUploads(db) {
  const initial = { "Rain of Chaos": 100, "The Doctor": 25, "The Lover": 3 };
  for (const scenario of [
    "different-contributors",
    "same-snapshot",
    "increased-snapshot",
    "suspicion-refresh",
  ]) {
    const league = randomUUID();
    db.sql(
      `INSERT INTO poe_leagues(id,game,league_id,name,is_active) VALUES ('${league}','poe1','${league}','Concurrency Test',true);`,
    );
    if (scenario === "suspicion-refresh") {
      const result = JSON.parse(db.sql(upload(league, "first", initial)));
      await overlap(
        db,
        `UPDATE community_uploads SET is_suspicious=true WHERE id='${result.upload_id}';`,
        upload(league, "second", { "Rain of Chaos": 80, "The Doctor": 40 }),
      );
      assert.equal(
        db.sql(
          `SELECT manual_observed_total FROM community_league_estimates WHERE league_id='${league}' AND aggregate_scope='non_suspicious';`,
        ),
        "120",
      );
    } else {
      await overlap(
        db,
        upload(league, "first", initial),
        upload(
          league,
          scenario === "different-contributors" ? "second" : "first",
          scenario === "same-snapshot"
            ? initial
            : { "Rain of Chaos": 90, "The Doctor": 30 },
        ),
      );
    }
    const expected = {
      "different-contributors": "248,248,0,2,2",
      "same-snapshot": "128,128,0,1,1",
      "increased-snapshot": "133,133,0,1,1",
      "suspicion-refresh": "248,248,0,2,2",
    }[scenario];
    assert.equal(
      db.sql(
        `SELECT observed_total||','||manual_observed_total||','||verified_observed_total||','||contributors||','||manual_contributors FROM community_league_estimates WHERE league_id='${league}' AND aggregate_scope='all';`,
      ),
      expected,
      scenario,
    );
    // Persisted category counts must agree with the underlying cumulative rows.
    assert.equal(
      db.sql(
        `SELECT count(*) FROM community_league_card_estimates e WHERE e.league_id='${league}' AND e.aggregate_scope='all' AND e.manual_count IS DISTINCT FROM (SELECT coalesce(sum(d.count),0) FROM community_card_data d JOIN community_uploads u ON u.id=d.upload_id WHERE u.league_id=e.league_id AND d.card_id=e.card_id AND u.upload_source='manual');`,
      ),
      "0",
      scenario,
    );
  }
}
