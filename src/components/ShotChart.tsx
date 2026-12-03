import { useEffect, useMemo, useState } from 'react';
import { Empty, Loading } from './kit';
import { LEAGUE, RIM, ZONES, fetchPlayerShots, zoneOf, type PlayerShots, type Shot, type ZoneKey } from '../shots';

/* ---- Court geometry, in feet (ESPN coordinates) ---- */
const S = 10; // SVG units per foot
const BASE = RIM.y - 5.25; // baseline: the rim's center is 5.25 ft in from it
const TOP = 32; // how far up the court the chart shows
const X = (x: number) => x * S;
const Y = (y: number) => (y - BASE) * S;
const W = 50 * S;
const H = Y(TOP);
const CORNER_Y = RIM.y + Math.sqrt(23.75 ** 2 - 22 ** 2); // where the 3-point arc meets the corner lines

/* ---- Hexagon bins ---- */
const HEX = 1.9; // hexagon radius in feet
const SQRT3 = Math.sqrt(3);

function hexKey(x: number, y: number): [number, number] {
  const q = ((SQRT3 / 3) * x - y / 3) / HEX;
  const r = ((2 / 3) * y) / HEX;
  let rx = Math.round(q), rz = Math.round(r);
  const ry = Math.round(-q - r);
  const [dx, dy, dz] = [Math.abs(rx - q), Math.abs(ry - (-q - r)), Math.abs(rz - r)];
  if (dx > dy && dx > dz) rx = -ry - rz;
  else if (!(dy > dz)) rz = -rx - ry;
  return [rx, rz];
}
const hexCenter = (q: number, r: number) => ({ x: HEX * (SQRT3 * q + (SQRT3 / 2) * r), y: HEX * 1.5 * r });
function hexPath(cx: number, cy: number, radius: number) {
  return Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 180) * (60 * i - 30);
    return `${i ? 'L' : 'M'}${(X(cx) + radius * S * Math.cos(a)).toFixed(1)},${(Y(cy) + radius * S * Math.sin(a)).toFixed(1)}`;
  }).join('') + 'Z';
}

/* ---- Hot and cold colors, compared with the league ---- */
const BUCKETS = [
  { label: 'Well below', color: 'oklch(0.55 0.15 255)' },
  { label: 'Below', color: 'oklch(0.72 0.09 240)' },
  { label: 'League avg', color: 'oklch(0.74 0.02 260)' },
  { label: 'Above', color: 'oklch(0.76 0.15 65)' },
  { label: 'Well above', color: 'oklch(0.62 0.21 30)' },
];
const bucket = (diff: number) => (diff <= -0.08 ? 0 : diff <= -0.03 ? 1 : diff < 0.03 ? 2 : diff < 0.08 ? 3 : 4);

const NEAR = 4; // feet: nearby shots used to judge each spot
const PRIOR = 6; // pulls spots with only a few shots toward league average

interface Hex { x: number; y: number; attempts: number; diff: number }

function buildHexes(shots: Shot[]): Hex[] {
  const expected = shots.map(s => LEAGUE.pct[zoneOf(s)]);
  const bins = new Map<string, { q: number; r: number; attempts: number }>();
  for (const s of shots) {
    const [q, r] = hexKey(s.x, s.y);
    const k = `${q},${r}`;
    const b = bins.get(k) ?? { q, r, attempts: 0 };
    b.attempts++;
    bins.set(k, b);
  }
  return [...bins.values()].map(({ q, r, attempts }) => {
    const c = hexCenter(q, r);
    let n = 0, made = 0, exp = 0;
    shots.forEach((s, i) => {
      if (Math.hypot(s.x - c.x, s.y - c.y) <= NEAR) { n++; made += s.made ? 1 : 0; exp += expected[i]; }
    });
    return { ...c, attempts, diff: (made - exp) / (n + PRIOR) };
  });
}

