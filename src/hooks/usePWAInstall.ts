import { useCallback, useEffect, useState } from 'react';
import {
  getPwaInstallSnapshot,
  subscribePwaInstall,
  triggerNativePwaInstall,
  type PwaInstallSnapshot,
} from '../utils/pwaInstall';

export function usePWAInstall() {
  const [snapshot, setSnapshot] = useState<PwaInstallSnapshot>(() => getPwaInstallSnapshot());

  useEffect(() => {
    setSnapshot(getPwaInstallSnapshot());
    return subscribePwaInstall(setSnapshot);
  }, []);

  const install = useCallback(async (): Promise<boolean> => {
    const outcome = await triggerNativePwaInstall();
    return outcome === 'accepted';
  }, []);

  return {
    isInstallable: Boolean(snapshot.deferredPrompt),
    isInstalled: snapshot.isInstalled,
    isStandalone: snapshot.isStandalone,
    isDevFrame: snapshot.isDevFrame,
    isIOS: snapshot.platform === 'ios_safari',
    platform: snapshot.platform,
    deferredPrompt: snapshot.deferredPrompt,
    install,
  };
}

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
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
