---
name: check-constraints
description: Check the project's hard rules before committing - mock-api.js unmodified, starting point kept (index.html mounts <account-explorer>), no unsafeHTML/innerHTML, no client-side sort/filter, no hardcoded colors, no TypeScript, no UI libraries. Use when asked to check constraints, validate the rules, or before committing.
---

# Check constraints

Run the rule checker and report the result.

## Steps

1. From the project root run:

   ```bash
   node .claude/skills/check-constraints/check-constraints.mjs
   ```

2. Show the report as printed. Exit code `0` means no violations; `1` means violations (a table of rule, location and offending line).

3. Add one or two sentences: pass, or for each violation what to change. Do not fix anything unless asked.

## Rules checked

| Rule | Why |
|---|---|
| `src/mock-api.js` unmodified | README: must not be modified |
| `index.html` mounts `<account-explorer>` from `src/account-explorer.js`, which defines it | README: `account-explorer.js` is the starting point; routing and other features live inside it, not in a replacement entry element |
| No `unsafeHTML` / `innerHTML` | `ACC-42` notes contain HTML; render user data as text |
| No `.sort()` / `.filter()` in `src/` | Client-side sorting breaks server-side pagination |
| No hex / `rgb()` / `hsl()` colors outside `src/tokens.css` | Use design tokens (pure black/white `rgb()` scrims and shadows are tolerated) |
| No `.ts` files | Plain JavaScript only |
| Only `lit` as a runtime dependency | No UI libraries |

## Notes

- The sort/filter check is a heuristic: a legitimate `.filter()` on non-account data will be flagged. Report it and let the user decide; do not silence the rule.
- Comment lines are ignored.
