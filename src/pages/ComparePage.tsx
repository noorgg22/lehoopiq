import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { BackButton, Bar, BlurFade, Card, Empty, Loading, PageHeader, Photo } from '../components/kit';
import { fetchAthlete, fetchCareer, fetchLeague, seasonLabel, type Athlete } from '../espn';
import { getCurrentSeasonYear } from '../season';

interface Line { pts: number | null; reb: number | null; ast: number | null; stl: number | null; blk: number | null; fgPct: number | null; tpPct: number | null; ftPct: number | null }
interface Side { athlete: Athlete; season: number | null; games: number | null; line: Line | null }

const STATS: { key: keyof Line; label: string; pct?: boolean }[] = [
  { key: 'pts', label: 'PPG' }, { key: 'reb', label: 'RPG' }, { key: 'ast', label: 'APG' },
  { key: 'stl', label: 'SPG' }, { key: 'blk', label: 'BPG' },
  { key: 'fgPct', label: 'FG%', pct: true }, { key: 'tpPct', label: '3P%', pct: true }, { key: 'ftPct', label: 'FT%', pct: true },
];

/** This season's per-game numbers, or the player's most recent season. */
async function load(id: string): Promise<Side | null> {
  const athlete = await fetchAthlete(id);
  if (!athlete) return null;
  const league = await fetchLeague().catch(() => []);
  const now = league.find(p => p.id === athlete.id);
  if (now) {
    const pct = (m: number, a: number) => (a > 0 ? (m / a) * 100 : null);
    return { athlete, season: getCurrentSeasonYear(), games: now.gp, line: {
      pts: now.pts, reb: now.reb, ast: now.ast, stl: now.stl, blk: now.blk,
      fgPct: pct(now.fgm, now.fga), tpPct: pct(now.tpm, now.tpa), ftPct: pct(now.ftm, now.fta),
    } };
  }
  const career = await fetchCareer(id).catch(() => null);
  const latest = career?.rows.find(r => r.isTotal) && career.rows[0]?.year === career.rows.find(r => r.isTotal)?.year
    ? career.rows.find(r => r.isTotal)!
    : career?.rows[0];
  if (!latest || !career?.complete) return { athlete, season: null, games: null, line: null };
  return { athlete, season: latest.year, games: latest.gp, line: {
    pts: latest.pts, reb: latest.reb, ast: latest.ast, stl: latest.year < 1974 ? null : latest.stl, blk: latest.year < 1974 ? null : latest.blk,
    fgPct: latest.fga ? latest.fgPct : null, tpPct: latest.tpa ? latest.tpPct : null, ftPct: latest.fta ? latest.ftPct : null,
  } };
}

const format = (v: number | null | undefined, pct?: boolean) => (v === null || v === undefined ? '—' : pct ? `${v.toFixed(1)}%` : v.toFixed(1));

function Header({ side }: { side: Side | null }) {
  if (!side) return <p className="self-center text-center text-sm text-muted-foreground">Player not found</p>;
  const { athlete } = side;
  return (
    <Link to={`/players/${athlete.id}`} className="flex min-w-0 flex-col items-center gap-4 text-center">
      <Photo sources={[athlete.headshot]} alt="" className="size-24 rounded-full shadow-lg ring-4 ring-muted sm:size-32" />
      <span className="flex flex-col gap-1">
        <span className="font-display text-xl font-bold sm:text-2xl">{athlete.name}</span>
        <span className="text-sm text-muted-foreground">{athlete.team?.name ?? 'Not on an active NBA roster'}</span>
        <span className="text-xs text-muted-foreground">
          {side.season ? `${seasonLabel(side.season)} · ${side.games} games` : 'No comparable season'}
        </span>
      </span>
    </Link>
  );
}

export default function ComparePage() {
  const { matchup = '' } = useParams<{ matchup: string }>();
  const [idA = '', idB = ''] = matchup.split('-vs-');
  const [sides, setSides] = useState<{ key: string; a: Side | null; b: Side | null } | null>(null);
  const [failed, setFailed] = useState('');

  useEffect(() => {
    window.scrollTo(0, 0);
    if (!idA || !idB) return;
    let current = true;
    Promise.all([load(idA), load(idB)])
      .then(([a, b]) => { if (current) setSides({ key: matchup, a, b }); })
      .catch(e => { console.error('Compare load error:', e); if (current) setFailed(matchup); });
    return () => { current = false; };
  }, [idA, idB, matchup]);

  const ready = sides?.key === matchup;
  const a = ready ? sides.a : null;
  const b = ready ? sides.b : null;

  return (
    <div className="flex flex-col gap-12">
      <BackButton />
      <PageHeader title="Compare" subtitle="Two players, side by side" />
      {!idA || !idB ? (
        <Empty>This link needs two players, like /compare/playerId1-vs-playerId2.</Empty>
      ) : failed === matchup ? (
        <Empty>The comparison couldn't be loaded. Please try again soon.</Empty>
      ) : !ready ? (
        <Loading label="Loading comparison..." />
      ) : (
        <BlurFade delay={0.08} className="flex flex-col gap-10">
          <div className="grid grid-cols-[1fr_auto_1fr] gap-4">
            <Header side={a} />
            <span className="self-center font-display font-semibold text-muted-foreground">vs</span>
            <Header side={b} />
          </div>
          {a?.line && b?.line ? (
            <Card className="flex flex-col gap-6 p-5 sm:p-8">
              {STATS.map(({ key, label, pct }) => {
                const x = a.line![key];
                const y = b.line![key];
                const max = Math.max(x ?? 0, y ?? 0, 0.001);
                const aLeads = x !== null && x >= (y ?? -1);
                const bLeads = y !== null && y >= (x ?? -1);
                return (
                  <div key={key} className="flex flex-col gap-2">
                    <div className="grid grid-cols-[1fr_auto_1fr] items-baseline">
                      <span className={`font-display text-lg font-semibold tabular-nums ${aLeads ? 'text-brand-text' : 'text-muted-foreground'}`}>{format(x, pct)}</span>
                      <span className="text-xs text-muted-foreground">{label}</span>
                      <span className={`text-right font-display text-lg font-semibold tabular-nums ${bLeads ? 'text-brand-text' : 'text-muted-foreground'}`}>{format(y, pct)}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      <Bar percent={((x ?? 0) / max) * 100} strong={aLeads} reverse />
                      <Bar percent={((y ?? 0) / max) * 100} strong={bLeads} />
                    </div>
                  </div>
                );
              })}
            </Card>
          ) : (
            <Empty>Both players need a season with complete stats to compare.</Empty>
          )}
          <p className="text-center text-xs text-muted-foreground">
            Regular season per-game averages from ESPN: this season, or each player's most recent season.
          </p>
        </BlurFade>
      )}
    </div>
  );
}
