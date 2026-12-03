import { useEffect, useRef, useState } from 'react';

/**
 * TikTok's official profile player. It shows the account's newest videos and
 * updates by itself whenever a new one is posted. It only loads once the
 * section is close to the screen, so the rest of the page stays fast.
 */

/**
 * TikTok's player changes its layout at set widths and doesn't resize its own
 * frame, so the frame height has to match. Measured on 2026-12-03.
 */
function playerHeight(width: number): number {
  if (width < 369) return 367;
  if (width < 375) return 369;
  if (width < 416) return 433;
  return 457;
}

/** `ready`: wait until the page's own content has loaded, so the player
 *  isn't triggered while the section briefly sits near the top. */
export function TikTokFeed({ username, ready = true }: { username: string; ready?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [near, setNear] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const size = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    size.observe(el);
    if (!ready) return () => size.disconnect();
    const seen = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting)) { setNear(true); seen.disconnect(); }
    }, { rootMargin: '300px' });
    seen.observe(el);
    return () => { size.disconnect(); seen.disconnect(); };
  }, [ready]);

  const height = width ? playerHeight(width) : 433;

  return (
    <div
      ref={box}
      className="relative w-full max-w-[560px] overflow-hidden rounded-lg"
      style={{ height }}
    >
      {near && width > 0 && (
        <iframe
          src={`https://www.tiktok.com/embed/@${username}`}
          title={`Latest TikTok videos from @${username}`}
          width={width}
          height={height}
          className="block border-0"
          allow="encrypted-media; fullscreen; picture-in-picture"
          referrerPolicy="strict-origin-when-cross-origin"
          onLoad={() => setLoaded(true)}
        />
      )}
      {!loaded && (
        <p className="absolute inset-0 flex items-center justify-center rounded-lg border bg-card text-sm text-muted-foreground" aria-live="polite">
          Loading the latest videos…
        </p>
      )}
    </div>
  );
}
