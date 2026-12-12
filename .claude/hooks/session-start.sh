#!/bin/bash
# Owner-approved (2026-12-01). At every start, resume, clear and compaction,
# restate the current gate and live indicators so the next action is steered by
# them rather than by a conversation summary. Read-only; installs nothing.
set -uo pipefail
cd "${CLAUDE_PROJECT_DIR:-.}" || exit 0
record=TS-CONVERSION-EXECUTION.md
echo "Programme context ($(git rev-parse --abbrev-ref HEAD 2>/dev/null) at $(git rev-parse --short HEAD 2>/dev/null))."
echo "Before acting, reread AGENTS.md, the Current gate in $record and the objectives in docs/typescript/PHASE-6.md; name the objective the next action advances. A summary does not replace them."
[ -f "$record" ] && sed -n '/^## Current gate/,/^## Scoreboard/p' "$record" | grep -v '^## ' | grep -v '^$'
snapshot() { sed -n '/<!-- scoreboard:start -->/,/<!-- scoreboard:end -->/p' "$record" | grep -v '<!-- scoreboard:'; }
if command -v node >/dev/null 2>&1 && [ -f tests/helpers/programme-metrics.mts ] && node tests/helpers/programme-metrics.mts 2>/dev/null; then
  # Rows the script cannot compute, from the recorded snapshot.
  [ -f "$record" ] && snapshot | grep -E '^\| (Fast-suite wall time|Slowest files|D1–D7) '
else
  echo "(Live indicators unavailable; recorded snapshot follows.)"
  [ -f "$record" ] && snapshot
fi
exit 0
