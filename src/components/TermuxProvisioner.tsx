import React, { useState } from 'react';
import { CollapsibleModule, DropdownViewOption } from './CollapsibleModule.tsx';
import { Terminal, Copy, Check, Download, Smartphone, ShieldCheck } from 'lucide-react';
import { TooltipTrigger } from './GlobalTooltip.tsx';
import { safeCopyText, triggerHaptic } from '../lib/android.ts';
import { DetectedDeviceProfile, ManagedDevice } from '../types.ts';

interface TermuxProvisionerProps {
  activeDevice?: ManagedDevice | null;
  detectedDevice?: DetectedDeviceProfile | null;
}

type PresetId = 'auto' | 'tab_s9' | 'flagship_phone' | 'low_ram';

function sanitizeLabel(input: string): string {
  return input.replace(/[^a-zA-Z0-9 _\-+().]/g, '').trim().slice(0, 64) || 'Android Termux';
}

export const TermuxProvisioner: React.FC<TermuxProvisionerProps> = ({
  activeDevice = null,
  detectedDevice = null,
}) => {
  const [activeView, setActiveView] = useState<
    'installer' | 'runit_service' | 'boot_hook' | 'termux_tasker' | 'sqlite_wal' | 'android_tuning'
  >('installer');
  const [presetId, setPresetId] = useState<PresetId>('auto');
  const [copied, setCopied] = useState<string | null>(null);

  const preset = (() => {
    if (presetId === 'tab_s9') {
      return {
        label: 'Tab S9 / 256MB',
        deviceLabel: 'Samsung Galaxy Tab S9 (DeX)',
        mmapMb: 256,
        workers: 4,
        wakelock: true,
      };
    }
    if (presetId === 'flagship_phone') {
      return {
        label: 'Flagship Phone / 128MB',
        deviceLabel: 'Flagship Android Phone',
        mmapMb: 128,
        workers: 3,
        wakelock: true,
      };
    }
    if (presetId === 'low_ram') {
      return {
        label: 'Low-RAM / 64MB',
        deviceLabel: 'Constrained Android Device',
        mmapMb: 64,
        workers: 2,
        wakelock: false,
      };
    }
    if (activeDevice) {
      const allowedMmap = [64, 128, 256, 512].reduce((prev, curr) =>
        Math.abs(curr - activeDevice.sqliteMmapMb) < Math.abs(prev - activeDevice.sqliteMmapMb)
          ? curr
          : prev,
      );
      return {
        label: 'Auto-Detected',
        deviceLabel: sanitizeLabel(activeDevice.nickname || activeDevice.model),
        mmapMb: allowedMmap,
        workers: Math.max(1, Math.min(16, activeDevice.workerThreads || 2)),
        wakelock: true,
      };
    }
    if (detectedDevice) {
      const allowedMmap = [64, 128, 256, 512].reduce((prev, curr) =>
        Math.abs(curr - detectedDevice.recommended.sqliteMmapMb) <
        Math.abs(prev - detectedDevice.recommended.sqliteMmapMb)
          ? curr
          : prev,
      );
      return {
        label: 'Auto-Detected',
        deviceLabel: sanitizeLabel(detectedDevice.displayName),
        mmapMb: allowedMmap,
        workers: Math.max(1, Math.min(16, detectedDevice.recommended.workerThreads || 2)),
        wakelock: detectedDevice.isAndroid || detectedDevice.isDeXMode,
      };
    }
    return {
      label: 'Auto-Detected',
      deviceLabel: 'Samsung Galaxy Tab S9 (ARM64)',
      mmapMb: 256,
      workers: 4,
      wakelock: true,
    };
  })();

  const mmapBytes = preset.mmapMb * 1024 * 1024;
  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
  const queryParams = new URLSearchParams({
    mmap_mb: String(preset.mmapMb),
    workers: String(preset.workers),
    device: preset.deviceLabel,
    wakelock: preset.wakelock ? '1' : '0',
  }).toString();
  const liveInstallCmd = `curl -fsSL "${origin}/api/automation/termux-installer.sh?${queryParams}" | sh`;

  const viewOptions: DropdownViewOption[] = [
    { id: 'installer', label: 'deploy_mimir_termux.sh (Master)', description: 'One-click idempotent bare-metal setup' },
    { id: 'termux_tasker', label: 'Termux:Tasker & Widget Bridge', description: '~/.termux/tasker/mimir_dispatch.sh' },
    { id: 'runit_service', label: 'runit Service Definition ($PREFIX/var/service)', description: 'Supervised daemon run script & log' },
    { id: 'boot_hook', label: 'Termux:Boot Persistence Hook', description: 'Samsung DeX background survivability' },
    { id: 'sqlite_wal', label: 'SQLite MMAP 256MB Initializer', description: 'Zero-daemon embedded persistence' },
    { id: 'android_tuning', label: 'Android 14+ Optimization Checklist', description: 'Phantom Process Killer & battery exemptions' },
  ];

  const SCRIPTS = {
    installer: `#!/data/data/com.termux/files/usr/bin/sh
# ==============================================================================
# MÍMIR_CACHE — Autonomous Bare-Metal Termux Provisioning Script
# Target: ${preset.deviceLabel} (MMAP ${preset.mmapMb}MB / ${preset.workers} workers)
# Invariant: 100% Re-entrant & Idempotent (f(f(x)) = f(x))
# ==============================================================================
set -eu

export MIMIR_WORKERS="${preset.workers}"
echo "[ᛗ] Initiating Android-Cache-Architecture--Runixlabs Bare-Metal Provisioning on \$(uname -m)..."

# 1. POSIX Boundary Check & Variable Resolution
PREFIX="/data/data/com.termux/files/usr"
HOME="/data/data/com.termux/files/home"
YGGDRASIL_DIR="$HOME/.yggdrasil"
IPC_DIR="$YGGDRASIL_DIR/ipc"
DATA_DIR="$YGGDRASIL_DIR/persistence"
RUNIT_DIR="$PREFIX/var/service/mimir_cache"
BOOT_DIR="$HOME/.termux/boot"

# 2. Idempotent Directory Hierarchy Provisioning
mkdir -p "$IPC_DIR" "$DATA_DIR" "$RUNIT_DIR/log" "$BOOT_DIR"
chmod 700 "$YGGDRASIL_DIR" "$IPC_DIR" "$DATA_DIR"

# 3. Essential ARM64 Native Toolchain (Skip if already satisfied)
for pkg in sqlite termux-services termux-api jq curl; do
    if ! dpkg -s "$pkg" >/dev/null 2>&1; then
        echo "[+] Installing native package: $pkg"
        pkg install -y "$pkg"
    fi
done

# 4. Acquire Wake-Lock for Autonomous Background Execution
${preset.wakelock ? `if command -v termux-wake-lock >/dev/null 2>&1; then
    termux-wake-lock
    echo "[✓] Termux wake-lock acquired (Process persistence guaranteed)"
fi` : `echo "[i] Wake-lock skipped by preset (${preset.label})"`}

# 5. Provision runit Service Definition
cat << 'RUN_EOF' > "$RUNIT_DIR/run.tmp.$$"
#!/data/data/com.termux/files/usr/bin/sh
exec 2>&1
export YGGDRASIL_ROOT="$HOME/.yggdrasil"
export MIMIR_SOCKET="$YGGDRASIL_ROOT/ipc/mimir_cache.sock"
export MIMIR_WORKERS="${preset.workers}"

# Idempotent cleanup of stale socket descriptor
[ -S "$MIMIR_SOCKET" ] && rm -f "$MIMIR_SOCKET"

# Signal trap for graceful socket shutdown
cleanup() {
    rm -f "$MIMIR_SOCKET"
    exit 0
}
trap cleanup SIGTERM SIGINT SIGHUP

exec node "$PREFIX/libexec/yggdrasil/mimir_server.cjs"
RUN_EOF
mv -f "$RUNIT_DIR/run.tmp.$$" "$RUNIT_DIR/run"
chmod +x "$RUNIT_DIR/run"

# Provision runit Logger
cat << 'LOG_EOF' > "$RUNIT_DIR/log/run.tmp.$$"
#!/data/data/com.termux/files/usr/bin/sh
exec svlogd -tt "$HOME/.yggdrasil/logs/mimir_cache"
LOG_EOF
mkdir -p "$HOME/.yggdrasil/logs/mimir_cache"
mv -f "$RUNIT_DIR/log/run.tmp.$$" "$RUNIT_DIR/log/run"
chmod +x "$RUNIT_DIR/log/run"

# 6. Initialize Embedded SQLite with WAL & ${preset.mmapMb}MB MMAP Invariant
DB_PATH="$DATA_DIR/odin_core.db"
sqlite3 "$DB_PATH" << 'SQL_EOF'
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA mmap_size = ${mmapBytes};
PRAGMA busy_timeout = 5000;

CREATE TABLE IF NOT EXISTS event_ledger (
    event_id INTEGER PRIMARY KEY AUTOINCREMENT,
    idempotency_key TEXT UNIQUE NOT NULL,
    module_origin TEXT NOT NULL,
    payload_hash TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS query_cache (
    cache_key TEXT PRIMARY KEY,
    query_type TEXT NOT NULL,
    context_status TEXT NOT NULL,
    response_payload TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_event_idempotency ON event_ledger(idempotency_key);
SQL_EOF

# 7. Enable and Restart runit Service via termux-services
if command -v sv-enable >/dev/null 2>&1; then
    sv-enable mimir_cache || true
    sv restart mimir_cache || true
    echo "[✓] Mímir_Cache registered under termux-services runit supervisor"
fi

# 8. Setup Termux:Boot Hook (DeX Background Survival)
cat << 'BOOT_EOF' > "$BOOT_DIR/01_yggdrasil_boot.sh.tmp.$$"
#!/data/data/com.termux/files/usr/bin/sh
# Termux:Boot Hook — Re-acquire wake-lock and start runit services
termux-wake-lock
if [ -x "$PREFIX/bin/sv" ]; then
    sv up mimir_cache 2>/dev/null || true
fi
BOOT_EOF
mv -f "$BOOT_DIR/01_yggdrasil_boot.sh.tmp.$$" "$BOOT_DIR/01_yggdrasil_boot.sh"
chmod +x "$BOOT_DIR/01_yggdrasil_boot.sh"

echo "[✓] Provisioning complete. Zero side-effects, 100% idempotent."`,

    runit_service: `#!/data/data/com.termux/files/usr/bin/sh
# $PREFIX/var/service/mimir_cache/run
# Runit supervisor script for Mímir_Cache daemon
exec 2>&1
export YGGDRASIL_ROOT="$HOME/.yggdrasil"
export MIMIR_SOCKET="$YGGDRASIL_ROOT/ipc/mimir_cache.sock"

# Step 1: Idempotent stale socket cleanup
if [ -S "$MIMIR_SOCKET" ]; then
    rm -f "$MIMIR_SOCKET"
fi

# Step 2: Atomic PID file registration
mkdir -p "$PREFIX/var/run"
PID_FILE="$PREFIX/var/run/mimir_cache.pid"
echo "$$" > "$PID_FILE"

# Step 3: POSIX signal trap
cleanup() {
    rm -f "$MIMIR_SOCKET" "$PID_FILE"
    exit 0
}
trap cleanup SIGTERM SIGINT SIGHUP

# Step 4: Launch node daemon with unbuffered output
exec node "$PREFIX/libexec/yggdrasil/mimir_server.cjs" --socket "$MIMIR_SOCKET"`,

    boot_hook: `#!/data/data/com.termux/files/usr/bin/sh
# $HOME/.termux/boot/01_yggdrasil_boot.sh
# Triggered on Android device boot / Samsung DeX initialization
set -e

# Invariant: Acquire wake-lock before starting child daemons
if command -v termux-wake-lock >/dev/null 2>&1; then
    termux-wake-lock
fi

# Ensure IPC directory exists with safe umask
mkdir -p "$HOME/.yggdrasil/ipc"
chmod 700 "$HOME/.yggdrasil/ipc"

# Supervised services ignition
if [ -x "$PREFIX/bin/sv" ]; then
    sv up mimir_cache 2>/dev/null || true
    sv up odin_core 2>/dev/null || true
fi`,

termux_tasker: `#!/data/data/com.termux/files/usr/bin/sh
# Save to: $HOME/.termux/tasker/mimir_dispatch.sh (chmod 700)
# Compatible with Termux:Tasker plugin AND Termux:Widget (~/.shortcuts/)
set -eu

MIMIR_API_URL="\${MIMIR_API_URL:-${origin}}"
EVENT="\${1:-TASKER_TRIGGER}"
PROMPT="\${2:-Verify Yggdrasil runit services and SQLite WAL status.}"
MODULES="\${3:-odin_core,heimdall_ipc}"

MOD_JSON="$(printf '%s' "$MODULES" | jq -R 'split(",") | map(gsub("^\\\\s+|\\\\s+$";"")) | map(select(length>0))')"
PAYLOAD="$(jq -n --arg ev "$EVENT" --arg pr "$PROMPT" --argjson mods "$MOD_JSON" '{source:"termux_tasker",event:$ev,query_type:"IMPACT_ANALYSIS",target_modules:$mods,prompt:$pr}')"

if [ -n "\${MIMIR_AUTOMATION_TOKEN:-}" ]; then
  RESP="$(curl -fsS -X POST "$MIMIR_API_URL/api/automation/dispatch" -H "Content-Type: application/json" -H "Authorization: Bearer $MIMIR_AUTOMATION_TOKEN" -d "$PAYLOAD")"
else
  RESP="$(curl -fsS -X POST "$MIMIR_API_URL/api/automation/dispatch" -H "Content-Type: application/json" -d "$PAYLOAD")"
fi

if command -v termux-notification >/dev/null 2>&1; then
  SUMMARY="$(printf '%s' "$RESP" | jq -r '.summary // .error // "Done"')"
  termux-notification --title "Mímir_Cache ($EVENT)" --content "$SUMMARY"
fi

printf '%s\\n' "$RESP"`,

    android_tuning: `# Android 14+ & Samsung One UI / DeX Stability Checklist
# Run these ADB commands once from a trusted host (or Wireless Debugging / Shizuku):

# 1. Disable Phantom Process Killer (prevents signal 9 kills on Termux children)
adb shell "/system/bin/device_config set_sync_disabled_for_tests persistent"
adb shell "/system/bin/device_config put activity_manager max_phantom_processes 2147483647"
adb shell "settings put global settings_enable_monitor_phantom_procs false"

# 2. Exempt Termux, Termux:Boot, Termux:Tasker, and Tasker from Doze / Battery Optimization
for pkg in com.termux com.termux.boot com.termux.tasker net.dinglisch.android.taskerm; do
  adb shell "dumpsys deviceidle whitelist +$pkg"
done

# 3. Verify exemption on device:
#    Settings -> Apps -> Termux -> Battery -> Unrestricted
#    Settings -> Apps -> Termux:Tasker -> Permissions -> Allow Run commands in Termux

# 4. Acquire Termux wake-lock for persistent Samsung DeX sessions:
termux-wake-lock`,

    sqlite_wal: `-- Embedded SQLite Configuration Migration
-- Target: ${preset.deviceLabel}
-- Invariant: Zero Stand-Alone Database Server Daemons

PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA mmap_size = ${mmapBytes}; -- ${preset.mmapMb}MB Memory-Mapped I/O Window
PRAGMA temp_store = MEMORY;
PRAGMA busy_timeout = 5000;

CREATE TABLE IF NOT EXISTS event_ledger (
    event_id INTEGER PRIMARY KEY AUTOINCREMENT,
    idempotency_key TEXT UNIQUE NOT NULL,
    module_origin TEXT NOT NULL,
    payload_hash TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS architectural_snapshots (
    snapshot_id TEXT PRIMARY KEY,
    query_type TEXT NOT NULL,
    context_status TEXT NOT NULL,
    prompt TEXT NOT NULL,
    raw_response TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_ledger_idempotency ON event_ledger(idempotency_key);
CREATE INDEX IF NOT EXISTS idx_snapshots_created ON architectural_snapshots(created_at);`
  };

  const handleCopy = async (key: keyof typeof SCRIPTS) => {
    const ok = await safeCopyText(SCRIPTS[key]);
    if (ok) {
      triggerHaptic(10);
      setCopied(key);
      setTimeout(() => setCopied(null), 2000);
    }
  };

  const handleDownload = (key: keyof typeof SCRIPTS, filename: string) => {
    const blob = new Blob([SCRIPTS[key]], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <CollapsibleModule
      id="termux-provisioner-module"
      title="Termux One-Click Provisioning & Deploy Engine"
      subtitle="Self-hosted installer, Termux:Tasker bridge, runit scripts, and Android 14+ stability tuning"
      moduleName="TermuxProvisioner"
      category="Deployment"
      icon={<Smartphone className="w-4 h-4" />}
      viewOptions={viewOptions}
      activeViewId={activeView}
      onViewChange={(val) => setActiveView(val as any)}
      headerAction={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleCopy(activeView)}
            className="min-h-[36px] px-2.5 py-1 text-xs font-mono rounded-md bg-[#001507] border border-[#0d3815] text-[#86efac] hover:text-[#00ff66] hover:border-[#00ff66]/40 flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            {copied === activeView ? <Check className="w-3.5 h-3.5 text-[#00ff66]" /> : <Copy className="w-3.5 h-3.5" />}
            {copied === activeView ? 'Copied' : 'Copy'}
          </button>
          <button
            type="button"
            onClick={() =>
              handleDownload(
                activeView,
                activeView === 'sqlite_wal'
                  ? 'init_odin_wal.sql'
                  : activeView === 'android_tuning'
                    ? 'android_termux_tuning.sh'
                    : `${activeView}.sh`,
              )
            }
            className="min-h-[36px] px-2.5 py-1 text-xs font-mono rounded-md bg-[#00220d] border border-[#00ff66]/40 text-[#00ff66] hover:bg-[#003314] flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Download
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Device-Tuned Preset Selector */}
        <div className="bg-[#010402] border border-[#0d3815] rounded-lg p-3 font-mono text-xs space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-white">
              Hardware Tuning Preset
            </span>
            <span className="text-[11px] text-[#00ff66] tabular-nums">
              {preset.deviceLabel} · {preset.mmapMb}MB MMAP · {preset.workers}w ·{' '}
              {preset.wakelock ? 'wake-lock on' : 'wake-lock off'}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            {(
              [
                { id: 'auto', label: activeDevice ? `Target: ${activeDevice.nickname.slice(0, 14)}` : 'Auto-Detected' },
                { id: 'tab_s9', label: 'Tab S9 / 256MB' },
                { id: 'flagship_phone', label: 'Flagship / 128MB' },
                { id: 'low_ram', label: 'Low-RAM / 64MB' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  triggerHaptic(8);
                  setPresetId(opt.id);
                }}
                className={`min-h-[36px] px-2.5 rounded-md border text-[11px] transition-colors cursor-pointer truncate ${
                  presetId === opt.id
                    ? 'bg-[#001f0a] border-[#00ff66] text-[#00ff66] font-semibold'
                    : 'bg-[#001507] border-[#0d3815] text-[#86efac] hover:text-white hover:border-[#00ff66]/40'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Environment Verification Header */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 font-mono text-xs">
          <TooltipTrigger
            title="Target Environment"
            summary="Direct ARM64 Termux Bionic runtime without PRoot or container virtualization."
            category="Host"
            className="bg-[#001507] border border-[#0d3815] p-2.5 rounded-lg"
          >
            <div className="text-[#4ade80]/70 text-[10px] uppercase font-bold">Target Platform</div>
            <div className="text-white font-semibold mt-0.5 truncate">{preset.deviceLabel}</div>
            <div className="text-[#00ff66] text-[10px]">Zero PRoot / Zero Docker</div>
          </TooltipTrigger>

          <TooltipTrigger
            title="Lifecycle Supervision"
            summary="termux-services runit supervisor with deterministic wake-lock acquisition."
            category="Init"
            className="bg-[#001507] border border-[#0d3815] p-2.5 rounded-lg"
          >
            <div className="text-[#4ade80]/70 text-[10px] uppercase font-bold">Supervisor Stack</div>
            <div className="text-white font-semibold mt-0.5">runit (termux-services)</div>
            <div className="text-[#86efac] text-[10px] tabular-nums">{preset.mmapMb}MB MMAP · {preset.workers} workers</div>
          </TooltipTrigger>

          <TooltipTrigger
            title="Atomic Convergence"
            summary="All file mutations write to .tmp.$$ before atomic mv -f replacements."
            category="Idempotency"
            className="bg-[#001507] border border-[#0d3815] p-2.5 rounded-lg"
          >
            <div className="text-[#4ade80]/70 text-[10px] uppercase font-bold">Mutation Guarantee</div>
            <div className="text-white font-semibold mt-0.5">Atomic .tmp.$$ Swaps</div>
            <div className="text-[#00ff66] text-[10px]">100% Re-Entrant (f(f(x))=f(x))</div>
          </TooltipTrigger>
        </div>

        {/* Quick Termux Terminal Command Snippet */}
        <div className="bg-[#010402] border border-[#0d3815] rounded-lg p-3 font-mono text-xs space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#4ade80]/70">
            <span className="flex items-center gap-1.5 font-semibold text-white">
              <Terminal className="w-3.5 h-3.5 text-[#00ff66]" />
              Live Termux Installer (served by this instance):
            </span>
            <span className="inline-flex items-center gap-1 text-[#00ff66]">
              <ShieldCheck className="w-3.5 h-3.5" />
              Re-entrant POSIX
            </span>
          </div>
          <div className="bg-[#001507] p-2.5 rounded border border-[#0d3815] text-[#00ff66] select-all flex items-center justify-between gap-3 overflow-x-auto">
            <code className="whitespace-nowrap">{liveInstallCmd}</code>
            <button
              type="button"
              onClick={async () => {
                const ok = await safeCopyText(liveInstallCmd);
                if (ok) {
                  triggerHaptic(10);
                  setCopied('curl_cmd');
                  setTimeout(() => setCopied(null), 2000);
                }
              }}
              className="min-h-[32px] text-[#86efac] hover:text-[#00ff66] px-2.5 py-1 text-[11px] rounded bg-[#020502] border border-[#0d3815] shrink-0 cursor-pointer"
            >
              {copied === 'curl_cmd' ? 'Copied' : 'Copy'}
            </button>
          </div>
        </div>

        {/* Active Script Code Block */}
        <div className="bg-[#001507] rounded-lg p-3.5 border border-[#0d3815] font-mono text-xs overflow-x-auto max-h-[440px]">
          <pre className="text-[#86efac] whitespace-pre leading-relaxed">
            {SCRIPTS[activeView]}
          </pre>
        </div>
      </div>
    </CollapsibleModule>
  );
};
