import React, { useState, useEffect, useRef } from 'react';
import {
  Play,
  X,
  Layers,
  Terminal,
  Sparkles,
  Zap,
  Brain,
  Radio,
  Mic,
  MicOff,
  Link2,
  Check,
} from 'lucide-react';
import { QueryType, MimirQueryInput, ReasoningDepth } from '../types.ts';
import { CollapsibleModule, DropdownViewOption } from './CollapsibleModule.tsx';
import { buildDeepLinkUrl, safeCopyText, triggerHaptic } from '../lib/android.ts';
import { estimateTokens } from '../lib/firebase.ts';

interface QueryConsoleProps {
  onExecute: (input: MimirQueryInput, options?: { stream?: boolean }) => void;
  isLoading: boolean;
  availableDaemons: string[];
  activeVaultCount: number;
  activeVaultTokens: number;
  smartSelectEnabled?: boolean;
  onToggleSmartSelect?: () => void;
  tokenBudget?: number;
  defaultDepth: ReasoningDepth;
  onDefaultDepthChange?: (depth: ReasoningDepth) => void;
  prefillRequest?: {
    nonce: number;
    query_type: QueryType;
    target_modules: string[];
    prompt: string;
    autoRun?: boolean;
  } | null;
}

const PRESET_QUERIES: {
  title: string;
  type: QueryType;
  modules: string[];
  prompt: string;
}[] = [
  {
    title: 'Heimdall IPC Unix Socket Migration',
    type: 'IMPACT_ANALYSIS',
    modules: ['heimdall_ipc', 'odin_core', 'mimir_cache'],
    prompt:
      'Evaluate migrating Heimdall IPC transport from TCP loopback (127.0.0.1) to POSIX Unix Domain Sockets (/data/data/com.termux/files/home/.yggdrasil/ipc/heimdall_ipc.sock). Analyze downstream impact on Odin_Core WAL sync and termux-services runit shutdown traps.',
  },
  {
    title: 'Runit Daemon Lifecycle & Wake-Lock Check',
    type: 'DEPENDENCY_CHECK',
    modules: ['loki_hound', 'lyllyth_hope', 'munin_telemetry'],
    prompt:
      'Verify dependency ordering and signal propagation between Loki_Hound and Lyllyth_Hope when Android initiates Samsung DeX background suspension. Ensure termux-wake-lock persists during cryptographic payload scrubbing.',
  },
  {
    title: 'SQLite WAL 256MB MMAP Optimization',
    type: 'SYSTEM_DIFF',
    modules: ['odin_core', 'freya_sync'],
    prompt:
      'Calculate structural diff for applying PRAGMA mmap_size = 268435456 (256MB) to Odin_Core embedded SQLite instance on Snapdragon 8 Gen 2 (12GB LPDDR5X). Verify no virtual memory collisions with Termux address space limits.',
  },
  {
    title: 'Black Matrix Egress Boundary Lookup',
    type: 'CONTEXT_LOOKUP',
    modules: ['loki_hound', 'lyllyth_hope'],
    prompt:
      'Query active isolation boundaries, credential masking filters, and unmasked environment variable scrubbers enforced before outbound network dispatch.',
  },
];

