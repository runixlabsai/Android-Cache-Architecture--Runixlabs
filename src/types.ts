export type QueryType = 'CONTEXT_LOOKUP' | 'DEPENDENCY_CHECK' | 'SYSTEM_DIFF' | 'IMPACT_ANALYSIS';

export type ContextStatus = 'VALIDATED' | 'STALE' | 'AMBIGUOUS';

export type ReasoningDepth = 'fast' | 'deep';

export type ContextPackCategory = 'manifest' | 'runit' | 'sqlite' | 'architecture' | 'telemetry';

export interface ContextPack {
  id: string;
  title: string;
  category: ContextPackCategory;
  content: string;
  tokenEstimate: number;
  enabled: boolean;
  pinned?: boolean;
  version?: number;
  contentHash?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ContextPackRevision {
  id: string;
  version: number;
  title: string;
  category: ContextPackCategory;
  content: string;
  contentHash: string;
  tokenEstimate: number;
  createdAt: string;
}

export interface MimirQueryInput {
  query_type: QueryType;
  target_modules: string[];
  prompt: string;
  custom_context?: string;
  depth?: ReasoningDepth;
  context_packs?: { title: string; category: string; content: string }[];
  custom_system_instruction?: string;
}

export interface FollowUpTurn {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  engine?: string;
}

export interface MimirResponseOutput {
  context_status: ContextStatus;
  target_modules: string[];
  architectural_impact: string;
  dependency_conflicts: string[];
  recommended_actions: string[];
  execution_meta?: {
    latency_ms: number;
    engine: string;
    depth?: ReasoningDepth;
    cached_tokens_referenced: number;
    vault_tokens_injected?: number;
    memory_conserved_mb: number;
    timestamp: string;
    cache_hit?: boolean;
    interaction_id?: string;
    idempotency_key?: string;
  };
}

export interface QuerySnapshot {
  id: string;
  timestamp: string;
  title: string;
  input: MimirQueryInput;
  output: MimirResponseOutput;
}

export type ExecutionStepStatus = 'PENDING' | 'VALIDATED' | 'COMPLETED';

export interface ExecutionStep {
  id: string;
  phase: string;
  description: string;
  status: ExecutionStepStatus;
  module: string;
  rollbackCmd: string;
}

export type ExecutionPlanStatus = 'ACTIVE' | 'COMPLETED' | 'ROLLED_BACK';

export interface ExecutionPlan {
  id: string;
  title: string;
  sourceSnapshotId: string;
  status: ExecutionPlanStatus;
  targetModules: string[];
  steps: ExecutionStep[];
  createdAt: string;
  updatedAt: string;
}

export interface TelemetryLogEntry {
  id: string;
  timestamp: string;
  daemon_origin: string;
  log_level: 'INFO' | 'WARN' | 'ERROR' | 'CRITICAL';
  ipc_transport: 'UDS_SOCK' | 'POSIX_SHM' | 'LOCAL_PIPE';
  message: string;
  idempotency_key: string;
  hardware_metrics: {
    cpu_percent: number;
    ram_mb: number;
    wakelock_held: boolean;
  };
}

export interface YggdrasilDaemon {
  id: string;
  name: string;
  zone: 'White' | 'Grey' | 'Black';
  service_type: 'runit' | 'ipc-daemon' | 'sentinel' | 'core';
  runit_path: string;
  ipc_socket: string;
  memory_target_mb: number;
  description: string;
  dependencies: string[];
  idempotency_key_format: string;
}

export interface MatrixZone {
  name: 'White' | 'Grey' | 'Black';
  title: string;
  purpose: string;
  security_level: string;
  network_access: string;
  memory_budget_mb: number;
  daemons: string[];
  color: string;
}

export interface IdempotencyAiFinding {
  severity: 'HIGH' | 'MEDIUM' | 'LOW';
  title: string;
  detail: string;
  line_hint?: string;
}

export interface IdempotencyAuditResult {
  score: number;
  passed: boolean;
  checks: {
    id: string;
    label: string;
    passed: boolean;
    details: string;
  }[];
  ai_findings?: IdempotencyAiFinding[];
  remediated_script?: string;
  remediation_summary?: string[];
  engine?: string;
}

export type AutomationTriggerType =
  | 'BOOT'
  | 'LOW_BATTERY'
  | 'SOCKET_CRASH'
  | 'SCHEDULE'
  | 'SHARE_INTENT'
  | 'WEBHOOK';

export type AutomationFramework =
  | 'tasker'
  | 'macrodroid'
  | 'termux_tasker'
  | 'adb_intent'
  | 'home_assistant'
  | 'webhook'
  | 'mcp';

export interface AutomationRule {
  id: string;
  name: string;
  triggerType: AutomationTriggerType;
  framework: AutomationFramework;
  queryType: QueryType;
  targetModules: string[];
  prompt: string;
  enabled: boolean;
  lastRunAt: string;
  runCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AutomationEventEntry {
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

export interface LiveDaemonStatus {
  name: string;
  state: 'run' | 'down' | 'finish' | 'unknown';
  pid?: number;
  uptime_sec?: number;
}

export interface LiveDeviceTelemetry {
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
  daemons: LiveDaemonStatus[];
}

export type DeviceFormFactor = 'phone' | 'tablet' | 'foldable' | 'desktop' | 'unknown';

export interface DeviceRecommendedProfile {
  tier: 'flagship-tablet' | 'flagship-phone' | 'midrange-android' | 'desktop-workstation';
  label: string;
  sqliteMmapMb: number;
  workerThreads: number;
  wakelockPolicy: string;
  recommendedDepth: ReasoningDepth;
  notes: string;
}

export interface DetectedDeviceProfile {
  deviceId: string;
  displayName: string;
  manufacturer: string;
  model: string;
  osName: string;
  osVersion: string;
  architecture: string;
  browser: string;
  formFactor: DeviceFormFactor;
  isAndroid: boolean;
  isSamsung: boolean;
  isDeXMode: boolean;
  isStandalonePWA: boolean;
  isTouch: boolean;
  cpuCores?: number;
  memoryGb?: number;
  screenWidth: number;
  screenHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  dpr: number;
  orientation: 'landscape' | 'portrait';
  connectionType?: string;
  effectiveType?: string;
  saveData?: boolean;
  batteryPct?: number;
  batteryCharging?: boolean;
  timezone: string;
  language: string;
  detectionSource: 'client-hints' | 'user-agent' | 'merged-termux';
  detectedAt: string;
  confidence: 'high' | 'medium' | 'basic';
  recommended: DeviceRecommendedProfile;
}

export interface DeviceServerIdentity {
  detected_at: string;
  user_agent: string;
  client_hints: {
    model: string | null;
    platform: string | null;
    platform_version: string | null;
    arch: string | null;
    bitness: string | null;
    mobile: boolean | null;
  };
  matched_profile: {
    label: string;
    manufacturer: string;
    form_factor: DeviceFormFactor;
    is_android: boolean;
    is_termux_client: boolean;
  };
  latest_termux_device: {
    device: string;
    manufacturer?: string;
    codename?: string;
    android_version?: string;
    sdk_int?: number;
    abi?: string;
    soc?: string;
    kernel?: string;
    termux_version?: string;
    timestamp: string;
  } | null;
}

export interface McpToolInfo {
  name: string;
  description: string;
  inputSchema: Record<string, any>;
}

export interface McpResourceInfo {
  uri: string;
  name: string;
  description: string;
  mimeType: string;
}

export interface McpPromptInfo {
  name: string;
  description: string;
  arguments: { name: string; description: string; required?: boolean }[];
}

export interface McpServerInfo {
  name: string;
  version: string;
  protocol_version: string;
  endpoint: string;
  bridge_download_url: string;
  auth_mode: 'open_preview' | 'bearer_token' | 'bearer_and_hmac';
  token_configured: boolean;
  hmac_configured: boolean;
  tools: McpToolInfo[];
  resources: McpResourceInfo[];
  prompts: McpPromptInfo[];
}

export interface ManagedDevice {
  id: string;
  deviceId: string;
  nickname: string;
  manufacturer: string;
  model: string;
  formFactor: DeviceFormFactor;
  osLabel: string;
  abi: string;
  soc: string;
  sqliteMmapMb: number;
  workerThreads: number;
  isDeXMode: boolean;
  enabled: boolean;
  lastSeenAt: string;
  createdAt: string;
  updatedAt: string;
}

export type TelemetryAlertMetric = 'battery_lt' | 'temp_gt' | 'wal_gt_kb' | 'daemon_down';
export type TelemetryAlertActionMode = 'notify' | 'sse_event' | 'dispatch_plan';

export interface TelemetryAlertRule {
  id: string;
  name: string;
  metric: TelemetryAlertMetric;
  threshold: number;
  actionMode: TelemetryAlertActionMode;
  targetDeviceId: string;
  enabled: boolean;
  triggerCount: number;
  lastTriggeredAt: string;
  cooldownSec?: number;
  notifyWebhookUrl?: string;
  snoozedUntil?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TelemetryAlertTrigger {
  id: string;
  alertId: string;
  alertName: string;
  metric: TelemetryAlertMetric;
  threshold: number;
  observedValue: string;
  device: string;
  actionMode: TelemetryAlertActionMode;
  timestamp: string;
  summary: string;
  acknowledged?: boolean;
  acknowledgedAt?: string;
  webhookStatus?: string;
}

export type TokenScope = 'read' | 'dispatch' | 'telemetry' | 'mcp' | 'plans';

export interface ScopedApiToken {
  id: string;
  label: string;
  prefix: string;
  scopes: TokenScope[];
  createdAt: string;
  lastUsedAt: string;
  revoked: boolean;
}

export interface McpToolStats {
  name: string;
  enabled: boolean;
  calls: number;
  errors: number;
  avgLatencyMs: number;
  lastCalledAt: string;
}

export interface McpCallLog {
  id: string;
  timestamp: string;
  tool: string;
  caller: string;
  latencyMs: number;
  ok: boolean;
  error?: string;
}

export type EvalStatus = 'UNTESTED' | 'PASS' | 'FAIL';

export interface EvalCase {
  id: string;
  title: string;
  queryType: QueryType;
  targetModules: string[];
  prompt: string;
  mustInclude: string[];
  mustNotInclude: string[];
  lastStatus: EvalStatus;
  lastLatencyMs: number;
  lastRunAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface EvalRunResult {
  caseId: string;
  status: 'PASS' | 'FAIL';
  latencyMs: number;
  matchedInclude: string[];
  missingInclude: string[];
  triggeredExclude: string[];
  engine: string;
  snippet: string;
}

export interface SecretFinding {
  id: string;
  label: string;
  preview: string;
  start: number;
  end: number;
}

export interface OfflineQueueItem {
  id: string;
  endpoint: string;
  method: 'POST';
  payload: Record<string, any>;
  idempotencyKey: string;
  label: string;
  createdAt: string;
  attempts: number;
}

export interface WorkspaceBackupPayload {
  schema: 'mimir_backup_v1';
  exportedAt: string;
  contextPacks: ContextPack[];
  executionPlans: ExecutionPlan[];
  automationRules: AutomationRule[];
  managedDevices: ManagedDevice[];
  telemetryAlerts: TelemetryAlertRule[];
  evalCases?: EvalCase[];
  customSystemInstruction: string;
  defaultDepth: ReasoningDepth;
}
