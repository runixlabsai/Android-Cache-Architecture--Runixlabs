import React, { Suspense, lazy, useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { Header, WorkspaceId } from './components/Header.tsx';
import { QueryConsole } from './components/QueryConsole.tsx';
import { ResultInspector } from './components/ResultInspector.tsx';
import { ContextVault } from './components/ContextVault.tsx';
import { MetricsSidebar } from './components/MetricsSidebar.tsx';
import { CommandPalette, CommandPaletteItem } from './components/CommandPalette.tsx';
import { MatrixTooltipProvider } from './components/GlobalTooltip.tsx';
import { MobileBottomNav } from './components/MobileBottomNav.tsx';
import { OfflineBanner } from './components/PWAInstallButton.tsx';
import { detectSharedContentKind, triggerHaptic } from './lib/android.ts';
import { useDetectedDevice } from './lib/deviceDetect.ts';
import { enqueueOfflineRequest, replayOfflineQueue } from './lib/offlineQueue.ts';
import { selectRelevantContextPacks } from './lib/contextRanker.ts';
import { buildArchitectureBriefMarkdown } from './lib/briefingExport.ts';
import {
  AutomationFramework,
  AutomationRule,
  AutomationTriggerType,
  ContextPack,
  ContextPackCategory,
  ContextPackRevision,
  EvalCase,
  EvalRunResult,
  ExecutionPlan,
  ExecutionPlanStatus,
  ExecutionStep,
  FollowUpTurn,
  ManagedDevice,
  MimirQueryInput,
  MimirResponseOutput,
  QuerySnapshot,
  QueryType,
  ReasoningDepth,
  TelemetryAlertActionMode,
  TelemetryAlertMetric,
  TelemetryAlertRule,
  TelemetryAlertTrigger,
  WorkspaceBackupPayload,
} from './types.ts';
import {
  auth,
  signInWithGoogle,
  signOutUser,
  subscribeContextPacks,
  createContextPack,
  toggleContextPackEnabled,
  toggleContextPackPinned,
  updateContextPackContent,
  listContextPackRevisions,
  deleteContextPack,
  subscribeQuerySnapshots,
  saveQuerySnapshot,
  deleteQuerySnapshot,
  clearUserSnapshots,
  subscribeExecutionPlans,
  createExecutionPlan,
  updateExecutionPlanSteps,
  deleteExecutionPlan,
  subscribeAutomationRules,
  createAutomationRule,
  toggleAutomationRuleEnabled,
  recordAutomationRuleRun,
  deleteAutomationRule,
  subscribeManagedDevices,
  upsertManagedDevice,
  renameManagedDevice,
  deleteManagedDevice,
  subscribeTelemetryAlerts,
  createTelemetryAlert,
  toggleTelemetryAlertEnabled,
  snoozeTelemetryAlert,
  deleteTelemetryAlert,
  subscribeEvalCases,
  createEvalCase,
  recordEvalCaseResult,
  deleteEvalCase,
  loadUserPreferences,
  saveUserPreferences,
  estimateTokens,
  computeContentChecksum,
  makeSafeDocId,
} from './lib/firebase.ts';

const MatrixOverview = lazy(() =>
  import('./components/MatrixOverview.tsx').then((m) => ({ default: m.MatrixOverview })),
);
const IdempotencyAuditor = lazy(() =>
  import('./components/IdempotencyAuditor.tsx').then((m) => ({ default: m.IdempotencyAuditor })),
);
const SystemInstructionViewer = lazy(() =>
  import('./components/SystemInstructionViewer.tsx').then((m) => ({
    default: m.SystemInstructionViewer,
  })),
);
const IntelligenceGuide = lazy(() =>
  import('./components/IntelligenceGuide.tsx').then((m) => ({ default: m.IntelligenceGuide })),
);
const PlanView = lazy(() =>
  import('./components/PlanView.tsx').then((m) => ({ default: m.PlanView })),
);
const EvalHarnessPanel = lazy(() =>
  import('./components/EvalHarnessPanel.tsx').then((m) => ({ default: m.EvalHarnessPanel })),
);
const TermuxProvisioner = lazy(() =>
  import('./components/TermuxProvisioner.tsx').then((m) => ({ default: m.TermuxProvisioner })),
);
const QuerySnapshotManager = lazy(() =>
  import('./components/QuerySnapshotManager.tsx').then((m) => ({
    default: m.QuerySnapshotManager,
  })),
);
const TelemetrySimulator = lazy(() =>
  import('./components/TelemetrySimulator.tsx').then((m) => ({ default: m.TelemetrySimulator })),
);
const AutomationHub = lazy(() =>
  import('./components/AutomationHub.tsx').then((m) => ({ default: m.AutomationHub })),
);

const WorkspaceFallback: React.FC<{ label?: string }> = ({ label = 'Loading module...' }) => (
  <div className="bg-[#001507] border border-[#0d3815] rounded-xl p-8 text-center font-mono text-xs text-[#86efac]">
    {label}
  </div>
);

function buildRollbackCommand(actionText: string, moduleName: string): string {
  const lower = actionText.toLowerCase();
  if (lower.includes('sock') || lower.includes('socket')) {
    return `rm -f "$HOME/.yggdrasil/ipc/${moduleName}.sock" && sv restart ${moduleName}`;
  }
  if (lower.includes('sqlite') || lower.includes('pragma') || lower.includes('wal')) {
    return `sqlite3 "$HOME/.yggdrasil/persistence/odin_core.db" "PRAGMA wal_checkpoint(TRUNCATE);"`;
  }
  if (lower.includes('chmod') || lower.includes('permission')) {
    return `chmod 700 "$HOME/.yggdrasil/ipc" && sv check ${moduleName}`;
  }
  return `sv down ${moduleName} && mv -f "$PREFIX/var/service/${moduleName}/run.bak" "$PREFIX/var/service/${moduleName}/run" && sv up ${moduleName}`;
}

export default function App() {
  // Consolidated 4-workspace architecture + sub-tabs
  const [activeWorkspace, setActiveWorkspace] = useState<WorkspaceId>('console');
  const [auditSubTab, setAuditSubTab] = useState<'plans' | 'auditor' | 'snapshots' | 'eval'>('plans');
  const [deploySubTab, setDeploySubTab] = useState<
    'automation' | 'termux' | 'telemetry' | 'spec' | 'guide'
  >('automation');
  const [paletteOpen, setPaletteOpen] = useState(false);

  // Firebase Auth state
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  // Backend manifest & health
  const [healthData, setHealthData] = useState<any>(null);
  const {
    profile: detectedDevice,
    serverIdentity: detectedServerIdentity,
    isDetecting: isDetectingDevice,
    refresh: refreshDeviceIdentity,
  } = useDetectedDevice();
  const [manifestData, setManifestData] = useState<any>(null);
  const [defaultSystemInstruction, setDefaultSystemInstruction] = useState<string>('');
  const [customSystemInstruction, setCustomSystemInstruction] = useState<string>(() => {
    try {
      return localStorage.getItem('mimir_custom_instruction') || '';
    } catch {
      return '';
    }
  });
  const [defaultDepth, setDefaultDepth] = useState<ReasoningDepth>(() => {
    try {
      return localStorage.getItem('mimir_default_depth') === 'deep' ? 'deep' : 'fast';
    } catch {
      return 'fast';
    }
  });

  // Active evaluation + SSE streaming + Multi-turn follow-up state
  const [currentResult, setCurrentResult] = useState<MimirResponseOutput | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [streamingText, setStreamingText] = useState<string>('');
  const [streamingEngine, setStreamingEngine] = useState<string>('');
  const [apiError, setApiError] = useState<string | null>(null);
  const [followUpTurns, setFollowUpTurns] = useState<FollowUpTurn[]>([]);
  const [isFollowUpStreaming, setIsFollowUpStreaming] = useState(false);
  const [streamingFollowUpText, setStreamingFollowUpText] = useState('');

  // Cross-workspace prefill hook (from DAG, Command Palette, Automation, or Android Intents -> Console / Auditor)
  const [prefillRequest, setPrefillRequest] = useState<{
    nonce: number;
    query_type: QueryType;
    target_modules: string[];
    prompt: string;
    autoRun?: boolean;
  } | null>(null);
  const [prefillScript, setPrefillScript] = useState<{
    nonce: number;
    script: string;
    title?: string;
  } | null>(null);

  // Android Web Share Target incoming payload
  const [incomingShare, setIncomingShare] = useState<{
    title: string;
    text: string;
    url: string;
    kind: 'script' | 'sql' | 'query';
  } | null>(null);

  // Persisted collections (Firestore when authenticated, localStorage fallback when signed out)
  const [contextPacks, setContextPacks] = useState<ContextPack[]>(() => {
    try {
      const saved = localStorage.getItem('mimir_context_packs');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [snapshots, setSnapshots] = useState<QuerySnapshot[]>(() => {
    try {
      const saved = localStorage.getItem('mimir_query_snapshots');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [executionPlans, setExecutionPlans] = useState<ExecutionPlan[]>(() => {
    try {
      const saved = localStorage.getItem('mimir_execution_plans');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [activePlanId, setActivePlanId] = useState<string | null>(null);

  const [automationRules, setAutomationRules] = useState<AutomationRule[]>(() => {
    try {
      const saved = localStorage.getItem('mimir_automation_rules');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [managedDevices, setManagedDevices] = useState<ManagedDevice[]>(() => {
    try {
      const saved = localStorage.getItem('mimir_managed_devices');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [activeDeviceId, setActiveDeviceId] = useState<string | null>(() => {
    try {
      return localStorage.getItem('mimir_active_device_id') || null;
    } catch {
      return null;
    }
  });

  const [telemetryAlerts, setTelemetryAlerts] = useState<TelemetryAlertRule[]>(() => {
    try {
      const saved = localStorage.getItem('mimir_telemetry_alerts');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [requestedTelemetryView, setRequestedTelemetryView] = useState<
    'live' | 'fleet' | 'alerts' | null
  >(null);
  const [backupNotice, setBackupNotice] = useState<string | null>(null);
  const backupFileInputRef = useRef<HTMLInputElement | null>(null);

  const [evalCases, setEvalCases] = useState<EvalCase[]>(() => {
    try {
      const saved = localStorage.getItem('mimir_eval_cases');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [smartContextEnabled, setSmartContextEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('mimir_smart_context') !== '0';
    } catch {
      return true;
    }
  });

  // Global Ctrl+K / Cmd+K shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Auth Readiness Gate
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Firestore real-time subscriptions gated strictly on authReady && user.uid
  const uid = user?.uid;
  useEffect(() => {
    if (!authReady || !uid) return;

    const unsubPacks = subscribeContextPacks(uid, setContextPacks, (err) =>
      setApiError(err.message),
    );
    const unsubSnaps = subscribeQuerySnapshots(uid, setSnapshots, (err) =>
      setApiError(err.message),
    );
    const unsubPlans = subscribeExecutionPlans(uid, setExecutionPlans, (err) =>
      setApiError(err.message),
    );
    const unsubRules = subscribeAutomationRules(uid, setAutomationRules, (err) =>
      setApiError(err.message),
    );
    const unsubDevices = subscribeManagedDevices(uid, setManagedDevices, (err) =>
      setApiError(err.message),
    );
    const unsubAlerts = subscribeTelemetryAlerts(uid, setTelemetryAlerts, (err) =>
      setApiError(err.message),
    );
    const unsubEvals = subscribeEvalCases(uid, setEvalCases, (err) =>
      setApiError(err.message),
    );

    loadUserPreferences(uid)
      .then((prefs) => {
        if (prefs) {
          setCustomSystemInstruction(prefs.customSystemInstruction);
          setDefaultDepth(prefs.defaultDepth);
        }
      })
      .catch((err) => setApiError(err?.message || 'Could not load cloud preferences.'));

    return () => {
      unsubPacks();
      unsubSnaps();
      unsubPlans();
      unsubRules();
      unsubDevices();
      unsubAlerts();
      unsubEvals();
    };
  }, [authReady, uid]);

  // LocalStorage sync only when signed out
  useEffect(() => {
    if (uid) return;
    try {
      localStorage.setItem('mimir_context_packs', JSON.stringify(contextPacks));
    } catch {}
  }, [contextPacks, uid]);

  useEffect(() => {
    if (uid) return;
    try {
      localStorage.setItem('mimir_query_snapshots', JSON.stringify(snapshots));
    } catch {}
  }, [snapshots, uid]);

  useEffect(() => {
    if (uid) return;
    try {
      localStorage.setItem('mimir_execution_plans', JSON.stringify(executionPlans));
    } catch {}
  }, [executionPlans, uid]);

  useEffect(() => {
    if (uid) return;
    try {
      localStorage.setItem('mimir_automation_rules', JSON.stringify(automationRules));
    } catch {}
  }, [automationRules, uid]);

  useEffect(() => {
    if (uid) return;
    try {
      localStorage.setItem('mimir_managed_devices', JSON.stringify(managedDevices));
    } catch {}
  }, [managedDevices, uid]);

  useEffect(() => {
    if (uid) return;
    try {
      localStorage.setItem('mimir_telemetry_alerts', JSON.stringify(telemetryAlerts));
    } catch {}
  }, [telemetryAlerts, uid]);

  useEffect(() => {
    try {
      if (activeDeviceId) localStorage.setItem('mimir_active_device_id', activeDeviceId);
      else localStorage.removeItem('mimir_active_device_id');
    } catch {}
  }, [activeDeviceId]);

  useEffect(() => {
    if (uid) return;
    try {
      localStorage.setItem('mimir_eval_cases', JSON.stringify(evalCases));
    } catch {}
  }, [evalCases, uid]);

  useEffect(() => {
    try {
      localStorage.setItem('mimir_smart_context', smartContextEnabled ? '1' : '0');
    } catch {}
  }, [smartContextEnabled]);

  // Listen for live execution plan step callbacks from Termux bundles
  useEffect(() => {
    let es: EventSource | null = null;
    try {
      es = new EventSource('/api/automation/events/stream');
      es.addEventListener('plan_progress', (ev: MessageEvent) => {
        try {
          const data = JSON.parse(ev.data) as {
            planId?: string;
            stepId?: string;
            status?: 'PENDING' | 'VALIDATED' | 'COMPLETED';
            note?: string;
          };
          if (!data?.planId || !data?.stepId || !data?.status) return;
          setExecutionPlans((prev) =>
            prev.map((p) => {
              if (p.id !== data.planId || p.status !== 'ACTIVE') return p;
              const nextSteps = p.steps.map((s) =>
                s.id === data.stepId ? { ...s, status: data.status! } : s,
              );
              return { ...p, steps: nextSteps, updatedAt: new Date().toISOString() };
            }),
          );
          setBackupNotice(`Live plan callback: step ${data.stepId} -> ${data.status}`);
          setTimeout(() => setBackupNotice(null), 3500);
        } catch {}
      });
    } catch {}
    return () => {
      es?.close();
    };
  }, []);

  // Sync alert rules to the live server telemetry evaluator (queues offline if disconnected)
  const syncAlertsToServer = useCallback(
    async (rulesOverride?: TelemetryAlertRule[]) => {
      const list = (rulesOverride ?? telemetryAlerts).map((r) => ({
        id: r.id,
        name: r.name,
        metric: r.metric,
        threshold: r.threshold,
        actionMode: r.actionMode,
        targetDeviceId: r.targetDeviceId || '',
        enabled: r.enabled,
        cooldownSec: r.cooldownSec ?? 300,
        notifyWebhookUrl: r.notifyWebhookUrl || '',
        snoozedUntil: r.snoozedUntil || '',
      }));
      const payload = { rules: list };
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        await enqueueOfflineRequest({
          endpoint: '/api/telemetry/alerts/sync',
          method: 'POST',
          payload,
          idempotencyKey: `alerts_sync_${Date.now()}`,
          label: 'Sync telemetry alert rules',
        });
        return;
      }
      try {
        const res = await fetch('/api/telemetry/alerts/sync', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'MimirWebUI',
          },
          body: JSON.stringify(payload),
        });
        if (!res.ok) throw new Error(`Alert sync returned ${res.status}`);
      } catch {
        await enqueueOfflineRequest({
          endpoint: '/api/telemetry/alerts/sync',
          method: 'POST',
          payload,
          idempotencyKey: `alerts_sync_${Date.now()}`,
          label: 'Sync telemetry alert rules',
        });
      }
    },
    [telemetryAlerts],
  );

  useEffect(() => {
    if (telemetryAlerts.length === 0) return;
    const timer = setTimeout(() => {
      syncAlertsToServer(telemetryAlerts);
    }, 600);
    return () => clearTimeout(timer);
  }, [telemetryAlerts, syncAlertsToServer]);

  // Android Launcher Shortcuts, ADB VIEW Deep-Links & Web Share Target parser
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (![...params.keys()].length) return;

    const ws = params.get('workspace');
    const tab = params.get('tab');
    const validWs: WorkspaceId[] = ['console', 'topology', 'audit', 'deploy'];
    if (ws && validWs.includes(ws as WorkspaceId)) {
      setActiveWorkspace(ws as WorkspaceId);
    }
    if (tab === 'plans' || tab === 'auditor' || tab === 'snapshots') {
      setAuditSubTab(tab);
    }
    if (
      tab === 'automation' ||
      tab === 'termux' ||
      tab === 'telemetry' ||
      tab === 'spec' ||
      tab === 'guide'
    ) {
      setDeploySubTab(tab);
    }

    const promptParam = params.get('prompt');
    const qtParam = params.get('query_type') as QueryType | null;
    const validQt: QueryType[] = ['CONTEXT_LOOKUP', 'DEPENDENCY_CHECK', 'SYSTEM_DIFF', 'IMPACT_ANALYSIS'];
    const modsParam = params.get('modules');
    const autorunParam = params.get('autorun') === '1' || params.get('autorun') === 'true';

    if (promptParam) {
      setActiveWorkspace('console');
      setPrefillRequest({
        nonce: Date.now(),
        query_type: qtParam && validQt.includes(qtParam) ? qtParam : 'IMPACT_ANALYSIS',
        target_modules: modsParam
          ? modsParam
              .split(',')
              .map((m) => m.trim())
              .filter(Boolean)
          : ['heimdall_ipc', 'odin_core'],
        prompt: promptParam.slice(0, 6000),
        autoRun: autorunParam,
      });
    }

    const sharedTitle = params.get('shared_title') || '';
    const sharedText = params.get('shared_text') || '';
    const sharedUrl = params.get('shared_url') || '';
    if (sharedTitle || sharedText || sharedUrl) {
      const combined = [sharedText, sharedUrl].filter(Boolean).join('\n').trim();
      setIncomingShare({
        title: sharedTitle.slice(0, 140) || 'Shared from Android',
        text: sharedText.slice(0, 40000),
        url: sharedUrl.slice(0, 2000),
        kind: detectSharedContentKind(combined),
      });
    }

    // Clean URL params so refreshing doesn't re-trigger autoRun or share banner
    window.history.replaceState({}, document.title, window.location.pathname);
  }, []);

  // Initial backend metadata fetch
  useEffect(() => {
    fetch('/api/health')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setHealthData(d))
      .catch(() => {});

    fetch('/api/mimir/manifest')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setManifestData(d))
      .catch(() => {});

    fetch('/api/mimir/system-instruction')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setDefaultSystemInstruction(d.raw_markdown || ''))
      .catch(() => {});
  }, []);

  const enabledPacks = useMemo(() => contextPacks.filter((p) => p.enabled), [contextPacks]);
  const activeVaultTokens = useMemo(
    () => enabledPacks.reduce((sum, p) => sum + (p.tokenEstimate || 0), 0),
    [enabledPacks],
  );

  // Auth actions
  const handleSignIn = async () => {
    setApiError(null);
    try {
      await signInWithGoogle();
    } catch (err: any) {
      setApiError(err?.message || 'Google sign-in was cancelled or failed.');
    }
  };

  const handleSignOut = async () => {
    try {
      await signOutUser();
    } catch (err: any) {
      setApiError(err?.message || 'Sign-out failed.');
    }
  };

  // Context Vault CRUD (with pinning, version counters, checksums & revision history)
  const handleCreatePack = async (input: {
    title: string;
    category: ContextPackCategory;
    content: string;
    enabled?: boolean;
  }) => {
    if (uid) {
      await createContextPack(uid, input);
    } else {
      const now = new Date().toISOString();
      const newPack: ContextPack = {
        id: makeSafeDocId('pack'),
        title: input.title,
        category: input.category,
        content: input.content,
        tokenEstimate: estimateTokens(input.content),
        enabled: input.enabled ?? true,
        pinned: false,
        version: 1,
        contentHash: computeContentChecksum(input.content),
        createdAt: now,
        updatedAt: now,
      };
      setContextPacks((prev) => [newPack, ...prev]);
    }
  };

  const handleTogglePack = async (id: string, enabled: boolean) => {
    if (uid) {
      await toggleContextPackEnabled(id, enabled);
    } else {
      setContextPacks((prev) =>
        prev.map((p) => (p.id === id ? { ...p, enabled, updatedAt: new Date().toISOString() } : p)),
      );
    }
  };

  const handleTogglePinPack = async (id: string, pinned: boolean) => {
    if (uid) {
      await toggleContextPackPinned(id, pinned);
    } else {
      setContextPacks((prev) =>
        prev.map((p) => (p.id === id ? { ...p, pinned, updatedAt: new Date().toISOString() } : p)),
      );
    }
  };

  const handleUpdatePack = async (
    id: string,
    input: { title: string; category: ContextPackCategory; content: string; enabled: boolean },
  ) => {
    const previous = contextPacks.find((p) => p.id === id);
    if (uid) {
      await updateContextPackContent(id, input, previous, uid);
    } else {
      const nextHash = computeContentChecksum(input.content);
      const prevVersion = previous?.version ?? 1;
      const changed = previous ? previous.content !== input.content || previous.title !== input.title : false;
      const nextVersion = changed ? prevVersion + 1 : prevVersion;

      if (previous && changed) {
        try {
          const raw = localStorage.getItem('mimir_context_pack_revisions');
          const store: Record<string, ContextPackRevision[]> = raw ? JSON.parse(raw) : {};
          const rev: ContextPackRevision = {
            id: makeSafeDocId(`rev_v${prevVersion}`),
            version: prevVersion,
            title: previous.title,
            category: previous.category,
            content: previous.content,
            contentHash: previous.contentHash || computeContentChecksum(previous.content),
            tokenEstimate: previous.tokenEstimate || estimateTokens(previous.content),
            createdAt: new Date().toISOString(),
          };
          store[id] = [rev, ...(store[id] || [])].slice(0, 5);
          localStorage.setItem('mimir_context_pack_revisions', JSON.stringify(store));
        } catch {}
      }

      setContextPacks((prev) =>
        prev.map((p) =>
          p.id === id
            ? {
                ...p,
                ...input,
                version: nextVersion,
                contentHash: nextHash,
                tokenEstimate: estimateTokens(input.content),
                updatedAt: new Date().toISOString(),
              }
            : p,
        ),
      );
    }
  };

  const handleListPackRevisions = async (packId: string): Promise<ContextPackRevision[]> => {
    if (uid) {
      return listContextPackRevisions(uid, packId);
    }
    try {
      const raw = localStorage.getItem('mimir_context_pack_revisions');
      const store: Record<string, ContextPackRevision[]> = raw ? JSON.parse(raw) : {};
      return Array.isArray(store[packId]) ? store[packId] : [];
    } catch {
      return [];
    }
  };

  const handleDeletePack = async (id: string) => {
    if (uid) {
      await deleteContextPack(id);
    } else {
      setContextPacks((prev) => prev.filter((p) => p.id !== id));
      try {
        const raw = localStorage.getItem('mimir_context_pack_revisions');
        if (raw) {
          const store = JSON.parse(raw);
          delete store[id];
          localStorage.setItem('mimir_context_pack_revisions', JSON.stringify(store));
        }
      } catch {}
    }
  };

  // Preferences persistence
  const handleSaveCustomInstruction = async (nextText: string) => {
    setCustomSystemInstruction(nextText);
    if (uid) {
      await saveUserPreferences(uid, {
        customSystemInstruction: nextText,
        defaultDepth,
      });
    } else {
      try {
        localStorage.setItem('mimir_custom_instruction', nextText);
      } catch {}
    }
  };

  const handleDefaultDepthChange = async (nextDepth: ReasoningDepth) => {
    setDefaultDepth(nextDepth);
    if (uid) {
      saveUserPreferences(uid, {
        customSystemInstruction,
        defaultDepth: nextDepth,
      }).catch(() => {});
    } else {
      try {
        localStorage.setItem('mimir_default_depth', nextDepth);
      } catch {}
    }
  };

  // Query execution (supports SSE streaming & standard JSON)
  const handleExecuteQuery = useCallback(
    async (input: MimirQueryInput, options?: { stream?: boolean }) => {
      const useStream = options?.stream ?? true;
      setIsLoading(true);
      setApiError(null);
      setStreamingText('');
      setStreamingEngine('');
      setFollowUpTurns([]);

      const packsForQuery = smartContextEnabled
        ? selectRelevantContextPacks(contextPacks, input.prompt, input.target_modules, {
            maxPacks: 4,
            tokenBudget: 24000,
          }).map((r) => r.pack)
        : enabledPacks;

      const enrichedPayload: MimirQueryInput = {
        ...input,
        depth: input.depth || defaultDepth,
        context_packs: packsForQuery.map((p) => ({
          title: p.title,
          category: p.category,
          content: p.content,
        })),
        custom_system_instruction: customSystemInstruction.trim() || undefined,
      };

      const recordSnapshot = async (data: MimirResponseOutput) => {
        const snapshot: QuerySnapshot = {
          id: makeSafeDocId('snap'),
          timestamp: new Date().toISOString(),
          title: input.prompt.slice(0, 72) + (input.prompt.length > 72 ? '...' : ''),
          input,
          output: data,
        };
        if (uid) {
          await saveQuerySnapshot(uid, snapshot).catch((e) =>
            setApiError(e?.message || 'Failed to persist snapshot.'),
          );
        } else {
          setSnapshots((prev) => [snapshot, ...prev.slice(0, 29)]);
        }
      };

      try {
        if (useStream) {
          const res = await fetch('/api/mimir/query-stream', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(enrichedPayload),
          });

          if (!res.ok || !res.body) {
            const errBody = await res.json().catch(() => ({}));
            throw new Error(errBody.error || `Server responded with ${res.status}`);
          }

          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';
          let finalData: MimirResponseOutput | null = null;

          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });

            const frames = buffer.split('\n\n');
            buffer = frames.pop() || '';

            for (const frame of frames) {
              const eventMatch = frame.match(/^event:\s*(.+)$/m);
              const dataMatch = frame.match(/^data:\s*(.+)$/m);
              if (!eventMatch || !dataMatch) continue;

              const eventName = eventMatch[1].trim();
              const payload = JSON.parse(dataMatch[1]);

              if (eventName === 'status') {
                setStreamingEngine(payload.engine || '');
              } else if (eventName === 'delta') {
                setStreamingText((prev) => prev + (payload.text || ''));
              } else if (eventName === 'done') {
                finalData = payload;
              } else if (eventName === 'error') {
                throw new Error(payload.error || 'Streaming query failed.');
              }
            }
          }

          if (!finalData) {
            throw new Error('Stream ended before a validated response arrived.');
          }

          setCurrentResult(finalData);
          await recordSnapshot(finalData);
        } else {
          const res = await fetch('/api/mimir/query', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(enrichedPayload),
          });
          if (!res.ok) {
            const errJson = await res.json().catch(() => ({}));
            throw new Error(errJson.error || `Server responded with ${res.status}`);
          }
          const data: MimirResponseOutput = await res.json();
          setCurrentResult(data);
          await recordSnapshot(data);
        }
      } catch (err: any) {
        console.error('Query execution error:', err);
        setApiError(err?.message || 'Execution error');
      } finally {
        setIsLoading(false);
        setStreamingText('');
      }
    },
    [defaultDepth, enabledPacks, customSystemInstruction, uid],
  );

  // Multi-turn streaming follow-up handler
  const handleSendFollowUp = async (question: string) => {
    if (!currentResult || isFollowUpStreaming) return;
    const userTurn: FollowUpTurn = {
      id: `turn_${Date.now()}_u`,
      role: 'user',
      content: question,
      timestamp: new Date().toISOString(),
    };
    const nextHistory = [...followUpTurns, userTurn];
    setFollowUpTurns(nextHistory);
    setIsFollowUpStreaming(true);
    setStreamingFollowUpText('');
    setApiError(null);

    try {
      const res = await fetch('/api/mimir/followup-stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question,
          active_result: currentResult,
          history: followUpTurns,
          depth: defaultDepth,
          context_packs: enabledPacks.map((p) => ({
            title: p.title,
            category: p.category,
            content: p.content,
          })),
          custom_system_instruction: customSystemInstruction.trim() || undefined,
        }),
      });

      if (!res.ok || !res.body) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || `Server responded with ${res.status}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let finalContent = '';
      let finalEngine = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const frames = buffer.split('\n\n');
        buffer = frames.pop() || '';

        for (const frame of frames) {
          const eventMatch = frame.match(/^event:\s*(.+)$/m);
          const dataMatch = frame.match(/^data:\s*(.+)$/m);
          if (!eventMatch || !dataMatch) continue;
          const eventName = eventMatch[1].trim();
          const payload = JSON.parse(dataMatch[1]);

          if (eventName === 'delta') {
            finalContent += payload.text || '';
            setStreamingFollowUpText(finalContent);
          } else if (eventName === 'done') {
            finalContent = payload.content || finalContent;
            finalEngine = payload.engine || '';
          } else if (eventName === 'error') {
            throw new Error(payload.error || 'Follow-up stream failed.');
          }
        }
      }

      const assistantTurn: FollowUpTurn = {
        id: `turn_${Date.now()}_a`,
        role: 'assistant',
        content: finalContent || 'No follow-up response generated.',
        timestamp: new Date().toISOString(),
        engine: finalEngine,
      };
      setFollowUpTurns([...nextHistory, assistantTurn]);
    } catch (err: any) {
      setApiError(err?.message || 'Follow-up error');
    } finally {
      setIsFollowUpStreaming(false);
      setStreamingFollowUpText('');
    }
  };

  // Promote query remediations -> Live Execution Plan
  const handlePromoteToPlan = async (output: MimirResponseOutput, sourceSnapshotId = '') => {
    const modules = output.target_modules?.length ? output.target_modules : ['yggdrasil_core'];
    const actions =
      output.recommended_actions?.length > 0
        ? output.recommended_actions
        : ['Verify module state via sv status and check SQLite WAL integrity'];

    const steps: ExecutionStep[] = actions.slice(0, 20).map((action, idx) => {
      const mod = modules[idx % modules.length];
      return {
        id: `step_${idx + 1}`,
        phase: `Phase ${idx + 1}`,
        description: action,
        status: 'PENDING',
        module: mod,
        rollbackCmd: buildRollbackCommand(action, mod),
      };
    });

    const title = `${modules.slice(0, 3).join(' + ')} Transition Plan`;

    if (uid) {
      const id = await createExecutionPlan(uid, {
        title,
        sourceSnapshotId,
        targetModules: modules,
        steps,
      });
      setActivePlanId(id);
    } else {
      const now = new Date().toISOString();
      const newPlan: ExecutionPlan = {
        id: makeSafeDocId('plan'),
        title,
        sourceSnapshotId,
        status: 'ACTIVE',
        targetModules: modules,
        steps,
        createdAt: now,
        updatedAt: now,
      };
      setExecutionPlans((prev) => [newPlan, ...prev]);
      setActivePlanId(newPlan.id);
    }

    setActiveWorkspace('audit');
    setAuditSubTab('plans');
  };

  const handleCreateStarterPlan = async () => {
    const starterSteps: ExecutionStep[] = [
      {
        id: 'step_1',
        phase: 'Phase 1: Pre-flight Verification',
        description:
          'Audit file permissions on $PREFIX/var/service and confirm termux-wake-lock acquisition.',
        status: 'COMPLETED',
        module: 'odin_core',
        rollbackCmd: 'termux-wake-unlock && sv status odin_core',
      },
      {
        id: 'step_2',
        phase: 'Phase 2: Atomic Socket Swap',
        description:
          'Unlink stale heimdall_ipc.sock if present; re-bind socket with 0600 umask in Grey Matrix.',
        status: 'VALIDATED',
        module: 'heimdall_ipc',
        rollbackCmd: 'rm -f "$HOME/.yggdrasil/ipc/heimdall_ipc.sock" && sv restart heimdall_ipc',
      },
      {
        id: 'step_3',
        phase: 'Phase 3: SQLite WAL Invariant Application',
        description:
          'Execute PRAGMA mmap_size = 268435456 and verify idempotent event ledger constraints.',
        status: 'PENDING',
        module: 'freya_sync',
        rollbackCmd:
          'sqlite3 "$HOME/.yggdrasil/persistence/odin_core.db" "PRAGMA wal_checkpoint(TRUNCATE);"',
      },
    ];

    if (uid) {
      const id = await createExecutionPlan(uid, {
        title: 'Heimdall UDS & SQLite WAL Transition',
        sourceSnapshotId: '',
        targetModules: ['odin_core', 'heimdall_ipc', 'freya_sync'],
        steps: starterSteps,
      });
      setActivePlanId(id);
    } else {
      const now = new Date().toISOString();
      const plan: ExecutionPlan = {
        id: makeSafeDocId('plan'),
        title: 'Heimdall UDS & SQLite WAL Transition',
        sourceSnapshotId: '',
        status: 'ACTIVE',
        targetModules: ['odin_core', 'heimdall_ipc', 'freya_sync'],
        steps: starterSteps,
        createdAt: now,
        updatedAt: now,
      };
      setExecutionPlans((prev) => [plan, ...prev]);
      setActivePlanId(plan.id);
    }
  };

  const handleUpdatePlanSteps = async (
    planId: string,
    steps: ExecutionStep[],
    nextStatus?: ExecutionPlanStatus,
  ) => {
    if (uid) {
      await updateExecutionPlanSteps(planId, steps, nextStatus);
    } else {
      setExecutionPlans((prev) =>
        prev.map((p) =>
          p.id === planId
            ? {
                ...p,
                steps,
                status: nextStatus || p.status,
                updatedAt: new Date().toISOString(),
              }
            : p,
        ),
      );
    }
  };

  const handleDeletePlan = async (planId: string) => {
    if (uid) {
      await deleteExecutionPlan(planId);
    } else {
      setExecutionPlans((prev) => prev.filter((p) => p.id !== planId));
    }
    if (activePlanId === planId) setActivePlanId(null);
  };

  // Snapshot actions
  const handleSelectSnapshot = (snapshot: QuerySnapshot) => {
    setCurrentResult(snapshot.output);
    setFollowUpTurns([]);
    setActiveWorkspace('console');
  };

  const handleDeleteSnapshot = async (id: string) => {
    if (uid) {
      await deleteQuerySnapshot(id);
    } else {
      setSnapshots((prev) => prev.filter((s) => s.id !== id));
    }
  };

  const handleClearSnapshots = async () => {
    if (uid) {
      await clearUserSnapshots(uid);
    } else {
      setSnapshots([]);
    }
  };

  // Automation Playbook CRUD
  const handleCreateAutomationRule = async (input: {
    name: string;
    triggerType: AutomationTriggerType;
    framework: AutomationFramework;
    queryType: QueryType;
    targetModules: string[];
    prompt: string;
    enabled?: boolean;
  }) => {
    if (uid) {
      await createAutomationRule(uid, input);
    } else {
      const now = new Date().toISOString();
      const newRule: AutomationRule = {
        id: makeSafeDocId('rule'),
        name: input.name,
        triggerType: input.triggerType,
        framework: input.framework,
        queryType: input.queryType,
        targetModules: input.targetModules,
        prompt: input.prompt,
        enabled: input.enabled ?? true,
        runCount: 0,
        lastRunAt: '',
        createdAt: now,
        updatedAt: now,
      };
      setAutomationRules((prev) => [newRule, ...prev]);
    }
  };

  const handleToggleAutomationRule = async (id: string, enabled: boolean) => {
    if (uid) {
      await toggleAutomationRuleEnabled(id, enabled);
    } else {
      setAutomationRules((prev) =>
        prev.map((r) => (r.id === id ? { ...r, enabled, updatedAt: new Date().toISOString() } : r)),
      );
    }
  };

  const handleRunAutomationRule = async (rule: AutomationRule) => {
    triggerHaptic(15);
    if (uid) {
      recordAutomationRuleRun(rule.id, rule.runCount + 1).catch(() => {});
    } else {
      const now = new Date().toISOString();
      setAutomationRules((prev) =>
        prev.map((r) =>
          r.id === rule.id ? { ...r, runCount: r.runCount + 1, lastRunAt: now, updatedAt: now } : r,
        ),
      );
    }
    setActiveWorkspace('console');
    setPrefillRequest({
      nonce: Date.now(),
      query_type: rule.queryType,
      target_modules: rule.targetModules,
      prompt: rule.prompt,
      autoRun: true,
    });
  };

  const handleDeleteAutomationRule = async (id: string) => {
    if (uid) {
      await deleteAutomationRule(id);
    } else {
      setAutomationRules((prev) => prev.filter((r) => r.id !== id));
    }
  };

  // Multi-Device Fleet Registry CRUD
  const activeDevice = useMemo(
    () => managedDevices.find((d) => d.id === activeDeviceId) || null,
    [managedDevices, activeDeviceId],
  );

  const handleEnrollCurrentDevice = useCallback(async () => {
    if (!detectedDevice) return;
    const existing = managedDevices.find((d) => d.deviceId === detectedDevice.deviceId);
    const input: Omit<ManagedDevice, 'id' | 'createdAt' | 'updatedAt'> = {
      deviceId: detectedDevice.deviceId,
      nickname: existing?.nickname || detectedDevice.displayName,
      manufacturer: detectedDevice.manufacturer,
      model: detectedDevice.model,
      formFactor: detectedDevice.formFactor,
      osLabel: `${detectedDevice.osName} ${detectedDevice.osVersion}`.trim(),
      abi: detectedDevice.architecture,
      soc: detectedServerIdentity?.latest_termux_device?.soc || '',
      sqliteMmapMb: detectedDevice.recommended.sqliteMmapMb,
      workerThreads: detectedDevice.recommended.workerThreads,
      isDeXMode: detectedDevice.isDeXMode,
      enabled: existing?.enabled ?? true,
      lastSeenAt: new Date().toISOString(),
    };
    if (uid) {
      const docId = await upsertManagedDevice(uid, input, existing?.id);
      if (!activeDeviceId) setActiveDeviceId(docId);
    } else {
      const now = new Date().toISOString();
      const docId = existing?.id || input.deviceId.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 64);
      const record: ManagedDevice = {
        ...input,
        id: docId,
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      };
      setManagedDevices((prev) => {
        const rest = prev.filter((d) => d.id !== docId);
        return [record, ...rest];
      });
      if (!activeDeviceId) setActiveDeviceId(docId);
    }
  }, [detectedDevice, detectedServerIdentity, managedDevices, uid, activeDeviceId]);

  const handleToggleDeviceEnabled = async (id: string, enabled: boolean) => {
    const target = managedDevices.find((d) => d.id === id);
    if (!target) return;
    if (uid) {
      await upsertManagedDevice(
        uid,
        {
          deviceId: target.deviceId,
          nickname: target.nickname,
          manufacturer: target.manufacturer,
          model: target.model,
          formFactor: target.formFactor,
          osLabel: target.osLabel,
          abi: target.abi,
          soc: target.soc,
          sqliteMmapMb: target.sqliteMmapMb,
          workerThreads: target.workerThreads,
          isDeXMode: target.isDeXMode,
          enabled,
          lastSeenAt: target.lastSeenAt || new Date().toISOString(),
        },
        id,
      );
    } else {
      setManagedDevices((prev) =>
        prev.map((d) => (d.id === id ? { ...d, enabled, updatedAt: new Date().toISOString() } : d)),
      );
    }
  };

  const handleRenameDevice = async (id: string, nickname: string) => {
    if (uid) {
      await renameManagedDevice(id, nickname);
    } else {
      setManagedDevices((prev) =>
        prev.map((d) => (d.id === id ? { ...d, nickname, updatedAt: new Date().toISOString() } : d)),
      );
    }
  };

  const handleDeleteDevice = async (id: string) => {
    if (uid) {
      await deleteManagedDevice(id);
    } else {
      setManagedDevices((prev) => prev.filter((d) => d.id !== id));
    }
    if (activeDeviceId === id) setActiveDeviceId(null);
  };

  // Telemetry Threshold Alerts CRUD
  const handleCreateAlert = async (input: {
    name: string;
    metric: TelemetryAlertMetric;
    threshold: number;
    actionMode: TelemetryAlertActionMode;
    targetDeviceId?: string;
    enabled?: boolean;
    cooldownSec?: number;
    notifyWebhookUrl?: string;
  }) => {
    if (uid) {
      await createTelemetryAlert(uid, input);
    } else {
      const now = new Date().toISOString();
      const newRule: TelemetryAlertRule = {
        id: makeSafeDocId('alert'),
        name: input.name,
        metric: input.metric,
        threshold: input.threshold,
        actionMode: input.actionMode,
        targetDeviceId: input.targetDeviceId || '',
        enabled: input.enabled ?? true,
        triggerCount: 0,
        lastTriggeredAt: '',
        cooldownSec: input.cooldownSec ?? 300,
        notifyWebhookUrl: input.notifyWebhookUrl || '',
        snoozedUntil: '',
        createdAt: now,
        updatedAt: now,
      };
      setTelemetryAlerts((prev) => [newRule, ...prev]);
    }
  };

  const handleToggleAlert = async (id: string, enabled: boolean) => {
    if (uid) {
      await toggleTelemetryAlertEnabled(id, enabled);
    } else {
      setTelemetryAlerts((prev) =>
        prev.map((a) => (a.id === id ? { ...a, enabled, updatedAt: new Date().toISOString() } : a)),
      );
    }
  };

  const handleSnoozeAlert = async (id: string, minutes: number) => {
    const snoozedUntil =
      minutes > 0 ? new Date(Date.now() + minutes * 60000).toISOString() : '';
    if (uid) {
      await snoozeTelemetryAlert(id, snoozedUntil);
    } else {
      setTelemetryAlerts((prev) =>
        prev.map((a) =>
          a.id === id ? { ...a, snoozedUntil, updatedAt: new Date().toISOString() } : a,
        ),
      );
    }
  };

  const handleDeleteAlert = async (id: string) => {
    if (uid) {
      await deleteTelemetryAlert(id);
    } else {
      setTelemetryAlerts((prev) => prev.filter((a) => a.id !== id));
    }
  };

  const handlePromoteAlertToPlan = async (trigger: TelemetryAlertTrigger) => {
    const steps: ExecutionStep[] = [
      {
        id: 'step_1',
        phase: 'Phase 1: Verify Live Condition',
        description: `Inspect ${trigger.device} telemetry for alert "${trigger.alertName}" (observed ${trigger.observedValue}, threshold ${trigger.threshold}).`,
        status: 'PENDING',
        module: 'munin_telemetry',
        rollbackCmd: 'sv status munin_telemetry && termux-battery-status',
      },
      {
        id: 'step_2',
        phase: 'Phase 2: Stabilize Affected Subsystem',
        description: trigger.summary,
        status: 'PENDING',
        module: trigger.metric === 'wal_gt_kb' ? 'odin_core' : 'heimdall_ipc',
        rollbackCmd:
          trigger.metric === 'wal_gt_kb'
            ? 'sqlite3 "$HOME/.yggdrasil/persistence/odin_core.db" "PRAGMA wal_checkpoint(TRUNCATE);"'
            : 'sv restart heimdall_ipc',
      },
      {
        id: 'step_3',
        phase: 'Phase 3: Post-Remediation Check',
        description: `Confirm ${trigger.device} returns within safe limits and re-run telemetry reporter.`,
        status: 'PENDING',
        module: 'mimir_cache',
        rollbackCmd: 'sv check mimir_cache odin_core heimdall_ipc',
      },
    ];
    const title = `Alert Recovery: ${trigger.alertName}`;
    if (uid) {
      const id = await createExecutionPlan(uid, {
        title,
        sourceSnapshotId: '',
        targetModules: ['munin_telemetry', 'odin_core', 'mimir_cache'],
        steps,
      });
      setActivePlanId(id);
    } else {
      const now = new Date().toISOString();
      const plan: ExecutionPlan = {
        id: makeSafeDocId('plan'),
        title,
        sourceSnapshotId: '',
        status: 'ACTIVE',
        targetModules: ['munin_telemetry', 'odin_core', 'mimir_cache'],
        steps,
        createdAt: now,
        updatedAt: now,
      };
      setExecutionPlans((prev) => [plan, ...prev]);
      setActivePlanId(plan.id);
    }
    setActiveWorkspace('audit');
    setAuditSubTab('plans');
  };

  // Full Workspace Backup Export / Import JSON
  const handleExportWorkspaceBackup = useCallback(() => {
    const payload: WorkspaceBackupPayload = {
      schema: 'mimir_backup_v1',
      exportedAt: new Date().toISOString(),
      contextPacks,
      executionPlans,
      automationRules,
      managedDevices,
      telemetryAlerts,
      customSystemInstruction,
      defaultDepth,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `android-cache-architecture--runixlabs-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setBackupNotice('Workspace backup exported as JSON.');
    setTimeout(() => setBackupNotice(null), 3000);
  }, [
    contextPacks,
    executionPlans,
    automationRules,
    managedDevices,
    telemetryAlerts,
    customSystemInstruction,
    defaultDepth,
  ]);

  const handleImportWorkspaceBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (backupFileInputRef.current) backupFileInputRef.current.value = '';
    if (!file) return;
    try {
      const raw = await file.text();
      if (raw.length > 2_000_000) throw new Error('Backup file exceeds 2 MB safety limit.');
      const parsed = JSON.parse(raw) as Partial<WorkspaceBackupPayload>;
      if (parsed.schema !== 'mimir_backup_v1') {
        throw new Error('Invalid backup schema. Expected mimir_backup_v1 JSON.');
      }

      const packs = Array.isArray(parsed.contextPacks) ? parsed.contextPacks.slice(0, 40) : [];
      const plans = Array.isArray(parsed.executionPlans) ? parsed.executionPlans.slice(0, 20) : [];
      const rules = Array.isArray(parsed.automationRules) ? parsed.automationRules.slice(0, 40) : [];
      const devs = Array.isArray(parsed.managedDevices) ? parsed.managedDevices.slice(0, 40) : [];
      const alerts = Array.isArray(parsed.telemetryAlerts) ? parsed.telemetryAlerts.slice(0, 50) : [];

      if (uid) {
        for (const p of packs) {
          if (p.title && p.content) {
            await createContextPack(uid, {
              title: String(p.title).slice(0, 140),
              category: p.category || 'manifest',
              content: String(p.content).slice(0, 40000),
              enabled: Boolean(p.enabled),
            });
          }
        }
        for (const pl of plans) {
          if (pl.title && Array.isArray(pl.steps)) {
            await createExecutionPlan(uid, {
              title: String(pl.title).slice(0, 180),
              sourceSnapshotId: '',
              targetModules: Array.isArray(pl.targetModules) ? pl.targetModules.slice(0, 15) : [],
              steps: pl.steps.slice(0, 25),
            });
          }
        }
        for (const r of rules) {
          if (r.name && r.prompt) {
            await createAutomationRule(uid, {
              name: String(r.name).slice(0, 120),
              triggerType: r.triggerType || 'WEBHOOK',
              framework: r.framework || 'tasker',
              queryType: r.queryType || 'IMPACT_ANALYSIS',
              targetModules: Array.isArray(r.targetModules) ? r.targetModules.slice(0, 15) : [],
              prompt: String(r.prompt).slice(0, 4000),
              enabled: Boolean(r.enabled),
            });
          }
        }
        for (const d of devs) {
          if (d.deviceId && d.model) {
            await upsertManagedDevice(uid, {
              deviceId: String(d.deviceId).slice(0, 64),
              nickname: String(d.nickname || d.model).slice(0, 80),
              manufacturer: String(d.manufacturer || 'Generic').slice(0, 48),
              model: String(d.model).slice(0, 80),
              formFactor: d.formFactor || 'unknown',
              osLabel: String(d.osLabel || '').slice(0, 48),
              abi: String(d.abi || '').slice(0, 32),
              soc: String(d.soc || '').slice(0, 64),
              sqliteMmapMb: Number(d.sqliteMmapMb || 256),
              workerThreads: Number(d.workerThreads || 2),
              isDeXMode: Boolean(d.isDeXMode),
              enabled: Boolean(d.enabled),
              lastSeenAt: String(d.lastSeenAt || new Date().toISOString()).slice(0, 64),
            });
          }
        }
        for (const a of alerts) {
          if (a.name && a.metric) {
            await createTelemetryAlert(uid, {
              name: String(a.name).slice(0, 100),
              metric: a.metric,
              threshold: Number(a.threshold || 0),
              actionMode: a.actionMode || 'notify',
              targetDeviceId: String(a.targetDeviceId || '').slice(0, 64),
              enabled: Boolean(a.enabled),
            });
          }
        }
      } else {
        if (packs.length) setContextPacks(packs);
        if (plans.length) setExecutionPlans(plans);
        if (rules.length) setAutomationRules(rules);
        if (devs.length) setManagedDevices(devs);
        if (alerts.length) setTelemetryAlerts(alerts);
      }

      if (typeof parsed.customSystemInstruction === 'string') {
        await handleSaveCustomInstruction(parsed.customSystemInstruction.slice(0, 20000));
      }
      if (parsed.defaultDepth === 'deep' || parsed.defaultDepth === 'fast') {
        await handleDefaultDepthChange(parsed.defaultDepth);
      }

      setBackupNotice(
        `Imported backup (${packs.length} packs, ${plans.length} plans, ${rules.length} rules, ${devs.length} devices, ${alerts.length} alerts).`,
      );
      setTimeout(() => setBackupNotice(null), 4000);
    } catch (err: any) {
      setApiError(err?.message || 'Could not import workspace backup JSON.');
    }
  };

  // Eval Suite CRUD & Runner
  const handleCreateEvalCase = async (input: {
    title: string;
    queryType: QueryType;
    targetModules: string[];
    prompt: string;
    mustInclude: string[];
    mustNotInclude: string[];
  }) => {
    if (uid) {
      await createEvalCase(uid, input);
    } else {
      const now = new Date().toISOString();
      const next: EvalCase = {
        id: makeSafeDocId('eval'),
        title: input.title,
        queryType: input.queryType,
        targetModules: input.targetModules,
        prompt: input.prompt,
        mustInclude: input.mustInclude,
        mustNotInclude: input.mustNotInclude,
        lastStatus: 'UNTESTED',
        lastLatencyMs: 0,
        lastRunAt: '',
        createdAt: now,
        updatedAt: now,
      };
      setEvalCases((prev) => [next, ...prev]);
    }
  };

  const handleRunEvalCase = async (tc: EvalCase): Promise<EvalRunResult> => {
    const started = performance.now();
    const res = await fetch('/api/mimir/query', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query_type: tc.queryType,
        target_modules: tc.targetModules,
        prompt: tc.prompt,
        depth: defaultDepth,
        custom_system_instruction: customSystemInstruction.trim() || undefined,
        context_packs: selectRelevantContextPacks(contextPacks, tc.prompt, tc.targetModules, {
          maxPacks: 3,
          tokenBudget: 16000,
        }).map((r) => ({ title: r.pack.title, category: r.pack.category, content: r.pack.content })),
      }),
    });
    const latencyMs = Math.max(1, Math.round(performance.now() - started));
    if (!res.ok) {
      const failResult: EvalRunResult = {
        caseId: tc.id,
        status: 'FAIL',
        latencyMs,
        matchedInclude: [],
        missingInclude: tc.mustInclude,
        triggeredExclude: [],
        engine: 'error',
        snippet: `HTTP ${res.status}`,
      };
      if (uid) await recordEvalCaseResult(tc.id, 'FAIL', latencyMs).catch(() => {});
      else {
        const now = new Date().toISOString();
        setEvalCases((prev) =>
          prev.map((c) => (c.id === tc.id ? { ...c, lastStatus: 'FAIL', lastLatencyMs: latencyMs, lastRunAt: now } : c)),
        );
      }
      return failResult;
    }
    const out = (await res.json()) as MimirResponseOutput;
    const corpus = `${out.architectural_impact}\n${out.dependency_conflicts.join('\n')}\n${out.recommended_actions.join('\n')}`.toLowerCase();
    const matchedInclude = tc.mustInclude.filter((k) => corpus.includes(k.toLowerCase()));
    const missingInclude = tc.mustInclude.filter((k) => !corpus.includes(k.toLowerCase()));
    const triggeredExclude = tc.mustNotInclude.filter((k) => corpus.includes(k.toLowerCase()));
    const status: 'PASS' | 'FAIL' =
      missingInclude.length === 0 && triggeredExclude.length === 0 ? 'PASS' : 'FAIL';
    if (uid) await recordEvalCaseResult(tc.id, status, latencyMs).catch(() => {});
    else {
      const now = new Date().toISOString();
      setEvalCases((prev) =>
        prev.map((c) => (c.id === tc.id ? { ...c, lastStatus: status, lastLatencyMs: latencyMs, lastRunAt: now } : c)),
      );
    }
    return {
      caseId: tc.id,
      status,
      latencyMs,
      matchedInclude,
      missingInclude,
      triggeredExclude,
      engine: out.execution_meta?.engine || 'mimir',
      snippet: out.architectural_impact.slice(0, 180),
    };
  };

  const handleRunAllEvals = async (): Promise<Record<string, EvalRunResult>> => {
    const map: Record<string, EvalRunResult> = {};
    for (const tc of evalCases) {
      map[tc.id] = await handleRunEvalCase(tc);
    }
    return map;
  };

  const handleDeleteEvalCase = async (id: string) => {
    if (uid) {
      await deleteEvalCase(id);
    } else {
      setEvalCases((prev) => prev.filter((c) => c.id !== id));
    }
  };

  const handleExportArchitectureBrief = async () => {
    let liveLatest = null;
    let triggers: TelemetryAlertTrigger[] = [];
    try {
      const [telRes, alertRes] = await Promise.all([
        fetch('/api/telemetry/latest'),
        fetch('/api/telemetry/alerts'),
      ]);
      if (telRes.ok) liveLatest = (await telRes.json())?.latest || null;
      if (alertRes.ok) triggers = (await alertRes.json())?.triggers || [];
    } catch {}
    const md = buildArchitectureBriefMarkdown({
      contextPacks,
      executionPlans,
      managedDevices,
      telemetryAlerts,
      alertTriggers: triggers,
      evalCases,
      liveLatest,
      manifestDaemons: manifestData?.daemons || [],
    });
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `android-cache-architecture--runixlabs-brief-${new Date().toISOString().slice(0, 10)}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    triggerHaptic(12);
    setBackupNotice('Exported Architecture Briefing (Markdown).');
    setTimeout(() => setBackupNotice(null), 3000);
  };

  // Dispatch from DAG or Command Palette -> Console
  const handleDispatchFromExternal = useCallback(
    (payload: {
      query_type: QueryType;
      target_modules: string[];
      prompt: string;
      autoRun?: boolean;
    }) => {
      setActiveWorkspace('console');
      setPrefillRequest({ ...payload, nonce: Date.now() });
    },
    [],
  );

  // Android Share Target quick actions
  const handleShareAction = async (action: 'audit' | 'vault' | 'query') => {
    if (!incomingShare) return;
    const combined = [incomingShare.text, incomingShare.url].filter(Boolean).join('\n').trim();
    triggerHaptic(12);
    if (action === 'audit') {
      setPrefillScript({
        nonce: Date.now(),
        script: combined,
        title: incomingShare.title,
      });
      setActiveWorkspace('audit');
      setAuditSubTab('auditor');
    } else if (action === 'vault') {
      const category: ContextPackCategory =
        incomingShare.kind === 'script'
          ? 'runit'
          : incomingShare.kind === 'sql'
            ? 'sqlite'
            : 'architecture';
      await handleCreatePack({
        title: incomingShare.title,
        category,
        content: combined.slice(0, 40000),
        enabled: true,
      });
      setActiveWorkspace('console');
    } else {
      handleDispatchFromExternal({
        query_type: 'IMPACT_ANALYSIS',
        target_modules: ['heimdall_ipc', 'odin_core'],
        prompt: `Analyze this content shared from Android (${incomingShare.title}):\n\n${combined.slice(0, 4000)}`,
        autoRun: false,
      });
    }
    setIncomingShare(null);
  };

  const availableDaemons = manifestData?.daemons?.map((d: any) => d.id) || [
    'loki_hound',
    'lyllyth_hope',
    'heimdall_ipc',
    'odin_core',
    'mimir_cache',
    'freya_sync',
    'munin_telemetry',
  ];

  // Command Palette registry
  const commandItems: CommandPaletteItem[] = useMemo(
    () => [
      {
        id: 'nav-console',
        label: 'Go to Console & Context Vault',
        section: 'Workspace',
        hint: 'Streaming query console, follow-up thread, and manifest ingestion',
        icon: 'terminal',
        onSelect: () => setActiveWorkspace('console'),
      },
      {
        id: 'nav-topology',
        label: 'Go to Interactive DAG & Matrix Topology',
        section: 'Workspace',
        hint: 'Click daemons to simulate crashes and trace blast radius',
        icon: 'network',
        onSelect: () => setActiveWorkspace('topology'),
      },
      {
        id: 'nav-plans',
        label: 'Go to Live Execution Plans',
        section: 'Audit & Plans',
        hint: `${executionPlans.length} active/archived transition plans`,
        icon: 'audit',
        onSelect: () => {
          setActiveWorkspace('audit');
          setAuditSubTab('plans');
        },
      },
      {
        id: 'nav-auditor',
        label: 'Open AI Idempotency & POSIX Auditor',
        section: 'Audit & Plans',
        hint: 'Hybrid static + Gemini script audit with side-by-side Auto-Fix diff',
        icon: 'audit',
        onSelect: () => {
          setActiveWorkspace('audit');
          setAuditSubTab('auditor');
        },
      },
      {
        id: 'nav-snapshots',
        label: 'Open Snapshot Ledger & Side-by-Side Diff',
        section: 'Audit & Plans',
        hint: `${snapshots.length} recorded snapshots`,
        icon: 'audit',
        onSelect: () => {
          setActiveWorkspace('audit');
          setAuditSubTab('snapshots');
        },
      },
      {
        id: 'nav-automation',
        label: 'Open Android Automation Hub',
        section: 'Deploy & Spec',
        hint: `Tasker, MacroDroid, Termux:Tasker, ADB intents & ${automationRules.length} playbooks`,
        icon: 'deploy',
        onSelect: () => {
          setActiveWorkspace('deploy');
          setDeploySubTab('automation');
        },
      },
      {
        id: 'nav-mcp',
        label: 'Open MCP Hub & Bridge Config',
        section: 'Deploy & Spec',
        hint: 'Streamable HTTP /mcp endpoint, tools, resources & stdio bridge',
        icon: 'deploy',
        onSelect: () => {
          setActiveWorkspace('deploy');
          setDeploySubTab('automation');
        },
      },
      {
        id: 'action-webhook-test',
        label: 'Send Loopback Webhook Test',
        section: 'Quick Dispatch',
        hint: 'Verify /api/automation/webhook-test and live SSE event bus',
        icon: 'scenario',
        onSelect: async () => {
          setActiveWorkspace('deploy');
          setDeploySubTab('automation');
          const payload = { source: 'command_palette', event: 'PALETTE_PING' };
          if (typeof navigator !== 'undefined' && !navigator.onLine) {
            await enqueueOfflineRequest({
              endpoint: '/api/automation/webhook-test',
              method: 'POST',
              payload,
              idempotencyKey: `ping_${Date.now()}`,
              label: 'Loopback webhook ping',
            });
            setBackupNotice('Offline — webhook ping queued for automatic replay.');
            setTimeout(() => setBackupNotice(null), 3000);
            return;
          }
          try {
            await fetch('/api/automation/webhook-test', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'MimirWebUI' },
              body: JSON.stringify(payload),
            });
          } catch {
            await enqueueOfflineRequest({
              endpoint: '/api/automation/webhook-test',
              method: 'POST',
              payload,
              idempotencyKey: `ping_${Date.now()}`,
              label: 'Loopback webhook ping',
            });
          }
        },
      },
      {
        id: 'action-enroll-device',
        label: 'Enroll Current Device to Fleet Registry',
        section: 'Device & Alerts',
        hint: detectedDevice ? detectedDevice.displayName : 'Save this device profile & presets',
        icon: 'deploy',
        onSelect: async () => {
          await handleEnrollCurrentDevice();
          setActiveWorkspace('deploy');
          setDeploySubTab('telemetry');
          setRequestedTelemetryView('fleet');
        },
      },
      {
        id: 'nav-fleet',
        label: 'Open Multi-Device Fleet Registry',
        section: 'Device & Alerts',
        hint: `${managedDevices.length} enrolled device${managedDevices.length === 1 ? '' : 's'}`,
        icon: 'deploy',
        onSelect: () => {
          setActiveWorkspace('deploy');
          setDeploySubTab('telemetry');
          setRequestedTelemetryView('fleet');
        },
      },
      {
        id: 'nav-alerts',
        label: 'Open Threshold Alert Rules',
        section: 'Device & Alerts',
        hint: `${telemetryAlerts.length} alert rule${telemetryAlerts.length === 1 ? '' : 's'} monitored on ingest`,
        icon: 'deploy',
        onSelect: () => {
          setActiveWorkspace('deploy');
          setDeploySubTab('telemetry');
          setRequestedTelemetryView('alerts');
        },
      },
      {
        id: 'action-sync-offline',
        label: 'Sync Offline Queue Now',
        section: 'Backup & Sync',
        hint: 'Replay any queued outbound API requests with idempotency keys',
        icon: 'scenario',
        onSelect: async () => {
          const res = await replayOfflineQueue();
          setBackupNotice(
            res.replayed > 0
              ? `Synced ${res.replayed} queued request${res.replayed === 1 ? '' : 's'}.`
              : res.remaining > 0
                ? `${res.remaining} request${res.remaining === 1 ? '' : 's'} still waiting.`
                : 'Offline queue is already empty.',
          );
          setTimeout(() => setBackupNotice(null), 3000);
        },
      },
      {
        id: 'action-export-backup',
        label: 'Export Full Workspace Backup (JSON)',
        section: 'Backup & Sync',
        hint: 'Download packs, plans, rules, fleet devices, alerts & preferences',
        icon: 'deploy',
        onSelect: handleExportWorkspaceBackup,
      },
      {
        id: 'action-import-backup',
        label: 'Import Workspace Backup (JSON)',
        section: 'Backup & Sync',
        hint: 'Restore a previously exported mimir_backup_v1 JSON file',
        icon: 'deploy',
        onSelect: () => backupFileInputRef.current?.click(),
      },
      {
        id: 'action-export-brief',
        label: 'Export Architecture Briefing (Markdown)',
        section: 'Backup & Sync',
        hint: 'Download executive summary of vault, fleet, telemetry, plans & evals',
        icon: 'deploy',
        onSelect: handleExportArchitectureBrief,
      },
      {
        id: 'nav-eval-suite',
        label: 'Open Architectural Eval Regression Suite',
        section: 'Audit & Plans',
        hint: 'Run golden invariant checks against your active system instruction',
        icon: 'audit',
        onSelect: () => {
          setActiveWorkspace('audit');
          setAuditSubTab('eval');
        },
      },
      {
        id: 'nav-mcp-controls',
        label: 'Open MCP Controls & Scoped API Tokens',
        section: 'Deploy & Spec',
        hint: 'Toggle exposed MCP tools, view call latency & issue scoped tokens',
        icon: 'deploy',
        onSelect: () => {
          setActiveWorkspace('deploy');
          setDeploySubTab('automation');
        },
      },
      {
        id: 'action-openapi-download',
        label: 'Download Automation OpenAPI 3.1 Spec',
        section: 'Deploy & Spec',
        hint: 'Import into n8n, Shortcuts, or Home Assistant REST tooling',
        icon: 'deploy',
        onSelect: () => {
          const a = document.createElement('a');
          a.href = '/api/automation/openapi.json';
          a.download = 'android-cache-architecture--runixlabs-openapi.json';
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
        },
      },
      {
        id: 'nav-termux',
        label: 'Open Termux Deploy Provisioner',
        section: 'Deploy & Spec',
        hint: 'Bare-metal Snapdragon 8 Gen 2 / Termux runit setup',
        icon: 'deploy',
        onSelect: () => {
          setActiveWorkspace('deploy');
          setDeploySubTab('termux');
        },
      },
      {
        id: 'nav-telemetry',
        label: 'Inspect Auto-Detected Device & Telemetry',
        section: 'Deploy & Spec',
        hint: detectedDevice
          ? `${detectedDevice.displayName} · ${detectedDevice.formFactor} · live Termux ingest`
          : 'Auto device identification, DeX detection, and live Termux telemetry',
        icon: 'deploy',
        onSelect: () => {
          setActiveWorkspace('deploy');
          setDeploySubTab('telemetry');
        },
      },
      {
        id: 'nav-spec',
        label: 'Edit System Instruction Override',
        section: 'Deploy & Spec',
        hint: 'Customize and sync Android-Cache-Architecture--Runixlabs_system_instruction.md',
        icon: 'deploy',
        onSelect: () => {
          setActiveWorkspace('deploy');
          setDeploySubTab('spec');
        },
      },
      {
        id: 'scen-uds',
        label: 'Run Scenario: Heimdall IPC Unix Socket Migration',
        section: 'Quick Dispatch',
        hint: 'IMPACT_ANALYSIS on heimdall_ipc, odin_core',
        icon: 'scenario',
        onSelect: () =>
          handleDispatchFromExternal({
            query_type: 'IMPACT_ANALYSIS',
            target_modules: ['heimdall_ipc', 'odin_core', 'mimir_cache'],
            prompt:
              'Evaluate migrating Heimdall IPC transport from TCP loopback to POSIX Unix Domain Sockets (/data/data/com.termux/files/home/.yggdrasil/ipc/heimdall_ipc.sock) under Grey Matrix isolation.',
            autoRun: true,
          }),
      },
      {
        id: 'scen-wal',
        label: 'Run Scenario: SQLite WAL 256MB MMAP Diff',
        section: 'Quick Dispatch',
        hint: 'SYSTEM_DIFF on odin_core, freya_sync',
        icon: 'scenario',
        onSelect: () =>
          handleDispatchFromExternal({
            query_type: 'SYSTEM_DIFF',
            target_modules: ['odin_core', 'freya_sync'],
            prompt:
              'Calculate structural diff for applying PRAGMA mmap_size = 268435456 to Odin_Core embedded SQLite on Snapdragon 8 Gen 2 without Termux address space collisions.',
            autoRun: true,
          }),
      },
      {
        id: 'auth-toggle',
        label: user ? `Sign Out (${user.email || 'Cloud Sync'})` : 'Sign In with Google for Cloud Sync',
        section: 'Account',
        hint: user
          ? 'Disconnect Firestore real-time persistence'
          : 'Sync Context Vault, Snapshots, and Execution Plans across devices',
        icon: 'auth',
        onSelect: () => (user ? handleSignOut() : handleSignIn()),
      },
    ],
    [
      executionPlans.length,
      snapshots.length,
      automationRules.length,
      managedDevices.length,
      telemetryAlerts.length,
      detectedDevice,
      user,
      handleDispatchFromExternal,
      handleEnrollCurrentDevice,
      handleExportWorkspaceBackup,
    ],
  );

  return (
    <MatrixTooltipProvider>
      <div className="min-h-screen bg-[#000000] text-white flex flex-col font-sans selection:bg-[#00ff66]/30 selection:text-[#39ff14]">
        <OfflineBanner />
        <Header
          activeWorkspace={activeWorkspace}
          onSelectWorkspace={setActiveWorkspace}
          onOpenCommandPalette={() => setPaletteOpen(true)}
          user={user}
          authReady={authReady}
          onSignIn={handleSignIn}
          onSignOut={handleSignOut}
        />

        <CommandPalette
          isOpen={paletteOpen}
          onClose={() => setPaletteOpen(false)}
          items={commandItems}
        />

        <input
          ref={backupFileInputRef}
          type="file"
          accept="application/json,.json"
          onChange={handleImportWorkspaceBackup}
          className="hidden"
          aria-hidden="true"
        />

        <main className="flex-1 max-w-7xl w-full mx-auto p-3.5 sm:p-6 pb-24 md:pb-8 space-y-5">
          {backupNotice && (
            <div className="bg-[#001a09] border border-[#00ff66]/55 rounded-xl p-3 text-xs font-mono text-[#d1fae5] flex items-center justify-between gap-3">
              <span>{backupNotice}</span>
              <button
                type="button"
                onClick={() => setBackupNotice(null)}
                className="min-h-[30px] px-2 text-[#00ff66] hover:text-white cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}
          {/* Android Web Share Target Banner */}
          {incomingShare && (
            <div className="bg-[#001507] border border-[#00ff66]/50 rounded-xl p-3.5 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0 space-y-0.5">
                <div className="text-[#00ff66] font-semibold">
                  Received from Android Share Sheet ({incomingShare.kind})
                </div>
                <div className="text-white truncate font-medium">{incomingShare.title}</div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleShareAction('audit')}
                  className="min-h-[38px] px-3 rounded-lg bg-[#00ff66] hover:bg-[#39ff14] text-black font-semibold cursor-pointer"
                >
                  Audit Script
                </button>
                <button
                  type="button"
                  onClick={() => handleShareAction('vault')}
                  className="min-h-[38px] px-3 rounded-lg bg-[#010402] border border-[#00ff66]/40 text-[#00ff66] hover:bg-[#001f0a] cursor-pointer"
                >
                  Save to Vault
                </button>
                <button
                  type="button"
                  onClick={() => handleShareAction('query')}
                  className="min-h-[38px] px-3 rounded-lg bg-[#010402] border border-[#0d3815] text-[#d1fae5] hover:text-white cursor-pointer"
                >
                  Run Query
                </button>
                <button
                  type="button"
                  onClick={() => setIncomingShare(null)}
                  className="min-h-[38px] px-2 text-[#86efac] hover:text-white cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {/* Error Banner */}
          {apiError && (
            <div className="bg-[#260000] border border-[#ef4444] rounded-xl p-3 text-xs font-mono text-[#fecaca] flex items-center justify-between gap-3">
              <span className="break-words">{apiError}</span>
              <button
                type="button"
                onClick={() => setApiError(null)}
                className="min-h-[36px] px-2 text-white hover:underline shrink-0 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* WORKSPACE 1: Console & Context Vault */}
          {activeWorkspace === 'console' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <div className="lg:col-span-6 space-y-5">
                <QueryConsole
                  onExecute={handleExecuteQuery}
                  isLoading={isLoading}
                  availableDaemons={availableDaemons}
                  activeVaultCount={enabledPacks.length}
                  activeVaultTokens={activeVaultTokens}
                  smartSelectEnabled={smartContextEnabled}
                  onToggleSmartSelect={() => setSmartContextEnabled((v) => !v)}
                  tokenBudget={24000}
                  defaultDepth={defaultDepth}
                  onDefaultDepthChange={handleDefaultDepthChange}
                  prefillRequest={prefillRequest}
                />
                <ContextVault
                  packs={contextPacks}
                  isCloudSynced={Boolean(uid)}
                  onCreatePack={handleCreatePack}
                  onTogglePack={handleTogglePack}
                  onTogglePin={handleTogglePinPack}
                  onUpdatePack={handleUpdatePack}
                  onListRevisions={handleListPackRevisions}
                  onDeletePack={handleDeletePack}
                />
              </div>

              <div className="lg:col-span-6 space-y-5">
                <ResultInspector
                  result={currentResult}
                  isLoading={isLoading}
                  streamingText={streamingText}
                  streamingEngine={streamingEngine}
                  followUpTurns={followUpTurns}
                  isFollowUpStreaming={isFollowUpStreaming}
                  streamingFollowUpText={streamingFollowUpText}
                  onSendFollowUp={handleSendFollowUp}
                  onPromoteToPlan={(res) => handlePromoteToPlan(res)}
                  depth={defaultDepth}
                />
                <MetricsSidebar
                  cachedTokens={(healthData?.cached_tokens || 2148500) + activeVaultTokens}
                  reductionPct={90.4}
                  memoryConservedMb={2450}
                  isOnline={healthData?.gemini_available ?? true}
                  engineMode={
                    defaultDepth === 'deep'
                      ? healthData?.deep_model || 'gemini-helium'
                      : healthData?.gemini_model || 'gemini-3.5-flash-lite'
                  }
                  detectedDevice={detectedDevice}
                  onInspectDevice={() => {
                    setActiveWorkspace('deploy');
                    setDeploySubTab('telemetry');
                  }}
                />
              </div>
            </div>
          )}

          {/* WORKSPACE 2: Interactive Topology & Matrix */}
          {activeWorkspace === 'topology' && manifestData && (
            <Suspense fallback={<WorkspaceFallback label="Loading Matrix topology..." />}>
              <MatrixOverview
                manifest={manifestData}
                onDispatchQuery={handleDispatchFromExternal}
              />
            </Suspense>
          )}

          {/* WORKSPACE 3: Audit, Execution Plans & Snapshots */}
          {activeWorkspace === 'audit' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[#020502] border border-[#0d3815] rounded-lg w-fit">
                {(
                  [
                    { id: 'plans', label: `Execution Plans (${executionPlans.length})` },
                    { id: 'auditor', label: 'Idempotency Auditor' },
                    { id: 'snapshots', label: `Snapshots & Diff (${snapshots.length})` },
                    { id: 'eval', label: `Eval Suite (${evalCases.length})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setAuditSubTab(tab.id)}
                    className={`px-3.5 py-1.5 text-xs font-mono rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      auditSubTab === tab.id
                        ? 'bg-[#001f0a] text-[#00ff66] font-semibold border border-[#00ff66]/40'
                        : 'text-[#86efac] hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <Suspense fallback={<WorkspaceFallback label="Loading audit workspace..." />}>
                {auditSubTab === 'plans' && (
                  <PlanView
                    plans={executionPlans}
                    activePlanId={activePlanId}
                    onSelectPlan={setActivePlanId}
                    onUpdatePlanSteps={handleUpdatePlanSteps}
                    onDeletePlan={handleDeletePlan}
                    onCreateStarterPlan={handleCreateStarterPlan}
                  />
                )}

                {auditSubTab === 'auditor' && <IdempotencyAuditor prefillScript={prefillScript} />}

                {auditSubTab === 'snapshots' && (
                  <QuerySnapshotManager
                    snapshots={snapshots}
                    isCloudSynced={Boolean(uid)}
                    onSelectSnapshot={handleSelectSnapshot}
                    onPromoteSnapshot={(out, snapId) => handlePromoteToPlan(out, snapId)}
                    onClearSnapshots={handleClearSnapshots}
                    onDeleteSnapshot={handleDeleteSnapshot}
                  />
                )}

                {auditSubTab === 'eval' && (
                  <EvalHarnessPanel
                    evalCases={evalCases}
                    isCloudSynced={Boolean(uid)}
                    onCreateCase={handleCreateEvalCase}
                    onRunCase={handleRunEvalCase}
                    onRunAll={handleRunAllEvals}
                    onDeleteCase={handleDeleteEvalCase}
                  />
                )}
              </Suspense>
            </div>
          )}

          {/* WORKSPACE 4: Deploy, Automation, Telemetry & Specification */}
          {activeWorkspace === 'deploy' && (
            <div className="space-y-4">
              <div className="flex items-center gap-1.5 p-1 bg-[#020502] border border-[#0d3815] rounded-xl overflow-x-auto no-scrollbar max-w-full">
                {(
                  [
                    { id: 'automation', label: `Automation & MCP (${automationRules.length})` },
                    { id: 'termux', label: 'Termux Provisioner' },
                    { id: 'telemetry', label: 'Device Telemetry' },
                    { id: 'spec', label: 'System Instruction' },
                    { id: 'guide', label: 'Intelligence Guide' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setDeploySubTab(tab.id)}
                    className={`min-h-[38px] px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      deploySubTab === tab.id
                        ? 'bg-[#001f0a] text-[#00ff66] font-semibold border border-[#00ff66]/40'
                        : 'text-[#86efac] hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <Suspense fallback={<WorkspaceFallback label="Loading deploy workspace..." />}>
                {deploySubTab === 'automation' && (
                  <AutomationHub
                    rules={automationRules}
                    availableDaemons={availableDaemons}
                    isCloudSynced={Boolean(uid)}
                    tokenConfigured={Boolean(healthData?.automation_token_configured)}
                    hmacConfigured={Boolean(healthData?.webhook_hmac_configured)}
                    onCreateRule={handleCreateAutomationRule}
                    onToggleRule={handleToggleAutomationRule}
                    onRunRule={handleRunAutomationRule}
                    onDeleteRule={handleDeleteAutomationRule}
                  />
                )}
                {deploySubTab === 'termux' && (
                  <TermuxProvisioner
                    activeDevice={activeDevice}
                    detectedDevice={detectedDevice}
                  />
                )}
                {deploySubTab === 'telemetry' && (
                  <TelemetrySimulator
                    deviceProfile={detectedDevice}
                    serverIdentity={detectedServerIdentity}
                    isDetectingDevice={isDetectingDevice}
                    onRefreshDevice={refreshDeviceIdentity}
                    onApplyDepth={(d) => {
                      handleDefaultDepthChange(d);
                      setActiveWorkspace('console');
                    }}
                    onDispatchProfileQuery={handleDispatchFromExternal}
                    isCloudSynced={Boolean(uid)}
                    fleetDevices={managedDevices}
                    activeDeviceId={activeDeviceId}
                    onSelectActiveDevice={setActiveDeviceId}
                    onEnrollCurrentDevice={handleEnrollCurrentDevice}
                    onToggleDeviceEnabled={handleToggleDeviceEnabled}
                    onRenameDevice={handleRenameDevice}
                    onDeleteDevice={handleDeleteDevice}
                    alerts={telemetryAlerts}
                    onCreateAlert={handleCreateAlert}
                    onToggleAlert={handleToggleAlert}
                    onSnoozeAlert={handleSnoozeAlert}
                    onDeleteAlert={handleDeleteAlert}
                    onSyncAlertsToServer={() => syncAlertsToServer()}
                    onPromoteAlertToPlan={handlePromoteAlertToPlan}
                    requestedSubView={requestedTelemetryView}
                    onSubViewConsumed={() => setRequestedTelemetryView(null)}
                  />
                )}
                {deploySubTab === 'spec' && (
                  <SystemInstructionViewer
                    defaultInstructionMarkdown={defaultSystemInstruction}
                    customInstructionMarkdown={customSystemInstruction}
                    isCloudSynced={Boolean(uid)}
                    onSaveCustomInstruction={handleSaveCustomInstruction}
                  />
                )}
                {deploySubTab === 'guide' && <IntelligenceGuide />}
              </Suspense>
            </div>
          )}
        </main>

        <MobileBottomNav
          activeWorkspace={activeWorkspace}
          onSelectWorkspace={(ws) => setActiveWorkspace(ws)}
        />
      </div>
    </MatrixTooltipProvider>
  );
}