export const QueryConsole: React.FC<QueryConsoleProps> = ({
  onExecute,
  isLoading,
  availableDaemons,
  activeVaultCount,
  activeVaultTokens,
  smartSelectEnabled = false,
  onToggleSmartSelect,
  tokenBudget = 24000,
  defaultDepth,
  onDefaultDepthChange,
  prefillRequest,
}) => {
  const [consoleMode, setConsoleMode] = useState<'standard' | 'presets' | 'advanced'>('standard');
  const [queryType, setQueryType] = useState<QueryType>('IMPACT_ANALYSIS');
  const [depth, setDepth] = useState<ReasoningDepth>(defaultDepth);
  const [streamEnabled, setStreamEnabled] = useState<boolean>(true);
  const [selectedModules, setSelectedModules] = useState<string[]>([
    'heimdall_ipc',
    'odin_core',
  ]);
  const [customModuleInput, setCustomModuleInput] = useState('');
  const [prompt, setPrompt] = useState(
    'Evaluate migrating Heimdall IPC transport from TCP loopback (127.0.0.1) to POSIX Unix Domain Sockets (/data/data/com.termux/files/home/.yggdrasil/ipc/heimdall_ipc.sock). Analyze downstream impact on Odin_Core WAL sync and termux-services runit shutdown traps.',
  );
  const [customContext, setCustomContext] = useState('');
  const [showAdvancedContext, setShowAdvancedContext] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {}
    };
  }, []);

  useEffect(() => {
    setDepth(defaultDepth);
  }, [defaultDepth]);

  useEffect(() => {
    if (!prefillRequest) return;
    setQueryType(prefillRequest.query_type);
    setSelectedModules(prefillRequest.target_modules);
    setPrompt(prefillRequest.prompt);
    setConsoleMode('standard');
    if (prefillRequest.autoRun) {
      onExecute(
        {
          query_type: prefillRequest.query_type,
          target_modules: prefillRequest.target_modules,
          prompt: prefillRequest.prompt,
          custom_context: customContext.trim() || undefined,
          depth,
        },
        { stream: streamEnabled },
      );
    }
  }, [prefillRequest?.nonce]);

  const viewOptions: DropdownViewOption[] = [
    { id: 'standard', label: 'Query Dispatcher', description: 'Core JSON schema query constructor' },
    { id: 'presets', label: 'Scenario Templates', description: 'Pre-engineered benchmark queries' },
    { id: 'advanced', label: 'Ad-Hoc Context Injection', description: 'One-off logs or script snippets' },
  ];

  const handleToggleModule = (mod: string) => {
    if (selectedModules.includes(mod)) {
      setSelectedModules(selectedModules.filter((m) => m !== mod));
    } else {
      setSelectedModules([...selectedModules, mod]);
    }
  };

  const handleAddCustomModule = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = customModuleInput.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
    if (clean && !selectedModules.includes(clean)) {
      setSelectedModules([...selectedModules, clean]);
      setCustomModuleInput('');
    }
  };

  const handleRemoveModule = (mod: string) => {
    setSelectedModules(selectedModules.filter((m) => m !== mod));
  };

  const handleApplyPreset = (preset: (typeof PRESET_QUERIES)[0]) => {
    setQueryType(preset.type);
    setSelectedModules(preset.modules);
    setPrompt(preset.prompt);
    setConsoleMode('standard');
  };

  const handleDepthSwitch = (nextDepth: ReasoningDepth) => {
    setDepth(nextDepth);
    onDefaultDepthChange?.(nextDepth);
  };

  const handleToggleVoice = () => {
    const SpeechCtor =
      typeof window !== 'undefined'
        ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
        : null;
    if (!SpeechCtor) {
      setVoiceNotice('Voice input is not supported in this browser.');
      setTimeout(() => setVoiceNotice(null), 3000);
      return;
    }
    if (isListening && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {}
      setIsListening(false);
      return;
    }
    try {
      const rec = new SpeechCtor();
      rec.continuous = false;
      rec.interimResults = false;
      rec.lang = 'en-US';
      rec.onresult = (event: any) => {
        const transcript = event?.results?.[0]?.[0]?.transcript || '';
        if (transcript) {
          setPrompt((prev) => (prev.trim() ? `${prev.trim()} ${transcript}` : transcript));
          triggerHaptic(12);
        }
      };
      rec.onerror = () => {
        setIsListening(false);
        setVoiceNotice('Microphone permission denied or unavailable.');
        setTimeout(() => setVoiceNotice(null), 3000);
      };
      rec.onend = () => setIsListening(false);
      recognitionRef.current = rec;
      setIsListening(true);
      triggerHaptic(10);
      rec.start();
    } catch {
      setIsListening(false);
    }
  };

  const handleCopyDeepLink = async () => {
    const link = buildDeepLinkUrl({
      workspace: 'console',
      query_type: queryType,
      modules: selectedModules,
      prompt: prompt.trim(),
      autoRun: false,
    });
    const ok = await safeCopyText(link);
    if (ok) {
      triggerHaptic(10);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    }
  };

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!prompt.trim() || isLoading) return;
    triggerHaptic(15);
    onExecute(
      {
        query_type: queryType,
        target_modules: selectedModules,
        prompt: prompt.trim(),
        custom_context: customContext.trim() || undefined,
        depth,
      },
      { stream: streamEnabled },
    );
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      handleSubmit();
    }
  };

  return (
    <CollapsibleModule
      id="query-console-module"
      title="Architectural Query & Diff Console"
      subtitle="Strict JSON schema evaluator with reasoning depth and live SSE streaming"
      moduleName="QueryConsole"
      category="Terminal"
      icon={<Terminal className="w-4 h-4" />}
      viewOptions={viewOptions}
      activeViewId={consoleMode}
      onViewChange={(val) => setConsoleMode(val as any)}
    >
      {/* Preset View Tab */}
      {consoleMode === 'presets' && (
        <div className="space-y-3 mb-4">
          <div className="text-xs font-mono text-[#86efac] flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-[#fbbf24]" />
            Yggdrasil Architectural Scenarios
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {PRESET_QUERIES.map((preset, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => handleApplyPreset(preset)}
                className="text-left p-3 rounded-lg bg-[#001507] border border-[#0d3815] hover:border-[#00ff66]/50 hover:bg-[#001f0a] transition-all text-xs font-mono group cursor-pointer"
              >
                <div className="text-[#00ff66] font-semibold truncate group-hover:text-[#39ff14]">
                  {preset.title}
                </div>
                <div className="text-[11px] text-[#4ade80]/70 mt-1 flex items-center justify-between">
                  <span>{preset.type}</span>
                  <span className="text-white">Load →</span>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Standard Form */}
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Reasoning Depth & Streaming Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#0d3815]">
          <div className="flex items-center gap-1 p-1 bg-[#010402] border border-[#0d3815] rounded-lg">
            <button
              type="button"
              onClick={() => handleDepthSwitch('fast')}
              className={`px-3 py-1.5 text-xs font-mono rounded-md inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                depth === 'fast'
                  ? 'bg-[#001f0a] text-[#00ff66] font-semibold border border-[#00ff66]/40'
                  : 'text-[#86efac] hover:text-white'
              }`}
            >
              <Zap className="w-3.5 h-3.5" />
              Fast Lookup
            </button>
            <button
              type="button"
              onClick={() => handleDepthSwitch('deep')}
              className={`px-3 py-1.5 text-xs font-mono rounded-md inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                depth === 'deep'
                  ? 'bg-[#1c1400] text-[#fbbf24] font-semibold border border-[#fbbf24]/50'
                  : 'text-[#86efac] hover:text-white'
              }`}
            >
              <Brain className="w-3.5 h-3.5" />
              Deep Audit
            </button>
          </div>

          <div className="flex items-center gap-3 text-xs font-mono">
            <button
              type="button"
              onClick={() => setStreamEnabled((v) => !v)}
              className={`px-2.5 py-1.5 rounded-md border inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                streamEnabled
                  ? 'bg-[#001507] border-[#00ff66]/40 text-[#00ff66]'
                  : 'bg-[#010402] border-[#0d3815] text-[#86efac]'
              }`}
            >
              <Radio className="w-3.5 h-3.5" />
              {streamEnabled ? 'SSE Stream: On' : 'SSE Stream: Off'}
            </button>
          </div>
        </div>

        {/* Query Type Selector */}
        <div>
          <label className="block text-xs font-mono text-white mb-1.5 font-semibold">
            Query Type
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {(
              ['CONTEXT_LOOKUP', 'DEPENDENCY_CHECK', 'SYSTEM_DIFF', 'IMPACT_ANALYSIS'] as QueryType[]
            ).map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => setQueryType(type)}
                className={`px-3 py-2 text-xs font-mono rounded-lg border transition-all text-center cursor-pointer whitespace-nowrap truncate ${
                  queryType === type
                    ? 'bg-[#001f0a] border-[#00ff66] text-[#00ff66] font-semibold'
                    : 'bg-[#010402] border-[#0d3815] text-[#86efac] hover:border-[#00ff66]/40 hover:text-white'
                }`}
              >
                {type}
              </button>
            ))}
          </div>
        </div>

        {/* Target Modules */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-xs font-mono text-white font-semibold">
              Target Daemons &amp; Modules
            </label>
            <span className="text-[11px] font-mono text-[#4ade80]/70 tabular-nums">
              {selectedModules.length} selected
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5 mb-2.5">
            {availableDaemons.map((daemon) => {
              const isSelected = selectedModules.includes(daemon);
              return (
                <button
                  key={daemon}
                  type="button"
                  onClick={() => handleToggleModule(daemon)}
                  className={`px-2.5 py-1 text-xs font-mono rounded border transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[#00220d] border-[#00ff66] text-[#00ff66] font-medium'
                      : 'bg-[#010402] border-[#0d3815] text-[#4ade80]/70 hover:text-[#86efac] hover:border-[#00ff66]/30'
                  }`}
                >
                  {daemon}
                </button>
              );
            })}
          </div>

          {/* Selected Badges with delete */}
          <div className="flex flex-wrap items-center gap-1.5 p-2 bg-[#001507] border border-[#0d3815] rounded-lg min-h-[40px]">
            {selectedModules.length === 0 ? (
              <span className="text-xs font-mono text-[#4ade80]/50 italic px-2">
                System-wide scope
              </span>
            ) : (
              selectedModules.map((mod) => (
                <span
                  key={mod}
                  className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-[#001f0a] border border-[#00ff66]/40 text-xs font-mono text-[#00ff66]"
                >
                  {mod}
                  <button
                    type="button"
                    onClick={() => handleRemoveModule(mod)}
                    className="text-[#4ade80]/70 hover:text-[#ff3333] transition-colors cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))
            )}

            <div className="inline-flex items-center ml-auto">
              <input
                type="text"
                value={customModuleInput}
                onChange={(e) => setCustomModuleInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddCustomModule(e);
                  }
                }}
                placeholder="+ Add custom module"
                className="bg-transparent text-xs font-mono text-[#86efac] placeholder-[#4ade80]/40 px-2 py-0.5 outline-none border-b border-[#0d3815] focus:border-[#00ff66] w-36"
              />
            </div>
          </div>
        </div>

        {/* Prompt Input */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
            <label className="text-xs font-medium text-white">
              Architectural Inquiry Prompt
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleToggleVoice}
                className={`min-h-[34px] px-2.5 py-1 rounded-md border text-[11px] font-mono inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  isListening
                    ? 'bg-[#260000] border-[#ef4444] text-[#fca5a5]'
                    : 'bg-[#010402] border-[#0d3815] text-[#86efac] hover:text-[#00ff66] hover:border-[#00ff66]/40'
                }`}
                aria-label={isListening ? 'Stop voice dictation' : 'Dictate prompt by voice'}
              >
                {isListening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                {isListening ? 'Listening...' : 'Voice'}
              </button>
              <span className="text-[11px] font-mono text-[#4ade80]/70 hidden sm:inline">
                Ctrl+Enter
              </span>
            </div>
          </div>
          {voiceNotice && (
            <div className="mb-1.5 text-[11px] font-mono text-[#fbbf24]">{voiceNotice}</div>
          )}
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={handleKeyDown}
            rows={4}
            placeholder="Specify detailed operational, structural, or refactoring query..."
            className="w-full rounded-lg bg-[#001507] border border-[#0d3815] focus:border-[#00ff66] p-3 text-xs font-mono text-white placeholder-[#4ade80]/40 focus:outline-none focus:ring-1 focus:ring-[#00ff66]/40 leading-relaxed resize-y"
          />
        </div>

        {/* Ad-hoc Context Injection */}
        {(consoleMode === 'advanced' || showAdvancedContext) && (
          <div className="bg-[#001507] border border-[#0d3815] p-3 rounded-lg space-y-2">
            <div className="text-xs font-mono text-[#00ff66] font-semibold">
              Ad-Hoc Telemetry or Script Context
            </div>
            <textarea
              value={customContext}
              onChange={(e) => setCustomContext(e.target.value)}
              rows={3}
              placeholder="Paste one-off telemetry log, systemd unit, or runit script..."
              className="w-full rounded-lg bg-[#010402] border border-[#0d3815] focus:border-[#00ff66] p-2.5 text-xs font-mono text-[#86efac] placeholder-[#4ade80]/40 focus:outline-none leading-relaxed"
            />
          </div>
        )}

        {consoleMode !== 'advanced' && !showAdvancedContext && (
          <div>
            <button
              type="button"
              onClick={() => setShowAdvancedContext(true)}
              className="text-xs font-mono text-[#4ade80] hover:text-[#00ff66] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Layers className="w-3.5 h-3.5 text-[#00ff66]" />
              Attach one-off snippet
            </button>
          </div>
        )}

        {/* Footer Actions */}
        <div className="space-y-2.5 pt-3 border-t border-[#0d3815]">
          {onToggleSmartSelect && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
              <button
                type="button"
                onClick={onToggleSmartSelect}
                className={`min-h-[30px] px-2.5 rounded border inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  smartSelectEnabled
                    ? 'bg-[#001a09] border-[#00ff66]/50 text-[#00ff66]'
                    : 'bg-[#010402] border-[#0d3815] text-[#86efac]/75 hover:text-white'
                }`}
              >
                <Sparkles className="w-3 h-3" />
                Smart Context: {smartSelectEnabled ? 'On (top 4)' : 'All active'}
              </button>
              <div className="flex items-center gap-2 flex-1 min-w-[140px] max-w-[260px]">
                <div className="flex-1 h-1.5 rounded-full bg-[#001507] overflow-hidden">
                  <div
                    className={`h-full transition-all ${
                      activeVaultTokens > tokenBudget ? 'bg-[#fbbf24]' : 'bg-[#00ff66]'
                    }`}
                    style={{
                      width: `${Math.min(100, Math.round(((activeVaultTokens + estimateTokens(prompt + customContext)) / Math.max(1, tokenBudget)) * 100))}%`,
                    }}
                  />
                </div>
                <span className="text-[#86efac]/80 tabular-nums shrink-0">
                  {Math.round((activeVaultTokens / Math.max(1, tokenBudget)) * 100)}% budget
                </span>
              </div>
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-[11px] font-mono text-[#86efac] flex flex-wrap items-center gap-2 tabular-nums">
            <span>{depth === 'deep' ? 'Model: gemini-helium' : 'Model: gemini-3.5-flash-lite'}</span>
            <span aria-hidden="true">·</span>
            <span>~{estimateTokens(prompt + customContext).toLocaleString()} prompt tk</span>
            <span aria-hidden="true">·</span>
            <span>
              Vault: {activeVaultCount} packs ({activeVaultTokens.toLocaleString()} tk)
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyDeepLink}
              disabled={!prompt.trim()}
              className="min-h-[42px] px-3 py-2 text-xs font-mono rounded-lg border border-[#0d3815] text-[#86efac] hover:bg-[#001507] hover:text-white inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
              title="Copy Android / Tasker deep link for this query"
            >
              {copiedLink ? <Check className="w-3.5 h-3.5 text-[#00ff66]" /> : <Link2 className="w-3.5 h-3.5" />}
              {copiedLink ? 'Link Copied' : 'Deep Link'}
            </button>
            <button
              type="button"
              onClick={() => {
                setPrompt('');
                setSelectedModules([]);
              }}
              disabled={isLoading}
              className="min-h-[42px] px-3 py-2 text-xs font-mono rounded-lg border border-[#0d3815] text-[#86efac] hover:bg-[#001507] hover:text-white transition-colors cursor-pointer"
            >
              Reset
            </button>
            <button
              type="submit"
              disabled={isLoading || !prompt.trim()}
              className="min-h-[42px] flex-1 sm:flex-none justify-center px-4 py-2 text-xs font-mono font-semibold rounded-lg bg-[#00ff66] hover:bg-[#39ff14] text-black inline-flex items-center gap-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
            >
              <Play className={`w-3.5 h-3.5 fill-current ${isLoading ? 'animate-spin' : ''}`} />
              {isLoading ? 'Analyzing...' : 'Run Query'}
            </button>
          </div>
          </div>
        </div>
      </form>
    </CollapsibleModule>
  );
};
