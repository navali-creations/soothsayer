import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";

function command(args, input) {
  const result = spawnSync("docker", args, {
    input,
    encoding: "utf8",
    windowsHide: true,
    timeout: 30000,
    maxBuffer: 32 * 1024 * 1024,
  });
  assert.equal(result.status, 0, result.stderr || result.error?.message);
  return result.stdout.trim();
}

/** An empty Supabase Postgres instance; no dev schema or data is copied. */
export async function createManualUploadDatabase() {
  const source = process.env.SUPABASE_DB_CONTAINER ?? "supabase_db_soothsayer";
  const image = command(["inspect", "--format", "{{.Config.Image}}", source]);
  const container = `soothsayer_manual_test_${randomUUID().replaceAll("-", "")}`;
  const psql = [
    "psql",
    "-X",
    "-U",
    "postgres",
    "-v",
    "ON_ERROR_STOP=1",
    "-At",
    "-d",
    "postgres",
  ];
  function sql(statement) {
    return command(["exec", "-i", container, ...psql], statement);
  }
  function close() {
    assert.match(container, /^soothsayer_manual_test_[a-f0-9]{32}$/);
    command(["rm", "--force", container]);
  }
  command([
    "run",
    "--detach",
    "--rm",
    "--pull=never",
    "--name",
    container,
    "--network",
    "none",
    "--env",
    `POSTGRES_PASSWORD=${randomUUID()}`,
    "--tmpfs",
    "/var/lib/postgresql/data",
    image,
    "postgres",
    "-c",
    "shared_preload_libraries=pg_cron,pg_net",
    "-c",
    "cron.launch_active_jobs=off",
  ]);
  try {
    let ready = false;
    for (let attempt = 0; attempt < 100; attempt++) {
      // The initialization server has no TCP listener. Wait for final startup.
      const probe = spawnSync(
        "docker",
        ["exec", container, "pg_isready", "-h", "127.0.0.1", "-U", "postgres"],
        { windowsHide: true, timeout: 3000 },
      );
      if (probe.status === 0) {
        ready = true;
        break;
      }
      await delay(100);
    }
    assert.ok(ready, "The disposable Postgres instance did not become ready");
    // Supabase normally installs these platform extensions before repo migrations.
    command(
      [
        "exec",
        "-i",
        container,
        "psql",
        "-X",
        "-U",
        "supabase_admin",
        "-d",
        "postgres",
        "-v",
        "ON_ERROR_STOP=1",
      ],
      "CREATE EXTENSION IF NOT EXISTS pg_net; CREATE EXTENSION IF NOT EXISTS pg_cron;",
    );
  } catch (error) {
    close();
    throw error;
  }

  function sqlAsync(statement, applicationName) {
    const promise = new Promise((resolve, reject) => {
      const child = spawn("docker", ["exec", "-i", container, ...psql], {
        windowsHide: true,
      });
      let stdout = "";
      let stderr = "";
      const timeout = setTimeout(() => {
        child.kill();
        reject(new Error("Concurrent manual upload test timed out"));
      }, 20000);
      child.stdout.on("data", (chunk) => {
        stdout += chunk;
      });
      child.stderr.on("data", (chunk) => {
        stderr += chunk;
      });
      child.on("error", (error) => {
        clearTimeout(timeout);
        reject(error);
      });
      child.on("close", (code) => {
        clearTimeout(timeout);
        if (code === 0) resolve(stdout.trim());
        else reject(new Error(stderr || `psql exited ${code}`));
      });
      assert.match(applicationName, /^[a-z0-9-]+$/);
      child.stdin.end(
        `SET application_name='${applicationName}'; SET statement_timeout='15s'; SET lock_timeout='10s';\n${statement}`,
      );
    });
    // Checkpoint polling may run before the caller awaits this promise.
    promise.catch(() => {});
    return promise;
  }
  async function waitFor(applicationName, waitType) {
    assert.match(applicationName, /^[a-z0-9-]+$/);
    assert.ok(["PgSleep", "Lock"].includes(waitType));
    for (let attempt = 0; attempt < 40; attempt++) {
      const condition =
        waitType === "Lock" ? "wait_event_type='Lock'" : "wait_event='PgSleep'";
      if (
        sql(
          `SELECT count(*) FROM pg_stat_activity WHERE application_name='${applicationName}' AND ${condition};`,
        ) === "1"
      )
        return;
      await delay(25);
    }
    assert.fail(`${applicationName} did not reach ${waitType}`);
  }
  return { sql, sqlAsync, waitFor, close };
}
