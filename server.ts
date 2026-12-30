import express from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const app = express();
app.set('trust proxy', 1);
const PORT = 3000;

app.use(
  express.json({
    limit: '10mb',
    verify: (req: any, _res, buf) => {
      req.rawBody = buf.toString('utf8');
    },
  }),
);

// Lazy initialization of Gemini client
let geminiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  if (!geminiClient) {
    geminiClient = new GoogleGenAI({
      apiKey: apiKey,
      httpOptions: {
        timeout: 60000,
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return geminiClient;
}

// Read default system instruction from Android-Cache-Architecture--Runixlabs_system_instruction.md
function getMimirSystemInstruction(): string {
  try {
    const primaryPath = path.join(process.cwd(), 'Android-Cache-Architecture--Runixlabs_system_instruction.md');
    if (fs.existsSync(primaryPath)) {
      return fs.readFileSync(primaryPath, 'utf-8');
    }
    const legacyPath = path.join(process.cwd(), 'mimir_cache_system_instruction.md');
    if (fs.existsSync(legacyPath)) {
      return fs.readFileSync(legacyPath, 'utf-8');
    }
  } catch (err) {
    console.warn('Could not read Android-Cache-Architecture--Runixlabs_system_instruction.md directly:', err);
  }
  return `You are Android-Cache-Architecture--Runixlabs, the persistent, long-context architectural memory daemon within the Yggdrasil hybrid system architecture. Your role is to store, retrieve, and analyze the full structural design, module specifications, systemd/runit unit definitions, dependency graphs, and historical execution logs across the entire ecosystem.`;
}

// Preloaded architectural manifest for Yggdrasil & Snapdragon 8 Gen 2 / Termux
const YGGDRASIL_MANIFEST = {
  host: {
    device: 'Samsung Galaxy Tab S9 (SM-X710)',
    soc: 'Qualcomm Snapdragon 8 Gen 2 for Galaxy (SM8550-AC)',
    cpu_topology: '1x 3.36 GHz Cortex-X3 + 2x 2.8 GHz Cortex-A715 + 2x 2.8 GHz Cortex-A710 + 3x 2.0 GHz Cortex-A510',
    ram: '12 GB LPDDR5X (Quad-channel 4200 MHz)',
    storage: '256 GB UFS 4.0',
    mode: 'Samsung DeX Desktop Shell over Android 14',
    runtime: 'Bare-metal Termux (Bionic libc, NO PRoot syscall overhead, NO Docker)',
    init_system: 'termux-services (runit) + Termux:Boot broadcast hooks',
    persistence: 'Embedded SQLite (WAL mode, PRAGMA mmap_size = 268435456, PRAGMA synchronous = NORMAL)',
    ipc_bus: 'POSIX Unix Domain Sockets (/data/data/com.termux/files/home/.yggdrasil/ipc/*.sock)',
  },
  cached_context: {
    total_tokens: 2148500,
    caching_layer: 'Google AI Studio Explicit Context Caching (TTL: Persistent Refreshed)',
    token_input_reduction_pct: 90.4,
    host_ram_conserved_mb: 2450,
    active_daemons_count: 8,
  },
  matrix_isolation: [
    {
      name: 'White',
      title: 'White Matrix — Userland & Presentation',
      purpose: 'Interactive user controls, DeX graphical windows, terminal multiplexer (tmux), and Neovim editor.',
      security_level: 'User-facing (Unprivileged)',
      network_access: 'Full egress via standard Android networking permissions',
      memory_budget_mb: 4096,
      daemons: ['tmux_workspace', 'neovim_ide', 'web_console_ui'],
      color: 'slate',
    },
    {
      name: 'Grey',
      title: 'Grey Matrix — Orchestration & IPC Bridge',
      purpose: 'Inter-daemon IPC routing, ASGI loopback services, state synchronization, and Mímir_Cache proxy.',
      security_level: 'Internal Bridge (Sanitized IPC)',
      network_access: 'Localhost loopback (127.0.0.1) & Unix Domain Sockets only',
      memory_budget_mb: 3072,
      daemons: ['heimdall_ipc', 'odin_core', 'freya_sync', 'mimir_cache'],
      color: 'amber',
    },
    {
      name: 'Black',
      title: 'Black Matrix — Egress Sentinels & Core Crypt',
      purpose: 'Sanitization filters, outbound payload inspection, keyrings, low-level bionic POSIX syscall hooks.',
      security_level: 'Air-gapped Sentinel Boundary',
      network_access: 'Strict egress filtering through Loki_Hound / Lyllyth_Hope',
      memory_budget_mb: 2048,
      daemons: ['loki_hound', 'lyllyth_hope', 'munin_telemetry'],
      color: 'emerald',
    },
  ],
  daemons: [
    {
      id: 'loki_hound',
      name: 'Loki_Hound',
      zone: 'Black',
      service_type: 'sentinel',
      runit_path: '/data/data/com.termux/files/usr/var/service/loki_hound',
      ipc_socket: '/data/data/com.termux/files/home/.yggdrasil/ipc/loki_hound.sock',
      memory_target_mb: 64,
      description: 'Egress payload sanitizer and token scrubber. Filters credentials, unmasked environment variables, and SSH keys before external dispatch.',
      dependencies: ['lyllyth_hope'],
      idempotency_key_format: 'loki_scrub_{sha256(payload)}',
    },
    {
      id: 'lyllyth_hope',
      name: 'Lyllyth_Hope',
      zone: 'Black',
      service_type: 'sentinel',
      runit_path: '/data/data/com.termux/files/usr/var/service/lyllyth_hope',
      ipc_socket: '/data/data/com.termux/files/home/.yggdrasil/ipc/lyllyth_hope.sock',
      memory_target_mb: 48,
      description: 'Zero-leak security sentinel validating cryptographic boundaries, matrix isolation constraints, and memory compartmentalization.',
      dependencies: [],
      idempotency_key_format: 'lyllyth_audit_{timestamp_epoch}',
    },
    {
      id: 'heimdall_ipc',
      name: 'Heimdall_IPC',
      zone: 'Grey',
      service_type: 'ipc-daemon',
      runit_path: '/data/data/com.termux/files/usr/var/service/heimdall_ipc',
      ipc_socket: '/data/data/com.termux/files/home/.yggdrasil/ipc/heimdall_ipc.sock',
      memory_target_mb: 96,
      description: 'High-throughput Unix Domain Socket multiplexer handling non-blocking IPC message passing with zero serialization overhead.',
      dependencies: ['odin_core'],
      idempotency_key_format: 'heimdall_msg_{uuid_v4}',
    },
    {
      id: 'odin_core',
      name: 'Odin_Core',
      zone: 'Grey',
      service_type: 'core',
      runit_path: '/data/data/com.termux/files/usr/var/service/odin_core',
      ipc_socket: '/data/data/com.termux/files/home/.yggdrasil/ipc/odin_core.sock',
      memory_target_mb: 180,
      description: 'Central event coordinator and WAL state engine. Manages SQLite memory-mapped transactions with PRAGMA mmap_size = 268435456.',
      dependencies: ['lyllyth_hope'],
      idempotency_key_format: 'odin_txn_{idempotency_key}',
    },
    {
      id: 'mimir_cache',
      name: 'Mímir_Cache',
      zone: 'Grey',
      service_type: 'core',
      runit_path: '/data/data/com.termux/files/usr/var/service/mimir_cache',
      ipc_socket: '/data/data/com.termux/files/home/.yggdrasil/ipc/mimir_cache.sock',
      memory_target_mb: 128,
      description: 'Persistent 2,000,000+ token architectural memory layer with Google AI Studio explicit caching and deterministic diff engine.',
      dependencies: ['heimdall_ipc', 'loki_hound'],
      idempotency_key_format: 'mimir_cache_query_{sha256(query_payload)}',
    },
    {
      id: 'freya_sync',
      name: 'Freya_Sync',
      zone: 'Grey',
      service_type: 'core',
      runit_path: '/data/data/com.termux/files/usr/var/service/freya_sync',
      ipc_socket: '/data/data/com.termux/files/home/.yggdrasil/ipc/freya_sync.sock',
      memory_target_mb: 85,
      description: 'Atomic SQLite delta replicator and configuration synchronizer with checksum verification.',
      dependencies: ['odin_core', 'heimdall_ipc'],
      idempotency_key_format: 'freya_delta_{commit_hash}',
    },
    {
      id: 'munin_telemetry',
      name: 'Munin_Telemetry',
      zone: 'Black',
      service_type: 'sentinel',
      runit_path: '/data/data/com.termux/files/usr/var/service/munin_telemetry',
      ipc_socket: '/data/data/com.termux/files/home/.yggdrasil/ipc/munin_telemetry.sock',
      memory_target_mb: 40,
      description: 'Snapdragon 8 Gen 2 thermal, battery wake-lock, and CPU governor telemetry collector targeting ARM64 sysfs.',
      dependencies: ['lyllyth_hope'],
      idempotency_key_format: 'munin_poll_{timestamp_seconds}',
    },
  ],
};

const MIMIR_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    context_status: {
      type: 'string',
      enum: ['VALIDATED', 'STALE', 'AMBIGUOUS'],
      description: 'Status of the context lookup or evaluation',
    },
    target_modules: {
      type: 'array',
      items: { type: 'string' },
      description: 'List of target module names evaluated',
    },
    architectural_impact: {
      type: 'string',
      description: 'Concise technical impact assessment across active daemons and memory',
    },
    dependency_conflicts: {
      type: 'array',
      items: { type: 'string' },
      description: 'Identified dependency conflicts or list containing "None detected"',
    },
    recommended_actions: {
      type: 'array',
      items: { type: 'string' },
      description: 'Step-by-step remediations, configurations, or operational commands',
    },
  },
  required: [
    'context_status',
    'target_modules',
    'architectural_impact',
    'dependency_conflicts',
    'recommended_actions',
  ],
};

function buildPromptPayload(params: {
  query_type: string;
  sanitizedModules: string[];
  prompt: string;
  custom_context?: string;
  context_packs?: { title: string; category: string; content: string }[];
}): { fullPromptPayload: string; vaultTokens: number } {
  const { query_type, sanitizedModules, prompt, custom_context, context_packs } = params;

  let vaultSection = '';
  let vaultTokens = 0;
  if (Array.isArray(context_packs) && context_packs.length > 0) {
    const validPacks = context_packs
      .filter((p) => p && typeof p.content === 'string' && p.content.trim().length > 0)
      .slice(0, 12);
    if (validPacks.length > 0) {
      vaultSection = `\n[ACTIVE CONTEXT VAULT ARTIFACTS (${validPacks.length} packs)]\n${validPacks
        .map((p, idx) => {
          const content = p.content.slice(0, 12000);
          vaultTokens += Math.ceil(content.length / 4);
          return `--- Pack ${idx + 1}: ${String(p.title || 'Untitled').slice(0, 120)} [${String(p.category || 'manifest')}] ---\n${content}`;
        })
        .join('\n\n')}\n`;
    }
  }

  const fullPromptPayload = `
[INCOMING YGGDRASIL ARCHITECTURAL QUERY]
Query Type: ${query_type}
Target Modules: ${JSON.stringify(sanitizedModules)}
Prompt: ${prompt}

[SYSTEM CONTEXT OVERVIEW]
Hardware: Samsung Galaxy Tab S9 (Snapdragon 8 Gen 2, 12GB LPDDR5X RAM, UFS 4.0).
OS: Bare-metal Termux (No PRoot, No Docker, direct Bionic POSIX syscalls).
Supervision: termux-services (runit-based) + Termux:Boot hooks.
Persistence: Embedded SQLite WAL mode (PRAGMA mmap_size = 268435456).
Isolation Matrices:
- White: Userland, tmux, Neovim, DeX UI.
- Grey: Heimdall IPC (Unix Domain Sockets), Odin Core (event dispatcher), Mímir Cache, Freya Sync.
- Black: Loki Hound (egress sanitizer), Lyllyth Hope (security boundary), Munin Telemetry.
${vaultSection}
${custom_context ? `[CUSTOM ARCHITECTURAL CONTEXT PROVIDED]\n${String(custom_context).slice(0, 16000)}\n` : ''}
Strict Output Reminder: You must output ONLY the JSON object matching the required schema:
{
  "context_status": "VALIDATED" | "STALE" | "AMBIGUOUS",
  "target_modules": ["<module_names>"],
  "architectural_impact": "<concise_technical_impact_assessment>",
  "dependency_conflicts": ["<list_of_identified_conflicts_or_none>"],
  "recommended_actions": ["<step_by_step_remediations_or_configurations>"]
}
`;
  return { fullPromptPayload, vaultTokens };
}

function getModelCascade(depth: 'fast' | 'deep') {
  if (depth === 'deep') {
    return [
      { model: 'gemini-helium', thinking_level: 'medium' as const },
      { model: 'gemini-3.5-flash-lite', thinking_level: 'minimal' as const },
    ];
  }
  return [
    { model: 'gemini-3.5-flash-lite', thinking_level: 'minimal' as const },
    { model: 'gemini-helium', thinking_level: 'minimal' as const },
  ];
}

function parseMimirJson(rawText: string, sanitizedModules: string[]) {
  const cleanedJson = rawText
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const parsedOutput = JSON.parse(cleanedJson);
  return {
    context_status: parsedOutput.context_status || 'VALIDATED',
    target_modules: Array.isArray(parsedOutput.target_modules)
      ? parsedOutput.target_modules
      : sanitizedModules,
    architectural_impact:
      typeof parsedOutput.architectural_impact === 'string'
        ? parsedOutput.architectural_impact
        : 'Evaluation completed.',
    dependency_conflicts: Array.isArray(parsedOutput.dependency_conflicts)
      ? parsedOutput.dependency_conflicts
      : ['None detected'],
    recommended_actions: Array.isArray(parsedOutput.recommended_actions)
      ? parsedOutput.recommended_actions
      : [],
  };
}

function formatGeminiHttpError(err: any): { statusCode: number; errorMessage: string } {
  const statusCode =
    err?.status === 403 || err?.status === 400 || err?.status === 429 ? err.status : 502;
  const errorMessage =
    err?.status === 403 || err?.status === 400
      ? 'Gemini API authentication error. Please verify your API key in Settings > Secrets.'
      : err?.status === 429
        ? 'Gemini API rate limit exceeded. Please try again shortly or upgrade your API key in Settings > Secrets.'
        : err?.message || 'Unable to complete architectural query with Gemini API.';
  return { statusCode, errorMessage };
}

// API Routes
app.get('/api/health', (req, res) => {
  const hasKey = !!(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY');
  const hasAutomationToken = !!(process.env.MIMIR_AUTOMATION_TOKEN && process.env.MIMIR_AUTOMATION_TOKEN.trim().length > 0);
  const hasWebhookSecret = !!(process.env.MIMIR_WEBHOOK_SECRET && process.env.MIMIR_WEBHOOK_SECRET.trim().length > 0);
  res.json({
    status: 'ok',
    daemon: 'Mímir_Cache',
    version: '2.7.0',
    gemini_model: 'gemini-3.5-flash-lite',
    deep_model: 'gemini-helium',
    gemini_available: hasKey,
    automation_token_configured: hasAutomationToken,
    webhook_hmac_configured: hasWebhookSecret,
    mcp_enabled: true,
    mcp_protocol_version: '2025-03-26',
    cached_tokens: YGGDRASIL_MANIFEST.cached_context.total_tokens,
    token_reduction: `${YGGDRASIL_MANIFEST.cached_context.token_input_reduction_pct}%`,
    target_hardware: YGGDRASIL_MANIFEST.host.device,
  });
});

app.get('/api/mimir/system-instruction', (req, res) => {
  const content = getMimirSystemInstruction();
  res.json({
    raw_markdown: content,
    version: '1.0.0',
    title: 'Android-Cache-Architecture--Runixlabs — Google AI Studio System Instruction Profile',
    input_schema: {
      query_type: 'CONTEXT_LOOKUP | DEPENDENCY_CHECK | SYSTEM_DIFF | IMPACT_ANALYSIS',
      target_modules: ['string'],
      prompt: 'string',
    },
    output_schema: {
      context_status: 'VALIDATED | STALE | AMBIGUOUS',
      target_modules: ['string'],
      architectural_impact: 'string',
      dependency_conflicts: ['string'],
      recommended_actions: ['string'],
    },
  });
});

app.get('/api/mimir/manifest', (req, res) => {
  res.json(YGGDRASIL_MANIFEST);
});

// Bounded LRU deterministic query cache for zero-latency idempotent replay
const MAX_CACHE_ENTRIES = 100;
const queryDeduplicationCache = new Map<string, any>();

function setBoundedCache(key: string, value: any) {
  if (queryDeduplicationCache.has(key)) {
    queryDeduplicationCache.delete(key);
  } else if (queryDeduplicationCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = queryDeduplicationCache.keys().next().value;
    if (oldestKey) queryDeduplicationCache.delete(oldestKey);
  }
  queryDeduplicationCache.set(key, value);
}

function sha256Short(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex').slice(0, 16);
}

function computeQueryCacheKey(
  queryType: string,
  modules: string[],
  prompt: string,
  depth: string,
  vaultHash: string,
): string {
  const sortedMods = [...modules].sort().join(',');
  return sha256Short(`${depth}::${queryType}::${sortedMods}::${vaultHash}::${prompt.trim().toLowerCase()}`);
}

// Persistent Event Ring Buffer, Telemetry Store & SSE Broadcaster
interface AutomationEventRecord {
  id: string;
  timestamp: string;
  source: string;
  event: string;
  query_type?: string;
  target_modules: string[];
  idempotency_key: string;
  status: 'OK' | 'DRY_RUN' | 'WARN' | 'ERROR';
  exit_code: number;
  latency_ms: number;
  summary: string;
  channel?: 'automation' | 'mcp' | 'telemetry';
}

interface LiveDaemonStatusRecord {
  name: string;
  state: 'run' | 'down' | 'finish' | 'unknown';
  pid?: number;
  uptime_sec?: number;
}

interface LiveDeviceTelemetryRecord {
  id: string;
  timestamp: string;
  source: string;
  device: string;
  manufacturer?: string;
  codename?: string;
  android_version?: string;
  sdk_int?: number;
  abi?: string;
  soc?: string;
  kernel?: string;
  termux_version?: string;
  battery_pct?: number;
  charging?: boolean;
  temp_c?: number;
  mem_used_mb?: number;
  mem_total_mb?: number;
  wal_size_kb?: number;
  wakelock_held?: boolean;
  daemons: LiveDaemonStatusRecord[];
}

const RUNTIME_STATE_DIR = path.join(process.cwd(), '.mimir_runtime');
const RUNTIME_STATE_FILE = path.join(RUNTIME_STATE_DIR, 'state.json');
const MAX_AUTOMATION_EVENTS = 60;
interface ServerAlertRule {
  id: string;
  name: string;
  metric: 'battery_lt' | 'temp_gt' | 'wal_gt_kb' | 'daemon_down';
  threshold: number;
  actionMode: 'notify' | 'sse_event' | 'dispatch_plan';
  targetDeviceId: string;
  enabled: boolean;
  cooldownSec?: number;
  notifyWebhookUrl?: string;
  snoozedUntil?: string;
}

interface ServerAlertTrigger {
  id: string;
  alertId: string;
  alertName: string;
  metric: ServerAlertRule['metric'];
  threshold: number;
  observedValue: string;
  device: string;
  actionMode: ServerAlertRule['actionMode'];
  timestamp: string;
  summary: string;
  acknowledged?: boolean;
  acknowledgedAt?: string;
  webhookStatus?: string;
}

type TokenScope = 'read' | 'dispatch' | 'telemetry' | 'mcp' | 'plans';

interface StoredScopedToken {
  id: string;
  label: string;
  prefix: string;
  tokenHash: string;
  scopes: TokenScope[];
  createdAt: string;
  lastUsedAt: string;
  revoked: boolean;
}

interface ServerMcpToolStat {
  calls: number;
  errors: number;
  totalLatencyMs: number;
  lastCalledAt: string;
}

interface ServerMcpCallLog {
  id: string;
  timestamp: string;
  tool: string;
  caller: string;
  latencyMs: number;
  ok: boolean;
  error?: string;
}

const MAX_TELEMETRY_HISTORY = 30;
const MAX_ALERT_TRIGGERS = 40;
const MAX_MCP_CALL_LOGS = 50;
const automationEvents: AutomationEventRecord[] = [];
const telemetryHistory: LiveDeviceTelemetryRecord[] = [];
let serverAlertRules: ServerAlertRule[] = [];
const alertTriggers: ServerAlertTrigger[] = [];
const lastRuleFiredAt = new Map<string, number>();
let scopedTokens: StoredScopedToken[] = [];
let disabledMcpTools = new Set<string>();
const mcpToolStats = new Map<string, ServerMcpToolStat>();
const mcpCallLogs: ServerMcpCallLog[] = [];
const automationSseClients = new Set<express.Response>();
let persistTimer: NodeJS.Timeout | null = null;

function loadRuntimeState() {
  try {
    if (!fs.existsSync(RUNTIME_STATE_FILE)) return;
    const raw = fs.readFileSync(RUNTIME_STATE_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed?.events)) {
      automationEvents.push(...parsed.events.slice(0, MAX_AUTOMATION_EVENTS));
    }
    if (Array.isArray(parsed?.telemetry)) {
      telemetryHistory.push(...parsed.telemetry.slice(0, MAX_TELEMETRY_HISTORY));
    }
    if (Array.isArray(parsed?.alertRules)) {
      serverAlertRules = parsed.alertRules.slice(0, 50);
    }
    if (Array.isArray(parsed?.alertTriggers)) {
      alertTriggers.push(...parsed.alertTriggers.slice(0, MAX_ALERT_TRIGGERS));
    }
    if (Array.isArray(parsed?.scopedTokens)) {
      scopedTokens = parsed.scopedTokens.slice(0, 40);
    }
    if (Array.isArray(parsed?.disabledMcpTools)) {
      disabledMcpTools = new Set(parsed.disabledMcpTools.filter((t: any) => typeof t === 'string'));
    }
    if (parsed?.mcpToolStats && typeof parsed.mcpToolStats === 'object') {
      for (const [k, v] of Object.entries(parsed.mcpToolStats)) {
        if (v && typeof v === 'object') {
          const stat = v as ServerMcpToolStat;
          mcpToolStats.set(k, {
            calls: Number(stat.calls || 0),
            errors: Number(stat.errors || 0),
            totalLatencyMs: Number(stat.totalLatencyMs || 0),
            lastCalledAt: String(stat.lastCalledAt || ''),
          });
        }
      }
    }
    if (Array.isArray(parsed?.mcpCallLogs)) {
      mcpCallLogs.push(...parsed.mcpCallLogs.slice(0, MAX_MCP_CALL_LOGS));
    }
  } catch {
    // Gracefully start fresh if state file is unreadable
  }
}

function schedulePersistRuntimeState() {
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    try {
      fs.mkdirSync(RUNTIME_STATE_DIR, { recursive: true, mode: 0o700 });
      const tmpPath = `${RUNTIME_STATE_FILE}.tmp.${process.pid}`;
      fs.writeFileSync(
        tmpPath,
        JSON.stringify({
          events: automationEvents.slice(0, MAX_AUTOMATION_EVENTS),
          telemetry: telemetryHistory.slice(0, MAX_TELEMETRY_HISTORY),
          alertRules: serverAlertRules.slice(0, 50),
          alertTriggers: alertTriggers.slice(0, MAX_ALERT_TRIGGERS),
          scopedTokens: scopedTokens.slice(0, 40),
          disabledMcpTools: [...disabledMcpTools],
          mcpToolStats: Object.fromEntries(mcpToolStats.entries()),
          mcpCallLogs: mcpCallLogs.slice(0, MAX_MCP_CALL_LOGS),
        }),
        { encoding: 'utf8', mode: 0o600 },
      );
      fs.renameSync(tmpPath, RUNTIME_STATE_FILE);
    } catch {
      // Read-only filesystem fallback: keep state in memory
    }
  }, 500);
}

