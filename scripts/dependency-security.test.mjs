import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";

const require = createRequire(import.meta.url);
const run = promisify(execFile);
const nodeGyp = require.resolve("node-gyp/bin/node-gyp.js");
const gypRequire = createRequire(nodeGyp);
const tar = gypRequire("tar");
const version = "24.22.1";
const header = "/* dependency compatibility fixture */\n";

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), "soothsayer-dependency-security-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const source = join(dir, "source");
  const packageDir = join(source, `node-v${version}`);
  await mkdir(join(packageDir, "include", "node"), { recursive: true });
  await writeFile(join(packageDir, "include", "node", "node.h"), header);
  // Keep the compressed download larger than a stream chunk, so checksums
  // exercise consumption of the entire archive rather than one buffered write.
  await writeFile(
    join(packageDir, "include", "node", "large.h"),
    randomBytes(128 * 1024),
  );
  await writeFile(join(packageDir, "common.gypi"), "{}\n");
  await writeFile(join(packageDir, "README.md"), "Not a header\n");
  const archive = join(dir, `node-v${version}-headers.tar.gz`);
  await tar.create({ cwd: source, file: archive, gzip: true }, [
    `node-v${version}`,
  ]);
  return { dir, source, archive };
}

async function headerServer(
  t,
  archive,
  { badChecksum = false, corrupt = false } = {},
) {
  const tarball = corrupt
    ? Buffer.from("invalid gzip archive")
    : await readFile(archive);
  const library = Buffer.from("node.lib fixture");
  const sum = (data) => createHash("sha256").update(data).digest("hex");
  const requested = [];
  const server = createServer((req, res) => {
    requested.push(req.url);
    if (req.url === `/v${version}/node-v${version}-headers.tar.gz`) {
      res.end(tarball);
    } else if (req.url === `/v${version}/SHASUMS256.txt`) {
      const checksum = badChecksum ? "0".repeat(64) : sum(tarball);
      res.end(
        `${checksum}  node-v${version}-headers.tar.gz\n${sum(library)}  win-${process.arch}/node.lib\n`,
      );
    } else if (req.url === `/v${version}/win-${process.arch}/node.lib`) {
      res.end(library);
    } else {
      res.writeHead(404).end();
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(
    () =>
      new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
        server.closeAllConnections();
      }),
  );
  return { url: `http://127.0.0.1:${server.address().port}`, requested };
}

function install(dir, url, extra = []) {
  return run(
    process.execPath,
    [
      nodeGyp,
      "install",
      version,
      `--devdir=${join(dir, "headers")}`,
      `--dist-url=${url}`,
      ...extra,
    ],
    {
      windowsHide: true,
      timeout: 20_000,
      env: { ...process.env, NO_PROXY: "127.0.0.1", no_proxy: "127.0.0.1" },
    },
  );
}

test("node-gyp downloads and verifies headers with tar 8", async (t) => {
  const { dir, archive } = await fixture(t);
  const { url, requested } = await headerServer(t, archive);
  await install(dir, url);
  const installed = join(dir, "headers", version);
  assert.equal(
    await readFile(join(installed, "include", "node", "node.h"), "utf8"),
    header,
  );
  assert.equal(await readFile(join(installed, "common.gypi"), "utf8"), "{}\n");
  await assert.rejects(stat(join(installed, "README.md")), { code: "ENOENT" });
  assert.ok(requested.includes(`/v${version}/SHASUMS256.txt`));
  if (process.platform === "win32") {
    assert.equal(
      await readFile(join(installed, process.arch, "node.lib"), "utf8"),
      "node.lib fixture",
    );
  }
});

test("node-gyp rejects a checksum mismatch and rolls back headers", async (t) => {
  const { dir, archive } = await fixture(t);
  const { url } = await headerServer(t, archive, { badChecksum: true });
  await assert.rejects(install(dir, url), (error) => {
    assert.match(error.stderr, /checksum.*not match remote/i);
    return true;
  });
  await assert.rejects(stat(join(dir, "headers", version)), { code: "ENOENT" });
});

test("node-gyp rejects an invalid archive and rolls back headers", async (t) => {
  const { dir, archive } = await fixture(t);
  const { url } = await headerServer(t, archive, { corrupt: true });
  await assert.rejects(install(dir, url), (error) => {
    assert.equal(error.code, 1);
    assert.match(error.stderr, /archive/i);
    return true;
  });
  await assert.rejects(stat(join(dir, "headers", version)), { code: "ENOENT" });
});

test("node-gyp also supports local header archives", async (t) => {
  const { dir, archive } = await fixture(t);
  const { url, requested } = await headerServer(t, archive);
  await install(dir, url, [`--tarball=${archive}`]);
  assert.equal(
    await readFile(
      join(dir, "headers", version, "include", "node", "node.h"),
      "utf8",
    ),
    header,
  );
  assert.ok(!requested.some((path) => path.endsWith(".tar.gz")));
});

test("Electron Builder creates and extracts archives with tar 8", async (t) => {
  const { dir, source } = await fixture(t);
  const builderUtil = require("builder-util");
  const sevenZip = require("app-builder-lib/out/toolsets/7zip");
  const { tar: createArchive } = require("app-builder-lib/out/targets/archive");
  const { extractArchive } = require("app-builder-lib/out/util/electronGet");
  // Exercise Builder's real tar creation; compression is outside the changed API.
  t.mock.method(sevenZip, "getPath7za", async () => "unused-7za");
  t.mock.method(builderUtil, "exec", async () => {});
  const archive = join(dir, "builder.tar");
  await createArchive({
    compression: "store",
    format: "tar.gz",
    outFile: join(dir, "fixture.tar.gz"),
    dirToArchive: source,
    isMacApp: false,
    tempDirManager: { getTempFile: async () => archive },
  });
  const gzArchive = join(dir, "builder.tar.gz");
  const { gzipSync } = await import("node:zlib");
  await writeFile(gzArchive, gzipSync(await readFile(archive)));
  const destination = join(dir, "extracted");
  await extractArchive(gzArchive, destination);
  assert.equal(
    await readFile(
      join(destination, `node-v${version}`, "include", "node", "node.h"),
      "utf8",
    ),
    header,
  );
});

test("Electron Builder includes and excludes files using minimatch 11", async (t) => {
  const { dir, source } = await fixture(t);
  const { FileMatcher } = require("app-builder-lib/out/fileMatcher");
  const matcher = new FileMatcher(source, join(dir, "destination"), (s) => s, [
    "**/*",
    "!**/*.md",
  ]);
  const filter = matcher.createFilter();
  const directory = join(source, `node-v${version}`);
  const included = join(directory, "include", "node", "node.h");
  const excluded = join(directory, "README.md");
  assert.equal(filter(directory, await stat(directory)), true);
  assert.equal(filter(included, await stat(included)), true);
  assert.equal(filter(excluded, await stat(excluded)), false);
});

test("Electron Packager builds an ASAR with glob 14 and native-file unpacking", async (t) => {
  const { dir, source } = await fixture(t);
  const packagerRequire = createRequire(require.resolve("@electron/packager"));
  const asar = packagerRequire("@electron/asar");
  await writeFile(join(source, "native.node"), "native fixture");
  const archive = join(dir, "app.asar");
  await asar.createPackageWithOptions(source, archive, { unpack: "**/*.node" });
  const path = join(`node-v${version}`, "include", "node", "node.h");
  assert.equal(asar.extractFile(archive, path).toString(), header);
  assert.equal(
    await readFile(`${archive}.unpacked/native.node`, "utf8"),
    "native fixture",
  );
  asar.uncacheAll();
});
