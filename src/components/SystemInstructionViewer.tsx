import React, { useState, useEffect } from 'react';
import { FileText, Copy, Check, ShieldCheck, Terminal, RotateCcw, Save } from 'lucide-react';
import { CollapsibleModule, DropdownViewOption } from './CollapsibleModule.tsx';

interface SystemInstructionViewerProps {
  defaultInstructionMarkdown: string;
  customInstructionMarkdown: string;
  isCloudSynced: boolean;
  onSaveCustomInstruction: (nextText: string) => Promise<void>;
}

export const SystemInstructionViewer: React.FC<SystemInstructionViewerProps> = ({
  defaultInstructionMarkdown,
  customInstructionMarkdown,
  isCloudSynced,
  onSaveCustomInstruction,
}) => {
  const [activeProfileTab, setActiveProfileTab] = useState<'editor' | 'schemas'>('editor');
  const [draft, setDraft] = useState(customInstructionMarkdown || defaultInstructionMarkdown);
  const [copied, setCopied] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setDraft(customInstructionMarkdown || defaultInstructionMarkdown);
  }, [customInstructionMarkdown, defaultInstructionMarkdown]);

  const viewOptions: DropdownViewOption[] = [
    { id: 'editor', label: 'Editable Instruction Profile', description: 'Customize & sync system prompt' },
    { id: 'schemas', label: 'Input & Output Schemas', description: 'Strict JSON grammar contracts' },
  ];

  const isOverridden =
    customInstructionMarkdown.trim().length > 0 &&
    customInstructionMarkdown.trim() !== defaultInstructionMarkdown.trim();

  const handleCopy = () => {
    navigator.clipboard.writeText(draft);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await onSaveCustomInstruction(draft.trim());
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2500);
    } finally {
      setIsSaving(false);
    }
  };

  const handleReset = async () => {
    setIsSaving(true);
    try {
      setDraft(defaultInstructionMarkdown);
      await onSaveCustomInstruction('');
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2500);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <CollapsibleModule
      id="system-instruction-module"
      title="System Instruction & Schema Contracts"
      subtitle={`Customize Android-Cache-Architecture--Runixlabs active architectural prompt · ${
        isOverridden ? 'Custom override active' : 'Default specification'
      } · ${isCloudSynced ? 'Synced to Firestore' : 'Local session'}`}
      moduleName="SystemInstruction"
      category="Specification"
      icon={<FileText className="w-4 h-4" />}
      viewOptions={viewOptions}
      activeViewId={activeProfileTab}
      onViewChange={(val) => setActiveProfileTab(val as any)}
      headerAction={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleCopy}
            className="px-2.5 py-1 text-xs font-mono rounded bg-[#001507] border border-[#0d3815] text-[#86efac] hover:text-[#00ff66] inline-flex items-center gap-1.5 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-[#00ff66]" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
          {isOverridden && (
            <button
              type="button"
              onClick={handleReset}
              disabled={isSaving}
              className="px-2.5 py-1 text-xs font-mono rounded bg-[#010402] border border-[#0d3815] text-[#86efac] hover:text-white inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Default
            </button>
          )}
          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            className="px-3 py-1 text-xs font-mono font-semibold rounded bg-[#00ff66] hover:bg-[#39ff14] text-black inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            {isSaving ? 'Saving...' : 'Save Override'}
          </button>
        </div>
      }
    >
      <div className="space-y-4 font-mono text-xs">
        {savedNotice && (
          <div className="px-3 py-2 rounded bg-[#001f0a] border border-[#00ff66]/40 text-[#00ff66]">
            System instruction preference saved and active for outgoing queries.
          </div>
        )}

        {activeProfileTab === 'editor' && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px] text-[#86efac]">
              <span>Active System Instruction Profile (Android-Cache-Architecture--Runixlabs_system_instruction.md)</span>
              <span className="tabular-nums">{draft.length.toLocaleString()} / 20,000 chars</span>
            </div>
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              rows={14}
              maxLength={20000}
              className="w-full rounded-lg bg-[#001507] border border-[#0d3815] focus:border-[#00ff66] p-3.5 text-xs text-[#d1fae5] focus:outline-none leading-relaxed"
            />
          </div>
        )}

        {activeProfileTab === 'schemas' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-[#001507] border border-[#0d3815] rounded-lg p-3.5">
              <div className="text-xs font-semibold text-[#00ff66] mb-2 flex items-center gap-1.5">
                <Terminal className="w-3.5 h-3.5" />
                Input Schema Contract
              </div>
              <pre className="text-[#86efac] overflow-x-auto text-[11px] bg-[#020502] p-3 rounded border border-[#0d3815]">
{`{
  "query_type": "CONTEXT_LOOKUP" |
                "DEPENDENCY_CHECK" |
                "SYSTEM_DIFF" |
                "IMPACT_ANALYSIS",
  "target_modules": ["<module_or_daemon_name>"],
  "prompt": "<detailed operational or structural query>",
  "depth": "fast" | "deep",
  "context_packs": [{ "title": "...", "category": "...", "content": "..." }]
}`}
              </pre>
            </div>

            <div className="bg-[#001507] border border-[#0d3815] rounded-lg p-3.5">
              <div className="text-xs font-semibold text-[#00ff66] mb-2 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5" />
                Output Schema Enforcement
              </div>
              <pre className="text-[#86efac] overflow-x-auto text-[11px] bg-[#020502] p-3 rounded border border-[#0d3815]">
{`{
  "context_status": "VALIDATED" | "STALE" | "AMBIGUOUS",
  "target_modules": ["<module_names>"],
  "architectural_impact": "<concise_technical_impact_assessment>",
  "dependency_conflicts": ["<list_of_identified_conflicts_or_none>"],
  "recommended_actions": ["<step_by_step_remediations_or_configurations>"]
}`}
              </pre>
            </div>
          </div>
        )}
      </div>
    </CollapsibleModule>
  );
};