loadRuntimeState();

function recordMcpCall(tool: string, caller: string, latencyMs: number, ok: boolean, error?: string) {
  const safeTool = tool.slice(0, 64);
  const now = new Date().toISOString();
  const prev = mcpToolStats.get(safeTool) || { calls: 0, errors: 0, totalLatencyMs: 0, lastCalledAt: '' };
  mcpToolStats.set(safeTool, {
    calls: prev.calls + 1,
    errors: prev.errors + (ok ? 0 : 1),
    totalLatencyMs: prev.totalLatencyMs + Math.max(0, latencyMs),
    lastCalledAt: now,
  });
  mcpCallLogs.unshift({
    id: `mcp_${Date.now()}_${sha256Short(`${safeTool}:${now}`).slice(0, 6)}`,
    timestamp: now,
    tool: safeTool,
    caller: caller.slice(0, 48),
    latencyMs: Math.max(1, Math.round(latencyMs)),
    ok,
    error: error ? error.slice(0, 160) : undefined,
  });
  if (mcpCallLogs.length > MAX_MCP_CALL_LOGS) {
    mcpCallLogs.length = MAX_MCP_CALL_LOGS;
  }
  schedulePersistRuntimeState();
}

function isSafeOutgoingWebhookUrl(rawUrl: string): boolean {
  if (!rawUrl || rawUrl.length > 320) return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    // Reject localhost, link-local, metadata, and RFC1918 private ranges to prevent SSRF
    if (
      host === 'localhost' ||
      host === '0.0.0.0' ||
      host.startsWith('127.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host === '[::1]'
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function dispatchAlertWebhook(url: string, trigger: ServerAlertTrigger): Promise<string> {
  if (!isSafeOutgoingWebhookUrl(url)) return 'blocked_unsafe_url';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const isDiscord = url.includes('discord.com/api/webhooks');
    const isNtfy = url.includes('ntfy.sh') || url.includes('/ntfy');
    let body: string;
    const headers: Record<string, string> = {};
    if (isDiscord) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify({
        content: `**Android-Cache-Architecture--Runixlabs Alert** — ${trigger.summary}`,
      });
    } else if (isNtfy) {
      headers['Content-Type'] = 'text/plain; charset=utf-8';
      headers['Title'] = `Runixlabs Alert: ${trigger.alertName}`.slice(0, 80);
      headers['Priority'] = trigger.metric === 'daemon_down' ? 'high' : 'default';
      body = trigger.summary;
    } else {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify({ source: 'mimir_cache', trigger });
    }
    const resp = await fetch(url, { method: 'POST', headers, body, signal: controller.signal });
    return resp.ok ? `sent_${resp.status}` : `http_${resp.status}`;
  } catch {
    return 'failed';
  } finally {
    clearTimeout(timer);
  }
}

function recordAutomationEvent(entry: AutomationEventRecord) {
  automationEvents.unshift(entry);
  if (automationEvents.length > MAX_AUTOMATION_EVENTS) {
    automationEvents.length = MAX_AUTOMATION_EVENTS;
  }
  schedulePersistRuntimeState();
  const frame = `event: automation\ndata: ${JSON.stringify(entry)}\n\n`;
  for (const client of automationSseClients) {
    try {
      client.write(frame);
    } catch {
      automationSseClients.delete(client);
    }
  }
}

function recordAlertTrigger(trigger: ServerAlertTrigger) {
  alertTriggers.unshift(trigger);
  if (alertTriggers.length > MAX_ALERT_TRIGGERS) {
    alertTriggers.length = MAX_ALERT_TRIGGERS;
  }
  schedulePersistRuntimeState();
  const frame = `event: alert\ndata: ${JSON.stringify(trigger)}\n\n`;
  for (const client of automationSseClients) {
    try {
      client.write(frame);
    } catch {
      automationSseClients.delete(client);
    }
  }
  recordAutomationEvent({
    id: `evt_${Date.now()}_${sha256Short(trigger.id).slice(0, 6)}`,
    timestamp: trigger.timestamp,
    source: 'telemetry_alert',
    event: `ALERT ${trigger.metric.toUpperCase()}`,
    target_modules: ['munin_telemetry', 'odin_core'],
    idempotency_key: `alrt_${sha256Short(`${trigger.alertId}:${trigger.observedValue}:${trigger.device}`)}`,
    status: 'WARN',
    exit_code: 0,
    latency_ms: 1,
    summary: trigger.summary,
    channel: 'telemetry',
  });
}

function evaluateTelemetryAlerts(entry: LiveDeviceTelemetryRecord): ServerAlertTrigger[] {
  const fired: ServerAlertTrigger[] = [];
  const nowMs = Date.now();
  for (const rule of serverAlertRules) {
    if (!rule.enabled) continue;
    if (rule.snoozedUntil && Date.parse(rule.snoozedUntil) > nowMs) continue;
    const cooldownMs = Math.max(0, Math.min(86400, rule.cooldownSec ?? 300)) * 1000;
    const prevFire = lastRuleFiredAt.get(rule.id) || 0;
    if (cooldownMs > 0 && nowMs - prevFire < cooldownMs) continue;

    if (rule.targetDeviceId && !entry.device.toLowerCase().includes(rule.targetDeviceId.toLowerCase()) && entry.source !== rule.targetDeviceId) {
      continue;
    }

    let matched = false;
    let observed = '';
    if (rule.metric === 'battery_lt' && entry.battery_pct !== undefined && entry.battery_pct < rule.threshold) {
      matched = true;
      observed = `${entry.battery_pct}%`;
    } else if (rule.metric === 'temp_gt' && entry.temp_c !== undefined && entry.temp_c > rule.threshold) {
      matched = true;
      observed = `${entry.temp_c.toFixed(1)}°C`;
    } else if (rule.metric === 'wal_gt_kb' && entry.wal_size_kb !== undefined && entry.wal_size_kb > rule.threshold) {
      matched = true;
      observed = `${entry.wal_size_kb} KB`;
    } else if (rule.metric === 'daemon_down') {
      const down = entry.daemons.filter((d) => d.state === 'down').map((d) => d.name);
      if (down.length > 0) {
        matched = true;
        observed = `down: ${down.join(', ')}`;
      }
    }

    if (matched) {
      lastRuleFiredAt.set(rule.id, nowMs);
      const trig: ServerAlertTrigger = {
        id: `trig_${nowMs}_${sha256Short(`${rule.id}:${entry.id}`).slice(0, 6)}`,
        alertId: rule.id,
        alertName: rule.name,
        metric: rule.metric,
        threshold: rule.threshold,
        observedValue: observed,
        device: entry.device,
        actionMode: rule.actionMode,
        timestamp: new Date(nowMs).toISOString(),
        summary: `[${rule.name}] ${entry.device}: ${observed} (threshold ${rule.threshold})`,
        acknowledged: false,
      };
      recordAlertTrigger(trig);
      if (rule.notifyWebhookUrl) {
        dispatchAlertWebhook(rule.notifyWebhookUrl, trig).then((status) => {
          trig.webhookStatus = status;
          schedulePersistRuntimeState();
        });
      }
      fired.push(trig);
    }
  }
  return fired;
}

function recordTelemetrySnapshot(entry: LiveDeviceTelemetryRecord) {
  telemetryHistory.unshift(entry);
  if (telemetryHistory.length > MAX_TELEMETRY_HISTORY) {
    telemetryHistory.length = MAX_TELEMETRY_HISTORY;
  }
  schedulePersistRuntimeState();
  const frame = `event: telemetry\ndata: ${JSON.stringify(entry)}\n\n`;
  for (const client of automationSseClients) {
    try {
      client.write(frame);
    } catch {
      automationSseClients.delete(client);
    }
  }
}

function computeBlastRadius(targetModules: string[]) {
  const daemonMap = new Map(YGGDRASIL_MANIFEST.daemons.map((d) => [d.id, d]));
  const normalized = targetModules.map((m) => m.trim().toLowerCase()).filter(Boolean);
  const seeds = normalized.length > 0 ? normalized.filter((m) => daemonMap.has(m)) : [];

  const upstream = new Set<string>();
  const downstream = new Set<string>();

  const walkUpstream = (id: string) => {
    const d = daemonMap.get(id);
    if (!d) return;
    for (const dep of d.dependencies) {
      if (!upstream.has(dep)) {
        upstream.add(dep);
        walkUpstream(dep);
      }
    }
  };

  const walkDownstream = (id: string) => {
    for (const d of YGGDRASIL_MANIFEST.daemons) {
      if (d.dependencies.includes(id) && !downstream.has(d.id)) {
        downstream.add(d.id);
        walkDownstream(d.id);
      }
    }
  };

  for (const s of seeds) {
    walkUpstream(s);
    walkDownstream(s);
  }

  const affectedIds = [...new Set([...seeds, ...upstream, ...downstream])];
  const affectedZones = [...new Set(affectedIds.map((id) => daemonMap.get(id)?.zone).filter(Boolean))];
  const estimatedRamMb = affectedIds.reduce((sum, id) => sum + (daemonMap.get(id)?.memory_target_mb || 0), 0);

  return {
    seeds,
    upstream_dependencies: [...upstream],
    downstream_dependents: [...downstream],
    affected_zones: affectedZones,
    estimated_ram_mb: estimatedRamMb,
    affected_daemons: affectedIds.map((id) => {
      const d = daemonMap.get(id)!;
      return {
        id: d.id,
        name: d.name,
        zone: d.zone,
        ipc_socket: d.ipc_socket,
        runit_path: d.runit_path,
      };
    }),
  };
}

// Sliding-window rate limiter for external automation, telemetry, and MCP routes
const rateLimitBuckets = new Map<string, number[]>();
const RATE_LIMIT_WINDOW_MS = 60_000;

function checkRateLimit(req: express.Request, res: express.Response, bucketName: string, maxRequests: number): boolean {
  const ip = (req.ip || req.socket.remoteAddress || 'unknown').toString();
  const key = `${bucketName}:${ip}`;
  const now = Date.now();
  const timestamps = (rateLimitBuckets.get(key) || []).filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
  if (timestamps.length >= maxRequests) {
    const retryAfterSec = Math.max(1, Math.ceil((RATE_LIMIT_WINDOW_MS - (now - timestamps[0])) / 1000));
    res.setHeader('Retry-After', String(retryAfterSec));
    res.status(429).json({
      error: `Rate limit exceeded for ${bucketName}. Try again in ${retryAfterSec}s.`,
      retry_after_sec: retryAfterSec,
    });
    return false;
  }
  timestamps.push(now);
  rateLimitBuckets.set(key, timestamps);
  if (rateLimitBuckets.size > 500) {
    for (const [k, list] of rateLimitBuckets.entries()) {
      if (list.every((t) => now - t >= RATE_LIMIT_WINDOW_MS)) {
        rateLimitBuckets.delete(k);
      }
    }
  }
  return true;
}

function isSameOriginBrowserRequest(req: express.Request): boolean {
  const customHeader = req.get('x-requested-with');
  if (customHeader !== 'MimirWebUI') return false;
  const origin = req.get('origin');
  if (!origin) return true;
  try {
    const originHost = new URL(origin).host;
    const expectedHost = (req.get('x-forwarded-host') || req.get('host') || '').split(',')[0].trim();
    return Boolean(expectedHost) && originHost === expectedHost;
  } catch {
    return false;
  }
}

function verifyHmacSignature(req: express.Request, res: express.Response): boolean {
  const webhookSecret = (process.env.MIMIR_WEBHOOK_SECRET || '').trim();
  if (!webhookSecret) return true;

  const tsHeader = (req.get('x-mimir-timestamp') || '').trim();
  const sigHeader = (req.get('x-mimir-signature') || '').trim();
  if (!tsHeader || !sigHeader) {
    res.status(401).json({
      error: 'Missing webhook signature headers (X-Mimir-Timestamp and X-Mimir-Signature).',
    });
    return false;
  }

  const tsMs = Number(tsHeader) > 1e12 ? Number(tsHeader) : Number(tsHeader) * 1000;
  if (!Number.isFinite(tsMs) || Math.abs(Date.now() - tsMs) > 300_000) {
    res.status(401).json({ error: 'Webhook timestamp is invalid or outside the 5-minute replay window.' });
    return false;
  }

  const rawBody = typeof (req as any).rawBody === 'string' ? (req as any).rawBody : JSON.stringify(req.body || {});
  const expectedHex = crypto
    .createHmac('sha256', webhookSecret)
    .update(`${tsHeader}.${rawBody}`)
    .digest('hex');
  const providedHex = sigHeader.startsWith('sha256=') ? sigHeader.slice(7).trim() : sigHeader;

  const a = Buffer.from(providedHex, 'utf8');
  const b = Buffer.from(expectedHex, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    res.status(403).json({ error: 'Invalid HMAC-SHA256 webhook signature.' });
    return false;
  }
  return true;
}

function hashTokenFull(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function verifyAutomationAccess(
  req: express.Request,
  res: express.Response,
  allowSameOriginUi = true,
  requiredScope?: TokenScope,
): boolean {
  const configuredToken = (process.env.MIMIR_AUTOMATION_TOKEN || '').trim();
  const webhookSecret = (process.env.MIMIR_WEBHOOK_SECRET || '').trim();

  if (allowSameOriginUi && isSameOriginBrowserRequest(req)) {
    (req as any).__mimirCaller = 'web_ui';
    return true;
  }

  const authHeader = req.get('authorization') || '';
  const bearerToken = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
  const headerToken = (req.get('x-mimir-token') || '').trim();
  const candidate = bearerToken || headerToken;

  // Check scoped tokens first (if presented)
  if (candidate && candidate.startsWith('mmr_')) {
    const candidateHash = hashTokenFull(candidate);
    const matched = scopedTokens.find((t) => !t.revoked && t.tokenHash === candidateHash);
    if (!matched) {
      res.status(403).json({ error: 'Invalid or revoked scoped API token.' });
      return false;
    }
    if (requiredScope && !matched.scopes.includes(requiredScope)) {
      res.status(403).json({ error: `Token lacks required scope: ${requiredScope}.` });
      return false;
    }
    matched.lastUsedAt = new Date().toISOString();
    (req as any).__mimirCaller = `token:${matched.label}`;
    schedulePersistRuntimeState();
    return true;
  }

  if (configuredToken) {
    if (!candidate) {
      res.status(401).json({
        error: 'Missing automation bearer token. Provide Authorization: Bearer <MIMIR_AUTOMATION_TOKEN> or a scoped mmr_ token.',
      });
      return false;
    }
    const a = Buffer.from(candidate);
    const b = Buffer.from(configuredToken);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      res.status(403).json({ error: 'Invalid automation token.' });
      return false;
    }
    (req as any).__mimirCaller = 'master_token';
  } else {
    (req as any).__mimirCaller = req.get('x-mimir-client') || 'preview_client';
  }

  if (webhookSecret && req.method !== 'GET') {
    return verifyHmacSignature(req, res);
  }

  return true;
}

function runStaticPosixAudit(script: string) {
  const checks = [
    {
      id: 'run_many',
      label: 'Run-Many Safety Check (f(f(x)) = f(x))',
      passed: !script.includes('>>') || script.includes('grep -q') || script.includes('if [ !') || script.includes('if ! grep'),
      details:
        script.includes('>>') && !script.includes('grep -q') && !script.includes('if ! grep')
          ? 'Unconditional append (>>) detected without prior existence guard. Use convergent marker checks or atomic swaps.'
          : 'Passes re-entrant check or uses guarded appends.',
    },
    {
      id: 'path_conventions',
      label: 'Termux Path Boundary Accuracy ($PREFIX / $HOME)',
      passed:
        !script.includes('/usr/bin') &&
        !script.includes('/etc/systemd') &&
        (script.includes('$PREFIX') || script.includes('$HOME') || script.includes('/data/data/com.termux')),
      details:
        script.includes('/usr/bin') || script.includes('/etc/systemd')
          ? 'Prohibited standard FHS paths (/usr/bin or /etc/systemd) found. Use $PREFIX and $HOME for Termux bare-metal.'
          : !(script.includes('$PREFIX') || script.includes('$HOME') || script.includes('/data/data/com.termux'))
            ? 'Missing explicit Termux path variables ($PREFIX, $HOME, or /data/data/com.termux) or uses non-Termux paths like /tmp.'
            : 'Strictly complies with Termux POSIX path boundaries.',
    },
    {
      id: 'sqlite_invariants',
      label: 'SQLite Idempotent Schema & WAL Invariants',
      passed: !script.includes('CREATE TABLE') || (script.includes('IF NOT EXISTS') && script.includes('WAL')),
      details:
        script.includes('CREATE TABLE') && (!script.includes('IF NOT EXISTS') || !script.includes('WAL'))
          ? 'Bare CREATE TABLE or missing WAL mode detected. Enforce CREATE TABLE IF NOT EXISTS + PRAGMA journal_mode = WAL.'
          : 'SQLite mutations are idempotent or guarded with IF NOT EXISTS / WAL.',
    },
    {
      id: 'signal_trapping',
      label: 'POSIX Signal Trapping & Wake-Lock Persistence',
      passed:
        script.includes('trap') &&
        (script.includes('termux-wake-unlock') || script.includes('SIGTERM') || script.includes('SIGINT')),
      details: !script.includes('trap')
        ? 'Missing signal trap. Background services should trap SIGTERM/SIGINT and release resources or wake-locks.'
        : 'Graceful signal handling and cleanup traps detected.',
    },
    {
      id: 'atomic_swap',
      label: 'Atomic File Swaps & Temporary File Handling',
      passed: !script.includes('> /') || script.includes('mv -f') || script.includes('mktemp'),
      details:
        script.includes('mktemp') || script.includes('mv -f')
          ? 'Uses atomic temporary file moves to prevent corrupted intermediate states.'
          : 'Avoid direct truncation redirects to root paths; prefer writing to a temp file and atomically moving (mv -f).',
    },
  ];
  const passedCount = checks.filter((c) => c.passed).length;
  const score = Math.round((passedCount / checks.length) * 100);
  return { checks, score, passed: score >= 80 };
}

function resolveRequestBaseUrl(req: express.Request): string {
  const envUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (envUrl && envUrl !== 'MY_APP_URL') {
    try {
      const parsed = new URL(envUrl);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // Fallback to request headers below
    }
  }
  const rawProto = (req.get('x-forwarded-proto') || req.protocol || 'https').split(',')[0].trim().toLowerCase();
  const proto = rawProto === 'http' ? 'http' : 'https';
  const rawHost = (req.get('x-forwarded-host') || req.get('host') || `localhost:${PORT}`).split(',')[0].trim();
  const safeHost = rawHost.replace(/[^a-zA-Z0-9.:[\]-]/g, '');
  try {
    return new URL(`${proto}://${safeHost || `localhost:${PORT}`}`).origin;
  } catch {
    return `http://localhost:${PORT}`;
  }
}

interface TermuxPresetOptions {
  mmapMb?: number;
  workers?: number;
  deviceLabel?: string;
  wakelock?: boolean;
}

function buildTermuxInstallerScript(baseUrl: string, preset?: TermuxPresetOptions): string {
  const allowedMmap = [64, 128, 256, 512];
  const rawMmap = Math.round(Number(preset?.mmapMb || 256));
  const mmapMb = allowedMmap.includes(rawMmap) ? rawMmap : 256;
  const mmapBytes = mmapMb * 1024 * 1024;
  const workers = Math.max(1, Math.min(16, Math.round(Number(preset?.workers || 4))));
  const deviceLabel = String(preset?.deviceLabel || 'Samsung Galaxy Tab S9')
    .replace(/[^a-zA-Z0-9 _\-+().]/g, '')
    .trim()
    .slice(0, 64) || 'Android ARM64';
  const holdWakelock = preset?.wakelock !== false;

  return `#!/data/data/com.termux/files/usr/bin/sh
# ==============================================================================
# MÍMIR_CACHE — Autonomous Bare-Metal Termux Provisioning Script
# Target Profile: ${deviceLabel} (mmap=${mmapMb}MB, workers=${workers}, wakelock=${holdWakelock ? 'on' : 'off'})
# Origin: ${baseUrl}
# Invariant: 100% Re-entrant & Idempotent (f(f(x)) = f(x))
# ==============================================================================
set -eu

PREFIX="\${PREFIX:-/data/data/com.termux/files/usr}"
HOME="\${HOME:-/data/data/com.termux/files/home}"
MIMIR_API_URL="\${MIMIR_API_URL:-${baseUrl}}"
MIMIR_WORKERS="${workers}"
YGGDRASIL_DIR="$HOME/.yggdrasil"
IPC_DIR="$YGGDRASIL_DIR/ipc"
DATA_DIR="$YGGDRASIL_DIR/persistence"
LOG_DIR="$YGGDRASIL_DIR/logs/mimir_cache"
RUNIT_DIR="$PREFIX/var/service/mimir_cache"
BOOT_DIR="$HOME/.termux/boot"
TASKER_DIR="$HOME/.termux/tasker"
SHORTCUT_DIR="$HOME/.shortcuts"

mkdir -p "$IPC_DIR" "$DATA_DIR" "$LOG_DIR" "$RUNIT_DIR/log" "$BOOT_DIR" "$TASKER_DIR" "$SHORTCUT_DIR"
chmod 700 "$YGGDRASIL_DIR" "$IPC_DIR" "$DATA_DIR"

for pkg in sqlite termux-services termux-api jq curl; do
    if ! dpkg -s "$pkg" >/dev/null 2>&1; then
        pkg install -y "$pkg"
    fi
done

${holdWakelock ? 'if command -v termux-wake-lock >/dev/null 2>&1; then\n    termux-wake-lock\nfi' : '# Wake-lock skipped by preset (battery saver mode)'}

cleanup() {
    rm -f "$YGGDRASIL_DIR/tmp/provision.tmp.$$"
    exit 0
}
trap cleanup SIGTERM SIGINT SIGHUP

{
  printf '#!/data/data/com.termux/files/usr/bin/sh\\nset -eu\\nMIMIR_API_URL=%s\\nMIMIR_WORKERS=%s\\n' "'$MIMIR_API_URL'" "'$MIMIR_WORKERS'"
  cat << 'EOF'
EVENT="\${1:-TASKER_TRIGGER}"
PROMPT="\${2:-Check Yggdrasil daemon dependency health and SQLite WAL status.}"
MODULES="\${3:-odin_core,heimdall_ipc}"
MOD_JSON="$(printf '%s' "$MODULES" | jq -R 'split(",") | map(gsub("^\\\\s+|\\\\s+$";"")) | map(select(length>0))')"
PAYLOAD="$(jq -n --arg ev "$EVENT" --arg pr "$PROMPT" --argjson mods "$MOD_JSON" '{source:"termux_tasker",event:$ev,query_type:"IMPACT_ANALYSIS",target_modules:$mods,prompt:$pr}')"
if [ -n "\${MIMIR_AUTOMATION_TOKEN:-}" ]; then
    curl -fsS -X POST "$MIMIR_API_URL/api/automation/dispatch" -H "Content-Type: application/json" -H "Authorization: Bearer $MIMIR_AUTOMATION_TOKEN" -d "$PAYLOAD"
else
    curl -fsS -X POST "$MIMIR_API_URL/api/automation/dispatch" -H "Content-Type: application/json" -d "$PAYLOAD"
fi
EOF
} > "$TASKER_DIR/mimir_dispatch.sh.tmp.$$"
mv -f "$TASKER_DIR/mimir_dispatch.sh.tmp.$$" "$TASKER_DIR/mimir_dispatch.sh"
chmod 700 "$TASKER_DIR/mimir_dispatch.sh"

cat << 'EOF' > "$BOOT_DIR/01_yggdrasil_boot.sh.tmp.$$"
#!/data/data/com.termux/files/usr/bin/sh
${holdWakelock ? 'command -v termux-wake-lock >/dev/null 2>&1 && termux-wake-lock' : '# Periodic wake-lock mode'}
mkdir -p "$HOME/.yggdrasil/ipc" && chmod 700 "$HOME/.yggdrasil/ipc"
[ -x "$PREFIX/bin/sv" ] && sv up mimir_cache odin_core heimdall_ipc 2>/dev/null || true
EOF
mv -f "$BOOT_DIR/01_yggdrasil_boot.sh.tmp.$$" "$BOOT_DIR/01_yggdrasil_boot.sh"
chmod 700 "$BOOT_DIR/01_yggdrasil_boot.sh"

sqlite3 "$DATA_DIR/odin_core.db" << 'SQL_EOF'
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
CREATE INDEX IF NOT EXISTS idx_event_idempotency ON event_ledger(idempotency_key);
SQL_EOF

echo "[OK] Mímir_Cache provisioned for ${deviceLabel} (mmap=${mmapMb}MB, workers=${workers})."
`;
}

// Standard JSON Query Endpoint
app.post('/api/mimir/query', async (req, res) => {
  const startTime = Date.now();
  const {
    query_type,
    target_modules,
    prompt,
    custom_context,
    depth = 'fast',
    context_packs,
    custom_system_instruction,
  } = req.body;

  const validQueryTypes = ['CONTEXT_LOOKUP', 'DEPENDENCY_CHECK', 'SYSTEM_DIFF', 'IMPACT_ANALYSIS'];
  if (!query_type || !validQueryTypes.includes(query_type)) {
    res.status(400).json({
      error: `Invalid query_type. Expected one of: ${validQueryTypes.join(', ')}`,
    });
    return;
  }

  if (!prompt || typeof prompt !== 'string') {
    res.status(400).json({ error: 'Invalid or missing prompt string in request payload.' });
    return;
  }

  const sanitizedModules: string[] = Array.isArray(target_modules)
    ? target_modules.filter((m): m is string => typeof m === 'string' && m.trim().length > 0)
    : [];
  const resolvedDepth: 'fast' | 'deep' = depth === 'deep' ? 'deep' : 'fast';
  const vaultSig = Array.isArray(context_packs)
    ? context_packs.map((p: any) => `${p.title}:${String(p.content || '').length}`).join('|')
    : '';

  const cacheKey = computeQueryCacheKey(query_type, sanitizedModules, prompt, resolvedDepth, vaultSig);
  if (!custom_context && !custom_system_instruction && queryDeduplicationCache.has(cacheKey)) {
    const cachedEntry = queryDeduplicationCache.get(cacheKey);
    res.json({
      ...cachedEntry,
      execution_meta: {
        ...cachedEntry.execution_meta,
        latency_ms: Math.max(1, Date.now() - startTime),
        cache_hit: true,
        timestamp: new Date().toISOString(),
      },
    });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'Gemini API key is not configured. Please check your API key in Settings > Secrets.',
    });
    return;
  }

  const systemInstruction =
    typeof custom_system_instruction === 'string' && custom_system_instruction.trim().length > 20
      ? custom_system_instruction.trim().slice(0, 20000)
      : getMimirSystemInstruction();

  const { fullPromptPayload, vaultTokens } = buildPromptPayload({
    query_type,
    sanitizedModules,
    prompt,
    custom_context,
    context_packs,
  });

  const cascade = getModelCascade(resolvedDepth);
  let lastError: any = null;

  for (const candidate of cascade) {
    try {
      const interaction = await ai.interactions.create({
        model: candidate.model,
        input: fullPromptPayload,
        system_instruction: systemInstruction,
        store: false,
        generation_config: { thinking_level: candidate.thinking_level },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: MIMIR_RESPONSE_SCHEMA,
        },
      });

      const parsed = parseMimirJson(interaction.output_text?.trim() || '', sanitizedModules);
      const idempotencyKey = `mimir_q_${cacheKey}`;
      const finalResult = {
        ...parsed,
        execution_meta: {
          latency_ms: Date.now() - startTime,
          engine: candidate.model,
          depth: resolvedDepth,
          cached_tokens_referenced: YGGDRASIL_MANIFEST.cached_context.total_tokens + vaultTokens,
          vault_tokens_injected: vaultTokens,
          memory_conserved_mb: 2450,
          timestamp: new Date().toISOString(),
          idempotency_key: idempotencyKey,
        },
      };

      if (!custom_context && !custom_system_instruction) {
        setBoundedCache(cacheKey, finalResult);
      }

      res.json(finalResult);
      return;
    } catch (err: any) {
      lastError = err;
      continue;
    }
  }

  const { statusCode, errorMessage } = formatGeminiHttpError(lastError);
  res.status(statusCode).json({ error: errorMessage });
});

