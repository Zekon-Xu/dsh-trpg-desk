#!/usr/bin/env node
/**
 * Bundle packaging script for DSH TRPG Desk.
 *
 * 1. Runs `scripts/audit-clean.mjs` to ensure zero sensitive or story-specific tokens exist.
 * 2. Runs `npm pack` inside `packages/dsh-trpg-desk` and `packages/starfield-hud`.
 * 3. Moves generated `.tgz` archives into `dist/` and prints SHA-256 checksums.
 */
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, '..');
const AUDIT_SCRIPT = path.join(SCRIPT_DIR, 'audit-clean.mjs');
const DIST_DIR = path.join(REPO_ROOT, 'dist');

const PACKAGE_DIRS = [
  path.join(REPO_ROOT, 'packages', 'dsh-trpg-desk'),
  path.join(REPO_ROOT, 'packages', 'starfield-hud'),
];

function runAuditClean() {
  console.log('[pack] Step 1/2: Running desensitization audit (scripts/audit-clean.mjs)...');
  const res = spawnSync(process.execPath, [AUDIT_SCRIPT], {
    cwd: REPO_ROOT,
    stdio: 'inherit',
  });
  if (res.error) {
    throw res.error;
  }
  if (res.status !== 0) {
    process.exit(res.status || 1);
  }
}

function runNpmPack(pkgDir) {
  const pkgJsonPath = path.join(pkgDir, 'package.json');
  if (!fs.existsSync(pkgJsonPath)) {
    throw new Error(`Missing package.json in ${pkgDir}`);
  }
  const rawPkgJson = fs.readFileSync(pkgJsonPath, 'utf8').replace(/^\uFEFF/, '');
  const pkg = JSON.parse(rawPkgJson);
  const expectedFile = `${String(pkg.name).replace(/^@/, '').replace(/\//g, '-')}-${pkg.version}.tgz`;

  const res =
    process.platform === 'win32'
      ? spawnSync('cmd.exe', ['/d', '/s', '/c', 'npm pack --quiet'], {
          cwd: pkgDir,
          encoding: 'utf8',
        })
      : spawnSync('npm', ['pack', '--quiet'], {
          cwd: pkgDir,
          encoding: 'utf8',
        });

  if (res.error) {
    throw res.error;
  }
  if (res.status !== 0) {
    console.error(res.stdout || '');
    console.error(res.stderr || '');
    throw new Error(`npm pack failed in ${pkgDir} with exit code ${res.status}`);
  }

  const lines = String(res.stdout || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.endsWith('.tgz'));

  const reportedFile = lines.length > 0 ? lines[lines.length - 1] : expectedFile;
  const candidatePath = path.join(pkgDir, reportedFile);
  const fallbackPath = path.join(pkgDir, expectedFile);
  const sourceTgzPath = fs.existsSync(candidatePath) ? candidatePath : fallbackPath;

  if (!fs.existsSync(sourceTgzPath)) {
    throw new Error(
      `Expected tarball not found after npm pack in ${pkgDir} (looked for ${reportedFile} / ${expectedFile})`
    );
  }

  return {
    name: pkg.name,
    version: pkg.version,
    filename: path.basename(sourceTgzPath),
    sourceTgzPath,
  };
}

function sha256File(filePath) {
  const buf = fs.readFileSync(filePath);
  const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
  return { sha256, bytes: buf.byteLength };
}

function main() {
  runAuditClean();

  console.log('[pack] Step 2/2: Building plugin bundles into dist/...');
  fs.mkdirSync(DIST_DIR, { recursive: true });

  for (const existing of fs.readdirSync(DIST_DIR)) {
    if (existing.endsWith('.tgz') || existing === 'SHA256SUMS.txt') {
      fs.unlinkSync(path.join(DIST_DIR, existing));
    }
  }

  const results = [];
  for (const pkgDir of PACKAGE_DIRS) {
    const packed = runNpmPack(pkgDir);
    const destPath = path.join(DIST_DIR, packed.filename);
    fs.copyFileSync(packed.sourceTgzPath, destPath);
    fs.unlinkSync(packed.sourceTgzPath);

    const { sha256, bytes } = sha256File(destPath);
    results.push({
      name: packed.name,
      version: packed.version,
      filename: packed.filename,
      bytes,
      sha256,
    });
  }

  const sumsContent = `${results.map((r) => `${r.sha256}  ${r.filename}`).join('\n')}\n`;
  fs.writeFileSync(path.join(DIST_DIR, 'SHA256SUMS.txt'), sumsContent, 'utf8');

  console.log('\n[pack] Built bundles & SHA-256 checksums:');
  for (const r of results) {
    const sizeKb = (r.bytes / 1024).toFixed(1);
    console.log(`  ${r.sha256}  dist/${r.filename}  (${r.name}@${r.version}, ${sizeKb} KB)`);
  }
  console.log('  Checksums written to dist/SHA256SUMS.txt');
}

main();
