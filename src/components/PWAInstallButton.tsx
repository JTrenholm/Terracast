import { useState } from 'react';
import { Download, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  isLabMode?: boolean;
}

export function PWAInstallButton({ isLabMode = false }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  const buttonClasses = isLabMode
    ? 'inline-flex items-center gap-1.5 min-h-[36px] px-2.5 rounded-lg border border-[#252A34] bg-[#161920] text-xs font-medium text-[#CBD5E1] hover:bg-[#1E232D] transition-colors whitespace-nowrap shrink-0'
    : 'inline-flex items-center gap-1.5 min-h-[36px] px-2.5 rounded-lg border border-[#2C3731] bg-[#1B211E] text-xs font-medium text-[#EFECE4] hover:bg-[#232B27] transition-colors whitespace-nowrap shrink-0';

  if (isInstallable) {
    return (
      <button type="button" onClick={install} className={buttonClasses} aria-label="Install Terracast app">
        <Download className="w-3.5 h-3.5" aria-hidden="true" />
        <span>Install</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={buttonClasses}
          aria-label="How to install Terracast on iOS"
        >
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Install</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
            role="dialog"
            aria-modal="true"
            aria-label="Install Terracast on iOS"
          >
            <div className="w-full max-w-sm rounded-2xl border border-[#2C3731] bg-[#1B211E] p-5 text-[#EFECE4] shadow-2xl">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold">Install Terracast</h2>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#A8B0A6] hover:bg-[#252E29] hover:text-[#EFECE4]"
                  aria-label="Close install instructions"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-[#A8B0A6]">
                1. Tap the <strong className="text-[#EFECE4]">Share</strong> icon in Safari.
                <br />
                2. Choose <strong className="text-[#EFECE4]">Add to Home Screen</strong> for
                full-screen offline access.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 w-full min-h-[44px] rounded-xl bg-[#7FB086] px-4 py-2 text-sm font-semibold text-[#131715] hover:bg-[#8EC095] transition-colors"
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
}
