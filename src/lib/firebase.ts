import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, User } from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  serverTimestamp,
  Timestamp,
  Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  AutomationFramework,
  AutomationRule,
  AutomationTriggerType,
  ContextPack,
  ContextPackCategory,
  ContextPackRevision,
  EvalCase,
  EvalStatus,
  ExecutionPlan,
  ExecutionPlanStatus,
  ExecutionStep,
  ManagedDevice,
  QuerySnapshot,
  QueryType,
  ReasoningDepth,
  TelemetryAlertActionMode,
  TelemetryAlertMetric,
  TelemetryAlertRule,
} from '../types.ts';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
testConnection();

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

// Helper to guarantee document IDs conform to ^[a-zA-Z0-9_\-]+$ and <= 128 chars
export function makeSafeDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const raw = `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
  return raw.slice(0, 120);
}

function clampString(val: string, maxLen: number): string {
  return val.trim().slice(0, maxLen);
}

function toIsoString(ts: unknown): string {
  if (ts instanceof Timestamp) return ts.toDate().toISOString();
  if (typeof ts === 'string') return ts;
  return new Date().toISOString();
}

export function estimateTokens(text: string): number {
  return Math.max(1, Math.min(500000, Math.ceil(text.length / 4)));
}

export function computeContentChecksum(text: string): string {
  // Fast deterministic FNV-1a 64-bit style hex fingerprint for client-side stale/duplicate checks
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch ^ (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

// -------------------- Context Vault (contextPacks) --------------------

export function subscribeContextPacks(
  uid: string,
  onData: (packs: ContextPack[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const path = 'contextPacks';
  const q = query(
    collection(db, path),
    where('ownerId', '==', uid),
    orderBy('updatedAt', 'desc'),
    limit(30),
  );
  return onSnapshot(
    q,
    (snap) => {
      const packs: ContextPack[] = snap.docs.map((d) => {
        const data = d.data();
        const content = String(data.content || '');
        return {
          id: d.id,
          title: String(data.title || 'Untitled Pack'),
          category: (data.category as ContextPackCategory) || 'manifest',
          content,
          tokenEstimate: Number(data.tokenEstimate || 0),
          enabled: Boolean(data.enabled),
          pinned: Boolean(data.pinned),
          version: typeof data.version === 'number' ? data.version : 1,
          contentHash:
            typeof data.contentHash === 'string' && data.contentHash
              ? data.contentHash
              : computeContentChecksum(content),
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
        };
      });
      onData(packs);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e: any) {
        onError?.(e);
      }
    },
  );
}

export async function createContextPack(
  uid: string,
  input: {
    title: string;
    category: ContextPackCategory;
    content: string;
    enabled?: boolean;
    pinned?: boolean;
  },
): Promise<string> {
  const id = makeSafeDocId('pack');
  const path = `contextPacks/${id}`;
  const content = clampString(input.content, 40000);
  const title = clampString(input.title, 140) || 'Context Pack';
  const contentHash = computeContentChecksum(content);
  const tokenEstimate = estimateTokens(content);
  try {
    await setDoc(doc(db, 'contextPacks', id), {
      ownerId: uid,
      title,
      category: input.category,
      content,
      tokenEstimate,
      enabled: input.enabled ?? true,
      pinned: input.pinned ?? false,
      version: 1,
      contentHash,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleContextPackEnabled(
  packId: string,
  enabled: boolean,
): Promise<void> {
  const path = `contextPacks/${packId}`;
  try {
    await updateDoc(doc(db, 'contextPacks', packId), {
      enabled,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleContextPackPinned(
  packId: string,
  pinned: boolean,
): Promise<void> {
  const path = `contextPacks/${packId}`;
  try {
    await updateDoc(doc(db, 'contextPacks', packId), {
      pinned,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateContextPackContent(
  packId: string,
  input: { title: string; category: ContextPackCategory; content: string; enabled: boolean },
  previous?: ContextPack,
  uid?: string,
): Promise<void> {
  const path = `contextPacks/${packId}`;
  const content = clampString(input.content, 40000);
  const title = clampString(input.title, 140) || 'Context Pack';
  const nextHash = computeContentChecksum(content);
  const prevVersion = previous?.version ?? 1;
  const contentChanged = previous ? previous.content !== content || previous.title !== title : false;
  const nextVersion = Math.min(10000, contentChanged ? prevVersion + 1 : prevVersion);

  try {
    if (previous && contentChanged && uid) {
      const revId = makeSafeDocId(`rev_v${prevVersion}`);
      await setDoc(doc(db, 'contextPacks', packId, 'revisions', revId), {
        ownerId: uid,
        version: Math.max(1, Math.min(10000, prevVersion)),
        title: clampString(previous.title, 140) || 'Context Pack',
        category: previous.category,
        content: clampString(previous.content, 40000),
        contentHash: (previous.contentHash || computeContentChecksum(previous.content)).slice(0, 64),
        tokenEstimate: estimateTokens(previous.content),
        createdAt: serverTimestamp(),
      });
    }

    await updateDoc(doc(db, 'contextPacks', packId), {
      title,
      category: input.category,
      content,
      tokenEstimate: estimateTokens(content),
      enabled: input.enabled,
      version: nextVersion,
      contentHash: nextHash,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function listContextPackRevisions(
  uid: string,
  packId: string,
): Promise<ContextPackRevision[]> {
  const path = `contextPacks/${packId}/revisions`;
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      limit(25),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          version: Number(data.version || 1),
          title: String(data.title || 'Revision'),
          category: (data.category as ContextPackCategory) || 'manifest',
          content: String(data.content || ''),
          contentHash: String(data.contentHash || ''),
          tokenEstimate: Number(data.tokenEstimate || 0),
          createdAt: toIsoString(data.createdAt),
        };
      })
      .sort((a, b) => b.version - a.version)
      .slice(0, 10);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteContextPack(packId: string): Promise<void> {
  const path = `contextPacks/${packId}`;
  try {
    await deleteDoc(doc(db, 'contextPacks', packId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// -------------------- Query Snapshots (querySnapshots) --------------------

export function subscribeQuerySnapshots(
  uid: string,
  onData: (snapshots: QuerySnapshot[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const path = 'querySnapshots';
  const q = query(
    collection(db, path),
    where('ownerId', '==', uid),
    orderBy('createdAt', 'desc'),
    limit(40),
  );
  return onSnapshot(
    q,
    (snap) => {
      const items: QuerySnapshot[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          timestamp: toIsoString(data.createdAt),
          title: String(data.title || ''),
          input: {
            query_type: data.queryType,
            target_modules: Array.isArray(data.targetModules) ? data.targetModules : [],
            prompt: String(data.prompt || ''),
          },
          output: {
            context_status: data.contextStatus,
            target_modules: Array.isArray(data.targetModules) ? data.targetModules : [],
            architectural_impact: String(data.architecturalImpact || ''),
            dependency_conflicts: Array.isArray(data.dependencyConflicts) ? data.dependencyConflicts : [],
            recommended_actions: Array.isArray(data.recommendedActions) ? data.recommendedActions : [],
            execution_meta: {
              engine: String(data.engine || 'gemini-3.5-flash-lite'),
              latency_ms: Number(data.latencyMs || 0),
              cached_tokens_referenced: 2148500,
              memory_conserved_mb: 2450,
              timestamp: toIsoString(data.createdAt),
              interaction_id: String(data.interactionId || ''),
            },
          },
        };
      });
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e: any) {
        onError?.(e);
      }
    },
  );
}

export async function saveQuerySnapshot(
  uid: string,
  snapshot: QuerySnapshot,
): Promise<string> {
  const id = makeSafeDocId('snap');
  const path = `querySnapshots/${id}`;
  const targetModules = (snapshot.input.target_modules || [])
    .filter((m) => typeof m === 'string' && m.trim().length > 0)
    .slice(0, 15);
  const dependencyConflicts = (snapshot.output.dependency_conflicts || [])
    .filter((c) => typeof c === 'string')
    .map((c) => c.slice(0, 800))
    .slice(0, 30);
  const recommendedActions = (snapshot.output.recommended_actions || [])
    .filter((a) => typeof a === 'string')
    .map((a) => a.slice(0, 800))
    .slice(0, 30);

  try {
    await setDoc(doc(db, 'querySnapshots', id), {
      ownerId: uid,
      title: clampString(snapshot.title || snapshot.input.prompt, 180) || 'Architectural Query',
      queryType: snapshot.input.query_type,
      targetModules,
      prompt: clampString(snapshot.input.prompt, 12000) || 'Query',
      contextStatus: snapshot.output.context_status || 'VALIDATED',
      architecturalImpact:
        clampString(snapshot.output.architectural_impact || 'Evaluated.', 16000) || 'Evaluated.',
      dependencyConflicts,
      recommendedActions,
      engine: clampString(snapshot.output.execution_meta?.engine || 'gemini-3.5-flash-lite', 80),
      latencyMs: Math.max(0, Math.min(600000, Math.round(snapshot.output.execution_meta?.latency_ms || 0))),
      interactionId: clampString(snapshot.output.execution_meta?.interaction_id || '', 256),
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteQuerySnapshot(snapshotId: string): Promise<void> {
  const path = `querySnapshots/${snapshotId}`;
  try {
    await deleteDoc(doc(db, 'querySnapshots', snapshotId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function clearUserSnapshots(uid: string): Promise<void> {
  const path = 'querySnapshots';
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(50));
    const snap = await getDocs(q);
    await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// -------------------- Execution Plans (executionPlans) --------------------

export function subscribeExecutionPlans(
  uid: string,
  onData: (plans: ExecutionPlan[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const path = 'executionPlans';
  const q = query(
    collection(db, path),
    where('ownerId', '==', uid),
    orderBy('updatedAt', 'desc'),
    limit(20),
  );
  return onSnapshot(
    q,
    (snap) => {
      const plans: ExecutionPlan[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          title: String(data.title || 'Execution Plan'),
          sourceSnapshotId: String(data.sourceSnapshotId || ''),
          status: (data.status as ExecutionPlanStatus) || 'ACTIVE',
          targetModules: Array.isArray(data.targetModules) ? data.targetModules : [],
          steps: Array.isArray(data.steps) ? (data.steps as ExecutionStep[]) : [],
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
        };
      });
      onData(plans);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e: any) {
        onError?.(e);
      }
    },
  );
}

export async function createExecutionPlan(
  uid: string,
  plan: { title: string; sourceSnapshotId?: string; targetModules: string[]; steps: ExecutionStep[] },
): Promise<string> {
  const id = makeSafeDocId('plan');
  const path = `executionPlans/${id}`;
  try {
    await setDoc(doc(db, 'executionPlans', id), {
      ownerId: uid,
      title: clampString(plan.title, 180) || 'Architectural Transition Plan',
      sourceSnapshotId: clampString(plan.sourceSnapshotId || '', 128),
      status: 'ACTIVE',
      targetModules: (plan.targetModules || []).slice(0, 15),
      steps: (plan.steps || []).slice(0, 25),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateExecutionPlanSteps(
  planId: string,
  steps: ExecutionStep[],
  nextStatus?: ExecutionPlanStatus,
): Promise<void> {
  const path = `executionPlans/${planId}`;
  try {
    const payload: Record<string, any> = {
      steps: steps.slice(0, 25),
      updatedAt: serverTimestamp(),
    };
    if (nextStatus && nextStatus !== 'ACTIVE') {
      payload.status = nextStatus;
    }
    await updateDoc(doc(db, 'executionPlans', planId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteExecutionPlan(planId: string): Promise<void> {
  const path = `executionPlans/${planId}`;
  try {
    await deleteDoc(doc(db, 'executionPlans', planId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// -------------------- User Preferences (userPreferences) --------------------

export async function loadUserPreferences(
  uid: string,
): Promise<{ customSystemInstruction: string; defaultDepth: ReasoningDepth } | null> {
  const path = `userPreferences/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'userPreferences', uid));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      customSystemInstruction: String(data.customSystemInstruction || ''),
      defaultDepth: data.defaultDepth === 'deep' ? 'deep' : 'fast',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveUserPreferences(
  uid: string,
  prefs: { customSystemInstruction: string; defaultDepth: ReasoningDepth },
): Promise<void> {
  const path = `userPreferences/${uid}`;
  try {
    await setDoc(
      doc(db, 'userPreferences', uid),
      {
        ownerId: uid,
        customSystemInstruction: prefs.customSystemInstruction.slice(0, 20000),
        defaultDepth: prefs.defaultDepth === 'deep' ? 'deep' : 'fast',
        updatedAt: serverTimestamp(),
      },
      { merge: false },
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// -------------------- Automation Rules (automationRules) --------------------

export function subscribeAutomationRules(
  uid: string,
  onData: (rules: AutomationRule[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const path = 'automationRules';
  const q = query(
    collection(db, path),
    where('ownerId', '==', uid),
    orderBy('updatedAt', 'desc'),
    limit(40),
  );
  return onSnapshot(
    q,
    (snap) => {
      const rules: AutomationRule[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          name: String(data.name || 'Automation Playbook'),
          triggerType: (data.triggerType as AutomationTriggerType) || 'WEBHOOK',
          framework: (data.framework as AutomationFramework) || 'tasker',
          queryType: (data.queryType as QueryType) || 'IMPACT_ANALYSIS',
          targetModules: Array.isArray(data.targetModules) ? data.targetModules : [],
          prompt: String(data.prompt || ''),
          enabled: Boolean(data.enabled),
          lastRunAt: String(data.lastRunAt || ''),
          runCount: Number(data.runCount || 0),
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
        };
      });
      onData(rules);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e: any) {
        onError?.(e);
      }
    },
  );
}

export async function createAutomationRule(
  uid: string,
  input: {
    name: string;
    triggerType: AutomationTriggerType;
    framework: AutomationFramework;
    queryType: QueryType;
    targetModules: string[];
    prompt: string;
    enabled?: boolean;
  },
): Promise<string> {
  const id = makeSafeDocId('rule');
  const path = `automationRules/${id}`;
  try {
    await setDoc(doc(db, 'automationRules', id), {
      ownerId: uid,
      name: clampString(input.name, 120) || 'Automation Playbook',
      triggerType: input.triggerType,
      framework: input.framework,
      queryType: input.queryType,
      targetModules: input.targetModules.slice(0, 15),
      prompt: clampString(input.prompt, 4000) || 'Check daemon health.',
      enabled: input.enabled ?? true,
      lastRunAt: '',
      runCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleAutomationRuleEnabled(
  ruleId: string,
  enabled: boolean,
): Promise<void> {
  const path = `automationRules/${ruleId}`;
  try {
    await updateDoc(doc(db, 'automationRules', ruleId), {
      enabled,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function recordAutomationRuleRun(
  ruleId: string,
  nextRunCount: number,
): Promise<void> {
  const path = `automationRules/${ruleId}`;
  try {
    await updateDoc(doc(db, 'automationRules', ruleId), {
      lastRunAt: new Date().toISOString().slice(0, 64),
      runCount: Math.max(0, Math.min(1000000, Math.floor(nextRunCount))),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAutomationRule(ruleId: string): Promise<void> {
  const path = `automationRules/${ruleId}`;
  try {
    await deleteDoc(doc(db, 'automationRules', ruleId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// -------------------- Multi-Device Fleet Registry --------------------

export function subscribeManagedDevices(
  uid: string,
  onData: (devices: ManagedDevice[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const path = 'managedDevices';
  const q = query(
    collection(db, path),
    where('ownerId', '==', uid),
    limit(40),
  );
  return onSnapshot(
    q,
    (snap) => {
      const devices: ManagedDevice[] = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            deviceId: String(data.deviceId || d.id),
            nickname: String(data.nickname || 'Unnamed Device'),
            manufacturer: String(data.manufacturer || 'Generic'),
            model: String(data.model || 'Android Device'),
            formFactor: (data.formFactor as ManagedDevice['formFactor']) || 'unknown',
            osLabel: String(data.osLabel || ''),
            abi: String(data.abi || ''),
            soc: String(data.soc || ''),
            sqliteMmapMb: Number(data.sqliteMmapMb || 256),
            workerThreads: Number(data.workerThreads || 2),
            isDeXMode: Boolean(data.isDeXMode),
            enabled: Boolean(data.enabled),
            lastSeenAt: String(data.lastSeenAt || ''),
            createdAt: toIsoString(data.createdAt),
            updatedAt: toIsoString(data.updatedAt),
          };
        })
        .sort((a, b) => (b.lastSeenAt || b.updatedAt).localeCompare(a.lastSeenAt || a.updatedAt));
      onData(devices);
    },
    (error) => {
      if (onError) onError(error);
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch {}
    },
  );
}

export async function upsertManagedDevice(
  uid: string,
  input: Omit<ManagedDevice, 'id' | 'createdAt' | 'updatedAt'>,
  existingDocId?: string,
): Promise<string> {
  const safeDeviceId = input.deviceId.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 64) || makeSafeDocId('dev');
  const docId = existingDocId || safeDeviceId;
  const path = `managedDevices/${docId}`;
  const cleanPayload = {
    ownerId: uid,
    deviceId: safeDeviceId,
    nickname: clampString(input.nickname, 80) || 'Device',
    manufacturer: clampString(input.manufacturer, 48),
    model: clampString(input.model, 80) || 'Android Device',
    formFactor: input.formFactor,
    osLabel: clampString(input.osLabel, 48),
    abi: clampString(input.abi, 32),
    soc: clampString(input.soc, 64),
    sqliteMmapMb: Math.max(16, Math.min(4096, Math.round(input.sqliteMmapMb || 256))),
    workerThreads: Math.max(1, Math.min(32, Math.round(input.workerThreads || 2))),
    isDeXMode: Boolean(input.isDeXMode),
    enabled: Boolean(input.enabled),
    lastSeenAt: clampString(input.lastSeenAt || new Date().toISOString(), 64),
  };

  try {
    if (existingDocId) {
      await updateDoc(doc(db, 'managedDevices', docId), {
        nickname: cleanPayload.nickname,
        osLabel: cleanPayload.osLabel,
        abi: cleanPayload.abi,
        soc: cleanPayload.soc,
        sqliteMmapMb: cleanPayload.sqliteMmapMb,
        workerThreads: cleanPayload.workerThreads,
        isDeXMode: cleanPayload.isDeXMode,
        enabled: cleanPayload.enabled,
        lastSeenAt: cleanPayload.lastSeenAt,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'managedDevices', docId), {
        ...cleanPayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return docId;
  } catch (error) {
    handleFirestoreError(error, existingDocId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function renameManagedDevice(docId: string, nickname: string): Promise<void> {
  const path = `managedDevices/${docId}`;
  try {
    await updateDoc(doc(db, 'managedDevices', docId), {
      nickname: clampString(nickname, 80) || 'Device',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteManagedDevice(docId: string): Promise<void> {
  const path = `managedDevices/${docId}`;
  try {
    await deleteDoc(doc(db, 'managedDevices', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// -------------------- Telemetry Threshold Alert Rules --------------------

export function subscribeTelemetryAlerts(
  uid: string,
  onData: (alerts: TelemetryAlertRule[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const path = 'telemetryAlerts';
  const q = query(
    collection(db, path),
    where('ownerId', '==', uid),
    limit(50),
  );
  return onSnapshot(
    q,
    (snap) => {
      const alerts: TelemetryAlertRule[] = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            name: String(data.name || 'Alert Rule'),
            metric: (data.metric as TelemetryAlertMetric) || 'temp_gt',
            threshold: Number(data.threshold || 0),
            actionMode: (data.actionMode as TelemetryAlertActionMode) || 'notify',
            targetDeviceId: String(data.targetDeviceId || ''),
            enabled: Boolean(data.enabled),
            triggerCount: Number(data.triggerCount || 0),
            lastTriggeredAt: String(data.lastTriggeredAt || ''),
            cooldownSec: typeof data.cooldownSec === 'number' ? data.cooldownSec : 300,
            notifyWebhookUrl: String(data.notifyWebhookUrl || ''),
            snoozedUntil: String(data.snoozedUntil || ''),
            createdAt: toIsoString(data.createdAt),
            updatedAt: toIsoString(data.updatedAt),
          };
        })
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      onData(alerts);
    },
    (error) => {
      if (onError) onError(error);
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch {}
    },
  );
}

export async function createTelemetryAlert(
  uid: string,
  input: {
    name: string;
    metric: TelemetryAlertMetric;
    threshold: number;
    actionMode: TelemetryAlertActionMode;
    targetDeviceId?: string;
    enabled?: boolean;
    cooldownSec?: number;
    notifyWebhookUrl?: string;
  },
): Promise<string> {
  const id = makeSafeDocId('alert');
  const path = `telemetryAlerts/${id}`;
  try {
    await setDoc(doc(db, 'telemetryAlerts', id), {
      ownerId: uid,
      name: clampString(input.name, 100) || 'Threshold Alert',
      metric: input.metric,
      threshold: Math.max(0, Math.min(10000000, Number(input.threshold || 0))),
      actionMode: input.actionMode,
      targetDeviceId: clampString(input.targetDeviceId || '', 64),
      enabled: input.enabled ?? true,
      triggerCount: 0,
      lastTriggeredAt: '',
      cooldownSec: Math.max(0, Math.min(86400, Math.round(input.cooldownSec ?? 300))),
      notifyWebhookUrl: clampString(input.notifyWebhookUrl || '', 320),
      snoozedUntil: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function snoozeTelemetryAlert(alertId: string, snoozedUntilIso: string): Promise<void> {
  const path = `telemetryAlerts/${alertId}`;
  try {
    await updateDoc(doc(db, 'telemetryAlerts', alertId), {
      snoozedUntil: clampString(snoozedUntilIso, 64),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleTelemetryAlertEnabled(
  alertId: string,
  enabled: boolean,
): Promise<void> {
  const path = `telemetryAlerts/${alertId}`;
  try {
    await updateDoc(doc(db, 'telemetryAlerts', alertId), {
      enabled,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTelemetryAlert(alertId: string): Promise<void> {
  const path = `telemetryAlerts/${alertId}`;
  try {
    await deleteDoc(doc(db, 'telemetryAlerts', alertId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// -------------------- Golden Architectural Eval Cases --------------------

export function subscribeEvalCases(
  uid: string,
  onData: (cases: EvalCase[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const path = 'evalCases';
  const q = query(collection(db, path), where('ownerId', '==', uid), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const items: EvalCase[] = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            title: String(data.title || 'Eval Case'),
            queryType: (data.queryType as QueryType) || 'IMPACT_ANALYSIS',
            targetModules: Array.isArray(data.targetModules) ? data.targetModules : [],
            prompt: String(data.prompt || ''),
            mustInclude: Array.isArray(data.mustInclude) ? data.mustInclude : [],
            mustNotInclude: Array.isArray(data.mustNotInclude) ? data.mustNotInclude : [],
            lastStatus: (data.lastStatus as EvalStatus) || 'UNTESTED',
            lastLatencyMs: Number(data.lastLatencyMs || 0),
            lastRunAt: String(data.lastRunAt || ''),
            createdAt: toIsoString(data.createdAt),
            updatedAt: toIsoString(data.updatedAt),
          };
        })
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      onData(items);
    },
    (error) => {
      if (onError) onError(error);
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch {}
    },
  );
}

export async function createEvalCase(
  uid: string,
  input: {
    title: string;
    queryType: QueryType;
    targetModules: string[];
    prompt: string;
    mustInclude: string[];
    mustNotInclude: string[];
  },
): Promise<string> {
  const id = makeSafeDocId('eval');
  const path = `evalCases/${id}`;
  try {
    await setDoc(doc(db, 'evalCases', id), {
      ownerId: uid,
      title: clampString(input.title, 140) || 'Eval Case',
      queryType: input.queryType,
      targetModules: input.targetModules.slice(0, 15).map((m) => clampString(m, 64)),
      prompt: clampString(input.prompt, 4000) || 'Evaluate system invariants.',
      mustInclude: input.mustInclude.slice(0, 20).map((s) => clampString(s, 80)).filter(Boolean),
      mustNotInclude: input.mustNotInclude.slice(0, 20).map((s) => clampString(s, 80)).filter(Boolean),
      lastStatus: 'UNTESTED',
      lastLatencyMs: 0,
      lastRunAt: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function recordEvalCaseResult(
  caseId: string,
  status: 'PASS' | 'FAIL',
  latencyMs: number,
): Promise<void> {
  const path = `evalCases/${caseId}`;
  try {
    await updateDoc(doc(db, 'evalCases', caseId), {
      lastStatus: status,
      lastLatencyMs: Math.max(0, Math.min(600000, Math.round(latencyMs))),
      lastRunAt: new Date().toISOString().slice(0, 64),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteEvalCase(caseId: string): Promise<void> {
  const path = `evalCases/${caseId}`;
  try {
    await deleteDoc(doc(db, 'evalCases', caseId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
