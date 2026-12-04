import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Empty, Loading } from './kit';
import { ShareButton } from './ShareButton';
import { fileSafe, shotImage } from '../share';
import { seasonLabel } from '../espn';
import { getCurrentSeasonYear } from '../season';
import {
  AREA_KEYS, LEAGUE, LEAGUE_AREAS, ZONES, areaOf, loadShots, zoneOf,
  type AreaKey, type PlayerShots, type ZoneKey,
} from '../shots';
import { BAND, COLS, COURT_PATHS, H, LEVELS, ROWS, TOP, W, X, Y, areaImage, css, labelSpot, levelOf, rgbOf, type Level } from '../court';

function paintAreas(canvas: HTMLCanvasElement, levels: Record<AreaKey, Level>, defense: boolean) {
  canvas.width = COLS;
  canvas.height = ROWS;
  canvas.getContext('2d')?.putImageData(areaImage(levels, defense), 0, 0);
}

function CourtLines() {
  return (
    <g fill="none" stroke="white" strokeOpacity={0.75} strokeLinecap="round">
      {COURT_PATHS.map(p => (
        <path key={p.d} d={p.d} strokeWidth={p.width} strokeDasharray={p.dash?.join(' ')} strokeOpacity={p.opacity} />
      ))}
    </g>
  );
}

const pct = (made: number, att: number) => (att ? `${((made / att) * 100).toFixed(1)}%` : '—');

/**
 * `source` is a loadShots() key, like "player:1966" or "team:nyk:defense".
 * `name` is used in the screen reader description. `controls` sit under the title.
 * `compact` leaves out the zone cards and notes, for charts shown side by side.
 */
