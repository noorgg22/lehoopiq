import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Flame, Snowflake } from 'lucide-react';
import { Card, Empty, Loading } from '../components/kit';
import { logoUrl } from '../team/color';
import { fetchPlayerLog, form, split, type LogGame, type PlayerLog, type Split } from './form';

type Stat = 'pts' | 'reb' | 'ast' | 'tpm' | 'pm';
const STATS: readonly (readonly [Stat, string])[] = [['pts', 'Points'], ['reb', 'Rebounds'], ['ast', 'Assists'], ['tpm', '3s made'], ['pm', '+/-']];

const one = (v: number) => v.toFixed(1);
const pct = (v: number | null) => (v === null ? '—' : `${(v * 100).toFixed(1)}%`);
const signed = (v: number, digits = 1) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(digits)}`;
const day = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/New_York' });
const vs = (g: LogGame) => `${g.home ? 'vs' : '@'} ${g.opp}`;

function Delta({ now, base, digits = 1 }: { now: number; base: number; digits?: number }) {
  const d = now - base;
  if (Math.abs(d) < 0.05) return <span className="text-xs text-muted-foreground">even</span>;
  return <span className={`text-xs font-semibold ${d > 0 ? 'text-[rgb(46_178_116)]' : 'text-[rgb(239_96_86)]'}`}>{d > 0 ? '▲' : '▼'} {Math.abs(d).toFixed(digits)}</span>;
}

function FormCard({ games, name }: { games: LogGame[]; name: string }) {
  const f = form(games);
  if (!f) return null;
  const { last5, season, label } = f;
  const first = name.split(' ')[0];
  return (
    <Card className="flex flex-col gap-4 p-5">
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="text-lg font-bold">Last 5 games</h3>
        {label === 'Hot' && <span className="inline-flex items-center gap-1 rounded-full bg-[rgb(239_96_86)] px-2.5 py-0.5 text-xs font-bold uppercase tracking-wide text-white"><Flame className="size-3.5" aria-hidden="true" /> Hot</span>}
        {label === 'Cold' && <span className="inline-flex items-center gap-1 rounded-full bg-[rgb(56_132_230)] px-2.5 py-0.5 text-xs font-bold uppercase tracking-wide text-white"><Snowflake className="size-3.5" aria-hidden="true" /> Cold</span>}
      </div>
      <dl className="grid grid-cols-3 gap-3 sm:grid-cols-5">
        {([['PTS', last5.pts, season.pts], ['REB', last5.reb, season.reb], ['AST', last5.ast, season.ast], ['3PM', last5.tpm, season.tpm], ['MIN', last5.min, season.min]] as const).map(([k, now, base]) => (
          <div key={k} className="flex flex-col gap-0.5">
            <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{k}</dt>
            <dd className="font-display text-2xl font-bold tabular-nums">{one(now)}</dd>
            <dd><Delta now={now} base={base} /></dd>
          </div>
        ))}
      </dl>
      <p className="text-sm text-muted-foreground">
        {first} is averaging {one(last5.pts)} points over his last 5, {Math.abs(last5.pts - season.pts) < 0.05 ? 'right at' : `${one(Math.abs(last5.pts - season.pts))} ${last5.pts > season.pts ? 'above' : 'below'}`} his season average of {one(season.pts)}.
        Arrows compare each number with his season average.
      </p>
    </Card>
  );
}

function GameChart({ games, color }: { games: LogGame[]; color: string }) {
  const [stat, setStat] = useState<Stat>('pts');
  const [picked, setPicked] = useState<number | null>(null);
  const values = games.map(g => g[stat]);
  const avg = values.reduce((a, b) => a + b, 0) / values.length;
  const top = Math.max(...values, 1), bottom = Math.min(...values, 0);
  const range = top - bottom || 1;
  const zero = (top / range) * 100; // % from the top where 0 sits
  const sel = picked !== null ? games[picked] : games[games.length - 1];
  const label = STATS.find(s => s[0] === stat)![1];
  return (
    <Card className="flex flex-col gap-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-lg font-bold">Game by game</h3>
        <div className="-mx-1 flex overflow-x-auto px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <div className="flex w-fit shrink-0 rounded-full border bg-card p-1 text-sm" role="group" aria-label="Stat to chart">
            {STATS.map(([v, text]) => (
              <button key={v} type="button" aria-pressed={stat === v} onClick={() => setStat(v)}
                className={`whitespace-nowrap rounded-full px-3 py-1 font-medium transition-colors ${stat === v ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground'}`}>{text}</button>
            ))}
          </div>
        </div>
      </div>
      <div className="relative h-44 sm:h-56" role="img" aria-label={`${label} in each of his ${games.length} games this season. Average ${one(avg)}.`}>
        <div className="absolute inset-x-0 border-t border-dashed border-muted-foreground/60" style={{ top: `${((top - avg) / range) * 100}%` }}>
          <span className="absolute -top-5 right-0 rounded bg-card px-1 text-[11px] font-semibold text-muted-foreground">avg {one(avg)}</span>
        </div>
        {bottom < 0 && <div className="absolute inset-x-0 border-t border-border" style={{ top: `${zero}%` }} />}
        <div className="absolute inset-0 flex items-stretch gap-[2px]">
          {games.map((g, i) => {
            const v = g[stat];
            const h = (Math.abs(v) / range) * 100;
            const on = sel === g;
            return (
              <button key={g.id} type="button" onClick={() => setPicked(i)} onMouseEnter={() => setPicked(i)} aria-label={`${day(g.date)} ${vs(g)}: ${v} ${label.toLowerCase()}`}
                className="relative min-w-0 flex-1">
                <span className="absolute inset-x-0 rounded-[3px] transition-opacity" style={{
                  top: v >= 0 ? `${zero - h}%` : `${zero}%`, height: `${Math.max(h, 0.8)}%`,
                  background: g.won ? color : 'var(--muted-foreground)', opacity: on ? 1 : g.won ? 0.75 : 0.4,
                  outline: on ? '2px solid var(--foreground)' : 'none', outlineOffset: 1,
                }} />
              </button>
            );
          })}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <span className="flex items-center gap-3 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: color }} /> Win</span>
          <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-muted-foreground opacity-50" /> Loss</span>
        </span>
        <Link to={`/games/${sel.id}`} className="flex w-full items-center gap-3 rounded-xl border px-3 py-2 transition-colors hover:bg-muted sm:w-auto">
          <img src={logoUrl(sel.opp)} alt="" className="size-7 shrink-0 object-contain" />
          <span className="flex flex-col leading-tight">
            <span className="whitespace-nowrap font-medium">{day(sel.date)} {vs(sel)} <span className={`font-semibold ${sel.won ? 'text-[rgb(46_178_116)]' : 'text-[rgb(239_96_86)]'}`}>{sel.won ? 'W' : 'L'} {sel.score[0]}-{sel.score[1]}</span></span>
            <span className="whitespace-nowrap text-xs tabular-nums text-muted-foreground">{sel.pts} pts · {sel.reb} reb · {sel.ast} ast · {sel.tpm} 3s · {sel.pm > 0 ? `+${sel.pm}` : sel.pm}</span>
          </span>
        </Link>
      </div>
    </Card>
  );
}

