import {
  ContextPack,
  EvalCase,
  ExecutionPlan,
  LiveDeviceTelemetry,
  ManagedDevice,
  TelemetryAlertRule,
  TelemetryAlertTrigger,
} from '../types.ts';

export interface BriefingInput {
  contextPacks: ContextPack[];
  executionPlans: ExecutionPlan[];
  managedDevices: ManagedDevice[];
  telemetryAlerts: TelemetryAlertRule[];
  alertTriggers: TelemetryAlertTrigger[];
  evalCases: EvalCase[];
  liveLatest: LiveDeviceTelemetry | null;
  manifestDaemons: { id: string; zone: string; service_type: string; memory_target_mb: number }[];
}

export function buildArchitectureBriefMarkdown(input: BriefingInput): string {
  const dateStr = new Date().toISOString();
  const activePacks = input.contextPacks.filter((p) => p.enabled);
  const totalTokens = activePacks.reduce((sum, p) => sum + (p.tokenEstimate || 0), 0);

  const daemonRows = input.manifestDaemons.length
    ? input.manifestDaemons
        .map((d) => `| \`${d.id}\` | ${d.zone} | ${d.service_type} | ${d.memory_target_mb} MB |`)
        .join('\n')
    : '| _(none loaded)_ | — | — | — |';

  const deviceRows = input.managedDevices.length
    ? input.managedDevices
        .map(
          (d) =>
            `| ${d.nickname} | ${d.model} | ${d.osLabel || '—'} | ${d.sqliteMmapMb} MB | ${d.workerThreads} | ${d.enabled ? 'Active' : 'Paused'} |`,
        )
        .join('\n')
    : '| _(no enrolled devices)_ | — | — | — | — | — |';

  const planLines = input.executionPlans.length
    ? input.executionPlans
        .map((p) => {
          const done = p.steps.filter((s) => s.status === 'COMPLETED').length;
          return `- **[${p.status}] ${p.title}** — ${done}/${p.steps.length} steps completed`;
        })
        .join('\n')
    : '- No active execution plans.';

  const alertLines = input.alertTriggers.length
    ? input.alertTriggers
        .slice(0, 10)
        .map((t) => `- **${t.alertName}** (${t.device}): observed \`${t.observedValue}\` vs \`${t.threshold}\` at ${t.timestamp}`)
        .join('\n')
    : '- No recent alert triggers recorded.';

  const evalPass = input.evalCases.filter((e) => e.lastStatus === 'PASS').length;
  const evalFail = input.evalCases.filter((e) => e.lastStatus === 'FAIL').length;

  return `# Android-Cache-Architecture--Runixlabs — Architecture Briefing
Generated: ${dateStr}

## Executive Summary
- **Context Vault**: ${activePacks.length}/${input.contextPacks.length} packs active (~${totalTokens.toLocaleString()} tokens)
- **Fleet Nodes**: ${input.managedDevices.length} enrolled device(s)
- **Execution Plans**: ${input.executionPlans.length} total (${input.executionPlans.filter((p) => p.status === 'ACTIVE').length} active)
- **Alert Rules**: ${input.telemetryAlerts.filter((a) => a.enabled).length} active / ${input.alertTriggers.length} recent trigger(s)
- **Eval Suite**: ${evalPass} PASS / ${evalFail} FAIL / ${input.evalCases.length} total

## Yggdrasil Matrix Topology
| Daemon | Zone | Type | Memory Target |
| :--- | :--- | :--- | :--- |
${daemonRows}

## Fleet Registry
| Nickname | Model | OS | SQLite MMAP | Workers | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
${deviceRows}

## Latest Live Telemetry
${
  input.liveLatest
    ? `- **Device**: ${input.liveLatest.device} (${input.liveLatest.source})
- **Battery**: ${input.liveLatest.battery_pct ?? '—'}% (${input.liveLatest.charging ? 'Charging' : 'Discharging'})
- **Thermal**: ${input.liveLatest.temp_c !== undefined ? `${input.liveLatest.temp_c.toFixed(1)}°C` : '—'}
- **SQLite WAL**: ${input.liveLatest.wal_size_kb ?? '—'} KB
- **Wake-Lock**: ${input.liveLatest.wakelock_held ? 'Held' : 'Released'}`
    : '_No live Termux telemetry snapshot received yet._'
}

## Execution Plans
${planLines}

## Recent Alert Triggers
${alertLines}
`;
}
