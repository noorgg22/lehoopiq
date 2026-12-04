import { Link } from 'react-router-dom';
import picksData from '../data/picks.json';

/**
 * Our season record from src/data/picks.json: every line saved before
 * tip-off by scripts/record-picks.mjs, graded once the game is final.
 */

interface Pick {
  id: string; date: string; tipoff: string; away: string; home: string; recordedAt: string;
  ours: { margin: number; total: number; homeWinChance: number };
  vegas: { provider: string; spread: number; total: number | null } | null;
  result?: { home: number; away: number };
}

const PICKS = (picksData as { picks: Pick[] }).picks;
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

function liveRecord() {
  const graded = PICKS.filter(p => p.result);
  const withLine = graded.filter(p => p.vegas);
  const actual = (p: Pick) => p.result!.home - p.result!.away;
  const vegasMargin = (p: Pick) => -p.vegas!.spread;
  const decided = (p: Pick) => actual(p) !== 0;
  const disagree = withLine.filter(p => Math.abs(p.ours.margin - vegasMargin(p)) >= 3 && actual(p) !== vegasMargin(p));
  return {
    first: PICKS[0]?.date ?? null,
    graded,
    winnersOurs: graded.filter(p => decided(p) && (p.ours.margin > 0) === (actual(p) > 0)).length,
    winnersVegas: withLine.filter(p => decided(p) && vegasMargin(p) !== 0 && (vegasMargin(p) > 0) === (actual(p) > 0)).length,
    vegasGames: withLine.filter(p => vegasMargin(p) !== 0).length,
    missOurs: mean(withLine.map(p => Math.abs(p.ours.margin - actual(p)))),
    missVegas: mean(withLine.map(p => Math.abs(vegasMargin(p) - actual(p)))),
    disagree: disagree.length,
    covered: disagree.filter(p => (actual(p) - vegasMargin(p)) * (p.ours.margin - vegasMargin(p)) > 0).length,
  };
}

const formatDate = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const pctText = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '—');
/** Betting notation: the favorite gets a minus, like "POR -11.5". `homeMargin` is home points minus away points. */
function lineText(homeMargin: number, home: string, away: string) {
  const m = Math.round(homeMargin * 2) / 2;
  if (m === 0) return 'Even';
  return `${m > 0 ? home : away} -${Math.abs(m)}`;
}

export function LiveRecord({ compact = false }: { compact?: boolean }) {
  const r = liveRecord();
  const n = r.graded.length;
  if (!r.first) return null;
  if (compact) {
    return (
      <p className="text-sm text-muted-foreground">
        {n === 0
          ? `We started saving our line before every game on ${formatDate(r.first)}. Results show here once games finish.`
          : <>Our live record since {formatDate(r.first)}: picked the winner in <span className="font-semibold text-foreground">{r.winnersOurs} of {n}</span> games{r.missOurs !== null && <>, average miss {r.missOurs.toFixed(1)} points ({r.missVegas?.toFixed(1)} for Vegas)</>}.</>}
      </p>
    );
  }
  const recent = [...r.graded].reverse().slice(0, 8);
  return (
    <div className="flex flex-col gap-4">
      {n === 0 ? (
        <p className="rounded-xl border bg-card p-5 text-sm text-muted-foreground">
          We started saving our line before every game on {formatDate(r.first)}. Results show here once games finish.
        </p>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {[
              ['Games graded', String(n), `Since ${formatDate(r.first)}`],
              ['Picked the winner', pctText(r.winnersOurs, n), `Vegas ${pctText(r.winnersVegas, r.vegasGames)}`],
              ['Average miss on the margin', r.missOurs !== null ? r.missOurs.toFixed(1) : '—', `Vegas ${r.missVegas !== null ? r.missVegas.toFixed(1) : '—'}`],
            ].map(([label, value, sub]) => (
              <div key={label} className="flex flex-col gap-1 rounded-xl border bg-card p-5">
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="font-display text-2xl font-semibold tabular-nums">{value}</dd>
                <dd className="text-xs text-muted-foreground">{sub}</dd>
              </div>
            ))}
          </dl>
          <div className="overflow-x-auto rounded-xl border">
            <table className="w-full text-sm" aria-label="Recent graded picks">
              <thead className="bg-muted text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="px-3 py-2.5 sm:px-4 text-left font-medium">Game</th>
                  <th scope="col" className="px-3 py-2.5 sm:px-4 text-right font-medium">Our line</th>
                  <th scope="col" className="px-3 py-2.5 sm:px-4 text-right font-medium">Vegas</th>
                  <th scope="col" className="hidden px-3 py-2.5 sm:px-4 text-right font-medium sm:table-cell">Final</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {recent.map(p => {
                  const margin = p.result!.home - p.result!.away;
                  const right = margin !== 0 && (p.ours.margin > 0) === (margin > 0);
                  return (
                    <tr key={p.id}>
                      <td className="whitespace-nowrap px-3 py-2.5 sm:px-4">
                        <Link to={`/games/${p.id}`} className="font-medium hover:underline">{p.away} @ {p.home}</Link>
                        <span className="ml-2 hidden text-xs text-muted-foreground sm:inline">{formatDate(p.date)}</span>
                        <span className="block text-xs tabular-nums text-muted-foreground sm:hidden">Final {p.result!.away}-{p.result!.home}</span>
                      </td>
                      <td className={`whitespace-nowrap px-3 py-2.5 sm:px-4 text-right tabular-nums ${right ? 'text-brand-text' : ''}`}>
                        {lineText(p.ours.margin, p.home, p.away)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 sm:px-4 text-right tabular-nums text-muted-foreground">
                        {p.vegas ? lineText(-p.vegas.spread, p.home, p.away) : '—'}
                      </td>
                      <td className="hidden whitespace-nowrap px-3 py-2.5 sm:px-4 text-right tabular-nums sm:table-cell">
                        {p.result!.away}-{p.result!.home}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {r.disagree > 0 && (
            <p className="text-xs text-muted-foreground">
              When we were 3+ points away from Vegas, our side covered {r.covered} of {r.disagree}. About 52.4% is needed to break even after the sportsbook's cut.
            </p>
          )}
        </>
      )}
      <p className="text-xs text-muted-foreground">
        Every line is saved automatically before tip-off and never changed afterward. Lines show the favorite with a minus, and finals are away-home. Green means we picked the winner.
      </p>
    </div>
  );
}
