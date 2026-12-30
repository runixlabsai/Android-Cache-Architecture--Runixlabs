import React, { useState, useEffect } from 'react';
import { CollapsibleModule, DropdownViewOption } from './CollapsibleModule.tsx';
import { Radio, Play, Pause, Send, Download, Copy, Check, Smartphone, Battery, Thermometer, HardDrive, ShieldCheck } from 'lucide-react';
import {
  DetectedDeviceProfile,
  DeviceServerIdentity,
  LiveDeviceTelemetry,
  ManagedDevice,
  QueryType,
  ReasoningDepth,
  TelemetryAlertActionMode,
  TelemetryAlertMetric,
  TelemetryAlertRule,
  TelemetryAlertTrigger,
  TelemetryLogEntry,
} from '../types.ts';
import { safeCopyText } from '../lib/android.ts';
import { DeviceIdentityPanel } from './DeviceIdentityPanel.tsx';
import { DeviceFleetPanel } from './DeviceFleetPanel.tsx';
import { TelemetryAlertsPanel } from './TelemetryAlertsPanel.tsx';

interface TelemetrySimulatorProps {
  deviceProfile?: DetectedDeviceProfile | null;
  serverIdentity?: DeviceServerIdentity | null;
  isDetectingDevice?: boolean;
  onRefreshDevice?: () => void;
  onApplyDepth?: (depth: ReasoningDepth) => void;
  onDispatchProfileQuery?: (payload: {
    query_type: QueryType;
    target_modules: string[];
    prompt: string;
    autoRun?: boolean;
  }) => void;
  isCloudSynced?: boolean;
  fleetDevices?: ManagedDevice[];
  activeDeviceId?: string | null;
  onSelectActiveDevice?: (id: string | null) => void;
  onEnrollCurrentDevice?: () => Promise<void>;
  onToggleDeviceEnabled?: (id: string, enabled: boolean) => Promise<void>;
  onRenameDevice?: (id: string, nickname: string) => Promise<void>;
  onDeleteDevice?: (id: string) => Promise<void>;
  alerts?: TelemetryAlertRule[];
  onCreateAlert?: (input: {
    name: string;
    metric: TelemetryAlertMetric;
    threshold: number;
    actionMode: TelemetryAlertActionMode;
    targetDeviceId?: string;
    enabled?: boolean;
    cooldownSec?: number;
    notifyWebhookUrl?: string;
  }) => Promise<void>;
  onToggleAlert?: (id: string, enabled: boolean) => Promise<void>;
  onSnoozeAlert?: (id: string, minutes: number) => Promise<void>;
  onDeleteAlert?: (id: string) => Promise<void>;
  onSyncAlertsToServer?: () => Promise<void>;
  onPromoteAlertToPlan?: (trigger: TelemetryAlertTrigger) => void;
  requestedSubView?: 'live' | 'fleet' | 'alerts' | null;
  onSubViewConsumed?: () => void;
}

const Sparkline: React.FC<{ values: number[]; stroke?: string; height?: number }> = ({
  values,
  stroke = '#00ff66',
  height = 24,
}) => {
  if (values.length < 2) {
    return <div className="h-6 flex items-center text-[10px] text-[#4ade80]/50">awaiting trend…</div>;
  }
  const width = 120;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const points = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * width;
      const y = height - 2 - ((v - min) / span) * (height - 4);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full h-6 overflow-visible"
      aria-hidden="true"
    >
      <polyline
        fill="none"
        stroke={stroke}
        strokeWidth="1.6"
        strokeLinejoin="round"
        strokeLinecap="round"
        points={points}
      />
    </svg>
  );
};

function computeDelta(values: number[]): number | null {
  if (values.length < 2) return null;
  return values[values.length - 1] - values[0];
}

