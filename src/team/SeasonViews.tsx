import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Activity, Bookmark, ChevronDown, SlidersHorizontal, X as Close } from 'lucide-react';
import { removeGroup, saveGroup, useSaved } from '../saved';
import { BAD, DivergingBar, FaceStack, GOOD, SeasonChart, Sparkline, TeamLogo } from './visuals';
import { Card, Empty, Photo } from '../components/kit';
import type { BoxLine, TeamGame, TeamSeason } from '../teamSeason';
import {
  NO_FILTER, filterGames, playerTotals, rating, togetherStats, unitStats, verifiedCount,
  type GameFilter, type PlayerSeason, type UnitStats,
} from '../teamStats';

/* ---------- Shared pieces ---------- */

const headshot = (id: string) => `https://a.espncdn.com/i/headshots/nba/players/full/${id}.png`;
const one = (x: number) => x.toFixed(1);
const pct = (m: number, a: number) => (a > 0 ? `${((m / a) * 100).toFixed(1)}%` : '—');
/** +1.2 / −1.2 / 0.0, with values that round to zero shown without a sign. */
const signed = (x: number | null, digits = 1) => {
  if (x === null) return '—';
  const r = Math.round(x * 10 ** digits) / 10 ** digits;
  return `${r > 0 ? '+' : r < 0 ? '−' : ''}${Math.abs(r).toFixed(digits)}`;
};
const shortDate = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/New_York' });
const lastName = (name: string) => {
  const parts = name.split(' ');
  const suffix = /^(jr\.?|sr\.?|ii|iii|iv)$/i;
  return parts.length > 1 && suffix.test(parts.at(-1)!) ? parts.at(-2)! : parts.at(-1)!;
};

function Segmented<T extends string | number>({ label, value, options, onChange }: {
  label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void;
}) {
  return (
    <div className="flex w-fit flex-wrap rounded-full border bg-card p-1 text-sm" role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <button
          key={String(v)}
          type="button"
          aria-pressed={value === v}
          onClick={() => onChange(v)}
          className={`rounded-full px-3 py-1 font-medium transition-colors ${value === v ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground'}`}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 rounded-xl border bg-card p-4">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-display text-2xl font-semibold tabular-nums">{value}</dd>
      {sub && <dd className="text-xs text-muted-foreground">{sub}</dd>}
    </div>
  );
}

/* ---------- Filters ---------- */

