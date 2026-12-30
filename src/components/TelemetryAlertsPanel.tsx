import React, { useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Plus,
  Trash2,
  ToggleLeft,
  ToggleRight,
  RefreshCw,
  ArrowRightCircle,
  X,
  Check,
  Clock,
  Send,
  BellRing,
} from 'lucide-react';
import {
  ManagedDevice,
  TelemetryAlertActionMode,
  TelemetryAlertMetric,
  TelemetryAlertRule,
  TelemetryAlertTrigger,
} from '../types.ts';
import { triggerHaptic } from '../lib/android.ts';

interface TelemetryAlertsPanelProps {
  alerts: TelemetryAlertRule[];
  triggers: TelemetryAlertTrigger[];
  fleetDevices: ManagedDevice[];
  isCloudSynced: boolean;
  onCreateAlert: (input: {
    name: string;
    metric: TelemetryAlertMetric;
    threshold: number;
    actionMode: TelemetryAlertActionMode;
    targetDeviceId?: string;
    enabled?: boolean;
    cooldownSec?: number;
    notifyWebhookUrl?: string;
  }) => Promise<void>;
  onToggleAlert: (id: string, enabled: boolean) => Promise<void>;
  onSnoozeAlert?: (id: string, minutes: number) => Promise<void>;
  onAckAlert?: (triggerId: string) => Promise<void>;
  onTestWebhook?: (url: string) => Promise<{ ok: boolean; message: string }>;
  onDeleteAlert: (id: string) => Promise<void>;
  onSyncAlertsToServer: () => Promise<void>;
  onPromoteTriggerToPlan?: (trigger: TelemetryAlertTrigger) => void;
}

const METRIC_LABELS: Record<TelemetryAlertMetric, { label: string; unit: string; defaultThreshold: number }> = {
  battery_lt: { label: 'Battery below', unit: '%', defaultThreshold: 15 },
  temp_gt: { label: 'Thermal above', unit: '°C', defaultThreshold: 42 },
  wal_gt_kb: { label: 'SQLite WAL above', unit: 'KB', defaultThreshold: 65536 },
  daemon_down: { label: 'Any daemon down', unit: 'count', defaultThreshold: 1 },
};

const ACTION_LABELS: Record<TelemetryAlertActionMode, string> = {
  notify: 'Log & Notify',
  sse_event: 'Live SSE Event',
  dispatch_plan: 'Alert + Plan Prompt',
};

const STARTER_RULES: {
  name: string;
  metric: TelemetryAlertMetric;
  threshold: number;
  actionMode: TelemetryAlertActionMode;
  cooldownSec: number;
}[] = [
  { name: 'Low Battery Guard (<15%)', metric: 'battery_lt', threshold: 15, actionMode: 'notify', cooldownSec: 600 },
  { name: 'Thermal Throttle (>42°C)', metric: 'temp_gt', threshold: 42, actionMode: 'sse_event', cooldownSec: 300 },
  { name: 'WAL Bloat (>64MB)', metric: 'wal_gt_kb', threshold: 65536, actionMode: 'dispatch_plan', cooldownSec: 600 },
  { name: 'Runit Daemon Down', metric: 'daemon_down', threshold: 1, actionMode: 'dispatch_plan', cooldownSec: 180 },
];

