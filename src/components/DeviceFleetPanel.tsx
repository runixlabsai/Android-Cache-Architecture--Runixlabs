import React, { useState } from 'react';
import {
  Smartphone,
  Tablet,
  Laptop,
  Plus,
  Check,
  Edit3,
  Trash2,
  X,
  Crosshair,
  ToggleLeft,
  ToggleRight,
  Cpu,
  HardDrive,
  AlertTriangle,
  LayoutGrid,
  Table2,
  Wrench,
  Copy,
  Download,
} from 'lucide-react';
import {
  DetectedDeviceProfile,
  LiveDeviceTelemetry,
  ManagedDevice,
} from '../types.ts';
import { safeCopyText, triggerHaptic } from '../lib/android.ts';
import {
  buildDriftFixScript,
  DeviceDriftReport,
  evaluateDeviceDrift,
} from '../lib/driftCheck.ts';

interface DeviceFleetPanelProps {
  devices: ManagedDevice[];
  activeDeviceId: string | null;
  currentProfile: DetectedDeviceProfile | null;
  liveTermux: LiveDeviceTelemetry | null;
  isCloudSynced: boolean;
  onSelectActiveDevice: (id: string | null) => void;
  onEnrollCurrentDevice: () => Promise<void>;
  onToggleDeviceEnabled?: (id: string, enabled: boolean) => Promise<void>;
  onRenameDevice: (id: string, nickname: string) => Promise<void>;
  onDeleteDevice: (id: string) => Promise<void>;
}

function FormFactorIcon({ formFactor }: { formFactor: ManagedDevice['formFactor'] }) {
  if (formFactor === 'tablet') return <Tablet className="w-4 h-4 text-[#00ff66]" />;
  if (formFactor === 'desktop') return <Laptop className="w-4 h-4 text-[#00ff66]" />;
  return <Smartphone className="w-4 h-4 text-[#00ff66]" />;
}

const DRIFT_STYLE: Record<DeviceDriftReport['status'], { label: string; color: string }> = {
  healthy: { label: 'Healthy', color: 'text-[#00ff66]' },
  drifted: { label: 'Drifted', color: 'text-[#fbbf24]' },
  critical: { label: 'Critical', color: 'text-[#ff6b6b]' },
  offline: { label: 'Offline', color: 'text-[#86efac]/60' },
};

