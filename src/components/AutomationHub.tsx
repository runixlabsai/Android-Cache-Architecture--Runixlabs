import React, { useEffect, useMemo, useState } from 'react';
import {
  Workflow,
  Play,
  Plus,
  Trash2,
  Copy,
  Check,
  Download,
  ToggleLeft,
  ToggleRight,
  Send,
  ShieldCheck,
  Terminal,
  Smartphone,
  Webhook,
  X,
  FileJson,
  Radio,
  Plug,
  Lock,
} from 'lucide-react';
import {
  AutomationEventEntry,
  AutomationFramework,
  AutomationRule,
  AutomationTriggerType,
  McpServerInfo,
  QueryType,
} from '../types.ts';
import { CollapsibleModule, DropdownViewOption } from './CollapsibleModule.tsx';
import { buildAdbIntentCommand, buildDeepLinkUrl, safeCopyText, triggerHaptic } from '../lib/android.ts';
import { McpControlsPanel } from './McpControlsPanel.tsx';

interface AutomationHubProps {
  rules: AutomationRule[];
  availableDaemons: string[];
  isCloudSynced: boolean;
  tokenConfigured: boolean;
  hmacConfigured?: boolean;
  onCreateRule: (input: {
    name: string;
    triggerType: AutomationTriggerType;
    framework: AutomationFramework;
    queryType: QueryType;
    targetModules: string[];
    prompt: string;
    enabled?: boolean;
  }) => Promise<void>;
  onToggleRule: (id: string, enabled: boolean) => Promise<void>;
  onRunRule: (rule: AutomationRule) => Promise<void>;
  onDeleteRule: (id: string) => Promise<void>;
}

const TRIGGER_LABELS: Record<AutomationTriggerType, string> = {
  BOOT: 'Device Boot',
  LOW_BATTERY: 'Low Battery (<15%)',
  SOCKET_CRASH: 'Socket Crash',
  SCHEDULE: 'Scheduled Cron',
  SHARE_INTENT: 'Android Share Sheet',
  WEBHOOK: 'External Webhook',
};

const FRAMEWORK_OPTIONS: { id: AutomationFramework; label: string; desc: string }[] = [
  { id: 'tasker', label: 'Tasker', desc: 'Importable .tsk.xml HTTP task' },
  { id: 'macrodroid', label: 'MacroDroid', desc: 'Ready-to-import JSON macro' },
  { id: 'termux_tasker', label: 'Termux:Tasker', desc: 'Shell bridge for ~/.termux/tasker' },
  { id: 'adb_intent', label: 'ADB / Deep Link', desc: 'Android VIEW intents & shortcuts' },
  { id: 'home_assistant', label: 'Home Assistant', desc: 'REST command YAML snippet' },
  { id: 'webhook', label: 'Webhook / Runit', desc: 'REST, crash hook & n8n' },
  { id: 'mcp', label: 'MCP Hub', desc: 'JSON-RPC 2.0 Streamable HTTP' },
];

const STARTER_RULES: {
  name: string;
  triggerType: AutomationTriggerType;
  framework: AutomationFramework;
  queryType: QueryType;
  targetModules: string[];
  prompt: string;
}[] = [
  {
    name: 'DeX Boot Health Check',
    triggerType: 'BOOT',
    framework: 'termux_tasker',
    queryType: 'DEPENDENCY_CHECK',
    targetModules: ['odin_core', 'heimdall_ipc', 'mimir_cache'],
    prompt:
      'Verify Termux wake-lock acquisition, stale Unix Domain Socket cleanup, and runit startup ordering after Android boot or DeX launch.',
  },
  {
    name: 'Low Battery Thermal Audit',
    triggerType: 'LOW_BATTERY',
    framework: 'tasker',
    queryType: 'IMPACT_ANALYSIS',
    targetModules: ['munin_telemetry', 'odin_core', 'loki_hound'],
    prompt:
      'Recommend safe non-essential daemon throttling and SQLite WAL checkpoint commands when battery drops below 15% on Galaxy Tab S9.',
  },
  {
    name: 'IPC Socket Recovery Plan',
    triggerType: 'SOCKET_CRASH',
    framework: 'webhook',
    queryType: 'IMPACT_ANALYSIS',
    targetModules: ['heimdall_ipc', 'odin_core', 'freya_sync'],
    prompt:
      'Generate atomic POSIX recovery steps for a crashed heimdall_ipc.sock socket with zero WAL data loss.',
  },
];

