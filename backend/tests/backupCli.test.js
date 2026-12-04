"use strict";

// Regression test for backup.js CLI wrapper.
//
// This test exercises scripts/backup.js as a standalone Node process (spawned
// via child_process), not the library function directly. It verifies that the
// `runBackup` import binding fix (commit 2e9923e643) prevents a ReferenceError
// at runtime.
//
// No production paths are referenced. All data lives in os.tmpdir().
// TOKEN_STORE_PATH and CHALLENGE_DB_PATH are deliberately unset.

const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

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

test("backup.js CLI runs as a standalone process and produces a verifiable backup", () => {
  const dataDir = tmp("src");
  const outDir = tmp("out");

  // Fixture JSON store
  const fixture = { name: "regression-fixture", value: 42, ts: Date.now() };
  fs.writeFileSync(path.join(dataDir, "regression.json"), JSON.stringify(fixture), "utf8");

  const env = Object.assign({}, process.env, {
    NODE_ENV: "test",
    // Deliberately NOT setting TOKEN_STORE_PATH or CHALLENGE_DB_PATH:
    // both stores should be skipped, not cause a failure.
  });

  const backupResult = spawnSync(process.execPath, [BACKUP_CLI, "--dir", dataDir, "--out", outDir], {
    cwd: path.join(__dirname, ".."),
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

  // Manifest exists
  const manifestPath = path.join(backupDir, "manifest.json");
  expect(fs.existsSync(manifestPath)).toBe(true);
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  expect(manifest.files).toHaveProperty(["regression.json"]);
  expect(manifest.files["regression.json"].sha256).toMatch(/^[0-9a-f]{64}$/);
  expect(typeof manifest.files["regression.json"].bytes).toBe("number");
  expect(manifest.files["regression.json"].bytes).toBeGreaterThan(0);

  // Verify checksum and size match the actual file
  const actualFile = path.join(backupDir, "regression.json");
  const actualBytes = fs.readFileSync(actualFile);
  const crypto = require("crypto");
  const actualSha = crypto.createHash("sha256").update(actualBytes).digest("hex");
  expect(actualSha).toBe(manifest.files["regression.json"].sha256);
  expect(actualBytes.length).toBe(manifest.files["regression.json"].bytes);

  // Run verify CLI on the backup
  const verifyResult = spawnSync(process.execPath, [VERIFY_CLI, backupDir], {
    cwd: path.join(__dirname, ".."),
    env,
    encoding: "utf8",
    timeout: 60000
  });

  expect(verifyResult.status).toBe(0);
  expect(verifyResult.stdout).toMatch(/Backup integrity OK/);
  expect(verifyResult.stdout).toMatch(/PASS\s+regression\.json/);
});
