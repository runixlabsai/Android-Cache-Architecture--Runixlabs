import React, { useState } from 'react';
import { CollapsibleModule, DropdownViewOption } from './CollapsibleModule.tsx';
import { Activity, Database, Cpu, Zap, HardDrive, ShieldAlert, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { TooltipTrigger } from './GlobalTooltip.tsx';

import { DetectedDeviceProfile } from '../types.ts';

interface MetricsSidebarProps {
  cachedTokens: number;
  reductionPct: number;
  memoryConservedMb: number;
  isOnline: boolean;
  engineMode: string;
  detectedDevice?: DetectedDeviceProfile | null;
  onInspectDevice?: () => void;
}

export const MetricsSidebar: React.FC<MetricsSidebarProps> = ({
  cachedTokens,
  reductionPct,
  memoryConservedMb,
  isOnline,
  engineMode,
  detectedDevice,
  onInspectDevice,
}) => {
  const [metricView, setMetricView] = useState<'realtime' | 'subsystem_telemetry' | 'hardware_envelope'>('realtime');

  const viewOptions: DropdownViewOption[] = [
    { id: 'realtime', label: 'Real-time Metrics Gauge', description: 'Core token and memory conservation' },
    { id: 'subsystem_telemetry', label: 'Subsystem Health Check', description: 'Daemon heartbeat telemetry' },
    { id: 'hardware_envelope', label: 'Hardware Envelope (Tab S9)', description: 'Snapdragon 8 Gen 2 thermal envelope' },
  ];

  return (
    <CollapsibleModule
      id="metrics-sidebar-module"
      title="Metrics & Hardware Telemetry"
      subtitle="Snapdragon 8 Gen 2 memory & token consumption engine"
      moduleName="MetricsSidebar"
      category="Telemetry"
      icon={<Activity className="w-4 h-4" />}
      viewOptions={viewOptions}
      activeViewId={metricView}
      onViewChange={(val) => setMetricView(val as any)}
      badge={{ text: 'LIVE METRICS', variant: 'primary' }}
    >
      {metricView === 'realtime' && (
        <div className="space-y-3 font-mono text-xs">
          {/* Token reduction gauge */}
          <div className="bg-[#001507] border border-[#0d3815] rounded-lg p-3">
            <div className="flex justify-between items-center mb-1">
              <span className="text-[#4ade80]/70 uppercase text-[10px]">Context Token Ingestion</span>
              <span className="text-[#00ff66] font-bold">-{reductionPct}% Redux</span>
            </div>
            <div className="w-full bg-[#020502] rounded-full h-2 border border-[#0d3815] overflow-hidden">
              <div
                className="bg-[#00ff66] h-full rounded-full shadow-[0_0_8px_#00ff66]"
                style={{ width: `${reductionPct}%` }}
              />
            </div>
            <div className="flex justify-between text-[10px] text-[#86efac] mt-1.5">
              <span>Cached: {cachedTokens.toLocaleString()} tk</span>
              <span>Raw: 2,375,000 tk</span>
            </div>
          </div>

          {/* Memory conserved readout */}
          <div className="grid grid-cols-2 gap-2">
            <div className="bg-[#001507] border border-[#0d3815] p-2.5 rounded-lg">
              <div className="text-[#4ade80]/70 text-[10px] uppercase">Host RAM Saved</div>
              <div className="text-white font-bold text-sm mt-0.5">
                +{(memoryConservedMb / 1024).toFixed(2)} GB
              </div>
              <div className="text-[#86efac] text-[10px] mt-0.5">LPDDR5X (12GB Host)</div>
            </div>

            <div className="bg-[#001507] border border-[#0d3815] p-2.5 rounded-lg">
              <div className="text-[#4ade80]/70 text-[10px] uppercase">Engine Status</div>
              <div className="text-[#00ff66] font-bold text-xs mt-0.5 truncate">
                {isOnline ? 'ONLINE' : 'LOCAL HA'}
              </div>
              <div className="text-[#4ade80]/70 text-[10px] mt-0.5 truncate">{engineMode}</div>
            </div>
          </div>

          {detectedDevice && (
            <button
              type="button"
              onClick={onInspectDevice}
              className="w-full text-left bg-[#001507] border border-[#0d3815] hover:border-[#00ff66]/45 rounded-lg px-3 py-2 flex items-center justify-between gap-2 transition-colors cursor-pointer"
            >
              <div className="min-w-0 truncate text-[11px]">
                <span className="text-[#86efac]/80">Device: </span>
                <span className="text-white font-semibold">{detectedDevice.displayName}</span>
                {detectedDevice.isDeXMode && <span className="text-[#00ff66]"> · DeX</span>}
                {detectedDevice.isStandalonePWA && <span className="text-[#86efac]"> · PWA</span>}
              </div>
              <span className="text-[11px] text-[#00ff66] shrink-0 whitespace-nowrap">Inspect</span>
            </button>
          )}
        </div>
      )}

      {metricView === 'subsystem_telemetry' && (
        <div className="space-y-2 font-mono text-xs">
          {[
            { label: 'Odin_Core Event Loop', status: '0.8ms poll', state: 'NORMAL' },
            { label: 'Heimdall POSIX UDS', status: '0 dropped pkts', state: 'OPTIMAL' },
            { label: 'SQLite MMAP Window', status: '256 MB committed', state: 'OPTIMAL' },
            { label: 'Termux Wake-Lock', status: 'ACQUIRED (PID 1842)', state: 'ACTIVE' },
          ].map((item) => (
            <div
              key={item.label}
              className="flex items-center justify-between p-2 bg-[#001507] border border-[#0d3815] rounded text-[11px]"
            >
              <span className="text-[#86efac]">{item.label}</span>
              <div className="flex items-center gap-2">
                <span className="text-white font-bold">{item.status}</span>
                <span className="text-[10px] text-[#00ff66] bg-[#002b0e] px-1.5 py-0.5 rounded border border-[#0d3815]">
                  {item.state}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {metricView === 'hardware_envelope' && (
        <div className="bg-[#001507] border border-[#0d3815] rounded-lg p-3 font-mono text-xs space-y-2">
          <div className="flex justify-between items-center text-[11px]">
            <span className="text-[#4ade80]/70">SoC Target:</span>
            <span className="text-white font-bold">Snapdragon 8 Gen 2 (ARM64)</span>
          </div>
          <div className="flex justify-between items-center text-[11px]">
            <span className="text-[#4ade80]/70">DeX Thermal State:</span>
            <span className="text-[#00ff66] font-bold">36.4°C • Nominal</span>
          </div>
          <div className="flex justify-between items-center text-[11px]">
            <span className="text-[#4ade80]/70">Memory Bandwidth:</span>
            <span className="text-white font-bold">64.0 GB/s Peak</span>
          </div>
        </div>
      )}
    </CollapsibleModule>
  );
};
