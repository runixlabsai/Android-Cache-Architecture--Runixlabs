import React, { useState } from 'react';
import { Shield, Server, Cpu } from 'lucide-react';
import { YggdrasilDaemon, MatrixZone, QueryType } from '../types.ts';
import { CollapsibleModule } from './CollapsibleModule.tsx';
import { TooltipTrigger } from './GlobalTooltip.tsx';
import { InteractiveDaemonDAG } from './InteractiveDaemonDAG.tsx';

interface MatrixOverviewProps {
  manifest: {
    host: any;
    cached_context: any;
    matrix_isolation: MatrixZone[];
    daemons: YggdrasilDaemon[];
  };
  onDispatchQuery: (payload: {
    query_type: QueryType;
    target_modules: string[];
    prompt: string;
    autoRun?: boolean;
  }) => void;
}

export const MatrixOverview: React.FC<MatrixOverviewProps> = ({
  manifest,
  onDispatchQuery,
}) => {
  const [zoneFilter, setZoneFilter] = useState<'All' | 'White' | 'Grey' | 'Black'>('All');

  const filteredDaemons =
    zoneFilter === 'All'
      ? manifest.daemons
      : manifest.daemons.filter((d) => d.zone === zoneFilter);

  return (
    <div className="space-y-5">
      {/* Interactive Dependency Graph & Blast-Radius Simulator */}
      <InteractiveDaemonDAG
        daemons={manifest.daemons}
        onDispatchQuery={onDispatchQuery}
      />

      {/* Hardware Runtime Invariants */}
      <CollapsibleModule
        id="hardware-specs-module"
        title="Target Host Specification & Runtime Invariants"
        subtitle="Snapdragon 8 Gen 2 (SM-X710) · Bare-metal Termux Bionic runtime"
        moduleName="HardwareRuntime"
        category="Architecture"
        icon={<Cpu className="w-4 h-4" />}
      >
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs font-mono">
          <TooltipTrigger
            title="SoC & Compute Cluster"
            summary="Octa-core Cortex-X3 + Cortex-A715/A710 with ARMv9 NEON vector extensions."
            category="Hardware"
            className="bg-[#001507] p-3 rounded-lg border border-[#0d3815]"
          >
            <div className="text-[#4ade80]/70 text-[11px]">Hardware Host</div>
            <div className="text-white font-semibold mt-1">{manifest.host.device}</div>
            <div className="text-[#86efac] text-[11px] mt-0.5">{manifest.host.soc}</div>
          </TooltipTrigger>

          <TooltipTrigger
            title="Physical Memory Architecture"
            summary="Unified LPDDR5X memory bus; 256MB allocated for memory-mapped SQLite WAL."
            category="Memory"
            className="bg-[#001507] p-3 rounded-lg border border-[#0d3815]"
          >
            <div className="text-[#4ade80]/70 text-[11px]">Memory &amp; Storage</div>
            <div className="text-white font-semibold mt-1">{manifest.host.ram}</div>
            <div className="text-[#86efac] text-[11px] mt-0.5">{manifest.host.storage}</div>
          </TooltipTrigger>

          <TooltipTrigger
            title="Process Supervisor Invariant"
            summary="runit-based supervision via termux-services with deterministic wake-lock acquisition."
            category="Init"
            className="bg-[#001507] p-3 rounded-lg border border-[#0d3815]"
          >
            <div className="text-[#4ade80]/70 text-[11px]">Process Supervisor</div>
            <div className="text-[#00ff66] font-semibold mt-1">{manifest.host.init_system}</div>
            <div className="text-[#86efac] text-[11px] mt-0.5">{manifest.host.mode}</div>
          </TooltipTrigger>

          <TooltipTrigger
            title="Embedded Persistence Engine"
            summary="Zero standalone database daemons; embedded SQLite running with WAL and 256MB mmap."
            category="Persistence"
            className="bg-[#001507] p-3 rounded-lg border border-[#0d3815]"
          >
            <div className="text-[#4ade80]/70 text-[11px]">Persistence Engine</div>
            <div className="text-white font-semibold mt-1">Embedded SQLite (WAL)</div>
            <div className="text-[#00ff66] text-[11px] mt-0.5 tabular-nums">PRAGMA mmap_size = 256MB</div>
          </TooltipTrigger>
        </div>
      </CollapsibleModule>

      {/* Matrix Isolation Zones */}
      <CollapsibleModule
        id="matrix-zones-module"
        title="Matrix Isolation Boundaries"
        subtitle="White, Grey, and Black security enclaves and network egress policies"
        moduleName="MatrixZones"
        category="Security"
        icon={<Shield className="w-4 h-4" />}
      >
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {manifest.matrix_isolation.map((zone) => {
            const isGrey = zone.name === 'Grey';
            const isBlack = zone.name === 'Black';
            const cardStyle = isBlack
              ? 'bg-[#260000]/35 border-[#b91c1c]/40'
              : isGrey
                ? 'bg-[#1c1400]/35 border-[#fbbf24]/30'
                : 'bg-[#001507] border-[#0d3815]';

            return (
              <div
                key={zone.name}
                className={`rounded-lg p-4 border flex flex-col justify-between font-mono text-xs ${cardStyle}`}
              >
                <div>
                  <div className="flex items-center justify-between mb-1.5 text-[11px] tabular-nums">
                    <span
                      className={
                        isBlack
                          ? 'text-[#ff3333] font-bold'
                          : isGrey
                            ? 'text-[#fbbf24] font-bold'
                            : 'text-[#00ff66] font-bold'
                      }
                    >
                      {zone.name} Matrix
                    </span>
                    <span className="text-[#86efac]">Budget: {zone.memory_budget_mb} MB</span>
                  </div>
                  <div className="text-sm font-semibold text-white mb-1">{zone.title}</div>
                  <p className="text-[#d1fae5] text-xs leading-relaxed">{zone.purpose}</p>
                </div>

                <div className="border-t border-[#0d3815] pt-3 mt-3 space-y-1.5 text-[11px]">
                  <div>
                    <span className="text-[#4ade80]/70">Security:</span>{' '}
                    <span className="text-white">{zone.security_level}</span>
                  </div>
                  <div>
                    <span className="text-[#4ade80]/70">Network:</span>{' '}
                    <span className="text-white">{zone.network_access}</span>
                  </div>
                  <div>
                    <span className="text-[#4ade80]/70">Modules:</span>{' '}
                    <span className="text-[#86efac]">{zone.daemons.join(', ')}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </CollapsibleModule>

      {/* Active Daemon Register with Zone Filter */}
      <CollapsibleModule
        id="daemon-register-module"
        title={`Active Daemon Register (${filteredDaemons.length} Units)`}
        subtitle="Runit process supervisor targets, IPC sockets, and idempotency key formats"
        moduleName="DaemonRegister"
        category="Supervisor"
        icon={<Server className="w-4 h-4" />}
        headerAction={
          <div className="flex items-center gap-1 p-0.5 bg-[#010402] border border-[#0d3815] rounded-md font-mono text-[11px]">
            {(['All', 'Black', 'Grey', 'White'] as const).map((z) => (
              <button
                key={z}
                type="button"
                onClick={() => setZoneFilter(z)}
                className={`px-2 py-1 rounded cursor-pointer transition-colors ${
                  zoneFilter === z
                    ? 'bg-[#001f0a] text-[#00ff66] font-semibold'
                    : 'text-[#86efac] hover:text-white'
                }`}
              >
                {z}
              </button>
            ))}
          </div>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left font-mono text-xs tabular-nums">
            <thead>
              <tr className="border-b border-[#0d3815] text-[#4ade80]/70 text-[11px]">
                <th className="pb-2.5 font-semibold">Daemon</th>
                <th className="pb-2.5 font-semibold">Zone</th>
                <th className="pb-2.5 font-semibold">Runit &amp; IPC Paths</th>
                <th className="pb-2.5 font-semibold text-right pr-4">Max RAM</th>
                <th className="pb-2.5 font-semibold">Idempotency Format</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#0d3815]">
              {filteredDaemons.map((daemon) => (
                <tr key={daemon.id} className="hover:bg-[#001507] transition-colors">
                  <td className="py-2.5 pr-3">
                    <div className="font-semibold text-white">{daemon.name}</div>
                    <div className="text-[11px] text-[#4ade80]/70 truncate max-w-[260px]">
                      {daemon.description}
                    </div>
                  </td>
                  <td className="py-2.5 pr-3">
                    <span
                      className={`text-[11px] font-semibold ${
                        daemon.zone === 'Black'
                          ? 'text-[#ff3333]'
                          : daemon.zone === 'Grey'
                            ? 'text-[#fbbf24]'
                            : 'text-[#00ff66]'
                      }`}
                    >
                      {daemon.zone}
                    </span>
                  </td>
                  <td className="py-2.5 pr-3 text-[#86efac] text-[11px] truncate max-w-xs">
                    <div className="text-white">
                      {daemon.runit_path.replace('/data/data/com.termux/files/usr', '$PREFIX')}
                    </div>
                    <div className="text-[#4ade80]/60">
                      {daemon.ipc_socket.replace('/data/data/com.termux/files/home', '$HOME')}
                    </div>
                  </td>
                  <td className="py-2.5 pr-4 text-white text-right">
                    {daemon.memory_target_mb} MB
                  </td>
                  <td className="py-2.5 text-[#00ff66] text-[11px]">
                    <code>{daemon.idempotency_key_format}</code>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CollapsibleModule>
    </div>
  );
};
