---
name: stage-check
description: Check the four README stages (core table, interactivity, drill-down, quality) against the code and report each requirement as done, partial or missing with file evidence. Use when asked to check stages, review progress against the README, or do a final self-review of the exercise.
---

# Stage check

Audit the implementation against the requirements in `README.md`. Read-only: never edit code.

## Steps

1. Read `README.md` (Requirements section) so the checklist reflects its current wording.
2. Inspect `src/` and `test/` for evidence of each requirement. Cite `file:line` for every status. Run `npm test` for the Stage 4 test count; do not guess.
3. Print one table per stage:

   | Requirement | Status | Evidence |
   |---|---|---|

   Status: ✅ done, 🟡 partial (say what is missing), ❌ missing.

## Requirements to verify

**Stage 1 - Core table**: Name, ARR (currency), Health (colored badge), Owner columns · loading state · error state with retry · empty state · server-side pagination.

**Stage 2 - Interactivity**: server-side name search · clickable column-header sort · correct under fast typing (debounce plus aborting stale requests).

**Stage 3 - Drill-down**: row click opens the panel with `fetchAccountDetail()` data · `<account-detail-panel>` is a separate custom element · emits a `close` event the parent listens to · keyboard accessible (focus management, Escape, tab order).

**Stage 4 - Quality**: at least two meaningful tests (count them, say what they cover) · be ready for "what would worry you in production?" - list 3-5 honest concerns from the code.

## Finish

End with a one-line verdict: all stages complete, or the top gaps in priority order. Do not fix anything unless asked.