export function FilterBar({ season, filter, onChange }: { season: TeamSeason; filter: GameFilter; onChange: (f: GameFilter) => void }) {
  const opponents = useMemo(() => {
    const map = new Map<string, string>();
    for (const g of season.games) map.set(g.opp.id, g.opp.abbr);
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [season]);
  const [open, setOpen] = useState(false);
  const shown = filterGames(season.games, filter);
  const active = JSON.stringify(filter) !== JSON.stringify(NO_FILTER);
  const count = [filter.location !== 'all', filter.result !== 'all', filter.last, filter.opponent].filter(Boolean).length;
  return (
    <Card className="flex flex-col gap-3 p-3 sm:p-4">
      {/* Phones: one Filters button; wider screens show every control. */}
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(o => !o)}
        className="flex items-center justify-between gap-2 rounded-full px-1 text-sm font-medium sm:hidden"
      >
        <span className="inline-flex items-center gap-2">
          <SlidersHorizontal className="size-4" aria-hidden="true" />
          Filters{count ? ` (${count})` : ''}
        </span>
        <ChevronDown className={`size-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      <div className={`${open ? 'flex' : 'hidden'} flex-wrap items-center gap-2 sm:flex`}>
        <Segmented label="Home or away" value={filter.location} options={[['all', 'All'], ['home', 'Home'], ['away', 'Away']]} onChange={location => onChange({ ...filter, location })} />
        <Segmented label="Result" value={filter.result} options={[['all', 'All'], ['wins', 'Wins'], ['losses', 'Losses']]} onChange={result => onChange({ ...filter, result })} />
        <Segmented label="Most recent games" value={filter.last ?? 0} options={[[0, 'Season'], [5, 'Last 5'], [10, 'Last 10'], [20, 'Last 20']]} onChange={last => onChange({ ...filter, last: last || null })} />
        <label className="relative">
          <span className="sr-only">Opponent</span>
          <select
            value={filter.opponent ?? ''}
            onChange={e => onChange({ ...filter, opponent: e.target.value || null })}
            className="h-9 appearance-none rounded-full border bg-card pl-3 pr-8 text-sm font-medium"
          >
            <option value="">All opponents</option>
            {opponents.map(([id, abbr]) => <option key={id} value={id}>vs {abbr}</option>)}
          </select>
          <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        </label>
      </div>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <span>
          {shown.length} of {season.games.length} games · {shown.filter(g => g.win).length}-{shown.filter(g => !g.win).length}
        </span>
        {active && <button type="button" onClick={() => onChange(NO_FILTER)} className="font-medium text-foreground underline underline-offset-4">Clear filters</button>}
      </p>
    </Card>
  );
}

/* ---------- Box score ---------- */

function BoxTable({ title, lines }: { title: string; lines: BoxLine[] }) {
  const played = lines.filter(b => b.min > 0).sort((a, b) => Number(b.starter) - Number(a.starter) || b.min - a.min);
  const cell = 'whitespace-nowrap px-2.5 py-2 text-right tabular-nums';
  const tot = played.reduce((t, b) => { for (const k of ['pts', 'reb', 'ast', 'stl', 'blk', 'tov', 'fgm', 'fga', 'tpm', 'tpa', 'ftm', 'fta'] as const) t[k] += b[k]; return t; },
    { pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, tov: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, fta: 0 });
  return (
    <div className="flex flex-col gap-2">
      <h4 className="text-sm font-semibold">{title}</h4>
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full text-xs sm:text-sm" aria-label={`${title} box score`}>
          <thead className="bg-muted text-muted-foreground">
            <tr>
              <th scope="col" className="sticky left-0 bg-muted px-3 py-2 text-left font-medium">Player</th>
              {['MIN', 'PTS', 'REB', 'AST', 'STL', 'BLK', 'TO', 'FG', '3P', 'FT', '+/-'].map(h => <th key={h} scope="col" className="px-2.5 py-2 text-right font-medium">{h}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y">
            {played.map(b => (
              <tr key={b.id}>
                <th scope="row" className="sticky left-0 whitespace-nowrap bg-card px-3 py-2 text-left font-medium">
                  <Link to={`/players/${b.id}`} className="hover:underline">{b.name}</Link>
                  {b.starter && <span className="ml-1.5 text-[10px] text-muted-foreground">S</span>}
                </th>
                <td className={cell}>{b.min}</td>
                <td className={`${cell} font-semibold`}>{b.pts}</td>
                <td className={cell}>{b.reb}</td>
                <td className={cell}>{b.ast}</td>
                <td className={cell}>{b.stl}</td>
                <td className={cell}>{b.blk}</td>
                <td className={cell}>{b.tov}</td>
                <td className={cell}>{b.fgm}-{b.fga}</td>
                <td className={cell}>{b.tpm}-{b.tpa}</td>
                <td className={cell}>{b.ftm}-{b.fta}</td>
                <td className={cell}>{signed(b.pm, 0)}</td>
              </tr>
            ))}
            <tr className="bg-muted font-semibold">
              <th scope="row" className="sticky left-0 bg-muted px-3 py-2 text-left">Team</th>
              <td className={cell} />
              <td className={cell}>{tot.pts}</td><td className={cell}>{tot.reb}</td><td className={cell}>{tot.ast}</td>
              <td className={cell}>{tot.stl}</td><td className={cell}>{tot.blk}</td><td className={cell}>{tot.tov}</td>
              <td className={cell}>{tot.fgm}-{tot.fga}</td><td className={cell}>{tot.tpm}-{tot.tpa}</td><td className={cell}>{tot.ftm}-{tot.fta}</td>
              <td className={cell} />
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ---------- Games ---------- */

export function GamesView({ season, filter, teamAbbr, accent }: { season: TeamSeason; filter: GameFilter; teamAbbr: string; accent: string }) {
  const [open, setOpen] = useState<string | null>(null);
  const games = filterGames(season.games, filter);
  if (!games.length) return <Empty>No games match these filters.</Empty>;
  const pf = games.reduce((s, g) => s + g.pts, 0) / games.length;
  const pa = games.reduce((s, g) => s + g.oppPts, 0) / games.length;
  return (
    <div className="flex flex-col gap-5">
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Record" value={`${games.filter(g => g.win).length}-${games.filter(g => !g.win).length}`} />
        <Stat label="Points per game" value={one(pf)} />
        <Stat label="Allowed per game" value={one(pa)} />
        <Stat label="Average margin" value={<span style={{ color: pf - pa >= 0 ? GOOD : BAD }}>{signed(pf - pa)}</span>} />
      </dl>
      <SeasonChart games={games} accent={accent} />
      <ul className="flex flex-col gap-2" aria-label="Games">
        {[...games].reverse().map(g => {
          const isOpen = open === g.id;
          return (
            <li key={g.id} className="rounded-xl border bg-card">
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpen(isOpen ? null : g.id)}
                className="flex w-full items-center gap-3 px-4 py-3 text-left"
              >
                <span className="relative shrink-0">
                  <TeamLogo abbr={g.opp.abbr} className="size-9" />
                  <span className="absolute -bottom-1 -right-1 flex size-4 items-center justify-center rounded-full text-[9px] font-bold text-white ring-2 ring-card" style={{ background: g.win ? GOOD : BAD }}>{g.win ? 'W' : 'L'}</span>
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-medium">{g.home ? 'vs' : '@'} {g.opp.name}</span>
                  <span className="text-xs text-muted-foreground">{shortDate(g.date)}{g.overtime ? ` · ${g.overtime > 1 ? `${g.overtime}OT` : 'OT'}` : ''}</span>
                </span>
                <span className="hidden w-20 sm:block" aria-hidden="true">
                  <span className="block h-1.5 rounded-full" style={{ width: `${Math.min(100, (Math.abs(g.pts - g.oppPts) / 30) * 100)}%`, background: g.win ? GOOD : BAD, marginLeft: 'auto' }} />
                </span>
                <span className="font-display text-lg font-semibold tabular-nums">{g.pts}-{g.oppPts}</span>
                <ChevronDown className={`size-4 shrink-0 text-muted-foreground transition-transform ${isOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
              </button>
              {isOpen && (
                <div className="flex flex-col gap-4 border-t p-3 sm:p-4">
                  <BoxTable title={teamAbbr} lines={g.players} />
                  <BoxTable title={g.opp.abbr} lines={g.oppPlayers} />
                  <Link to={`/games/${g.id}`} className="w-fit text-sm font-medium underline underline-offset-4">Open game page</Link>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ---------- Players ---------- */

type SortKey = 'min' | 'pts' | 'reb' | 'ast' | 'stl' | 'blk' | 'tov' | 'fg' | 'tp' | 'ft' | 'pm' | 'gp';

export function PlayersView({ season, filter }: { season: TeamSeason; filter: GameFilter }) {
  const [mode, setMode] = useState<'pg' | 'tot'>('pg');
  const [sort, setSort] = useState<SortKey>('pts');
  const [picked, setPicked] = useState<string | null>(null);
  const games = useMemo(() => filterGames(season.games, filter), [season, filter]);
  const players = useMemo(() => playerTotals(games), [games]);
  if (!games.length) return <Empty>No games match these filters.</Empty>;
  const per = (p: PlayerSeason, v: number) => (mode === 'pg' ? v / p.gp : v);
  const value = (p: PlayerSeason, k: SortKey): number => {
    if (k === 'fg') return p.fga ? p.fgm / p.fga : -1;
    if (k === 'tp') return p.tpa ? p.tpm / p.tpa : -1;
    if (k === 'ft') return p.fta ? p.ftm / p.fta : -1;
    if (k === 'gp') return p.gp;
    return per(p, p[k]);
  };
  const rows = [...players].sort((a, b) => value(b, sort) - value(a, sort));
  const cols: [SortKey, string][] = [['gp', 'GP'], ['min', 'MIN'], ['pts', 'PTS'], ['reb', 'REB'], ['ast', 'AST'], ['stl', 'STL'], ['blk', 'BLK'], ['tov', 'TO'], ['fg', 'FG%'], ['tp', '3P%'], ['ft', 'FT%'], ['pm', '+/-']];
  const show = (p: PlayerSeason, k: SortKey) => {
    if (k === 'fg') return pct(p.fgm, p.fga);
    if (k === 'tp') return pct(p.tpm, p.tpa);
    if (k === 'ft') return pct(p.ftm, p.fta);
    if (k === 'gp') return p.gp;
    if (k === 'pm') return signed(per(p, p.pm), mode === 'pg' ? 1 : 0);
    return mode === 'pg' ? one(per(p, p[k])) : Math.round(p[k]);
  };
  const chosen = players.find(p => p.id === picked);
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented label="Per game or totals" value={mode} options={[['pg', 'Per game'], ['tot', 'Totals']]} onChange={setMode} />
        <p className="text-xs text-muted-foreground">Tap a name for the profile, or Dive for on/off, partners and game log.</p>
      </div>
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full text-xs sm:text-sm" aria-label="Player stats in these games">
          <thead className="bg-muted text-muted-foreground">
            <tr>
              <th scope="col" className="sticky left-0 bg-muted px-3 py-2.5 text-left font-medium">Player</th>
              {cols.map(([k, label]) => (
                <th key={k} scope="col" className="px-2.5 py-2.5 text-right font-medium" aria-sort={sort === k ? 'descending' : 'none'}>
                  <button type="button" onClick={() => setSort(k)} className={sort === k ? 'text-foreground underline underline-offset-4' : ''}>{label}</button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map(p => (
              <tr key={p.id} className={picked === p.id ? 'bg-muted' : ''}>
                <th scope="row" className="sticky left-0 bg-card px-3 py-2 text-left font-medium">
                  <span className="flex items-center gap-2 whitespace-nowrap">
                    <Link to={`/players/${p.id}`} className="flex items-center gap-2 hover:underline">
                      <Photo sources={[headshot(p.id)]} alt="" className="size-7 rounded-full bg-muted object-cover" />
                      {p.name}
                    </Link>
                    <button
                      type="button"
                      onClick={() => setPicked(p.id)}
                      aria-pressed={picked === p.id}
                      aria-label={`Deep dive: ${p.name}`}
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold transition-colors ${picked === p.id ? 'border-brand-text bg-brand text-white' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}
                    >
                      <Activity className="size-3" aria-hidden="true" />Dive
                    </button>
                  </span>
                </th>
                {cols.map(([k]) => <td key={k} className={`whitespace-nowrap px-2.5 py-2 text-right tabular-nums ${sort === k ? 'font-semibold' : ''}`}>{show(p, k)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {chosen && <PlayerDeepDive season={season} games={games} player={chosen} onClose={() => setPicked(null)} />}
    </div>
  );
}

/** Team ratings with a player (or group) on the court vs off, as paired bars plus the net swing. */
function OnOff({ on, off, label }: { on: UnitStats; off: UnitStats; label: string }) {
  const group = label.startsWith('Group');
  const onLabel = group ? 'Together' : 'On court', offLabel = group ? 'Apart' : 'Off court';
  const diff = rating.net(on) !== null && rating.net(off) !== null ? rating.net(on)! - rating.net(off)! : null;
  // Ratings sit around 100-125; bars show where each lands between 90 and 135.
  const scale = (v: number | null) => (v === null ? 0 : Math.max(4, Math.min(100, ((v - 90) / 45) * 100)));
  const metrics: { name: string; on: number | null; off: number | null; lowerBetter?: boolean }[] = [
    { name: 'Offense', on: rating.off(on), off: rating.off(off) },
    { name: 'Defense', on: rating.def(on), off: rating.def(off), lowerBetter: true },
  ];
  return (
    <div className="flex flex-col gap-4" role="group" aria-label={label}>
      <div className="flex flex-wrap items-center gap-4 rounded-2xl border bg-card p-4">
        <div className="flex flex-col">
          <span className="font-display text-4xl font-bold tabular-nums leading-none" style={{ color: diff === null ? undefined : diff >= 0 ? GOOD : BAD }}>{signed(diff)}</span>
          <span className="mt-1 text-xs text-muted-foreground">net rating swing</span>
        </div>
        <p className="min-w-40 flex-1 text-sm">
          {diff === null ? 'Not enough minutes yet.' : <>The team is <span className="font-semibold">{signed(Math.abs(diff)).replace(/^[+−]/, '')} points per 100 possessions {diff >= 0 ? 'better' : 'worse'}</span> {group ? 'with this group together' : 'with this player on the court'}.</>}
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {metrics.map(m => (
          <div key={m.name} className="flex flex-col gap-2 rounded-2xl border bg-card p-4">
            <div className="flex items-baseline justify-between">
              <span className="text-sm font-semibold">{m.name}</span>
              <span className="text-[11px] text-muted-foreground">per 100 possessions{m.lowerBetter ? ' · lower is better' : ''}</span>
            </div>
            {([[onLabel, m.on, true], [offLabel, m.off, false]] as const).map(([name, v, isOn]) => {
              const better = m.on !== null && m.off !== null && (m.lowerBetter ? m.on < m.off : m.on > m.off);
              return (
                <div key={name} className="grid grid-cols-[5.5rem_1fr_3rem] items-center gap-2 text-xs">
                  <span className="text-muted-foreground">{name}</span>
                  <span className="h-2.5 rounded-full bg-muted">
                    <span className="block h-full rounded-full" style={{ width: `${scale(v)}%`, background: isOn ? (better ? GOOD : BAD) : 'color-mix(in oklch, var(--foreground) 35%, transparent)' }} />
                  </span>
                  <span className="text-right font-semibold tabular-nums">{v === null ? '—' : one(v)}</span>
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <p className="text-xs tabular-nums text-muted-foreground">
        {onLabel}: {Math.round(rating.minutes(on))} min, {signed(on.pf - on.pa, 0)} · {offLabel}: {Math.round(rating.minutes(off))} min, {signed(off.pf - off.pa, 0)}
      </p>
    </div>
  );
}

function PlayerDeepDive({ season, games, player, onClose }: { season: TeamSeason; games: TeamGame[]; player: PlayerSeason; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  // Bring the deep dive into view whenever a player is picked.
  useEffect(() => { box.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, [player.id]);
  const names = useNames(season);
  const verified = games.filter(g => g.verified);
  const { on, off } = togetherStats(games, [player.id]);
  const partners = unitStats(verified, 2)
    .filter(u => u.players.includes(player.id) && rating.minutes(u) >= 30)
    .sort((a, b) => (rating.net(b) ?? -99) - (rating.net(a) ?? -99));
  const lineups = unitStats(verified, 5)
    .filter(u => u.players.includes(player.id) && rating.minutes(u) >= 10)
    .sort((a, b) => b.secs - a.secs).slice(0, 5);
  const log = games.map(g => ({ g, b: g.players.find(p => p.id === player.id) })).filter(x => x.b && x.b.min > 0).reverse();
  return (
    <div ref={box} className="scroll-mt-4"><Card className="flex flex-col gap-6 p-4 sm:p-6" >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-4">
          <Photo sources={[headshot(player.id)]} alt="" className="size-16 rounded-full bg-muted object-cover sm:size-20" />
          <div className="flex flex-col gap-1">
            <h3 className="font-display text-2xl font-bold">{player.name}</h3>
            <p className="text-sm text-muted-foreground">
              {player.gp} games in this view · {one(player.pts / player.gp)} PTS · {one(player.reb / player.gp)} REB · {one(player.ast / player.gp)} AST
            </p>
            <Link to={`/players/${player.id}`} className="w-fit text-sm font-medium underline underline-offset-4">Full profile</Link>
          </div>
        </div>
        <button type="button" onClick={onClose} aria-label="Close deep dive" className="rounded-full border p-1.5 hover:bg-muted"><Close className="size-4" /></button>
      </div>

      <section className="flex flex-col gap-3">
        <h4 className="font-semibold">On and off the court</h4>
        <OnOff on={on} off={off} label={`${player.name} on and off`} />
      </section>

      <section className="flex flex-col gap-3">
        <h4 className="font-semibold">Best partners</h4>
        {partners.length ? (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {partners.slice(0, 6).map(u => {
              const other = u.players.find(id => id !== player.id)!;
              const net = rating.net(u);
              return (
                <li key={other} className="flex flex-col items-center gap-2 rounded-2xl border bg-card p-3 text-center">
                  <Link to={`/players/${other}`} className="flex w-full flex-col items-center gap-2 hover:underline">
                    <Photo sources={[headshot(other)]} alt="" className="size-14 rounded-full bg-muted object-cover" />
                    <span className="w-full truncate text-sm font-medium">{names.get(other) ?? other}</span>
                  </Link>
                  <span className="font-display text-xl font-bold tabular-nums" style={{ color: net === null ? undefined : net >= 0 ? GOOD : BAD }}>{signed(net)}</span>
                  <DivergingBar value={net} />
                  <span className="text-[11px] tabular-nums text-muted-foreground">{Math.round(rating.minutes(u))} min together</span>
                </li>
              );
            })}
          </ul>
        ) : <p className="text-sm text-muted-foreground">Not enough shared minutes yet (30+ needed).</p>}
        <p className="text-xs text-muted-foreground">Net rating (points per 100 possessions) when both are on the court.</p>
      </section>

      {lineups.length > 0 && (
        <section className="flex flex-col gap-3">
          <h4 className="font-semibold">Most-used lineups with this player</h4>
          <UnitCards units={lineups} names={names} compact />
        </section>
      )}

      <section className="flex flex-col gap-3">
        <h4 className="font-semibold">Game log</h4>
        {log.length >= 3 && (
          <div className="flex flex-col gap-1 rounded-2xl border bg-card p-4">
            <div className="flex items-baseline justify-between text-xs text-muted-foreground">
              <span>Points by game</span>
              <span>dashed line = average {one(player.pts / player.gp)}</span>
            </div>
            <Sparkline values={[...log].reverse().map(x => x.b!.pts)} label={`${player.name} points by game`} />
          </div>
        )}
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full text-xs sm:text-sm" aria-label={`${player.name} game log`}>
            <thead className="bg-muted text-muted-foreground">
              <tr>
                {['Date', 'Opp', 'Result', 'MIN', 'PTS', 'REB', 'AST', 'FG', '3P', '+/-'].map((h, i) => <th key={h} scope="col" className={`px-2.5 py-2 font-medium ${i < 3 ? 'text-left' : 'text-right'}`}>{h}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y">
              {log.map(({ g, b }) => (
                <tr key={g.id}>
                  <td className="whitespace-nowrap px-2.5 py-2">{shortDate(g.date)}</td>
                  <td className="whitespace-nowrap px-2.5 py-2">{g.home ? 'vs' : '@'} {g.opp.abbr}</td>
                  <td className="whitespace-nowrap px-2.5 py-2">{g.win ? 'W' : 'L'} {g.pts}-{g.oppPts}</td>
                  <td className="px-2.5 py-2 text-right tabular-nums">{b!.min}</td>
                  <td className="px-2.5 py-2 text-right font-semibold tabular-nums">{b!.pts}</td>
                  <td className="px-2.5 py-2 text-right tabular-nums">{b!.reb}</td>
                  <td className="px-2.5 py-2 text-right tabular-nums">{b!.ast}</td>
                  <td className="whitespace-nowrap px-2.5 py-2 text-right tabular-nums">{b!.fgm}-{b!.fga}</td>
                  <td className="whitespace-nowrap px-2.5 py-2 text-right tabular-nums">{b!.tpm}-{b!.tpa}</td>
                  <td className="px-2.5 py-2 text-right tabular-nums">{signed(b!.pm, 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <CoverageNote games={games} />
    </Card></div>
  );
}

/* ---------- Lineups ---------- */

function useNames(season: TeamSeason) {
  return useMemo(() => {
    const map = new Map<string, string>();
    for (const g of season.games) for (const p of g.players) map.set(p.id, p.name);
    return map;
  }, [season]);
}

function UnitCard({ u, names, compact = false }: { u: UnitStats; names: Map<string, string>; compact?: boolean }) {
  const net = rating.net(u);
  const off = rating.off(u), def = rating.def(u);
  return (
    <li className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
      <div className="flex items-center justify-between gap-3">
        <FaceStack ids={u.players} names={names} size={u.players.length >= 5 ? 34 : 40} />
        <div className="flex flex-col items-end">
          <span className="font-display text-2xl font-bold tabular-nums leading-none" style={{ color: net === null ? undefined : net >= 0 ? GOOD : BAD }}>{signed(net)}</span>
          <span className="mt-1 text-[10px] uppercase tracking-wider text-muted-foreground">Net rating</span>
        </div>
      </div>
      <p className="text-sm font-medium leading-snug">
        {u.players.map((id, i) => (
          <span key={id}>{i > 0 && ' · '}<Link to={`/players/${id}`} className="hover:underline">{lastName(names.get(id) ?? id)}</Link></span>
        ))}
      </p>
      <DivergingBar value={net} label={`Net rating ${signed(net)}`} />
      {!compact && (
        <dl className="grid grid-cols-4 gap-2 text-center">
          {[
            ['Min', String(Math.round(rating.minutes(u)))],
            ['+/-', signed(u.pf - u.pa, 0)],
            ['Off', off === null ? '—' : one(off)],
            ['Def', def === null ? '—' : one(def)],
          ].map(([k, v]) => (
            <div key={k} className="flex flex-col rounded-lg bg-muted px-1 py-1.5">
              <dd className="text-sm font-semibold tabular-nums">{v}</dd>
              <dt className="order-first text-[10px] uppercase tracking-wider text-muted-foreground">{k}</dt>
            </div>
          ))}
        </dl>
      )}
      {compact && <p className="text-xs tabular-nums text-muted-foreground">{Math.round(rating.minutes(u))} min · {signed(u.pf - u.pa, 0)} · {u.games} games</p>}
    </li>
  );
}

function UnitCards({ units, names, compact }: { units: UnitStats[]; names: Map<string, string>; compact?: boolean }) {
  return (
    <ul className={`grid gap-3 sm:grid-cols-2 ${compact ? '' : 'lg:grid-cols-3'}`}>
      {units.map(u => <UnitCard key={u.players.join()} u={u} names={names} compact={compact} />)}
    </ul>
  );
}

const MIN_DEFAULT: Record<2 | 3 | 5, number> = { 5: 20, 3: 50, 2: 100 };

export function LineupsView({ season, filter, team }: { season: TeamSeason; filter: GameFilter; team: string }) {
  const [size, setSize] = useState<2 | 3 | 5>(5);
  const [minMinutes, setMinMinutes] = useState<number | null>(null);
  const [sort, setSort] = useState<'net' | 'min' | 'pm' | 'off' | 'def'>('net');
  const [group, setGroup] = useState<string[]>([]);
  const [count, setCount] = useState(6);
  const savedGroups = useSaved().groups.filter(g => g.team === team);
  const names = useNames(season);
  const games = useMemo(() => filterGames(season.games, filter), [season, filter]);
  const units = useMemo(() => unitStats(games, size), [games, size]);
  if (!games.length) return <Empty>No games match these filters.</Empty>;
  if (!verifiedCount(games)) return <Empty>None of these games have verified lineup data yet.</Empty>;
  const floor = minMinutes ?? MIN_DEFAULT[size];
  const key = (u: UnitStats) => sort === 'net' ? rating.net(u) ?? -999 : sort === 'min' ? u.secs : sort === 'pm' ? u.pf - u.pa : sort === 'off' ? rating.off(u) ?? -999 : -(rating.def(u) ?? 999);
  const shown = units.filter(u => rating.minutes(u) >= floor).sort((a, b) => key(b) - key(a));
  const roster = [...new Set(games.filter(g => g.verified).flatMap(g => g.stints.flatMap(s => s.players)))]
    .map(id => ({ id, secs: games.reduce((t, g) => t + (g.verified ? g.stints.filter(s => s.players.includes(id)).reduce((x, s) => x + s.secs, 0) : 0), 0) }))
    .sort((a, b) => b.secs - a.secs);
  const together = group.length ? togetherStats(games, group) : null;
  const toggle = (id: string) => setGroup(g => (g.includes(id) ? g.filter(x => x !== id) : g.length >= 5 ? g : [...g, id]));
  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <Segmented label="Group size" value={size} options={[[5, '5-man'], [3, '3-man'], [2, '2-man']]} onChange={v => { setSize(v); setMinMinutes(null); setCount(6); }} />
          <Segmented label="Sort by" value={sort} options={[['net', 'Net'], ['min', 'Minutes'], ['pm', '+/-'], ['off', 'Offense'], ['def', 'Defense']]} onChange={setSort} />
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            Min. minutes
            <input
              type="number" min={0} step={5} inputMode="numeric"
              value={floor}
              onChange={e => setMinMinutes(Math.max(0, Number(e.target.value) || 0))}
              className="h-9 w-20 rounded-full border bg-card px-3 text-base text-foreground sm:text-sm"
            />
          </label>
        </div>
        {!shown.length ? <Empty>No {size}-man groups have {floor}+ minutes in these games. Try a lower minimum.</Empty> : sort === 'net' && shown.length >= 8 ? (
          <>
            <h4 className="flex items-center gap-2 font-semibold"><span className="size-2 rounded-full" style={{ background: GOOD }} />Best {size}-man {size === 2 ? 'duos' : size === 3 ? 'units' : 'lineups'}</h4>
            <UnitCards units={shown.slice(0, Math.min(count, shown.length - 3))} names={names} />
            <h4 className="flex items-center gap-2 font-semibold"><span className="size-2 rounded-full" style={{ background: BAD }} />Struggling</h4>
            <UnitCards units={shown.slice(-3).reverse()} names={names} />
          </>
        ) : (
          <UnitCards units={shown.slice(0, count)} names={names} />
        )}
        {shown.length - 3 > count && sort === 'net' || shown.length > count && sort !== 'net' ? (
          <button type="button" onClick={() => setCount(c => c + 9)} className="w-fit rounded-full border px-4 py-1.5 text-sm font-medium hover:bg-muted">
            Show more ({shown.length - count - (sort === 'net' && shown.length >= 8 ? 3 : 0)} left)
          </button>
        ) : null}
        <p className="text-xs text-muted-foreground">
          Off and Def are points scored and allowed per 100 possessions; net rating is the difference. Small samples swing a lot, so the minimum minutes filter matters.
        </p>
      </section>

      <section className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h3 className="text-lg font-bold">Analyze any group</h3>
          <p className="text-sm text-muted-foreground">Pick 1 to 5 players to see how the team does when they're all on the court together.</p>
        </div>
        {savedGroups.length > 0 && (
          <div className="flex flex-col gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Your saved groups</span>
            <ul className="flex flex-wrap gap-2">
              {savedGroups.map(g => (
                <li key={g.id} className="inline-flex items-center gap-1 rounded-full border bg-card py-1 pl-1 pr-1">
                  <button type="button" onClick={() => setGroup(g.players)} className="inline-flex items-center gap-2 rounded-full pr-1 text-sm font-medium hover:underline">
                    <FaceStack ids={g.players} names={names} size={24} />
                    {g.names.map(lastName).join(' · ')}
                  </button>
                  <button type="button" onClick={() => removeGroup(g.id)} aria-label={`Remove saved group ${g.names.join(', ')}`} className="rounded-full p-1 text-muted-foreground hover:bg-muted hover:text-foreground">
                    <Close className="size-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          {roster.map(({ id }) => {
            const on = group.includes(id);
            return (
              <button
                key={id}
                type="button"
                aria-pressed={on}
                onClick={() => toggle(id)}
                className={`inline-flex items-center gap-2 rounded-full border py-1 pl-1 pr-3 text-sm font-medium transition-colors ${on ? 'border-brand-text bg-brand text-white' : 'bg-card hover:bg-muted'}`}
              >
                <Photo sources={[headshot(id)]} alt="" className="size-6 rounded-full bg-muted object-cover" />
                {lastName(names.get(id) ?? id)}
              </button>
            );
          })}
        </div>
        {group.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {savedGroups.some(g => g.players.join() === [...group].sort().join()) ? (
              <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground"><Bookmark className="size-4 fill-current" aria-hidden="true" />Saved on this device</span>
            ) : (
              <button type="button" onClick={() => saveGroup(team, group, group.map(id => names.get(id) ?? id))} className="inline-flex items-center gap-1.5 rounded-full border bg-card px-3 py-1.5 text-sm font-medium hover:bg-muted">
                <Bookmark className="size-4" aria-hidden="true" />Save this group
              </button>
            )}
            <button type="button" onClick={() => setGroup([])} className="text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground">Clear</button>
          </div>
        )}
        {together ? (
          together.on.secs > 0
            ? <OnOff on={together.on} off={together.off} label={`Group: ${group.map(id => names.get(id)).join(', ')}`} />
            : <Empty>These players haven't shared the court in these games.</Empty>
        ) : null}
      </section>
      <CoverageNote games={games} />
    </div>
  );
}

function CoverageNote({ games }: { games: TeamGame[] }) {
  const v = verifiedCount(games);
  return (
    <p className="text-xs text-muted-foreground">
      Box scores are ESPN's official numbers. Lineup and on/off numbers are rebuilt from the play-by-play and use {v} of {games.length} games:
      the ones where the rebuild matched every player's minutes and plus-minus in the official box score exactly.
      {v < games.length && ' The rest are left out rather than risk showing wrong lineup numbers.'}
    </p>
  );
}

