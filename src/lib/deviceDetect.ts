import { useCallback, useEffect, useState } from 'react';
import {
  DetectedDeviceProfile,
  DeviceFormFactor,
  DeviceRecommendedProfile,
  DeviceServerIdentity,
} from '../types.ts';

const KNOWN_MODEL_MAP: { pattern: RegExp; manufacturer: string; name: string; formFactor: DeviceFormFactor }[] = [
  { pattern: /SM-X710|SM-X716/i, manufacturer: 'Samsung', name: 'Galaxy Tab S9', formFactor: 'tablet' },
  { pattern: /SM-X810|SM-X816/i, manufacturer: 'Samsung', name: 'Galaxy Tab S9+', formFactor: 'tablet' },
  { pattern: /SM-X910|SM-X916/i, manufacturer: 'Samsung', name: 'Galaxy Tab S9 Ultra', formFactor: 'tablet' },
  { pattern: /SM-X820|SM-X826/i, manufacturer: 'Samsung', name: 'Galaxy Tab S10+', formFactor: 'tablet' },
  { pattern: /SM-X920|SM-X926/i, manufacturer: 'Samsung', name: 'Galaxy Tab S10 Ultra', formFactor: 'tablet' },
  { pattern: /SM-X700|SM-X706/i, manufacturer: 'Samsung', name: 'Galaxy Tab S8', formFactor: 'tablet' },
  { pattern: /SM-X800|SM-X806/i, manufacturer: 'Samsung', name: 'Galaxy Tab S8+', formFactor: 'tablet' },
  { pattern: /SM-X900|SM-X906/i, manufacturer: 'Samsung', name: 'Galaxy Tab S8 Ultra', formFactor: 'tablet' },
  { pattern: /SM-S938/i, manufacturer: 'Samsung', name: 'Galaxy S25 Ultra', formFactor: 'phone' },
  { pattern: /SM-S936/i, manufacturer: 'Samsung', name: 'Galaxy S25+', formFactor: 'phone' },
  { pattern: /SM-S931/i, manufacturer: 'Samsung', name: 'Galaxy S25', formFactor: 'phone' },
  { pattern: /SM-S928/i, manufacturer: 'Samsung', name: 'Galaxy S24 Ultra', formFactor: 'phone' },
  { pattern: /SM-S926/i, manufacturer: 'Samsung', name: 'Galaxy S24+', formFactor: 'phone' },
  { pattern: /SM-S921/i, manufacturer: 'Samsung', name: 'Galaxy S24', formFactor: 'phone' },
  { pattern: /SM-S918/i, manufacturer: 'Samsung', name: 'Galaxy S23 Ultra', formFactor: 'phone' },
  { pattern: /SM-S916/i, manufacturer: 'Samsung', name: 'Galaxy S23+', formFactor: 'phone' },
  { pattern: /SM-S911/i, manufacturer: 'Samsung', name: 'Galaxy S23', formFactor: 'phone' },
  { pattern: /SM-F9[3456]/i, manufacturer: 'Samsung', name: 'Galaxy Z Fold', formFactor: 'foldable' },
  { pattern: /SM-F7[2345]/i, manufacturer: 'Samsung', name: 'Galaxy Z Flip', formFactor: 'foldable' },
  { pattern: /Pixel\s*9\s*Pro\s*Fold/i, manufacturer: 'Google', name: 'Pixel 9 Pro Fold', formFactor: 'foldable' },
  { pattern: /Pixel\s*Tablet/i, manufacturer: 'Google', name: 'Pixel Tablet', formFactor: 'tablet' },
  { pattern: /Pixel\s*(\d+\s*(?:Pro|a|XL)*)/i, manufacturer: 'Google', name: 'Google Pixel', formFactor: 'phone' },
  { pattern: /CPH2\d+|NE22\d+|PJ[A-Z]\d+/i, manufacturer: 'OnePlus', name: 'OnePlus Device', formFactor: 'phone' },
];

function stableShortHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function getOrCreateDeviceId(seed: string): string {
  const key = 'mimir_local_device_id';
  try {
    const existing = localStorage.getItem(key);
    if (existing && /^dev_[a-f0-9]{8}$/.test(existing)) return existing;
    const created = `dev_${stableShortHash(seed)}`;
    localStorage.setItem(key, created);
    return created;
  } catch {
    return `dev_${stableShortHash(seed)}`;
  }
}

