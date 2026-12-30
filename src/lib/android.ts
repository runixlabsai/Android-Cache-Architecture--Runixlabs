import { useEffect, useState } from 'react';
import { QueryType } from '../types.ts';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isAndroid, setIsAndroid] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));
    setIsAndroid(/android/.test(ua));

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    isAndroid,
    install,
  };
}

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}

export function triggerHaptic(pattern: number | number[] = 12) {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Haptics not supported or blocked
  }
}

export function buildDeepLinkUrl(params: {
  workspace?: 'console' | 'topology' | 'audit' | 'deploy';
  tab?: string;
  query_type?: QueryType;
  modules?: string[];
  prompt?: string;
  autoRun?: boolean;
}): string {
  const base =
    typeof window !== 'undefined' ? window.location.origin : 'https://your-mimir-host';
  const sp = new URLSearchParams();
  if (params.workspace) sp.set('workspace', params.workspace);
  if (params.tab) sp.set('tab', params.tab);
  if (params.query_type) sp.set('query_type', params.query_type);
  if (params.modules && params.modules.length > 0) sp.set('modules', params.modules.join(','));
  if (params.prompt) sp.set('prompt', params.prompt);
  if (params.autoRun) sp.set('autorun', '1');
  const qs = sp.toString();
  return qs ? `${base}/?${qs}` : base;
}

export function buildAdbIntentCommand(url: string): string {
  const escaped = url.replace(/'/g, "'\\''");
  return `adb shell am start -a android.intent.action.VIEW -d '${escaped}'`;
}

export async function safeCopyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      triggerHaptic(10);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    if (ok) triggerHaptic(10);
    return ok;
  } catch {
    return false;
  }
}

export function detectSharedContentKind(text: string): 'script' | 'sql' | 'query' {
  const trimmed = text.trim();
  if (
    trimmed.startsWith('#!') ||
    /\b(mkdir|chmod|sqlite3|termux-wake-lock|sv restart|export |trap )\b/.test(trimmed)
  ) {
    return 'script';
  }
  if (/\b(CREATE TABLE|PRAGMA|SELECT |INSERT INTO|ALTER TABLE)\b/i.test(trimmed)) {
    return 'sql';
  }
  return 'query';
}
