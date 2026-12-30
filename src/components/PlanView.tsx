import React, { useState, useEffect } from 'react';
import { CollapsibleModule, DropdownViewOption } from './CollapsibleModule.tsx';
import {
  GitBranch,
  CheckCircle2,
  Circle,
  Clock,
  ShieldCheck,
  Trash2,
  Copy,
  Check,
  RotateCcw,
  Lock,
  Download,
  Terminal,
} from 'lucide-react';
import { ExecutionPlan, ExecutionPlanStatus, ExecutionStep, ExecutionStepStatus } from '../types.ts';
import { safeCopyText, triggerHaptic } from '../lib/android.ts';
import { buildExecutionPlanBundle } from '../lib/planBundle.ts';

interface PlanViewProps {
  plans: ExecutionPlan[];
  activePlanId: string | null;
  onSelectPlan: (id: string) => void;
  onUpdatePlanSteps: (
    planId: string,
    steps: ExecutionStep[],
    nextStatus?: ExecutionPlanStatus,
  ) => Promise<void>;
  onDeletePlan: (planId: string) => Promise<void>;
  onCreateStarterPlan: () => Promise<void>;
}

const NEXT_STEP_STATUS: Record<ExecutionStepStatus, ExecutionStepStatus> = {
  PENDING: 'VALIDATED',
  VALIDATED: 'COMPLETED',
  COMPLETED: 'PENDING',
};