export const TelemetrySimulator: React.FC<TelemetrySimulatorProps> = ({
  deviceProfile = null,
  serverIdentity = null,
  isDetectingDevice = false,
  onRefreshDevice,
  onApplyDepth,
  onDispatchProfileQuery,
  isCloudSynced = false,
  fleetDevices = [],
  activeDeviceId = null,
  onSelectActiveDevice,
  onEnrollCurrentDevice,
  onToggleDeviceEnabled,
  onRenameDevice,
  onDeleteDevice,
  alerts = [],
  onCreateAlert,
  onToggleAlert,
  onSnoozeAlert,
  onDeleteAlert,
  onSyncAlertsToServer,
  onPromoteAlertToPlan,
  requestedSubView = null,
  onSubViewConsumed,
}) => {
  const [activeView, setActiveView] = useState<'live' | 'fleet' | 'alerts' | 'stream' | 'manual_inject' | 'daemon_stats'>('live');
  const [liveLatest, setLiveLatest] = useState<LiveDeviceTelemetry | null>(null);
  const [liveHistory, setLiveHistory] = useState<LiveDeviceTelemetry[]>([]);
  const [alertTriggers, setAlertTriggers] = useState<TelemetryAlertTrigger[]>([]);
  const [sseConnected, setSseConnected] = useState(false);
  const [copiedReporter, setCopiedReporter] = useState(false);
  const [isStreaming, setIsStreaming] = useState(true);
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://your-mimir-host';
  const [logs, setLogs] = useState<TelemetryLogEntry[]>([
    {
      id: 'log-1',
      timestamp: new Date(Date.now() - 12000).toISOString(),
      daemon_origin: 'odin_core',
      log_level: 'INFO',
      ipc_transport: 'UDS_SOCK',
      message: 'POSIX Unix Domain Socket /data/data/com.termux/files/home/.yggdrasil/ipc/odin_core.sock initialized (0600 umask)',
      idempotency_key: 'odin_init_0x8f2a1b',
      hardware_metrics: { cpu_percent: 1.2, ram_mb: 48, wakelock_held: true },
    },
    {
      id: 'log-2',
      timestamp: new Date(Date.now() - 8000).toISOString(),
      daemon_origin: 'heimdall_ipc',
      log_level: 'INFO',
      ipc_transport: 'UDS_SOCK',
      message: 'Broadcast IPC heartbeat to subscribers; zero dropped frames, latency 0.42ms',
      idempotency_key: 'hmd_hb_0x7c14e9',
      hardware_metrics: { cpu_percent: 0.8, ram_mb: 32, wakelock_held: true },
    },
    {
      id: 'log-3',
      timestamp: new Date(Date.now() - 4000).toISOString(),
      daemon_origin: 'loki_hound',
      log_level: 'WARN',
      ipc_transport: 'LOCAL_PIPE',
      message: 'Detected outbound network socket attempt by untrusted client; quarantined under Black Matrix boundary rules',
      idempotency_key: 'loki_quarantine_0x44d12a',
      hardware_metrics: { cpu_percent: 2.1, ram_mb: 64, wakelock_held: true },
    },
  ]);

  // Form for custom manual telemetry injection
  const [customDaemon, setCustomDaemon] = useState('heimdall_ipc');
  const [customLevel, setCustomLevel] = useState<'INFO' | 'WARN' | 'ERROR' | 'CRITICAL'>('INFO');
  const [customMessage, setCustomMessage] = useState('SO_PASSCRED verified: uid=10284 gid=10284 peer descriptor compliant');

  const viewOptions: DropdownViewOption[] = [
    { id: 'live', label: 'Live Device Telemetry', description: 'Real Termux reporter snapshots over SSE' },
    { id: 'fleet', label: `Fleet Registry (${fleetDevices.length})`, description: 'Enrolled devices, nicknames & active target' },
    { id: 'alerts', label: `Threshold Alerts (${alerts.length})`, description: 'Rules & live triggers from incoming telemetry' },
    { id: 'stream', label: 'Simulated IPC Stream', description: 'Synthetic UDS heartbeat logs for testing' },
    { id: 'manual_inject', label: 'Manual Log Injection', description: 'Inject simulated anomaly into test stream' },
    { id: 'daemon_stats', label: 'Simulated Daemon Targets', description: 'Baseline RAM and socket reference' },
  ];

  useEffect(() => {
    if (requestedSubView) {
      setActiveView(requestedSubView);
      onSubViewConsumed?.();
    }
  }, [requestedSubView, onSubViewConsumed]);

  // Fetch latest live telemetry, alert triggers, and subscribe to real-time SSE updates
  useEffect(() => {
    fetch('/api/telemetry/latest')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.latest) setLiveLatest(data.latest as LiveDeviceTelemetry);
        if (Array.isArray(data?.history)) setLiveHistory(data.history as LiveDeviceTelemetry[]);
      })
      .catch(() => {});

    fetch('/api/telemetry/alerts')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (Array.isArray(data?.triggers)) {
          setAlertTriggers(data.triggers as TelemetryAlertTrigger[]);
        }
      })
      .catch(() => {});

    let es: EventSource | null = null;
    try {
      es = new EventSource('/api/automation/events/stream');
      es.addEventListener('open', () => setSseConnected(true));
      es.addEventListener('telemetry', (ev: MessageEvent) => {
        try {
          const snap = JSON.parse(ev.data) as LiveDeviceTelemetry;
          setLiveLatest(snap);
          setLiveHistory((prev) => [snap, ...prev.filter((h) => h.id !== snap.id)].slice(0, 20));
        } catch {}
      });
      es.addEventListener('alert', (ev: MessageEvent) => {
        try {
          const trig = JSON.parse(ev.data) as TelemetryAlertTrigger;
          setAlertTriggers((prev) => [trig, ...prev.filter((t) => t.id !== trig.id)].slice(0, 30));
          if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
            try {
              new Notification(`Mímir Alert: ${trig.alertName}`, {
                body: `${trig.device}: observed ${trig.observedValue} (threshold ${trig.threshold})`,
              });
            } catch {}
          }
        } catch {}
      });
      es.onerror = () => setSseConnected(false);
    } catch {
      setSseConnected(false);
    }
    return () => {
      es?.close();
    };
  }, []);

  const reporterCmd = `curl -fsSL "${origin}/api/telemetry/reporter.sh" | sh`;

  const handleCopyReporter = async () => {
    const ok = await safeCopyText(reporterCmd);
    if (ok) {
      setCopiedReporter(true);
      setTimeout(() => setCopiedReporter(false), 2000);
    }
  };

  // Periodic heartbeat simulation when streaming is active
  useEffect(() => {
    if (!isStreaming) return;
    const interval = setInterval(() => {
      const daemons = ['odin_core', 'heimdall_ipc', 'loki_hound', 'freya_sync', 'mimir_cache'];
      const randomDaemon = daemons[Math.floor(Math.random() * daemons.length)];
      const sampleMessages = [
        'Heartbeat sync ok • SQLite WAL checkpoint (256MB mmap clean)',
        'POSIX UDS frame routed via /data/data/com.termux/files/home/.yggdrasil/ipc/',
        'Wake-lock heartbeat maintained (PID 1842 active under termux-services)',
        'Idempotent event hash validated against local SQLite ledger',
      ];
      const randomMsg = sampleMessages[Math.floor(Math.random() * sampleMessages.length)];

      const newEntry: TelemetryLogEntry = {
        id: `log-${Date.now()}`,
        timestamp: new Date().toISOString(),
        daemon_origin: randomDaemon,
        log_level: 'INFO',
        ipc_transport: 'UDS_SOCK',
        message: randomMsg,
        idempotency_key: `${randomDaemon}_${Math.random().toString(36).substring(2, 8)}`,
        hardware_metrics: {
          cpu_percent: +(Math.random() * 2 + 0.4).toFixed(1),
          ram_mb: Math.floor(Math.random() * 30 + 35),
          wakelock_held: true,
        },
      };

      setLogs((prev) => [newEntry, ...prev.slice(0, 49)]);
    }, 5000);

    return () => clearInterval(interval);
  }, [isStreaming]);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customMessage.trim()) return;

    const entry: TelemetryLogEntry = {
      id: `log-${Date.now()}`,
      timestamp: new Date().toISOString(),
      daemon_origin: customDaemon,
      log_level: customLevel,
      ipc_transport: 'UDS_SOCK',
      message: customMessage.trim(),
      idempotency_key: `${customDaemon}_manual_${Math.random().toString(36).substring(2, 8)}`,
      hardware_metrics: {
        cpu_percent: 1.5,
        ram_mb: 55,
        wakelock_held: true,
      },
    };

    setLogs((prev) => [entry, ...prev]);
    setActiveView('stream');
  };

  return (
    <CollapsibleModule
      id="telemetry-simulator-module"
      title="Device & Socket Telemetry"
      subtitle="Live Termux device metrics via /api/telemetry/ingest plus a simulated IPC test stream"
      moduleName="TelemetrySimulator"
      category="Telemetry"
      icon={<Radio className="w-4 h-4" />}
      viewOptions={viewOptions}
      activeViewId={activeView}
      onViewChange={(val) => setActiveView(val as any)}
      headerAction={
        <div className="flex items-center gap-2">
          {activeView === 'live' ? (
            <a
              href="/api/telemetry/reporter.sh"
              download="mimir_telemetry_reporter.sh"
              className="min-h-[36px] px-2.5 py-1 text-xs font-mono rounded-md bg-[#00ff66] hover:bg-[#39ff14] text-black font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Reporter Script
            </a>
          ) : (
            <button
              type="button"
              onClick={() => setIsStreaming(!isStreaming)}
              className="min-h-[36px] px-2.5 py-1 text-xs font-mono rounded-md bg-[#001507] border border-[#0d3815] text-[#86efac] hover:text-[#00ff66] hover:border-[#00ff66]/40 flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              {isStreaming ? <Pause className="w-3 h-3 text-[#fbbf24]" /> : <Play className="w-3 h-3 text-[#00ff66]" />}
              {isStreaming ? 'Pause Sim' : 'Resume Sim'}
            </button>
          )}
        </div>
      }
    >
      {/* View 0: Live Real Device Telemetry & Auto Identification */}
      {activeView === 'live' && (
        <div className="space-y-4 font-mono text-xs">
          <DeviceIdentityPanel
            profile={deviceProfile}
            serverIdentity={serverIdentity}
            liveTermux={liveLatest}
            isDetecting={isDetectingDevice}
            onRefresh={onRefreshDevice || (() => {})}
            onApplyDepth={onApplyDepth}
            onDispatchProfileQuery={onDispatchProfileQuery}
          />

          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#0d3815] text-[11px] text-[#a7f3d0]/85">
            <span>
              Ingest Stream:{' '}
              <span className={sseConnected ? 'text-[#00ff66]' : 'text-[#fbbf24]'}>
                {sseConnected ? 'Connected (SSE)' : 'Connecting...'}
              </span>
              {liveHistory.length > 0 && ` · ${liveHistory.length} snapshot${liveHistory.length === 1 ? '' : 's'} buffered`}
            </span>
            <span className="text-[#86efac]/70">POST /api/telemetry/ingest</span>
          </div>

          {!liveLatest ? (
            <div className="bg-[#001507] border border-[#0d3815] rounded-xl p-5 text-center space-y-3">
              <Smartphone className="w-8 h-8 text-[#4ade80]/50 mx-auto" />
              <div className="text-sm font-sans font-semibold text-white">No Live Device Snapshots Yet</div>
              <p className="text-xs font-sans text-[#a7f3d0]/80 max-w-lg mx-auto leading-relaxed">
                Run the Termux reporter script on your Android device to push real battery, thermal, memory, SQLite WAL size, and <code>sv status</code> daemon states here in real time.
              </p>
              <div className="max-w-xl mx-auto bg-[#010402] border border-[#0d3815] rounded-lg px-3 py-2 flex items-center justify-between gap-2 text-[11px] text-[#00ff66]">
                <code className="truncate">{reporterCmd}</code>
                <button
                  type="button"
                  onClick={handleCopyReporter}
                  className="min-h-[32px] px-2.5 rounded border border-[#0d3815] text-[#86efac] hover:text-white inline-flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  {copiedReporter ? <Check className="w-3 h-3 text-[#00ff66]" /> : <Copy className="w-3 h-3" />}
                  {copiedReporter ? 'Copied' : 'Copy'}
                </button>
              </div>
              <div className="flex flex-wrap justify-center gap-2 pt-1">
                <a
                  href="/api/telemetry/reporter.sh"
                  download="mimir_telemetry_reporter.sh"
                  className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[#00ff66] hover:bg-[#39ff14] text-black font-sans font-semibold inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download Reporter (.sh)
                </a>
                <button
                  type="button"
                  onClick={() => setActiveView('stream')}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[#010402] border border-[#0d3815] text-[#d1fae5] hover:border-[#00ff66]/40 font-sans cursor-pointer"
                >
                  Open Simulated Stream
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 bg-[#001507] border border-[#0d3815] rounded-xl p-3">
                <div>
                  <div className="text-sm font-sans font-semibold text-white">{liveLatest.device}</div>
                  <div className="text-[11px] text-[#86efac]/80 tabular-nums">
                    Source: {liveLatest.source} · Updated {new Date(liveLatest.timestamp).toLocaleTimeString()}
                  </div>
                </div>
                <div className="inline-flex items-center gap-1.5 text-[11px] text-[#00ff66]">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {liveLatest.wakelock_held ? 'Wake-Lock Held' : 'Wake-Lock Released'}
                </div>
              </div>

              {(() => {
                const ordered = [...liveHistory].reverse();
                const battVals = ordered.map((h) => h.battery_pct).filter((v): v is number => v !== undefined);
                const tempVals = ordered.map((h) => h.temp_c).filter((v): v is number => v !== undefined);
                const memVals = ordered.map((h) => h.mem_used_mb).filter((v): v is number => v !== undefined);
                const walVals = ordered.map((h) => h.wal_size_kb).filter((v): v is number => v !== undefined);
                const tempDelta = computeDelta(tempVals);
                const walDelta = computeDelta(walVals);
                const walVelocityWarn =
                  walVals.length >= 2 && walVals[0] > 0 && (walDelta ?? 0) / walVals[0] > 0.2;
                const battDelta = computeDelta(battVals);
                const memDelta = computeDelta(memVals);
                return (
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                    <div className="bg-[#001507] border border-[#0d3815] rounded-xl p-3 space-y-1">
                      <div className="flex items-center justify-between text-[11px] text-[#86efac]">
                        <span className="inline-flex items-center gap-1.5">
                          <Battery className="w-3.5 h-3.5 text-[#00ff66]" />
                          Battery
                        </span>
                        {battDelta !== null && (
                          <span className="tabular-nums text-[10px] text-[#4ade80]">
                            {battDelta > 0 ? `+${battDelta.toFixed(0)}%` : `${battDelta.toFixed(0)}%`}
                          </span>
                        )}
                      </div>
                      <div className="text-lg font-bold text-white tabular-nums">
                        {liveLatest.battery_pct !== undefined ? `${liveLatest.battery_pct}%` : '—'}
                      </div>
                      <Sparkline values={battVals} stroke={battVals.at(-1) !== undefined && battVals.at(-1)! < 15 ? '#fbbf24' : '#00ff66'} />
                      <div className="text-[11px] text-[#4ade80]/70">
                        {liveLatest.charging === undefined ? 'Status n/a' : liveLatest.charging ? 'Charging' : 'Discharging'}
                      </div>
                    </div>

                    <div className="bg-[#001507] border border-[#0d3815] rounded-xl p-3 space-y-1">
                      <div className="flex items-center justify-between text-[11px] text-[#86efac]">
                        <span className="inline-flex items-center gap-1.5">
                          <Thermometer className="w-3.5 h-3.5 text-[#00ff66]" />
                          Thermal
                        </span>
                        {tempDelta !== null && (
                          <span className={`tabular-nums text-[10px] ${tempDelta > 2 ? 'text-[#fbbf24]' : 'text-[#4ade80]'}`}>
                            {tempDelta > 0 ? `+${tempDelta.toFixed(1)}°` : `${tempDelta.toFixed(1)}°`}
                          </span>
                        )}
                      </div>
                      <div className="text-lg font-bold text-white tabular-nums">
                        {liveLatest.temp_c !== undefined ? `${liveLatest.temp_c.toFixed(1)}°C` : '—'}
                      </div>
                      <Sparkline values={tempVals} stroke={liveLatest.temp_c !== undefined && liveLatest.temp_c > 42 ? '#fbbf24' : '#00ff66'} />
                      <div className="text-[11px] text-[#4ade80]/70">Device sensor</div>
                    </div>

                    <div className="bg-[#001507] border border-[#0d3815] rounded-xl p-3 space-y-1">
                      <div className="flex items-center justify-between text-[11px] text-[#86efac]">
                        <span className="inline-flex items-center gap-1.5">
                          <Smartphone className="w-3.5 h-3.5 text-[#00ff66]" />
                          Memory
                        </span>
                        {memDelta !== null && (
                          <span className="tabular-nums text-[10px] text-[#4ade80]">
                            {memDelta > 0 ? `+${Math.round(memDelta)}MB` : `${Math.round(memDelta)}MB`}
                          </span>
                        )}
                      </div>
                      <div className="text-lg font-bold text-white tabular-nums">
                        {liveLatest.mem_used_mb !== undefined ? `${liveLatest.mem_used_mb} MB` : '—'}
                      </div>
                      <Sparkline values={memVals} stroke="#00ff66" />
                      <div className="text-[11px] text-[#4ade80]/70 tabular-nums">
                        {liveLatest.mem_total_mb !== undefined ? `of ${liveLatest.mem_total_mb} MB` : 'Total n/a'}
                      </div>
                    </div>

                    <div className={`bg-[#001507] border rounded-xl p-3 space-y-1 ${walVelocityWarn ? 'border-[#fbbf24]/60' : 'border-[#0d3815]'}`}>
                      <div className="flex items-center justify-between text-[11px] text-[#86efac]">
                        <span className="inline-flex items-center gap-1.5">
                          <HardDrive className="w-3.5 h-3.5 text-[#00ff66]" />
                          SQLite WAL
                        </span>
                        {walDelta !== null && (
                          <span className={`tabular-nums text-[10px] ${walVelocityWarn ? 'text-[#fbbf24]' : 'text-[#4ade80]'}`}>
                            {walDelta > 0 ? `+${Math.round(walDelta)}KB` : `${Math.round(walDelta)}KB`}
                          </span>
                        )}
                      </div>
                      <div className="text-lg font-bold text-white tabular-nums">
                        {liveLatest.wal_size_kb !== undefined ? `${liveLatest.wal_size_kb} KB` : '—'}
                      </div>
                      <Sparkline values={walVals} stroke={walVelocityWarn ? '#fbbf24' : '#00ff66'} />
                      <div className={`text-[11px] ${walVelocityWarn ? 'text-[#fbbf24]' : 'text-[#4ade80]/70'}`}>
                        {walVelocityWarn ? 'Growth spike (>20%)' : 'Odin_Core DB'}
                      </div>
                    </div>
                  </div>
                );
              })()}

              {liveLatest.daemons.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {liveLatest.daemons.map((d) => (
                    <div
                      key={d.name}
                      className="bg-[#001507] border border-[#0d3815] rounded-xl p-3 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-white font-semibold truncate">{d.name}</div>
                        <div className="text-[11px] text-[#86efac]/70 tabular-nums">
                          {d.pid ? `PID ${d.pid}` : 'No PID'}
                          {d.uptime_sec !== undefined ? ` · ${d.uptime_sec}s up` : ''}
                        </div>
                      </div>
                      <span
                        className={`text-[11px] font-semibold uppercase ${
                          d.state === 'run'
                            ? 'text-[#00ff66]'
                            : d.state === 'down'
                              ? 'text-[#ff3333]'
                              : 'text-[#fbbf24]'
                        }`}
                      >
                        {d.state}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className="bg-[#010402] border border-[#0d3815] rounded-lg px-3 py-2 flex items-center justify-between gap-2 text-[11px] text-[#a7f3d0]">
                <code className="truncate">{reporterCmd}</code>
                <button
                  type="button"
                  onClick={handleCopyReporter}
                  className="min-h-[32px] px-2.5 rounded border border-[#0d3815] text-[#86efac] hover:text-white inline-flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  {copiedReporter ? <Check className="w-3 h-3 text-[#00ff66]" /> : <Copy className="w-3 h-3" />}
                  {copiedReporter ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* View 0b: Multi-Device Fleet Registry */}
      {activeView === 'fleet' && (
        <DeviceFleetPanel
          devices={fleetDevices}
          activeDeviceId={activeDeviceId}
          currentProfile={deviceProfile}
          liveTermux={liveLatest}
          isCloudSynced={isCloudSynced}
          onSelectActiveDevice={onSelectActiveDevice || (() => {})}
          onEnrollCurrentDevice={onEnrollCurrentDevice || (async () => {})}
          onToggleDeviceEnabled={onToggleDeviceEnabled}
          onRenameDevice={onRenameDevice || (async () => {})}
          onDeleteDevice={onDeleteDevice || (async () => {})}
        />
      )}

      {/* View 0c: Threshold Alerts & Live Triggers */}
      {activeView === 'alerts' && (
        <TelemetryAlertsPanel
          alerts={alerts}
          triggers={alertTriggers}
          fleetDevices={fleetDevices}
          isCloudSynced={isCloudSynced}
          onCreateAlert={onCreateAlert || (async () => {})}
          onToggleAlert={onToggleAlert || (async () => {})}
          onSnoozeAlert={onSnoozeAlert}
          onAckAlert={async (triggerId: string) => {
            try {
              const res = await fetch('/api/telemetry/alerts/ack', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ triggerId }),
              });
              if (res.ok) {
                const data = await res.json();
                if (data?.trigger) {
                  setAlertTriggers((prev) =>
                    prev.map((t) => (t.id === triggerId ? (data.trigger as TelemetryAlertTrigger) : t)),
                  );
                }
              }
            } catch {}
          }}
          onTestWebhook={async (url: string) => {
            try {
              const res = await fetch('/api/telemetry/alerts/test-webhook', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ url }),
              });
              const data = await res.json().catch(() => ({}));
              return {
                ok: Boolean(res.ok && data?.ok),
                message:
                  data?.message ||
                  data?.error ||
                  (res.ok ? 'Test webhook dispatched.' : 'Webhook test failed.'),
              };
            } catch {
              return { ok: false, message: 'Unable to reach server webhook tester.' };
            }
          }}
          onDeleteAlert={onDeleteAlert || (async () => {})}
          onSyncAlertsToServer={onSyncAlertsToServer || (async () => {})}
          onPromoteTriggerToPlan={onPromoteAlertToPlan}
        />
      )}

      {/* View 1: Simulated Stream */}
      {activeView === 'stream' && (
        <div className="space-y-3 font-mono text-xs">
          <div className="flex items-center justify-between text-[11px] text-[#4ade80]/70 pb-2 border-b border-[#0d3815]">
            <span>Active Transport: POSIX Unix Domain Sockets ($HOME/.yggdrasil/ipc/*.sock)</span>
            <span className="text-[#00ff66]">{logs.length} events logged</span>
          </div>

          <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
            {logs.map((log) => {
              const isInfo = log.log_level === 'INFO';
              const isWarn = log.log_level === 'WARN';
              const isErr = log.log_level === 'ERROR' || log.log_level === 'CRITICAL';

              return (
                <div
                  key={log.id}
                  className="bg-[#001507] border border-[#0d3815] hover:border-[#00ff66]/30 p-2.5 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="flex items-start gap-2.5 flex-1 min-w-0">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 mt-0.5 ${
                        isInfo
                          ? 'bg-[#001f0a] text-[#00ff66] border border-[#00ff66]/30'
                          : isWarn
                          ? 'bg-[#261f00] text-[#ffdd00] border border-[#fbbf24]'
                          : 'bg-[#260000] text-[#ff3333] border border-[#ef4444]'
                      }`}
                    >
                      {log.log_level}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-white font-bold text-xs">{log.daemon_origin}</span>
                        <span className="text-[10px] text-[#4ade80]/60">
                          {new Date(log.timestamp).toLocaleTimeString()}
                        </span>
                        <span className="text-[10px] text-[#86efac]">[{log.ipc_transport}]</span>
                      </div>
                      <p className="text-[#d1fae5] text-[11px] mt-0.5 leading-relaxed truncate">
                        {log.message}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 text-[10px] text-[#4ade80]/70 shrink-0">
                    <span>CPU: {log.hardware_metrics.cpu_percent}%</span>
                    <span>•</span>
                    <span>RAM: {log.hardware_metrics.ram_mb}MB</span>
                    <span>•</span>
                    <span className="text-[#00ff66]">WAKELOCK</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* View 2: Manual Injection */}
      {activeView === 'manual_inject' && (
        <form onSubmit={handleManualSubmit} className="space-y-3 font-mono text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] text-[#4ade80]/70 mb-1 font-bold">DAEMON ORIGIN:</label>
              <select
                value={customDaemon}
                onChange={(e) => setCustomDaemon(e.target.value)}
                className="w-full bg-[#001507] border border-[#0d3815] rounded p-2 text-xs text-white focus:outline-none focus:border-[#00ff66]"
              >
                {['odin_core', 'heimdall_ipc', 'loki_hound', 'lyllyth_hope', 'freya_sync', 'munin_telemetry', 'mimir_cache'].map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] text-[#4ade80]/70 mb-1 font-bold">SEVERITY LEVEL:</label>
              <select
                value={customLevel}
                onChange={(e) => setCustomLevel(e.target.value as any)}
                className="w-full bg-[#001507] border border-[#0d3815] rounded p-2 text-xs text-white focus:outline-none focus:border-[#00ff66]"
              >
                <option value="INFO">INFO • Nominal Operational Event</option>
                <option value="WARN">WARN • Boundary Policy Warning</option>
                <option value="ERROR">ERROR • IPC Transport Exception</option>
                <option value="CRITICAL">CRITICAL • Matrix Isolation Breach</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] text-[#4ade80]/70 mb-1 font-bold">TELEMETRY PAYLOAD / MESSAGE:</label>
            <input
              type="text"
              value={customMessage}
              onChange={(e) => setCustomMessage(e.target.value)}
              placeholder="Enter daemon event description or socket payload..."
              className="w-full bg-[#001507] border border-[#0d3815] rounded p-2.5 text-xs text-white focus:outline-none focus:border-[#00ff66]"
            />
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="submit"
              className="px-4 py-1.5 rounded bg-[#00ff66] hover:bg-[#39ff14] text-black font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              Inject Telemetry Event
            </button>
          </div>
        </form>
      )}

      {/* View 3: Daemon Metric Aggregation */}
      {activeView === 'daemon_stats' && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 font-mono text-xs">
          {[
            { daemon: 'odin_core', ram: '48 MB', load: '1.2%', socket: 'odin_core.sock', status: 'ACTIVE' },
            { daemon: 'heimdall_ipc', ram: '32 MB', load: '0.8%', socket: 'heimdall_ipc.sock', status: 'ACTIVE' },
            { daemon: 'loki_hound', ram: '64 MB', load: '2.1%', socket: 'loki_hound.sock', status: 'ACTIVE' },
          ].map((d) => (
            <div key={d.daemon} className="bg-[#001507] border border-[#0d3815] rounded-lg p-3">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-white font-bold text-xs">{d.daemon}</span>
                <span className="text-[10px] text-[#00ff66] bg-[#001f0a] px-1.5 py-0.5 rounded border border-[#00ff66]/30">
                  {d.status}
                </span>
              </div>
              <div className="text-[11px] text-[#86efac]">Socket: {d.socket}</div>
              <div className="flex justify-between text-[10px] text-[#4ade80]/70 mt-2 pt-2 border-t border-[#0d3815]">
                <span>RAM: {d.ram}</span>
                <span>CPU: {d.load}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </CollapsibleModule>
  );
};
