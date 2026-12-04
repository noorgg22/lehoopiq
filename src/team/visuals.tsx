import { useState } from 'react';
import { Photo } from '../components/kit';
import type { TeamGame } from '../teamSeason';
import { headshotUrl, logoUrl } from './color';

export const GOOD = 'rgb(46 178 116)';
export const BAD = 'rgb(239 96 86)';

const signed = (x: number, digits = 1) => {
  const r = Math.round(x * 10 ** digits) / 10 ** digits;
  return `${r > 0 ? '+' : r < 0 ? '−' : ''}${Math.abs(r).toFixed(digits)}`;
};
const shortDate = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/New_York' });

/** Overlapping player faces. */
export function FaceStack({ ids, names, size = 40 }: { ids: string[]; names: Map<string, string>; size?: number }) {
  return (
    <div className="flex items-center" aria-label={ids.map(id => names.get(id) ?? id).join(', ')} role="img">
      {ids.map((id, i) => (
        <span
          key={id}
          className="relative shrink-0 overflow-hidden rounded-full bg-muted ring-2 ring-card"
          style={{ width: size, height: size, marginLeft: i ? -size * 0.28 : 0, zIndex: ids.length - i }}
          title={names.get(id)}
        >
          <Photo sources={[headshotUrl(id)]} alt="" className="size-full object-cover" />
        </span>
      ))}
    </div>
  );
}

/** A bar growing left (red) or right (green) from the middle, for ratings that can be negative. */
export function DivergingBar({ value, max = 30, label }: { value: number | null; max?: number; label?: string }) {
  const v = value ?? 0;
  const w = Math.min(1, Math.abs(v) / max) * 50;
  return (
    <div className="relative h-2 w-full rounded-full bg-muted" role={label ? 'img' : undefined} aria-label={label}>
      <span className="absolute inset-y-[-3px] left-1/2 w-px bg-border" aria-hidden="true" />
      {value !== null && (
        <span
          className="absolute inset-y-0 rounded-full"
          style={{ background: v >= 0 ? GOOD : BAD, left: v >= 0 ? '50%' : `${50 - w}%`, width: `${w}%` }}
        />
      )}
    </div>
  );
}

/** Small line chart, e.g. points per game across a game log. */
export function Sparkline({ values, color = 'var(--brand-text)', height = 36, label }: { values: number[]; color?: string; height?: number; label: string }) {
  if (values.length < 2) return null;
  const w = 200, max = Math.max(...values), min = Math.min(...values);
  const span = Math.max(1, max - min);
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${height - 4 - ((v - min) / span) * (height - 8)}`);
  const avg = values.reduce((a, b) => a + b, 0) / values.length;
  const ay = height - 4 - ((avg - min) / span) * (height - 8);
  return (
    <svg viewBox={`0 0 ${w} ${height}`} preserveAspectRatio="none" className="h-9 w-full" role="img" aria-label={label}>
      <line x1={0} x2={w} y1={ay} y2={ay} stroke="currentColor" strokeOpacity={0.25} strokeDasharray="3 4" vectorEffect="non-scaling-stroke" />
      <polyline points={pts.join(' ')} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      <circle cx={pts.at(-1)!.split(',')[0]} cy={pts.at(-1)!.split(',')[1]} r={3} fill={color} />
    </svg>
  );
}

/**
 * One bar per game: how much the team won or lost by, with a 5-game rolling
 * average line. Tap or hover a bar for the game.
 */
export function SeasonChart({ games, accent }: { games: TeamGame[]; accent: string }) {
  const [active, setActive] = useState<number | null>(null);
  if (!games.length) return null;
  const margins = games.map(g => g.pts - g.oppPts);
  const top = Math.max(10, ...margins.map(Math.abs));
  const W = 100, H = 48, mid = H / 2;
  const bw = W / games.length;
  const y = (m: number) => mid - (m / top) * (mid - 2);
  const rolling = margins.map((_, i) => {
    const slice = margins.slice(Math.max(0, i - 4), i + 1);
    return slice.reduce((a, b) => a + b, 0) / slice.length;
  });
  const g = active !== null ? games[active] : null;
  const wins = games.filter(x => x.win).length;
  return (
    <div className="flex flex-col gap-3 rounded-2xl border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-semibold">Season at a glance</h3>
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {g
            ? <><span className="font-semibold text-foreground">{shortDate(g.date)} {g.home ? 'vs' : '@'} {g.opp.abbr}</span> · {g.win ? 'W' : 'L'} {g.pts}-{g.oppPts} ({signed(g.pts - g.oppPts, 0)})</>
            : `${wins}-${games.length - wins} · margin of every game · line = 5-game average`}
        </p>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        className="h-40 w-full touch-none sm:h-48"
        role="img"
        aria-label={`Game-by-game margins: ${wins} wins and ${games.length - wins} losses`}
        onMouseLeave={() => setActive(null)}
      >
        <line x1={0} x2={W} y1={mid} y2={mid} stroke="currentColor" strokeOpacity={0.25} vectorEffect="non-scaling-stroke" />
        {margins.map((m, i) => (
          <rect
            key={games[i].id}
            x={i * bw + bw * 0.14}
            width={bw * 0.72}
            y={Math.min(y(m), mid)}
            height={Math.max(0.6, Math.abs(y(m) - mid))}
            rx={Math.min(0.8, bw * 0.2)}
            fill={m >= 0 ? GOOD : BAD}
            fillOpacity={active === null || active === i ? 0.95 : 0.35}
            onMouseEnter={() => setActive(i)}
            onClick={() => setActive(active === i ? null : i)}
            style={{ cursor: 'pointer' }}
          />
        ))}
        <polyline
          points={rolling.map((r, i) => `${i * bw + bw / 2},${y(r)}`).join(' ')}
          fill="none"
          stroke={accent}
          strokeWidth={2.5}
          strokeLinejoin="round"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
          style={{ filter: 'drop-shadow(0 0 3px rgba(0,0,0,0.6))', pointerEvents: 'none' }}
        />
      </svg>
      <div className="flex justify-between text-[11px] text-muted-foreground">
        <span>{shortDate(games[0].date)}</span>
        <span>Biggest win {signed(Math.max(...margins), 0)} · worst loss {signed(Math.min(...margins), 0)}</span>
        <span>{shortDate(games.at(-1)!.date)}</span>
      </div>
    </div>
  );
}

/** W/L dots for recent games, newest last. */
export function FormDots({ games }: { games: TeamGame[] }) {
  return (
    <span className="inline-flex gap-1" role="img" aria-label={`Last ${games.length}: ${games.map(g => (g.win ? 'W' : 'L')).join(' ')}`}>
      {games.map(g => (
        <span key={g.id} className="size-2.5 rounded-full" style={{ background: g.win ? GOOD : BAD }} title={`${g.win ? 'W' : 'L'} ${g.pts}-${g.oppPts} ${g.home ? 'vs' : '@'} ${g.opp.abbr}`} />
      ))}
    </span>
  );
}

export function TeamLogo({ abbr, className = 'size-8' }: { abbr: string; className?: string }) {
  return <img src={logoUrl(abbr)} alt="" loading="lazy" className={`${className} shrink-0 object-contain`} onError={e => { e.currentTarget.style.visibility = 'hidden'; }} />;
}
