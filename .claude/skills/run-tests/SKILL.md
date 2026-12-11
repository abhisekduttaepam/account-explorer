---
name: run-tests
description: Run the project's unit tests (Vitest) and report the results as formatted tables, covering a summary, per-file results, every test with pass/fail status, and failure details. Use when asked to run tests, run unit tests, check if tests pass, or report test results.
---

# Run tests

Run the unit tests and present the results as tables.

## Steps

1. From the project root (the folder containing `package.json`), run:

   ```bash
   node .claude/skills/run-tests/run-tests.mjs
   ```

   Pass extra Vitest arguments after it to narrow the run, e.g.
   `node .claude/skills/run-tests/run-tests.mjs test/retry.test.js` or `... -t "stale response"`.
   Add `--failures-only` (our flag, not Vitest's) to omit passing tests from the per-test table.

2. The script prints the markdown tables itself. Show them to the user as they are, without rewording or reordering:
   - **Summary** table: files, tests, passed, failed, skipped, duration, overall status.
   - **By file** table.
   - **Tests** table: every test with ✅ / ❌ / ⏭️ status and duration.
   - **Failures** section: only when something failed, with the error message for each failing test.

3. After the tables, add one or two sentences: whether everything passed, and for failures, the most likely cause and which file to look at. Do not fix anything unless the user asks.

## Notes

- The script's exit code is non-zero when a test fails or the run itself breaks (for example a syntax error that prevents any test from loading). If it prints "Test run did not produce results", show the raw error output it includes.
- Coverage is separate: `npm run coverage`.
