import React, { useState, useMemo, useEffect } from 'react';
import {
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Play,
  Wrench,
  AlertTriangle,
  Check,
  GitCompare,
  Sparkles,
} from 'lucide-react';
import { IdempotencyAuditResult } from '../types.ts';
import { CollapsibleModule, DropdownViewOption } from './CollapsibleModule.tsx';

const SAMPLE_SCRIPTS = [
  {
    title: 'Vulnerable Script (Append Bug & Missing Traps)',
    code: `#!/bin/bash
# Bad non-idempotent script example
echo "export YGGDRASIL_HOST=tab_s9" >> ~/.bashrc
mkdir /tmp/yggdrasil
sqlite3 /data/data/com.termux/files/home/test.db "CREATE TABLE cache (id INT, data TEXT);"
python /usr/bin/daemon.py`,
  },
  {
    title: 'Idempotent Runit Daemon Run Script (POSIX / Termux)',
    code: `#!/data/data/com.termux/files/usr/bin/sh
# Runit run script for Loki_Hound sentinel daemon
exec 2>&1

SOCKET_DIR="$HOME/.yggdrasil/ipc"
SOCKET_PATH="$SOCKET_DIR/loki_hound.sock"
PID_FILE="$PREFIX/var/run/loki_hound.pid"

mkdir -p "$SOCKET_DIR"
chmod 700 "$SOCKET_DIR"

if [ -S "$SOCKET_PATH" ]; then
    rm -f "$SOCKET_PATH"
fi

if command -v termux-wake-lock >/dev/null 2>&1; then
    termux-wake-lock
fi

cleanup() {
    rm -f "$SOCKET_PATH" "$PID_FILE"
    if command -v termux-wake-unlock >/dev/null 2>&1; then
        termux-wake-unlock
    fi
    exit 0
}
trap cleanup SIGTERM SIGINT SIGHUP

exec python -u "$PREFIX/libexec/yggdrasil/loki_hound.py" --socket "$SOCKET_PATH"`,
  },
  {
    title: 'Idempotent SQLite WAL Setup & Schema Migration',
    code: `#!/data/data/com.termux/files/usr/bin/sh
set -e

DB_PATH="$HOME/.yggdrasil/persistence/odin_core.db"
mkdir -p "$(dirname "$DB_PATH")"

sqlite3 "$DB_PATH" << 'EOF'
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA mmap_size = 268435456;
PRAGMA busy_timeout = 5000;

CREATE TABLE IF NOT EXISTS event_ledger (
    event_id INTEGER PRIMARY KEY AUTOINCREMENT,
    idempotency_key TEXT UNIQUE NOT NULL,
    module_origin TEXT NOT NULL,
    payload_hash TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_idempotency_key ON event_ledger(idempotency_key);
EOF`,
  },
];

interface IdempotencyAuditorProps {
  prefillScript?: {
    nonce: number;
    script: string;
    title?: string;
  } | null;
}

