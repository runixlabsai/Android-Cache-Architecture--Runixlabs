import React, { useState } from 'react';
import { CollapsibleModule, DropdownViewOption } from './CollapsibleModule.tsx';
import { BookOpen, Compass, ShieldAlert, Cpu, Eye, CheckCircle2, ChevronRight, Zap } from 'lucide-react';
import { TooltipTrigger } from './GlobalTooltip.tsx';

export const IntelligenceGuide: React.FC = () => {
  const [activeSubComponent, setActiveSubComponent] = useState<'matrix_rules' | 'runtime_invariants' | 'subsystem_status'>('matrix_rules');

  const viewOptions: DropdownViewOption[] = [
    { id: 'matrix_rules', label: 'Matrix Isolation Protocol', description: 'White, Grey, Black boundaries' },
    { id: 'runtime_invariants', label: 'Snapdragon 8 Gen 2 Invariants', description: 'Zero containers, POSIX UDS' },
    { id: 'subsystem_status', label: 'Daemon Health & Heartbeat', description: 'Real-time runit supervision' },
  ];

  return (
    <CollapsibleModule
      id="intelligence-guide-module"
      title="Intelligence Guide & Architecture Spec"
      subtitle="Context-aware systems guidelines & runtime boundaries"
      moduleName="IntelligenceGuide"
      category="Architecture"
      icon={<BookOpen className="w-4 h-4" />}
      viewOptions={viewOptions}
      activeViewId={activeSubComponent}
      onViewChange={(val) => setActiveSubComponent(val as any)}
    >
      {activeSubComponent === 'matrix_rules' && (
        <div className="space-y-3 font-mono text-xs">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {/* White Matrix */}
            <TooltipTrigger
              title="White Matrix"
              summary="Unrestricted read access to public context, UI schemas, and non-sensitive operational telemetry."
              category="Security Zone"
              className="bg-[#001507] border border-[#0d3815] p-3 rounded-lg"
            >
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-white font-bold text-xs uppercase">White Matrix</span>
                <span className="text-[10px] text-[#00ff66] bg-[#002b0e] px-1.5 py-0.5 rounded">UNRESTRICTED</span>
              </div>
              <p className="text-[#86efac] text-[11px] leading-relaxed">
                Public UI layer, read-only system telemetry, and client schema manifests. Free ingress/egress.
              </p>
            </TooltipTrigger>

            {/* Grey Matrix */}
            <TooltipTrigger
              title="Grey Matrix"
              summary="Strictly mediated IPC boundary over Unix Domain Sockets (/data/data/com.termux/files/home/.yggdrasil/ipc/)."
              category="Security Zone"
              className="bg-[#1c1400]/40 border border-[#fbbf24]/30 p-3 rounded-lg"
            >
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[#ffdd00] font-bold text-xs uppercase">Grey Matrix</span>
                <span className="text-[10px] text-[#fbbf24] bg-[#261f00] px-1.5 py-0.5 rounded">MEDIATED IPC</span>
              </div>
              <p className="text-[#fde68a] text-[11px] leading-relaxed">
                Inter-daemon Unix Domain Sockets (`.sock`) with SO_PASSCRED authentication and strict 0600 umasks.
              </p>
            </TooltipTrigger>

            {/* Black Matrix */}
            <TooltipTrigger
              title="Black Matrix"
              summary="Zero-leakage enclave. Raw credentials and persistent storage scrubbed before external dispatch."
              category="Security Zone"
              className="bg-[#260000]/40 border border-[#b91c1c]/40 p-3 rounded-lg"
            >
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[#ff3333] font-bold text-xs uppercase">Black Matrix</span>
                <span className="text-[10px] text-[#ef4444] bg-[#290000] px-1.5 py-0.5 rounded">AIR-GAPPED</span>
              </div>
              <p className="text-[#fca5a5] text-[11px] leading-relaxed">
                Zero network access for raw private keys, cryptographic salts, and raw SQLite WAL file descriptors.
              </p>
            </TooltipTrigger>
          </div>
        </div>
      )}

      {activeSubComponent === 'runtime_invariants' && (
        <div className="space-y-3 font-mono text-xs">
          <div className="bg-[#001507] border border-[#0d3815] rounded-lg p-3 space-y-2">
            <div className="text-[#00ff66] font-bold text-xs uppercase flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5" />
              Bare-Metal POSIX Directives on Snapdragon 8 Gen 2
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-[#86efac]">
              <div className="p-2 bg-[#020502] border border-[#0d3815] rounded">
                <span className="text-white font-bold block mb-1">Zero Virtualization</span>
                No PRoot syscall translation, no Docker overhead. Direct Bionic libc system calls.
              </div>
              <div className="p-2 bg-[#020502] border border-[#0d3815] rounded">
                <span className="text-white font-bold block mb-1">Process Persistence</span>
                Managed by <code className="text-[#00ff66]">termux-services</code> (runit) with explicit <code className="text-[#00ff66]">termux-wake-lock</code>.
              </div>
              <div className="p-2 bg-[#020502] border border-[#0d3815] rounded">
                <span className="text-white font-bold block mb-1">Memory-Mapped SQLite</span>
                Configured with <code className="text-[#00ff66]">PRAGMA mmap_size = 268435456</code> (256MB) for instant reads.
              </div>
              <div className="p-2 bg-[#020502] border border-[#0d3815] rounded">
                <span className="text-white font-bold block mb-1">Signal Trapping</span>
                Atomic SIGTERM/SIGINT teardown to prevent orphan file descriptors and stale socket locks.
              </div>
            </div>
          </div>
        </div>
      )}

      {activeSubComponent === 'subsystem_status' && (
        <div className="space-y-2 font-mono text-xs">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {[
              { name: 'Odin_Core', status: 'SUPERVISED', zone: 'Grey' },
              { name: 'Heimdall_IPC', status: 'BOUND (UDS)', zone: 'Grey' },
              { name: 'Android-Cache-Architecture--Runixlabs', status: 'ACTIVE (2.1M tk)', zone: 'Grey' },
              { name: 'Loki_Hound', status: 'FILTERING', zone: 'Black' },
            ].map((d) => (
              <div key={d.name} className="p-2.5 bg-[#001507] border border-[#0d3815] rounded-lg">
                <div className="text-white font-bold text-[11px]">{d.name}</div>
                <div className="flex items-center justify-between mt-1 text-[10px]">
                  <span className="text-[#00ff66] font-medium">
                    {d.status}
                  </span>
                  <span className="text-[#4ade80]/60">{d.zone}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </CollapsibleModule>
  );
};
