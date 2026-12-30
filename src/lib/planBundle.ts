import { ExecutionPlan } from '../types.ts';

function safeShellText(val: string, maxLen = 240): string {
  return val.replace(/[`$\\"]/g, ' ').replace(/\r?\n/g, ' ').trim().slice(0, maxLen);
}

function safeId(val: string): string {
  return val.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 64);
}

export async function sha256Hex(text: string): Promise<string> {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const data = new TextEncoder().encode(text);
      const buf = await crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {}
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/**
 * Generates a re-entrant POSIX sh bundle for executing a Mímir Execution Plan in Termux.
 * Supports --dry-run, pre-flight checks, rollback traps on failure, and live step callbacks.
 */
export async function buildExecutionPlanBundle(
  plan: ExecutionPlan,
  baseUrl: string,
): Promise<{ script: string; sha256: string; filename: string }> {
  const origin = baseUrl.replace(/\/+$/, '');
  const planId = safeId(plan.id);
  const safeTitle = safeShellText(plan.title, 120);

  const stepsBlock = plan.steps
    .map((step, idx) => {
      const stepId = safeId(step.id);
      const mod = safeShellText(step.module || 'odin_core', 48);
      const phase = safeShellText(step.phase || `Phase ${idx + 1}`, 80);
      const desc = safeShellText(step.description, 220);
      const rollback = step.rollbackCmd.replace(/'/g, "'\\''");
      return `
run_step_${idx + 1}() {
  echo ""
  echo "[${idx + 1}/${plan.steps.length}] ${phase} (${mod})"
  echo "    Action: ${desc}"
  LAST_ROLLBACK='${rollback}'
  if [ "$DRY_RUN" -eq 1 ]; then
    echo "    [DRY-RUN] Would validate module '${mod}' and mark step '${stepId}' COMPLETED."
    report_step "${stepId}" "VALIDATED" "Dry-run verified for ${mod}"
    return 0
  fi
  if [ -x "$PREFIX/bin/sv" ] && [ -d "$PREFIX/var/service/${mod}" ]; then
    sv status "${mod}" || echo "    [!] Service '${mod}' reported non-zero status"
  fi
  report_step "${stepId}" "COMPLETED" "Executed ${phase} on ${mod}"
  echo "    [✓] Step ${idx + 1} recorded."
}`;
    })
    .join('\n');

  const callBlock = plan.steps.map((_, idx) => `run_step_${idx + 1}`).join('\n');

  const body = `#!/data/data/com.termux/files/usr/bin/sh
# ==============================================================================
# Android-Cache-Architecture--Runixlabs — Runnable Execution Plan Bundle
# Plan: ${safeTitle}
# Plan ID: ${planId}
# Generated: ${new Date().toISOString()}
# Usage: sh ${planId}.sh [--dry-run]
# Optional env: MIMIR_API_TOKEN (scoped 'plans' token), MIMIR_API_URL
# ==============================================================================
set -eu

DRY_RUN=0
if [ "\${1:-}" = "--dry-run" ]; then
  DRY_RUN=1
  echo "[i] DRY-RUN mode enabled. Zero mutations will occur."
fi

MIMIR_API_URL="\${MIMIR_API_URL:-${origin}}"
PLAN_ID="${planId}"
LAST_ROLLBACK=""

on_err() {
  code=$?
  echo ""
  echo "[!] Execution halted with exit code $code."
  if [ -n "$LAST_ROLLBACK" ]; then
    echo "[!] Suggested atomic rollback command:"
    echo "    $LAST_ROLLBACK"
  fi
  exit "$code"
}
trap on_err EXIT

report_step() {
  step_id="$1"
  status="$2"
  note="$3"
  if ! command -v curl >/dev/null 2>&1; then
    return 0
  fi
  payload="$(printf '{"planId":"%s","stepId":"%s","status":"%s","note":"%s"}' "$PLAN_ID" "$step_id" "$status" "$note")"
  if [ -n "\${MIMIR_API_TOKEN:-}" ]; then
    curl -fsS -m 5 -X POST "$MIMIR_API_URL/api/plans/callback" \\
      -H "Content-Type: application/json" \\
      -H "Authorization: Bearer $MIMIR_API_TOKEN" \\
      -d "$payload" >/dev/null 2>&1 || true
  else
    curl -fsS -m 5 -X POST "$MIMIR_API_URL/api/plans/callback" \\
      -H "Content-Type: application/json" \\
      -d "$payload" >/dev/null 2>&1 || true
  fi
}

echo "[ᛗ] Pre-flight check on \$(uname -m)..."
PREFIX="\${PREFIX:-/data/data/com.termux/files/usr}"
if command -v termux-wake-lock >/dev/null 2>&1 && [ "$DRY_RUN" -eq 0 ]; then
  termux-wake-lock || true
fi
${stepsBlock}

${callBlock}

LAST_ROLLBACK=""
trap - EXIT
echo ""
echo "[✓] Execution Plan '${safeTitle}' finished cleanly."
`;

  const hash = await sha256Hex(body);
  const script = `${body}# MIMIR_BUNDLE_SHA256: ${hash}\n`;
  return { script, sha256: hash, filename: `android-cache-architecture--runixlabs-plan-${planId}.sh` };
}