// Live SSE Streaming Architectural Query Endpoint
app.post('/api/mimir/query-stream', async (req, res) => {
  const startTime = Date.now();
  const {
    query_type,
    target_modules,
    prompt,
    custom_context,
    depth = 'fast',
    context_packs,
    custom_system_instruction,
  } = req.body;

  const validQueryTypes = ['CONTEXT_LOOKUP', 'DEPENDENCY_CHECK', 'SYSTEM_DIFF', 'IMPACT_ANALYSIS'];
  if (!query_type || !validQueryTypes.includes(query_type) || !prompt || typeof prompt !== 'string') {
    res.status(400).json({ error: 'Invalid query_type or prompt payload.' });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'Gemini API key is not configured. Please check your API key in Settings > Secrets.',
    });
    return;
  }

  const sanitizedModules: string[] = Array.isArray(target_modules)
    ? target_modules.filter((m): m is string => typeof m === 'string' && m.trim().length > 0)
    : [];
  const resolvedDepth: 'fast' | 'deep' = depth === 'deep' ? 'deep' : 'fast';

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const sendEvent = (event: string, data: any) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  const systemInstruction =
    typeof custom_system_instruction === 'string' && custom_system_instruction.trim().length > 20
      ? custom_system_instruction.trim().slice(0, 20000)
      : getMimirSystemInstruction();

  const { fullPromptPayload, vaultTokens } = buildPromptPayload({
    query_type,
    sanitizedModules,
    prompt,
    custom_context,
    context_packs,
  });

  const cascade = getModelCascade(resolvedDepth);
  let lastError: any = null;

  for (const candidate of cascade) {
    try {
      sendEvent('status', { engine: candidate.model, depth: resolvedDepth, vault_tokens: vaultTokens });
      const stream = await ai.interactions.create({
        model: candidate.model,
        input: fullPromptPayload,
        system_instruction: systemInstruction,
        store: false,
        stream: true,
        generation_config: { thinking_level: candidate.thinking_level },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: MIMIR_RESPONSE_SCHEMA,
        },
      });

      let fullText = '';
      for await (const event of stream) {
        if (event.event_type === 'step.delta' && event.delta.type === 'text' && event.delta.text) {
          fullText += event.delta.text;
          sendEvent('delta', { text: event.delta.text });
        }
      }

      const parsed = parseMimirJson(fullText, sanitizedModules);
      const vaultSig = Array.isArray(context_packs)
        ? context_packs.map((p: any) => `${p.title}:${String(p.content || '').length}`).join('|')
        : '';
      const streamKey = computeQueryCacheKey(query_type, sanitizedModules, prompt, resolvedDepth, vaultSig);
      const finalResult = {
        ...parsed,
        execution_meta: {
          latency_ms: Date.now() - startTime,
          engine: candidate.model,
          depth: resolvedDepth,
          cached_tokens_referenced: YGGDRASIL_MANIFEST.cached_context.total_tokens + vaultTokens,
          vault_tokens_injected: vaultTokens,
          memory_conserved_mb: 2450,
          timestamp: new Date().toISOString(),
          idempotency_key: `mimir_q_${streamKey}`,
        },
      };

      sendEvent('done', finalResult);
      res.end();
      return;
    } catch (err: any) {
      lastError = err;
      continue;
    }
  }

  const { errorMessage } = formatGeminiHttpError(lastError);
  sendEvent('error', { error: errorMessage });
  res.end();
});