export function ShotChart({ source, name, controls, title = 'Shot Chart', compact = false, share, defaultView = 'zones', period = 'this season' }: {
  source: string; name: string; controls?: ReactNode; title?: string; compact?: boolean;
  /** Single games read best as dots; seasons as zones. */
  defaultView?: 'zones' | 'dots';
  /** Wording for the time span, e.g. "this season" or "this game". */
  period?: string;
  /** Adds a Share image button. */
  share?: { title: string; subtitle: string; image?: string | null; imageIsLogo?: boolean };
}) {
  const defense = source.endsWith(':defense');
  const [state, setState] = useState<{ id: string; data: PlayerShots | null } | null>(null);
  const [view, setView] = useState<'zones' | 'dots'>(defaultView);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let current = true;
    loadShots(source)
      .then(data => { if (current) setState({ id: source, data }); })
      .catch(() => { if (current) setState({ id: source, data: null }); });
    return () => { current = false; };
  }, [source]);

  const data = state?.id === source ? state.data : undefined;
  const onCourt = useMemo(() => (data?.shots ?? []).filter(s => s.y <= TOP - 0.5), [data]);
  const zones = useMemo(() => {
    const totals = Object.fromEntries(ZONES.map(z => [z.key, { fgm: 0, fga: 0 }])) as Record<ZoneKey, { fgm: number; fga: number }>;
    for (const s of data?.shots ?? []) { const t = totals[zoneOf(s)]; t.fga++; if (s.made) t.fgm++; }
    return totals;
  }, [data]);
  const areas = useMemo(() => {
    const totals = Object.fromEntries(AREA_KEYS.map(k => [k, { fgm: 0, fga: 0 }])) as Record<AreaKey, { fgm: number; fga: number }>;
    for (const s of data?.shots ?? []) { const t = totals[areaOf(s.x, s.y, s.three)]; t.fga++; if (s.made) t.fgm++; }
    return totals;
  }, [data]);
  const levels = useMemo(
    () => Object.fromEntries(AREA_KEYS.map(k => [k, levelOf(areas[k].fgm, areas[k].fga, LEAGUE_AREAS[k])])) as Record<AreaKey, Level>,
    [areas],
  );

  useEffect(() => {
    if (!canvas.current || !data?.shots.length) return;
    // "Every shot" keeps the area outlines but greys them out so the dots stand out.
    const shown = view === 'zones' ? levels : Object.fromEntries(AREA_KEYS.map(k => [k, 'few'])) as Record<AreaKey, Level>;
    paintAreas(canvas.current, shown, defense);
  }, [view, levels, data, defense]);

  const early = data === undefined ? <Loading label="Loading shot chart..." />
    : data === null ? <Empty>The shot chart couldn't be loaded. Please try again soon.</Empty>
    : data.shots.length === 0 ? <Empty>No shots yet {period === 'this season' ? 'this regular season' : period}.</Empty>
    : null;
  if (early || !data) {
    return controls ? <section className="flex flex-col gap-6"><div className="flex flex-col gap-3"><h2 className="text-xl font-bold">{title}</h2>{controls}</div>{early}</section> : early;
  }

  const total = data.shots.length;
  const made = data.shots.filter(s => s.made).length;
  const offChart = total - onCourt.length;

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="text-xl font-bold">{title}</h2>
          {controls}
          <p className="text-sm text-muted-foreground">
            {defense && 'Opponents: '}
            <span className="font-semibold text-foreground tabular-nums">{pct(made, total)}</span> FG · {made} of {total} made{period === 'this season' && ` · ${data.games} ${data.games === 1 ? 'game' : 'games'}`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
        {share && (
          <ShareButton
            filename={`lehoopiq-${fileSafe(share.title)}-shot-chart${defense ? '-defense' : ''}.png`}
            title={`${share.title} shot chart · LeHoopIQ`}
            build={() => shotImage({
              ...share,
              season: `${seasonLabel(getCurrentSeasonYear())} season`,
              stats: `${defense ? 'Opponents ' : ''}${pct(made, total)} FG · ${made}/${total} · ${data.games} ${data.games === 1 ? 'game' : 'games'}`,
              areas, levels, zones, defense,
            })}
          />
        )}
        <div className="flex rounded-full border bg-card p-1 text-sm" role="group" aria-label="Shot chart view">
          {([['zones', 'Zones'], ['dots', 'Every shot']] as const).map(([v, label]) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => setView(v)}
              className={`rounded-full px-3.5 py-1 font-medium transition-colors ${view === v ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground'}`}
            >
              {label}
            </button>
          ))}
        </div>
        </div>
      </div>

      <div className="mx-auto flex w-full max-w-[560px] flex-col gap-4">
        <div className="relative overflow-hidden rounded-2xl border bg-card shadow-sm" style={{ aspectRatio: `${W} / ${H}` }}>
          <canvas ref={canvas} className="absolute inset-0 size-full" aria-hidden="true" />
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="absolute inset-0 size-full"
            role="img"
            aria-label={`${name}: ${total} shots ${period}, ${made} made. The zone breakdown below lists the numbers.`}
          >
            <CourtLines />
            {view === 'zones' ? AREA_KEYS.map(k => {
              const { fgm, fga } = areas[k];
              const w = 66, h = 42;
              const { x: cx, y: cy } = labelSpot(k, w, h);
              return (
                <g key={k} transform={`translate(${cx},${cy})`}>
                  <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={10} fill="rgb(15 17 21 / 0.62)" />
                  <text y={-3} textAnchor="middle" fontSize={15} fontWeight={700} fill="white" style={{ fontVariantNumeric: 'tabular-nums' }}>{fgm}/{fga}</text>
                  <text y={14} textAnchor="middle" fontSize={13} fill="white" fillOpacity={0.85} style={{ fontVariantNumeric: 'tabular-nums' }}>{pct(fgm, fga)}</text>
                </g>
              );
            }) : onCourt.map((s, i) => s.made ? (
              <circle key={i} cx={X(s.x)} cy={Y(s.y)} r={4.5} fill="rgb(46 178 116)" stroke="white" strokeWidth={1.2} />
            ) : (
              <path key={i} d={`M${X(s.x) - 3.5},${Y(s.y) - 3.5}l7,7m0,-7l-7,7`} stroke="rgb(239 96 86)" strokeWidth={2.2} strokeLinecap="round" />
            ))}
          </svg>
        </div>

        {view === 'zones' ? (
          <div className="flex flex-wrap justify-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
            {(Object.keys(LEVELS) as Level[]).map(l => (
              <span key={l} className="inline-flex items-center gap-1.5">
                <span className="size-3 rounded-[4px]" style={{ background: css(rgbOf(l, defense), l === 'few' ? 0.4 : 0.9) }} aria-hidden="true" />
                {defense ? LEVELS[l].defenseLabel : LEVELS[l].label}
              </span>
            ))}
          </div>
        ) : (
          <div className="flex justify-center gap-5 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-full" style={{ background: 'rgb(46 178 116)' }} aria-hidden="true" />Made</span>
            <span className="inline-flex items-center gap-1.5"><span className="font-bold" style={{ color: 'rgb(239 96 86)' }} aria-hidden="true">×</span>Missed</span>
          </div>
        )}
      </div>

      {!compact && (
        <>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3" aria-label="Shooting by zone">
        {ZONES.map(z => {
          const t = zones[z.key];
          const league = LEAGUE.pct[z.key];
          const diff = t.fga ? t.fgm / t.fga - league : 0;
          const level = levelOf(t.fgm, t.fga, league);
          const share = t.fga / total;
          return (
            <li key={z.key} className="flex flex-col gap-3 rounded-xl border bg-card p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">{z.label}</span>
                {level !== 'few' && (
                  <span className="rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-white" style={{ background: css(rgbOf(level, defense)) }}>
                    {diff >= 0 ? '+' : '−'}{Math.abs(diff * 100).toFixed(1)}
                  </span>
                )}
              </div>
              <div>
                <div className="font-display text-2xl font-semibold leading-none tabular-nums">{pct(t.fgm, t.fga)}</div>
                <div className="mt-1.5 text-[11px] tabular-nums text-muted-foreground">
                  {t.fgm}/{t.fga} · League {(league * 100).toFixed(1)}%
                </div>
              </div>
              <div className="flex flex-col gap-1">
                <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                  <div className="h-full rounded-full" style={{ width: `${share * 100}%`, background: 'color-mix(in oklch, var(--foreground) 65%, transparent)' }} />
                </div>
                <span className="text-[11px] tabular-nums text-muted-foreground">{(share * 100).toFixed(0)}% of shots</span>
              </div>
            </li>
          );
        })}
      </ul>

      <p className="text-xs text-muted-foreground">
        {defense && 'These are opponents\' shots, so green means the defense held them below the league average. '}
        Each area is compared with the league average from the same area; within {BAND * 100} points counts as average.
        Badges show FG% points above or below the league in each zone.
        Shot locations from ESPN play-by-play, rounded to the nearest foot. League averages from {LEAGUE.games} games through {LEAGUE.updated}.
        {offChart > 0 && ` ${offChart} ${offChart === 1 ? 'shot' : 'shots'} from too far out to fit on the court ${offChart === 1 ? "isn't" : "aren't"} drawn but ${offChart === 1 ? 'is' : 'are'} counted.`}
        {data.missingGames > 0 && ` ${data.missingGames} ${data.missingGames === 1 ? 'game' : 'games'} couldn't be loaded and ${data.missingGames === 1 ? 'is' : 'are'} left out.`}
      </p>
        </>
      )}
    </section>
  );
}
