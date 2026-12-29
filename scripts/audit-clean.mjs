#!/usr/bin/env node
/**
 * Automated desensitization & repository hygiene scanner.
 *
 * Recursively scans all tracked/unignored files in the repository
 * (excluding `.git`, ignored build/data directories, and binary `.bin` font slices)
 * and fails with exact file + line details if any forbidden story-specific
 * or private machine/IP/path/user token is present.
 *
 * Forbidden tokens are stored as UTF-16 code unit sequences so this script
 * itself never embeds private identifiers or story tokens in plaintext.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = path.resolve(SCRIPT_DIR, '..');

const ENCODED_RULES = [
  // Story-specific tokens
  { category: 'story', ignoreCase: true, codes: [121, 117, 110, 106, 105, 110] },
  { category: 'story', ignoreCase: false, codes: [20113, 27941] },
  { category: 'story', ignoreCase: false, codes: [34255, 38155] },
  { category: 'story', ignoreCase: false, codes: [38382, 21073, 24405] },
  { category: 'story', ignoreCase: false, codes: [27784, 34892, 33311] },
  { category: 'story', ignoreCase: false, codes: [28201, 35265, 22799] },
  { category: 'story', ignoreCase: false, codes: [33487, 38738, 26791] },
  { category: 'story', ignoreCase: false, codes: [36213, 21487, 33589] },
  { category: 'story', ignoreCase: false, codes: [21548, 38632, 21073] },
  { category: 'story', ignoreCase: false, codes: [21548, 38632] },
  { category: 'story', ignoreCase: false, codes: [21608, 20271] },
  { category: 'story', ignoreCase: false, codes: [30333, 27712] },

  // Machine / IP / User / Local path tokens
  { category: 'machine/env', ignoreCase: true, codes: [76, 65, 78, 50, 52, 56] },
  { category: 'machine/env', ignoreCase: true, codes: [76, 65, 78, 50, 53, 51] },
  { category: 'machine/env', ignoreCase: false, codes: [51, 57, 46, 49, 48, 54] },
  { category: 'machine/env', ignoreCase: false, codes: [49, 57, 50, 46, 49, 54, 56, 46, 51, 49] },
  { category: 'machine/env', ignoreCase: false, codes: [49, 48, 46, 54, 54, 46, 48, 46] },
  { category: 'machine/env', ignoreCase: false, codes: [49, 48, 46, 54, 54, 46] },
  { category: 'machine/env', ignoreCase: true, codes: [97, 105, 49, 57, 54] },
  { category: 'machine/env', ignoreCase: true, codes: [120, 117, 122, 101, 107, 117, 110] },
  { category: 'machine/env', ignoreCase: false, codes: [65, 100, 109, 105, 110, 105, 115, 116, 114, 97, 116, 111, 114] },
  { category: 'machine/env', ignoreCase: true, codes: [117, 115, 101, 114, 115, 92, 97, 100, 109, 105, 110, 105, 115, 116, 114, 97, 116, 111, 114] },
  { category: 'machine/env', ignoreCase: true, codes: [117, 115, 101, 114, 115, 47, 97, 100, 109, 105, 110, 105, 115, 116, 114, 97, 116, 111, 114] },
  { category: 'machine/env', ignoreCase: true, codes: [97, 108, 108, 107, 109, 120, 102] },
  { category: 'machine/env', ignoreCase: true, codes: [97, 110, 113, 117, 97, 110, 46, 98, 117, 122, 122] },
  { category: 'machine/env', ignoreCase: true, codes: [69, 58, 92, 68, 83, 72] },
  { category: 'machine/env', ignoreCase: true, codes: [69, 58, 47, 68, 83, 72] },
  { category: 'machine/env', ignoreCase: true, codes: [69, 58, 92, 100, 111, 119, 110, 108, 111, 97, 100] },
  { category: 'machine/env', ignoreCase: true, codes: [69, 58, 47, 100, 111, 119, 110, 108, 111, 97, 100] },
  { category: 'machine/env', ignoreCase: false, codes: [69, 58, 92] },
  { category: 'machine/env', ignoreCase: true, codes: [68, 58, 47, 76, 65, 78] },
  { category: 'machine/env', ignoreCase: true, codes: [68, 58, 92, 76, 65, 78] },
  { category: 'machine/env', ignoreCase: false, codes: [36716, 32473, 23458, 25143] },
];

const DECODED_RULES = ENCODED_RULES.map((rule) => {
  const token = String.fromCharCode(...rule.codes);
  return {
    category: rule.category,
    ignoreCase: rule.ignoreCase,
    token,
    needle: rule.ignoreCase ? token.toLowerCase() : token,
  };
});

// Explicitly permitted repository slug in README / package.json metadata
const ALLOWED_REPO_PATTERN = /Zekon-Xu\/dsh-trpg-desk/gi;

function toPosixRelative(rootDir, targetPath) {
  return path.relative(rootDir, targetPath).split(path.sep).join('/');
}

function isIgnoredDirectory(relPosix, entryName) {
  if (
    entryName === '.git' ||
    entryName === 'node_modules' ||
    entryName === 'dist' ||
    entryName === '.gradle'
  ) {
    return true;
  }
  if (relPosix === 'server/data' || relPosix.startsWith('server/data/')) {
    return true;
  }
  if (/^packages\/[^/]+\/data(?:\/|$)/.test(relPosix)) {
    return true;
  }
  if (/^apps\/android\/(?:.+\/)?build(?:\/|$)/.test(relPosix)) {
    return true;
  }
  if (/^apps\/desktop\/(?:.+\/)?(?:build|bin|obj)(?:\/|$)/.test(relPosix)) {
    return true;
  }
  return false;
}

function isIgnoredFile(entryName) {
  if (
    entryName === '.DS_Store' ||
    entryName === 'Thumbs.db' ||
    entryName === 'local.properties'
  ) {
    return true;
  }
  const lower = entryName.toLowerCase();
  if (
    lower.endsWith('.tgz') ||
    lower.endsWith('.apk') ||
    lower.endsWith('.aab') ||
    lower.endsWith('.exe') ||
    lower.endsWith('.dll') ||
    lower.endsWith('.pdb') ||
    lower.endsWith('.zip') ||
    lower.endsWith('.jks') ||
    lower.endsWith('.keystore') ||
    lower.endsWith('.dex') ||
    lower.endsWith('.class') ||
    lower.endsWith('.bak') ||
    lower.endsWith('.log')
  ) {
    return true;
  }
  if (
    (entryName === '.env' || entryName.startsWith('.env.')) &&
    entryName !== '.env.example'
  ) {
    return true;
  }
  return false;
}

const BINARY_ASSET_EXTENSIONS = new Set([
  '.bin',
  '.jar',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.ico',
  '.woff',
  '.woff2',
  '.ttf',
  '.otf',
]);

function findViolationsInLine(rawLine) {
  const sanitized = rawLine.replace(ALLOWED_REPO_PATTERN, '');
  const lower = sanitized.toLowerCase();
  const hits = [];

  for (const rule of DECODED_RULES) {
    const haystack = rule.ignoreCase ? lower : sanitized;
    const col = haystack.indexOf(rule.needle);
    if (col !== -1) {
      const matched = sanitized.slice(col, col + rule.token.length);
      hits.push({
        category: rule.category,
        matched,
        column: col + 1,
      });
    }
  }
  return hits;
}

export function auditDirectory(rootDir = DEFAULT_ROOT) {
  const resolvedRoot = path.resolve(rootDir);
  if (!fs.existsSync(resolvedRoot)) {
    throw new Error(`Target directory does not exist: ${resolvedRoot}`);
  }

  const violations = [];
  let scannedFiles = 0;

  function walk(currentDir) {
    const entries = fs.readdirSync(currentDir, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));

    for (const entry of entries) {
      const fullPath = path.join(currentDir, entry.name);
      const relPosix = toPosixRelative(resolvedRoot, fullPath);

      if (entry.isDirectory()) {
        if (isIgnoredDirectory(relPosix, entry.name)) {
          continue;
        }
        walk(fullPath);
        continue;
      }

      if (!entry.isFile()) {
        continue;
      }

      if (isIgnoredFile(entry.name)) {
        continue;
      }

      // Check relative file path / filename itself first (even for .bin assets)
      const pathHits = findViolationsInLine(relPosix);
      for (const hit of pathHits) {
        violations.push({
          file: relPosix,
          line: 0,
          column: hit.column,
          category: hit.category,
          matched: hit.matched,
          preview: `[filename] ${relPosix}`,
        });
      }

      // Skip binary font/archive/image payloads after filename audit
      const ext = path.extname(entry.name).toLowerCase();
      if (BINARY_ASSET_EXTENSIONS.has(ext)) {
        continue;
      }

      scannedFiles += 1;
      const content = fs.readFileSync(fullPath, 'utf8');
      const lines = content.split(/\r?\n/);

      for (let i = 0; i < lines.length; i += 1) {
        const lineText = lines[i];
        if (!lineText) continue;
        const lineHits = findViolationsInLine(lineText);
        for (const hit of lineHits) {
          const trimmed = lineText.trim();
          const preview = trimmed.length > 140 ? `${trimmed.slice(0, 140)}...` : trimmed;
          violations.push({
            file: relPosix,
            line: i + 1,
            column: hit.column,
            category: hit.category,
            matched: hit.matched,
            preview,
          });
        }
      }
    }
  }

  walk(resolvedRoot);
  return { scannedFiles, violations };
}

function parseCliTarget(argv) {
  const idx = argv.indexOf('--target');
  if (idx !== -1 && argv[idx + 1]) {
    return path.resolve(argv[idx + 1]);
  }
  return DEFAULT_ROOT;
}

const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  const targetDir = parseCliTarget(process.argv.slice(2));
  const { scannedFiles, violations } = auditDirectory(targetDir);

  if (violations.length > 0) {
    console.error(
      `[audit-clean] FAILED — Found ${violations.length} forbidden token occurrence(s) across ${scannedFiles} scanned files:`
    );
    for (const v of violations) {
      const loc = v.line > 0 ? `${v.file}:${v.line}:${v.column}` : `${v.file} (path)`;
      console.error(`  - ${loc} [${v.category}] matched "${v.matched}"`);
      console.error(`      ${v.preview}`);
    }
    process.exit(1);
  }

  console.log(
    `[audit-clean] PASSED — Scanned ${scannedFiles} unignored text files, 0 forbidden tokens found.`
  );
}