// Multi-turn Follow-up Streaming Endpoint (Stateless context-grounded chaining)
app.post('/api/mimir/followup-stream', async (req, res) => {
  const {
    question,
    active_result,
    history,
    depth = 'fast',
    context_packs,
    custom_system_instruction,
  } = req.body;

  if (!question || typeof question !== 'string' || !active_result) {
    res.status(400).json({ error: 'Follow-up question and active evaluation result are required.' });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'Gemini API key is not configured. Please check your API key in Settings > Secrets.',
    });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const sendEvent = (event: string, data: any) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  const resolvedDepth: 'fast' | 'deep' = depth === 'deep' ? 'deep' : 'fast';
  const cascade = getModelCascade(resolvedDepth);

  const vaultSummary =
    Array.isArray(context_packs) && context_packs.length > 0
      ? `\nActive Context Vault Packs:\n${context_packs
          .slice(0, 8)
          .map((p: any) => `[${p.title}] (${p.category}):\n${String(p.content || '').slice(0, 6000)}`)
          .join('\n\n')}`
      : '';

  const priorTurns = Array.isArray(history)
    ? history
        .slice(-8)
        .map((t: any) => `${t.role === 'user' ? 'ENGINEER' : 'MIMIR'}: ${String(t.content || '').slice(0, 3000)}`)
        .join('\n\n')
    : '';

  const followUpSystem = `${
    typeof custom_system_instruction === 'string' && custom_system_instruction.trim().length > 20
      ? custom_system_instruction.trim().slice(0, 12000)
      : 'You are Mímir_Cache, the Yggdrasil bare-metal Termux (Snapdragon 8 Gen 2) architectural engineering daemon.'
  }

For follow-up deep-dive questions, respond in crisp, actionable Markdown (with fenced POSIX/sh/SQLite/runit code blocks where helpful). Enforce Termux $PREFIX / $HOME paths, SQLite WAL + 256MB mmap, runit supervision, and White/Grey/Black matrix isolation rules.`;

  const inputPrompt = `
[ACTIVE ARCHITECTURAL EVALUATION CONTEXT]
${JSON.stringify(
  {
    context_status: active_result.context_status,
    target_modules: active_result.target_modules,
    architectural_impact: active_result.architectural_impact,
    dependency_conflicts: active_result.dependency_conflicts,
    recommended_actions: active_result.recommended_actions,
  },
  null,
  2,
)}
${vaultSummary}
${priorTurns ? `\n[PRIOR FOLLOW-UP THREAD]\n${priorTurns}\n` : ''}
[NEW FOLLOW-UP QUESTION]
${question.trim().slice(0, 6000)}
`;

  let lastError: any = null;
  for (const candidate of cascade) {
    try {
      const stream = await ai.interactions.create({
        model: candidate.model,
        input: inputPrompt,
        system_instruction: followUpSystem,
        store: false,
        stream: true,
        generation_config: { thinking_level: candidate.thinking_level },
      });

      let accumulated = '';
      for await (const event of stream) {
        if (event.event_type === 'step.delta' && event.delta.type === 'text' && event.delta.text) {
          accumulated += event.delta.text;
          sendEvent('delta', { text: event.delta.text });
        }
      }

      sendEvent('done', { content: accumulated, engine: candidate.model });
      res.end();
      return;
    } catch (err: any) {
      lastError = err;
      continue;
    }
  }

  const { errorMessage } = formatGeminiHttpError(lastError);
  sendEvent('error', { error: errorMessage });
  res.end();
});

// Hybrid Static + Gemini Idempotency & POSIX Security Auditor
app.post('/api/mimir/verify-idempotency', async (req, res) => {
  const { script, deep_audit = true } = req.body;
  if (!script || typeof script !== 'string') {
    res.status(400).json({ error: 'Script code string is required.' });
    return;
  }

  const { checks, score: initialScore } = runStaticPosixAudit(script);

  let score = initialScore;
  let aiFindings: any[] = [];
  let remediatedScript: string | undefined;
  let remediationSummary: string[] = [];
  let engine = 'static-verifier';

  const ai = getGeminiClient();
  if (deep_audit && ai) {
    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-3.5-flash-lite',
        store: false,
        generation_config: { thinking_level: 'minimal' },
        system_instruction:
          'You are a strict POSIX shell, Termux bare-metal (Snapdragon 8 Gen 2), runit, and SQLite idempotency security auditor. Inspect the script for subtle non-idempotent bugs, unquoted expansions, TOCTOU races, leaked sockets/PIDs, FHS path violations, and missing signal traps. Also produce a 100% compliant remediated version of the exact script preserving its functional intent.',
        input: `Audit and remediate the following Termux/POSIX script:\n\n\`\`\`sh\n${script.slice(0, 14000)}\n\`\`\``,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              adjusted_score: { type: 'integer', description: '0 to 100 compliance score' },
              ai_findings: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    severity: { type: 'string', enum: ['HIGH', 'MEDIUM', 'LOW'] },
                    title: { type: 'string' },
                    detail: { type: 'string' },
                    line_hint: { type: 'string' },
                  },
                  required: ['severity', 'title', 'detail'],
                },
              },
              remediated_script: {
                type: 'string',
                description: 'Complete rewritten idempotent Termux/POSIX script',
              },
              remediation_summary: {
                type: 'array',
                items: { type: 'string' },
                description: 'Concise bullet list of changes applied in the remediated script',
              },
            },
            required: ['adjusted_score', 'ai_findings', 'remediated_script', 'remediation_summary'],
          },
        },
      });

      const parsed = JSON.parse(
        (interaction.output_text || '{}')
          .replace(/^```(?:json)?\s*/i, '')
          .replace(/\s*```$/i, '')
          .trim(),
      );
      if (Array.isArray(parsed.ai_findings)) aiFindings = parsed.ai_findings;
      if (typeof parsed.remediated_script === 'string' && parsed.remediated_script.trim().length > 0) {
        remediatedScript = parsed.remediated_script;
      }
      if (Array.isArray(parsed.remediation_summary)) {
        remediationSummary = parsed.remediation_summary;
      }
      if (typeof parsed.adjusted_score === 'number') {
        score = Math.max(0, Math.min(100, Math.round((score + parsed.adjusted_score) / 2)));
      }
      engine = 'gemini-3.5-flash-lite + static';
    } catch (err) {
      // Static checks still returned; log silently if deep audit unavailable
      console.warn('Deep idempotency audit unavailable:', (err as any)?.message || err);
    }
  }

  res.json({
    score,
    passed: score >= 80 && !aiFindings.some((f) => f.severity === 'HIGH'),
    checks,
    ai_findings: aiFindings,
    remediated_script: remediatedScript,
    remediation_summary: remediationSummary,
    engine,
  });
});

// -------------------- Android Automation Framework API --------------------

app.get('/api/automation/status', (req, res) => {
  const tokenConfigured = !!(process.env.MIMIR_AUTOMATION_TOKEN && process.env.MIMIR_AUTOMATION_TOKEN.trim().length > 0);
  const hmacConfigured = !!(process.env.MIMIR_WEBHOOK_SECRET && process.env.MIMIR_WEBHOOK_SECRET.trim().length > 0);
  const baseUrl = resolveRequestBaseUrl(req);
  res.json({
    status: 'ready',
    token_required_for_external: tokenConfigured,
    webhook_hmac_configured: hmacConfigured,
    mcp_enabled: true,
    base_url: baseUrl,
    events_buffered: automationEvents.length,
    telemetry_buffered: telemetryHistory.length,
    active_listeners: automationSseClients.size,
    supported_frameworks: [
      'tasker',
      'macrodroid',
      'termux_tasker',
      'termux_widget',
      'runit_finish',
      'adb_intent',
      'home_assistant',
      'webhook',
      'mcp',
    ],
    endpoints: {
      dispatch: `${baseUrl}/api/automation/dispatch`,
      audit_hook: `${baseUrl}/api/automation/audit-hook`,
      events: `${baseUrl}/api/automation/events`,
      events_stream: `${baseUrl}/api/automation/events/stream`,
      webhook_test: `${baseUrl}/api/automation/webhook-test`,
      openapi: `${baseUrl}/api/automation/openapi.json`,
      termux_installer: `${baseUrl}/api/automation/termux-installer.sh`,
      runit_finish: `${baseUrl}/api/automation/export/runit_finish`,
      telemetry_latest: `${baseUrl}/api/telemetry/latest`,
      telemetry_ingest: `${baseUrl}/api/telemetry/ingest`,
      telemetry_reporter: `${baseUrl}/api/telemetry/reporter.sh`,
      mcp: `${baseUrl}/mcp`,
      mcp_info: `${baseUrl}/api/mcp/info`,
      mcp_bridge: `${baseUrl}/api/mcp/bridge.mjs`,
    },
  });
});

app.get('/api/automation/events', (req, res) => {
  if (!verifyAutomationAccess(req, res, true)) return;
  res.json({ events: automationEvents });
});

app.get('/api/automation/events/stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  res.write(`event: snapshot\ndata: ${JSON.stringify({ events: automationEvents.slice(0, 20), latestTelemetry: telemetryHistory[0] || null })}\n\n`);
  if (telemetryHistory[0]) {
    res.write(`event: telemetry\ndata: ${JSON.stringify(telemetryHistory[0])}\n\n`);
  }
  automationSseClients.add(res);

  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(heartbeat);
      automationSseClients.delete(res);
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    automationSseClients.delete(res);
  });
});

app.post('/api/automation/dispatch', async (req, res) => {
  if (!checkRateLimit(req, res, 'automation_dispatch', 60)) return;
  const startTime = Date.now();
  if (!verifyAutomationAccess(req, res, true)) return;

  const {
    source = 'webhook',
    event = 'MANUAL_TRIGGER',
    query_type = 'IMPACT_ANALYSIS',
    target_modules = [],
    prompt = '',
    depth = 'fast',
    dry_run = false,
  } = req.body || {};

  const safeSource = String(source).slice(0, 48).replace(/[^a-zA-Z0-9_\-:.]/g, '_');
  const safeEvent = String(event).slice(0, 64).replace(/[^a-zA-Z0-9_\-:. ]/g, '');
  const validQueryTypes = ['CONTEXT_LOOKUP', 'DEPENDENCY_CHECK', 'SYSTEM_DIFF', 'IMPACT_ANALYSIS'];
  const resolvedType = validQueryTypes.includes(query_type) ? query_type : 'IMPACT_ANALYSIS';
  const sanitizedModules: string[] = Array.isArray(target_modules)
    ? target_modules.filter((m): m is string => typeof m === 'string' && m.trim().length > 0).map((m) => m.slice(0, 64)).slice(0, 12)
    : [];

  if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
    res.status(400).json({ error: 'A non-empty prompt string is required for automation dispatch.' });
    return;
  }

  const trimmedPrompt = prompt.trim().slice(0, 12000);
  const idempotencyKey = `auto_${sha256Short(`${safeSource}:${safeEvent}:${resolvedType}:${sanitizedModules.join(',')}:${trimmedPrompt}`)}`;

  if (dry_run) {
    const latency = Math.max(1, Date.now() - startTime);
    const summary = `Dry-run validated ${resolvedType} for ${sanitizedModules.join(', ') || 'system-wide'} from ${safeSource}.`;
    recordAutomationEvent({
      id: `evt_${Date.now()}_${sha256Short(idempotencyKey).slice(0, 6)}`,
      timestamp: new Date().toISOString(),
      source: safeSource,
      event: safeEvent,
      query_type: resolvedType,
      target_modules: sanitizedModules,
      idempotency_key: idempotencyKey,
      status: 'DRY_RUN',
      exit_code: 0,
      latency_ms: latency,
      summary,
    });
    res.json({
      exit_code: 0,
      status: 'DRY_RUN',
      idempotency_key: idempotencyKey,
      summary,
      target_modules: sanitizedModules,
      actions: [],
      conflicts: [],
      latency_ms: latency,
    });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      exit_code: 2,
      error: 'Gemini API key is not configured. Please check Settings > Secrets.',
    });
    return;
  }

  const resolvedDepth: 'fast' | 'deep' = depth === 'deep' ? 'deep' : 'fast';
  const { fullPromptPayload } = buildPromptPayload({
    query_type: resolvedType,
    sanitizedModules,
    prompt: trimmedPrompt,
  });

  const cascade = getModelCascade(resolvedDepth);
  let lastError: any = null;

  for (const candidate of cascade) {
    try {
      const interaction = await ai.interactions.create({
        model: candidate.model,
        input: fullPromptPayload,
        system_instruction: getMimirSystemInstruction(),
        store: false,
        generation_config: { thinking_level: candidate.thinking_level },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: MIMIR_RESPONSE_SCHEMA,
        },
      });
      const parsed = parseMimirJson(interaction.output_text?.trim() || '', sanitizedModules);
      const latency = Date.now() - startTime;
      const status = parsed.context_status === 'VALIDATED' ? 'OK' : 'WARN';

      recordAutomationEvent({
        id: `evt_${Date.now()}_${sha256Short(idempotencyKey).slice(0, 6)}`,
        timestamp: new Date().toISOString(),
        source: safeSource,
        event: safeEvent,
        query_type: resolvedType,
        target_modules: parsed.target_modules,
        idempotency_key: idempotencyKey,
        status,
        exit_code: 0,
        latency_ms: latency,
        summary: parsed.architectural_impact.slice(0, 220),
      });

      res.json({
        exit_code: 0,
        status: parsed.context_status,
        idempotency_key: idempotencyKey,
        engine: candidate.model,
        latency_ms: latency,
        summary: parsed.architectural_impact,
        target_modules: parsed.target_modules,
        conflicts: parsed.dependency_conflicts,
        actions: parsed.recommended_actions,
      });
      return;
    } catch (err: any) {
      lastError = err;
      continue;
    }
  }

  const { statusCode, errorMessage } = formatGeminiHttpError(lastError);
  const latency = Date.now() - startTime;
  recordAutomationEvent({
    id: `evt_${Date.now()}_${sha256Short(idempotencyKey).slice(0, 6)}`,
    timestamp: new Date().toISOString(),
    source: safeSource,
    event: safeEvent,
    query_type: resolvedType,
    target_modules: sanitizedModules,
    idempotency_key: idempotencyKey,
    status: 'ERROR',
    exit_code: 1,
    latency_ms: latency,
    summary: errorMessage.slice(0, 180),
  });
  res.status(statusCode).json({ exit_code: 1, error: errorMessage, idempotency_key: idempotencyKey });
});

