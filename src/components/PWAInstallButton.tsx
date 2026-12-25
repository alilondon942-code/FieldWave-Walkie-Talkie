import { useState } from 'react';
import { Download, Check, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface Props {
  variant?: 'primary' | 'subtle';
}

export function PWAInstallButton({ variant = 'primary' }: Props) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return (
      <div className="inline-flex items-center gap-2 text-xs font-medium text-neutral-500 dark:text-neutral-400 whitespace-nowrap shrink-0">
        <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
        Installed as App
      </div>
    );
  }

  const baseClass =
    variant === 'primary'
      ? 'inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-lg bg-[#EA580C] hover:bg-[#F97316] text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 active:scale-[0.98]'
      : 'inline-flex items-center justify-center gap-2 min-h-[40px] px-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-sm font-medium transition-colors whitespace-nowrap shrink-0';

  if (isInstallable) {
    return (
      <button type="button" onClick={install} className={baseClass}>
        <Download className="w-4 h-4" />
        Install App
      </button>
    );
  }

  return (
    <>
      <button type="button" onClick={() => setShowGuide(true)} className={baseClass}>
        <Download className="w-4 h-4" />
        {isIOS ? 'Add to Home Screen' : 'Install on Android'}
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#16191D] border border-neutral-200 dark:border-neutral-800 p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4">
              <h3 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100">
                {isIOS ? 'Install on iPhone / iPad' : 'Install FieldWave on Android'}
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close"
                className="min-w-[40px] min-h-[40px] -m-2 flex items-center justify-center rounded-lg text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {isIOS ? (
              <ol className="mt-4 space-y-2.5 text-sm text-neutral-700 dark:text-neutral-300 leading-relaxed list-decimal list-inside">
                <li>Tap the Share icon in the Safari toolbar.</li>
                <li>Scroll down and tap Add to Home Screen.</li>
                <li>Open FieldWave directly from your home screen.</li>
              </ol>
            ) : (
              <ol className="mt-4 space-y-2.5 text-sm text-neutral-700 dark:text-neutral-300 leading-relaxed list-decimal list-inside">
                <li>Open this page in Chrome on your Android phone.</li>
                <li>Tap the three-dot menu in the top-right corner.</li>
                <li>Tap Install app or Add to Home screen for offline standalone mode.</li>
              </ol>
            )}
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-6 w-full min-h-[44px] rounded-lg bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 text-sm font-medium transition-colors"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
