import { LiveDeviceTelemetry, ManagedDevice } from '../types.ts';

export interface DeviceDriftItem {
  id: string;
  severity: 'warn' | 'critical';
  field: string;
  expected: string;
  observed: string;
  fixCmd: string;
}

export interface DeviceDriftReport {
  device: ManagedDevice;
  liveMatch: LiveDeviceTelemetry | null;
  status: 'healthy' | 'drifted' | 'critical' | 'offline';
  items: DeviceDriftItem[];
}

export function findMatchingTelemetry(
  device: ManagedDevice,
  liveLatest: LiveDeviceTelemetry | null,
): LiveDeviceTelemetry | null {
  if (!liveLatest) return null;
  const liveName = liveLatest.device.toLowerCase();
  const model = device.model.toLowerCase();
  const nick = device.nickname.toLowerCase();
  if (
    liveName.includes(model) ||
    liveName.includes(nick) ||
    (model.includes(liveName) && liveName.length > 3)
  ) {
    return liveLatest;
  }
  return null;
}

export function evaluateDeviceDrift(
  device: ManagedDevice,
  liveLatest: LiveDeviceTelemetry | null,
): DeviceDriftReport {
  const match = findMatchingTelemetry(device, liveLatest);
  if (!match) {
    return { device, liveMatch: null, status: 'offline', items: [] };
  }

  const items: DeviceDriftItem[] = [];

  if (match.wakelock_held === false) {
    items.push({
      id: 'wakelock',
      severity: 'warn',
      field: 'Wake-Lock',
      expected: 'Held (persistent)',
      observed: 'Released',
      fixCmd: 'termux-wake-lock',
    });
  }

  const downDaemons = match.daemons.filter((d) => d.state === 'down' || d.state === 'finish');
  for (const d of downDaemons) {
    const safeName = d.name.replace(/[^a-zA-Z0-9_\-]/g, '');
    items.push({
      id: `daemon_${safeName}`,
      severity: 'critical',
      field: `Daemon ${safeName}`,
      expected: 'run',
      observed: d.state,
      fixCmd: `sv restart ${safeName} || sv up ${safeName}`,
    });
  }

  if (match.wal_size_kb !== undefined && match.wal_size_kb > 65536) {
    items.push({
      id: 'wal_bloat',
      severity: 'warn',
      field: 'SQLite WAL Size',
      expected: '≤ 65536 KB',
      observed: `${match.wal_size_kb} KB`,
      fixCmd: `sqlite3 "$HOME/.yggdrasil/persistence/odin_core.db" "PRAGMA wal_checkpoint(TRUNCATE);"`,
    });
  }

  if (match.temp_c !== undefined && match.temp_c > 42) {
    items.push({
      id: 'thermal',
      severity: 'warn',
      field: 'Thermal',
      expected: '≤ 42.0°C',
      observed: `${match.temp_c.toFixed(1)}°C`,
      fixCmd: 'echo "[i] Thermal high — inspect CPU load with top -bn1 | head -n 15"',
    });
  }

  if (match.battery_pct !== undefined && match.battery_pct < 15 && !match.charging) {
    items.push({
      id: 'battery',
      severity: 'warn',
      field: 'Battery',
      expected: '≥ 15% or charging',
      observed: `${match.battery_pct}% discharging`,
      fixCmd: 'echo "[i] Low battery — plug in charger or pause background sync daemons"',
    });
  }

  if (device.abi && match.abi && !match.abi.toLowerCase().includes(device.abi.toLowerCase().slice(0, 5))) {
    items.push({
      id: 'abi_mismatch',
      severity: 'warn',
      field: 'ABI Architecture',
      expected: device.abi,
      observed: match.abi,
      fixCmd: 'uname -m && getprop ro.product.cpu.abi',
    });
  }

  const hasCritical = items.some((i) => i.severity === 'critical');
  const status = hasCritical ? 'critical' : items.length > 0 ? 'drifted' : 'healthy';
  return { device, liveMatch: match, status, items };
}

export function buildDriftFixScript(report: DeviceDriftReport): string {
  const safeNick = report.device.nickname.replace(/[^a-zA-Z0-9 _\-+().]/g, '').slice(0, 64) || 'device';
  const lines = report.items.map(
    (item) => `echo "[+] Fixing ${item.field} (observed: ${item.observed})"\n${item.fixCmd}`,
  );
  return `#!/data/data/com.termux/files/usr/bin/sh
# Android-Cache-Architecture--Runixlabs Drift Remediation Script for: ${safeNick}
# Generated: ${new Date().toISOString()}
set -eu

${lines.length > 0 ? lines.join('\n\n') : 'echo "[✓] No drift detected."'}

echo "[✓] Drift remediation completed."
`;
}