export const TelemetryAlertsPanel: React.FC<TelemetryAlertsPanelProps> = ({
  alerts,
  triggers,
  fleetDevices,
  isCloudSynced,
  onCreateAlert,
  onToggleAlert,
  onSnoozeAlert,
  onAckAlert,
  onTestWebhook,
  onDeleteAlert,
  onSyncAlertsToServer,
  onPromoteTriggerToPlan,
}) => {
  const [isComposing, setIsComposing] = useState(false);
  const [name, setName] = useState('');
  const [metric, setMetric] = useState<TelemetryAlertMetric>('temp_gt');
  const [threshold, setThreshold] = useState<number>(42);
  const [actionMode, setActionMode] = useState<TelemetryAlertActionMode>('sse_event');
  const [targetDeviceId, setTargetDeviceId] = useState('');
  const [cooldownSec, setCooldownSec] = useState<number>(300);
  const [notifyWebhookUrl, setNotifyWebhookUrl] = useState('');
  const [testingWebhook, setTestingWebhook] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [notifPermission, setNotifPermission] = useState<string>(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported',
  );

  const handleRequestNotifications = async () => {
    if (typeof Notification === 'undefined') {
      setNotice('Browser notifications are not supported on this device.');
      setTimeout(() => setNotice(null), 3000);
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      setNotifPermission(perm);
      setNotice(
        perm === 'granted'
          ? 'Browser alert notifications enabled.'
          : `Notification permission: ${perm}.`,
      );
      setTimeout(() => setNotice(null), 3000);
    } catch {
      setNotice('Unable to request notification permission.');
      setTimeout(() => setNotice(null), 3000);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || isSaving) return;
    setIsSaving(true);
    try {
      await onCreateAlert({
        name: name.trim().slice(0, 100),
        metric,
        threshold: Math.max(0, Math.min(10000000, Number(threshold) || 0)),
        actionMode,
        targetDeviceId,
        enabled: true,
        cooldownSec: Math.max(0, Math.min(86400, Math.floor(Number(cooldownSec) || 0))),
        notifyWebhookUrl: notifyWebhookUrl.trim().slice(0, 320),
      });
      triggerHaptic(12);
      setName('');
      setNotifyWebhookUrl('');
      setIsComposing(false);
      setNotice('Alert rule created and queued for server sync.');
      setTimeout(() => setNotice(null), 2500);
    } finally {
      setIsSaving(false);
    }
  };

  const handleTestWebhook = async () => {
    if (!notifyWebhookUrl.trim() || !onTestWebhook || testingWebhook) return;
    setTestingWebhook(true);
    try {
      const res = await onTestWebhook(notifyWebhookUrl.trim());
      setNotice(res.message);
      setTimeout(() => setNotice(null), 3500);
    } finally {
      setTestingWebhook(false);
    }
  };

  const handleQuickAdd = async (tpl: (typeof STARTER_RULES)[0]) => {
    setIsSaving(true);
    try {
      await onCreateAlert({ ...tpl, targetDeviceId: '', enabled: true, notifyWebhookUrl: '' });
      triggerHaptic(10);
      setNotice(`Added "${tpl.name}".`);
      setTimeout(() => setNotice(null), 2500);
    } finally {
      setIsSaving(false);
    }
  };

  const handleManualSync = async () => {
    setIsSyncing(true);
    try {
      await onSyncAlertsToServer();
      setNotice('Alert rules synced to live telemetry evaluator.');
      setTimeout(() => setNotice(null), 2500);
    } finally {
      setIsSyncing(false);
    }
  };

  return (
    <div className="space-y-4 font-mono text-xs">
      {/* Header strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#0d3815]">
        <div className="space-y-0.5">
          <div className="text-sm font-sans font-semibold text-white">
            Threshold Alert Rules &amp; Live Triggers
          </div>
          <div className="text-[11px] text-[#86efac]/80 tabular-nums">
            {alerts.filter((a) => a.enabled).length} active rule{alerts.filter((a) => a.enabled).length === 1 ? '' : 's'} ·{' '}
            {triggers.filter((t) => !t.acknowledged).length} unack trigger{triggers.filter((t) => !t.acknowledged).length === 1 ? '' : 's'} ·{' '}
            {isCloudSynced ? 'Firestore synced' : 'Local session'}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {notifPermission !== 'unsupported' && (
            <button
              type="button"
              onClick={handleRequestNotifications}
              className={`min-h-[36px] px-3 rounded-lg border inline-flex items-center gap-1.5 cursor-pointer ${
                notifPermission === 'granted'
                  ? 'bg-[#001a09] border-[#00ff66]/45 text-[#00ff66]'
                  : 'bg-[#010402] border-[#0d3815] text-[#86efac] hover:text-[#00ff66]'
              }`}
              title="Enable native browser alerts for live threshold triggers"
            >
              <BellRing className="w-3.5 h-3.5" />
              {notifPermission === 'granted' ? 'Alerts On' : 'Browser Alerts'}
            </button>
          )}
          <button
            type="button"
            disabled={isSyncing}
            onClick={handleManualSync}
            className="min-h-[36px] px-3 rounded-lg bg-[#010402] border border-[#0d3815] text-[#86efac] hover:text-[#00ff66] hover:border-[#00ff66]/40 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
            Sync Rules
          </button>
          <button
            type="button"
            onClick={() => setIsComposing((v) => !v)}
            className="min-h-[36px] px-3.5 rounded-lg bg-[#00ff66] hover:bg-[#39ff14] text-black font-sans font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New Alert Rule
          </button>
        </div>
      </div>

      {notice && (
        <div className="px-3 py-2 rounded-lg bg-[#001f0a] border border-[#00ff66]/40 text-[#00ff66] text-xs">
          {notice}
        </div>
      )}

      {/* Composer */}
      {isComposing && (
        <form
          onSubmit={handleSave}
          className="bg-[#001507] border border-[#00ff66]/40 rounded-xl p-4 space-y-3"
        >
          <div className="flex items-center justify-between">
            <span className="text-white font-sans font-semibold text-sm">Create Threshold Rule</span>
            <button
              type="button"
              onClick={() => setIsComposing(false)}
              className="text-[#86efac] hover:text-white cursor-pointer"
              aria-label="Close rule form"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={100}
              placeholder="Rule name (e.g. Tab S9 Thermal Watch)"
              className="rounded-lg bg-[#010402] border border-[#0d3815] focus:border-[#00ff66] px-3 py-2 text-xs text-white focus:outline-none"
              required
            />
            <select
              value={metric}
              onChange={(e) => {
                const next = e.target.value as TelemetryAlertMetric;
                setMetric(next);
                setThreshold(METRIC_LABELS[next].defaultThreshold);
              }}
              className="rounded-lg bg-[#010402] border border-[#0d3815] focus:border-[#00ff66] px-3 py-2 text-xs text-white focus:outline-none"
            >
              {(Object.keys(METRIC_LABELS) as TelemetryAlertMetric[]).map((m) => (
                <option key={m} value={m}>
                  {METRIC_LABELS[m].label} ({METRIC_LABELS[m].unit})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
            <input
              type="number"
              min={0}
              max={10000000}
              step="any"
              value={threshold}
              onChange={(e) => setThreshold(Number(e.target.value))}
              className="rounded-lg bg-[#010402] border border-[#0d3815] focus:border-[#00ff66] px-3 py-2 text-xs text-white focus:outline-none tabular-nums"
              required
              aria-label="Threshold value"
            />
            <select
              value={actionMode}
              onChange={(e) => setActionMode(e.target.value as TelemetryAlertActionMode)}
              className="rounded-lg bg-[#010402] border border-[#0d3815] focus:border-[#00ff66] px-3 py-2 text-xs text-white focus:outline-none"
            >
              {(Object.keys(ACTION_LABELS) as TelemetryAlertActionMode[]).map((a) => (
                <option key={a} value={a}>
                  {ACTION_LABELS[a]}
                </option>
              ))}
            </select>
            <select
              value={targetDeviceId}
              onChange={(e) => setTargetDeviceId(e.target.value)}
              className="rounded-lg bg-[#010402] border border-[#0d3815] focus:border-[#00ff66] px-3 py-2 text-xs text-white focus:outline-none"
            >
              <option value="">All devices</option>
              {fleetDevices.map((d) => (
                <option key={d.id} value={d.deviceId}>
                  {d.nickname}
                </option>
              ))}
            </select>
            <input
              type="number"
              min={0}
              max={86400}
              value={cooldownSec}
              onChange={(e) => setCooldownSec(Number(e.target.value))}
              placeholder="Cooldown (s)"
              className="rounded-lg bg-[#010402] border border-[#0d3815] focus:border-[#00ff66] px-3 py-2 text-xs text-[#d1fae5] focus:outline-none tabular-nums"
              title="Cooldown window in seconds to suppress alert spam"
              aria-label="Cooldown in seconds"
            />
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="url"
              value={notifyWebhookUrl}
              onChange={(e) => setNotifyWebhookUrl(e.target.value)}
              maxLength={320}
              placeholder="Optional HTTPS webhook (ntfy.sh, Discord, or generic HTTPS endpoint)"
              className="flex-1 rounded-lg bg-[#010402] border border-[#0d3815] focus:border-[#00ff66] px-3 py-2 text-xs text-[#d1fae5] focus:outline-none"
            />
            {onTestWebhook && (
              <button
                type="button"
                disabled={!notifyWebhookUrl.trim() || testingWebhook}
                onClick={handleTestWebhook}
                className="min-h-[36px] px-3 rounded-lg border border-[#0d3815] text-[#86efac] hover:text-[#00ff66] hover:border-[#00ff66]/45 inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                {testingWebhook ? 'Testing...' : 'Test Webhook'}
              </button>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setIsComposing(false)}
              className="min-h-[36px] px-3 rounded-lg border border-[#0d3815] text-[#86efac] hover:text-white cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving || !name.trim()}
              className="min-h-[36px] px-4 rounded-lg bg-[#00ff66] hover:bg-[#39ff14] text-black font-sans font-semibold cursor-pointer disabled:opacity-50"
            >
              {isSaving ? 'Saving...' : 'Save Rule'}
            </button>
          </div>
        </form>
      )}

      {/* Starter templates */}
      {alerts.length === 0 && (
        <div className="bg-[#001507] border border-[#0d3815] rounded-xl p-5 space-y-3 text-center">
          <Bell className="w-8 h-8 text-[#4ade80]/50 mx-auto" />
          <div className="text-sm font-sans font-semibold text-white">No Alert Rules Configured</div>
          <p className="text-xs font-sans text-[#a7f3d0]/80 max-w-md mx-auto">
            Add threshold monitors evaluated against every live Termux telemetry snapshot arriving at <code>/api/telemetry/ingest</code>.
          </p>
          <div className="flex flex-wrap justify-center gap-2 pt-1">
            {STARTER_RULES.map((tpl) => (
              <button
                key={tpl.name}
                type="button"
                disabled={isSaving}
                onClick={() => handleQuickAdd(tpl)}
                className="min-h-[36px] px-3 rounded-lg bg-[#010402] border border-[#0d3815] hover:border-[#00ff66]/50 text-[#00ff66] cursor-pointer"
              >
                + {tpl.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Rules list */}
      {alerts.length > 0 && (
        <div className="space-y-2">
          {alerts.map((rule) => {
            const meta = METRIC_LABELS[rule.metric] || METRIC_LABELS.temp_gt;
            const isSnoozed =
              Boolean(rule.snoozedUntil) && new Date(rule.snoozedUntil!).getTime() > Date.now();
            return (
              <div
                key={rule.id}
                className={`rounded-xl border p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                  rule.enabled
                    ? isSnoozed
                      ? 'bg-[#1b1500] border-[#fbbf24]/45'
                      : 'bg-[#001507] border-[#00ff66]/35'
                    : 'bg-[#010402] border-[#0d3815] opacity-70'
                }`}
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => onToggleAlert(rule.id, !rule.enabled)}
                    className="text-[#00ff66] hover:text-[#39ff14] cursor-pointer shrink-0 mt-0.5"
                    aria-label={rule.enabled ? 'Disable alert' : 'Enable alert'}
                  >
                    {rule.enabled ? (
                      <ToggleRight className="w-5 h-5" />
                    ) : (
                      <ToggleLeft className="w-5 h-5 text-[#4ade80]/50" />
                    )}
                  </button>
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-white font-sans font-semibold truncate">{rule.name}</span>
                      {isSnoozed && (
                        <span className="text-[10px] text-[#fbbf24] uppercase font-bold">
                          Snoozed until {new Date(rule.snoozedUntil!).toLocaleTimeString()}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-[#a7f3d0]/85 tabular-nums flex flex-wrap items-center gap-2">
                      <span>
                        {meta.label} <strong className="text-[#00ff66]">{rule.threshold} {meta.unit}</strong>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{ACTION_LABELS[rule.actionMode]}</span>
                      {(rule.cooldownSec ?? 0) > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{rule.cooldownSec}s cooldown</span>
                        </>
                      )}
                      {rule.notifyWebhookUrl && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#00ff66]">HTTPS webhook</span>
                        </>
                      )}
                      {rule.targetDeviceId && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Target: {rule.targetDeviceId}</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0 pl-7 sm:pl-0">
                  {onSnoozeAlert && rule.enabled && (
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(8);
                        onSnoozeAlert(rule.id, isSnoozed ? 0 : 15);
                      }}
                      className="min-h-[34px] px-2.5 rounded-lg border border-[#0d3815] text-[#86efac] hover:text-[#fbbf24] hover:border-[#fbbf24]/50 inline-flex items-center gap-1 cursor-pointer"
                      title={isSnoozed ? 'Clear snooze' : 'Snooze alert for 15 minutes'}
                    >
                      <Clock className="w-3 h-3" />
                      {isSnoozed ? 'Unsnooze' : 'Snooze 15m'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onDeleteAlert(rule.id)}
                    className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border border-[#0d3815] text-[#86efac] hover:text-[#ff3333] hover:border-[#ef4444]/40 cursor-pointer"
                    aria-label="Delete alert rule"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Recent triggers */}
      <div className="pt-2 border-t border-[#0d3815] space-y-2">
        <div className="text-[11px] font-semibold uppercase tracking-wide text-[#a7f3d0]">
          Recent Live Triggers ({triggers.length})
        </div>

        {triggers.length === 0 ? (
          <div className="text-[11px] text-[#86efac]/70 py-3">
            No alerts have fired yet. Incoming Termux telemetry snapshots are evaluated automatically.
          </div>
        ) : (
          <div className="space-y-2 max-h-[280px] overflow-y-auto pr-1">
            {triggers.map((t) => (
              <div
                key={t.id}
                className={`rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border ${
                  t.acknowledged
                    ? 'bg-[#010402] border-[#0d3815] opacity-70'
                    : 'bg-[#1b1200] border-[#fbbf24]/50'
                }`}
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  {t.acknowledged ? (
                    <Check className="w-4 h-4 text-[#00ff66] shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-[#fbbf24] shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-[#fef08a] font-sans font-semibold truncate">
                      {t.alertName} · {t.device}
                    </div>
                    <div className="text-[11px] text-[#fde68a]/90 tabular-nums">
                      Observed {t.observedValue} (threshold {t.threshold}) ·{' '}
                      {new Date(t.timestamp).toLocaleTimeString()}
                      {t.webhookStatus ? ` · webhook: ${t.webhookStatus}` : ''}
                    </div>
                    <div className="text-[11px] text-[#d1fae5]/85">{t.summary}</div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {onAckAlert && !t.acknowledged && (
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(8);
                        onAckAlert(t.id);
                      }}
                      className="min-h-[34px] px-2.5 rounded-lg border border-[#0d3815] text-[#86efac] hover:text-[#00ff66] hover:border-[#00ff66]/45 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Ack
                    </button>
                  )}
                  {onPromoteTriggerToPlan && (
                    <button
                      type="button"
                      onClick={() => onPromoteTriggerToPlan(t)}
                      className="min-h-[34px] px-3 rounded-lg bg-[#001507] border border-[#00ff66]/45 text-[#00ff66] hover:bg-[#00ff66] hover:text-black inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <ArrowRightCircle className="w-3.5 h-3.5" />
                      Recovery Plan
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

