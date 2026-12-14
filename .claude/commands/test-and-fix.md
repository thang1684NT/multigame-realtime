---
description: Run the test suite, fix failures in source code (never in tests), repeat up to 3 times
argument-hint: [optional test file or pattern]
allowed-tools: Bash(npm test *) Read Grep Glob Edit
---
Run `npm test $ARGUMENTS` (or `npx --prefix server vitest run $ARGUMENTS` when a specific server test file is passed).

If all tests pass, reply with a one-line summary and stop.

If tests fail:
1. Summarise each failure in one line (`test name -> root cause`).
2. Fix ONLY the SOURCE code (`server/src/` or `client/src/`). Do NOT edit files under `server/tests/`, `client/src/__tests__/`, or `e2e/`.
   If you believe a test assertion is wrong or contradicts `docs/PRD.md`, stop immediately and explain why instead of editing the test.
3. Re-run the failing test command. Repeat at most 3 rounds.

Finish with:
- A Markdown table: `Failure | Fix applied | Changed files`
- A verification note confirming `tests/` and `e2e/` were untouched
- Anything that could not be fixed within 3 rounds.