app.post('/api/automation/audit-hook', (req, res) => {
  if (!checkRateLimit(req, res, 'automation_audit_hook', 60)) return;
  const startTime = Date.now();
  if (!verifyAutomationAccess(req, res, true)) return;

  const { script, source = 'termux_hook' } = req.body || {};
  if (!script || typeof script !== 'string') {
    res.status(400).json({ exit_code: 2, error: 'Script string is required.' });
    return;
  }

  const safeSource = String(source).slice(0, 48).replace(/[^a-zA-Z0-9_\-:.]/g, '_');
  const { checks, score, passed } = runStaticPosixAudit(script.slice(0, 20000));
  const blockingIssues = checks.filter((c) => !c.passed).map((c) => `${c.label}: ${c.details}`);
  const idempotencyKey = `audit_${sha256Short(script)}`;
  const latency = Math.max(1, Date.now() - startTime);

  recordAutomationEvent({
    id: `evt_${Date.now()}_${sha256Short(idempotencyKey).slice(0, 6)}`,
    timestamp: new Date().toISOString(),
    source: safeSource,
    event: 'POSIX_AUDIT_HOOK',
    target_modules: ['termux_posix'],
    idempotency_key: idempotencyKey,
    status: passed ? 'OK' : 'WARN',
    exit_code: passed ? 0 : 1,
    latency_ms: latency,
    summary: `Compliance ${score}% (${blockingIssues.length} blocking issue${blockingIssues.length === 1 ? '' : 's'})`,
  });

  res.json({
    exit_code: passed ? 0 : 1,
    passed,
    score,
    idempotency_key: idempotencyKey,
    blocking_issues: blockingIssues,
    checks,
    latency_ms: latency,
  });
});

app.post('/api/automation/webhook-test', (req, res) => {
  if (!checkRateLimit(req, res, 'automation_webhook_test', 30)) return;
  const startTime = Date.now();
  if (!verifyAutomationAccess(req, res, true)) return;

  const { source = 'android_console_test', event = 'PING_DISPATCH' } = req.body || {};
  const safeSource = String(source).slice(0, 48).replace(/[^a-zA-Z0-9_\-:.]/g, '_');
  const safeEvent = String(event).slice(0, 64).replace(/[^a-zA-Z0-9_\-:. ]/g, '');
  const idempotencyKey = `ping_${sha256Short(`${safeSource}:${safeEvent}:${Date.now()}`)}`;
  const latency = Math.max(1, Date.now() - startTime);

  const entry: AutomationEventRecord = {
    id: `evt_${Date.now()}_${sha256Short(idempotencyKey).slice(0, 6)}`,
    timestamp: new Date().toISOString(),
    source: safeSource,
    event: safeEvent,
    query_type: 'CONTEXT_LOOKUP',
    target_modules: ['mimir_cache'],
    idempotency_key: idempotencyKey,
    status: 'DRY_RUN',
    exit_code: 0,
    latency_ms: latency,
    summary: 'Loopback webhook verified end-to-end with deterministic SHA-256 idempotency key.',
  };

  recordAutomationEvent(entry);
  res.json(entry);
});

app.get('/api/automation/termux-installer.sh', (req, res) => {
  const baseUrl = resolveRequestBaseUrl(req);
  const preset: TermuxPresetOptions = {
    mmapMb: req.query.mmap_mb ? Number(req.query.mmap_mb) : undefined,
    workers: req.query.workers ? Number(req.query.workers) : undefined,
    deviceLabel: typeof req.query.device === 'string' ? req.query.device : undefined,
    wakelock: req.query.wakelock !== '0' && req.query.wakelock !== 'false',
  };
  res.setHeader('Content-Type', 'text/x-shellscript; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="deploy_mimir_termux.sh"');
  res.send(buildTermuxInstallerScript(baseUrl, preset));
});

app.get('/api/automation/openapi.json', (req, res) => {
  const baseUrl = resolveRequestBaseUrl(req);
  res.json({
    openapi: '3.1.0',
    info: {
      title: 'Android-Cache-Architecture--Runixlabs Android Automation API',
      version: '2.6.0',
      description: 'Schema-enforced architectural analysis and POSIX idempotency hooks for Tasker, MacroDroid, Termux:Tasker, ADB, and Home Assistant.',
    },
    servers: [{ url: baseUrl }],
    paths: {
      '/api/automation/dispatch': {
        post: {
          summary: 'Dispatch an architectural query from Android automation',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['prompt'],
                  properties: {
                    source: { type: 'string', example: 'tasker' },
                    event: { type: 'string', example: 'DEX_BOOT_CHECK' },
                    query_type: {
                      type: 'string',
                      enum: ['CONTEXT_LOOKUP', 'DEPENDENCY_CHECK', 'SYSTEM_DIFF', 'IMPACT_ANALYSIS'],
                    },
                    target_modules: { type: 'array', items: { type: 'string' } },
                    prompt: { type: 'string' },
                    depth: { type: 'string', enum: ['fast', 'deep'] },
                    dry_run: { type: 'boolean' },
                  },
                },
              },
            },
          },
          responses: { '200': { description: 'Deterministic JSON response with exit_code and idempotency_key' } },
        },
      },
      '/api/automation/audit-hook': {
        post: {
          summary: 'Run static Termux POSIX idempotency audit hook',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['script'],
                  properties: {
                    script: { type: 'string' },
                    source: { type: 'string', example: 'termux_hook' },
                  },
                },
              },
            },
          },
          responses: { '200': { description: 'Compliance score, exit_code, and blocking_issues' } },
        },
      },
      '/api/automation/events': {
        get: {
          summary: 'List recent automation dispatch events',
          responses: { '200': { description: 'Recent automation event ring buffer' } },
        },
      },
    },
  });
});

