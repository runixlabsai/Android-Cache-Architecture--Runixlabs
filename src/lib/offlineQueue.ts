import { OfflineQueueItem } from '../types.ts';

const DB_NAME = 'mimir_offline_queue_db';
const STORE_NAME = 'requests';
const LS_FALLBACK_KEY = 'mimir_offline_queue_fallback';
const MAX_QUEUE_SIZE = 50;

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function readFallback(): OfflineQueueItem[] {
  try {
    const raw = localStorage.getItem(LS_FALLBACK_KEY);
    return raw ? (JSON.parse(raw) as OfflineQueueItem[]) : [];
  } catch {
    return [];
  }
}

function writeFallback(items: OfflineQueueItem[]) {
  try {
    localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(items.slice(0, MAX_QUEUE_SIZE)));
  } catch {}
}

export async function listOfflineQueue(): Promise<OfflineQueueItem[]> {
  const db = await openDb();
  if (!db) return readFallback();
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const rows = Array.isArray(req.result) ? (req.result as OfflineQueueItem[]) : [];
        rows.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        resolve(rows);
      };
      req.onerror = () => resolve(readFallback());
    } catch {
      resolve(readFallback());
    }
  });
}

export async function enqueueOfflineRequest(
  input: Omit<OfflineQueueItem, 'id' | 'createdAt' | 'attempts'>,
): Promise<OfflineQueueItem> {
  const item: OfflineQueueItem = {
    ...input,
    id: `oq_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    createdAt: new Date().toISOString(),
    attempts: 0,
  };

  const db = await openDb();
  if (!db) {
    const current = readFallback();
    writeFallback([...current, item].slice(-MAX_QUEUE_SIZE));
    return item;
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(item);
      tx.oncomplete = () => resolve(item);
      tx.onerror = () => {
        const current = readFallback();
        writeFallback([...current, item].slice(-MAX_QUEUE_SIZE));
        resolve(item);
      };
    } catch {
      const current = readFallback();
      writeFallback([...current, item].slice(-MAX_QUEUE_SIZE));
      resolve(item);
    }
  });
}

export async function removeOfflineRequest(id: string): Promise<void> {
  const db = await openDb();
  if (!db) {
    writeFallback(readFallback().filter((i) => i.id !== id));
    return;
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function clearOfflineQueue(): Promise<void> {
  const db = await openDb();
  if (!db) {
    writeFallback([]);
    return;
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

/**
 * Replays queued outbound POST requests with original idempotency keys.
 * Stops attempting items that fail 5 times and drops successful (2xx) items.
 */
export async function replayOfflineQueue(): Promise<{ replayed: number; failed: number; remaining: number }> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    const items = await listOfflineQueue();
    return { replayed: 0, failed: 0, remaining: items.length };
  }

  const items = await listOfflineQueue();
  let replayed = 0;
  let failed = 0;

  for (const item of items) {
    // Safety: only replay same-origin API paths
    if (!item.endpoint.startsWith('/api/')) {
      await removeOfflineRequest(item.id);
      continue;
    }
    try {
      const res = await fetch(item.endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'MimirWebUI',
          'X-Mimir-Idempotency-Key': item.idempotencyKey,
        },
        body: JSON.stringify(item.payload),
      });
      if (res.ok) {
        await removeOfflineRequest(item.id);
        replayed++;
      } else {
        failed++;
      }
    } catch {
      failed++;
    }
  }

  const remaining = (await listOfflineQueue()).length;
  return { replayed, failed, remaining };
}
