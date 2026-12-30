import React, { useState, useEffect, useCallback } from 'react';
import { Download, WifiOff, X, RefreshCw, Trash2 } from 'lucide-react';
import { triggerHaptic, useOnlineStatus, usePWAInstall } from '../lib/android.ts';
import {
  clearOfflineQueue,
  listOfflineQueue,
  replayOfflineQueue,
} from '../lib/offlineQueue.ts';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => {
          triggerHaptic(15);
          install();
        }}
        className="min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-lg bg-[#001f0a] border border-[#00ff66]/50 text-[#00ff66] hover:bg-[#00ff66] hover:text-black inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        title="Install Mímir as an Android or Desktop app"
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span className="hidden sm:inline">Install App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="min-h-[38px] px-2.5 py-1.5 text-xs font-medium rounded-lg bg-[#001507] border border-[#0d3815] text-[#86efac] hover:text-white inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden sm:inline">Install</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              className="w-full max-w-sm rounded-2xl bg-[#040d06] border border-[#00ff66]/35 p-5 shadow-2xl space-y-3"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white">Install on iPhone or iPad</h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#86efac] hover:text-white cursor-pointer"
                  aria-label="Close install guide"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-[#d1fae5] leading-relaxed">
                1. Tap the <strong>Share</strong> button in Safari.
                <br />
                2. Scroll down and tap <strong>Add to Home Screen</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full min-h-[44px] rounded-xl bg-[#00ff66] text-black text-xs font-semibold cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineBanner: React.FC = () => {
  const isOnline = useOnlineStatus();
  const [queueCount, setQueueCount] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  const refreshQueueCount = useCallback(async () => {
    const items = await listOfflineQueue();
    setQueueCount(items.length);
  }, []);

  const handleSyncNow = useCallback(async () => {
    if (syncing) return;
    setSyncing(true);
    try {
      const result = await replayOfflineQueue();
      setQueueCount(result.remaining);
      if (result.replayed > 0) {
        setSyncNotice(`Synced ${result.replayed} queued request${result.replayed === 1 ? '' : 's'}.`);
        setTimeout(() => setSyncNotice(null), 3500);
      } else if (result.failed > 0) {
        setSyncNotice(`${result.failed} queued request${result.failed === 1 ? '' : 's'} still waiting.`);
        setTimeout(() => setSyncNotice(null), 3500);
      }
    } finally {
      setSyncing(false);
    }
  }, [syncing]);

  const handleClearQueue = useCallback(async () => {
    await clearOfflineQueue();
    setQueueCount(0);
    setSyncNotice('Offline queue cleared.');
    setTimeout(() => setSyncNotice(null), 2500);
  }, []);

  useEffect(() => {
    refreshQueueCount();
    const interval = setInterval(refreshQueueCount, 6000);
    const onOnline = () => {
      handleSyncNow();
    };
    window.addEventListener('online', onOnline);
    return () => {
      clearInterval(interval);
      window.removeEventListener('online', onOnline);
    };
  }, [refreshQueueCount, handleSyncNow]);

  if (isOnline && queueCount === 0 && !syncNotice) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed bottom-20 md:bottom-4 left-4 right-4 md:right-auto z-50 flex flex-wrap items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs font-medium shadow-xl ${
        !isOnline
          ? 'bg-[#261a00] border-[#fbbf24]/70 text-[#fef08a]'
          : 'bg-[#001a09] border-[#00ff66]/55 text-[#d1fae5]'
      }`}
    >
      {!isOnline && <WifiOff className="w-4 h-4 text-[#fbbf24] shrink-0" />}
      <span>
        {syncNotice
          ? syncNotice
          : !isOnline
            ? `Offline mode${queueCount > 0 ? ` — ${queueCount} queued for sync` : ' — cached shell and local data remain available'}.`
            : `${queueCount} queued offline request${queueCount === 1 ? '' : 's'} ready to sync.`}
      </span>
      {queueCount > 0 && (
        <div className="flex items-center gap-1.5 ml-auto">
          {isOnline && (
            <button
              type="button"
              disabled={syncing}
              onClick={handleSyncNow}
              className="min-h-[30px] px-2.5 rounded-md bg-[#00ff66] text-black font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3 h-3 ${syncing ? 'animate-spin' : ''}`} />
              {syncing ? 'Syncing...' : 'Sync Now'}
            </button>
          )}
          <button
            type="button"
            onClick={handleClearQueue}
            className="min-h-[30px] px-2 rounded-md border border-current/30 opacity-85 hover:opacity-100 inline-flex items-center gap-1 cursor-pointer"
            title="Clear queued offline requests"
          >
            <Trash2 className="w-3 h-3" />
            Clear
          </button>
        </div>
      )}
    </div>
  );
};