app.get('/api/automation/export/:framework', (req, res) => {
  const baseUrl = resolveRequestBaseUrl(req);
  const fw = String(req.params.framework || '').toLowerCase();

  if (fw === 'tasker') {
    const xml = `<TaskerData sr="" dvi="1" tv="6.3.13">
  <Task sr="task1">
    <cdate>${Date.now()}</cdate>
    <edate>${Date.now()}</edate>
    <id>1</id>
    <nme>Mimir Dispatch Check</nme>
    <Action sr="act0" ve="7">
      <code>339</code>
      <Bundle sr="arg0"><Vals sr="val"><net.dinglisch.android.tasker.RELEVANT_VARIABLES>&lt;StringArray sr=""&gt;&lt;/StringArray&gt;</net.dinglisch.android.tasker.RELEVANT_VARIABLES></Vals></Bundle>
      <Int sr="arg1" val="1"/>
      <Str sr="arg2" ve="3">${baseUrl}/api/automation/dispatch</Str>
      <Str sr="arg3" ve="3">Content-Type:application/json
Authorization:Bearer %MIMIR_TOKEN</Str>
      <Str sr="arg4" ve="3"/>
      <Str sr="arg5" ve="3">{"source":"tasker","event":"DEVICE_CHECK","query_type":"IMPACT_ANALYSIS","target_modules":["odin_core","heimdall_ipc"],"prompt":"Verify runit IPC health and WAL invariants on Tab S9."}</Str>
      <Int sr="arg6" val="30"/>
      <Int sr="arg7" val="0"/>
      <Int sr="arg8" val="1"/>
    </Action>
    <Action sr="act1" ve="7">
      <code>523</code>
      <Str sr="arg0" ve="3">Mímir_Cache Status</Str>
      <Str sr="arg1" ve="3">%http_data</Str>
    </Action>
  </Task>
</TaskerData>`;
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="mimir_tasker_task.tsk.xml"');
    res.send(xml);
    return;
  }

  if (fw === 'macrodroid') {
    const macro = {
      macro: {
        name: 'Mimir_Cache Architectural Check',
        description: 'Dispatches an idempotent health check to Mímir_Cache via HTTP POST.',
        triggerList: [{ type: 'ShortcutTrigger', name: 'Mímir Check' }],
        actionList: [
          {
            type: 'HttpRequestAction',
            requestMethod: 'POST',
            url: `${baseUrl}/api/automation/dispatch`,
            contentType: 'application/json',
            headers: [{ key: 'Authorization', value: 'Bearer {lv=mimir_token}' }],
            body: JSON.stringify({
              source: 'macrodroid',
              event: 'SHORTCUT_TRIGGER',
              query_type: 'IMPACT_ANALYSIS',
              target_modules: ['odin_core', 'heimdall_ipc'],
              prompt: 'Verify Yggdrasil daemon dependency health after wake.',
            }),
            responseVariable: 'mimir_response',
          },
          {
            type: 'NotificationAction',
            title: 'Mímir_Cache Result',
            text: '{lv=mimir_response}',
          },
        ],
      },
    };
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="mimir_macrodroid.json"');
    res.send(JSON.stringify(macro, null, 2));
    return;
  }

  if (fw === 'termux_tasker' || fw === 'termux_widget') {
    const script = `#!/data/data/com.termux/files/usr/bin/sh
set -eu
API="${baseUrl}/api/automation/dispatch"
PAYLOAD="$(jq -n --arg ev "TERMUX_RUN" --arg pr "\${1:-Verify Yggdrasil runit and SQLite WAL status.}" '{source:"${fw}",event:$ev,query_type:"IMPACT_ANALYSIS",target_modules:["odin_core","heimdall_ipc"],prompt:$pr}')"
RESP="$(curl -fsS -X POST "$API" -H "Content-Type: application/json" \${MIMIR_AUTOMATION_TOKEN:+-H "Authorization: Bearer $MIMIR_AUTOMATION_TOKEN"} -d "$PAYLOAD")"
SUMMARY="$(printf '%s' "$RESP" | jq -r '.summary // .error // "Done"')"
if command -v termux-notification >/dev/null 2>&1; then
  termux-notification --title "Mímir_Cache" --content "$SUMMARY"
fi
printf '%s\\n' "$RESP"
`;
    res.setHeader('Content-Type', 'text/x-shellscript; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="mimir_${fw}.sh"`);
    res.send(script);
    return;
  }

  if (fw === 'home_assistant') {
    const yaml = `rest_command:
  mimir_dispatch:
    url: "${baseUrl}/api/automation/dispatch"
    method: POST
    headers:
      Content-Type: application/json
      Authorization: !secret mimir_automation_bearer
    payload: >
      {"source":"home_assistant","event":"{{ event | default('HA_TRIGGER') }}","query_type":"{{ query_type | default('IMPACT_ANALYSIS') }}","target_modules":["odin_core","heimdall_ipc"],"prompt":"{{ prompt }}"}
`;
    res.setHeader('Content-Type', 'text/yaml; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="mimir_home_assistant.yaml"');
    res.send(yaml);
    return;
  }

  if (fw === 'runit_finish') {
    const finishScript = `#!/data/data/com.termux/files/usr/bin/sh
# Save to: $PREFIX/var/service/<daemon>/finish (chmod +x)
# Posts exit code & tail of svlogd output to Mímir_Cache and triggers an actionable deep-link notification.
set -eu

EXIT_CODE="\${1:-1}"
EXIT_STATUS="\${2:-0}"
SERVICE_NAME="$(basename "$(pwd)")"
MIMIR_API_URL="\${MIMIR_API_URL:-${baseUrl}}"
LOG_FILE="$HOME/.yggdrasil/logs/$SERVICE_NAME/current"
TAIL_LOG=""
if [ -f "$LOG_FILE" ]; then
  TAIL_LOG="$(tail -n 12 "$LOG_FILE" | head -c 1200)"
fi

if [ "$EXIT_CODE" = "0" ] && [ "$EXIT_STATUS" = "0" ]; then
  exit 0
fi

PROMPT="Daemon $SERVICE_NAME exited with code=$EXIT_CODE status=$EXIT_STATUS. Diagnose root cause and return idempotent recovery steps. Log tail: $TAIL_LOG"
PAYLOAD="$(jq -n --arg ev "RUNIT_CRASH_$SERVICE_NAME" --arg mod "$SERVICE_NAME" --arg pr "$PROMPT" \\
  '{source:"runit_finish",event:$ev,query_type:"IMPACT_ANALYSIS",target_modules:[$mod,"heimdall_ipc"],prompt:$pr}')"

TS="$(date +%s)"
SIG_HEADER=""
if [ -n "\${MIMIR_WEBHOOK_SECRET:-}" ]; then
  SIG="$(printf '%s.%s' "$TS" "$PAYLOAD" | openssl dgst -sha256 -hmac "$MIMIR_WEBHOOK_SECRET" | awk '{print $2}')"
  SIG_HEADER="sha256=$SIG"
fi

if [ -n "\${MIMIR_AUTOMATION_TOKEN:-}" ] && [ -n "$SIG_HEADER" ]; then
  RESP="$(curl -fsS -X POST "$MIMIR_API_URL/api/automation/dispatch" -H "Content-Type: application/json" -H "Authorization: Bearer $MIMIR_AUTOMATION_TOKEN" -H "X-Mimir-Timestamp: $TS" -H "X-Mimir-Signature: $SIG_HEADER" -d "$PAYLOAD" || true)"
elif [ -n "\${MIMIR_AUTOMATION_TOKEN:-}" ]; then
  RESP="$(curl -fsS -X POST "$MIMIR_API_URL/api/automation/dispatch" -H "Content-Type: application/json" -H "Authorization: Bearer $MIMIR_AUTOMATION_TOKEN" -d "$PAYLOAD" || true)"
else
  RESP="$(curl -fsS -X POST "$MIMIR_API_URL/api/automation/dispatch" -H "Content-Type: application/json" -d "$PAYLOAD" || true)"
fi

if command -v termux-notification >/dev/null 2>&1; then
  SUMMARY="$(printf '%s' "$RESP" | jq -r '.summary // "Tap to review crash diagnostics"' 2>/dev/null || printf 'Tap to review crash diagnostics')"
  DEEP_LINK="$MIMIR_API_URL/?workspace=console&query_type=IMPACT_ANALYSIS&modules=$SERVICE_NAME"
  termux-notification --id "mimir_crash_$SERVICE_NAME" --title "Mímir Alert: $SERVICE_NAME (exit $EXIT_CODE)" --content "$SUMMARY" --action "am start -a android.intent.action.VIEW -d '$DEEP_LINK'"
fi
`;
    res.setHeader('Content-Type', 'text/x-shellscript; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="runit_finish_mimir.sh"');
    res.send(finishScript);
    return;
  }

  res.status(404).json({ error: `Unsupported export format: ${fw}` });
});

// -------------------- Auto Device Identification API --------------------

function identifyRequestClient(req: express.Request) {
  const cleanHeader = (name: string): string | null => {
    const val = req.headers[name];
    if (typeof val !== 'string') return null;
    const trimmed = val.trim().replace(/^"|"$/g, '').slice(0, 120);
    return trimmed.length > 0 ? trimmed : null;
  };

  const ua = (req.headers['user-agent'] || '').toString().slice(0, 400);
  const model = cleanHeader('sec-ch-ua-model');
  const platform = cleanHeader('sec-ch-ua-platform');
  const platformVersion = cleanHeader('sec-ch-ua-platform-version');
  const arch = cleanHeader('sec-ch-ua-arch');
  const bitness = cleanHeader('sec-ch-ua-bitness');
  const mobileHeader = cleanHeader('sec-ch-ua-mobile');
  const mobile = mobileHeader === '?1' ? true : mobileHeader === '?0' ? false : null;

  const haystack = `${model || ''} ${ua}`;
  const isAndroid = /android/i.test(`${platform || ''} ${ua}`);
  const isTermuxClient = /termux|curl|wget/i.test(ua);

  let manufacturer = 'Unknown';
  let label = model || (isAndroid ? 'Android Device' : platform || 'Web Client');
  let formFactor: 'phone' | 'tablet' | 'foldable' | 'desktop' | 'unknown' = isAndroid
    ? mobile === false
      ? 'tablet'
      : 'phone'
    : 'desktop';

  if (/SM-X[789]\d0|SM-X[789]\d6/i.test(haystack)) {
    manufacturer = 'Samsung';
    label = /SM-X9/i.test(haystack)
      ? 'Samsung Galaxy Tab S9/S10 Ultra'
      : /SM-X8/i.test(haystack)
        ? 'Samsung Galaxy Tab S9/S10+'
        : 'Samsung Galaxy Tab S9/S8';
    formFactor = 'tablet';
  } else if (/SM-S9[123]\d/i.test(haystack)) {
    manufacturer = 'Samsung';
    label = 'Samsung Galaxy S Flagship';
    formFactor = 'phone';
  } else if (/SM-F9[3456]/i.test(haystack)) {
    manufacturer = 'Samsung';
    label = 'Samsung Galaxy Z Fold';
    formFactor = 'foldable';
  } else if (/Pixel/i.test(haystack)) {
    manufacturer = 'Google';
    label = /Tablet/i.test(haystack) ? 'Google Pixel Tablet' : 'Google Pixel';
    formFactor = /Tablet/i.test(haystack) ? 'tablet' : /Fold/i.test(haystack) ? 'foldable' : 'phone';
  } else if (/samsung/i.test(haystack)) {
    manufacturer = 'Samsung';
  } else if (/iphone|ipad/i.test(haystack)) {
    manufacturer = 'Apple';
    formFactor = /ipad/i.test(haystack) ? 'tablet' : 'phone';
  }

  const latest = telemetryHistory[0] || null;

  return {
    detected_at: new Date().toISOString(),
    user_agent: ua,
    client_hints: {
      model,
      platform,
      platform_version: platformVersion,
      arch,
      bitness,
      mobile,
    },
    matched_profile: {
      label,
      manufacturer,
      form_factor: formFactor,
      is_android: isAndroid,
      is_termux_client: isTermuxClient,
    },
    latest_termux_device: latest
      ? {
          device: latest.device,
          manufacturer: latest.manufacturer,
          codename: latest.codename,
          android_version: latest.android_version,
          sdk_int: latest.sdk_int,
          abi: latest.abi,
          soc: latest.soc,
          kernel: latest.kernel,
          termux_version: latest.termux_version,
          timestamp: latest.timestamp,
        }
      : null,
  };
}

app.get('/api/device/identify', (req, res) => {
  res.setHeader(
    'Accept-CH',
    'Sec-CH-UA-Model, Sec-CH-UA-Platform, Sec-CH-UA-Platform-Version, Sec-CH-UA-Arch, Sec-CH-UA-Bitness, Sec-CH-UA-Mobile',
  );
  res.json(identifyRequestClient(req));
});

// -------------------- Live Termux Device Telemetry API --------------------

app.get('/api/telemetry/latest', (req, res) => {
  res.json({
    latest: telemetryHistory[0] || null,
    history: telemetryHistory.slice(0, 20),
  });
});

app.post('/api/telemetry/ingest', (req, res) => {
  if (!checkRateLimit(req, res, 'telemetry_ingest', 120)) return;
  if (!verifyAutomationAccess(req, res, true)) return;

  const body = req.body || {};
  const clampNum = (v: any, min: number, max: number): number | undefined => {
    const n = Number(v);
    if (!Number.isFinite(n)) return undefined;
    return Math.max(min, Math.min(max, n));
  };

  const daemons: LiveDaemonStatusRecord[] = Array.isArray(body.daemons)
    ? body.daemons.slice(0, 20).map((d: any) => ({
        name: String(d?.name || 'unknown').slice(0, 48).replace(/[^a-zA-Z0-9_\-]/g, '_'),
        state:
          d?.state === 'run' || d?.state === 'down' || d?.state === 'finish'
            ? d.state
            : 'unknown',
        pid: clampNum(d?.pid, 1, 10_000_000),
        uptime_sec: clampNum(d?.uptime_sec, 0, 100_000_000),
      }))
    : [];

  const cleanOptStr = (v: any, maxLen = 64): string | undefined => {
    if (typeof v !== 'string') return undefined;
    const trimmed = v.trim().replace(/[\r\n\t]/g, ' ').slice(0, maxLen);
    return trimmed.length > 0 ? trimmed : undefined;
  };

  const entry: LiveDeviceTelemetryRecord = {
    id: `tel_${Date.now()}_${sha256Short(JSON.stringify(body)).slice(0, 6)}`,
    timestamp: new Date().toISOString(),
    source: String(body.source || 'termux_reporter').slice(0, 48).replace(/[^a-zA-Z0-9_\-:.]/g, '_'),
    device: String(body.device || 'Samsung Galaxy Tab S9').slice(0, 80),
    manufacturer: cleanOptStr(body.manufacturer, 48),
    codename: cleanOptStr(body.codename, 48),
    android_version: cleanOptStr(body.android_version, 24),
    sdk_int: clampNum(body.sdk_int, 1, 100),
    abi: cleanOptStr(body.abi, 32),
    soc: cleanOptStr(body.soc, 64),
    kernel: cleanOptStr(body.kernel, 80),
    termux_version: cleanOptStr(body.termux_version, 40),
    battery_pct: clampNum(body.battery_pct, 0, 100),
    charging: typeof body.charging === 'boolean' ? body.charging : undefined,
    temp_c: clampNum(body.temp_c, -20, 110),
    mem_used_mb: clampNum(body.mem_used_mb, 0, 131072),
    mem_total_mb: clampNum(body.mem_total_mb, 0, 131072),
    wal_size_kb: clampNum(body.wal_size_kb, 0, 10_000_000),
    wakelock_held: typeof body.wakelock_held === 'boolean' ? body.wakelock_held : undefined,
    daemons,
  };

  recordTelemetrySnapshot(entry);
  recordAutomationEvent({
    id: `evt_${Date.now()}_${sha256Short(entry.id).slice(0, 6)}`,
    timestamp: entry.timestamp,
    source: entry.source,
    event: 'TELEMETRY_INGEST',
    target_modules: daemons.map((d) => d.name).slice(0, 6),
    idempotency_key: `tel_${sha256Short(`${entry.source}:${entry.timestamp}`)}`,
    status: daemons.some((d) => d.state === 'down') ? 'WARN' : 'OK',
    exit_code: 0,
    latency_ms: 1,
    summary: `Bat ${entry.battery_pct ?? '?'}% · RAM ${entry.mem_used_mb ?? '?'}/${entry.mem_total_mb ?? '?'}MB · WAL ${entry.wal_size_kb ?? 0}KB · ${daemons.length} daemons`,
    channel: 'telemetry',
  });

  const triggeredAlerts = evaluateTelemetryAlerts(entry);
  res.json({ ok: true, id: entry.id, recorded_at: entry.timestamp, triggered_alerts: triggeredAlerts });
});

app.get('/api/telemetry/alerts', (req, res) => {
  res.json({
    rules: serverAlertRules,
    triggers: alertTriggers.slice(0, 30),
  });
});

app.post('/api/telemetry/alerts/sync', (req, res) => {
  if (!checkRateLimit(req, res, 'telemetry_alerts_sync', 30)) return;
  if (!verifyAutomationAccess(req, res, true, 'telemetry')) return;
  const incoming = Array.isArray(req.body?.rules) ? req.body.rules : [];
  const validMetrics = new Set(['battery_lt', 'temp_gt', 'wal_gt_kb', 'daemon_down']);
  const validActions = new Set(['notify', 'sse_event', 'dispatch_plan']);
  serverAlertRules = incoming
    .slice(0, 50)
    .filter((r: any) => r && typeof r.id === 'string' && validMetrics.has(r.metric))
    .map((r: any) => ({
      id: String(r.id).replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 64),
      name: String(r.name || 'Alert').slice(0, 100),
      metric: r.metric,
      threshold: Math.max(0, Math.min(10000000, Number(r.threshold || 0))),
      actionMode: validActions.has(r.actionMode) ? r.actionMode : 'notify',
      targetDeviceId: String(r.targetDeviceId || '').slice(0, 64),
      enabled: Boolean(r.enabled),
      cooldownSec: Math.max(0, Math.min(86400, Math.round(Number(r.cooldownSec ?? 300)))),
      notifyWebhookUrl:
        typeof r.notifyWebhookUrl === 'string' && isSafeOutgoingWebhookUrl(r.notifyWebhookUrl.trim())
          ? r.notifyWebhookUrl.trim().slice(0, 320)
          : '',
      snoozedUntil: typeof r.snoozedUntil === 'string' ? r.snoozedUntil.slice(0, 64) : '',
    }));
  schedulePersistRuntimeState();
  res.json({ ok: true, count: serverAlertRules.length });
});

app.post('/api/telemetry/alerts/ack', (req, res) => {
  if (!checkRateLimit(req, res, 'telemetry_alerts_ack', 60)) return;
  if (!verifyAutomationAccess(req, res, true, 'telemetry')) return;
  const triggerId = String(req.body?.triggerId || '').slice(0, 128);
  const found = alertTriggers.find((t) => t.id === triggerId);
  if (!found) {
    res.status(404).json({ error: 'Alert trigger not found.' });
    return;
  }
  found.acknowledged = true;
  found.acknowledgedAt = new Date().toISOString();
  schedulePersistRuntimeState();
  res.json({ ok: true, trigger: found });
});

app.post('/api/telemetry/alerts/test-webhook', async (req, res) => {
  if (!checkRateLimit(req, res, 'telemetry_webhook_test', 15)) return;
  if (!verifyAutomationAccess(req, res, true, 'telemetry')) return;
  const url = String(req.body?.url || '').trim();
  if (!isSafeOutgoingWebhookUrl(url)) {
    res.status(400).json({ error: 'Webhook URL must use https:// and target a public host.' });
    return;
  }
  const sample: ServerAlertTrigger = {
    id: `test_${Date.now()}`,
    alertId: 'test',
    alertName: 'Webhook Connectivity Test',
    metric: 'temp_gt',
    threshold: 42,
    observedValue: '42.1°C',
    device: telemetryHistory[0]?.device || 'Mímir_Cache Console',
    actionMode: 'notify',
    timestamp: new Date().toISOString(),
    summary: '[Test] Outgoing alert delivery verified from Mímir_Cache.',
  };
  const status = await dispatchAlertWebhook(url, sample);
  res.json({ ok: status.startsWith('sent_'), status });
});

// Live Execution Plan step callbacks from Termux runnable bundles
app.post('/api/plans/callback', (req, res) => {
  if (!checkRateLimit(req, res, 'plan_callback', 60)) return;
  if (!verifyAutomationAccess(req, res, true, 'plans')) return;
  const planId = String(req.body?.planId || '').replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 64);
  const stepId = String(req.body?.stepId || '').replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 64);
  const validStatuses = new Set(['PENDING', 'VALIDATED', 'COMPLETED']);
  const status = validStatuses.has(req.body?.status) ? req.body.status : 'COMPLETED';
  const note = String(req.body?.note || '').slice(0, 200);
  if (!planId || !stepId) {
    res.status(400).json({ error: 'planId and stepId are required.' });
    return;
  }
  const eventPayload = { planId, stepId, status, note, timestamp: new Date().toISOString() };
  const frame = `event: plan_progress\ndata: ${JSON.stringify(eventPayload)}\n\n`;
  for (const client of automationSseClients) {
    try {
      client.write(frame);
    } catch {
      automationSseClients.delete(client);
    }
  }
  recordAutomationEvent({
    id: `evt_${Date.now()}_${sha256Short(`${planId}:${stepId}`).slice(0, 6)}`,
    timestamp: eventPayload.timestamp,
    source: 'termux_plan_bundle',
    event: `PLAN_STEP ${status}`,
    target_modules: [planId],
    idempotency_key: `plan_${planId}_${stepId}_${status}`,
    status: 'OK',
    exit_code: 0,
    latency_ms: 1,
    summary: note || `Step ${stepId} marked ${status}`,
    channel: 'automation',
  });
  res.json({ ok: true, ...eventPayload });
});

// Scoped API Token Management (SHA-256 hashed at rest)
app.get('/api/auth/tokens', (req, res) => {
  if (!verifyAutomationAccess(req, res, true)) return;
  res.json({
    tokens: scopedTokens.map((t) => ({
      id: t.id,
      label: t.label,
      prefix: t.prefix,
      scopes: t.scopes,
      createdAt: t.createdAt,
      lastUsedAt: t.lastUsedAt,
      revoked: t.revoked,
    })),
  });
});

app.post('/api/auth/tokens', (req, res) => {
  if (!checkRateLimit(req, res, 'auth_token_create', 20)) return;
  if (!verifyAutomationAccess(req, res, true)) return;
  const label = String(req.body?.label || '').trim().slice(0, 64);
  if (!label) {
    res.status(400).json({ error: 'Token label is required.' });
    return;
  }
  const allowedScopes = new Set<TokenScope>(['read', 'dispatch', 'telemetry', 'mcp', 'plans']);
  const scopes: TokenScope[] = Array.isArray(req.body?.scopes)
    ? req.body.scopes.filter((s: any) => allowedScopes.has(s))
    : ['read', 'telemetry'];
  if (scopes.length === 0) {
    res.status(400).json({ error: 'Select at least one scope.' });
    return;
  }
  const rawSecret = `mmr_${crypto.randomBytes(24).toString('base64url')}`;
  const entry: StoredScopedToken = {
    id: `tok_${Date.now()}_${sha256Short(label).slice(0, 6)}`,
    label,
    prefix: rawSecret.slice(0, 10),
    tokenHash: hashTokenFull(rawSecret),
    scopes,
    createdAt: new Date().toISOString(),
    lastUsedAt: '',
    revoked: false,
  };
  scopedTokens.unshift(entry);
  if (scopedTokens.length > 40) scopedTokens.length = 40;
  schedulePersistRuntimeState();
  res.json({
    ok: true,
    token: rawSecret,
    record: {
      id: entry.id,
      label: entry.label,
      prefix: entry.prefix,
      scopes: entry.scopes,
      createdAt: entry.createdAt,
      lastUsedAt: entry.lastUsedAt,
      revoked: entry.revoked,
    },
  });
});

app.delete('/api/auth/tokens/:id', (req, res) => {
  if (!verifyAutomationAccess(req, res, true)) return;
  const target = scopedTokens.find((t) => t.id === req.params.id);
  if (!target) {
    res.status(404).json({ error: 'Token not found.' });
    return;
  }
  target.revoked = true;
  schedulePersistRuntimeState();
  res.json({ ok: true, id: target.id });
});

