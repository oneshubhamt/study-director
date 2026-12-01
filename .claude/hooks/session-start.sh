#!/bin/bash
# Owner-approved (2026-12-01). At every start, resume, clear and compaction,
# restate the programme's objectives and live indicators so the next action is
# steered by them rather than by a conversation summary. Read-only; installs nothing.
set -uo pipefail
cd "${CLAUDE_PROJECT_DIR:-.}" || exit 0
record=TS-CONVERSION-EXECUTION.md
echo "Programme context ($(git rev-parse --abbrev-ref HEAD 2>/dev/null) at $(git rev-parse --short HEAD 2>/dev/null))."
echo "Before acting, reread AGENTS.md, the scoreboard and Current gate in $record, and the assigned objectives in docs/typescript/PHASE-6.md; name the objective the next action advances. A summary does not replace them."
[ -f "$record" ] && sed -n '/<!-- scoreboard:start -->/,/<!-- scoreboard:end -->/p' "$record" | grep -v '<!-- scoreboard:'
if command -v node >/dev/null 2>&1 && [ -f tests/helpers/programme-metrics.mts ]; then
  node tests/helpers/programme-metrics.mts 2>/dev/null || echo "(Live indicators failed; run node tests/helpers/programme-metrics.mts.)"
else
  echo "(Live indicators unavailable: Node is not on PATH.)"
fi
exit 0