function Court() {
  // y grows down the screen, away from the basket. Arcs drawn left to right
  // with sweep 0 bulge away from the basket; sweep 1 bulges toward it.
  const arc = (r: number, sweep: 0 | 1) => `A${r * S},${r * S} 0 0 ${sweep}`;
  return (
    <g fill="none" stroke="currentColor" strokeOpacity={0.45} strokeWidth={2}>
      <rect x={1} y={1} width={W - 2} height={H - 2} rx={8} />
      {/* Paint and free throw circle */}
      <rect x={X(17)} y={Y(BASE)} width={16 * S} height={19 * S} />
      <path d={`M${X(19)},${Y(BASE + 19)} ${arc(6, 0)} ${X(31)},${Y(BASE + 19)}`} />
      <path d={`M${X(19)},${Y(BASE + 19)} ${arc(6, 1)} ${X(31)},${Y(BASE + 19)}`} strokeDasharray="8 8" />
      {/* Restricted area, backboard, rim */}
      <path d={`M${X(21)},${Y(RIM.y)} ${arc(4, 0)} ${X(29)},${Y(RIM.y)}`} />
      <line x1={X(22)} x2={X(28)} y1={Y(BASE + 4)} y2={Y(BASE + 4)} strokeWidth={3} />
      <circle cx={X(RIM.x)} cy={Y(RIM.y)} r={0.75 * S} />
      {/* 3-point line */}
      <path d={`M${X(3)},${Y(BASE)} L${X(3)},${Y(CORNER_Y)} ${arc(23.75, 0)} ${X(47)},${Y(CORNER_Y)} L${X(47)},${Y(BASE)}`} />
    </g>
  );
}

function pct(made: number, att: number) {
  return att ? `${((made / att) * 100).toFixed(1)}%` : '—';
}