export const AutomationHub: React.FC<AutomationHubProps> = ({
  rules,
  availableDaemons,
  isCloudSynced,
  tokenConfigured,
  hmacConfigured = false,
  onCreateRule,
  onToggleRule,
  onRunRule,
  onDeleteRule,
}) => {
  const [activeTab, setActiveTab] = useState<'playbooks' | 'integrations' | 'mcp' | 'events'>('playbooks');
  const [selectedFramework, setSelectedFramework] = useState<AutomationFramework>('tasker');
  const [events, setEvents] = useState<AutomationEventEntry[]>([]);
  const [sseConnected, setSseConnected] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [testingWebhook, setTestingWebhook] = useState(false);
  const [testFeedback, setTestFeedback] = useState<string | null>(null);
  const [mcpInfo, setMcpInfo] = useState<McpServerInfo | null>(null);
  const [mcpLoading, setMcpLoading] = useState(false);
  const [mcpTestResult, setMcpTestResult] = useState<{
    ok: boolean;
    message: string;
    latencyMs?: number;
  } | null>(null);
  const [testingMcp, setTestingMcp] = useState(false);

  // Composer state
  const [isComposing, setIsComposing] = useState(false);
  const [name, setName] = useState('');
  const [triggerType, setTriggerType] = useState<AutomationTriggerType>('BOOT');
  const [framework, setFramework] = useState<AutomationFramework>('tasker');
  const [queryType, setQueryType] = useState<QueryType>('IMPACT_ANALYSIS');
  const [selectedModules, setSelectedModules] = useState<string[]>(['odin_core', 'heimdall_ipc']);
  const [prompt, setPrompt] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://your-mimir-host';

  // Live SSE feed of real automation events
  useEffect(() => {
    let es: EventSource | null = null;
    try {
      es = new EventSource('/api/automation/events/stream');
      es.addEventListener('open', () => setSseConnected(true));
      es.addEventListener('snapshot', (ev: MessageEvent) => {
        try {
          const data = JSON.parse(ev.data);
          if (Array.isArray(data.events)) setEvents(data.events);
        } catch {}
      });
      es.addEventListener('automation', (ev: MessageEvent) => {
        try {
          const item = JSON.parse(ev.data) as AutomationEventEntry;
          setEvents((prev) => [item, ...prev.filter((e) => e.id !== item.id)].slice(0, 40));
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

  // Fetch MCP Hub server metadata
  useEffect(() => {
    setMcpLoading(true);
    fetch('/api/mcp/info')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setMcpInfo(data as McpServerInfo);
      })
      .catch(() => {})
      .finally(() => setMcpLoading(false));
  }, []);

  const viewOptions: DropdownViewOption[] = [
    { id: 'playbooks', label: `Playbooks (${rules.length})`, description: 'Saved automation triggers & actions' },
    { id: 'integrations', label: 'Framework Blueprints', description: 'Tasker, MacroDroid, Termux, ADB, HA' },
    { id: 'mcp', label: 'MCP Server', description: 'Streamable HTTP & stdio bridge for MCP hubs' },
    { id: 'events', label: `Live Event Feed (${events.length})`, description: 'Real-time automation, MCP & telemetry bus' },
  ];

  const handleCopy = async (key: string, text: string) => {
    const ok = await safeCopyText(text);
    if (ok) {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    }
  };

  const handleToggleModule = (mod: string) => {
    setSelectedModules((prev) =>
      prev.includes(mod) ? prev.filter((m) => m !== mod) : [...prev, mod],
    );
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !prompt.trim() || isSaving) return;
    setIsSaving(true);
    try {
      await onCreateRule({
        name: name.trim(),
        triggerType,
        framework,
        queryType,
        targetModules: selectedModules.length ? selectedModules : ['mimir_cache'],
        prompt: prompt.trim(),
        enabled: true,
      });
      triggerHaptic(15);
      setName('');
      setPrompt('');
      setIsComposing(false);
    } finally {
      setIsSaving(false);
    }
  };

  const handleTestWebhook = async () => {
    setTestingWebhook(true);
    setTestFeedback(null);
    try {
      const res = await fetch('/api/automation/webhook-test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'MimirWebUI',
        },
        body: JSON.stringify({
          source: 'android_console_test',
          event: 'PING_DISPATCH',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      triggerHaptic([10, 30, 10]);
      setTestFeedback(`Verified · key ${data.idempotency_key} · ${data.latency_ms}ms`);
      setActiveTab('events');
    } catch (err: any) {
      setTestFeedback(`Test failed: ${err?.message || 'Unable to reach server'}`);
    } finally {
      setTestingWebhook(false);
    }
  };

  const handleTestMcpHandshake = async () => {
    setTestingMcp(true);
    setMcpTestResult(null);
    const start = performance.now();
    try {
      const initRes = await fetch('/mcp', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'MimirWebUI',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: {
            protocolVersion: mcpInfo?.protocol_version || '2025-03-26',
            capabilities: {},
            clientInfo: { name: 'mimir-web-console', version: '1.0.0' },
          },
        }),
      });
      const initJson = await initRes.json();
      if (!initRes.ok || initJson.error) {
        throw new Error(initJson.error?.message || `HTTP ${initRes.status}`);
      }

      const toolsRes = await fetch('/mcp', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'MimirWebUI',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 2,
          method: 'tools/list',
          params: {},
        }),
      });
      const toolsJson = await toolsRes.json();
      if (!toolsRes.ok || toolsJson.error) {
        throw new Error(toolsJson.error?.message || `HTTP ${toolsRes.status}`);
      }

      const latencyMs = Math.max(1, Math.round(performance.now() - start));
      const toolCount = Array.isArray(toolsJson.result?.tools) ? toolsJson.result.tools.length : 0;
      const protocol = initJson.result?.protocolVersion || '2025-03-26';
      triggerHaptic([10, 25, 10]);
      setMcpTestResult({
        ok: true,
        latencyMs,
        message: `Handshake OK · protocol ${protocol} · ${toolCount} tools exposed`,
      });
    } catch (err: any) {
      setMcpTestResult({
        ok: false,
        message: `Handshake failed: ${err?.message || 'Unable to reach /mcp'}`,
      });
    } finally {
      setTestingMcp(false);
    }
  };

  const integrationSnippet = useMemo(() => {
    const deepLink = buildDeepLinkUrl({
      workspace: 'console',
      query_type: 'IMPACT_ANALYSIS',
      modules: ['heimdall_ipc', 'odin_core'],
      prompt: 'Check Unix Domain Socket health and WAL integrity.',
      autoRun: true,
    });
    const adbCmd = buildAdbIntentCommand(deepLink);
    const auditLink = buildDeepLinkUrl({ workspace: 'audit', tab: 'auditor' });

    switch (selectedFramework) {
      case 'tasker':
        return {
          title: 'Tasker HTTP Request Action (Android)',
          downloadUrl: '/api/automation/export/tasker',
          downloadLabel: 'Download .tsk.xml',
          code: `# Tasker Action: Net -> HTTP Request
Method: POST
URL: ${origin}/api/automation/dispatch
Headers:
  Content-Type: application/json
  Authorization: Bearer %MIMIR_TOKEN   # Optional if MIMIR_AUTOMATION_TOKEN is set
Body:
{
  "source": "tasker",
  "event": "DEX_WAKE_CHECK",
  "query_type": "IMPACT_ANALYSIS",
  "target_modules": ["odin_core", "heimdall_ipc"],
  "prompt": "Verify runit services and SQLite WAL status after screen wake."
}
Timeout: 30s
# Then use Variable Set / Notify with %http_data`,
        };
      case 'macrodroid':
        return {
          title: 'MacroDroid HTTP Request Blueprint',
          downloadUrl: '/api/automation/export/macrodroid',
          downloadLabel: 'Download Macro JSON',
          code: `POST ${origin}/api/automation/dispatch
Content-Type: application/json

{
  "source": "macrodroid",
  "event": "BATTERY_LOW_HOOK",
  "query_type": "IMPACT_ANALYSIS",
  "target_modules": ["munin_telemetry", "odin_core"],
  "prompt": "Recommend safe daemon throttling below 15% battery on Tab S9."
}`,
        };
      case 'termux_tasker':
        return {
          title: 'Termux:Tasker & Termux:Widget Bridge Script',
          downloadUrl: '/api/automation/export/termux_tasker',
          downloadLabel: 'Download .sh Bridge',
          code: `#!/data/data/com.termux/files/usr/bin/sh
# Save to ~/.termux/tasker/mimir_dispatch.sh (chmod 700)
set -eu
API="${origin}/api/automation/dispatch"
PAYLOAD="$(jq -n --arg pr "\${1:-Verify Yggdrasil runit and SQLite WAL status.}" \\
  '{source:"termux_tasker",event:"PLUGIN_RUN",query_type:"IMPACT_ANALYSIS",target_modules:["odin_core","heimdall_ipc"],prompt:$pr}')"
RESP="$(curl -fsS -X POST "$API" -H "Content-Type: application/json" \\
  \${MIMIR_AUTOMATION_TOKEN:+-H "Authorization: Bearer $MIMIR_AUTOMATION_TOKEN"} -d "$PAYLOAD")"
termux-notification --title "Mímir_Cache" --content "$(printf '%s' "$RESP" | jq -r '.summary // .error')"`,
        };
      case 'adb_intent':
        return {
          title: 'ADB VIEW Intents & Android Deep Links',
          downloadUrl: '',
          downloadLabel: '',
          code: `# Launch Console and auto-run Impact Analysis:
${adbCmd}

# Open Script Auditor directly from ADB or Tasker Browse URL:
${buildAdbIntentCommand(auditLink)}

# Disable Android 14 Phantom Process Killer (run once over ADB):
adb shell "/system/bin/device_config put activity_manager max_phantom_processes 2147483647"
adb shell "settings put global settings_enable_monitor_phantom_procs false"`,
        };
      case 'home_assistant':
        return {
          title: 'Home Assistant REST Command Integration',
          downloadUrl: '/api/automation/export/home_assistant',
          downloadLabel: 'Download YAML',
          code: `# configuration.yaml
rest_command:
  mimir_dispatch:
    url: "${origin}/api/automation/dispatch"
    method: POST
    headers:
      Content-Type: application/json
      Authorization: !secret mimir_automation_bearer
    payload: >
      {"source":"home_assistant","event":"{{ event | default('HA_EVENT') }}","query_type":"IMPACT_ANALYSIS","target_modules":["odin_core","heimdall_ipc"],"prompt":"{{ prompt }}"}`,
        };
      case 'mcp':
        return {
          title: 'MCP Streamable HTTP Config (mcpServers)',
          downloadUrl: '/api/mcp/bridge.mjs',
          downloadLabel: 'Download Stdio Bridge',
          code: JSON.stringify(
            {
              mcpServers: {
                mimir_cache: {
                  type: 'streamable-http',
                  url: `${origin}/mcp`,
                  headers: tokenConfigured
                    ? { Authorization: 'Bearer ${MIMIR_AUTOMATION_TOKEN}' }
                    : undefined,
                },
              },
            },
            null,
            2,
          ),
        };
      default:
        return {
          title: 'Headless REST, POSIX Hook & Runit Crash Feedback Loop',
          downloadUrl: '/api/automation/export/runit_finish',
          downloadLabel: 'Download runit finish',
          code: `# Dry-run architectural dispatch (zero token cost)
curl -sS -X POST "${origin}/api/automation/dispatch" \\
  -H "Content-Type: application/json" \\
  -d '{"source":"curl","event":"DRY_RUN","query_type":"SYSTEM_DIFF","target_modules":["odin_core"],"prompt":"Verify WAL checkpoint safety","dry_run":true}' | jq .

# Headless POSIX idempotency audit hook (returns exit_code 0 or 1)
curl -sS -X POST "${origin}/api/automation/audit-hook" \\
  -H "Content-Type: application/json" \\
  -d "$(jq -Rs '{source:"ci_hook",script:.}' deploy.sh)" | jq .

# Install automatic runit crash feedback loop (posts exit code + tail + deep-link notification)
curl -fsSL "${origin}/api/automation/export/runit_finish" -o "$PREFIX/var/service/heimdall_ipc/finish"
chmod 700 "$PREFIX/var/service/heimdall_ipc/finish"`,
        };
    }
  }, [origin, selectedFramework, tokenConfigured]);

  return (
    <CollapsibleModule
      id="automation-hub-module"
      title="Android Automation Framework Hub"
      subtitle={`Tasker, MacroDroid, Termux:Tasker, ADB Intents, and Home Assistant webhooks · ${
        isCloudSynced ? 'Playbooks synced to Firestore' : 'Local session'
      }`}
      moduleName="AutomationHub"
      category="Automation"
      icon={<Workflow className="w-4 h-4" />}
      viewOptions={viewOptions}
      activeViewId={activeTab}
      onViewChange={(val) => setActiveTab(val as any)}
      headerAction={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleTestWebhook}
            disabled={testingWebhook}
            className="min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-lg bg-[#001507] border border-[#0d3815] text-[#86efac] hover:text-[#00ff66] hover:border-[#00ff66]/40 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            {testingWebhook ? 'Testing...' : 'Test Webhook'}
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('playbooks');
              setIsComposing(true);
            }}
            className="min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#00ff66] hover:bg-[#39ff14] text-black inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            New Playbook
          </button>
        </div>
      }
    >
      <div className="space-y-4 text-xs">
        {/* Status summary strip (clean unboxed metadata) */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#0d3815] text-[#a7f3d0]/85 font-mono text-[11px]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-white">
              <Radio className={`w-3.5 h-3.5 ${sseConnected ? 'text-[#00ff66]' : 'text-[#fbbf24]'}`} />
              {sseConnected ? 'Event Stream Connected' : 'Connecting Stream'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1">
              <ShieldCheck className={`w-3.5 h-3.5 ${tokenConfigured ? 'text-[#00ff66]' : 'text-[#fbbf24]'}`} />
              {tokenConfigured ? 'Bearer Token Enforced' : 'Open Preview (Set MIMIR_AUTOMATION_TOKEN for prod)'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1">
              <Lock className={`w-3.5 h-3.5 ${hmacConfigured ? 'text-[#00ff66]' : 'text-[#4ade80]/50'}`} />
              {hmacConfigured ? 'HMAC-SHA256 Signed' : 'HMAC Optional'}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setActiveTab('mcp')}
              className="inline-flex items-center gap-1 text-[#86efac] hover:text-[#00ff66] cursor-pointer"
            >
              <Plug className="w-3.5 h-3.5" />
              MCP Hub
            </button>
            <a
              href="/api/automation/openapi.json"
              download="android-cache-architecture--runixlabs-openapi.json"
              className="inline-flex items-center gap-1 text-[#00ff66] hover:underline"
            >
              <FileJson className="w-3.5 h-3.5" />
              OpenAPI 3.1 Spec
            </a>
          </div>
        </div>

        {testFeedback && (
          <div className="px-3 py-2.5 rounded-lg bg-[#001f0a] border border-[#00ff66]/40 text-[#a7f3d0] font-mono text-[11px] flex items-center justify-between gap-2">
            <span>{testFeedback}</span>
            <button
              type="button"
              onClick={() => setTestFeedback(null)}
              className="text-white hover:text-[#00ff66] cursor-pointer"
              aria-label="Dismiss notice"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* TAB 1: Playbooks */}
        {activeTab === 'playbooks' && (
          <div className="space-y-4">
            {isComposing && (
              <form
                onSubmit={handleCreateSubmit}
                className="bg-[#001507] border border-[#00ff66]/40 rounded-xl p-4 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-white">Create Automation Playbook</span>
                  <button
                    type="button"
                    onClick={() => setIsComposing(false)}
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center text-[#86efac] hover:text-white cursor-pointer"
                    aria-label="Close playbook form"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-[#a7f3d0] mb-1">Playbook Name</label>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      maxLength={120}
                      placeholder="e.g. Morning DeX Health Audit"
                      className="w-full min-h-[40px] rounded-lg bg-[#010402] border border-[#0d3815] focus:border-[#00ff66] px-3 text-xs text-white focus:outline-none"
                      required
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] text-[#a7f3d0] mb-1">Trigger</label>
                      <select
                        value={triggerType}
                        onChange={(e) => setTriggerType(e.target.value as AutomationTriggerType)}
                        className="w-full min-h-[40px] rounded-lg bg-[#010402] border border-[#0d3815] focus:border-[#00ff66] px-2 text-xs text-white focus:outline-none"
                      >
                        {(Object.keys(TRIGGER_LABELS) as AutomationTriggerType[]).map((t) => (
                          <option key={t} value={t}>
                            {TRIGGER_LABELS[t]}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#a7f3d0] mb-1">Framework</label>
                      <select
                        value={framework}
                        onChange={(e) => setFramework(e.target.value as AutomationFramework)}
                        className="w-full min-h-[40px] rounded-lg bg-[#010402] border border-[#0d3815] focus:border-[#00ff66] px-2 text-xs text-white focus:outline-none"
                      >
                        {FRAMEWORK_OPTIONS.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] text-[#a7f3d0] mb-1">Query Type &amp; Target Daemons</label>
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {(['CONTEXT_LOOKUP', 'DEPENDENCY_CHECK', 'SYSTEM_DIFF', 'IMPACT_ANALYSIS'] as QueryType[]).map((qt) => (
                      <button
                        key={qt}
                        type="button"
                        onClick={() => setQueryType(qt)}
                        className={`min-h-[34px] px-2.5 py-1 rounded-md border font-mono text-[11px] cursor-pointer ${
                          queryType === qt
                            ? 'bg-[#00220d] border-[#00ff66] text-[#00ff66] font-semibold'
                            : 'bg-[#010402] border-[#0d3815] text-[#86efac]'
                        }`}
                      >
                        {qt}
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {availableDaemons.map((d) => {
                      const active = selectedModules.includes(d);
                      return (
                        <button
                          key={d}
                          type="button"
                          onClick={() => handleToggleModule(d)}
                          className={`min-h-[32px] px-2.5 py-1 rounded-md border font-mono text-[11px] cursor-pointer ${
                            active
                              ? 'bg-[#001f0a] border-[#00ff66]/60 text-[#00ff66]'
                              : 'bg-[#010402] border-[#0d3815] text-[#86efac]/70'
                          }`}
                        >
                          {d}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] text-[#a7f3d0] mb-1">Dispatch Prompt</label>
                  <textarea
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    rows={3}
                    maxLength={4000}
                    placeholder="Describe the architectural check or remediation to run on trigger..."
                    className="w-full rounded-lg bg-[#010402] border border-[#0d3815] focus:border-[#00ff66] p-3 text-xs text-white font-mono focus:outline-none leading-relaxed"
                    required
                  />
                </div>

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setIsComposing(false)}
                    className="min-h-[40px] px-4 rounded-lg border border-[#0d3815] text-[#86efac] hover:text-white cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSaving || !name.trim() || !prompt.trim()}
                    className="min-h-[40px] px-4 rounded-lg bg-[#00ff66] hover:bg-[#39ff14] text-black font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {isSaving ? 'Saving...' : 'Save Playbook'}
                  </button>
                </div>
              </form>
            )}

            {rules.length === 0 ? (
              <div className="bg-[#001507] border border-[#0d3815] rounded-xl p-6 text-center space-y-3">
                <Smartphone className="w-8 h-8 text-[#4ade80]/50 mx-auto" />
                <div className="text-sm font-semibold text-white">No Automation Playbooks Yet</div>
                <p className="text-xs text-[#a7f3d0]/80 max-w-md mx-auto leading-relaxed">
                  Create reusable triggers for Tasker, MacroDroid, or Termux:Tasker—or load a starter Android playbook below.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  {STARTER_RULES.map((tpl) => (
                    <button
                      key={tpl.name}
                      type="button"
                      onClick={() => onCreateRule({ ...tpl, enabled: true })}
                      className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#010402] border border-[#0d3815] hover:border-[#00ff66]/50 text-[#00ff66] font-medium cursor-pointer"
                    >
                      + {tpl.name}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                {rules.map((rule) => {
                  const deepLink = buildDeepLinkUrl({
                    workspace: 'console',
                    query_type: rule.queryType,
                    modules: rule.targetModules,
                    prompt: rule.prompt,
                    autoRun: true,
                  });
                  return (
                    <div
                      key={rule.id}
                      className={`rounded-xl border p-3.5 flex flex-col gap-3 transition-colors ${
                        rule.enabled
                          ? 'bg-[#001507] border-[#00ff66]/35'
                          : 'bg-[#010402] border-[#0d3815] opacity-75'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onToggleRule(rule.id, !rule.enabled)}
                              className="min-h-[32px] min-w-[32px] flex items-center justify-center text-[#00ff66] cursor-pointer shrink-0"
                              title={rule.enabled ? 'Disable playbook' : 'Enable playbook'}
                              aria-label={rule.enabled ? 'Disable playbook' : 'Enable playbook'}
                            >
                              {rule.enabled ? (
                                <ToggleRight className="w-5 h-5" />
                              ) : (
                                <ToggleLeft className="w-5 h-5 text-[#4ade80]/50" />
                              )}
                            </button>
                            <span className="text-sm font-semibold text-white truncate">{rule.name}</span>
                          </div>
                          <div className="text-[11px] font-mono text-[#a7f3d0]/80 flex flex-wrap items-center gap-2 pl-10 tabular-nums">
                            <span>{TRIGGER_LABELS[rule.triggerType]}</span>
                            <span aria-hidden="true">·</span>
                            <span>{FRAMEWORK_OPTIONS.find((f) => f.id === rule.framework)?.label || rule.framework}</span>
                            <span aria-hidden="true">·</span>
                            <span>{rule.queryType}</span>
                            <span aria-hidden="true">·</span>
                            <span>{rule.runCount} run{rule.runCount === 1 ? '' : 's'}</span>
                          </div>
                          <p className="text-xs text-[#d1fae5]/85 pl-10 leading-relaxed line-clamp-2">
                            {rule.prompt}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 pl-10 sm:pl-0">
                          <button
                            type="button"
                            onClick={() => handleCopy(`dl-${rule.id}`, buildAdbIntentCommand(deepLink))}
                            className="min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#010402] border border-[#0d3815] hover:border-[#00ff66]/40 text-[#86efac] hover:text-white inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                            title="Copy ADB VIEW intent command"
                          >
                            {copiedKey === `dl-${rule.id}` ? (
                              <Check className="w-3.5 h-3.5 text-[#00ff66]" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            <span className="text-[11px]">ADB</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic(12);
                              onRunRule(rule);
                            }}
                            className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#00ff66] hover:bg-[#39ff14] text-black font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                          >
                            <Play className="w-3.5 h-3.5 fill-current" />
                            Run
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteRule(rule.id)}
                            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg border border-[#0d3815] text-[#86efac] hover:text-[#ff3333] hover:border-[#ef4444]/40 cursor-pointer"
                            title="Delete playbook"
                            aria-label="Delete playbook"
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
        )}

        {/* TAB 2: Framework Blueprints */}
        {activeTab === 'integrations' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
              {FRAMEWORK_OPTIONS.map((fw) => (
                <button
                  key={fw.id}
                  type="button"
                  onClick={() => setSelectedFramework(fw.id)}
                  className={`min-h-[44px] px-3 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                    selectedFramework === fw.id
                      ? 'bg-[#001f0a] border-[#00ff66] text-[#00ff66]'
                      : 'bg-[#010402] border-[#0d3815] text-[#d1fae5] hover:border-[#00ff66]/40'
                  }`}
                >
                  <div className="font-semibold text-xs truncate">{fw.label}</div>
                  <div className="text-[11px] text-[#86efac]/70 truncate">{fw.desc}</div>
                </button>
              ))}
            </div>

            <div className="bg-[#001507] border border-[#0d3815] rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-[#0d3815] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold text-white">
                  <Terminal className="w-4 h-4 text-[#00ff66]" />
                  <span>{integrationSnippet.title}</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleCopy('snippet', integrationSnippet.code)}
                    className="min-h-[36px] px-3 py-1 rounded-lg bg-[#010402] border border-[#0d3815] text-[#86efac] hover:text-white inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedKey === 'snippet' ? (
                      <Check className="w-3.5 h-3.5 text-[#00ff66]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {copiedKey === 'snippet' ? 'Copied' : 'Copy'}
                  </button>
                  {integrationSnippet.downloadUrl && (
                    <a
                      href={integrationSnippet.downloadUrl}
                      download
                      className="min-h-[36px] px-3 py-1 rounded-lg bg-[#00ff66] hover:bg-[#39ff14] text-black font-semibold inline-flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      {integrationSnippet.downloadLabel}
                    </a>
                  )}
                </div>
              </div>
              <pre className="p-4 text-[11px] font-mono text-[#a7f3d0] overflow-x-auto leading-relaxed">
                {integrationSnippet.code}
              </pre>
            </div>
          </div>
        )}

        {/* TAB 3: MCP Hub Server */}
        {activeTab === 'mcp' && (
          <div className="space-y-4">
            <div className="bg-[#001507] border border-[#0d3815] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Plug className="w-4 h-4 text-[#00ff66]" />
                  <span className="text-sm font-semibold text-white">
                    {mcpInfo?.name || 'android-cache-architecture-runixlabs-mcp'}
                  </span>
                  <span className="text-[11px] font-mono text-[#a7f3d0]/80">
                    v{mcpInfo?.version || '2.7.0'} · Protocol {mcpInfo?.protocol_version || '2025-03-26'}
                  </span>
                </div>
                <div className="font-mono text-[11px] text-[#86efac] break-all">
                  Endpoint: <span className="text-[#00ff66]">{mcpInfo?.endpoint || `${origin}/mcp`}</span>
                  <span className="mx-2 text-[#4ade80]/50">·</span>
                  Auth:{' '}
                  <span className="text-white">
                    {mcpInfo?.auth_mode === 'bearer_and_hmac'
                      ? 'Bearer + HMAC-SHA256'
                      : mcpInfo?.auth_mode === 'bearer_token'
                        ? 'Bearer Token'
                        : 'Open Preview'}
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleTestMcpHandshake}
                  disabled={testingMcp}
                  className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#00ff66] hover:bg-[#39ff14] text-black font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  {testingMcp ? 'Testing...' : 'Test MCP Handshake'}
                </button>
                <a
                  href="/api/mcp/bridge.mjs"
                  download="android-cache-architecture--runixlabs-mcp-bridge.mjs"
                  className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#010402] border border-[#0d3815] hover:border-[#00ff66]/50 text-[#00ff66] font-medium inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  Stdio Bridge (.mjs)
                </a>
                <a
                  href="/api/automation/export/runit_finish"
                  download="runit_finish_mimir.sh"
                  className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#010402] border border-[#0d3815] hover:border-[#00ff66]/50 text-[#a7f3d0] font-medium inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  Crash Hook (.sh)
                </a>
              </div>
            </div>

            {mcpTestResult && (
              <div
                className={`px-3 py-2.5 rounded-lg border font-mono text-[11px] flex items-center justify-between gap-2 ${
                  mcpTestResult.ok
                    ? 'bg-[#001f0a] border-[#00ff66]/50 text-[#a7f3d0]'
                    : 'bg-[#260000] border-[#ef4444]/60 text-[#fecaca]'
                }`}
              >
                <span>
                  {mcpTestResult.message}
                  {mcpTestResult.latencyMs ? ` · ${mcpTestResult.latencyMs}ms` : ''}
                </span>
                <button
                  type="button"
                  onClick={() => setMcpTestResult(null)}
                  className="text-white hover:text-[#00ff66] cursor-pointer"
                  aria-label="Dismiss MCP handshake result"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* mcpServers Config Snippets */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              <div className="bg-[#001507] border border-[#0d3815] rounded-xl overflow-hidden">
                <div className="px-3.5 py-2.5 border-b border-[#0d3815] flex items-center justify-between gap-2">
                  <span className="font-semibold text-white">Streamable HTTP (mcpServers)</span>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(
                        'mcp-http',
                        JSON.stringify(
                          {
                            mcpServers: {
                              mimir_cache: {
                                type: 'streamable-http',
                                url: mcpInfo?.endpoint || `${origin}/mcp`,
                                ...(tokenConfigured
                                  ? { headers: { Authorization: 'Bearer ${MIMIR_AUTOMATION_TOKEN}' } }
                                  : {}),
                              },
                            },
                          },
                          null,
                          2,
                        ),
                      )
                    }
                    className="min-h-[32px] px-2.5 rounded border border-[#0d3815] text-[#86efac] hover:text-white inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copiedKey === 'mcp-http' ? <Check className="w-3 h-3 text-[#00ff66]" /> : <Copy className="w-3 h-3" />}
                    {copiedKey === 'mcp-http' ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <pre className="p-3 text-[11px] font-mono text-[#a7f3d0] overflow-x-auto leading-relaxed">
{JSON.stringify(
  {
    mcpServers: {
      mimir_cache: {
        type: 'streamable-http',
        url: mcpInfo?.endpoint || `${origin}/mcp`,
        ...(tokenConfigured
          ? { headers: { Authorization: 'Bearer ${MIMIR_AUTOMATION_TOKEN}' } }
          : {}),
      },
    },
  },
  null,
  2,
)}
                </pre>
              </div>

              <div className="bg-[#001507] border border-[#0d3815] rounded-xl overflow-hidden">
                <div className="px-3.5 py-2.5 border-b border-[#0d3815] flex items-center justify-between gap-2">
                  <span className="font-semibold text-white">Local Stdio Bridge (mcpServers)</span>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(
                        'mcp-stdio',
                        JSON.stringify(
                          {
                            mcpServers: {
                              mimir_cache: {
                                command: 'node',
                                args: ['mimir-mcp-bridge.mjs'],
                                env: {
                                  MIMIR_MCP_URL: mcpInfo?.endpoint || `${origin}/mcp`,
                                  MIMIR_AUTOMATION_TOKEN: '<set_in_env>',
                                },
                              },
                            },
                          },
                          null,
                          2,
                        ),
                      )
                    }
                    className="min-h-[32px] px-2.5 rounded border border-[#0d3815] text-[#86efac] hover:text-white inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copiedKey === 'mcp-stdio' ? <Check className="w-3 h-3 text-[#00ff66]" /> : <Copy className="w-3 h-3" />}
                    {copiedKey === 'mcp-stdio' ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <pre className="p-3 text-[11px] font-mono text-[#a7f3d0] overflow-x-auto leading-relaxed">
{JSON.stringify(
  {
    mcpServers: {
      mimir_cache: {
        command: 'node',
        args: ['mimir-mcp-bridge.mjs'],
        env: {
          MIMIR_MCP_URL: mcpInfo?.endpoint || `${origin}/mcp`,
          MIMIR_AUTOMATION_TOKEN: '<set_in_env>',
        },
      },
    },
  },
  null,
  2,
)}
                </pre>
              </div>
            </div>

            {/* Exposed Tools / Resources / Prompts */}
            {mcpLoading ? (
              <div className="text-[11px] font-mono text-[#86efac]/70 py-4 text-center">
                Loading MCP capability manifest...
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                <div className="bg-[#001507] border border-[#0d3815] rounded-xl p-3.5 space-y-2">
                  <div className="text-xs font-semibold text-white">
                    Tools ({mcpInfo?.tools.length || 0})
                  </div>
                  <div className="space-y-2 max-h-[240px] overflow-y-auto pr-1">
                    {(mcpInfo?.tools || []).map((t) => (
                      <div key={t.name} className="pb-2 border-b border-[#0d3815]/70 last:border-b-0 last:pb-0">
                        <div className="font-mono text-[11px] text-[#00ff66] font-semibold">{t.name}</div>
                        <div className="text-[11px] text-[#d1fae5]/80 leading-relaxed">{t.description}</div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="bg-[#001507] border border-[#0d3815] rounded-xl p-3.5 space-y-2">
                  <div className="text-xs font-semibold text-white">
                    Resources ({mcpInfo?.resources.length || 0})
                  </div>
                  <div className="space-y-2 max-h-[240px] overflow-y-auto pr-1">
                    {(mcpInfo?.resources || []).map((r) => (
                      <div key={r.uri} className="pb-2 border-b border-[#0d3815]/70 last:border-b-0 last:pb-0">
                        <div className="font-mono text-[11px] text-[#00ff66] break-all">{r.uri}</div>
                        <div className="text-[11px] text-[#d1fae5]/80 leading-relaxed">{r.description}</div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="bg-[#001507] border border-[#0d3815] rounded-xl p-3.5 space-y-2">
                  <div className="text-xs font-semibold text-white">
                    Prompts ({mcpInfo?.prompts.length || 0})
                  </div>
                  <div className="space-y-2 max-h-[240px] overflow-y-auto pr-1">
                    {(mcpInfo?.prompts || []).map((p) => (
                      <div key={p.name} className="pb-2 border-b border-[#0d3815]/70 last:border-b-0 last:pb-0">
                        <div className="font-mono text-[11px] text-[#00ff66] font-semibold">{p.name}</div>
                        <div className="text-[11px] text-[#d1fae5]/80 leading-relaxed">{p.description}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            <McpControlsPanel />
          </div>
        )}

        {/* TAB 4: Live Incoming Event Feed */}
        {activeTab === 'events' && (
          <div className="space-y-2.5">
            {events.length === 0 ? (
              <div className="bg-[#001507] border border-[#0d3815] rounded-xl p-6 text-center space-y-3">
                <Webhook className="w-8 h-8 text-[#4ade80]/50 mx-auto" />
                <div className="text-sm font-semibold text-white">No Incoming Dispatches Yet</div>
                <p className="text-xs text-[#a7f3d0]/80 max-w-md mx-auto">
                  Tap <strong>Test Webhook</strong> to send a loopback event through the live SSE bus, or point Tasker, MacroDroid, Termux, or an MCP hub at <code>/api/automation/dispatch</code> or <code>/mcp</code>.
                </p>
              </div>
            ) : (
              <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
                {events.map((ev) => (
                  <div
                    key={ev.id}
                    className="bg-[#001507] border border-[#0d3815] rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 font-mono text-[11px]"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`font-semibold ${
                            ev.status === 'ERROR'
                              ? 'text-[#ff3333]'
                              : ev.status === 'WARN'
                                ? 'text-[#fbbf24]'
                                : 'text-[#00ff66]'
                          }`}
                        >
                          {ev.status}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#4ade80] uppercase text-[10px]">
                          {ev.channel || 'automation'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="text-white font-semibold">{ev.source}</span>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#a7f3d0]">{ev.event}</span>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#86efac]/70 tabular-nums">
                          {new Date(ev.timestamp).toLocaleTimeString()}
                        </span>
                      </div>
                      <p className="text-[#d1fae5] font-sans text-xs leading-relaxed">
                        {ev.summary}
                      </p>
                    </div>
                    <div className="text-[11px] text-[#86efac]/80 tabular-nums shrink-0 sm:text-right">
                      <div>exit {ev.exit_code} · {ev.latency_ms}ms</div>
                      <div className="text-[#00ff66]/80">{ev.idempotency_key}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </CollapsibleModule>
  );
};
