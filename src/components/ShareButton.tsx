import { useState } from 'react';
import { Share2 } from 'lucide-react';
import { shareCanvas } from '../share';

/** Builds an image when tapped, then opens the share sheet or downloads it. */
export function ShareButton({ build, filename, title, label = 'Share image' }: {
  build: () => Promise<HTMLCanvasElement>;
  filename: string;
  title: string;
  label?: string;
}) {
  const [status, setStatus] = useState<'idle' | 'working' | 'downloaded' | 'failed'>('idle');
  const run = async () => {
    setStatus('working');
    try {
      const result = await shareCanvas(await build(), filename, title);
      setStatus(result === 'downloaded' ? 'downloaded' : 'idle');
    } catch (e) {
      console.error('Share image error:', e);
      setStatus('failed');
    }
  };
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={run}
        disabled={status === 'working'}
        className="inline-flex items-center gap-2 rounded-full border bg-card px-3.5 py-1.5 text-sm font-medium transition-colors hover:bg-muted disabled:opacity-60"
      >
        <Share2 className="size-4" aria-hidden="true" />
        {status === 'working' ? 'Making image…' : label}
      </button>
      <span className="text-xs text-muted-foreground" aria-live="polite">
        {status === 'downloaded' ? 'Image downloaded.' : status === 'failed' ? "The image couldn't be made. Please try again." : ''}
      </span>
    </span>
  );
}
