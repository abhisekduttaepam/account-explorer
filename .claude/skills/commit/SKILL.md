---
name: commit
description: Commit the current changes after running the check-constraints skill (blocking) and the stage-check skill (informational summary). Stops and reports if any constraint is violated; otherwise commits with a message starting "changes: [TASK-ID] ...". Use when asked to commit, save changes to git, or make a commit.
---

# Commit

Commit the working-tree changes, but only if the project constraints pass. Never push.

## Steps

1. **Run `check-constraints` first** (invoke that skill, or run `node .claude/skills/check-constraints/check-constraints.mjs`).
   - If it reports any violation: **stop**. Show the violations table and tell the user what must change. Do not stage or commit anything.
   - If it passes: continue.

   **Then run `stage-check`** (invoke that skill) as an informational progress check. It never blocks the commit: unfinished stages are normal on an in-progress commit. Show only a compact summary (one line per stage with counts of done / partial / missing, plus any ❌ items), not the full tables. Continue to the next step regardless of the result.

2. **Find the task id**, in this order:
   1. An id the user gave in the request.
   2. An id in the current branch name (`git branch --show-current`), e.g. `feature/ABC-123-fix` gives `ABC-123`.
   3. Otherwise ask with `AskUserQuestion`, offering exactly two options:
      - **Skip task id**: no id.
      - **Enter task id**: the built-in "Other" free-text box where the user types the id.

3. **Inspect the change**: `git status` and `git diff` (staged and unstaged) so the message describes what actually changed. If there is nothing to commit, say so and stop.

4. **Stage everything**: `git add -A`. Do not stage secrets (`.env`, credentials, keys); if any are present, leave them out and tell the user.

5. **Commit** with a message in this format:

   - With an id: `changes: [ABC-123] short imperative summary`
   - Skipped id: `changes: short imperative summary`

   The message must start with the literal `changes:`. Keep the first line under about 72 characters; add a body only if the why is not obvious. End the message with the attribution line from the session's system instructions, if one is given.

6. Show `git log -1 --stat` and confirm. Do not push.

## Notes

- Use a HEREDOC for the message so formatting is preserved.
- If a hook fails the commit, report it and fix the cause; do not use `--no-verify`.
