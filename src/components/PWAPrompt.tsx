import React, { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const DISMISS_STORAGE_KEY = 'flavorist_install_banner_dismissed_at';
const DISMISS_DURATION_MS = 7 * 24 * 60 * 60 * 1000;
const APK_DOWNLOAD_URL =
  'https://github.com/Flavorist-Foods/Flavorist.com/releases/latest/download/Flavorist.Foods.apk';

function isAndroidMobileBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /android/i.test(navigator.userAgent || '');
}

function isRunningStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const matchMediaStandalone =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  const navStandalone =
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;
  const androidAppReferrer =
    typeof document !== 'undefined' && document.referrer.startsWith('android-app://');
  return Boolean(matchMediaStandalone || navStandalone || androidAppReferrer);
}

function isDismissedRecently(): boolean {
  try {
    const raw = window.localStorage.getItem(DISMISS_STORAGE_KEY);
    if (!raw) return false;
    const dismissedAt = Number(raw);
    if (!Number.isFinite(dismissedAt)) return false;
    return Date.now() - dismissedAt < DISMISS_DURATION_MS;
  } catch {
    return false;
  }
}

export const InstallAppBanner: React.FC = () => {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [visible, setVisible] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return isAndroidMobileBrowser() && !isRunningStandalone() && !isDismissedRecently();
  });

  useEffect(() => {
    if (!isAndroidMobileBrowser() || isRunningStandalone()) {
      setVisible(false);
      return;
    }

    const onBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      if (!isRunningStandalone() && !isDismissedRecently()) {
        setVisible(true);
      }
    };

    const onAppInstalled = () => {
      setDeferredPrompt(null);
      setVisible(false);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  if (!visible) {
    return null;
  }

  const handleDismiss = () => {
    try {
      window.localStorage.setItem(DISMISS_STORAGE_KEY, String(Date.now()));
    } catch {
      // Ignore storage failures in restricted browsers
    }
    setVisible(false);
  };

  const handlePromptInstall = async () => {
    if (!deferredPrompt) return;
    try {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      setDeferredPrompt(null);
      if (outcome === 'accepted') {
        setVisible(false);
      }
    } catch {
      setDeferredPrompt(null);
    }
  };

  return (
    <aside
      aria-label="Install Flavorist App"
      className="fixed bottom-3 left-3 right-3 z-50 mx-auto max-w-md rounded-xl bg-[#2b120a] text-[#FFF8EB] px-3 py-2.5 shadow-lg border border-cream-gold/25 flex items-center justify-between gap-2.5"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <img
          src="icons/icon-192.png"
          width={36}
          height={36}
          loading="lazy"
          alt="Flavorist Foods"
          className="w-9 h-9 rounded-lg object-contain shrink-0"
        />
        <span className="font-label text-label-sm sm:text-label-lg text-[#FFF8EB] truncate">
          Install Flavorist App
        </span>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {deferredPrompt ? (
          <button
            type="button"
            onClick={() => {
              void handlePromptInstall();
            }}
            className="rounded-lg bg-[#F26A1B] text-[#FFF8EB] font-label text-label-sm px-3.5 py-1.5 cursor-pointer hover:opacity-95 active:scale-95 transition-transform"
          >
            Install
          </button>
        ) : (
          <a
            href={APK_DOWNLOAD_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-lg bg-[#F26A1B] text-[#FFF8EB] font-label text-label-sm px-3.5 py-1.5 hover:opacity-95 active:scale-95 transition-transform"
          >
            Install
          </a>
        )}
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Close install banner"
          className="w-7 h-7 rounded-lg flex items-center justify-center text-[#FFF8EB]/80 hover:text-[#FFF8EB] hover:bg-white/10 cursor-pointer"
        >
          <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
          </svg>
        </button>
      </div>
    </aside>
  );
};

export const OfflineIndicator: React.FC = () => {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-5 left-4 z-50 inline-flex items-center gap-2 rounded-full bg-chocolate-dark text-cream-gold border border-flame-yellow px-4 py-2 shadow-md font-label text-label-sm"
    >
      <span className="w-2.5 h-2.5 rounded-full bg-flame-yellow animate-pulse" />
      <span>Offline Mode — Viewing cached menu</span>
    </div>
  );
};
