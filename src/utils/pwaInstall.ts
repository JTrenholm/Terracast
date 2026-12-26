/**
 * Pre-mount PWA installability capture & environment detection.
 * Imported at the very top of `src/main.tsx` so `beforeinstallprompt` is never missed
 * before React mounts.
 */

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export type BrowserPlatform =
  | 'android_chrome'
  | 'samsung_internet'
  | 'ios_safari'
  | 'desktop_chromium'
  | 'other';

export interface StandaloneEnvLike {
  matchMedia?: (query: string) => { matches: boolean };
  navigatorStandalone?: boolean;
  referrer?: string;
}

export interface DevFrameEnvLike {
  isIframe: boolean;
  hostname: string;
  search: string;
}

export interface PwaInstallSnapshot {
  deferredPrompt: BeforeInstallPromptEvent | null;
  isStandalone: boolean;
  isDevFrame: boolean;
  isInstalled: boolean;
  platform: BrowserPlatform;
}

export function isRunningStandalone(env?: StandaloneEnvLike): boolean {
  if (env) {
    const matchesStandalone = env.matchMedia?.('(display-mode: standalone)').matches ?? false;
    const matchesFullscreen = env.matchMedia?.('(display-mode: fullscreen)').matches ?? false;
    const iosStandalone = env.navigatorStandalone === true;
    const androidReferrer = (env.referrer ?? '').includes('android-app://');
    return matchesStandalone || matchesFullscreen || iosStandalone || androidReferrer;
  }

  if (typeof window === 'undefined') return false;
  const matchesStandalone = window.matchMedia?.('(display-mode: standalone)').matches ?? false;
  const matchesFullscreen = window.matchMedia?.('(display-mode: fullscreen)').matches ?? false;
  const iosStandalone =
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
  const androidReferrer =
    typeof document !== 'undefined' && document.referrer.includes('android-app://');

  return matchesStandalone || matchesFullscreen || iosStandalone || androidReferrer;
}

export function isDevOrPreviewFrame(env?: DevFrameEnvLike): boolean {
  if (env) {
    const devParam = new URLSearchParams(env.search).get('dev') === '1';
    return (
      env.isIframe ||
      env.hostname === 'localhost' ||
      env.hostname === '127.0.0.1' ||
      devParam
    );
  }

  if (typeof window === 'undefined') return true;
  let isIframe = false;
  try {
    isIframe = window.self !== window.top;
  } catch {
    // Cross-origin frame access throws SecurityError -> definitely inside an iframe
    isIframe = true;
  }
  const hostname = window.location.hostname;
  const devParam = new URLSearchParams(window.location.search).get('dev') === '1';
  return isIframe || hostname === 'localhost' || hostname === '127.0.0.1' || devParam;
}

export function detectBrowserPlatform(userAgentOverride?: string): BrowserPlatform {
  const ua = (
    userAgentOverride ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '')
  ).toLowerCase();

  if (!ua) return 'other';

  // Samsung Internet explicitly identifies as SamsungBrowser
  if (ua.includes('samsungbrowser')) {
    return 'samsung_internet';
  }

  // iOS Safari (iPhone, iPad, iPod — WebKit without CriOS/FxiOS or standard Safari)
  const isIos = /iphone|ipad|ipod/.test(ua) || (ua.includes('macintosh') && ua.includes('mobile'));
  if (isIos) {
    return 'ios_safari';
  }

  // Android Chromium browsers (Chrome / Edge / Brave / Arc on Android)
  if (ua.includes('android')) {
    if (ua.includes('chrome') || ua.includes('edga') || ua.includes('chromium')) {
      return 'android_chrome';
    }
    return 'other';
  }

  // Desktop Chromium (Chrome / Edge / Chromium / Brave / Opera on Windows, macOS, Linux)
  if (
    (ua.includes('chrome') || ua.includes('edg/') || ua.includes('chromium')) &&
    !ua.includes('mobile')
  ) {
    return 'desktop_chromium';
  }

  return 'other';
}

/**
 * Detects iOS in-app browsers (Instagram, Facebook, Snapchat, TikTok, etc.)
 * and non-Safari iOS browsers/WebViews where "Add to Home Screen" is unavailable
 * until the page is opened in Safari.
 */
export function isIosInAppBrowser(userAgentOverride?: string): boolean {
  const ua = (
    userAgentOverride ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '')
  ).toLowerCase();
  if (!ua) return false;

  const isIos =
    /iphone|ipad|ipod/.test(ua) || (ua.includes('macintosh') && ua.includes('mobile'));
  if (!isIos) return false;

  const knownInAppOrNonSafari =
    /instagram|fban|fbav|fb_iab|fbios|messenger|snapchat|tiktok|bytedancewebview|musical_ly|line\/|micromessenger|linkedinapp|twitter|gsa\/|whatsapp|reddit|pinterest|crios|fxios|edgios|opios/.test(
      ua
    );
  if (knownInAppOrNonSafari) return true;

  // Generic iOS WKWebView: AppleWebKit on iOS without Safari/Version tokens (and not standalone)
  const standalone = !userAgentOverride && isRunningStandalone();
  const isRealSafari = ua.includes('safari') && ua.includes('version/');
  return !standalone && !isRealSafari;
}

export function shouldEnforceInstallGate(
  standalone: boolean = isRunningStandalone(),
  devOrPreview: boolean = isDevOrPreviewFrame()
): boolean {
  return !standalone && !devOrPreview;
}

type Listener = (snapshot: PwaInstallSnapshot) => void;

const listeners = new Set<Listener>();
let deferredPromptRef: BeforeInstallPromptEvent | null = null;
let installedEventFired = false;
let initialized = false;

export function getPwaInstallSnapshot(): PwaInstallSnapshot {
  const standalone = isRunningStandalone();
  return {
    deferredPrompt: deferredPromptRef,
    isStandalone: standalone,
    isDevFrame: isDevOrPreviewFrame(),
    isInstalled: standalone || installedEventFired,
    platform: detectBrowserPlatform(),
  };
}

function emit(): void {
  const snap = getPwaInstallSnapshot();
  for (const listener of listeners) {
    listener(snap);
  }
}

export function initPwaInstallCapture(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  window.addEventListener('beforeinstallprompt', (event: Event) => {
    event.preventDefault();
    deferredPromptRef = event as BeforeInstallPromptEvent;
    emit();
  });

  window.addEventListener('appinstalled', () => {
    installedEventFired = true;
    deferredPromptRef = null;
    emit();
  });

  // React to display-mode transitions (e.g. browser switches into standalone window)
  try {
    const mq = window.matchMedia('(display-mode: standalone)');
    const handleChange = () => emit();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', handleChange);
    }
  } catch {
    // Ignore unsupported matchMedia listeners
  }
}

export function subscribePwaInstall(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export async function triggerNativePwaInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  if (!deferredPromptRef) return 'unavailable';
  const promptEvent = deferredPromptRef;
  try {
    await promptEvent.prompt();
    const { outcome } = await promptEvent.userChoice;
    if (outcome === 'accepted') {
      installedEventFired = true;
      deferredPromptRef = null;
      emit();
      return 'accepted';
    }
    return 'dismissed';
  } catch {
    return 'unavailable';
  }
}

// Immediately capture events as soon as this module is evaluated (imported at top of src/main.tsx)
initPwaInstallCapture();