function detectBrowser(ua: string): string {
  if (/SamsungBrowser\/([\d.]+)/i.test(ua)) return `Samsung Internet ${RegExp.$1}`;
  if (/EdgA\/([\d.]+)|Edg\/([\d.]+)/i.test(ua)) return `Edge ${RegExp.$1 || RegExp.$2}`;
  if (/Firefox\/([\d.]+)/i.test(ua)) return `Firefox ${RegExp.$1}`;
  if (/Chrome\/([\d.]+)/i.test(ua)) return `Chrome ${RegExp.$1}`;
  if (/Version\/([\d.]+).*Safari/i.test(ua)) return `Safari ${RegExp.$1}`;
  return 'Web Client';
}

function matchKnownModel(rawModel: string, ua: string): {
  manufacturer: string;
  name: string;
  formFactor: DeviceFormFactor;
  matched: boolean;
} {
  const haystack = `${rawModel} ${ua}`;
  for (const entry of KNOWN_MODEL_MAP) {
    if (entry.pattern.test(haystack)) {
      return {
        manufacturer: entry.manufacturer,
        name: entry.name === 'Google Pixel' && /Pixel\s*([\w\s]+?)(?:Build|;|\))/i.test(haystack)
          ? `Pixel ${RegExp.$1.trim().slice(0, 24)}`
          : entry.name,
        formFactor: entry.formFactor,
        matched: true,
      };
    }
  }
  if (/SM-[A-Z]\d{3}/i.test(haystack)) {
    const code = (haystack.match(/SM-[A-Z]\d{3}[A-Z]?/i) || ['Samsung Galaxy'])[0].toUpperCase();
    return {
      manufacturer: 'Samsung',
      name: `Galaxy (${code})`,
      formFactor: /SM-X|SM-T/i.test(code) ? 'tablet' : /SM-F9/i.test(code) ? 'foldable' : 'phone',
      matched: true,
    };
  }
  return { manufacturer: 'Unknown', name: rawModel || '', formFactor: 'unknown', matched: false };
}

function buildRecommendedProfile(args: {
  formFactor: DeviceFormFactor;
  isAndroid: boolean;
  isDeXMode: boolean;
  memoryGb?: number;
  cpuCores?: number;
  batteryPct?: number;
  batteryCharging?: boolean;
}): DeviceRecommendedProfile {
  const mem = args.memoryGb ?? 0;
  const cores = args.cpuCores ?? 0;
  const lowBattery =
    args.batteryPct !== undefined && args.batteryPct < 20 && args.batteryCharging === false;

  if (!args.isAndroid) {
    return {
      tier: 'desktop-workstation',
      label: 'Workstation / Remote Console',
      sqliteMmapMb: 512,
      workerThreads: Math.max(2, Math.min(8, cores || 4)),
      wakelockPolicy: 'Not applicable (non-Android host)',
      recommendedDepth: 'deep',
      notes: 'Use this console for topology review, MCP hub orchestration, and heavy diffs.',
    };
  }

  if (args.formFactor === 'tablet' || args.formFactor === 'foldable' || args.isDeXMode) {
    return {
      tier: 'flagship-tablet',
      label: args.isDeXMode ? 'Android DeX Tablet Profile' : 'Android Tablet / Foldable Profile',
      sqliteMmapMb: mem >= 8 || mem === 0 ? 256 : 128,
      workerThreads: cores >= 8 ? 4 : 2,
      wakelockPolicy: lowBattery
        ? 'Throttle non-essential workers (<20% battery)'
        : 'Hold termux-wake-lock under runit supervision',
      recommendedDepth: lowBattery ? 'fast' : 'deep',
      notes: 'High-headroom UDS + SQLite WAL layout tuned for Snapdragon/ARM64 tablets and DeX.',
    };
  }

  if (mem >= 8 || cores >= 8) {
    return {
      tier: 'flagship-phone',
      label: 'Flagship Android Phone Profile',
      sqliteMmapMb: 256,
      workerThreads: 3,
      wakelockPolicy: lowBattery
        ? 'Defer background sync (<20% battery)'
        : 'Acquire termux-wake-lock during active IPC',
      recommendedDepth: lowBattery ? 'fast' : 'fast',
      notes: 'Balanced mmap and fast default reasoning depth to preserve battery thermals.',
    };
  }

  return {
    tier: 'midrange-android',
    label: 'Memory-Constrained Android Profile',
    sqliteMmapMb: 64,
    workerThreads: 2,
    wakelockPolicy: 'Periodic wake-lock only; avoid persistent background loops',
    recommendedDepth: 'fast',
    notes: 'Conservative SQLite mmap footprint to prevent Android Low Memory Killer eviction.',
  };
}

