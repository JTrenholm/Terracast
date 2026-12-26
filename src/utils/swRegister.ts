/**
 * Safe relative-path Service Worker registration (`./sw.js`) for GitHub Pages subpath
 * compatibility and silent resilience inside sandboxed preview iframes.
 */

let cachedRegistration: ServiceWorkerRegistration | null = null;
let reloading = false;
let controllerListenerAttached = false;
let visibilityListenerAttached = false;

export function getActiveSwRegistration(): ServiceWorkerRegistration | null {
  return cachedRegistration;
}

export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }

  if (!import.meta.env.PROD) {
    try {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations.map((reg) => reg.unregister()));
      cachedRegistration = null;
    } catch {
      // Ignore unregister errors in restricted preview frames
    }
    return null;
  }

  try {
    if (!controllerListenerAttached) {
      controllerListenerAttached = true;
      navigator.serviceWorker.addEventListener(
        'controllerchange',
        () => {
          if (reloading) return;
          reloading = true;
          window.location.reload();
        },
        { once: true }
      );
    }

    const registration = await navigator.serviceWorker.register('./sw.js', { scope: './' });
    cachedRegistration = registration;

    // Immediately check for a newer service worker build on launch
    void registration.update().catch(() => undefined);

    // Re-check whenever the installed PWA / tab returns to the foreground
    if (!visibilityListenerAttached) {
      visibilityListenerAttached = true;
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && cachedRegistration) {
          void cachedRegistration.update().catch(() => undefined);
        }
      });
    }

    // Optionally register periodic background sync if supported (never throws if unavailable)
    const periodicSync = (
      registration as ServiceWorkerRegistration & {
        periodicSync?: { register: (tag: string, opts: { minInterval: number }) => Promise<void> };
      }
    ).periodicSync;

    if (periodicSync && typeof periodicSync.register === 'function') {
      try {
        await periodicSync.register('terracast-wellness-check', {
          minInterval: 60 * 60 * 1000,
        });
      } catch {
        // Permission or browser policy may decline periodicSync silently
      }
    }

    return registration;
  } catch {
    // Sandboxed iframes or non-HTTPS origins may block service workers—fail silently
    return null;
  }
}

export function initServiceWorkerOnLoad(): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }
  if (!import.meta.env.PROD) {
    void registerServiceWorker();
    return;
  }
  if (document.readyState === 'complete') {
    void registerServiceWorker();
  } else {
    window.addEventListener(
      'load',
      () => {
        void registerServiceWorker();
      },
      { once: true }
    );
  }
}