function Splits({ games }: { games: LogGame[] }) {
  const rows: [string, Split | null][] = [
    ['Season', split(games)],
    ['Last 10', split(games.slice(-10))],
    ['Home', split(games.filter(g => g.home))],
    ['Away', split(games.filter(g => !g.home))],
    ['Wins', split(games.filter(g => g.won))],
    ['Losses', split(games.filter(g => !g.won))],
  ];
  const starts = games.filter(g => g.starter).length;
  if (starts > 0 && starts < games.length) rows.push(['Starting', split(games.filter(g => g.starter))], ['Off the bench', split(games.filter(g => !g.starter))]);
  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-lg font-bold">Splits</h3>
      <Card className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-sm">
          <thead className="text-xs text-muted-foreground">
            <tr className="border-b">{['', 'GP', 'MIN', 'PTS', 'REB', 'AST', 'FG%', '3P%', '+/-'].map(h => <th key={h} scope="col" className="px-3 py-2.5 text-right font-medium first:text-left">{h}</th>)}</tr>
          </thead>
          <tbody className="divide-y tabular-nums">
            {rows.filter((r): r is [string, Split] => r[1] !== null).map(([name, s], i) => (
              <tr key={name} className={i === 0 ? 'font-semibold' : ''}>
                <th scope="row" className="whitespace-nowrap px-3 py-2.5 text-left font-medium">{name}</th>
                <td className="px-3 py-2.5 text-right">{s.gp}</td>
                <td className="px-3 py-2.5 text-right">{one(s.min)}</td>
                <td className="px-3 py-2.5 text-right">{one(s.pts)}</td>
                <td className="px-3 py-2.5 text-right">{one(s.reb)}</td>
                <td className="px-3 py-2.5 text-right">{one(s.ast)}</td>
                <td className="px-3 py-2.5 text-right">{pct(s.fg)}</td>
                <td className="px-3 py-2.5 text-right">{pct(s.three)}</td>
                <td className="px-3 py-2.5 text-right">{signed(s.pm)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </section>
  );
}

function GameLog({ games }: { games: LogGame[] }) {
  const [all, setAll] = useState(false);
  const newest = [...games].reverse();
  const shown = all ? newest : newest.slice(0, 10);
  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-lg font-bold">Game log</h3>
      <Card className="overflow-x-auto">
        <table className="w-full min-w-[680px] text-sm">
          <thead className="text-xs text-muted-foreground">
            <tr className="border-b">{['Date', 'Opp', 'Result', 'MIN', 'PTS', 'REB', 'AST', 'FG', '3P', 'FT', 'STL', 'BLK', 'TO', '+/-'].map(h => <th key={h} scope="col" className="px-2.5 py-2.5 text-right font-medium first:text-left [&:nth-child(2)]:text-left [&:nth-child(3)]:text-left">{h}</th>)}</tr>
          </thead>
          <tbody className="divide-y tabular-nums">
            {shown.map(g => (
              <tr key={g.id} className="transition-colors hover:bg-muted">
                <td className="whitespace-nowrap px-2.5 py-2"><Link to={`/games/${g.id}`} className="font-medium hover:underline">{day(g.date)}</Link></td>
                <td className="whitespace-nowrap px-2.5 py-2"><span className="flex items-center gap-1.5"><span className="w-4 text-xs text-muted-foreground">{g.home ? 'vs' : '@'}</span><img src={logoUrl(g.opp)} alt="" className="size-5 object-contain" />{g.opp}</span></td>
                <td className="whitespace-nowrap px-2.5 py-2"><span className={`font-semibold ${g.won ? 'text-[rgb(46_178_116)]' : 'text-[rgb(239_96_86)]'}`}>{g.won ? 'W' : 'L'}</span> {g.score[0]}-{g.score[1]}</td>
                <td className="px-2.5 py-2 text-right">{g.min}</td>
                <td className="px-2.5 py-2 text-right font-semibold">{g.pts}</td>
                <td className="px-2.5 py-2 text-right">{g.reb}</td>
                <td className="px-2.5 py-2 text-right">{g.ast}</td>
                <td className="px-2.5 py-2 text-right">{g.fgm}-{g.fga}</td>
                <td className="px-2.5 py-2 text-right">{g.tpm}-{g.tpa}</td>
                <td className="px-2.5 py-2 text-right">{g.ftm}-{g.fta}</td>
                <td className="px-2.5 py-2 text-right">{g.stl}</td>
                <td className="px-2.5 py-2 text-right">{g.blk}</td>
                <td className="px-2.5 py-2 text-right">{g.tov}</td>
                <td className="px-2.5 py-2 text-right">{g.pm > 0 ? `+${g.pm}` : g.pm}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      {games.length > 10 && (
        <button type="button" onClick={() => setAll(!all)} className="w-fit rounded-full border px-4 py-1.5 text-sm font-medium transition-colors hover:bg-muted">
          {all ? 'Show the last 10' : `Show all ${games.length} games`}
        </button>
      )}
    </section>
  );
}

export function SeasonForm({ id, name, color }: { id: string; name: string; color: string }) {
  const [log, setLog] = useState<{ id: string; data: PlayerLog | null } | null>(null);
  useEffect(() => {
    let current = true;
    fetchPlayerLog(id).then(d => { if (current) setLog({ id, data: d }); }).catch(() => { if (current) setLog({ id, data: null }); });
    return () => { current = false; };
  }, [id]);
  if (!log || log.id !== id) return <Loading label="Loading his season..." />;
  if (!log.data) return <Empty>This season's games couldn't be loaded. Please try again soon.</Empty>;
  const { games, onoff } = log.data;
  if (!games.length) return <Empty>He hasn't played a regular season game yet this season.</Empty>;
  return (
    <section className="flex flex-col gap-6">
      <FormCard games={games} name={name} />
      <GameChart games={games} color={color} />
      {onoff && onoff.offMinutes >= 120 && (
        <Card className="flex flex-col gap-2 p-5">
          <h3 className="text-lg font-bold">With him on the floor</h3>
          <p className="text-sm text-muted-foreground">
            {onoff.team} outscores opponents by <span className="font-semibold text-foreground">{signed(onoff.onNet)}</span> points per 100 possessions with him on the court
            and <span className="font-semibold text-foreground">{signed(onoff.offNet)}</span> with him off: a <span className="font-semibold text-foreground">{signed(onoff.onNet - onoff.offNet)}</span> swing
            over {Math.round(onoff.onMinutes)} minutes on and {Math.round(onoff.offMinutes)} off.
          </p>
        </Card>
      )}
      <Splits games={games} />
      <GameLog games={games} />
    </section>
  );
}