export const DeviceFleetPanel: React.FC<DeviceFleetPanelProps> = ({
  devices,
  activeDeviceId,
  currentProfile,
  liveTermux,
  isCloudSynced,
  onSelectActiveDevice,
  onEnrollCurrentDevice,
  onToggleDeviceEnabled,
  onRenameDevice,
  onDeleteDevice,
}) => {
  const [enrolling, setEnrolling] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'cards' | 'matrix'>('cards');
  const [fixScriptModal, setFixScriptModal] = useState<{ nickname: string; script: string } | null>(null);
  const [copiedFix, setCopiedFix] = useState(false);

  const isCurrentEnrolled = currentProfile
    ? devices.some((d) => d.deviceId === currentProfile.deviceId)
    : false;

  const reports = devices.map((dev) => evaluateDeviceDrift(dev, liveTermux));
  const driftedCount = reports.filter((r) => r.status === 'drifted' || r.status === 'critical').length;

  const handleEnroll = async () => {
    if (!currentProfile || enrolling) return;
    setEnrolling(true);
    try {
      await onEnrollCurrentDevice();
      triggerHaptic(15);
      setNotice(`Enrolled ${currentProfile.displayName} into Fleet Registry.`);
      setTimeout(() => setNotice(null), 3000);
    } finally {
      setEnrolling(false);
    }
  };

  const handleSaveRename = async (id: string) => {
    const trimmed = draftName.trim();
    if (!trimmed) return;
    await onRenameDevice(id, trimmed.slice(0, 80));
    setEditingId(null);
    setDraftName('');
    setNotice('Device nickname updated.');
    setTimeout(() => setNotice(null), 2500);
  };

  const handleOpenFixScript = (report: DeviceDriftReport) => {
    triggerHaptic(10);
    setCopiedFix(false);
    setFixScriptModal({
      nickname: report.device.nickname,
      script: buildDriftFixScript(report),
    });
  };

  const handleDownloadFixScript = () => {
    if (!fixScriptModal) return;
    const safeName = fixScriptModal.nickname.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'device';
    const blob = new Blob([fixScriptModal.script], { type: 'text/x-shellscript;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mimir_fix_drift_${safeName}.sh`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4 font-mono text-xs">
      {/* Header summary */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#0d3815]">
        <div className="space-y-0.5">
          <div className="text-sm font-sans font-semibold text-white">
            Multi-Device Fleet Registry &amp; Drift Matrix
          </div>
          <div className="text-[11px] text-[#86efac]/80 tabular-nums">
            {devices.length} enrolled ·{' '}
            <span className={driftedCount > 0 ? 'text-[#fbbf24]' : 'text-[#00ff66]'}>
              {driftedCount > 0 ? `${driftedCount} drifted` : '0 drift detected'}
            </span>{' '}
            · {isCloudSynced ? 'Firestore synced' : 'Local session storage'}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {devices.length > 0 && (
            <div className="flex items-center p-0.5 rounded-lg bg-[#010402] border border-[#0d3815]">
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                className={`min-h-[32px] px-2.5 rounded inline-flex items-center gap-1 cursor-pointer ${
                  viewMode === 'cards' ? 'bg-[#001f0a] text-[#00ff66]' : 'text-[#86efac]/70 hover:text-white'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                Cards
              </button>
              <button
                type="button"
                onClick={() => setViewMode('matrix')}
                className={`min-h-[32px] px-2.5 rounded inline-flex items-center gap-1 cursor-pointer ${
                  viewMode === 'matrix' ? 'bg-[#001f0a] text-[#00ff66]' : 'text-[#86efac]/70 hover:text-white'
                }`}
              >
                <Table2 className="w-3.5 h-3.5" />
                Matrix
              </button>
            </div>
          )}

          <button
            type="button"
            disabled={!currentProfile || enrolling}
            onClick={handleEnroll}
            className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[#00ff66] hover:bg-[#39ff14] text-black font-sans font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            {enrolling
              ? 'Enrolling...'
              : isCurrentEnrolled
                ? 'Refresh Current Device'
                : 'Enroll This Device'}
          </button>
        </div>
      </div>

      {notice && (
        <div className="px-3 py-2 rounded-lg bg-[#001f0a] border border-[#00ff66]/40 text-[#00ff66] text-xs">
          {notice}
        </div>
      )}

      {/* Drift Fix Script Drawer */}
      {fixScriptModal && (
        <div className="bg-[#010402] border border-[#fbbf24]/50 rounded-xl p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[#fbbf24] font-semibold inline-flex items-center gap-1.5">
              <Wrench className="w-3.5 h-3.5" />
              Drift Remediation Script — {fixScriptModal.nickname}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={async () => {
                  const ok = await safeCopyText(fixScriptModal.script);
                  if (ok) {
                    setCopiedFix(true);
                    setTimeout(() => setCopiedFix(false), 1800);
                  }
                }}
                className="min-h-[32px] px-2.5 rounded border border-[#0d3815] text-[#86efac] hover:text-[#00ff66] inline-flex items-center gap-1 cursor-pointer"
              >
                {copiedFix ? <Check className="w-3 h-3 text-[#00ff66]" /> : <Copy className="w-3 h-3" />}
                {copiedFix ? 'Copied' : 'Copy'}
              </button>
              <button
                type="button"
                onClick={handleDownloadFixScript}
                className="min-h-[32px] px-2.5 rounded bg-[#00ff66] text-black font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Download className="w-3 h-3" />
                Download .sh
              </button>
              <button
                type="button"
                onClick={() => setFixScriptModal(null)}
                className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded border border-[#0d3815] text-[#86efac] hover:text-white cursor-pointer"
                aria-label="Close fix script"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          <pre className="max-h-[180px] overflow-auto rounded bg-[#000000] border border-[#0d3815] p-2.5 text-[11px] text-[#00ff66] leading-relaxed">
            {fixScriptModal.script}
          </pre>
        </div>
      )}

      {activeDeviceId && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-[#001a09] border border-[#00ff66]/40 rounded-lg px-3 py-2 text-[11px]">
          <span className="text-[#d1fae5]">
            Active target device:{' '}
            <strong className="text-[#00ff66]">
              {devices.find((d) => d.id === activeDeviceId)?.nickname || 'Selected'}
            </strong>{' '}
            — drives Termux Provisioner SQLite &amp; worker presets.
          </span>
          <button
            type="button"
            onClick={() => onSelectActiveDevice(null)}
            className="min-h-[30px] px-2 text-[#86efac] hover:text-white cursor-pointer"
          >
            Clear Target
          </button>
        </div>
      )}

      {devices.length === 0 ? (
        <div className="bg-[#001507] border border-[#0d3815] rounded-xl p-6 text-center space-y-3">
          <Smartphone className="w-8 h-8 text-[#4ade80]/50 mx-auto" />
          <div className="text-sm font-sans font-semibold text-white">No Devices Enrolled Yet</div>
          <p className="text-xs font-sans text-[#a7f3d0]/80 max-w-md mx-auto leading-relaxed">
            Enroll this browser or Android device to track its hardware profile, detect live configuration drift, and route tuned Termux provisioning presets per device.
          </p>
        </div>
      ) : viewMode === 'matrix' ? (
        <div className="overflow-x-auto rounded-xl border border-[#0d3815] bg-[#001507]">
          <table className="w-full text-left border-collapse text-[11px] tabular-nums">
            <thead>
              <tr className="border-b border-[#0d3815] bg-[#010402] text-[#a7f3d0] uppercase">
                <th className="py-2.5 px-3">Device</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3">Battery</th>
                <th className="py-2.5 px-3">Thermal</th>
                <th className="py-2.5 px-3">SQLite WAL</th>
                <th className="py-2.5 px-3">Drift Items</th>
                <th className="py-2.5 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#0d3815]">
              {reports.map((rep) => {
                const st = DRIFT_STYLE[rep.status];
                return (
                  <tr key={rep.device.id} className="hover:bg-[#001f0a]/60">
                    <td className="py-2.5 px-3 font-sans font-semibold text-white">
                      {rep.device.nickname}
                      <div className="text-[10px] font-mono font-normal text-[#86efac]/70">
                        {rep.device.model}
                      </div>
                    </td>
                    <td className={`py-2.5 px-3 font-semibold ${st.color}`}>{st.label}</td>
                    <td className="py-2.5 px-3 text-[#d1fae5]">
                      {rep.liveMatch?.battery_pct !== undefined ? `${rep.liveMatch.battery_pct}%` : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-[#d1fae5]">
                      {rep.liveMatch?.temp_c !== undefined ? `${rep.liveMatch.temp_c.toFixed(1)}°C` : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-[#d1fae5]">
                      {rep.liveMatch?.wal_size_kb !== undefined ? `${rep.liveMatch.wal_size_kb} KB` : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-[#fbbf24]">
                      {rep.items.length === 0
                        ? rep.liveMatch
                          ? 'None'
                          : 'Awaiting reporter'
                        : rep.items.map((i) => i.field).join(', ')}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      {rep.items.length > 0 ? (
                        <button
                          type="button"
                          onClick={() => handleOpenFixScript(rep)}
                          className="min-h-[30px] px-2.5 rounded border border-[#fbbf24]/60 text-[#fbbf24] hover:bg-[#fbbf24] hover:text-black cursor-pointer whitespace-nowrap"
                        >
                          Fix Script
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onSelectActiveDevice(rep.device.id)}
                          className="min-h-[30px] px-2.5 rounded border border-[#0d3815] text-[#00ff66] hover:border-[#00ff66]/50 cursor-pointer whitespace-nowrap"
                        >
                          Target
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {reports.map((report) => {
            const dev = report.device;
            const isActive = activeDeviceId === dev.id;
            const isEditing = editingId === dev.id;
            const liveMatch = report.liveMatch;
            const driftMeta = DRIFT_STYLE[report.status];

            return (
              <div
                key={dev.id}
                className={`rounded-xl border p-3.5 space-y-3 transition-colors ${
                  isActive
                    ? 'bg-[#001a09] border-[#00ff66]/65'
                    : report.status === 'critical'
                      ? 'bg-[#1c0808] border-[#ef4444]/50'
                      : dev.enabled
                        ? 'bg-[#001507] border-[#0d3815]'
                        : 'bg-[#010402] border-[#0d3815] opacity-70'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                    <div className="w-9 h-9 rounded-lg bg-[#010402] border border-[#0d3815] flex items-center justify-center shrink-0">
                      <FormFactorIcon formFactor={dev.formFactor} />
                    </div>
                    <div className="min-w-0 flex-1">
                      {isEditing ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={draftName}
                            onChange={(e) => setDraftName(e.target.value)}
                            maxLength={80}
                            className="flex-1 min-w-0 rounded bg-[#010402] border border-[#00ff66] px-2 py-1 text-xs text-white focus:outline-none"
                            aria-label="Device nickname"
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') handleSaveRename(dev.id);
                              if (e.key === 'Escape') setEditingId(null);
                            }}
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveRename(dev.id)}
                            className="min-h-[32px] min-w-[32px] rounded bg-[#00ff66] text-black flex items-center justify-center cursor-pointer"
                            aria-label="Save nickname"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="min-h-[32px] min-w-[32px] rounded border border-[#0d3815] text-[#86efac] flex items-center justify-center cursor-pointer"
                            aria-label="Cancel rename"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          <span className="text-sm font-sans font-semibold text-white truncate">
                            {dev.nickname}
                          </span>
                          <span className={`text-[10px] font-bold uppercase ${driftMeta.color}`}>
                            {driftMeta.label}
                          </span>
                          {isActive && (
                            <span className="text-[10px] font-bold uppercase text-[#00ff66] shrink-0">
                              · Active
                            </span>
                          )}
                        </div>
                      )}
                      <div className="text-[11px] text-[#86efac]/80 truncate">
                        {dev.manufacturer} · {dev.model}
                        {dev.isDeXMode ? ' · DeX' : ''}
                      </div>
                    </div>
                  </div>

                  {onToggleDeviceEnabled && (
                    <button
                      type="button"
                      onClick={() => onToggleDeviceEnabled(dev.id, !dev.enabled)}
                      className="text-[#00ff66] hover:text-[#39ff14] cursor-pointer shrink-0"
                      aria-label={dev.enabled ? 'Disable device' : 'Enable device'}
                      title={dev.enabled ? 'Disable device' : 'Enable device'}
                    >
                      {dev.enabled ? (
                        <ToggleRight className="w-5 h-5" />
                      ) : (
                        <ToggleLeft className="w-5 h-5 text-[#4ade80]/50" />
                      )}
                    </button>
                  )}
                </div>

                {/* Spec strip */}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#a7f3d0] tabular-nums pt-2 border-t border-[#0d3815]">
                  <span className="inline-flex items-center gap-1">
                    <HardDrive className="w-3 h-3 text-[#00ff66]" />
                    {dev.sqliteMmapMb}MB MMAP
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Cpu className="w-3 h-3 text-[#00ff66]" />
                    {dev.workerThreads} workers
                  </span>
                  <span>{dev.osLabel || 'Android'}</span>
                  {dev.abi && <span className="text-[#86efac]/70">{dev.abi}</span>}
                </div>

                {/* Live telemetry match + drift findings */}
                {liveMatch && (
                  <div className="bg-[#010402] border border-[#00ff66]/30 rounded-lg px-2.5 py-2 space-y-1.5 text-[11px] tabular-nums">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[#00ff66] font-semibold">Live Match</span>
                      <span className="text-[#d1fae5]">
                        {liveMatch.battery_pct !== undefined ? `${liveMatch.battery_pct}%` : '—'}
                        {' · '}
                        {liveMatch.temp_c !== undefined ? `${liveMatch.temp_c.toFixed(1)}°C` : '—'}
                        {' · '}
                        {liveMatch.wal_size_kb !== undefined ? `WAL ${liveMatch.wal_size_kb}KB` : 'WAL —'}
                      </span>
                    </div>
                    {report.items.length > 0 && (
                      <div className="pt-1 border-t border-[#0d3815] space-y-1">
                        {report.items.map((item) => (
                          <div key={item.id} className="flex items-center justify-between gap-2 text-[#fbbf24]">
                            <span className="inline-flex items-center gap-1 truncate">
                              <AlertTriangle className="w-3 h-3 shrink-0" />
                              {item.field}: {item.observed}
                            </span>
                            <span className="text-[#86efac]/70 shrink-0">exp. {item.expected}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Actions */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(10);
                        onSelectActiveDevice(isActive ? null : dev.id);
                      }}
                      className={`min-h-[36px] px-3 rounded-lg border text-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[#00ff66] border-[#00ff66] text-black font-semibold'
                          : 'bg-[#010402] border-[#0d3815] text-[#00ff66] hover:border-[#00ff66]/50'
                      }`}
                    >
                      <Crosshair className="w-3.5 h-3.5" />
                      {isActive ? 'Targeted' : 'Set Active Target'}
                    </button>

                    {report.items.length > 0 && (
                      <button
                        type="button"
                        onClick={() => handleOpenFixScript(report)}
                        className="min-h-[36px] px-2.5 rounded-lg border border-[#fbbf24]/60 bg-[#261f00] text-[#fbbf24] hover:bg-[#fbbf24] hover:text-black text-xs inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Wrench className="w-3.5 h-3.5" />
                        Fix Script
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(dev.id);
                        setDraftName(dev.nickname);
                      }}
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-[#0d3815] text-[#86efac] hover:text-[#00ff66] hover:border-[#00ff66]/40 cursor-pointer"
                      aria-label="Rename device"
                      title="Rename device"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteDevice(dev.id)}
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-[#0d3815] text-[#86efac] hover:text-[#ff3333] hover:border-[#ef4444]/40 cursor-pointer"
                      aria-label="Remove device"
                      title="Remove device"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

