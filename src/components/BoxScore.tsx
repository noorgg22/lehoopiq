import { Link } from 'react-router-dom';
import type { BoxLine } from '../teamSeason';

/** +3 / −3 / 0, the way plus-minus is usually written. */
const signed = (x: number | null, digits = 0) => {
  if (x === null) return '—';
  const r = Math.round(x * 10 ** digits) / 10 ** digits;
  return `${r > 0 ? '+' : r < 0 ? '−' : ''}${Math.abs(r).toFixed(digits)}`;
};

/** One team's box score: starters first, then by minutes, with team totals. Shared by team and game pages. */
export function BoxTable({ title, lines }: { title: string; lines: BoxLine[] }) {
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
