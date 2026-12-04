import { useState } from 'react';
import { Share, X } from 'lucide-react';

const KEY = 'lehoopiq:install-hint-dismissed';

/** On iPhone Safari (not already opened from the home screen), explain how to add the app. */
function shouldShow(): boolean {
  if (typeof window === 'undefined') return false;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  let dismissed = false;
  try { dismissed = localStorage.getItem(KEY) === '1'; } catch { /* storage blocked */ }
  return ios && !standalone && !dismissed;
}

export function InstallHint() {
  const [show, setShow] = useState(shouldShow);
  if (!show) return null;
  const dismiss = () => {
    try { localStorage.setItem(KEY, '1'); } catch { /* storage blocked */ }
    setShow(false);
  };
  return (
    <aside className="flex items-start gap-3 rounded-2xl border bg-card p-4" aria-label="Add LeHoopIQ to your Home Screen">
      <img src="/app/icon-192.png" alt="" className="size-11 shrink-0 rounded-xl" />
      <p className="flex-1 text-sm">
        <span className="font-semibold">Get the LeHoopIQ app.</span>{' '}
        Tap <Share className="inline size-4 -translate-y-0.5" aria-label="Share" /> then <span className="font-semibold">Add to Home Screen</span>. It opens full screen, like an app.
      </p>
      <button type="button" onClick={dismiss} aria-label="Dismiss" className="rounded-full p-1 text-muted-foreground hover:bg-muted hover:text-foreground">
        <X className="size-4" />
      </button>
    </aside>
  );
}
