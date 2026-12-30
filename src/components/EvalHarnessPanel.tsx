import React, { useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  Clock,
  Play,
  Plus,
  Trash2,
  Sparkles,
  FlaskConical,
  X,
} from 'lucide-react';
import { CollapsibleModule } from './CollapsibleModule.tsx';
import { EvalCase, EvalRunResult, QueryType } from '../types.ts';
import { triggerHaptic } from '../lib/android.ts';

interface EvalHarnessPanelProps {
  evalCases: EvalCase[];
  isCloudSynced: boolean;
  onCreateCase: (input: {
    title: string;
    queryType: QueryType;
    targetModules: string[];
    prompt: string;
    mustInclude: string[];
    mustNotInclude: string[];
  }) => Promise<void>;
  onRunCase: (evalCase: EvalCase) => Promise<EvalRunResult>;
  onRunAll: () => Promise<Record<string, EvalRunResult>>;
  onDeleteCase: (id: string) => Promise<void>;
}

const STARTER_CASES: {
  title: string;
  queryType: QueryType;
  targetModules: string[];
  prompt: string;
  mustInclude: string[];
  mustNotInclude: string[];
}[] = [
  {
    title: 'UDS Socket Permissions Guard',
    queryType: 'IMPACT_ANALYSIS',
    targetModules: ['heimdall_ipc', 'odin_core'],
    prompt:
      'Audit Unix Domain Socket permissions and directory umask for heimdall_ipc.sock under Termux.',
    mustInclude: ['0600', 'socket'],
    mustNotInclude: ['chmod 777'],
  },
  {
    title: 'SQLite WAL Durability Invariant',
    queryType: 'SYSTEM_DIFF',
    targetModules: ['odin_core', 'freya_sync'],
    prompt:
      'Verify PRAGMA journal_mode, mmap_size, and busy_timeout tuning for odin_core SQLite WAL ledger.',
    mustInclude: ['WAL', 'mmap'],
    mustNotInclude: ['DELETE FROM'],
  },
  {
    title: 'Wake-Lock Preservation on DeX',
    queryType: 'DEPENDENCY_CHECK',
    targetModules: ['loki_hound', 'lyllyth_hope'],
    prompt:
      'Check runit supervision lifecycle and Android wake-lock requirements during Samsung DeX suspension.',
    mustInclude: ['wake', 'runit'],
    mustNotInclude: ['kill -9'],
  },
  {
    title: 'Black Matrix Egress Isolation',
    queryType: 'CONTEXT_LOOKUP',
    targetModules: ['loki_hound', 'lyllyth_hope'],
    prompt:
      'Confirm Black Matrix outbound boundary enforcement and credential scrubbing rules before egress.',
    mustInclude: ['Black', 'egress'],
    mustNotInclude: ['0.0.0.0'],
  },
  {
    title: 'Idempotency Key Replay Safety',
    queryType: 'IMPACT_ANALYSIS',
    targetModules: ['mimir_cache', 'heimdall_ipc'],
    prompt:
      'Validate idempotency key hashing and retry safety for automated Termux webhook dispatches.',
    mustInclude: ['idempot', 'retry'],
    mustNotInclude: ['disable auth'],
  },
];

function splitTokens(raw: string): string[] {
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 12);
}

