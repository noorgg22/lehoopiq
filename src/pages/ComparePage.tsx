import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { PlayerSearch } from '../components/PlayerSearch';
import { ShotChart } from '../components/ShotChart';
import { LEAGUE, ZONES, loadShots, zoneOf, type PlayerShots } from '../shots';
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

/** Zone by zone: each player's FG% from the same shot data as the charts. */
function ZoneDuel({ a, b }: { a: Side; b: Side }) {
  const [data, setData] = useState<{ key: string; a: PlayerShots; b: PlayerShots } | null>(null);
  const key = `${a.athlete.id}-${b.athlete.id}`;
  useEffect(() => {
    let current = true;
    Promise.all([loadShots(`player:${a.athlete.id}`), loadShots(`player:${b.athlete.id}`)])
      .then(([x, y]) => { if (current) setData({ key, a: x, b: y }); })
      .catch(() => {});
    return () => { current = false; };
  }, [a.athlete.id, b.athlete.id, key]);
  if (data?.key !== key) return null;
  const totals = (d: PlayerShots) => {
    const t = Object.fromEntries(ZONES.map(z => [z.key, { m: 0, a: 0 }])) as Record<string, { m: number; a: number }>;
    for (const s of d.shots) { const z = t[zoneOf(s)]; z.a++; if (s.made) z.m++; }
    return t;
  };
  const ta = totals(data.a), tb = totals(data.b);
  const MIN = 10;
  const cell = (z: { m: number; a: number }, lead: boolean) => (
    <span className={`flex flex-col ${lead ? 'text-brand-text' : ''}`}>
      <span className="font-display text-base font-semibold tabular-nums sm:text-lg">{z.a ? `${((z.m / z.a) * 100).toFixed(1)}%` : '—'}</span>
      <span className="text-[11px] tabular-nums text-muted-foreground">{z.m}/{z.a}</span>
    </span>
  );
  return (
    <Card className="flex flex-col divide-y">
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 px-5 py-3 text-xs text-muted-foreground sm:px-8">
        <span className="truncate">{a.athlete.name}</span>
        <span>Zone · League</span>
        <span className="truncate text-right">{b.athlete.name}</span>
      </div>
      {ZONES.map(z => {
        const x = ta[z.key], y = tb[z.key];
        const px = x.a >= MIN ? x.m / x.a : null, py = y.a >= MIN ? y.m / y.a : null;
        return (
          <div key={z.key} className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 px-5 py-3 sm:px-8">
            {cell(x, px !== null && py !== null && px > py)}
            <span className="flex flex-col items-center text-center">
              <span className="text-xs font-medium">{z.label}</span>
              <span className="text-[11px] tabular-nums text-muted-foreground">{(LEAGUE.pct[z.key] * 100).toFixed(1)}%</span>
            </span>
            <span className="flex justify-end text-right">{cell(y, px !== null && py !== null && py > px)}</span>
          </div>
        );
      })}
      <p className="px-5 py-3 text-xs text-muted-foreground sm:px-8">Green marks the better shooter in each zone, among zones where both have {MIN}+ shots.</p>
    </Card>
  );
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
  const navigate = useNavigate();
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
      <div className="grid gap-3 sm:grid-cols-2">
        <PlayerSearch
          label="First player"
          placeholder={idA ? 'Change first player' : 'First player'}
          exclude={idB}
          onPick={p => navigate(`/compare/${p.id}-vs-${idB}`)}
        />
        <PlayerSearch
          label="Second player"
          placeholder={idB ? 'Change second player' : 'Second player'}
          exclude={idA}
          onPick={p => navigate(`/compare/${idA}-vs-${p.id}`)}
        />
      </div>
      {!idA || !idB ? (
        <Empty>Pick two players above to compare them.</Empty>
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
          {a?.season === getCurrentSeasonYear() && b?.season === getCurrentSeasonYear() && (
            <section className="flex flex-col gap-6">
              <h2 className="text-2xl font-bold">Shot charts</h2>
              <ZoneDuel a={a} b={b} />
              <div className="grid gap-10 md:grid-cols-2 md:gap-6">
                <ShotChart compact source={`player:${a.athlete.id}`} title={a.athlete.name} name={`${a.athlete.name}'s shot chart`} />
                <ShotChart compact source={`player:${b.athlete.id}`} title={b.athlete.name} name={`${b.athlete.name}'s shot chart`} />
              </div>
              <p className="text-xs text-muted-foreground">
                Each area is colored against the league average from that same area. Shot locations from ESPN play-by-play.
              </p>
            </section>
          )}
        </BlurFade>
      )}
    </div>
  );
}
