#!/usr/bin/env node
// Runs Vitest with the JSON reporter and prints the results as markdown tables.
// Usage: node run-tests.mjs [--failures-only] [...vitest args]
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';

const args = process.argv.slice(2);
const failuresOnly = args.includes('--failures-only');
const vitestArgs = args.filter((a) => a !== '--failures-only');

const root = process.cwd();
const dir = mkdtempSync(join(tmpdir(), 'unit-tests-'));
const outFile = join(dir, 'results.json');

const run = spawnSync('npx', ['vitest', 'run', '--reporter=json', `--outputFile=${outFile}`, ...vitestArgs], {
  encoding: 'utf8',
  env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' },
});

const stripAnsi = (s) => String(s ?? '').replace(/\u001b\[[0-9;]*m/g, '');
const cell = (s) => stripAnsi(s).replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ').trim();
const plain = (s) => stripAnsi(s).replace(/\s*\n\s*/g, ' ').trim();
// Keep the error and the first few stack frames that belong to the project (drop node_modules noise).
const shortError = (s) =>
  stripAnsi(s)
    .trim()
    .split('\n')
    .filter((l) => !l.includes('node_modules') && !l.includes('node:internal'))
    .slice(0, 10)
    .map((l) => l.replaceAll(root + '/', ''))
    .join('\n');
const table = (headers, rows) =>
  [`| ${headers.join(' | ')} |`, `| ${headers.map(() => '---').join(' | ')} |`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n');
const ms = (n) => (n == null ? '–' : n >= 1000 ? `${(n / 1000).toFixed(2)} s` : `${Math.round(n)} ms`);
const ICON = { passed: '✅ Pass', failed: '❌ Fail', pending: '⏭️ Skip', skipped: '⏭️ Skip', todo: '📝 Todo' };

if (!existsSync(outFile)) {
  console.log('## Test run did not produce results\n');
  console.log('Vitest exited before writing a report (for example a config or import error). Raw output:\n');
  console.log('```\n' + stripAnsi(run.stderr || run.stdout).trim().slice(-3000) + '\n```');
  rmSync(dir, { recursive: true, force: true });
  process.exit(run.status || 1);
}

const report = JSON.parse(readFileSync(outFile, 'utf8'));
rmSync(dir, { recursive: true, force: true });

const files = report.testResults.map((f) => {
  const tests = f.assertionResults ?? [];
  const count = (s) => tests.filter((t) => t.status === s).length;
  return {
    name: relative(root, f.name),
    tests,
    passed: count('passed'),
    failed: count('failed'),
    skipped: tests.length - count('passed') - count('failed'),
    suiteError: f.status === 'failed' && tests.length === 0 ? f.message : null,
    duration: f.endTime && f.startTime ? f.endTime - f.startTime : null,
  };
});

const total = files.reduce((n, f) => n + f.tests.length, 0);
const passed = files.reduce((n, f) => n + f.passed, 0);
const failed = files.reduce((n, f) => n + f.failed, 0);
const skipped = total - passed - failed;
const suiteErrors = files.filter((f) => f.suiteError).length;
const ok = failed === 0 && suiteErrors === 0 && report.success !== false;
const duration = files.reduce((n, f) => n + (f.duration ?? 0), 0);

console.log('## Test results\n');
console.log(
  table(
    ['Test files', 'Tests', 'Passed', 'Failed', 'Skipped', 'Duration', 'Status'],
    [[files.length, total, passed, failed, skipped, ms(duration), ok ? '✅ All passing' : '❌ Failing']],
  ),
);

console.log('\n## By file\n');
console.log(
  table(
    ['File', 'Tests', 'Passed', 'Failed', 'Skipped', 'Status'],
    files.map((f) => [`\`${f.name}\``, f.tests.length, f.passed, f.failed, f.skipped, f.failed || f.suiteError ? '❌' : '✅']),
  ),
);

const testRows = files.flatMap((f) =>
  f.tests
    .filter((t) => !failuresOnly || t.status === 'failed')
    .map((t) => [ICON[t.status] ?? t.status, `\`${f.name}\``, cell(t.fullName || t.title), ms(t.duration)]),
);
console.log(`\n## Tests${failuresOnly ? ' (failures only)' : ''}\n`);
console.log(testRows.length ? table(['Status', 'File', 'Test', 'Time'], testRows) : '_No failing tests._');

const failures = files.flatMap((f) => f.tests.filter((t) => t.status === 'failed').map((t) => ({ file: f.name, t })));
if (failures.length || suiteErrors) {
  console.log('\n## Failures\n');
  for (const { file, t } of failures) {
    const msg = shortError((t.failureMessages ?? []).join('\n'));
    console.log(`### ❌ ${plain(t.fullName || t.title)}\n\`${file}\`\n\n\`\`\`\n${msg}\n\`\`\`\n`);
  }
  for (const f of files.filter((x) => x.suiteError)) {
    console.log(`### ❌ ${f.name} (could not run)\n\n\`\`\`\n${shortError(f.suiteError)}\n\`\`\`\n`);
  }
}

process.exit(ok ? 0 : 1);
