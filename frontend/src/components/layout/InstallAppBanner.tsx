'use client';

import React, { useEffect, useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const DISMISS_KEY = 'uptoware_install_banner_dismissed';

export function InstallAppBanner() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isIos, setIsIos] = useState(false);
  const [showManualSteps, setShowManualSteps] = useState(false);
  const [dismissed, setDismissed] = useState(true);

  useEffect(() => {
    // Register service worker so Chrome/Android enables native PWA install prompt
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }

    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as any).standalone === true;
    if (isStandalone) return;

    try {
      if (sessionStorage.getItem(DISMISS_KEY)) return;
    } catch {
      // Ignore storage errors
    }

    setDismissed(false);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIos(/iphone|ipad|ipod/.test(ua));

    const onBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      setDismissed(false);
    };

    const onAppInstalled = () => {
      setDeferredPrompt(null);
      setDismissed(true);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  if (dismissed) {
    return null;
  }

  const handleDismiss = () => {
    setDismissed(true);
    try {
      sessionStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // Ignore
    }
  };

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setDeferredPrompt(null);
        setDismissed(true);
      }
      return;
    }
    setShowManualSteps((prev) => !prev);
  };

  return (
    <div className="fixed bottom-4 left-4 z-50 max-w-sm w-[calc(100vw-2rem)] bg-slate-900 text-white border border-slate-700 rounded-xl shadow-2xl p-3 flex flex-col gap-2 print:hidden">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src="/branding/icon.png"
            alt="Uptoware Fleet"
            className="w-8 h-8 rounded-lg bg-white p-0.5 object-contain shrink-0"
          />
          <div className="min-w-0">
            <div className="text-xs font-bold text-white truncate">Install Uptoware Fleet App</div>
            <div className="text-[11px] text-slate-300 truncate">
              Create a shortcut on your phone or desktop
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleInstallClick}
            className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer"
          >
            {deferredPrompt ? <Download className="w-3.5 h-3.5" /> : <Smartphone className="w-3.5 h-3.5" />}
            <span>Install App</span>
          </button>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Dismiss install banner"
            className="p-1 text-slate-400 hover:text-white rounded-md cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
      {showManualSteps && (
        <div className="text-[11px] text-amber-200 bg-slate-800/90 border border-slate-700 rounded-lg px-2.5 py-1.5">
          {isIos ? (
            <>Tap Safari <strong>Share</strong> → <strong>Add to Home Screen</strong>.</>
          ) : (
            <>In Chrome/Edge: tap <strong>⋮ Menu → Add to Home screen / Install app</strong> (or click the install icon in the address bar).</>
          )}
        </div>
      )}
    </div>
  );
}