export const IdempotencyAuditor: React.FC<IdempotencyAuditorProps> = ({ prefillScript }) => {
  const [auditorMode, setAuditorMode] = useState<'editor' | 'diff' | 'benchmarks'>('editor');
  const [scriptCode, setScriptCode] = useState(SAMPLE_SCRIPTS[0].code);
  const [auditResult, setAuditResult] = useState<IdempotencyAuditResult | null>(null);
  const [isAuditing, setIsAuditing] = useState(false);
  const [deepAudit, setDeepAudit] = useState(true);
  const [appliedBanner, setAppliedBanner] = useState(false);

  useEffect(() => {
    if (!prefillScript?.script) return;
    setScriptCode(prefillScript.script);
    setAuditorMode('editor');
    handleAudit(prefillScript.script);
  }, [prefillScript?.nonce]);

  const viewOptions: DropdownViewOption[] = [
    { id: 'editor', label: 'Script Auditor', description: 'Static + Gemini POSIX audit' },
    { id: 'diff', label: 'Auto-Fix Diff', description: 'Side-by-side remediated script comparison' },
    { id: 'benchmarks', label: 'Sample Scripts', description: 'Load vulnerable or compliant patterns' },
  ];

  const handleAudit = async (codeToTest?: string) => {
    const code = codeToTest ?? scriptCode;
    if (!code.trim() || isAuditing) return;
    setIsAuditing(true);
    try {
      const response = await fetch('/api/mimir/verify-idempotency', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ script: code, deep_audit: deepAudit }),
      });
      const data: IdempotencyAuditResult = await response.json();
      setAuditResult(data);
    } catch (err) {
      console.error('Audit failed:', err);
    } finally {
      setIsAuditing(false);
    }
  };

  const handleApplyRemediation = async () => {
    if (!auditResult?.remediated_script) return;
    const nextCode = auditResult.remediated_script;
    setScriptCode(nextCode);
    setAuditorMode('editor');
    setAppliedBanner(true);
    setTimeout(() => setAppliedBanner(false), 3000);
    await handleAudit(nextCode);
  };

  const diffRows = useMemo(() => {
    if (!auditResult?.remediated_script) return [];
    const origLines = scriptCode.split('\n');
    const remLines = auditResult.remediated_script.split('\n');
    const maxLen = Math.max(origLines.length, remLines.length);
    const rows: { num: number; orig: string; rem: string; changed: boolean }[] = [];
    for (let i = 0; i < maxLen; i++) {
      const o = origLines[i] ?? '';
      const r = remLines[i] ?? '';
      rows.push({ num: i + 1, orig: o, rem: r, changed: o !== r });
    }
    return rows;
  }, [scriptCode, auditResult?.remediated_script]);

  return (
    <CollapsibleModule
      id="idempotency-auditor-module"
      title="AI-Powered Idempotency & POSIX Security Auditor"
      subtitle="Hybrid static invariant verification + Gemini deep audit with 1-click Auto-Fix diff"
      moduleName="IdempotencyAuditor"
      category="Compliance"
      icon={<ShieldCheck className="w-4 h-4" />}
      viewOptions={viewOptions}
      activeViewId={auditorMode}
      onViewChange={(val) => setAuditorMode(val as any)}
      headerAction={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setDeepAudit((v) => !v)}
            className={`px-2.5 py-1 text-xs font-mono rounded border inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
              deepAudit
                ? 'bg-[#001f0a] border-[#00ff66]/50 text-[#00ff66]'
                : 'bg-[#010402] border-[#0d3815] text-[#86efac]'
            }`}
          >
            <Sparkles className="w-3 h-3" />
            {deepAudit ? 'AI Deep Audit: On' : 'Static Only'}
          </button>
          <button
            type="button"
            onClick={() => handleAudit()}
            disabled={isAuditing}
            className="px-3 py-1 text-xs font-mono font-semibold rounded bg-[#00ff66] hover:bg-[#39ff14] text-black inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <Play className="w-3 h-3 fill-current" />
            {isAuditing ? 'Auditing...' : 'Run Audit'}
          </button>
        </div>
      }
    >
      <div className="space-y-4 font-mono text-xs">
        {appliedBanner && (
          <div className="px-3 py-2 rounded bg-[#001f0a] border border-[#00ff66]/40 text-[#00ff66]">
            Remediated script applied and re-verified.
          </div>
        )}

        {/* Benchmarks View */}
        {auditorMode === 'benchmarks' && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {SAMPLE_SCRIPTS.map((s, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  setScriptCode(s.code);
                  setAuditorMode('editor');
                  handleAudit(s.code);
                }}
                className="text-left p-3 rounded-lg bg-[#001507] border border-[#0d3815] hover:border-[#00ff66]/50 transition-all cursor-pointer"
              >
                <div className="font-semibold text-[#00ff66] truncate">{s.title}</div>
                <div className="text-[11px] text-[#86efac] mt-1">Load &amp; run audit →</div>
              </button>
            ))}
          </div>
        )}

        {/* Side-by-Side Auto-Fix Diff View */}
        {auditorMode === 'diff' && (
          <div className="space-y-3">
            {!auditResult?.remediated_script ? (
              <div className="bg-[#001507] border border-[#0d3815] rounded-lg p-6 text-center space-y-3">
                <GitCompare className="w-7 h-7 text-[#4ade80]/50 mx-auto" />
                <div className="text-white font-semibold">No Remediation Diff Ready</div>
                <p className="text-[#86efac] text-[11px]">
                  Run an AI Deep Audit on your script to generate a side-by-side idempotent rewrite.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setDeepAudit(true);
                    handleAudit();
                  }}
                  disabled={isAuditing}
                  className="px-4 py-2 rounded-lg bg-[#00ff66] text-black font-semibold cursor-pointer"
                >
                  {isAuditing ? 'Generating Rewrite...' : 'Audit & Generate Fix'}
                </button>
              </div>
            ) : (
              <>
                {auditResult.remediation_summary && auditResult.remediation_summary.length > 0 && (
                  <div className="bg-[#001507] border border-[#00ff66]/30 rounded-lg p-3 space-y-1.5">
                    <div className="text-white font-semibold">Changes Applied in Rewrite</div>
                    <ul className="list-disc pl-4 text-[11px] text-[#d1fae5] space-y-0.5">
                      {auditResult.remediation_summary.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  <div className="bg-[#010402] border border-[#0d3815] rounded-lg overflow-hidden">
                    <div className="px-3 py-2 border-b border-[#0d3815] text-[#fca5a5] font-semibold">
                      Original Script
                    </div>
                    <div className="p-2.5 overflow-x-auto max-h-[380px] text-[11px] leading-relaxed">
                      {diffRows.map((row) => (
                        <div
                          key={`o-${row.num}`}
                          className={`flex gap-2 px-1.5 ${
                            row.changed && row.orig ? 'bg-[#290000]/70 text-[#fecaca]' : 'text-[#86efac]/80'
                          }`}
                        >
                          <span className="w-6 text-right text-[#4ade80]/40 select-none tabular-nums shrink-0">
                            {row.num}
                          </span>
                          <span className="whitespace-pre">{row.orig}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="bg-[#010402] border border-[#00ff66]/40 rounded-lg overflow-hidden">
                    <div className="px-3 py-2 border-b border-[#0d3815] text-[#00ff66] font-semibold flex items-center justify-between">
                      <span>Remediated Idempotent Script</span>
                      <button
                        type="button"
                        onClick={handleApplyRemediation}
                        className="px-2.5 py-1 rounded bg-[#00ff66] hover:bg-[#39ff14] text-black text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Check className="w-3 h-3" />
                        Apply Rewrite
                      </button>
                    </div>
                    <div className="p-2.5 overflow-x-auto max-h-[380px] text-[11px] leading-relaxed">
                      {diffRows.map((row) => (
                        <div
                          key={`r-${row.num}`}
                          className={`flex gap-2 px-1.5 ${
                            row.changed && row.rem ? 'bg-[#002910]/80 text-[#a7f3d0]' : 'text-[#d1fae5]'
                          }`}
                        >
                          <span className="w-6 text-right text-[#4ade80]/40 select-none tabular-nums shrink-0">
                            {row.num}
                          </span>
                          <span className="whitespace-pre">{row.rem}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* Editor & Audit Report */}
        {auditorMode === 'editor' && (
          <>
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs text-white font-semibold">
                  POSIX Shell Script / Runit Service Definition
                </label>
                <span className="text-[11px] text-[#4ade80]/70">Termux Bionic POSIX</span>
              </div>
              <textarea
                value={scriptCode}
                onChange={(e) => setScriptCode(e.target.value)}
                rows={8}
                className="w-full rounded-lg bg-[#001507] border border-[#0d3815] focus:border-[#00ff66] p-3 text-xs text-[#d1fae5] focus:outline-none leading-relaxed"
                placeholder="Paste shell script, runit daemon file, or SQLite migration snippet..."
              />
            </div>

            {auditResult && (
              <div className="bg-[#001507] border border-[#0d3815] rounded-lg p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#0d3815]">
                  <div className="flex items-center gap-2.5 tabular-nums">
                    <span className="text-white font-semibold">Compliance Score:</span>
                    <span
                      className={`font-bold ${
                        auditResult.passed ? 'text-[#00ff66]' : 'text-[#ff3333]'
                      }`}
                    >
                      {auditResult.score}% · {auditResult.passed ? 'Compliant' : 'Violations Found'}
                    </span>
                    {auditResult.engine && (
                      <>
                        <span aria-hidden="true" className="text-[#0d3815]">·</span>
                        <span className="text-[11px] text-[#86efac]">{auditResult.engine}</span>
                      </>
                    )}
                  </div>

                  {auditResult.remediated_script && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setAuditorMode('diff')}
                        className="px-3 py-1.5 rounded bg-[#010402] border border-[#00ff66]/50 text-[#00ff66] hover:bg-[#001f0a] inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <GitCompare className="w-3.5 h-3.5" />
                        Inspect Auto-Fix Diff
                      </button>
                      <button
                        type="button"
                        onClick={handleApplyRemediation}
                        className="px-3 py-1.5 rounded bg-[#00ff66] hover:bg-[#39ff14] text-black font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Wrench className="w-3.5 h-3.5" />
                        Apply Rewrite
                      </button>
                    </div>
                  )}
                </div>

                {/* Gemini Deep Findings */}
                {auditResult.ai_findings && auditResult.ai_findings.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-white font-semibold">Deep POSIX &amp; Security Findings</div>
                    {auditResult.ai_findings.map((finding, i) => (
                      <div
                        key={i}
                        className={`p-2.5 rounded border text-xs flex items-start gap-2.5 ${
                          finding.severity === 'HIGH'
                            ? 'bg-[#260000] border-[#ef4444]/60'
                            : finding.severity === 'MEDIUM'
                              ? 'bg-[#261f00] border-[#fbbf24]/50'
                              : 'bg-[#010402] border-[#0d3815]'
                        }`}
                      >
                        <AlertTriangle
                          className={`w-4 h-4 shrink-0 mt-0.5 ${
                            finding.severity === 'HIGH'
                              ? 'text-[#ff3333]'
                              : finding.severity === 'MEDIUM'
                                ? 'text-[#fbbf24]'
                                : 'text-[#86efac]'
                          }`}
                        />
                        <div className="space-y-0.5">
                          <div className="font-semibold text-white">
                            [{finding.severity}] {finding.title}
                            {finding.line_hint ? ` (${finding.line_hint})` : ''}
                          </div>
                          <div className="text-[11px] text-[#d1fae5] leading-relaxed">
                            {finding.detail}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Static Invariant Checks */}
                <div className="space-y-2">
                  <div className="text-white font-semibold">Core Static Invariants</div>
                  {auditResult.checks.map((check) => (
                    <div
                      key={check.id}
                      className={`p-2.5 rounded border text-xs flex items-start gap-2.5 ${
                        check.passed
                          ? 'bg-[#001f0a] border-[#00ff66]/30'
                          : 'bg-[#260000] border-[#b91c1c]'
                      }`}
                    >
                      {check.passed ? (
                        <CheckCircle2 className="w-4 h-4 text-[#00ff66] shrink-0 mt-0.5" />
                      ) : (
                        <XCircle className="w-4 h-4 text-[#ff3333] shrink-0 mt-0.5" />
                      )}
                      <div>
                        <div
                          className={`font-semibold ${
                            check.passed ? 'text-[#00ff66]' : 'text-[#ff3333]'
                          }`}
                        >
                          {check.label}
                        </div>
                        <div className="text-[11px] text-[#d1fae5] mt-0.5">{check.details}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </CollapsibleModule>
  );
};