export const PlanView: React.FC<PlanViewProps> = ({
  plans,
  activePlanId,
  onSelectPlan,
  onUpdatePlanSteps,
  onDeletePlan,
  onCreateStarterPlan,
}) => {
  const [activePlanMode, setActivePlanMode] = useState<'staged_phases' | 'rollback_matrix'>(
    'staged_phases',
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);
  const [bundleNotice, setBundleNotice] = useState<string | null>(null);

  const selectedPlan =
    plans.find((p) => p.id === activePlanId) || (plans.length > 0 ? plans[0] : null);

  useEffect(() => {
    if (!activePlanId && plans.length > 0) {
      onSelectPlan(plans[0].id);
    }
  }, [activePlanId, plans, onSelectPlan]);

  const viewOptions: DropdownViewOption[] = [
    { id: 'staged_phases', label: 'Interactive Phases', description: 'Checkable verified transition steps' },
    { id: 'rollback_matrix', label: 'Rollback Matrix', description: 'Atomic POSIX recovery commands' },
  ];

  const handleToggleStep = async (stepId: string) => {
    if (!selectedPlan || selectedPlan.status !== 'ACTIVE' || isUpdating) return;
    triggerHaptic(10);
    setIsUpdating(true);
    try {
      const updatedSteps = selectedPlan.steps.map((s) =>
        s.id === stepId ? { ...s, status: NEXT_STEP_STATUS[s.status] } : s,
      );
      await onUpdatePlanSteps(selectedPlan.id, updatedSteps);
    } finally {
      setIsUpdating(false);
    }
  };

  const handleFinalizePlan = async (status: 'COMPLETED' | 'ROLLED_BACK') => {
    if (!selectedPlan || selectedPlan.status !== 'ACTIVE' || isUpdating) return;
    triggerHaptic([12, 24, 12]);
    setIsUpdating(true);
    try {
      const updatedSteps =
        status === 'COMPLETED'
          ? selectedPlan.steps.map((s) => ({ ...s, status: 'COMPLETED' as const }))
          : selectedPlan.steps;
      await onUpdatePlanSteps(selectedPlan.id, updatedSteps, status);
    } finally {
      setIsUpdating(false);
    }
  };

  const handleCopyCmd = async (id: string, cmd: string) => {
    const ok = await safeCopyText(cmd);
    if (ok) {
      triggerHaptic(8);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    }
  };

  const handleDownloadBundle = async () => {
    if (!selectedPlan) return;
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const { script, sha256, filename } = await buildExecutionPlanBundle(selectedPlan, origin);
    const blob = new Blob([script], { type: 'text/x-shellscript;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    triggerHaptic(12);
    setBundleNotice(`Downloaded ${filename} (SHA-256: ${sha256.slice(0, 12)}…) — run with --dry-run first.`);
    setTimeout(() => setBundleNotice(null), 4500);
  };

  const handleCopyDryRun = async () => {
    if (!selectedPlan) return;
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const { script, sha256 } = await buildExecutionPlanBundle(selectedPlan, origin);
    const ok = await safeCopyText(script);
    if (ok) {
      triggerHaptic(10);
      setBundleNotice(`Bundle copied (SHA-256: ${sha256.slice(0, 12)}…) — includes --dry-run & rollback traps.`);
      setTimeout(() => setBundleNotice(null), 4000);
    }
  };

  const completedCount = selectedPlan
    ? selectedPlan.steps.filter((s) => s.status === 'COMPLETED').length
    : 0;
  const totalSteps = selectedPlan?.steps.length || 0;
  const progressPct = totalSteps > 0 ? Math.round((completedCount / totalSteps) * 100) : 0;

  return (
    <CollapsibleModule
      id="plan-view-module"
      title="Live Execution Plans & Rollback Matrix"
      subtitle="Promote query remediations into checkable, terminal-locked transition pipelines"
      moduleName="PlanView"
      category="Execution"
      icon={<GitBranch className="w-4 h-4" />}
      viewOptions={viewOptions}
      activeViewId={activePlanMode}
      onViewChange={(val) => setActivePlanMode(val as any)}
      headerAction={
        plans.length > 0 && selectedPlan ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleDownloadBundle}
              className="min-h-[34px] px-2.5 py-1 text-xs font-mono rounded bg-[#001507] border border-[#00ff66]/45 text-[#00ff66] hover:bg-[#00ff66] hover:text-black transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1"
              title="Download runnable POSIX sh bundle with --dry-run and SHA-256 header"
            >
              <Download className="w-3 h-3" />
              Bundle (.sh)
            </button>
            <button
              type="button"
              onClick={handleCopyDryRun}
              className="min-h-[34px] px-2.5 py-1 text-xs font-mono rounded bg-[#010402] border border-[#0d3815] text-[#86efac] hover:text-[#00ff66] hover:border-[#00ff66]/40 transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1"
              title="Copy dry-run-capable bundle script"
            >
              <Terminal className="w-3 h-3" />
              Copy Script
            </button>
            {selectedPlan.status === 'ACTIVE' && (
              <>
                <button
                  type="button"
                  disabled={isUpdating}
                  onClick={() => handleFinalizePlan('COMPLETED')}
                  className="min-h-[34px] px-2.5 py-1 text-xs font-mono font-semibold rounded bg-[#00ff66] hover:bg-[#39ff14] text-black transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  Mark Complete
                </button>
                <button
                  type="button"
                  disabled={isUpdating}
                  onClick={() => handleFinalizePlan('ROLLED_BACK')}
                  className="min-h-[34px] px-2.5 py-1 text-xs font-mono rounded bg-[#261f00] border border-[#fbbf24]/60 text-[#fbbf24] hover:bg-[#fbbf24] hover:text-black transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap inline-flex items-center gap-1"
                >
                  <RotateCcw className="w-3 h-3" />
                  Rollback
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => onDeletePlan(selectedPlan.id)}
              className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded border border-[#0d3815] text-[#86efac] hover:text-[#ff3333] hover:border-[#ef4444]/40 cursor-pointer"
              title="Delete plan"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : undefined
      }
    >
      {plans.length === 0 || !selectedPlan ? (
        <div className="bg-[#001507] border border-[#0d3815] rounded-lg p-6 text-center space-y-3 font-mono text-xs">
          <GitBranch className="w-8 h-8 text-[#4ade80]/40 mx-auto" />
          <div className="text-white font-semibold">No Execution Plans Yet</div>
          <p className="text-[#86efac] max-w-md mx-auto leading-relaxed">
            Click <strong>Promote to Plan</strong> on any query evaluation in the Console, or initialize the default Yggdrasil socket transition plan below.
          </p>
          <button
            type="button"
            onClick={onCreateStarterPlan}
            className="px-4 py-2 rounded-lg bg-[#00ff66] hover:bg-[#39ff14] text-black font-semibold cursor-pointer"
          >
            Load Reference Transition Plan
          </button>
        </div>
      ) : (
        <div className="space-y-4 font-mono text-xs">
          {bundleNotice && (
            <div className="px-3 py-2 rounded-lg bg-[#001f0a] border border-[#00ff66]/45 text-[#00ff66] text-[11px]">
              {bundleNotice}
            </div>
          )}
          {/* Plan selector & progress bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#0d3815]">
            <div className="flex items-center gap-2 flex-1 min-w-0">
              <select
                value={selectedPlan.id}
                onChange={(e) => onSelectPlan(e.target.value)}
                className="bg-[#001507] border border-[#0d3815] focus:border-[#00ff66] rounded-md px-2.5 py-1.5 text-xs text-white focus:outline-none max-w-full sm:max-w-md truncate"
              >
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    [{p.status}] {p.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-3 text-[11px] tabular-nums shrink-0">
              <span className="text-[#86efac]">
                {completedCount}/{totalSteps} steps ({progressPct}%)
              </span>
              <span aria-hidden="true" className="text-[#0d3815]">·</span>
              <span
                className={`font-semibold inline-flex items-center gap-1 ${
                  selectedPlan.status === 'COMPLETED'
                    ? 'text-[#00ff66]'
                    : selectedPlan.status === 'ROLLED_BACK'
                      ? 'text-[#fbbf24]'
                      : 'text-white'
                }`}
              >
                {selectedPlan.status !== 'ACTIVE' && <Lock className="w-3 h-3" />}
                {selectedPlan.status}
              </span>
            </div>
          </div>

          {/* Thin progress indicator */}
          <div className="w-full h-1.5 bg-[#001507] rounded-full overflow-hidden">
            <div
              className="h-full bg-[#00ff66] transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          {selectedPlan.status !== 'ACTIVE' && (
            <div className="px-3 py-2 rounded bg-[#010402] border border-[#0d3815] text-[11px] text-[#86efac] flex items-center gap-2">
              <Lock className="w-3.5 h-3.5 text-[#00ff66] shrink-0" />
              This execution plan is finalized ({selectedPlan.status}) and locked for audit integrity.
            </div>
          )}

          {activePlanMode === 'staged_phases' && (
            <div className="space-y-2.5">
              {selectedPlan.steps.map((step, idx) => {
                const isDone = step.status === 'COMPLETED';
                const isVal = step.status === 'VALIDATED';
                return (
                  <div
                    key={step.id}
                    className={`rounded-lg border p-3 flex flex-col sm:flex-row sm:items-start justify-between gap-3 transition-colors ${
                      isDone
                        ? 'bg-[#001a0a] border-[#00ff66]/35'
                        : 'bg-[#001507] border-[#0d3815] hover:border-[#00ff66]/40'
                    }`}
                  >
                    <button
                      type="button"
                      disabled={selectedPlan.status !== 'ACTIVE' || isUpdating}
                      onClick={() => handleToggleStep(step.id)}
                      className="flex items-start gap-3 text-left flex-1 cursor-pointer disabled:cursor-default"
                    >
                      <span className="mt-0.5 shrink-0">
                        {isDone ? (
                          <CheckCircle2 className="w-4 h-4 text-[#00ff66]" />
                        ) : isVal ? (
                          <Clock className="w-4 h-4 text-[#fbbf24]" />
                        ) : (
                          <Circle className="w-4 h-4 text-[#4ade80]/50" />
                        )}
                      </span>
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[#00ff66] font-semibold tabular-nums">
                            {String(idx + 1).padStart(2, '0')}.
                          </span>
                          <span
                            className={`font-semibold ${
                              isDone ? 'text-[#86efac] line-through' : 'text-white'
                            }`}
                          >
                            {step.phase}
                          </span>
                          <span aria-hidden="true" className="text-[#0d3815]">·</span>
                          <span className="text-[11px] text-[#86efac]">{step.module}</span>
                        </div>
                        <p className="text-[#d1fae5] text-[11px] leading-relaxed">
                          {step.description}
                        </p>
                      </div>
                    </button>

                    <div className="flex items-center gap-2 shrink-0 pl-7 sm:pl-0">
                      <span
                        className={`text-[11px] font-semibold ${
                          isDone
                            ? 'text-[#00ff66]'
                            : isVal
                              ? 'text-[#fbbf24]'
                              : 'text-[#86efac]/70'
                        }`}
                      >
                        {step.status}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {activePlanMode === 'rollback_matrix' && (
            <div className="space-y-2.5">
              <div className="text-[#fbbf24] font-semibold flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4" />
                Atomic POSIX Rollback Commands (Reverse Execution Order)
              </div>
              {[...selectedPlan.steps].reverse().map((step, idx) => (
                <div
                  key={step.id}
                  className="bg-[#001507] border border-[#0d3815] rounded-lg p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="text-white font-semibold">
                      Rollback {idx + 1}: {step.phase} ({step.module})
                    </div>
                    <code className="block text-[11px] text-[#00ff66] bg-[#010402] border border-[#0d3815] rounded px-2.5 py-1.5 overflow-x-auto">
                      {step.rollbackCmd}
                    </code>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyCmd(step.id, step.rollbackCmd)}
                    className="px-2.5 py-1.5 rounded border border-[#0d3815] text-[#86efac] hover:text-[#00ff66] inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    {copiedId === step.id ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#00ff66]" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" /> Copy
                      </>
                    )}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </CollapsibleModule>
  );
};
