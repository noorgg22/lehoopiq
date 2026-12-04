import { useMemo, useState } from 'react';
import { BoxTable } from '../components/BoxScore';
import { ShotChart } from '../components/ShotChart';
import { headshotUrl, logoUrl } from '../team/color';
import type { BoxLine } from '../teamSeason';
import { biggestRuns, flow, gameLength, parseBox, type EspnPlay, type LiveSummary } from './live';

export interface CenterTeam { id: string; abbr: string; name: string; color: string; score: number; linescores: string[] }

function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void }) {
  return (
    <div className="flex w-fit flex-wrap rounded-full border bg-card p-1 text-sm" role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}
          className={`rounded-full px-3 py-1 font-medium transition-colors ${value === v ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground'}`}>{text}</button>
      ))}
    </div>
  );
}

const periodName = (p: number) => (p <= 4 ? `Q${p}` : p === 5 ? 'OT' : `${p - 4}OT`);

function Linescore({ home, away }: { home: CenterTeam; away: CenterTeam }) {
  const n = Math.max(4, home.linescores.length, away.linescores.length);
  const cols = Array.from({ length: n }, (_, i) => i);
  return (
    <div className="overflow-x-auto rounded-2xl border bg-card">
      <table className="w-full text-sm" aria-label="Score by quarter">
        <thead className="text-xs text-muted-foreground">
          <tr>
            <th scope="col" className="px-4 py-2.5 text-left font-medium">Team</th>
            {cols.map(i => <th key={i} scope="col" className="px-2 py-2.5 text-right font-medium">{periodName(i + 1)}</th>)}
            <th scope="col" className="px-4 py-2.5 text-right font-medium">T</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {[away, home].map(t => (
            <tr key={t.id}>
              <th scope="row" className="px-4 py-2.5 text-left">
                <span className="flex items-center gap-2 font-semibold"><img src={logoUrl(t.abbr)} alt="" className="size-6 object-contain" />{t.abbr}</span>
              </th>
              {cols.map(i => <td key={i} className="px-2 py-2.5 text-right tabular-nums text-muted-foreground">{t.linescores[i] ?? '–'}</td>)}
              <td className="px-4 py-2.5 text-right font-display text-lg font-bold tabular-nums">{t.score}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Win probability (or score margin) across the game, shaded in each team's color. */
function FlowChart({ summary, home, away, live }: { summary: LiveSummary; home: CenterTeam; away: CenterTeam; live: boolean }) {
  const points = useMemo(() => flow(summary), [summary]);
  const hasWin = points.some(p => p.homeWin !== null);
  const [mode, setMode] = useState<'win' | 'margin'>('win');
  const [hover, setHover] = useState<number | null>(null);
  const view = hasWin ? mode : 'margin';
  if (points.length < 2) return null;
  const periods = Math.max(4, ...points.map(p => p.period));
  const T = gameLength(periods);
  const W = 1000, H = 260, mid = H / 2;
  const maxMargin = Math.max(10, ...points.map(p => Math.abs(p.margin)));
  const series = points.filter(p => view === 'margin' || p.homeWin !== null);
  const yOf = (p: (typeof points)[number]) => (view === 'win' ? H - (p.homeWin ?? 0.5) * H : mid - (p.margin / maxMargin) * (mid - 6));
  const x = (t: number) => (t / T) * W;
  const line = series.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${yOf(p).toFixed(1)}`).join('');
  const area = `${line}L${x(series.at(-1)!.t).toFixed(1)},${mid}L${x(series[0].t).toFixed(1)},${mid}Z`;
  const last = series.at(-1)!;
  const shown = hover !== null ? series[hover] : last;
  const label = (p: (typeof points)[number]) => view === 'win'
    ? `${(p.homeWin ?? 0.5) >= 0.5 ? home.abbr : away.abbr} ${Math.round(Math.max(p.homeWin ?? 0.5, 1 - (p.homeWin ?? 0.5)) * 100)}% to win`
    : p.margin === 0 ? 'Tied' : `${p.margin > 0 ? home.abbr : away.abbr} by ${Math.abs(p.margin)}`;
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const t = ((e.clientX - box.left) / box.width) * T;
    let best = 0;
    series.forEach((p, i) => { if (Math.abs(p.t - t) < Math.abs(series[best].t - t)) best = i; });
    setHover(best);
  };
  return (
    <div className="flex flex-col gap-3 rounded-2xl border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Game flow</h3>
        {hasWin && <Segmented label="Chart" value={mode} options={[['win', 'Win chance'], ['margin', 'Score margin']]} onChange={setMode} />}
      </div>
      <p className="text-sm" aria-live="polite">
        <span className="font-semibold">{label(shown)}</span>
        <span className="text-muted-foreground"> · {periodName(shown.period)} {shown.clock}{hover === null && live ? ' · live' : ''}</span>
      </p>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-44 w-full touch-none sm:h-56" role="img"
        aria-label={`Game flow chart. ${label(last)}.`} onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
        <defs>
          <clipPath id="gc-top"><rect x="0" y="0" width={W} height={mid} /></clipPath>
          <clipPath id="gc-bottom"><rect x="0" y={mid} width={W} height={mid} /></clipPath>
        </defs>
        {Array.from({ length: periods - 1 }, (_, i) => gameLength(i + 1)).map(t => (
          <line key={t} x1={x(t)} x2={x(t)} y1={0} y2={H} stroke="currentColor" strokeOpacity={0.12} vectorEffect="non-scaling-stroke" />
        ))}
        <line x1={0} x2={W} y1={mid} y2={mid} stroke="currentColor" strokeOpacity={0.3} strokeDasharray="4 6" vectorEffect="non-scaling-stroke" />
        <path d={area} fill={home.color} fillOpacity={0.35} clipPath="url(#gc-top)" />
        <path d={area} fill={away.color} fillOpacity={0.35} clipPath="url(#gc-bottom)" />
        <path d={line} fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        {hover !== null && <line x1={x(shown.t)} x2={x(shown.t)} y1={0} y2={H} stroke="currentColor" strokeOpacity={0.5} vectorEffect="non-scaling-stroke" />}
      </svg>
      <div className="flex justify-between text-[11px] font-medium text-muted-foreground">
        {Array.from({ length: periods }, (_, i) => <span key={i}>{periodName(i + 1)}</span>)}
      </div>
      <div className="flex justify-between text-[11px] text-muted-foreground">
        <span className="flex items-center gap-1"><span className="size-2 rounded-full" style={{ background: away.color }} />{away.abbr} below</span>
        <span className="flex items-center gap-1">{home.abbr} above<span className="size-2 rounded-full" style={{ background: home.color }} /></span>
      </div>
    </div>
  );
}

function PlayByPlay({ plays, home, away, live }: { plays: EspnPlay[]; home: CenterTeam; away: CenterTeam; live: boolean }) {
  const [filter, setFilter] = useState<string>('all');
  const [count, setCount] = useState(30);
  const periods = [...new Set(plays.map(p => p.period?.number ?? 1))].sort((a, b) => a - b);
  const abbrOf = (id?: string) => (id === home.id ? home.abbr : id === away.id ? away.abbr : null);
  const list = plays
    .filter(p => filter === 'all' || (filter === 'scoring' ? p.scoringPlay : String(p.period?.number) === filter))
    .filter(p => !/^(substitution|end period|end game)$/i.test(p.type?.text ?? ''));
  const ordered = live || filter === 'scoring' ? [...list].reverse() : list;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Play-by-play</h3>
        <Segmented label="Show" value={filter} options={[['all', 'All'], ['scoring', 'Scoring'], ...periods.map(p => [String(p), periodName(p)] as const)]} onChange={v => { setFilter(v); setCount(30); }} />
      </div>
      <ol className="divide-y rounded-2xl border bg-card">
        {ordered.slice(0, count).map(p => {
          const abbr = abbrOf(p.team?.id);
          return (
            <li key={p.id} className={`grid grid-cols-[3.25rem_1.75rem_1fr_auto] items-center gap-2 px-3 py-2 text-sm ${p.scoringPlay ? '' : 'text-muted-foreground'}`}>
              <span className="text-xs tabular-nums">{periodName(p.period?.number ?? 1)} {p.clock?.displayValue}</span>
              {abbr ? <img src={logoUrl(abbr)} alt={abbr} className="size-6 object-contain" /> : <span />}
              <span className={p.scoringPlay ? 'font-medium text-foreground' : ''}>{p.text}</span>
              <span className={`whitespace-nowrap text-xs tabular-nums ${p.scoringPlay ? 'font-semibold text-foreground' : ''}`}>{p.awayScore}-{p.homeScore}</span>
            </li>
          );
        })}
      </ol>
      {ordered.length > count && (
        <button type="button" onClick={() => setCount(c => c + 50)} className="w-fit rounded-full border px-4 py-1.5 text-sm font-medium hover:bg-muted">Show more ({ordered.length - count} left)</button>
      )}
    </div>
  );
}

/** Shot chart for either team, or one player, in this game. */
function GameShots({ gameId, home, away, box, plays }: { gameId: string; home: CenterTeam; away: CenterTeam; box: Record<string, BoxLine[]>; plays: number }) {
  const [teamId, setTeamId] = useState(away.id);
  const [player, setPlayer] = useState('');
  const team = teamId === home.id ? home : away;
  const shooters = (box[teamId] ?? []).filter(p => p.fga > 0).sort((a, b) => b.fga - a.fga);
  const picked = shooters.find(p => p.id === player);
  const source = `game:${gameId}:${teamId}${picked ? `:${picked.id}` : ''}`;
  const controls = (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <Segmented label="Team" value={teamId} options={[[away.id, away.abbr], [home.id, home.abbr]]} onChange={v => { setTeamId(v); setPlayer(''); }} />
      <select value={picked ? picked.id : ''} onChange={e => setPlayer(e.target.value)} aria-label="Player"
        className="h-9 max-w-[16rem] rounded-full border bg-card px-3 text-sm font-medium">
        <option value="">Whole team</option>
        {shooters.map(p => <option key={p.id} value={p.id}>{p.name} ({p.fgm}/{p.fga})</option>)}
      </select>
    </div>
  );
  return (
    <ShotChart
      key={`${source}:${plays}`}
      source={source}
      title="Shot charts"
      period="this game"
      defaultView="dots"
      controls={controls}
      name={`${picked ? picked.name : team.name} shot chart for this game`}
      share={{
        title: picked ? picked.name : team.name,
        subtitle: `${away.abbr} ${away.score}, ${home.abbr} ${home.score} · this game`,
        image: picked ? headshotUrl(picked.id) : logoUrl(team.abbr),
        imageIsLogo: !picked,
      }}
    />
  );
}

/** Everything for a game in progress or finished: score by quarter, game flow, runs, box scores and play-by-play. */
export function GameCenter({ gameId, summary, home, away, live }: { gameId: string; summary: LiveSummary; home: CenterTeam; away: CenterTeam; live: boolean }) {
  const box = useMemo(() => parseBox(summary), [summary]);
  const runs = useMemo(() => biggestRuns(summary, [away.id, home.id]), [summary, away.id, home.id]);
  const team = (id: string) => (id === home.id ? home : away);
  return (
    <div className="flex flex-col gap-6">
      <Linescore home={home} away={away} />
      <FlowChart summary={summary} home={home} away={away} live={live} />
      {runs.some(r => r.points >= 6) && (
        <div className="grid gap-3 sm:grid-cols-2">
          {runs.filter(r => r.points >= 6).map(r => (
            <div key={r.teamId} className="relative flex items-center gap-3 overflow-hidden rounded-2xl border bg-card p-4 pl-5">
              <span className="absolute inset-y-0 left-0 w-1.5" style={{ background: team(r.teamId).color }} aria-hidden="true" />
              <img src={logoUrl(team(r.teamId).abbr)} alt="" className="size-10 object-contain" />
              <div className="flex flex-col">
                <span className="font-display text-2xl font-bold tabular-nums">{r.points}-{r.allowed} run</span>
                <span className="text-xs text-muted-foreground">{team(r.teamId).abbr}'s biggest · {periodName(r.period)} {r.startClock}–{r.endClock}</span>
              </div>
            </div>
          ))}
        </div>
      )}
      <GameShots gameId={gameId} home={home} away={away} box={box} plays={live ? Math.floor((summary.plays?.length ?? 0) / 25) : 0} />
      <div className="flex flex-col gap-4">
        <h3 className="font-semibold">Box score{live ? ' (live)' : ''}</h3>
        {box[away.id] && <BoxTable title={away.name} lines={box[away.id]} />}
        {box[home.id] && <BoxTable title={home.name} lines={box[home.id]} />}
      </div>
      <PlayByPlay plays={summary.plays ?? []} home={home} away={away} live={live} />
    </div>
  );
}
