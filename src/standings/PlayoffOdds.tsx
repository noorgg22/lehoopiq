import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, Empty, Loading } from '../components/kit';
import { logoUrl } from '../team/color';
import { colorForAbbr } from '../team/teamColors';
import { fetchOdds, oddsText, type Odds } from './odds';

type Metric = 'playoffs' | 'top6' | 'confFinals' | 'finals' | 'title';
const METRICS: readonly (readonly [Metric, string, string])[] = [
  ['playoffs', 'Playoffs', 'Make the playoffs (top 6, or through the play-in)'],
  ['top6', 'Top 6', 'Finish top 6 and skip the play-in'],
  ['confFinals', 'Conf finals', 'Reach the conference finals'],
  ['finals', 'Finals', 'Reach the NBA Finals'],
  ['title', 'Title', 'Win the championship'],
];

export function PlayoffOdds({ conf }: { conf: 'East' | 'West' }) {
  const [odds, setOdds] = useState<Odds | null | undefined>(undefined);
  const [metric, setMetric] = useState<Metric>('playoffs');
  useEffect(() => {
    let current = true;
    fetchOdds().then(o => { if (current) setOdds(o); }).catch(() => { if (current) setOdds(null); });
    return () => { current = false; };
  }, []);
  if (odds === undefined) return <Loading label="Simulating the season..." />;
  if (odds === null) return <Empty>The playoff odds couldn't be loaded. Please try again soon.</Empty>;

  const rows = odds.teams.filter(t => t.conf === conf).sort((a, b) => b[metric] - a[metric] || b.projW - a.projW);
  const max = Math.max(...rows.map(t => t[metric]), 0.01);
  const label = METRICS.find(m => m[0] === metric)!;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <div className="-mx-1 flex overflow-x-auto px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <div className="flex w-fit shrink-0 rounded-full border bg-card p-1 text-sm" role="group" aria-label="Odds to show">
            {METRICS.map(([v, text]) => (
              <button key={v} type="button" aria-pressed={metric === v} onClick={() => setMetric(v)}
                className={`whitespace-nowrap rounded-full px-3 py-1 font-medium transition-colors ${metric === v ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground'}`}>{text}</button>
            ))}
          </div>
        </div>
        <p className="text-sm text-muted-foreground">Chance to {label[2].charAt(0).toLowerCase() + label[2].slice(1)}.</p>
      </div>
      <Card className="divide-y">
        {rows.map((t, i) => {
          return (
            <Link key={t.id} to={`/teams/${t.abbr.toLowerCase()}`} className="grid grid-cols-[1.5rem_2rem_minmax(0,6.5rem)_1fr_3.25rem] items-center gap-2 px-3 py-2.5 transition-colors hover:bg-muted sm:grid-cols-[1.5rem_2rem_minmax(0,12rem)_1fr_4rem] sm:gap-3 sm:px-4">
              <span className="text-xs tabular-nums text-muted-foreground">{i + 1}</span>
              <img src={logoUrl(t.abbr)} alt="" className="size-7 object-contain" />
              <span className="flex min-w-0 flex-col leading-tight">
                <span className="truncate font-semibold">{t.abbr}<span className="hidden font-medium sm:inline"> · {t.name}</span></span>
                <span className="text-[11px] tabular-nums text-muted-foreground">{t.w}-{t.l} · proj {Math.round(t.projW)} wins</span>
              </span>
              <span className="h-2.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                <span className="block h-full rounded-full" style={{ width: `${Math.max(1.5, (t[metric] / max) * 100)}%`, background: colorForAbbr(t.abbr) }} />
              </span>
              <span className="text-right font-display text-base font-bold tabular-nums">{oddsText(t[metric])}</span>
            </Link>
          );
        })}
      </Card>
      <p className="text-xs leading-relaxed text-muted-foreground">
        From {odds.sims.toLocaleString()} simulated seasons: the {odds.remaining} games left, then the play-in and every playoff series, using the same team ratings as our game lines.
        Each simulation also varies how good every team really is, more for teams with fewer games played.
        Ties in the standings are broken at random rather than by the NBA's tiebreak rules. "Proj" is the average number of wins.
        Updated {new Date(odds.updated).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}.
      </p>
    </div>
  );
}
