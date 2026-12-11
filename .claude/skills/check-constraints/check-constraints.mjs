#!/usr/bin/env node
// Checks the project's hard rules (CLAUDE.md / README) and prints a markdown report.
// Exit code 0 = no violations, 1 = violations found.
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const violations = []; // { rule, where, detail }
const add = (rule, where, detail) => violations.push({ rule, where, detail });

const git = (...a) => spawnSync('git', a, { cwd: root, encoding: 'utf8' }).stdout ?? '';

// 1. mock-api.js must be unmodified (staged, unstaged or untracked-replaced).
const changed = git('status', '--porcelain', '--', 'src/mock-api.js').trim();
if (changed) add('mock-api.js unmodified', 'src/mock-api.js', `git status shows: ${changed}`);

// 1b. The starting point stays: index.html mounts <account-explorer> from src/account-explorer.js.
const readOr = (f) => (existsSync(join(root, f)) ? readFileSync(join(root, f), 'utf8') : '');
const indexHtml = readOr('index.html');
if (!/<account-explorer[\s>]/.test(indexHtml))
  add('Entry point kept', 'index.html', 'must contain <account-explorer></account-explorer> (do not replace it with a wrapper element)');
if (!/<script[^>]+src=["']\/?src\/account-explorer\.js["']/.test(indexHtml))
  add('Entry point kept', 'index.html', 'must load /src/account-explorer.js as its script');
if (!/customElements\.define\(\s*['"]account-explorer['"]/.test(readOr('src/account-explorer.js')))
  add('Entry point kept', 'src/account-explorer.js', "must define the 'account-explorer' custom element");

// Source files under src/ (excluding the mock API, which we may not touch anyway).
const srcFiles = existsSync(join(root, 'src'))
  ? readdirSync(join(root, 'src')).filter((f) => f !== 'mock-api.js').map((f) => `src/${f}`)
  : [];

// 4a. No TypeScript anywhere in src/ or test/.
for (const dir of ['src', 'test']) {
  if (!existsSync(join(root, dir))) continue;
  for (const f of readdirSync(join(root, dir))) {
    if (/\.tsx?$/.test(f)) add('No TypeScript', `${dir}/${f}`, 'TypeScript file; project is plain JavaScript');
  }
}

// 4b. No UI libraries: only lit may be a runtime dependency.
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
for (const dep of Object.keys(pkg.dependencies ?? {})) {
  if (dep !== 'lit') add('No UI libraries', 'package.json', `runtime dependency "${dep}" (only lit is allowed)`);
}

const isComment = (line) => /^\s*(\/\/|\*|\/\*)/.test(line) || line.includes('<!--');

for (const file of srcFiles) {
  if (!/\.(js|css)$/.test(file)) continue;
  const lines = readFileSync(join(root, file), 'utf8').split('\n');
  lines.forEach((line, i) => {
    const where = `${file}:${i + 1}`;
    const code = line.trim();
    if (isComment(line)) return;

    // 2. Render user data as text only.
    if (/unsafeHTML|unsafeSVG|\.innerHTML\s*=|\.outerHTML\s*=|insertAdjacentHTML/.test(line))
      add('No unsafeHTML / innerHTML', where, code);

    // 3. No client-side sort/filter (breaks server-side pagination). Heuristic.
    if (/\.(sort|toSorted|filter)\(/.test(line)) add('No client-side sort/filter', where, code);

    // 4c. Colors come from tokens.css. Pure black/white rgb() scrims and shadows are tolerated.
    if (file !== 'src/tokens.css') {
      const stripped = line.replace(/rgba?\(\s*(0\s+0\s+0|255\s+255\s+255|0\s*,\s*0\s*,\s*0|255\s*,\s*255\s*,\s*255)[^)]*\)/g, '');
      if (/#[0-9a-fA-F]{3,8}\b/.test(stripped) || /\b(rgba?|hsla?)\(/.test(stripped))
        add('No hardcoded colors', where, code);
    }
  });
}

console.log('## Constraint check\n');
if (!violations.length) {
  console.log('✅ No violations found.\n');
  console.log('Rules checked: mock-api.js unmodified · entry point kept · no unsafeHTML/innerHTML · no client-side sort/filter · no hardcoded colors · no TypeScript · no UI libraries.');
  process.exit(0);
}
console.log(`❌ ${violations.length} violation(s) found.\n`);
console.log('| Rule | Location | Detail |\n|---|---|---|');
for (const v of violations) console.log(`| ${v.rule} | \`${v.where}\` | \`${v.detail.replace(/\|/g, '\\|')}\` |`);
process.exit(1);
