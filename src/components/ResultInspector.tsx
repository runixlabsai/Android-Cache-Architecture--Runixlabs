import React, { useState } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  HelpCircle,
  Copy,
  Check,
  Cpu,
  ShieldCheck,
  Terminal,
  GitBranch,
  Send,
  MessageSquare,
  Download,
} from 'lucide-react';
import { FollowUpTurn, MimirResponseOutput, ReasoningDepth } from '../types.ts';
import { CollapsibleModule, DropdownViewOption } from './CollapsibleModule.tsx';
import { safeCopyText, triggerHaptic } from '../lib/android.ts';

function renderInlineCode(text: string): React.ReactNode {
  const parts = text.split(/(`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded bg-[#010402] border border-[#0d3815] text-[#00ff66] font-mono text-[11px]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    const boldParts = part.split(/(\*\*[^*]+\*\*)/g);
    return boldParts.map((bp, bIdx) => {
      if (bp.startsWith('**') && bp.endsWith('**') && bp.length >= 4) {
        return (
          <strong key={`${idx}-${bIdx}`} className="text-white font-semibold">
            {bp.slice(2, -2)}
          </strong>
        );
      }
      return <React.Fragment key={`${idx}-${bIdx}`}>{bp}</React.Fragment>;
    });
  });
}

const SafeMarkdownBlock: React.FC<{ content: string }> = ({ content }) => {
  const [copiedBlock, setCopiedBlock] = useState<number | null>(null);
  const segments = content.split(/(```[\s\S]*?```)/g);

  return (
    <div className="space-y-2.5 text-xs leading-relaxed">
      {segments.map((seg, sIdx) => {
        if (seg.startsWith('```') && seg.endsWith('```')) {
          const inner = seg.slice(3, -3);
          const firstNewline = inner.indexOf('\n');
          const lang = firstNewline >= 0 ? inner.slice(0, firstNewline).trim() : 'sh';
          const code = firstNewline >= 0 ? inner.slice(firstNewline + 1) : inner;
          return (
            <div
              key={sIdx}
              className="rounded-lg bg-[#010402] border border-[#0d3815] overflow-hidden"
            >
              <div className="flex items-center justify-between px-3 py-1.5 border-b border-[#0d3815] bg-[#020703] text-[11px] font-mono">
                <span className="text-[#4ade80]/80">{lang || 'code'}</span>
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await safeCopyText(code.trimEnd());
                    if (ok) {
                      setCopiedBlock(sIdx);
                      setTimeout(() => setCopiedBlock(null), 1800);
                    }
                  }}
                  className="text-[#86efac] hover:text-[#00ff66] inline-flex items-center gap-1 cursor-pointer"
                >
                  {copiedBlock === sIdx ? (
                    <Check className="w-3 h-3 text-[#00ff66]" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  {copiedBlock === sIdx ? 'Copied' : 'Copy'}
                </button>
              </div>
              <pre className="p-3 overflow-x-auto text-[11px] font-mono text-[#a7f3d0] whitespace-pre leading-relaxed">
                {code.trimEnd()}
              </pre>
            </div>
          );
        }

        const lines = seg.split('\n');
        return (
          <div key={sIdx} className="space-y-1">
            {lines.map((line, lIdx) => {
              const trimmed = line.trim();
              if (!trimmed) return <div key={lIdx} className="h-1" />;
              if (trimmed.startsWith('### ')) {
                return (
                  <h4 key={lIdx} className="text-xs font-semibold text-white pt-1">
                    {renderInlineCode(trimmed.slice(4))}
                  </h4>
                );
              }
              if (trimmed.startsWith('## ')) {
                return (
                  <h3 key={lIdx} className="text-sm font-semibold text-[#00ff66] pt-1.5">
                    {renderInlineCode(trimmed.slice(3))}
                  </h3>
                );
              }
              if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
                return (
                  <div key={lIdx} className="flex items-start gap-2 pl-1 text-[#d1fae5]">
                    <span className="text-[#00ff66] shrink-0">•</span>
                    <span className="min-w-0 break-words">{renderInlineCode(trimmed.slice(2))}</span>
                  </div>
                );
              }
              return (
                <p key={lIdx} className="text-[#d1fae5] break-words">
                  {renderInlineCode(line)}
                </p>
              );
            })}
          </div>
        );
      })}
    </div>
  );
};

interface ResultInspectorProps {
  result: MimirResponseOutput | null;
  isLoading: boolean;
  streamingText?: string;
  streamingEngine?: string;
  followUpTurns: FollowUpTurn[];
  isFollowUpStreaming: boolean;
  streamingFollowUpText: string;
  onSendFollowUp: (question: string) => void;
  onPromoteToPlan: (result: MimirResponseOutput) => void;
  depth: ReasoningDepth;
}

const QUICK_FOLLOWUPS = [
  'Generate the exact Termux runit run and finish scripts for step 1.',
  'Provide the idempotent SQLite WAL migration SQL for these modules.',
  'List rollback commands if this change fails mid-deployment.',
];

export const ResultInspector: React.FC<ResultInspectorProps> = ({
  result,
  isLoading,
  streamingText,
  streamingEngine,
  followUpTurns,
  isFollowUpStreaming,
  streamingFollowUpText,
  onSendFollowUp,
  onPromoteToPlan,
  depth,
}) => {
  const [activeInspectorView, setActiveInspectorView] = useState<
    'structured' | 'remediations' | 'raw_json' | 'followup'
  >('structured');
  const [copiedRaw, setCopiedRaw] = useState(false);
  const [copiedActionIndex, setCopiedActionIndex] = useState<number | null>(null);
  const [followUpInput, setFollowUpInput] = useState('');
  const [promotedToast, setPromotedToast] = useState(false);

  const viewOptions: DropdownViewOption[] = [
    { id: 'structured', label: 'Structured Analysis', description: 'Impact, conflicts, and actions' },
    { id: 'followup', label: `Follow-Up Thread (${followUpTurns.length})`, description: 'Interactive multi-turn drill-down' },
    { id: 'remediations', label: 'Actionable Remediations', description: 'Step-by-step commands' },
    { id: 'raw_json', label: 'Strict Schema JSON', description: 'Exact API JSON payload' },
  ];

  const handleCopyRaw = async () => {
    if (!result) return;
    const ok = await safeCopyText(JSON.stringify(result, null, 2));
    if (ok) {
      triggerHaptic(10);
      setCopiedRaw(true);
      setTimeout(() => setCopiedRaw(false), 2000);
    }
  };

  const handleExportMarkdown = () => {
    if (!result) return;
    const lines = [
      `# Mímir_Cache Architectural Report`,
      `- **Status**: ${result.context_status}`,
      `- **Modules**: ${(result.target_modules || []).join(', ') || 'System-wide'}`,
      result.execution_meta?.engine ? `- **Engine**: ${result.execution_meta.engine}` : '',
      result.execution_meta?.idempotency_key
        ? `- **Idempotency Key**: \`${result.execution_meta.idempotency_key}\``
        : '',
      '',
      '## Architectural Impact',
      result.architectural_impact,
      '',
      '## Dependency Conflicts',
      ...(result.dependency_conflicts || []).map((c) => `- ${c}`),
      '',
      '## Recommended Remediations',
      ...(result.recommended_actions || []).map((a, i) => `${i + 1}. ${a}`),
    ];
    if (followUpTurns.length > 0) {
      lines.push('', '## Follow-Up Thread');
      followUpTurns.forEach((t) => {
        lines.push(`### ${t.role === 'user' ? 'Engineer' : 'Mímir_Cache'}`, t.content, '');
      });
    }
    const blob = new Blob([lines.filter((l) => l !== undefined).join('\n')], {
      type: 'text/markdown;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mimir-report-${Date.now()}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleCopyAction = async (actionText: string, index: number) => {
    const ok = await safeCopyText(actionText);
    if (ok) {
      triggerHaptic(8);
      setCopiedActionIndex(index);
      setTimeout(() => setCopiedActionIndex(null), 2000);
    }
  };

  const handlePromote = () => {
    if (!result) return;
    triggerHaptic(15);
    onPromoteToPlan(result);
    setPromotedToast(true);
    setTimeout(() => setPromotedToast(false), 2500);
  };

  const handleFollowUpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!followUpInput.trim() || isFollowUpStreaming) return;
    onSendFollowUp(followUpInput.trim());
    setFollowUpInput('');
    setActiveInspectorView('followup');
  };

  if (isLoading) {
    return (
      <div className="bg-[#020502] border border-[#0d3815] rounded-lg p-6 flex flex-col justify-between min-h-[340px] space-y-4 font-mono">
        <div className="flex items-center justify-between border-b border-[#0d3815] pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-4 h-4 rounded-full border-2 border-[#00ff66]/30 border-t-[#00ff66] animate-spin" />
            <span className="text-xs font-semibold text-white">
              Streaming Architectural Evaluation
            </span>
          </div>
          <span className="text-[11px] text-[#86efac]">
            {streamingEngine || (depth === 'deep' ? 'gemini-helium' : 'gemini-3.5-flash-lite')}
          </span>
        </div>

        {streamingText ? (
          <div className="flex-1 bg-[#001507] border border-[#0d3815] rounded-lg p-3.5 overflow-auto max-h-[360px]">
            <pre className="text-xs text-[#00ff66] whitespace-pre-wrap break-words leading-relaxed">
              {streamingText}
              <span className="inline-block w-2 h-3.5 bg-[#00ff66] ml-0.5 align-middle animate-pulse" />
            </pre>
          </div>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-center py-8 space-y-2">
            <div className="text-xs text-white font-semibold">
              Evaluating context memory and dependency boundaries...
            </div>
            <div className="text-[11px] text-[#86efac] max-w-md">
              Enforcing strict JSON output schema across White, Grey, and Black matrix isolation rules.
            </div>
          </div>
        )}
      </div>
    );
  }

  if (!result) {
    return (
      <div className="bg-[#020502] border border-[#0d3815] rounded-lg p-8 text-center flex flex-col items-center justify-center min-h-[300px]">
        <Terminal className="w-9 h-9 text-[#4ade80]/40 mb-3" />
        <div className="text-sm font-mono text-white font-semibold mb-1">
          Awaiting Architectural Query
        </div>
        <div className="text-xs font-mono text-[#4ade80]/70 max-w-sm">
          Run a query from the console or click any daemon in the Dependency DAG to evaluate downstream impact.
        </div>
      </div>
    );
  }

  const getStatusLabel = (status: string) => {
    switch (status) {
      case 'VALIDATED':
        return (
          <span className="inline-flex items-center gap-1.5 text-[#00ff66] text-xs font-mono font-semibold">
            <CheckCircle2 className="w-3.5 h-3.5" />
            Validated
          </span>
        );
      case 'STALE':
        return (
          <span className="inline-flex items-center gap-1.5 text-[#fbbf24] text-xs font-mono font-semibold">
            <AlertTriangle className="w-3.5 h-3.5" />
            Stale Context
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 text-[#ff3333] text-xs font-mono font-semibold">
            <HelpCircle className="w-3.5 h-3.5" />
            Ambiguous
          </span>
        );
    }
  };

  return (
    <CollapsibleModule
      id="result-inspector-module"
      title="Result Inspector & Follow-Up Thread"
      subtitle="Schema-validated impact assessment, plan promotion, and multi-turn drill-down"
      moduleName="ResultInspector"
      category="Audit"
      icon={<ShieldCheck className="w-4 h-4" />}
      viewOptions={viewOptions}
      activeViewId={activeInspectorView}
      onViewChange={(val) => setActiveInspectorView(val as any)}
      headerAction={
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handlePromote}
            className="min-h-[36px] px-2.5 py-1 text-xs font-mono font-semibold rounded-md bg-[#001f0a] border border-[#00ff66] text-[#00ff66] hover:bg-[#00ff66] hover:text-black inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <GitBranch className="w-3.5 h-3.5" />
            {promotedToast ? 'Promoted!' : 'Promote'}
          </button>
          <button
            type="button"
            onClick={handleExportMarkdown}
            className="min-h-[36px] px-2.5 py-1 text-xs font-mono rounded-md bg-[#001507] border border-[#0d3815] text-[#86efac] hover:text-[#00ff66] hover:border-[#00ff66]/40 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            title="Download Markdown report"
          >
            <Download className="w-3.5 h-3.5" />
            .md
          </button>
          <button
            type="button"
            onClick={handleCopyRaw}
            className="min-h-[36px] px-2.5 py-1 text-xs font-mono rounded-md bg-[#001507] border border-[#0d3815] text-[#86efac] hover:text-[#00ff66] hover:border-[#00ff66]/40 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            {copiedRaw ? <Check className="w-3.5 h-3.5 text-[#00ff66]" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedRaw ? 'Copied' : 'JSON'}
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Clean metadata bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#0d3815] text-xs font-mono">
          <div className="flex flex-wrap items-center gap-2.5">
            {getStatusLabel(result.context_status)}
            <span aria-hidden="true" className="text-[#0d3815]">·</span>
            <span className="text-[#86efac]">
              {result.target_modules?.join(', ') || 'System-wide'}
            </span>
          </div>

          {result.execution_meta && (
            <div className="text-[11px] text-[#86efac] flex flex-wrap items-center gap-2 tabular-nums">
              {result.execution_meta.cache_hit && (
                <>
                  <span className="text-[#00ff66] font-semibold">Cache Hit</span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <span>{result.execution_meta.latency_ms}ms</span>
              <span aria-hidden="true">·</span>
              <span>{result.execution_meta.engine}</span>
              {result.execution_meta.idempotency_key && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#4ade80]/75">{result.execution_meta.idempotency_key}</span>
                </>
              )}
              {typeof result.execution_meta.vault_tokens_injected === 'number' &&
                result.execution_meta.vault_tokens_injected > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#00ff66]">
                      +{result.execution_meta.vault_tokens_injected.toLocaleString()} vault tk
                    </span>
                  </>
                )}
            </div>
          )}
        </div>

        {/* View 1: Raw JSON Mode */}
        {activeInspectorView === 'raw_json' && (
          <div className="bg-[#001507] rounded-lg p-4 border border-[#0d3815] font-mono text-xs overflow-x-auto max-h-[480px]">
            <pre className="text-[#00ff66]">{JSON.stringify(result, null, 2)}</pre>
          </div>
        )}

        {/* View 2: Remediation Only Mode */}
        {activeInspectorView === 'remediations' && (
          <div className="space-y-2">
            <div className="text-xs font-mono text-white font-semibold mb-2 flex items-center justify-between">
              <span>Operational Remediations</span>
              <span className="text-[11px] text-[#4ade80]/70 tabular-nums">
                {result.recommended_actions?.length || 0} steps
              </span>
            </div>
            {result.recommended_actions?.map((action, idx) => (
              <div
                key={idx}
                className="bg-[#001507] border border-[#0d3815] rounded-md p-3 text-xs font-mono text-white flex items-start justify-between gap-3"
              >
                <div className="flex items-start gap-2.5 leading-relaxed">
                  <span className="text-[#00ff66] font-semibold tabular-nums shrink-0">
                    {String(idx + 1).padStart(2, '0')}.
                  </span>
                  <span className="text-[#d1fae5]">{action}</span>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopyAction(action, idx)}
                  className="text-[#86efac] hover:text-[#00ff66] px-2 py-1 rounded bg-[#020502] border border-[#0d3815] text-[11px] shrink-0 transition-colors cursor-pointer"
                >
                  {copiedActionIndex === idx ? 'Copied' : 'Copy'}
                </button>
              </div>
            ))}
          </div>
        )}

        {/* View 3: Multi-Turn Follow-Up Thread */}
        {activeInspectorView === 'followup' && (
          <div className="space-y-3 font-mono text-xs">
            <div className="space-y-2.5 max-h-[360px] overflow-y-auto pr-1">
              {followUpTurns.length === 0 && !isFollowUpStreaming && (
                <div className="bg-[#001507] border border-[#0d3815] rounded-lg p-4 space-y-3">
                  <div className="text-white font-semibold flex items-center gap-2">
                    <MessageSquare className="w-4 h-4 text-[#00ff66]" />
                    Continue investigating this evaluation
                  </div>
                  <p className="text-[#86efac] text-[11px] leading-relaxed">
                    Ask Mímir to generate exact runit scripts, SQLite migration blocks, or rollback commands grounded in this result and your active Context Vault packs.
                  </p>
                  <div className="flex flex-col gap-1.5">
                    {QUICK_FOLLOWUPS.map((q, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => onSendFollowUp(q)}
                        className="text-left px-3 py-2 rounded bg-[#010402] border border-[#0d3815] hover:border-[#00ff66]/50 text-[#d1fae5] hover:text-[#00ff66] transition-colors cursor-pointer"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {followUpTurns.map((turn) => (
                <div
                  key={turn.id}
                  className={`rounded-lg p-3 border ${
                    turn.role === 'user'
                      ? 'bg-[#010402] border-[#0d3815] text-white'
                      : 'bg-[#001507] border-[#00ff66]/30 text-[#d1fae5]'
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px] text-[#86efac] mb-1.5">
                    <span className="font-semibold text-white">
                      {turn.role === 'user' ? 'Engineer' : 'Mímir_Cache'}
                    </span>
                    <span className="tabular-nums">
                      {turn.engine ? `${turn.engine} · ` : ''}
                      {new Date(turn.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                  {turn.role === 'assistant' ? (
                    <SafeMarkdownBlock content={turn.content} />
                  ) : (
                    <p className="whitespace-pre-wrap break-words text-xs leading-relaxed">
                      {turn.content}
                    </p>
                  )}
                </div>
              ))}

              {isFollowUpStreaming && (
                <div className="rounded-lg p-3 border border-[#00ff66]/40 bg-[#001507] text-[#d1fae5]">
                  <div className="text-[11px] text-[#00ff66] font-semibold mb-1.5">
                    Mímir_Cache (streaming...)
                  </div>
                  <SafeMarkdownBlock content={streamingFollowUpText || 'Thinking...'} />
                </div>
              )}
            </div>
          </div>
        )}

        {/* View 4: Structured Full View */}
        {activeInspectorView === 'structured' && (
          <div className="space-y-4">
            {/* Architectural Impact */}
            <div className="bg-[#001507] border border-[#0d3815] rounded-lg p-3.5 space-y-1.5">
              <div className="text-xs font-mono text-white font-semibold flex items-center gap-1.5">
                <Cpu className="w-3.5 h-3.5 text-[#00ff66]" />
                Architectural Impact
              </div>
              <p className="text-xs font-mono text-[#d1fae5] leading-relaxed">
                {result.architectural_impact}
              </p>
            </div>

            {/* Dependency Conflicts */}
            <div className="bg-[#001507] border border-[#0d3815] rounded-lg p-3.5 space-y-2">
              <div className="text-xs font-mono text-white font-semibold flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-[#fbbf24]" />
                Dependency Conflicts
              </div>
              <ul className="space-y-1.5">
                {result.dependency_conflicts?.map((conflict, idx) => {
                  const isNone = conflict.toLowerCase().includes('none');
                  return (
                    <li
                      key={idx}
                      className={`text-xs font-mono p-2 rounded border flex items-start gap-2 ${
                        isNone
                          ? 'bg-[#001f0a] border-[#00ff66]/30 text-[#86efac]'
                          : 'bg-[#261f00] border-[#fbbf24]/40 text-[#fde68a]'
                      }`}
                    >
                      <span className="font-bold">•</span>
                      <span className="leading-relaxed">{conflict}</span>
                    </li>
                  );
                })}
              </ul>
            </div>

            {/* Recommended Actions */}
            <div className="bg-[#001507] border border-[#0d3815] rounded-lg p-3.5 space-y-2">
              <div className="text-xs font-mono text-white font-semibold flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#00ff66]" />
                  Recommended Remediations
                </span>
                <span className="text-[11px] text-[#4ade80]/70 tabular-nums">
                  {result.recommended_actions?.length || 0} steps
                </span>
              </div>
              <ol className="space-y-2">
                {result.recommended_actions?.map((action, idx) => (
                  <li
                    key={idx}
                    className="bg-[#010402] border border-[#0d3815] rounded-md p-2.5 text-xs font-mono text-[#d1fae5] flex items-start justify-between gap-3"
                  >
                    <div className="flex items-start gap-2 leading-relaxed">
                      <span className="text-[#00ff66] font-semibold tabular-nums shrink-0">
                        {String(idx + 1).padStart(2, '0')}.
                      </span>
                      <span>{action}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopyAction(action, idx)}
                      className="text-[#86efac] hover:text-[#00ff66] px-2 py-0.5 rounded border border-[#0d3815] text-[11px] shrink-0 transition-colors cursor-pointer"
                    >
                      {copiedActionIndex === idx ? 'Copied' : 'Copy'}
                    </button>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        )}

        {/* Always-accessible inline Follow-Up Input Bar */}
        <form
          onSubmit={handleFollowUpSubmit}
          className="pt-3 border-t border-[#0d3815] flex items-center gap-2"
        >
          <input
            type="text"
            value={followUpInput}
            onChange={(e) => setFollowUpInput(e.target.value)}
            placeholder="Ask a follow-up (e.g. 'Generate runit finish script for step 2')..."
            disabled={isFollowUpStreaming}
            className="flex-1 rounded-lg bg-[#001507] border border-[#0d3815] focus:border-[#00ff66] px-3 py-2 text-xs font-mono text-white placeholder-[#4ade80]/40 focus:outline-none"
          />
          <button
            type="submit"
            disabled={isFollowUpStreaming || !followUpInput.trim()}
            className="px-3.5 py-2 text-xs font-mono font-semibold rounded-lg bg-[#00ff66] hover:bg-[#39ff14] text-black inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <Send className="w-3.5 h-3.5" />
            {isFollowUpStreaming ? 'Streaming...' : 'Follow Up'}
          </button>
        </form>
      </div>
    </CollapsibleModule>
  );
};
