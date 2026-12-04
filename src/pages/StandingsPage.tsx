import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BlurFade, Card, Empty, Loading, PageHeader, Tabs } from '../components/kit';
import { fetchStandings, type StandingsRow } from '../parseStandings';
import { getCurrentSeasonLabel } from '../season';
import { colorForAbbr } from '../team/teamColors';
import { PlayoffOdds } from '../standings/PlayoffOdds';

const GOOD = 'rgb(46 178 116)';
const BAD = 'rgb(239 96 86)';

type Conference = StandingsRow['conf'];

const TABS = [
  { value: 'East', label: 'Eastern' },
  { value: 'West', label: 'Western' },
] as const;

const VIEWS = [
  { value: 'table', label: 'Standings' },
  { value: 'odds', label: 'Playoff odds' },
] as const;

const PLAYOFF_CUTOFF = 6;
const PLAYIN_CUTOFF = 10;

function cutoffBorder(rank: number) {
  if (rank === PLAYOFF_CUTOFF) return '2px solid var(--brand-text)';
  if (rank === PLAYIN_CUTOFF) return '2px solid var(--gold)';
  return undefined;
}

function ConferenceTable({ rows }: { rows: StandingsRow[] }) {
  const cell = 'px-2 py-3 text-right tabular-nums sm:px-3';
  const extra = `${cell} hidden text-muted-foreground sm:table-cell`;

  return (
    <div className="flex flex-col gap-4">
      <Card className="overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <thead className="bg-muted text-xs text-muted-foreground">
            <tr>
              <th scope="col" className="py-3 pl-4 text-left font-medium">#</th>
              <th scope="col" className="px-2 py-3 text-left font-medium sm:px-3">Team</th>
              <th scope="col" className={`${cell} font-medium`}>W</th>
              <th scope="col" className={`${cell} font-medium`}>L</th>
              <th scope="col" className={`${cell} font-medium`}>PCT</th>
              <th scope="col" className={`${cell} pr-4 font-medium sm:pr-3`}>GB</th>
              <th scope="col" className={`${extra} font-medium`}>L10</th>
              <th scope="col" className={`${extra} pr-4 font-medium`}>STRK</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(row => (
              <tr
                key={row.abbr}
                className="border-t transition-colors hover:bg-muted"
                style={{ borderBottom: cutoffBorder(row.rank) }}
              >
                <td className="relative py-3 pl-4 tabular-nums text-muted-foreground">
                  <span className="absolute inset-y-1.5 left-0 w-1 rounded-r" style={{ background: colorForAbbr(row.abbr) }} aria-hidden="true" />
                  {row.rank}
                </td>
                <td className="px-2 py-3 sm:px-3">
                  <Link to={`/teams/${row.abbr.toLowerCase()}`} className="flex items-center gap-3 font-medium hover:underline">
                    <img src={row.logo} alt="" className="size-7 shrink-0 object-contain" />
                    <span className="sm:hidden">{row.shortName}</span>
                    <span className="hidden sm:inline">{row.team}</span>
                  </Link>
                </td>
                <td className={cell}>{row.wins}</td>
                <td className={cell}>{row.losses}</td>
                <td className={`${cell} font-medium`}>
                  <span className="inline-flex items-center gap-2">
                    <span className="hidden h-1.5 w-14 overflow-hidden rounded-full bg-muted md:block" aria-hidden="true">
                      <span className="block h-full rounded-full" style={{ width: `${Number(row.pct) * 100}%`, background: colorForAbbr(row.abbr) }} />
                    </span>
                    {row.pct}
                  </span>
                </td>
                <td className={`${cell} pr-4 text-muted-foreground sm:pr-3`}>{row.gb}</td>
                <td className={extra}>
                  <span className="inline-flex items-center gap-2">
                    {(() => {
                      const [w, l] = row.last10.split('-').map(Number);
                      return Number.isFinite(w) && Number.isFinite(l) && w + l > 0 ? (
                        <span className="flex h-1.5 w-12 overflow-hidden rounded-full" aria-hidden="true">
                          <span style={{ width: `${(w / (w + l)) * 100}%`, background: GOOD }} />
                          <span style={{ width: `${(l / (w + l)) * 100}%`, background: BAD }} />
                        </span>
                      ) : null;
                    })()}
                    {row.last10}
                  </span>
                </td>
                <td className={`${extra} pr-4`}>
                  {row.streak ? (
                    <span className="rounded-full px-2 py-0.5 text-xs font-semibold text-white" style={{ background: row.streak.startsWith('W') ? GOOD : BAD }}>{row.streak}</span>
                  ) : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <div className="flex flex-wrap gap-x-6 gap-y-2 text-xs text-muted-foreground">
        <span className="flex items-center gap-2"><span className="h-0.5 w-4 bg-brand-text" />Playoff cutoff</span>
        <span className="flex items-center gap-2"><span className="h-0.5 w-4 bg-gold" />Play-in cutoff</span>
      </div>
    </div>
  );
}

export default function StandingsPage() {
  const [standings, setStandings] = useState<StandingsRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [conf, setConf] = useState<Conference>('East');
  const [params, setParams] = useSearchParams();
  const view = params.get('view') === 'odds' ? 'odds' : 'table';

  useEffect(() => {
    let current = true;
    fetchStandings()
      .then(rows => { if (current) setStandings(rows); })
      .catch(e => console.error('Standings fetch failed', e))
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, []);

  return (
    <div className="flex flex-col gap-10">
      <PageHeader title="Standings" subtitle={`${getCurrentSeasonLabel()} season`} />
      <BlurFade delay={0.08} className="flex flex-col gap-5">
        <Tabs label="View" tabs={VIEWS} value={view} onChange={v => setParams(v === 'odds' ? { view: 'odds' } : {}, { replace: true })} />
        <Tabs label="Conference" tabs={TABS} value={conf} onChange={setConf} />
        {view === 'odds' ? (
          <PlayoffOdds conf={conf} />
        ) : loading ? (
          <Loading label="Loading standings..." />
        ) : standings.length === 0 ? (
          <Empty>Standings couldn't be loaded. Please try again soon.</Empty>
        ) : (
          <ConferenceTable rows={standings.filter(r => r.conf === conf)} />
        )}
      </BlurFade>
    </div>
  );
}
