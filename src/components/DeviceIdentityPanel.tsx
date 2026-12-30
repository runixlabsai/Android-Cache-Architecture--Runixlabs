import React, { useState } from 'react';
import {
  Smartphone,
  Tablet,
  Monitor,
  RefreshCw,
  Copy,
  Check,
  Cpu,
  Wifi,
  Battery,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import {
  DetectedDeviceProfile,
  DeviceServerIdentity,
  LiveDeviceTelemetry,
  QueryType,
  ReasoningDepth,
} from '../types.ts';
import { safeCopyText, triggerHaptic } from '../lib/android.ts';

interface DeviceIdentityPanelProps {
  profile: DetectedDeviceProfile | null;
  serverIdentity: DeviceServerIdentity | null;
  liveTermux?: LiveDeviceTelemetry | null;
  isDetecting: boolean;
  onRefresh: () => void;
  onApplyDepth?: (depth: ReasoningDepth) => void;
  onDispatchProfileQuery?: (payload: {
    query_type: QueryType;
    target_modules: string[];
    prompt: string;
    autoRun?: boolean;
  }) => void;
}

export const DeviceIdentityPanel: React.FC<DeviceIdentityPanelProps> = ({
  profile,
  serverIdentity,
  liveTermux,
  isDetecting,
  onRefresh,
  onApplyDepth,
  onDispatchProfileQuery,
}) => {
  const [copied, setCopied] = useState(false);

  const termuxInfo = liveTermux
    ? {
        device: liveTermux.device,
        manufacturer: liveTermux.manufacturer,
        codename: liveTermux.codename,
        android_version: liveTermux.android_version,
        sdk_int: liveTermux.sdk_int,
        abi: liveTermux.abi,
        soc: liveTermux.soc,
        kernel: liveTermux.kernel,
        termux_version: liveTermux.termux_version,
      }
    : serverIdentity?.latest_termux_device || null;

  const Icon =
    profile?.formFactor === 'tablet' || profile?.formFactor === 'foldable'
      ? Tablet
      : profile?.formFactor === 'phone'
        ? Smartphone
        : Monitor;

  const buildSpecJson = () =>
    JSON.stringify(
      {
        client: profile,
        server_hints: serverIdentity?.client_hints || null,
        matched_profile: serverIdentity?.matched_profile || null,
        termux_reported: termuxInfo,
      },
      null,
      2,
    );

  const handleCopy = async () => {
    const ok = await safeCopyText(buildSpecJson());
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleOptimizeQuery = () => {
    if (!profile || !onDispatchProfileQuery) return;
    triggerHaptic(12);
    const devLabel = termuxInfo?.device || profile.displayName;
    const osLabel = termuxInfo?.android_version
      ? `Android ${termuxInfo.android_version}${termuxInfo.sdk_int ? ` (SDK ${termuxInfo.sdk_int})` : ''}`
      : `${profile.osName}${profile.osVersion ? ` ${profile.osVersion}` : ''}`;
    const archLabel = termuxInfo?.abi || profile.architecture;
    const socLabel = termuxInfo?.soc ? `, SoC ${termuxInfo.soc}` : '';
    const ramLabel = profile.memoryGb ? `, ${profile.memoryGb} GB RAM` : '';
    const coreLabel = profile.cpuCores ? `, ${profile.cpuCores} cores` : '';

    onDispatchProfileQuery({
      query_type: 'IMPACT_ANALYSIS',
      target_modules: ['odin_core', 'heimdall_ipc', 'mimir_cache'],
      prompt: `Auto-detected device: ${devLabel} (${osLabel}, ${archLabel}${socLabel}${ramLabel}${coreLabel}, DeX=${profile.isDeXMode}, PWA=${profile.isStandalonePWA}). Recommend optimal Termux runit worker count, SQLite PRAGMA mmap_size/WAL checkpoint settings, and wake-lock/thermal throttling rules for this exact device.`,
      autoRun: false,
    });
  };

  return (
    <div className="bg-[#001507] border border-[#0d3815] rounded-xl p-4 space-y-4 font-mono text-xs">
      {/* Header row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#0d3815]">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-[#010402] border border-[#00ff66]/40 flex items-center justify-center shrink-0">
            <Icon className="w-4 h-4 text-[#00ff66]" />
          </div>
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-sans font-semibold text-white truncate">
                {profile?.displayName || (isDetecting ? 'Detecting device...' : 'Unknown Device')}
              </span>
              {profile?.isDeXMode && (
                <span className="text-[11px] text-[#00ff66] font-semibold">· DeX Mode</span>
              )}
              {profile?.isStandalonePWA && (
                <span className="text-[11px] text-[#86efac]">· Installed PWA</span>
              )}
            </div>
            <div className="text-[11px] text-[#a7f3d0]/80 flex flex-wrap items-center gap-2 tabular-nums">
              <span>ID: {profile?.deviceId || '—'}</span>
              <span aria-hidden="true">·</span>
              <span className="capitalize">{profile?.formFactor || 'unknown'}</span>
              <span aria-hidden="true">·</span>
              <span>
                Source: {termuxInfo ? 'Client + Termux' : profile?.detectionSource || 'client'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="capitalize text-[#00ff66]">
                {profile?.confidence || 'basic'} confidence
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              triggerHaptic(8);
              onRefresh();
            }}
            disabled={isDetecting}
            className="min-h-[36px] px-2.5 rounded-lg bg-[#010402] border border-[#0d3815] text-[#86efac] hover:text-[#00ff66] hover:border-[#00ff66]/40 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            title="Re-run device detection"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isDetecting ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="min-h-[36px] px-2.5 rounded-lg bg-[#010402] border border-[#0d3815] text-[#86efac] hover:text-white inline-flex items-center gap-1.5 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-[#00ff66]" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Copy JSON'}
          </button>
        </div>
      </div>

      {/* Live detected attributes grid */}
      {profile && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="bg-[#010402] border border-[#0d3815] rounded-lg p-3 space-y-1">
            <div className="text-[11px] text-[#86efac]/80">OS &amp; Runtime</div>
            <div className="text-white font-semibold truncate">
              {termuxInfo?.android_version
                ? `Android ${termuxInfo.android_version}`
                : `${profile.osName}${profile.osVersion ? ` ${profile.osVersion}` : ''}`}
            </div>
            <div className="text-[11px] text-[#4ade80]/70 truncate">
              {termuxInfo?.sdk_int ? `SDK ${termuxInfo.sdk_int} · ` : ''}
              {profile.browser}
            </div>
          </div>

          <div className="bg-[#010402] border border-[#0d3815] rounded-lg p-3 space-y-1">
            <div className="flex items-center gap-1.5 text-[11px] text-[#86efac]/80">
              <Cpu className="w-3 h-3 text-[#00ff66]" />
              Hardware
            </div>
            <div className="text-white font-semibold truncate">
              {termuxInfo?.abi || profile.architecture}
            </div>
            <div className="text-[11px] text-[#4ade80]/70 tabular-nums truncate">
              {profile.cpuCores ? `${profile.cpuCores} cores` : 'Cores n/a'}
              {profile.memoryGb ? ` · ~${profile.memoryGb} GB RAM` : ''}
            </div>
          </div>

          <div className="bg-[#010402] border border-[#0d3815] rounded-lg p-3 space-y-1">
            <div className="text-[11px] text-[#86efac]/80">Display &amp; Input</div>
            <div className="text-white font-semibold tabular-nums">
              {profile.viewportWidth}×{profile.viewportHeight} ({profile.dpr}x)
            </div>
            <div className="text-[11px] text-[#4ade80]/70 capitalize truncate">
              {profile.orientation} · {profile.isTouch ? 'Touch' : 'Pointer'}
            </div>
          </div>

          <div className="bg-[#010402] border border-[#0d3815] rounded-lg p-3 space-y-1">
            <div className="flex items-center gap-1.5 text-[11px] text-[#86efac]/80">
              <Wifi className="w-3 h-3 text-[#00ff66]" />
              Link &amp; Power
            </div>
            <div className="text-white font-semibold tabular-nums flex items-center gap-1.5">
              {profile.batteryPct !== undefined ? (
                <>
                  <Battery className="w-3.5 h-3.5 text-[#00ff66]" />
                  {profile.batteryPct}%{profile.batteryCharging ? '+' : ''}
                </>
              ) : (
                <span>{profile.effectiveType?.toUpperCase() || 'Online'}</span>
              )}
            </div>
            <div className="text-[11px] text-[#4ade80]/70 truncate">
              {profile.effectiveType ? `${profile.effectiveType.toUpperCase()}` : 'Network n/a'}
              {profile.saveData ? ' · Data Saver' : ''} · {profile.timezone}
            </div>
          </div>
        </div>
      )}

      {/* Termux Hardware Deep Probe (when reporter has sent data) */}
      {termuxInfo && (
        <div className="bg-[#010402] border border-[#00ff66]/30 rounded-lg px-3 py-2.5 text-[11px] flex flex-wrap items-center gap-x-3 gap-y-1 text-[#a7f3d0]">
          <span className="text-[#00ff66] font-semibold">Termux Probe:</span>
          <span>
            {termuxInfo.manufacturer ? `${termuxInfo.manufacturer} ` : ''}
            {termuxInfo.device}
            {termuxInfo.codename ? ` (${termuxInfo.codename})` : ''}
          </span>
          {termuxInfo.soc && <span>SoC: {termuxInfo.soc}</span>}
          {termuxInfo.kernel && <span>Kernel: {termuxInfo.kernel}</span>}
          {termuxInfo.termux_version && <span>Termux: {termuxInfo.termux_version}</span>}
        </div>
      )}

      {/* Auto-tuned Yggdrasil profile recommendation */}
      {profile && (
        <div className="bg-[#010402] border border-[#0d3815] rounded-lg p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-1.5 text-white font-sans font-semibold text-xs">
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#00ff66]" />
              Recommended Profile: {profile.recommended.label}
            </div>
            <div className="text-[11px] text-[#a7f3d0] tabular-nums flex flex-wrap items-center gap-2">
              <span>SQLite mmap: {profile.recommended.sqliteMmapMb} MB</span>
              <span aria-hidden="true">·</span>
              <span>Workers: {profile.recommended.workerThreads}</span>
              <span aria-hidden="true">·</span>
              <span>Depth: {profile.recommended.recommendedDepth}</span>
              <span aria-hidden="true">·</span>
              <span>{profile.recommended.wakelockPolicy}</span>
            </div>
            <p className="text-[11px] font-sans text-[#86efac]/75 leading-relaxed">
              {profile.recommended.notes}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onApplyDepth && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(10);
                  onApplyDepth(profile.recommended.recommendedDepth);
                }}
                className="min-h-[36px] px-3 rounded-lg bg-[#001507] border border-[#00ff66]/40 text-[#00ff66] hover:bg-[#00220d] font-sans font-medium cursor-pointer whitespace-nowrap"
              >
                Use {profile.recommended.recommendedDepth === 'deep' ? 'Deep' : 'Fast'} Depth
              </button>
            )}
            {onDispatchProfileQuery && (
              <button
                type="button"
                onClick={handleOptimizeQuery}
                className="min-h-[36px] px-3 rounded-lg bg-[#00ff66] hover:bg-[#39ff14] text-black font-sans font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Tune for This Device
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