export function ShotChart({ athleteId, name }: { athleteId: string; name: string }) {
  const [state, setState] = useState<{ id: string; data: PlayerShots | null } | null>(null);
  const [view, setView] = useState<'heat' | 'dots'>('heat');

  useEffect(() => {
    let current = true;
    fetchPlayerShots(athleteId)
      .then(data => { if (current) setState({ id: athleteId, data }); })
      .catch(() => { if (current) setState({ id: athleteId, data: null }); });
    return () => { current = false; };
  }, [athleteId]);

  const data = state?.id === athleteId ? state.data : undefined;
  const onCourt = useMemo(() => (data?.shots ?? []).filter(s => s.y <= TOP - 0.5), [data]);
  const hexes = useMemo(() => buildHexes(onCourt), [onCourt]);
  const zones = useMemo(() => {
    const totals = Object.fromEntries(ZONES.map(z => [z.key, { fgm: 0, fga: 0 }])) as Record<ZoneKey, { fgm: number; fga: number }>;
    for (const s of data?.shots ?? []) { const t = totals[zoneOf(s)]; t.fga++; if (s.made) t.fgm++; }
    return totals;
  }, [data]);

  if (data === undefined) return <Loading label="Loading shot chart..." />;
  if (data === null) return <Empty>The shot chart couldn't be loaded. Please try again soon.</Empty>;
  if (data.shots.length === 0) return <Empty>No shots yet this regular season.</Empty>;

  const total = data.shots.length;
  const made = data.shots.filter(s => s.made).length;
  const most = Math.max(...hexes.map(h => h.attempts));
  const offChart = total - onCourt.length;

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="text-xl font-bold">Shot Chart</h2>
          <p className="text-sm text-muted-foreground">
            {total} shots · {made} made ({pct(made, total)}) · {data.games} {data.games === 1 ? 'game' : 'games'} this regular season
          </p>
        </div>
        <div className="flex rounded-full border p-1 text-sm" role="group" aria-label="Shot chart view">
          {([['heat', 'Heatmap'], ['dots', 'Makes & misses']] as const).map(([v, label]) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => setView(v)}
              className={`rounded-full px-3 py-1 font-medium transition-colors ${view === v ? 'bg-brand text-white' : 'text-muted-foreground hover:text-foreground'}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="mx-auto w-full max-w-[560px]">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="block h-auto w-full rounded-xl border bg-card text-muted-foreground"
          role="img"
          aria-label={`${name}'s shot chart: ${total} shots this season. The zone table below lists the numbers.`}
        >
          <Court />
          {view === 'heat'
            ? hexes.map(h => (
                <path
                  key={`${h.x},${h.y}`}
                  d={hexPath(h.x, h.y, HEX * 0.96 * Math.max(0.45, Math.sqrt(Math.min(1, h.attempts / Math.max(2, most * 0.5)))))}
                  fill={BUCKETS[bucket(h.diff)].color}
                  fillOpacity={0.92}
                />
              ))
            : onCourt.map((s, i) => s.made ? (
                <circle key={i} cx={X(s.x)} cy={Y(s.y)} r={5} fill="var(--brand-text)" fillOpacity={0.8} />
              ) : (
                <path key={i} d={`M${X(s.x) - 4},${Y(s.y) - 4}l8,8m0,-8l-8,8`} stroke="oklch(0.62 0.21 30)" strokeWidth={2.2} strokeOpacity={0.75} />
              ))}
        </svg>

        {view === 'heat' ? (
          <div className="mt-3 flex flex-col items-center gap-2 text-xs text-muted-foreground">
            <div className="flex flex-wrap justify-center gap-x-3 gap-y-1">
              {BUCKETS.map(b => (
                <span key={b.label} className="inline-flex items-center gap-1.5">
                  <span className="size-3 rounded-sm" style={{ background: b.color }} aria-hidden="true" />
                  {b.label}
                </span>
              ))}
            </div>
            <p className="text-balance text-center">
              Bigger hexagons mean more shots from that spot. Color compares shooting near each spot with the league average there.
            </p>
          </div>
        ) : (
          <div className="mt-3 flex justify-center gap-4 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-full" style={{ background: 'var(--brand-text)' }} aria-hidden="true" />Made</span>
            <span className="inline-flex items-center gap-1.5"><span className="font-bold" style={{ color: 'oklch(0.62 0.21 30)' }} aria-hidden="true">×</span>Missed</span>
          </div>
        )}
      </div>

      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full border-collapse text-xs sm:text-sm" aria-label="Shooting by zone">
          <thead>
            <tr className="border-b text-xs text-muted-foreground">
              <th scope="col" className="px-3 py-2.5 text-left font-medium">Zone</th>
              <th scope="col" className="whitespace-nowrap px-3 py-2.5 text-right font-medium">FGM-FGA</th>
              <th scope="col" className="px-3 py-2.5 text-right font-medium">FG%</th>
              <th scope="col" className="px-3 py-2.5 text-right font-medium">League</th>
              <th scope="col" className="hidden px-3 py-2.5 text-right font-medium sm:table-cell">Share of shots</th>
            </tr>
          </thead>
          <tbody>
            {ZONES.map(z => {
              const t = zones[z.key];
              const diff = t.fga ? t.fgm / t.fga - LEAGUE.pct[z.key] : 0;
              return (
                <tr key={z.key} className="border-b last:border-0">
                  <th scope="row" className="px-3 py-2.5 text-left font-medium">
                    <span className="inline-flex items-center gap-2">
                      <span className="size-2.5 shrink-0 rounded-sm" style={{ background: t.fga >= 10 ? BUCKETS[bucket(diff)].color : 'transparent', border: '1px solid var(--border)' }} aria-hidden="true" />
                      {z.label}
                    </span>
                  </th>
                  <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">{t.fgm}-{t.fga}</td>
                  <td className="px-3 py-2.5 text-right font-semibold tabular-nums">{pct(t.fgm, t.fga)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-muted-foreground">{(LEAGUE.pct[z.key] * 100).toFixed(1)}%</td>
                  <td className="hidden px-3 py-2.5 text-right tabular-nums text-muted-foreground sm:table-cell">{pct(t.fga, total)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <p className="text-xs text-muted-foreground">
        Shot locations from ESPN play-by-play, rounded to the nearest foot. League averages from {LEAGUE.games} games through {LEAGUE.updated}.
        {offChart > 0 && ` ${offChart} ${offChart === 1 ? 'shot' : 'shots'} from too far out to fit on the court ${offChart === 1 ? "isn't" : "aren't"} drawn on the court but ${offChart === 1 ? 'is' : 'are'} in the table.`}
        {data.missingGames > 0 && ` ${data.missingGames} ${data.missingGames === 1 ? 'game' : 'games'} couldn't be loaded and ${data.missingGames === 1 ? 'is' : 'are'} left out.`}
      </p>
    </section>
  );
}
