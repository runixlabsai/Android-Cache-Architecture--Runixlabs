import React, { useState, useMemo } from 'react';
import { CollapsibleModule, DropdownViewOption } from './CollapsibleModule.tsx';
import {
  History,
  GitCompare,
  Trash2,
  Clock,
  Eye,
  GitBranch,
  PlusCircle,
  MinusCircle,
} from 'lucide-react';
import { MimirResponseOutput, QuerySnapshot } from '../types.ts';

interface QuerySnapshotManagerProps {
  snapshots: QuerySnapshot[];
  isCloudSynced: boolean;
  onSelectSnapshot: (snapshot: QuerySnapshot) => void;
  onPromoteSnapshot: (output: MimirResponseOutput, snapshotId?: string) => void;
  onClearSnapshots: () => void;
  onDeleteSnapshot: (id: string) => void;
}

export const QuerySnapshotManager: React.FC<QuerySnapshotManagerProps> = ({
  snapshots,
  isCloudSynced,
  onSelectSnapshot,
  onPromoteSnapshot,
  onClearSnapshots,
  onDeleteSnapshot,
}) => {
  const [activeView, setActiveView] = useState<'timeline' | 'diff_compare' | 'export_json'>(
    'timeline',
  );
  const [selectedForCompareA, setSelectedForCompareA] = useState<string | null>(null);
  const [selectedForCompareB, setSelectedForCompareB] = useState<string | null>(null);

  const viewOptions: DropdownViewOption[] = [
    { id: 'timeline', label: 'Snapshots Timeline', description: 'Chronological query audit ledger' },
    { id: 'diff_compare', label: 'Side-by-Side Diff', description: 'Delta analysis across revisions' },
    { id: 'export_json', label: 'Export JSON', description: 'Full ledger export for offline SQLite' },
  ];

  const snapA = snapshots.find((s) => s.id === selectedForCompareA);
  const snapB = snapshots.find((s) => s.id === selectedForCompareB);

  const computedDelta = useMemo(() => {
    if (!snapA || !snapB) return null;
    const conflictsA = new Set(snapA.output.dependency_conflicts || []);
    const conflictsB = new Set(snapB.output.dependency_conflicts || []);
    const actionsA = new Set(snapA.output.recommended_actions || []);
    const actionsB = new Set(snapB.output.recommended_actions || []);

    return {
      statusChanged: snapA.output.context_status !== snapB.output.context_status,
      addedConflicts: [...conflictsB].filter((c) => !conflictsA.has(c)),
      resolvedConflicts: [...conflictsA].filter((c) => !conflictsB.has(c)),
      addedActions: [...actionsB].filter((a) => !actionsA.has(a)),
      removedActions: [...actionsA].filter((a) => !actionsB.has(a)),
    };
  }, [snapA, snapB]);

  return (
    <CollapsibleModule
      id="query-snapshot-module"
      title="Query History & Side-by-Side Snapshot Diff"
      subtitle={`Compare conflicts, impact, and actions across saved revisions · ${
        isCloudSynced ? 'Synced to Firestore' : 'Local storage'
      }`}
      moduleName="QuerySnapshotManager"
      category="Audit"
      icon={<History className="w-4 h-4" />}
      viewOptions={viewOptions}
      activeViewId={activeView}
      onViewChange={(val) => setActiveView(val as any)}
      headerAction={
        snapshots.length > 0 ? (
          <button
            type="button"
            onClick={onClearSnapshots}
            className="px-2.5 py-1 text-xs font-mono rounded bg-[#260000] border border-[#ef4444]/40 text-[#ff3333] hover:bg-[#b91c1c] hover:text-white inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Trash2 className="w-3 h-3" />
            Clear All
          </button>
        ) : undefined
      }
    >
      {/* View 1: Chronological Timeline */}
      {activeView === 'timeline' && (
        <div className="space-y-3 font-mono text-xs">
          {snapshots.length === 0 ? (
            <div className="p-6 text-center text-[#86efac] bg-[#001507] border border-[#0d3815] rounded-lg">
              No snapshots recorded yet. Run an architectural query to populate your audit trail.
            </div>
          ) : (
            <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
              {snapshots.map((snap) => (
                <div
                  key={snap.id}
                  className="bg-[#001507] border border-[#0d3815] hover:border-[#00ff66]/40 p-3 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors"
                >
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="text-white font-semibold truncate">{snap.title}</div>
                    <div className="text-[11px] text-[#86efac] flex flex-wrap items-center gap-2 tabular-nums">
                      <span className="text-[#00ff66]">{snap.input.query_type}</span>
                      <span aria-hidden="true">·</span>
                      <span>{snap.input.target_modules.join(', ') || 'System-wide'}</span>
                      <span aria-hidden="true">·</span>
                      <span>{snap.output.context_status}</span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 text-[#4ade80]/70">
                        <Clock className="w-3 h-3" />
                        {new Date(snap.timestamp).toLocaleTimeString()}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onSelectSnapshot(snap)}
                      className="px-2.5 py-1 text-[11px] rounded bg-[#010402] border border-[#0d3815] hover:border-[#00ff66]/40 text-[#86efac] hover:text-[#00ff66] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Eye className="w-3 h-3" />
                      Open
                    </button>
                    <button
                      type="button"
                      onClick={() => onPromoteSnapshot(snap.output, snap.id)}
                      className="px-2.5 py-1 text-[11px] rounded bg-[#010402] border border-[#0d3815] hover:border-[#00ff66]/40 text-[#86efac] hover:text-[#00ff66] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <GitBranch className="w-3 h-3" />
                      Plan
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!selectedForCompareA) {
                          setSelectedForCompareA(snap.id);
                        } else if (!selectedForCompareB && snap.id !== selectedForCompareA) {
                          setSelectedForCompareB(snap.id);
                          setActiveView('diff_compare');
                        } else {
                          setSelectedForCompareA(snap.id);
                          setSelectedForCompareB(null);
                        }
                      }}
                      className={`px-2.5 py-1 text-[11px] rounded border inline-flex items-center gap-1 cursor-pointer ${
                        selectedForCompareA === snap.id || selectedForCompareB === snap.id
                          ? 'bg-[#002910] border-[#00ff66] text-[#00ff66] font-semibold'
                          : 'bg-[#001f0a] border-[#00ff66]/30 text-[#00ff66]'
                      }`}
                    >
                      <GitCompare className="w-3 h-3" />
                      {selectedForCompareA === snap.id ? 'Base A' : 'Diff'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteSnapshot(snap.id)}
                      className="p-1.5 rounded text-[#4ade80]/60 hover:text-[#ff3333] cursor-pointer"
                      title="Delete Snapshot"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* View 2: Side-by-Side Diff with Computed Delta */}
      {activeView === 'diff_compare' && (
        <div className="space-y-4 font-mono text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pb-3 border-b border-[#0d3815]">
            <div>
              <label className="block text-[11px] text-[#86efac] mb-1 font-semibold">
                Revision A (Baseline)
              </label>
              <select
                value={selectedForCompareA || ''}
                onChange={(e) => setSelectedForCompareA(e.target.value || null)}
                className="w-full bg-[#001507] border border-[#0d3815] rounded p-2 text-xs text-white focus:outline-none focus:border-[#00ff66]"
              >
                <option value="">Select baseline snapshot</option>
                {snapshots.map((s) => (
                  <option key={s.id} value={s.id}>
                    [{s.input.query_type}] {s.title.slice(0, 42)} ({new Date(s.timestamp).toLocaleTimeString()})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] text-[#86efac] mb-1 font-semibold">
                Revision B (Target)
              </label>
              <select
                value={selectedForCompareB || ''}
                onChange={(e) => setSelectedForCompareB(e.target.value || null)}
                className="w-full bg-[#001507] border border-[#0d3815] rounded p-2 text-xs text-white focus:outline-none focus:border-[#00ff66]"
              >
                <option value="">Select target snapshot</option>
                {snapshots.map((s) => (
                  <option key={s.id} value={s.id}>
                    [{s.input.query_type}] {s.title.slice(0, 42)} ({new Date(s.timestamp).toLocaleTimeString()})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {snapA && snapB && computedDelta ? (
            <div className="space-y-4">
              {/* Computed Architectural Delta Strip */}
              <div className="bg-[#010402] border border-[#00ff66]/35 rounded-lg p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-white font-semibold">Computed Revision Delta (A → B)</span>
                  <span className="text-[11px] text-[#86efac] tabular-nums">
                    Status: {snapA.output.context_status} →{' '}
                    <strong className="text-[#00ff66]">{snapB.output.context_status}</strong>
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]">
                  <div className="space-y-1">
                    <div className="text-[#00ff66] font-semibold flex items-center gap-1">
                      <PlusCircle className="w-3.5 h-3.5" />
                      New in Revision B ({computedDelta.addedConflicts.length} conflicts,{' '}
                      {computedDelta.addedActions.length} actions)
                    </div>
                    {computedDelta.addedConflicts.map((c, i) => (
                      <div key={`ac-${i}`} className="text-[#fde68a]">
                        + Conflict: {c}
                      </div>
                    ))}
                    {computedDelta.addedActions.slice(0, 3).map((a, i) => (
                      <div key={`aa-${i}`} className="text-[#a7f3d0]">
                        + Action: {a}
                      </div>
                    ))}
                    {computedDelta.addedConflicts.length === 0 &&
                      computedDelta.addedActions.length === 0 && (
                        <div className="text-[#4ade80]/60">No net additions.</div>
                      )}
                  </div>

                  <div className="space-y-1">
                    <div className="text-[#fca5a5] font-semibold flex items-center gap-1">
                      <MinusCircle className="w-3.5 h-3.5" />
                      Resolved / Removed ({computedDelta.resolvedConflicts.length} conflicts,{' '}
                      {computedDelta.removedActions.length} actions)
                    </div>
                    {computedDelta.resolvedConflicts.map((c, i) => (
                      <div key={`rc-${i}`} className="text-[#86efac]">
                        - Resolved: {c}
                      </div>
                    ))}
                    {computedDelta.removedActions.slice(0, 3).map((a, i) => (
                      <div key={`ra-${i}`} className="text-[#fecaca]">
                        - Action: {a}
                      </div>
                    ))}
                    {computedDelta.resolvedConflicts.length === 0 &&
                      computedDelta.removedActions.length === 0 && (
                        <div className="text-[#4ade80]/60">No removals.</div>
                      )}
                  </div>
                </div>
              </div>

              {/* Full Side-by-Side Comparison */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {[
                  { label: 'Revision A', snap: snapA, highlight: false },
                  { label: 'Revision B', snap: snapB, highlight: true },
                ].map(({ label, snap, highlight }) => (
                  <div
                    key={label}
                    className={`bg-[#001507] rounded-lg p-3.5 space-y-3 border ${
                      highlight ? 'border-[#00ff66]/45' : 'border-[#0d3815]'
                    }`}
                  >
                    <div className="flex items-center justify-between border-b border-[#0d3815] pb-2">
                      <span className="text-white font-semibold truncate">
                        {label}: {snap.title}
                      </span>
                      <span className="text-[11px] text-[#00ff66] shrink-0">
                        {snap.output.context_status}
                      </span>
                    </div>
                    <div>
                      <div className="text-[11px] text-[#4ade80]/70 font-semibold">
                        Architectural Impact
                      </div>
                      <p className="text-[#d1fae5] text-[11px] mt-1 leading-relaxed">
                        {snap.output.architectural_impact}
                      </p>
                    </div>
                    <div>
                      <div className="text-[11px] text-[#4ade80]/70 font-semibold">
                        Conflicts ({snap.output.dependency_conflicts?.length || 0})
                      </div>
                      <ul className="list-disc pl-4 text-[11px] text-[#fde68a] mt-1 space-y-0.5">
                        {snap.output.dependency_conflicts?.map((c, i) => (
                          <li key={i}>{c}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <div className="text-[11px] text-[#4ade80]/70 font-semibold">
                        Actions ({snap.output.recommended_actions?.length || 0})
                      </div>
                      <ol className="list-decimal pl-4 text-[11px] text-white mt-1 space-y-1">
                        {snap.output.recommended_actions?.map((a, i) => (
                          <li key={i}>{a}</li>
                        ))}
                      </ol>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="p-8 text-center text-[#86efac] bg-[#001507] border border-[#0d3815] rounded-lg">
              Select two snapshots above to compute conflict deltas and view a side-by-side comparison.
            </div>
          )}
        </div>
      )}

      {/* View 3: Export JSON */}
      {activeView === 'export_json' && (
        <div className="space-y-3 font-mono text-xs">
          <div className="flex justify-between items-center">
            <span className="text-[#86efac]">Full Ledger JSON</span>
            <button
              type="button"
              onClick={() => navigator.clipboard.writeText(JSON.stringify(snapshots, null, 2))}
              className="px-2.5 py-1 rounded bg-[#00220d] border border-[#00ff66]/40 text-[#00ff66] text-[11px] cursor-pointer"
            >
              Copy Ledger JSON
            </button>
          </div>
          <div className="bg-[#001507] p-3 rounded-lg border border-[#0d3815] max-h-[300px] overflow-y-auto">
            <pre className="text-[#00ff66] text-[11px]">{JSON.stringify(snapshots, null, 2)}</pre>
          </div>
        </div>
      )}
    </CollapsibleModule>
  );
};
