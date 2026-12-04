import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, X as Close } from 'lucide-react';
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
const signed = (x: number | null, digits = 1) => (x === null ? '—' : `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x).toFixed(digits)}`);
const shortDate = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/New_York' });
const lastName = (name: string) => {
  const parts = name.split(' ');
  const suffix = /^(jr\.?|sr\.?|ii|iii|iv)$/i;
  return parts.length > 1 && suffix.test(parts.at(-1)!) ? parts.at(-2)! : parts.at(-1)!;
};
const netClass = (x: number | null) => (x === null ? '' : x >= 2 ? 'text-brand-text' : x <= -2 ? 'text-[rgb(239_96_86)]' : '');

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
  const shown = filterGames(season.games, filter);
  const active = JSON.stringify(filter) !== JSON.stringify(NO_FILTER);
  return (
    <Card className="flex flex-col gap-3 p-4">
      <div className="flex flex-wrap items-center gap-2">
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

export function GamesView({ season, filter, teamAbbr }: { season: TeamSeason; filter: GameFilter; teamAbbr: string }) {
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
        <Stat label="Average margin" value={signed(pf - pa)} />
      </dl>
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
                <span className={`flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white ${g.win ? 'bg-[rgb(46_178_116)]' : 'bg-[rgb(239_96_86)]'}`}>{g.win ? 'W' : 'L'}</span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-medium">{g.home ? 'vs' : '@'} {g.opp.name}</span>
                  <span className="text-xs text-muted-foreground">{shortDate(g.date)}{g.overtime ? ` · ${g.overtime > 1 ? `${g.overtime}OT` : 'OT'}` : ''}</span>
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
        <p className="text-xs text-muted-foreground">Tap a player for a deep dive.</p>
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
                  <button type="button" onClick={() => setPicked(p.id)} className="flex items-center gap-2 whitespace-nowrap hover:underline">
                    <Photo sources={[headshot(p.id)]} alt="" className="size-7 rounded-full bg-muted object-cover" />
                    {p.name}
                  </button>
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

function OnOff({ on, off, label }: { on: UnitStats; off: UnitStats; label: string }) {
  const rows: [string, (u: UnitStats) => string][] = [
    ['Minutes', u => Math.round(rating.minutes(u)).toString()],
    ['Offensive rating', u => (rating.off(u) === null ? '—' : one(rating.off(u)!))],
    ['Defensive rating', u => (rating.def(u) === null ? '—' : one(rating.def(u)!))],
    ['Net rating', u => signed(rating.net(u))],
    ['Plus-minus', u => signed(u.pf - u.pa, 0)],
    ['Effective FG%', u => (rating.efg(u) === null ? '—' : `${(rating.efg(u)! * 100).toFixed(1)}%`)],
  ];
  const diff = rating.net(on) !== null && rating.net(off) !== null ? rating.net(on)! - rating.net(off)! : null;
  return (
    <div className="flex flex-col gap-2">
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full text-sm" aria-label={label}>
          <thead className="bg-muted text-xs text-muted-foreground">
            <tr>
              <th scope="col" className="px-4 py-2.5 text-left font-medium"> </th>
              <th scope="col" className="px-4 py-2.5 text-right font-medium">{label.startsWith('Group') ? 'Together' : 'On court'}</th>
              <th scope="col" className="px-4 py-2.5 text-right font-medium">{label.startsWith('Group') ? 'Not together' : 'Off court'}</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map(([name, f]) => (
              <tr key={name}>
                <th scope="row" className="px-4 py-2 text-left font-medium">{name}</th>
                <td className="px-4 py-2 text-right tabular-nums">{f(on)}</td>
                <td className="px-4 py-2 text-right tabular-nums text-muted-foreground">{f(off)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {diff !== null && (
        <p className="text-sm">
          The team is <span className={`font-semibold ${netClass(diff)}`}>{signed(diff)} points per 100 possessions</span> {diff >= 0 ? 'better' : 'worse'} {label.startsWith('Group') ? 'with this group together' : 'with this player on the court'}.
        </p>
      )}
    </div>
  );
}

function PlayerDeepDive({ season, games, player, onClose }: { season: TeamSeason; games: TeamGame[]; player: PlayerSeason; onClose: () => void }) {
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
    <Card className="flex flex-col gap-6 p-4 sm:p-6" >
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
          <ul className="flex flex-col gap-2">
            {partners.slice(0, 6).map(u => {
              const other = u.players.find(id => id !== player.id)!;
              return (
                <li key={other} className="flex items-center gap-3 rounded-xl border bg-card px-3 py-2">
                  <Photo sources={[headshot(other)]} alt="" className="size-8 rounded-full bg-muted object-cover" />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{names.get(other) ?? other}</span>
                  <span className="text-xs tabular-nums text-muted-foreground">{Math.round(rating.minutes(u))} min</span>
                  <span className={`w-16 text-right font-semibold tabular-nums ${netClass(rating.net(u))}`}>{signed(rating.net(u))}</span>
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
          <UnitTable units={lineups} names={names} />
        </section>
      )}

      <section className="flex flex-col gap-3">
        <h4 className="font-semibold">Game log</h4>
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
    </Card>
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

function UnitTable({ units, names }: { units: UnitStats[]; names: Map<string, string> }) {
  return (
    <div className="overflow-x-auto rounded-xl border">
      <table className="w-full text-xs sm:text-sm" aria-label="Lineups">
        <thead className="bg-muted text-muted-foreground">
          <tr>
            {['Players', 'NET', 'MIN', '+/-', 'OFF', 'DEF', 'GP', 'eFG%'].map((h, i) => <th key={h} scope="col" className={`px-2.5 py-2 font-medium ${i ? 'text-right' : 'text-left'}`}>{h}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y">
          {units.map(u => (
            <tr key={u.players.join()}>
              <th scope="row" className="min-w-48 px-2.5 py-2 text-left font-medium">
                {u.players.map(id => lastName(names.get(id) ?? id)).join(' · ')}
              </th>
              <td className={`px-2.5 py-2 text-right font-semibold tabular-nums ${netClass(rating.net(u))}`}>{signed(rating.net(u))}</td>
              <td className="px-2.5 py-2 text-right tabular-nums">{Math.round(rating.minutes(u))}</td>
              <td className="px-2.5 py-2 text-right tabular-nums">{signed(u.pf - u.pa, 0)}</td>
              <td className="px-2.5 py-2 text-right tabular-nums">{rating.off(u) === null ? '—' : one(rating.off(u)!)}</td>
              <td className="px-2.5 py-2 text-right tabular-nums">{rating.def(u) === null ? '—' : one(rating.def(u)!)}</td>
              <td className="px-2.5 py-2 text-right tabular-nums">{u.games}</td>
              <td className="px-2.5 py-2 text-right tabular-nums">{rating.efg(u) === null ? '—' : `${(rating.efg(u)! * 100).toFixed(1)}%`}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const MIN_DEFAULT: Record<2 | 3 | 5, number> = { 5: 20, 3: 50, 2: 100 };

export function LineupsView({ season, filter }: { season: TeamSeason; filter: GameFilter }) {
  const [size, setSize] = useState<2 | 3 | 5>(5);
  const [minMinutes, setMinMinutes] = useState<number | null>(null);
  const [sort, setSort] = useState<'net' | 'min' | 'pm' | 'off' | 'def'>('net');
  const [group, setGroup] = useState<string[]>([]);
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
          <Segmented label="Group size" value={size} options={[[5, '5-man'], [3, '3-man'], [2, '2-man']]} onChange={v => { setSize(v); setMinMinutes(null); }} />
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
        {shown.length ? <UnitTable units={shown.slice(0, 25)} names={names} /> : <Empty>No {size}-man groups have {floor}+ minutes in these games. Try a lower minimum.</Empty>}
        <p className="text-xs text-muted-foreground">
          OFF and DEF are points scored and allowed per 100 possessions; NET is the difference. Small samples swing a lot, so the minimum minutes filter matters.
          {shown.length > 25 && ` Showing the top 25 of ${shown.length}.`}
        </p>
      </section>

      <section className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h3 className="text-lg font-bold">Analyze any group</h3>
          <p className="text-sm text-muted-foreground">Pick 1 to 5 players to see how the team does when they're all on the court together.</p>
        </div>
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