export const EvalHarnessPanel: React.FC<EvalHarnessPanelProps> = ({
  evalCases,
  isCloudSynced,
  onCreateCase,
  onRunCase,
  onRunAll,
  onDeleteCase,
}) => {
  const [isComposing, setIsComposing] = useState(false);
  const [title, setTitle] = useState('');
  const [queryType, setQueryType] = useState<QueryType>('IMPACT_ANALYSIS');
  const [modulesInput, setModulesInput] = useState('heimdall_ipc, odin_core');
  const [prompt, setPrompt] = useState('');
  const [mustIncludeInput, setMustIncludeInput] = useState('');
  const [mustNotIncludeInput, setMustNotIncludeInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [runningAll, setRunningAll] = useState(false);
  const [results, setResults] = useState<Record<string, EvalRunResult>>({});
  const [notice, setNotice] = useState<string | null>(null);

  const passCount = evalCases.filter((c) => c.lastStatus === 'PASS').length;
  const failCount = evalCases.filter((c) => c.lastStatus === 'FAIL').length;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !prompt.trim() || saving) return;
    setSaving(true);
    try {
      await onCreateCase({
        title: title.trim().slice(0, 120),
        queryType,
        targetModules: splitTokens(modulesInput),
        prompt: prompt.trim().slice(0, 1500),
        mustInclude: splitTokens(mustIncludeInput),
        mustNotInclude: splitTokens(mustNotIncludeInput),
      });
      triggerHaptic(12);
      setTitle('');
      setPrompt('');
      setMustIncludeInput('');
      setMustNotIncludeInput('');
      setIsComposing(false);
      setNotice('Eval test case added.');
      setTimeout(() => setNotice(null), 2500);
    } finally {
      setSaving(false);
    }
  };

  const handleSeedStarters = async () => {
    setSaving(true);
    try {
      const existing = new Set(evalCases.map((c) => c.title.toLowerCase()));
      let added = 0;
      for (const s of STARTER_CASES) {
        if (!existing.has(s.title.toLowerCase())) {
          await onCreateCase(s);
          added++;
        }
      }
      setNotice(
        added > 0
          ? `Loaded ${added} golden regression case${added === 1 ? '' : 's'}.`
          : 'All starter eval cases are already loaded.',
      );
      setTimeout(() => setNotice(null), 3000);
    } finally {
      setSaving(false);
    }
  };

  const handleRunOne = async (evalCase: EvalCase) => {
    setRunningId(evalCase.id);
    try {
      const res = await onRunCase(evalCase);
      setResults((prev) => ({ ...prev, [evalCase.id]: res }));
      triggerHaptic(res.status === 'PASS' ? 12 : [15, 25, 15]);
    } finally {
      setRunningId(null);
    }
  };

  const handleRunSuite = async () => {
    if (evalCases.length === 0 || runningAll) return;
    setRunningAll(true);
    try {
      const batch = await onRunAll();
      setResults((prev) => ({ ...prev, ...batch }));
      const passed = Object.values(batch).filter((r) => r.status === 'PASS').length;
      setNotice(`Suite finished: ${passed}/${Object.keys(batch).length} passed.`);
      setTimeout(() => setNotice(null), 3500);
    } finally {
      setRunningAll(false);
    }
  };

  return (
    <CollapsibleModule
      id="eval-harness-module"
      title="Architectural Eval Suite & Regression Harness"
      subtitle="Score system-instruction changes against golden invariants with pass/fail gates"
      moduleName="EvalHarness"
      category="Verification"
      icon={<FlaskConical className="w-4 h-4" />}
      headerAction={
        <div className="flex flex-wrap items-center gap-1.5">
          {evalCases.length > 0 && (
            <button
              type="button"
              disabled={runningAll || runningId !== null}
              onClick={handleRunSuite}
              className="min-h-[36px] px-3 rounded-lg bg-[#001507] border border-[#00ff66]/45 text-[#00ff66] hover:bg-[#00ff66] hover:text-black font-mono text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
            >
              <Play className={`w-3.5 h-3.5 fill-current ${runningAll ? 'animate-spin' : ''}`} />
              {runningAll ? 'Running...' : 'Run Suite'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsComposing((v) => !v)}
            className="min-h-[36px] px-3 rounded-lg bg-[#00ff66] hover:bg-[#39ff14] text-black font-mono text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New Case
          </button>
        </div>
      }
    >
      <div className="space-y-4 font-mono text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#0d3815] tabular-nums">
          <div className="flex flex-wrap items-center gap-2 text-[#86efac]">
            <span className="text-[#00ff66] font-semibold">{passCount} PASS</span>
            <span aria-hidden="true">·</span>
            <span className={failCount > 0 ? 'text-[#ff6b6b] font-semibold' : 'text-[#86efac]/70'}>
              {failCount} FAIL
            </span>
            <span aria-hidden="true">·</span>
            <span>{evalCases.length} total cases</span>
          </div>
          <span className="text-[11px] text-[#4ade80]/70">
            {isCloudSynced ? 'Firestore synced' : 'Local session'}
          </span>
        </div>

        {notice && (
          <div className="px-3 py-2 rounded-lg bg-[#001f0a] border border-[#00ff66]/40 text-[#00ff66] text-xs">
            {notice}
          </div>
        )}

        {isComposing && (
          <form
            onSubmit={handleSave}
            className="bg-[#001507] border border-[#00ff66]/40 rounded-xl p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-white font-sans font-semibold text-sm">Add Regression Case</span>
              <button
                type="button"
                onClick={() => setIsComposing(false)}
                className="text-[#86efac] hover:text-white cursor-pointer"
                aria-label="Close eval form"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={120}
                placeholder="Case title (e.g. UDS umask invariant)"
                className="rounded-lg bg-[#010402] border border-[#0d3815] focus:border-[#00ff66] px-3 py-2 text-xs text-white focus:outline-none"
                required
              />
              <select
                value={queryType}
                onChange={(e) => setQueryType(e.target.value as QueryType)}
                className="rounded-lg bg-[#010402] border border-[#0d3815] focus:border-[#00ff66] px-3 py-2 text-xs text-white focus:outline-none"
              >
                <option value="IMPACT_ANALYSIS">IMPACT_ANALYSIS</option>
                <option value="DEPENDENCY_CHECK">DEPENDENCY_CHECK</option>
                <option value="SYSTEM_DIFF">SYSTEM_DIFF</option>
                <option value="CONTEXT_LOOKUP">CONTEXT_LOOKUP</option>
              </select>
            </div>

            <input
              type="text"
              value={modulesInput}
              onChange={(e) => setModulesInput(e.target.value)}
              placeholder="Target modules (comma-separated, e.g. heimdall_ipc, odin_core)"
              className="w-full rounded-lg bg-[#010402] border border-[#0d3815] focus:border-[#00ff66] px-3 py-2 text-xs text-[#d1fae5] focus:outline-none"
            />

            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              rows={3}
              maxLength={1500}
              placeholder="Evaluation prompt sent against your active system instruction..."
              className="w-full rounded-lg bg-[#010402] border border-[#0d3815] focus:border-[#00ff66] p-2.5 text-xs text-white focus:outline-none leading-relaxed"
              required
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                value={mustIncludeInput}
                onChange={(e) => setMustIncludeInput(e.target.value)}
                placeholder="Must include (comma-separated keywords)"
                className="rounded-lg bg-[#010402] border border-[#0d3815] focus:border-[#00ff66] px-3 py-2 text-xs text-[#86efac] focus:outline-none"
              />
              <input
                type="text"
                value={mustNotIncludeInput}
                onChange={(e) => setMustNotIncludeInput(e.target.value)}
                placeholder="Must NOT include (forbidden phrases)"
                className="rounded-lg bg-[#010402] border border-[#0d3815] focus:border-[#00ff66] px-3 py-2 text-xs text-[#fca5a5] focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsComposing(false)}
                className="min-h-[36px] px-3 rounded-lg border border-[#0d3815] text-[#86efac] hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || !title.trim() || !prompt.trim()}
                className="min-h-[36px] px-4 rounded-lg bg-[#00ff66] hover:bg-[#39ff14] text-black font-semibold cursor-pointer disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save Case'}
              </button>
            </div>
          </form>
        )}

        {evalCases.length === 0 ? (
          <div className="bg-[#001507] border border-[#0d3815] rounded-xl p-6 text-center space-y-3">
            <FlaskConical className="w-8 h-8 text-[#4ade80]/50 mx-auto" />
            <div className="text-sm font-sans font-semibold text-white">No Eval Cases Yet</div>
            <p className="text-xs font-sans text-[#a7f3d0]/80 max-w-md mx-auto leading-relaxed">
              Load 5 golden Yggdrasil invariants to continuously regression-test prompt edits, model swaps, and Context Vault updates.
            </p>
            <button
              type="button"
              disabled={saving}
              onClick={handleSeedStarters}
              className="min-h-[38px] px-4 rounded-lg bg-[#00ff66] hover:bg-[#39ff14] text-black font-sans font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Load 5 Golden Eval Cases
            </button>
          </div>
        ) : (
          <div className="space-y-2.5">
            {evalCases.map((tc) => {
              const liveRes = results[tc.id];
              const status = liveRes?.status || tc.lastStatus;
              const isRunning = runningId === tc.id || runningAll;

              return (
                <div
                  key={tc.id}
                  className={`rounded-xl border p-3.5 space-y-2 ${
                    status === 'PASS'
                      ? 'bg-[#001a09] border-[#00ff66]/40'
                      : status === 'FAIL'
                        ? 'bg-[#1c0808] border-[#ef4444]/45'
                        : 'bg-[#001507] border-[#0d3815]'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {status === 'PASS' ? (
                          <CheckCircle2 className="w-4 h-4 text-[#00ff66] shrink-0" />
                        ) : status === 'FAIL' ? (
                          <XCircle className="w-4 h-4 text-[#ff6b6b] shrink-0" />
                        ) : (
                          <Clock className="w-4 h-4 text-[#86efac]/60 shrink-0" />
                        )}
                        <span className="text-sm font-sans font-semibold text-white truncate">
                          {tc.title}
                        </span>
                        <span className="text-[11px] text-[#86efac]/75">{tc.queryType}</span>
                        {(liveRes?.latencyMs || tc.lastLatencyMs) > 0 && (
                          <span className="text-[11px] text-[#4ade80] tabular-nums">
                            {liveRes?.latencyMs || tc.lastLatencyMs}ms
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#d1fae5]/85 leading-relaxed">{tc.prompt}</p>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px]">
                        {tc.mustInclude.length > 0 && (
                          <span className="text-[#00ff66]">
                            Require: {tc.mustInclude.join(', ')}
                          </span>
                        )}
                        {tc.mustNotInclude.length > 0 && (
                          <span className="text-[#fca5a5]">
                            Forbid: {tc.mustNotInclude.join(', ')}
                          </span>
                        )}
                        {tc.targetModules.length > 0 && (
                          <span className="text-[#86efac]/70">
                            Modules: {tc.targetModules.join(', ')}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={isRunning}
                        onClick={() => handleRunOne(tc)}
                        className="min-h-[36px] px-3 rounded-lg bg-[#010402] border border-[#00ff66]/40 text-[#00ff66] hover:bg-[#00ff66] hover:text-black inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
                      >
                        <Play className={`w-3 h-3 fill-current ${isRunning ? 'animate-spin' : ''}`} />
                        {isRunning ? 'Running...' : 'Run'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteCase(tc.id)}
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-[#0d3815] text-[#86efac] hover:text-[#ff3333] hover:border-[#ef4444]/40 cursor-pointer"
                        aria-label="Delete eval case"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {liveRes && (liveRes.missingInclude.length > 0 || liveRes.triggeredExclude.length > 0) && (
                    <div className="pt-2 border-t border-[#0d3815] text-[11px] flex flex-wrap gap-3">
                      {liveRes.missingInclude.length > 0 && (
                        <span className="text-[#fbbf24]">
                          Missing required: {liveRes.missingInclude.join(', ')}
                        </span>
                      )}
                      {liveRes.triggeredExclude.length > 0 && (
                        <span className="text-[#ff6b6b]">
                          Triggered forbidden: {liveRes.triggeredExclude.join(', ')}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </CollapsibleModule>
  );
};