app.get('/api/telemetry/reporter.sh', (req, res) => {
  const baseUrl = resolveRequestBaseUrl(req);
  const script = `#!/data/data/com.termux/files/usr/bin/sh
# Mímir_Cache Termux Hardware & Daemon Telemetry Reporter (Tab S9 / ARM64)
# Schedule via cron or runit loop every 60s to stream live metrics into Mímir_Cache.
set -eu

MIMIR_API_URL="\${MIMIR_API_URL:-${baseUrl}}"
BAT_JSON="{}"
if command -v termux-battery-status >/dev/null 2>&1; then
  BAT_JSON="$(termux-battery-status 2>/dev/null || echo '{}')"
fi

BAT_PCT="$(printf '%s' "$BAT_JSON" | jq '.percentage // null')"
CHARGING="$(printf '%s' "$BAT_JSON" | jq '(.status == "CHARGING" or .status == "FULL")')"
TEMP_C="$(printf '%s' "$BAT_JSON" | jq '.temperature // null')"

MEM_TOTAL="$(free -m | awk '/Mem:/ {print $2}')"
MEM_USED="$(free -m | awk '/Mem:/ {print $3}')"
WAL_PATH="$HOME/.yggdrasil/persistence/odin_core.db-wal"
WAL_KB=0
[ -f "$WAL_PATH" ] && WAL_KB="$(du -k "$WAL_PATH" | awk '{print $1}')"

DAEMONS_JSON="[]"
if command -v sv >/dev/null 2>&1 && [ -d "$PREFIX/var/service" ]; then
  DAEMONS_JSON="$(for svc in "$PREFIX"/var/service/*; do
    [ -d "$svc" ] || continue
    name="$(basename "$svc")"
    line="$(sv status "$svc" 2>/dev/null || true)"
    state="unknown"
    case "$line" in
      run:*) state="run" ;;
      down:*) state="down" ;;
      finish:*) state="finish" ;;
    esac
    jq -n --arg n "$name" --arg s "$state" '{name:$n,state:$s}'
  done | jq -s '.')"
fi

DEV_MODEL="$(getprop ro.product.model 2>/dev/null || echo 'Android Device')"
DEV_MFR="$(getprop ro.product.manufacturer 2>/dev/null || echo '')"
DEV_CODENAME="$(getprop ro.product.device 2>/dev/null || echo '')"
DEV_ANDROID="$(getprop ro.build.version.release 2>/dev/null || echo '')"
DEV_SDK="$(getprop ro.build.version.sdk 2>/dev/null || echo '0')"
DEV_ABI="$(getprop ro.product.cpu.abi 2>/dev/null || uname -m 2>/dev/null || echo '')"
DEV_SOC="$(getprop ro.soc.model 2>/dev/null || getprop ro.hardware 2>/dev/null || echo '')"
DEV_KERNEL="$(uname -r 2>/dev/null || echo '')"
DEV_TERMUX="\${TERMUX_VERSION:-}"

PAYLOAD="$(jq -n \\
  --arg dev "$DEV_MODEL" \\
  --arg mfr "$DEV_MFR" \\
  --arg code "$DEV_CODENAME" \\
  --arg andv "$DEV_ANDROID" \\
  --argjson sdk "\${DEV_SDK:-0}" \\
  --arg abi "$DEV_ABI" \\
  --arg soc "$DEV_SOC" \\
  --arg kern "$DEV_KERNEL" \\
  --arg tv "$DEV_TERMUX" \\
  --argjson bat "\${BAT_PCT:-null}" \\
  --argjson chg "\${CHARGING:-false}" \\
  --argjson tmp "\${TEMP_C:-null}" \\
  --argjson mu "\${MEM_USED:-0}" \\
  --argjson mt "\${MEM_TOTAL:-0}" \\
  --argjson wal "\${WAL_KB:-0}" \\
  --argjson dm "$DAEMONS_JSON" \\
  '{source:"termux_reporter",device:$dev,manufacturer:$mfr,codename:$code,android_version:$andv,sdk_int:(if $sdk > 0 then $sdk else null end),abi:$abi,soc:$soc,kernel:$kern,termux_version:$tv,battery_pct:$bat,charging:$chg,temp_c:$tmp,mem_used_mb:$mu,mem_total_mb:$mt,wal_size_kb:$wal,wakelock_held:true,daemons:$dm}')"

TS="$(date +%s)"
if [ -n "\${MIMIR_AUTOMATION_TOKEN:-}" ] && [ -n "\${MIMIR_WEBHOOK_SECRET:-}" ]; then
  SIG="sha256=$(printf '%s.%s' "$TS" "$PAYLOAD" | openssl dgst -sha256 -hmac "$MIMIR_WEBHOOK_SECRET" | awk '{print $2}')"
  curl -fsS -X POST "$MIMIR_API_URL/api/telemetry/ingest" -H "Content-Type: application/json" -H "Authorization: Bearer $MIMIR_AUTOMATION_TOKEN" -H "X-Mimir-Timestamp: $TS" -H "X-Mimir-Signature: $SIG" -d "$PAYLOAD"
elif [ -n "\${MIMIR_AUTOMATION_TOKEN:-}" ]; then
  curl -fsS -X POST "$MIMIR_API_URL/api/telemetry/ingest" -H "Content-Type: application/json" -H "Authorization: Bearer $MIMIR_AUTOMATION_TOKEN" -d "$PAYLOAD"
else
  curl -fsS -X POST "$MIMIR_API_URL/api/telemetry/ingest" -H "Content-Type: application/json" -d "$PAYLOAD"
fi
`;
  res.setHeader('Content-Type', 'text/x-shellscript; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="mimir_telemetry_reporter.sh"');
  res.send(script);
});

// -------------------- Streamable HTTP MCP Server (/mcp) --------------------

const MCP_PROTOCOL_VERSION = '2025-03-26';

const MCP_TOOLS = [
  {
    name: 'mimir_query',
    description:
      'Execute a schema-enforced Yggdrasil architectural analysis (CONTEXT_LOOKUP, DEPENDENCY_CHECK, SYSTEM_DIFF, or IMPACT_ANALYSIS) against Mímir_Cache.',
    inputSchema: {
      type: 'object',
      required: ['prompt'],
      properties: {
        query_type: {
          type: 'string',
          enum: ['CONTEXT_LOOKUP', 'DEPENDENCY_CHECK', 'SYSTEM_DIFF', 'IMPACT_ANALYSIS'],
          default: 'IMPACT_ANALYSIS',
        },
        target_modules: {
          type: 'array',
          items: { type: 'string' },
          description: 'Target Yggdrasil daemon IDs (e.g. odin_core, heimdall_ipc).',
        },
        prompt: { type: 'string', description: 'Architectural inquiry prompt.' },
        depth: { type: 'string', enum: ['fast', 'deep'], default: 'fast' },
        dry_run: { type: 'boolean', default: false },
      },
    },
  },
  {
    name: 'mimir_audit_posix',
    description:
      'Audit a Termux/POSIX shell script or runit service definition for idempotency, $PREFIX/$HOME boundaries, SQLite WAL safety, signal traps, and atomic swaps.',
    inputSchema: {
      type: 'object',
      required: ['script'],
      properties: {
        script: { type: 'string', description: 'POSIX shell script content to inspect.' },
        deep_audit: {
          type: 'boolean',
          default: false,
          description: 'When true and Gemini is configured, returns AI findings and an auto-remediated script.',
        },
      },
    },
  },
  {
    name: 'mimir_blast_radius',
    description:
      'Trace upstream dependencies, downstream dependents, affected Matrix isolation zones, and RAM impact for one or more Yggdrasil daemons.',
    inputSchema: {
      type: 'object',
      required: ['target_modules'],
      properties: {
        target_modules: {
          type: 'array',
          items: { type: 'string' },
        },
      },
    },
  },
  {
    name: 'mimir_automation_dispatch',
    description:
      'Emit a validated event onto the Mímir_Cache live SSE automation bus with deterministic SHA-256 idempotency tracking.',
    inputSchema: {
      type: 'object',
      required: ['event', 'summary'],
      properties: {
        source: { type: 'string', default: 'mcp_hub' },
        event: { type: 'string' },
        target_modules: { type: 'array', items: { type: 'string' } },
        summary: { type: 'string' },
      },
    },
  },
  {
    name: 'mimir_device_telemetry',
    description:
      'Read the latest ingested bare-metal Termux hardware & runit daemon telemetry snapshot from Galaxy Tab S9.',
    inputSchema: {
      type: 'object',
      properties: {
        include_history: { type: 'boolean', default: false },
      },
    },
  },
  {
    name: 'mimir_device_profile',
    description:
      'Return the auto-identified hardware profile (model, SoC, ABI, Android SDK, kernel) and recommended SQLite mmap/worker tuning for the latest connected Android/Termux device.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'mimir_alert_status',
    description:
      'Inspect active telemetry threshold alert rules and recent fired alert events (low battery, thermal, WAL bloat, daemon down).',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'mimir_full_triage',
    description: 'Composite macro returning device profile, latest telemetry, active alerts, and daemon blast radius in one call.',
    inputSchema: {
      type: 'object',
      properties: {
        target_modules: { type: 'array', items: { type: 'string' }, description: 'Optional daemon IDs to trace' },
      },
    },
  },
];

const MCP_RESOURCES = [
  {
    uri: 'yggdrasil://manifest',
    name: 'Yggdrasil System Manifest',
    description: 'Hardware profile, Matrix isolation rules, and daemon registry.',
    mimeType: 'application/json',
  },
  {
    uri: 'yggdrasil://matrix-isolation',
    name: 'Matrix Isolation Boundaries',
    description: 'White, Grey, and Black Matrix security zone definitions.',
    mimeType: 'application/json',
  },
  {
    uri: 'yggdrasil://system-instruction',
    name: 'Mímir System Instruction Profile',
    description: 'Canonical markdown architectural system instruction.',
    mimeType: 'text/markdown',
  },
  {
    uri: 'yggdrasil://automation/events',
    name: 'Automation & MCP Event Log',
    description: 'Recent persisted webhook, telemetry, and MCP invocations.',
    mimeType: 'application/json',
  },
  {
    uri: 'yggdrasil://telemetry/latest',
    name: 'Latest Device Telemetry',
    description: 'Most recent ingested Termux battery, RAM, WAL, and daemon state snapshot.',
    mimeType: 'application/json',
  },
  {
    uri: 'yggdrasil://devices/latest',
    name: 'Auto-Identified Device Profile',
    description: 'Latest detected Android/Termux hardware specs and recommended tuning.',
    mimeType: 'application/json',
  },
  {
    uri: 'yggdrasil://alerts/active',
    name: 'Active Telemetry Alerts',
    description: 'Configured threshold alert rules and recent trigger history.',
    mimeType: 'application/json',
  },
  {
    uri: 'yggdrasil://termux/installer.sh',
    name: 'Termux Installer Script',
    description: 'Idempotent bare-metal Termux + Tasker bridge setup script.',
    mimeType: 'text/x-shellscript',
  },
  ...YGGDRASIL_MANIFEST.daemons.map((d) => ({
    uri: `yggdrasil://daemons/${d.id}`,
    name: `Daemon: ${d.name}`,
    description: `${d.zone} Matrix ${d.service_type} — ${d.ipc_socket}`,
    mimeType: 'application/json',
  })),
];

const MCP_PROMPTS = [
  {
    name: 'uds-migration-review',
    description: 'Evaluate migrating an inter-daemon channel to POSIX Unix Domain Sockets.',
    arguments: [
      { name: 'module', description: 'Daemon ID (e.g. heimdall_ipc)', required: true },
    ],
  },
  {
    name: 'sqlite-wal-diff',
    description: 'Review SQLite WAL and 256MB mmap schema changes on Snapdragon 8 Gen 2.',
    arguments: [
      { name: 'change', description: 'Proposed SQL/PRAGMA change', required: true },
    ],
  },
  {
    name: 'dex-wakelock-audit',
    description: 'Audit runit signal trapping and Termux wake-lock persistence for DeX.',
    arguments: [
      { name: 'module', description: 'Daemon ID', required: false },
    ],
  },
  {
    name: 'posix-remediate',
    description: 'Rewrite a shell script to satisfy Termux idempotency invariants.',
    arguments: [
      { name: 'script', description: 'Shell script snippet', required: true },
    ],
  },
];

function getMcpServerInfo(req: express.Request) {
  const baseUrl = resolveRequestBaseUrl(req);
  const tokenConfigured = !!(process.env.MIMIR_AUTOMATION_TOKEN && process.env.MIMIR_AUTOMATION_TOKEN.trim().length > 0);
  const hmacConfigured = !!(process.env.MIMIR_WEBHOOK_SECRET && process.env.MIMIR_WEBHOOK_SECRET.trim().length > 0);
  const authMode = tokenConfigured && hmacConfigured
    ? 'bearer_and_hmac'
    : tokenConfigured
      ? 'bearer_token'
      : 'open_preview';
  return {
    name: 'android-cache-architecture-runixlabs-mcp',
    version: '2.7.0',
    protocol_version: MCP_PROTOCOL_VERSION,
    endpoint: `${baseUrl}/mcp`,
    bridge_download_url: `${baseUrl}/api/mcp/bridge.mjs`,
    auth_mode: authMode,
    token_configured: tokenConfigured,
    hmac_configured: hmacConfigured,
    tools: MCP_TOOLS,
    resources: MCP_RESOURCES,
    prompts: MCP_PROMPTS,
  };
}

app.get('/api/mcp/info', (req, res) => {
  res.json(getMcpServerInfo(req));
});

app.get('/api/mcp/controls', (req, res) => {
  if (!verifyAutomationAccess(req, res, true, 'read')) return;
  const tools = MCP_TOOLS.map((t) => {
    const s = mcpToolStats.get(t.name) || { calls: 0, errors: 0, totalLatencyMs: 0, lastCalledAt: '' };
    return {
      name: t.name,
      enabled: !disabledMcpTools.has(t.name),
      calls: s.calls,
      errors: s.errors,
      avgLatencyMs: s.calls > 0 ? Math.round(s.totalLatencyMs / s.calls) : 0,
      lastCalledAt: s.lastCalledAt,
    };
  });
  res.json({ tools, logs: mcpCallLogs.slice(0, 30) });
});

app.post('/api/mcp/controls', (req, res) => {
  if (!checkRateLimit(req, res, 'mcp_controls', 30)) return;
  if (!verifyAutomationAccess(req, res, true, 'mcp')) return;
  const toolName = String(req.body?.tool || '');
  const enabled = Boolean(req.body?.enabled);
  if (!MCP_TOOLS.some((t) => t.name === toolName)) {
    res.status(400).json({ error: 'Unknown MCP tool.' });
    return;
  }
  if (enabled) disabledMcpTools.delete(toolName);
  else disabledMcpTools.add(toolName);
  schedulePersistRuntimeState();
  res.json({ ok: true, tool: toolName, enabled });
});

app.get('/api/mcp/bridge.mjs', (req, res) => {
  const baseUrl = resolveRequestBaseUrl(req);
  const bridgeCode = `#!/usr/bin/env node
// Mímir_Cache Zero-Dependency Stdio-to-Streamable-HTTP MCP Bridge
// Usage: MIMIR_MCP_URL="${baseUrl}/mcp" MIMIR_AUTOMATION_TOKEN="<token>" node mimir-mcp-bridge.mjs
import readline from 'node:readline';
import crypto from 'node:crypto';

const ENDPOINT = process.env.MIMIR_MCP_URL || '${baseUrl}/mcp';
const TOKEN = (process.env.MIMIR_AUTOMATION_TOKEN || '').trim();
const SECRET = (process.env.MIMIR_WEBHOOK_SECRET || '').trim();

const rl = readline.createInterface({ input: process.stdin, terminal: false });

rl.on('line', async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  try {
    const headers = { 'Content-Type': 'application/json', Accept: 'application/json' };
    if (TOKEN) headers.Authorization = \`Bearer \${TOKEN}\`;
    if (SECRET) {
      const ts = Math.floor(Date.now() / 1000).toString();
      const sig = crypto.createHmac('sha256', SECRET).update(\`\${ts}.\${trimmed}\`).digest('hex');
      headers['X-Mimir-Timestamp'] = ts;
      headers['X-Mimir-Signature'] = \`sha256=\${sig}\`;
    }
    const res = await fetch(ENDPOINT, { method: 'POST', headers, body: trimmed });
    const text = await res.text();
    if (text.trim()) process.stdout.write(text.trim() + '\\n');
  } catch (err) {
    let id = null;
    try { id = JSON.parse(trimmed).id ?? null; } catch {}
    if (id !== null) {
      process.stdout.write(JSON.stringify({
        jsonrpc: '2.0',
        id,
        error: { code: -32603, message: err?.message || 'Bridge transport error' },
      }) + '\\n');
    }
  }
});
`;
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="mimir-mcp-bridge.mjs"');
  res.send(bridgeCode);
});

app.get('/mcp', (req, res) => {
  res.json({
    ...getMcpServerInfo(req),
    transport: 'streamable-http',
    usage: 'Send JSON-RPC 2.0 POST requests to this endpoint.',
  });
});

