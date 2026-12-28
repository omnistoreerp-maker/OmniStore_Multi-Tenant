"use strict";

// Regression test for backup.js CLI wrapper — isolation hardened.
//
// This test exercises scripts/backup.js as a standalone Node process (spawned
// via child_process), not the library function directly. It verifies that the
// `runBackup` import binding fix (commit 2e9923e643) prevents a ReferenceError
// at runtime.
//
// Isolation guarantees:
//   * Subprocess env is minimal — does NOT inherit process.env.
//   * TOKEN_STORE_PATH, CHALLENGE_DB_PATH, DIGITRONICS_DATA_DIR are explicitly
//     deleted from the subprocess env.
//   * NODE_ENV=test.
//   * cwd is an independent temp directory (not backend, no .env).
//   * --dir and --out are absolute paths inside test temp directories.
//   * No backend/data or backend/backups paths are referenced.
//   * All temp directories are cleaned up even on failure.

const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const crypto = require("crypto");

const BACKUP_CLI = path.join(__dirname, "..", "scripts", "backup.js");
const VERIFY_CLI = path.join(__dirname, "..", "scripts", "verify.js");

const tempDirs = [];
function tmp(tag) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `backup-cli-${tag}-`));
  tempDirs.push(dir);
  return dir;
}

afterAll(() => {
  for (const dir of tempDirs) {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {}
  }
});

test("backup.js CLI runs in isolated temp environment with no inherited data paths", () => {
  const dataDir = tmp("src");
  const outDir = tmp("out");
  const cwdDir = tmp("cwd");

  // Fixture JSON store — the only artifact expected in the backup.
  const fixture = { name: "regression-fixture", value: 42, ts: Date.now() };
  fs.writeFileSync(path.join(dataDir, "regression.json"), JSON.stringify(fixture), "utf8");

  // Minimal subprocess env: explicitly excludes inherited data-path vars.
  const env = {
    NODE_ENV: "test",
    PATH: process.env.PATH,
    // Deliberately NOT set: TOKEN_STORE_PATH, CHALLENGE_DB_PATH, DIGITRONICS_DATA_DIR
    // So resolveConfiguredPaths() defaults to --dir for SQLite stores, which are
    // absent and therefore skipped — never touching backend/data.
  };

  const backupResult = spawnSync(process.execPath, [BACKUP_CLI, "--dir", dataDir, "--out", outDir], {
    cwd: cwdDir,
    env,
    encoding: "utf8",
    timeout: 60000
  });

  expect(backupResult.status).toBe(0);
  expect(backupResult.stdout).toMatch(/Backup created:/);
  expect(backupResult.stdout).toMatch(/Files:\s+1/);

  // Locate the created backup directory
  const entries = fs.readdirSync(outDir).filter((e) => e.startsWith("backup-"));
  expect(entries.length).toBeGreaterThan(0);
  const backupDir = path.join(outDir, entries[0]);

  // Manifest exists and contains only regression.json
  const manifestPath = path.join(backupDir, "manifest.json");
  expect(fs.existsSync(manifestPath)).toBe(true);
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));

  // Exactly one file artifact: regression.json
  const fileNames = Object.keys(manifest.files);
  expect(fileNames).toEqual(["regression.json"]);

  // No SQLite stores in files (skipped because not configured/present)
  expect(fileNames).not.toContain("tokenStore.sqlite");
  expect(fileNames).not.toContain("challengeStore.sqlite");

  // SQLite stores listed as skipped
  const skippedNames = manifest.skipped.map((s) => s.name);
  expect(skippedNames).toContain("tokenStore.sqlite");
  expect(skippedNames).toContain("challengeStore.sqlite");

  // Manifest metadata
  expect(manifest.files["regression.json"].sha256).toMatch(/^[0-9a-f]{64}$/);
  expect(typeof manifest.files["regression.json"].bytes).toBe("number");
  expect(manifest.files["regression.json"].bytes).toBeGreaterThan(0);

  // Verify checksum and size match the actual file
  const actualFile = path.join(backupDir, "regression.json");
  const actualBytes = fs.readFileSync(actualFile);
  const actualSha = crypto.createHash("sha256").update(actualBytes).digest("hex");
  expect(actualSha).toBe(manifest.files["regression.json"].sha256);
  expect(actualBytes.length).toBe(manifest.files["regression.json"].bytes);

  // Run verify CLI on the backup
  const verifyResult = spawnSync(process.execPath, [VERIFY_CLI, backupDir], {
    cwd: cwdDir,
    env,
    encoding: "utf8",
    timeout: 60000
  });

  expect(verifyResult.status).toBe(0);
  expect(verifyResult.stdout).toMatch(/Backup integrity OK/);
  expect(verifyResult.stdout).toMatch(/PASS\s+regression\.json/);

  // Assert no backend/data or backend/backups paths leaked into output
  expect(backupResult.stdout).not.toMatch(/backend[\\\/]data/);
  expect(backupResult.stdout).not.toMatch(/backend[\\\/]backups/);
  expect(verifyResult.stdout).not.toMatch(/backend[\\\/]data/);
  expect(verifyResult.stdout).not.toMatch(/backend[\\\/]backups/);
});
