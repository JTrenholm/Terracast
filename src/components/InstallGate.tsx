import { useState } from 'react';
import {
  CheckCircle2,
  Download,
  Menu,
  MonitorSmartphone,
  MoreVertical,
  PlusSquare,
  RefreshCw,
  Share,
  Smartphone,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { isIosInAppBrowser, type BrowserPlatform } from '../utils/pwaInstall';

interface InstallGateProps {
  previewMode?: boolean;
  onExitPreview?: () => void;
}

interface GuideStep {
  title: string;
  detail: string;
  icon: 'share' | 'plus' | 'menu' | 'more' | 'download' | 'phone' | 'desktop';
}

function getPlatformGuide(platform: BrowserPlatform): {
  heading: string;
  steps: GuideStep[];
} {
  if (platform === 'ios_safari') {
    return {
      heading: 'Install on iPhone or iPad (Safari)',
      steps: [
        {
          title: 'Tap the Share button',
          detail: 'Find the square-with-arrow Share icon in Safari’s bottom toolbar.',
          icon: 'share',
        },
        {
          title: 'Tap "Add to Home Screen"',
          detail: 'Scroll the share sheet and tap Add to Home Screen, then confirm Add.',
          icon: 'plus',
        },
        {
          title: 'Open from your Home Screen',
          detail: 'Close Safari and launch the Terracast icon directly from your Home Screen.',
          icon: 'phone',
        },
      ],
    };
  }

  if (platform === 'samsung_internet') {
    return {
      heading: 'Install on Samsung Internet',
      steps: [
        {
          title: 'Tap the Menu icon (≡)',
          detail: 'Open the three-line menu in the bottom-right corner of Samsung Internet.',
          icon: 'menu',
        },
        {
          title: 'Tap "Add page to" → "Home screen"',
          detail: 'Choose Add page to, then select Home screen (or Install app if shown).',
          icon: 'download',
        },
        {
          title: 'Open from your Home Screen',
          detail: 'Close this browser tab and tap the Terracast icon on your Home Screen.',
          icon: 'phone',
        },
      ],
    };
  }

  if (platform === 'android_chrome') {
    return {
      heading: 'Install on Android Chrome / Edge',
      steps: [
        {
          title: 'Tap the browser menu (⋮)',
          detail: 'Tap the three-dot menu in the top-right corner of Chrome.',
          icon: 'more',
        },
        {
          title: 'Tap "Install app"',
          detail: 'Choose Install app (or Add to Home screen) and confirm Install.',
          icon: 'download',
        },
        {
          title: 'Launch from your Home Screen',
          detail: 'Close this browser tab and open Terracast directly from your Home Screen.',
          icon: 'phone',
        },
      ],
    };
  }

  if (platform === 'desktop_chromium') {
    return {
      heading: 'Install on Desktop (Chrome / Edge)',
      steps: [
        {
          title: 'Click the Install icon in the address bar',
          detail: 'Look for the install badge on the right side of the URL bar, or open the ⋮ menu.',
          icon: 'desktop',
        },
        {
          title: 'Choose "Install Terracast"',
          detail: 'Confirm installation to add Terracast as a dedicated offline app window.',
          icon: 'download',
        },
        {
          title: 'Open the Terracast app window',
          detail: 'Close this browser tab and launch Terracast from your apps or dock.',
          icon: 'phone',
        },
      ],
    };
  }

  return {
    heading: 'Add Terracast to Your Home Screen',
    steps: [
      {
        title: 'Open your browser menu',
        detail: 'Tap the browser menu (⋮ or ≡) or Share button on this page.',
        icon: 'more',
      },
      {
        title: 'Select "Install App" or "Add to Home Screen"',
        detail: 'Confirm to install Terracast as a standalone offline application.',
        icon: 'download',
      },
      {
        title: 'Open from your Home Screen',
        detail: 'Close this tab and launch Terracast from your Home Screen icon.',
        icon: 'phone',
      },
    ],
  };
}

function StepIcon({ kind }: { kind: GuideStep['icon'] }) {
  const cls = 'w-4 h-4 text-[#EFECE4]';
  if (kind === 'share') return <Share className={cls} aria-hidden="true" />;
  if (kind === 'plus') return <PlusSquare className={cls} aria-hidden="true" />;
  if (kind === 'menu') return <Menu className={cls} aria-hidden="true" />;
  if (kind === 'more') return <MoreVertical className={cls} aria-hidden="true" />;
  if (kind === 'download') return <Download className={cls} aria-hidden="true" />;
  if (kind === 'desktop') return <MonitorSmartphone className={cls} aria-hidden="true" />;
  return <Smartphone className={cls} aria-hidden="true" />;
}

function TerrariumEmblem() {
  return (
    <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-2xl border-2 border-[#EFECE4] bg-[#171C19] shadow-lg">
      <svg
        viewBox="0 0 24 24"
        className="h-12 w-12"
        shapeRendering="crispEdges"
        aria-hidden="true"
      >
        {/* Dome cap */}
        <rect x="10" y="2" width="4" height="1" fill="#EFECE4" />
        <rect x="9" y="3" width="6" height="1" fill="#CBD3C9" />
        {/* Dome outline */}
        <rect x="7" y="4" width="2" height="1" fill="#EFECE4" />
        <rect x="15" y="4" width="2" height="1" fill="#EFECE4" />
        <rect x="6" y="5" width="1" height="1" fill="#EFECE4" />
        <rect x="17" y="5" width="1" height="1" fill="#EFECE4" />
        <rect x="5" y="6" width="1" height="2" fill="#EFECE4" />
        <rect x="18" y="6" width="1" height="2" fill="#EFECE4" />
        <rect x="4" y="8" width="1" height="10" fill="#EFECE4" />
        <rect x="19" y="8" width="1" height="10" fill="#EFECE4" />
        {/* Star glints */}
        <rect x="8" y="7" width="1" height="1" fill="#EFECE4" />
        <rect x="15" y="6" width="1" height="1" fill="#E2A857" />
        {/* Moss base */}
        <rect x="5" y="16" width="14" height="1" fill="#7FB086" />
        <rect x="5" y="17" width="14" height="1" fill="#46594C" />
        <rect x="3" y="18" width="18" height="2" fill="#EFECE4" />
        {/* Pixel lantern */}
        <rect x="9" y="12" width="1" height="1" fill="#EFECE4" />
        <rect x="8" y="13" width="3" height="2" fill="#E2A857" />
        <rect x="9" y="13" width="1" height="2" fill="#FFFDF6" />
        <rect x="8" y="15" width="3" height="1" fill="#EFECE4" />
        {/* Pixel sprout */}
        <rect x="14" y="13" width="1" height="3" fill="#7FB086" />
        <rect x="13" y="13" width="1" height="1" fill="#EFECE4" />
        <rect x="15" y="12" width="1" height="1" fill="#EFECE4" />
      </svg>
    </div>
  );
}

export function InstallGate({ previewMode = false, onExitPreview }: InstallGateProps) {
  const { isInstallable, isInstalled, platform, install } = usePWAInstall();
  const [installing, setInstalling] = useState(false);
  const [justInstalled, setJustInstalled] = useState(false);
  const [dismissedNotice, setDismissedNotice] = useState(false);
  const [previewCheckNotice, setPreviewCheckNotice] = useState(false);

  const guide = getPlatformGuide(platform);
  const isIosInApp = isIosInAppBrowser();
  const showInstalledConfirmation = justInstalled || (isInstalled && !previewMode);

  const handleInstallClick = async () => {
    setInstalling(true);
    setDismissedNotice(false);
    try {
      const accepted = await install();
      if (accepted) {
        setJustInstalled(true);
      } else {
        setDismissedNotice(true);
      }
    } finally {
      setInstalling(false);
    }
  };

  const handleCheckStatus = () => {
    if (previewMode) {
      setPreviewCheckNotice(true);
      return;
    }
    window.location.reload();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Install Terracast"
      data-testid="install-gate"
      data-preview-mode={previewMode ? 'true' : 'false'}
      className="fixed inset-0 z-50 h-[100dvh] w-full overflow-y-auto overscroll-contain bg-[#0E1210] text-[#EFECE4] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
    >
      <div className="relative mx-auto flex min-h-full w-full max-w-[480px] flex-col justify-center px-5 py-10">
        {previewMode && onExitPreview && (
          <button
            type="button"
            onClick={onExitPreview}
            data-testid="exit-install-gate-preview-btn"
            className="absolute top-4 right-4 inline-flex min-h-[38px] items-center gap-1.5 rounded-full border-2 border-[#EFECE4] bg-[#EFECE4] px-3.5 text-xs font-semibold text-[#131715] hover:bg-white transition-colors"
          >
            <X className="w-3.5 h-3.5" strokeWidth={2.5} aria-hidden="true" />
            <span>Exit Preview</span>
          </button>
        )}

        <div className="space-y-6">
          {/* Terrarium Emblem + Headline */}
          <div className="text-center space-y-3">
            <TerrariumEmblem />

            <div className="space-y-2">
              <h1 className="text-2xl font-bold tracking-tight text-[#EFECE4]">
                Install Terracast
              </h1>
              <p className="mx-auto max-w-[340px] text-sm leading-relaxed text-[#B6BEB4]">
                Terracast is built to live on your home screen—100% offline, private on your
                device, with zero browser clutter.
              </p>
            </div>
          </div>

          {showInstalledConfirmation ? (
            <section
              data-testid="install-gate-confirmed"
              className="rounded-2xl border-2 border-[#EFECE4] bg-[#181E1B] p-5 text-center space-y-3"
            >
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#EFECE4] text-[#131715]">
                <CheckCircle2 className="w-6 h-6" strokeWidth={2.4} aria-hidden="true" />
              </div>
              <p className="text-base font-semibold text-[#EFECE4]">
                Installed! Close this browser tab and open Terracast from your Home Screen.
              </p>
              <p className="text-xs text-[#A8B0A6]">
                Opening from your Home Screen unlocks full-screen offline mode with zero browser
                bars.
              </p>
            </section>
          ) : isInstallable ? (
            <section className="space-y-3">
              <button
                type="button"
                disabled={installing}
                onClick={() => void handleInstallClick()}
                data-testid="install-gate-primary-btn"
                className="w-full inline-flex min-h-[56px] items-center justify-center gap-2.5 rounded-2xl border-2 border-[#EFECE4] bg-[#EFECE4] px-5 text-base font-bold text-[#131715] hover:bg-white active:scale-[0.99] disabled:opacity-60 transition-all"
              >
                <Download className="w-5 h-5 shrink-0" strokeWidth={2.4} aria-hidden="true" />
                <span>{installing ? 'Opening Install Prompt…' : 'Download & Install Terracast'}</span>
              </button>

              {dismissedNotice && (
                <p
                  role="status"
                  className="rounded-xl border border-[#35433B] bg-[#161C19] px-3.5 py-2.5 text-center text-xs text-[#CBD3C9]"
                >
                  Install prompt was dismissed—tap the button above anytime to finish installing.
                </p>
              )}

              <p className="text-center font-mono text-[11px] text-[#8E988E]">
                Zero account · Zero cloud · Runs locally on your device
              </p>
            </section>
          ) : (
            <section
              aria-label="Step-by-step home screen installation guide"
              data-testid="install-gate-guided-card"
              className="rounded-2xl border-2 border-[#35433B] bg-[#171D1A] p-4 space-y-4"
            >
              <div className="flex items-center justify-between gap-2 border-b border-[#26302A] pb-3">
                <h2 className="text-sm font-semibold text-[#EFECE4]">{guide.heading}</h2>
                <span className="rounded-md border border-[#45544B] bg-[#111513] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide text-[#CBD3C9] shrink-0">
                  3 Steps
                </span>
              </div>

              {isIosInApp && (
                <p
                  role="note"
                  data-testid="ios-inapp-browser-callout"
                  className="rounded-xl border-2 border-[#EFECE4] bg-[#111513] px-3 py-2 text-xs font-medium leading-snug text-[#EFECE4]"
                >
                  Tap <strong>&ldquo;Open in Safari&rdquo;</strong> first, then tap{' '}
                  <strong>Share &rarr; Add to Home Screen</strong>.
                </p>
              )}

              <ol className="space-y-3">
                {guide.steps.map((step, idx) => (
                  <li key={step.title} className="flex items-start gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border-2 border-[#EFECE4] bg-[#111513] font-mono text-xs font-bold text-[#EFECE4]">
                      {idx + 1}
                    </span>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-1.5">
                        <StepIcon kind={step.icon} />
                        <p className="text-xs font-semibold text-[#EFECE4]">{step.title}</p>
                      </div>
                      <p className="text-xs leading-relaxed text-[#A8B0A6]">{step.detail}</p>
                    </div>
                  </li>
                ))}
              </ol>

              <div className="pt-2 border-t border-[#26302A] space-y-2">
                <button
                  type="button"
                  onClick={handleCheckStatus}
                  data-testid="install-gate-check-status-btn"
                  className="w-full inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border-2 border-[#EFECE4] bg-[#EFECE4] px-4 text-sm font-semibold text-[#131715] hover:bg-white active:scale-[0.99] transition-all"
                >
                  <RefreshCw className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Check Install Status</span>
                </button>

                {previewCheckNotice && (
                  <p
                    role="status"
                    className="rounded-lg border border-[#35433B] bg-[#111513] px-3 py-2 text-center text-[11px] text-[#CBD3C9]"
                  >
                    Preview Mode active—on a deployed URL this reloads to verify standalone launch.
                  </p>
                )}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