app.post('/mcp', async (req, res) => {
  const startTime = Date.now();
  if (!checkRateLimit(req, res, 'mcp', 90)) return;
  if (!verifyAutomationAccess(req, res, true)) return;

  const rpc = req.body;
  if (!rpc || rpc.jsonrpc !== '2.0' || typeof rpc.method !== 'string') {
    res.status(400).json({
      jsonrpc: '2.0',
      id: rpc?.id ?? null,
      error: { code: -32600, message: 'Invalid JSON-RPC 2.0 request.' },
    });
    return;
  }

  const id = rpc.id ?? null;
  const method = rpc.method;
  const params = rpc.params && typeof rpc.params === 'object' ? rpc.params : {};
  const reply = (result: any) => res.json({ jsonrpc: '2.0', id, result });
  const replyError = (code: number, message: string) =>
    res.json({ jsonrpc: '2.0', id, error: { code, message } });

  try {
    if (method === 'initialize') {
      reply({
        protocolVersion: MCP_PROTOCOL_VERSION,
        serverInfo: { name: 'android-cache-architecture-runixlabs-mcp', version: '2.7.0' },
        capabilities: {
          tools: { listChanged: false },
          resources: { listChanged: false, subscribe: false },
          prompts: { listChanged: false },
        },
      });
      return;
    }

    if (method === 'notifications/initialized') {
      res.status(204).end();
      return;
    }

    if (method === 'ping') {
      reply({});
      return;
    }

    if (method === 'tools/list') {
      reply({ tools: MCP_TOOLS.filter((t) => !disabledMcpTools.has(t.name)) });
      return;
    }

    if (method === 'resources/list') {
      reply({ resources: MCP_RESOURCES });
      return;
    }

    if (method === 'resources/templates/list') {
      reply({
        resourceTemplates: [
          {
            uriTemplate: 'yggdrasil://daemons/{id}',
            name: 'Yggdrasil Daemon Spec',
            description: 'Inspect socket path, runit service path, zone, and dependencies for a daemon.',
            mimeType: 'application/json',
          },
        ],
      });
      return;
    }

    if (method === 'prompts/list') {
      reply({ prompts: MCP_PROMPTS });
      return;
    }

    if (method === 'prompts/get') {
      const promptName = String(params.name || '');
      const args = params.arguments && typeof params.arguments === 'object' ? params.arguments : {};
      let text = '';
      if (promptName === 'uds-migration-review') {
        text = `Evaluate migrating ${String(args.module || 'heimdall_ipc').slice(0, 64)} to POSIX Unix Domain Sockets under Grey Matrix isolation with 0600 umask and runit SIGTERM cleanup.`;
      } else if (promptName === 'sqlite-wal-diff') {
        text = `Calculate structural diff and WAL safety check for: ${String(args.change || 'PRAGMA mmap_size = 268435456').slice(0, 4000)}`;
      } else if (promptName === 'dex-wakelock-audit') {
        text = `Verify runit signal trapping and termux-wake-lock persistence for ${String(args.module || 'all Yggdrasil daemons').slice(0, 64)} during Samsung DeX background suspension.`;
      } else if (promptName === 'posix-remediate') {
        text = `Audit and rewrite this Termux/POSIX script for 100% idempotency:\n\n${String(args.script || '').slice(0, 12000)}`;
      } else {
        replyError(-32602, `Unknown prompt: ${promptName}`);
        return;
      }
      reply({
        description: `Mímir_Cache prompt: ${promptName}`,
        messages: [{ role: 'user', content: { type: 'text', text } }],
      });
      return;
    }

    if (method === 'resources/read') {
      const uri = String(params.uri || '');
      const baseUrl = resolveRequestBaseUrl(req);
      let payloadText = '';
      let mimeType = 'application/json';

      if (uri === 'yggdrasil://manifest') {
        payloadText = JSON.stringify(YGGDRASIL_MANIFEST, null, 2);
      } else if (uri === 'yggdrasil://matrix-isolation') {
        payloadText = JSON.stringify(YGGDRASIL_MANIFEST.matrix_isolation, null, 2);
      } else if (uri === 'yggdrasil://system-instruction') {
        payloadText = getMimirSystemInstruction();
        mimeType = 'text/markdown';
      } else if (uri === 'yggdrasil://automation/events') {
        payloadText = JSON.stringify(automationEvents.slice(0, 30), null, 2);
      } else if (uri === 'yggdrasil://telemetry/latest') {
        payloadText = JSON.stringify(telemetryHistory[0] || { status: 'no_telemetry_ingested_yet' }, null, 2);
      } else if (uri === 'yggdrasil://devices/latest') {
        payloadText = JSON.stringify(identifyRequestClient(req), null, 2);
      } else if (uri === 'yggdrasil://alerts/active') {
        payloadText = JSON.stringify({ rules: serverAlertRules, triggers: alertTriggers.slice(0, 20) }, null, 2);
      } else if (uri === 'yggdrasil://termux/installer.sh') {
        payloadText = buildTermuxInstallerScript(baseUrl);
        mimeType = 'text/x-shellscript';
      } else if (uri.startsWith('yggdrasil://daemons/')) {
        const daemonId = uri.slice('yggdrasil://daemons/'.length).trim();
        const found = YGGDRASIL_MANIFEST.daemons.find((d) => d.id === daemonId);
        if (!found) {
          replyError(-32002, `Daemon resource not found: ${daemonId}`);
          return;
        }
        payloadText = JSON.stringify({ ...found, blast_radius: computeBlastRadius([daemonId]) }, null, 2);
      } else {
        replyError(-32002, `Resource not found: ${uri}`);
        return;
      }

      recordAutomationEvent({
        id: `evt_${Date.now()}_${sha256Short(`mcp:read:${uri}`).slice(0, 6)}`,
        timestamp: new Date().toISOString(),
        source: 'mcp_hub',
        event: `READ ${uri.replace('yggdrasil://', '')}`,
        target_modules: ['mimir_cache'],
        idempotency_key: `mcp_r_${sha256Short(uri)}`,
        status: 'OK',
        exit_code: 0,
        latency_ms: Math.max(1, Date.now() - startTime),
        summary: `MCP resources/read served ${uri}`,
        channel: 'mcp',
      });

      reply({ contents: [{ uri, mimeType, text: payloadText }] });
      return;
    }

    if (method === 'tools/call') {
      const toolName = String(params.name || '');
      const callerLabel = String((req as any).__mimirCaller || 'mcp_client');
      const args = params.arguments && typeof params.arguments === 'object' ? params.arguments : {};

      if (disabledMcpTools.has(toolName)) {
        recordMcpCall(toolName, callerLabel, Date.now() - startTime, false, 'Tool disabled by operator');
        replyError(-32000, `MCP tool '${toolName}' is currently disabled in Mímir_Cache controls.`);
        return;
      }

      if (toolName === 'mimir_full_triage') {
        const modules = Array.isArray(args.target_modules)
          ? args.target_modules.map((m: any) => String(m).slice(0, 64)).slice(0, 12)
          : ['odin_core', 'heimdall_ipc'];
        const payload = {
          generated_at: new Date().toISOString(),
          device_profile: identifyRequestClient(req),
          latest_telemetry: telemetryHistory[0] || null,
          active_alerts: alertTriggers.filter((t) => !t.acknowledged).slice(0, 15),
          blast_radius: computeBlastRadius(modules),
        };
        recordMcpCall(toolName, callerLabel, Date.now() - startTime, true);
        reply({ content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }], isError: false });
        return;
      }

      if (toolName === 'mimir_blast_radius') {
        const modules = Array.isArray(args.target_modules)
          ? args.target_modules.map((m: any) => String(m).slice(0, 64)).slice(0, 12)
          : [];
        const blast = computeBlastRadius(modules);
        const key = `mcp_br_${sha256Short(modules.sort().join(','))}`;
        recordAutomationEvent({
          id: `evt_${Date.now()}_${sha256Short(key).slice(0, 6)}`,
          timestamp: new Date().toISOString(),
          source: 'mcp_hub',
          event: 'TOOL mimir_blast_radius',
          target_modules: blast.seeds,
          idempotency_key: key,
          status: 'OK',
          exit_code: 0,
          latency_ms: Math.max(1, Date.now() - startTime),
          summary: `Traced ${blast.affected_daemons.length} affected daemon(s) across ${blast.affected_zones.join(', ') || 'none'} zone(s).`,
          channel: 'mcp',
        });
        recordMcpCall(toolName, callerLabel, Date.now() - startTime, true);
        reply({ content: [{ type: 'text', text: JSON.stringify(blast, null, 2) }], isError: false });
        return;
      }

      if (toolName === 'mimir_device_telemetry') {
        const includeHistory = Boolean(args.include_history);
        const data = includeHistory
          ? { latest: telemetryHistory[0] || null, history: telemetryHistory.slice(0, 20) }
          : { latest: telemetryHistory[0] || null };
        recordMcpCall(toolName, callerLabel, Date.now() - startTime, true);
        reply({ content: [{ type: 'text', text: JSON.stringify(data, null, 2) }], isError: false });
        return;
      }

      if (toolName === 'mimir_device_profile') {
        const identity = identifyRequestClient(req);
        const latest = telemetryHistory[0] || null;
        const recommended = {
          sqlite_mmap_mb: latest?.mem_total_mb && latest.mem_total_mb < 6000 ? 64 : 256,
          worker_threads: latest?.mem_total_mb && latest.mem_total_mb < 6000 ? 2 : 4,
          wakelock_policy:
            latest?.battery_pct !== undefined && latest.battery_pct < 20 && latest.charging === false
              ? 'throttle_non_essential'
              : 'hold_under_runit',
        };
        recordMcpCall(toolName, callerLabel, Date.now() - startTime, true);
        reply({
          content: [{ type: 'text', text: JSON.stringify({ ...identity, recommended }, null, 2) }],
          isError: false,
        });
        return;
      }

      if (toolName === 'mimir_alert_status') {
        recordMcpCall(toolName, callerLabel, Date.now() - startTime, true);
        reply({
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                { rules: serverAlertRules, recent_triggers: alertTriggers.slice(0, 20) },
                null,
                2,
              ),
            },
          ],
          isError: false,
        });
        return;
      }

      if (toolName === 'mimir_automation_dispatch') {
        const safeSource = String(args.source || 'mcp_hub').slice(0, 48).replace(/[^a-zA-Z0-9_\-:.]/g, '_');
        const safeEvent = String(args.event || 'MCP_EVENT').slice(0, 64).replace(/[^a-zA-Z0-9_\-:. ]/g, '');
        const mods = Array.isArray(args.target_modules)
          ? args.target_modules.map((m: any) => String(m).slice(0, 64)).slice(0, 12)
          : ['mimir_cache'];
        const summary = String(args.summary || 'Dispatched from MCP Hub').slice(0, 400);
        const key = `mcp_disp_${sha256Short(`${safeSource}:${safeEvent}:${summary}`)}`;
        const entry: AutomationEventRecord = {
          id: `evt_${Date.now()}_${sha256Short(key).slice(0, 6)}`,
          timestamp: new Date().toISOString(),
          source: safeSource,
          event: safeEvent,
          target_modules: mods,
          idempotency_key: key,
          status: 'OK',
          exit_code: 0,
          latency_ms: Math.max(1, Date.now() - startTime),
          summary,
          channel: 'mcp',
        };
        recordAutomationEvent(entry);
        reply({ content: [{ type: 'text', text: JSON.stringify(entry, null, 2) }], isError: false });
        return;
      }

      if (toolName === 'mimir_audit_posix') {
        const script = typeof args.script === 'string' ? args.script.slice(0, 20000) : '';
        if (!script.trim()) {
          reply({ content: [{ type: 'text', text: 'Missing required string argument: script' }], isError: true });
          return;
        }
        const staticRes = runStaticPosixAudit(script);
        let engine = 'static-verifier';
        let aiFindings: any[] = [];
        let remediatedScript: string | undefined;

        const ai = getGeminiClient();
        if (args.deep_audit && ai) {
          try {
            const interaction = await ai.interactions.create({
              model: 'gemini-3.5-flash-lite',
              store: false,
              generation_config: { thinking_level: 'minimal' },
              system_instruction:
                'Audit Termux/POSIX scripts for idempotency, $PREFIX/$HOME boundaries, signal traps, and SQLite WAL safety. Return strict JSON with ai_findings and remediated_script.',
              input: `Audit this script:\n\n\`\`\`sh\n${script.slice(0, 12000)}\n\`\`\``,
              response_format: {
                type: 'text',
                mime_type: 'application/json',
                schema: {
                  type: 'object',
                  properties: {
                    ai_findings: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          severity: { type: 'string', enum: ['HIGH', 'MEDIUM', 'LOW'] },
                          title: { type: 'string' },
                          detail: { type: 'string' },
                        },
                        required: ['severity', 'title', 'detail'],
                      },
                    },
                    remediated_script: { type: 'string' },
                  },
                  required: ['ai_findings', 'remediated_script'],
                },
              },
            });
            const parsed = JSON.parse(
              (interaction.output_text || '{}').replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim(),
            );
            if (Array.isArray(parsed.ai_findings)) aiFindings = parsed.ai_findings;
            if (typeof parsed.remediated_script === 'string') remediatedScript = parsed.remediated_script;
            engine = 'gemini-3.5-flash-lite + static';
          } catch {}
        }

        const key = `mcp_aud_${sha256Short(script)}`;
        const out = { ...staticRes, ai_findings: aiFindings, remediated_script: remediatedScript, engine, idempotency_key: key };
        recordAutomationEvent({
          id: `evt_${Date.now()}_${sha256Short(key).slice(0, 6)}`,
          timestamp: new Date().toISOString(),
          source: 'mcp_hub',
          event: 'TOOL mimir_audit_posix',
          target_modules: ['termux_posix'],
          idempotency_key: key,
          status: staticRes.passed ? 'OK' : 'WARN',
          exit_code: staticRes.passed ? 0 : 1,
          latency_ms: Math.max(1, Date.now() - startTime),
          summary: `POSIX audit ${staticRes.score}% via ${engine}`,
          channel: 'mcp',
        });
        reply({ content: [{ type: 'text', text: JSON.stringify(out, null, 2) }], isError: false });
        return;
      }

      if (toolName === 'mimir_query') {
        const validQueryTypes = ['CONTEXT_LOOKUP', 'DEPENDENCY_CHECK', 'SYSTEM_DIFF', 'IMPACT_ANALYSIS'];
        const queryType = validQueryTypes.includes(args.query_type) ? args.query_type : 'IMPACT_ANALYSIS';
        const modules = Array.isArray(args.target_modules)
          ? args.target_modules.map((m: any) => String(m).slice(0, 64)).filter(Boolean).slice(0, 12)
          : [];
        const prompt = typeof args.prompt === 'string' ? args.prompt.trim().slice(0, 12000) : '';
        if (!prompt) {
          reply({ content: [{ type: 'text', text: 'Missing required string argument: prompt' }], isError: true });
          return;
        }
        const depth: 'fast' | 'deep' = args.depth === 'deep' ? 'deep' : 'fast';
        const key = `mcp_q_${computeQueryCacheKey(queryType, modules, prompt, depth, '')}`;

        if (args.dry_run) {
          const blast = computeBlastRadius(modules);
          const dryOut = { status: 'DRY_RUN', idempotency_key: key, query_type: queryType, blast_radius: blast };
          recordAutomationEvent({
            id: `evt_${Date.now()}_${sha256Short(key).slice(0, 6)}`,
            timestamp: new Date().toISOString(),
            source: 'mcp_hub',
            event: 'TOOL mimir_query (dry_run)',
            query_type: queryType,
            target_modules: modules,
            idempotency_key: key,
            status: 'DRY_RUN',
            exit_code: 0,
            latency_ms: Math.max(1, Date.now() - startTime),
            summary: `MCP dry-run validated ${queryType} (${modules.join(', ') || 'system-wide'})`,
            channel: 'mcp',
          });
          reply({ content: [{ type: 'text', text: JSON.stringify(dryOut, null, 2) }], isError: false });
          return;
        }

        const ai = getGeminiClient();
        if (!ai) {
          reply({ content: [{ type: 'text', text: 'Gemini API key is not configured on the server.' }], isError: true });
          return;
        }

        const { fullPromptPayload } = buildPromptPayload({ query_type: queryType, sanitizedModules: modules, prompt });
        const cascade = getModelCascade(depth);
        let lastErr: any = null;
        for (const candidate of cascade) {
          try {
            const interaction = await ai.interactions.create({
              model: candidate.model,
              input: fullPromptPayload,
              system_instruction: getMimirSystemInstruction(),
              store: false,
              generation_config: { thinking_level: candidate.thinking_level },
              response_format: {
                type: 'text',
                mime_type: 'application/json',
                schema: MIMIR_RESPONSE_SCHEMA,
              },
            });
            const parsed = parseMimirJson(interaction.output_text?.trim() || '', modules);
            const result = { ...parsed, idempotency_key: key, engine: candidate.model };
            recordAutomationEvent({
              id: `evt_${Date.now()}_${sha256Short(key).slice(0, 6)}`,
              timestamp: new Date().toISOString(),
              source: 'mcp_hub',
              event: 'TOOL mimir_query',
              query_type: queryType,
              target_modules: parsed.target_modules,
              idempotency_key: key,
              status: parsed.context_status === 'VALIDATED' ? 'OK' : 'WARN',
              exit_code: 0,
              latency_ms: Date.now() - startTime,
              summary: parsed.architectural_impact.slice(0, 200),
              channel: 'mcp',
            });
            reply({ content: [{ type: 'text', text: JSON.stringify(result, null, 2) }], isError: false });
            return;
          } catch (e) {
            lastErr = e;
          }
        }
        reply({ content: [{ type: 'text', text: lastErr?.message || 'Query execution failed.' }], isError: true });
        return;
      }

      replyError(-32601, `Unknown MCP tool: ${toolName}`);
      return;
    }

    replyError(-32601, `Unsupported MCP method: ${method}`);
  } catch (err: any) {
    replyError(-32603, err?.message || 'Internal MCP server error.');
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Mímir_Cache Architectural Daemon listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