export async function detectDeviceProfile(): Promise<DetectedDeviceProfile> {
  const nav = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { type?: string; effectiveType?: string; saveData?: boolean };
    getBattery?: () => Promise<{ level: number; charging: boolean }>;
    userAgentData?: {
      mobile?: boolean;
      platform?: string;
      getHighEntropyValues?: (hints: string[]) => Promise<{
        model?: string;
        platform?: string;
        platformVersion?: string;
        architecture?: string;
        bitness?: string;
      }>;
    };
    standalone?: boolean;
  };

  const ua = nav.userAgent || '';
  const uaLower = ua.toLowerCase();
  let chModel = '';
  let chPlatform = nav.userAgentData?.platform || '';
  let chPlatformVersion = '';
  let chArch = '';
  let chBitness = '';
  let usedClientHints = false;

  try {
    if (nav.userAgentData?.getHighEntropyValues) {
      const high = await nav.userAgentData.getHighEntropyValues([
        'model',
        'platform',
        'platformVersion',
        'architecture',
        'bitness',
      ]);
      chModel = high.model?.trim() || '';
      chPlatform = high.platform?.trim() || chPlatform;
      chPlatformVersion = high.platformVersion?.trim() || '';
      chArch = high.architecture?.trim() || '';
      chBitness = high.bitness?.trim() || '';
      if (chModel || chArch || chPlatformVersion) usedClientHints = true;
    }
  } catch {
    // High-entropy client hints unavailable or denied
  }

  const isAndroid = /android/i.test(ua) || /android/i.test(chPlatform);
  const isIOS = /iphone|ipad|ipod/i.test(ua);
  const isSamsung = /samsung|SM-[A-Z]\d{3}/i.test(`${chModel} ${ua}`);
  const isStandalonePWA =
    window.matchMedia('(display-mode: standalone)').matches || nav.standalone === true;
  const isTouch = (nav.maxTouchPoints || 0) > 0;
  const hasFinePointer = window.matchMedia('(pointer: fine)').matches;
  const hasHover = window.matchMedia('(hover: hover)').matches;
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const screenWidth = window.screen?.width || viewportWidth;
  const screenHeight = window.screen?.height || viewportHeight;
  const dpr = window.devicePixelRatio || 1;
  const orientation: 'landscape' | 'portrait' =
    viewportWidth >= viewportHeight ? 'landscape' : 'portrait';

  // Extract raw model from UA string if Client Hints didn't provide one
  let uaModel = '';
  if (!chModel) {
    const androidMatch = ua.match(/Android\s+[\d.]+;\s*([^;)]+?)(?:\s+Build\/|[;)])/i);
    if (androidMatch?.[1] && !/^K$/i.test(androidMatch[1].trim())) {
      uaModel = androidMatch[1].trim();
    }
  }
  const rawModel = chModel || uaModel;
  const known = matchKnownModel(rawModel, ua);

  let formFactor: DeviceFormFactor = known.formFactor;
  if (formFactor === 'unknown') {
    if (isAndroid) {
      const minDim = Math.min(screenWidth, screenHeight);
      if (minDim >= 600) formFactor = 'tablet';
      else if (nav.userAgentData?.mobile === false && hasFinePointer) formFactor = 'tablet';
      else formFactor = 'phone';
    } else if (/ipad/i.test(ua)) {
      formFactor = 'tablet';
    } else if (isIOS) {
      formFactor = 'phone';
    } else {
      formFactor = 'desktop';
    }
  }

  // Detect Samsung DeX / Android Desktop Window mode
  const isDeXMode =
    (isAndroid && hasFinePointer && hasHover && Math.max(viewportWidth, screenWidth) >= 960) ||
    /samsung\s*dex/i.test(ua);

  // OS name & version
  let osName = 'Unknown OS';
  let osVersion = '';
  if (isAndroid) {
    osName = 'Android';
    osVersion = chPlatformVersion || (ua.match(/Android\s+([\d.]+)/i)?.[1] ?? '');
  } else if (isIOS) {
    osName = 'iOS';
    osVersion = (ua.match(/OS\s+([\d_]+)/i)?.[1] ?? '').replace(/_/g, '.');
  } else if (/windows/i.test(uaLower) || /windows/i.test(chPlatform)) {
    osName = 'Windows';
    osVersion = chPlatformVersion;
  } else if (/mac os x|macos/i.test(uaLower) || /mac/i.test(chPlatform)) {
    osName = 'macOS';
    osVersion = chPlatformVersion;
  } else if (/cros/i.test(uaLower)) {
    osName = 'ChromeOS';
  } else if (/linux/i.test(uaLower)) {
    osName = 'Linux';
  }

  const architecture = chArch
    ? `${chArch}${chBitness ? ` (${chBitness}-bit)` : ''}`
    : isAndroid
      ? 'arm64 (inferred)'
      : /arm64|aarch64/i.test(ua)
        ? 'arm64'
        : /x86_64|win64|wow64/i.test(ua)
          ? 'x86_64'
          : 'Unknown';

  // Battery Status API (supported in Android Chrome / Samsung Internet)
  let batteryPct: number | undefined;
  let batteryCharging: boolean | undefined;
  try {
    if (typeof nav.getBattery === 'function') {
      const bat = await nav.getBattery();
      batteryPct = Math.round(bat.level * 100);
      batteryCharging = Boolean(bat.charging);
    }
  } catch {
    // Battery API unavailable
  }

  const manufacturer =
    known.manufacturer !== 'Unknown'
      ? known.manufacturer
      : isSamsung
        ? 'Samsung'
        : isIOS
          ? 'Apple'
          : 'Generic';

  const displayName =
    known.matched && known.name
      ? `${manufacturer !== 'Unknown' && !known.name.startsWith(manufacturer) ? `${manufacturer} ` : ''}${known.name}`
      : rawModel
        ? rawModel
        : isAndroid
          ? formFactor === 'tablet'
            ? 'Android Tablet'
            : 'Android Device'
          : `${osName} ${formFactor === 'desktop' ? 'Workstation' : 'Client'}`;

  const cpuCores = typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : undefined;
  const memoryGb = typeof nav.deviceMemory === 'number' ? nav.deviceMemory : undefined;
  const timezone = (() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    } catch {
      return 'UTC';
    }
  })();

  const deviceId = getOrCreateDeviceId(
    `${osName}|${displayName}|${screenWidth}x${screenHeight}|${cpuCores ?? 0}|${timezone}`,
  );

  const recommended = buildRecommendedProfile({
    formFactor,
    isAndroid,
    isDeXMode,
    memoryGb,
    cpuCores,
    batteryPct,
    batteryCharging,
  });

  const confidence: 'high' | 'medium' | 'basic' =
    usedClientHints && (chModel || known.matched)
      ? 'high'
      : known.matched || rawModel
        ? 'medium'
        : 'basic';

  return {
    deviceId,
    displayName,
    manufacturer,
    model: rawModel || displayName,
    osName,
    osVersion,
    architecture,
    browser: detectBrowser(ua),
    formFactor,
    isAndroid,
    isSamsung,
    isDeXMode,
    isStandalonePWA,
    isTouch,
    cpuCores,
    memoryGb,
    screenWidth,
    screenHeight,
    viewportWidth,
    viewportHeight,
    dpr: Math.round(dpr * 100) / 100,
    orientation,
    connectionType: nav.connection?.type,
    effectiveType: nav.connection?.effectiveType,
    saveData: nav.connection?.saveData,
    batteryPct,
    batteryCharging,
    timezone,
    language: nav.language || 'en-US',
    detectionSource: usedClientHints ? 'client-hints' : 'user-agent',
    detectedAt: new Date().toISOString(),
    confidence,
    recommended,
  };
}

export function useDetectedDevice() {
  const [profile, setProfile] = useState<DetectedDeviceProfile | null>(null);
  const [serverIdentity, setServerIdentity] = useState<DeviceServerIdentity | null>(null);
  const [isDetecting, setIsDetecting] = useState(true);

  const refresh = useCallback(async () => {
    setIsDetecting(true);
    try {
      const [localProfile, serverData] = await Promise.all([
        detectDeviceProfile(),
        fetch('/api/device/identify')
          .then((r) => (r.ok ? (r.json() as Promise<DeviceServerIdentity>) : null))
          .catch(() => null),
      ]);
      setProfile(localProfile);
      setServerIdentity(serverData);
    } finally {
      setIsDetecting(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    let timer: ReturnType<typeof setTimeout> | null = null;
    const onResize = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        detectDeviceProfile().then(setProfile).catch(() => {});
      }, 250);
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, [refresh]);

  return { profile, serverIdentity, isDetecting, refresh };
}
