import { useEffect, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { BackButton, Bar, BlurFade, Card, Empty, Loading, PillHeading, Photo } from '../components/kit';
import { fetchTeamForm, impliedHomeChance, lineupChange, MODEL, predictGame, toHalf, type LineupPlayer, type Prediction } from '../model';
import { fetchLeague } from '../espn';
import { ShareButton } from '../components/ShareButton';
import { LiveRecord } from '../components/LiveRecord';
import { Waterfall, WinMeter } from '../game/visuals';
import { colorForAbbr } from '../team/teamColors';
import { GameCenter } from '../game/GameCenter';
import type { LiveSummary } from '../game/live';
import { fileSafe, gameImage } from '../share';
import { teamByAbbr } from '../teams';

const SITE = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba';

// ---------- ESPN game summary (only the parts used here) ----------

interface Team { id: string; abbreviation: string; displayName: string; shortDisplayName?: string; name?: string; logo?: string; logos?: { href: string }[] }
interface Summary {
  header?: {
    competitions?: {
      date: string;
      neutralSite?: boolean;
      status: { type: { state: 'pre' | 'in' | 'post'; shortDetail: string; detail: string } };
      competitors: { homeAway: 'home' | 'away'; score?: string; team: Team; record?: { type: string; summary: string }[]; linescores?: { displayValue?: string }[] }[];
      broadcasts?: { media?: { shortName?: string } }[];
    }[];
  };
  gameInfo?: { venue?: { fullName?: string; address?: { city?: string; state?: string } } };
  pickcenter?: {
    provider?: { name?: string };
    details?: string;
    spread?: number;
    overUnder?: number;
    homeTeamOdds?: { moneyLine?: number };
    awayTeamOdds?: { moneyLine?: number };
  }[];
  predictor?: { homeTeam?: { gameProjection?: string }; awayTeam?: { gameProjection?: string } };
  boxscore?: { teams?: { team: { id: string }; statistics: { name: string; displayValue: string; label: string }[] }[] };
  lastFiveGames?: { team: { id: string }; events: { id: string; atVs: string; gameDate: string; score: string; gameResult: string; opponent: { abbreviation: string } }[] }[];
  injuries?: { team: { id: string }; injuries: { status: string; athlete: { id: string; displayName: string; position?: { abbreviation?: string } }; details?: { type?: string; detail?: string; returnDate?: string } }[] }[];
  leaders?: { team: { id: string }; leaders: { displayName: string; leaders: { displayValue: string; athlete?: { id: string; displayName: string; headshot?: { href?: string } } }[] }[] }[];
  seasonseries?: { title?: string; summary?: string; seriesScore?: string; events?: { id: string; date: string; statusType?: { completed?: boolean }; competitors: { homeAway: string; score?: string; team: { abbreviation: string } }[] }[] }[];
}

// ---------- Small pieces ----------

const sign = (x: number) => (x > 0 ? `+${x}` : `${x}`);
const pct = (x: number | null) => (x === null ? '—' : `${Math.round(x * 100)}%`);

/** "MIA -10.5" style line from a home-team margin. */
function spreadText(homeMargin: number, home: Team, away: Team): string {
  const m = toHalf(homeMargin);
  if (m === 0) return 'Pick’em';
  return m > 0 ? `${home.abbreviation} -${m}` : `${away.abbreviation} -${-m}`;
}

function Section({ title, children, note }: { title: string; children: ReactNode; note?: ReactNode }) {
  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h2 className="text-xl font-bold">{title}</h2>
        {note && <p className="text-sm text-muted-foreground">{note}</p>}
      </div>
      {children}
    </section>
  );
}

function TeamHeader({ team, record, score, side }: { team: Team; record?: string; score?: string; side: string }) {
  const local = teamByAbbr(team.abbreviation);
  const logo = team.logo ?? team.logos?.[0]?.href;
  return (
    <div className="flex min-w-0 flex-col items-center gap-3 text-center">
      {logo && <img src={logo} alt="" className="size-16 object-contain sm:size-20" />}
      <div className="flex flex-col gap-1">
        {local ? (
          <Link to={`/teams/${local.abbr.toLowerCase()}`} className="font-display text-lg font-semibold leading-tight hover:underline sm:text-xl">{team.displayName}</Link>
        ) : (
          <span className="font-display text-lg font-semibold leading-tight sm:text-xl">{team.displayName}</span>
        )}
        <span className="text-xs text-muted-foreground">{[side, record].filter(Boolean).join(' · ')}</span>
      </div>
      {score !== undefined && <span className="font-display text-4xl font-semibold tabular-nums">{score}</span>}
    </div>
  );
}

// ---------- Page ----------

interface Loaded {
  id: string;
  summary: Summary | null;
  prediction: Prediction | null;
  /** Players whose status moved our line, by team id. */
  lineups: Record<string, LineupPlayer[]>;
  backToBack: Record<string, boolean>;
}

/** Calendar date in New York, where the NBA keeps its schedule. */
const nyDate = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
function playedYesterday(gameIso: string, recent: { gameDate: string }[]) {
  const d = new Date(`${nyDate(gameIso)}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  const yesterday = d.toISOString().slice(0, 10);
  return recent.some(e => nyDate(e.gameDate) === yesterday);
}
const OUT = new Set(['out', 'suspension']);

export default function GamePage() {
  const { id = '' } = useParams<{ id: string }>();
  const [data, setData] = useState<Loaded | null>(null);

  useEffect(() => {
    window.scrollTo(0, 0);
    let current = true;
    (async () => {
      const summary = await fetch(`${SITE}/summary?event=${encodeURIComponent(id)}`, { signal: AbortSignal.timeout(15000) })
        .then(r => (r.ok ? (r.json() as Promise<Summary>) : null))
        .catch(() => null);
      let prediction: Prediction | null = null;
      const lineups: Record<string, LineupPlayer[]> = {};
      const backToBack: Record<string, boolean> = {};
      const comp = summary?.header?.competitions?.[0];
      // Our line is only made before tip-off, so a game's own result is never part of it.
      if (comp && comp.status.type.state === 'pre') {
        const [form, league] = await Promise.all([fetchTeamForm().catch(() => null), fetchLeague().catch(() => null)]);
        const home = comp.competitors.find(c => c.homeAway === 'home');
        const away = comp.competitors.find(c => c.homeAway === 'away');
        const h = form?.get(String(home?.team.id)), a = form?.get(String(away?.team.id));
        if (form && h && a && home && away) {
          const change = (c: typeof home, gp: number) => {
            const teamId = String(c.team.id);
            const outIds = new Set((summary?.injuries?.find(x => String(x.team.id) === teamId)?.injuries ?? [])
              .filter(i => OUT.has(i.status.toLowerCase()))
              .map(i => String(i.athlete.id)));
            backToBack[teamId] = playedYesterday(comp.date, summary?.lastFiveGames?.find(x => String(x.team.id) === teamId)?.events ?? []);
            if (!league) return 0;
            const result = lineupChange(c.team.abbreviation, gp, league, outIds);
            lineups[teamId] = result.players.filter(p => Math.abs(p.effect) >= 0.1).sort((x, y) => Math.abs(y.effect) - Math.abs(x.effect));
            return result.points;
          };
          const homeLineup = change(home, h.gp), awayLineup = change(away, a.gp);
          prediction = predictGame(h, a, Boolean(comp.neutralSite), [...form.values()], {
            homeLineup, awayLineup,
            homeBackToBack: backToBack[String(home.team.id)], awayBackToBack: backToBack[String(away.team.id)],
          });
        }
      }
      if (current) setData({ id, summary, prediction, lineups, backToBack });
    })();
    return () => { current = false; };
  }, [id]);

  // While the game is on, refresh the summary every 20 seconds.
  const liveNow = data?.id === id && data.summary?.header?.competitions?.[0]?.status.type.state === 'in';
  useEffect(() => {
    if (!liveNow) return;
    let current = true;
    const timer = window.setInterval(() => {
      fetch(`${SITE}/summary?event=${encodeURIComponent(id)}`, { signal: AbortSignal.timeout(15000) })
        .then(r => (r.ok ? (r.json() as Promise<Summary>) : null))
        .then(summary => { if (current && summary) setData(d => (d && d.id === id ? { ...d, summary } : d)); })
        .catch(() => {});
    }, 20000);
    return () => { current = false; window.clearInterval(timer); };
  }, [liveNow, id]);

  if (!data || data.id !== id) {
    return <div className="flex flex-col gap-8"><BackButton /><Loading label="Loading game analysis..." /></div>;
  }
  const comp = data.summary?.header?.competitions?.[0];
  if (!data.summary || !comp) {
    return <div className="flex flex-col gap-8"><BackButton /><Empty>This game couldn't be loaded. Please try again soon.</Empty></div>;
  }

  const s = data.summary;
  const home = comp.competitors.find(c => c.homeAway === 'home')!;
  const away = comp.competitors.find(c => c.homeAway === 'away')!;
  const state = comp.status.type.state;
  const line = s.pickcenter?.find(p => typeof p.spread === 'number');
  const vegasMargin = line?.spread !== undefined ? -line.spread : null; // ESPN spreads are from the home team's side
  const vegasChance = impliedHomeChance(line?.homeTeamOdds?.moneyLine, line?.awayTeamOdds?.moneyLine);
  const espnChance = s.predictor?.homeTeam?.gameProjection ? Number(s.predictor.homeTeam.gameProjection) / 100 : null;
  const p = data.prediction;
  const record = (c: typeof home, type: string) => c.record?.find(r => r.type === type)?.summary;
  const when = new Date(comp.date).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
  const tv = comp.broadcasts?.map(b => b.media?.shortName).filter(Boolean).join(', ');
  const venue = s.gameInfo?.venue;
  const provider = line?.provider?.name ?? 'Vegas';
  const t = MODEL.test;
  const formatDate = (d: string) => new Date(`${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

  const teamStats = (teamId: string) => new Map(s.boxscore?.teams?.find(x => String(x.team.id) === String(teamId))?.statistics.map(x => [x.name, x.displayValue]) ?? []);
  const hs = teamStats(home.team.id), as = teamStats(away.team.id);
  const COMPARE = [
    { key: 'avgPoints', label: 'Points per game', higher: true },
    { key: 'avgPointsAgainst', label: 'Points allowed', higher: false },
    { key: 'fieldGoalPct', label: 'Field goal %', higher: true },
    { key: 'threePointFieldGoalPct', label: '3-point %', higher: true },
    { key: 'avgRebounds', label: 'Rebounds', higher: true },
    { key: 'avgAssists', label: 'Assists', higher: true },
    { key: 'avgSteals', label: 'Steals', higher: true },
    { key: 'avgBlocks', label: 'Blocks', higher: true },
    { key: 'avgTotalTurnovers', label: 'Turnovers', higher: false },
  ].filter(c => hs.has(c.key) && as.has(c.key));

  const nick = (c: typeof home) => c.team.shortDisplayName ?? c.team.abbreviation;
  const lineupNote = (() => {
    const parts = [home, away].flatMap(c => (data.lineups[String(c.team.id)] ?? []).slice(0, 3).map(pl =>
      `${pl.name} ${pl.out ? 'out' : 'back'} (${c.team.abbreviation} ${sign(Math.round(pl.effect * 10) / 10)})`));
    return parts.length ? `Home minus away. ${parts.join(', ')}.` : 'No regular is out today, and none is back from missing games.';
  })();
  const restNote = (() => {
    const tired = [home, away].filter(c => data.backToBack[String(c.team.id)]).map(nick);
    return tired.length ? `${tired.join(' and ')} played yesterday (second night of a back-to-back).` : 'Neither team played yesterday.';
  })();

  const diffText = p && vegasMargin !== null
    ? (() => {
        const d = toHalf(p.margin) - vegasMargin;
        if (Math.abs(d) < 0.5) return `Our line matches ${provider}.`;
        const fav = vegasMargin >= 0 ? home.team : away.team;
        const leanHome = d > 0;
        return `We're ${Math.abs(d)} ${Math.abs(d) === 1 ? 'point' : 'points'} ${leanHome === (fav === home.team) ? 'higher' : 'lower'} on ${fav.shortDisplayName ?? fav.abbreviation} than ${provider}.`;
      })()
    : null;

  return (
    <div className="flex flex-col gap-14">
      <BackButton />

      <BlurFade className="flex flex-col gap-6">
        <p className="text-center text-sm text-muted-foreground">
          {state === 'pre' ? when : comp.status.type.detail}
          {venue?.fullName && ` · ${venue.fullName}`}
          {tv && ` · ${tv}`}
        </p>
        <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-4">
          <TeamHeader team={away.team} record={record(away, 'total')} score={state === 'pre' ? undefined : away.score} side="Away" />
          <span className="mt-6 font-display font-semibold text-muted-foreground">{comp.neutralSite ? 'vs' : '@'}</span>
          <TeamHeader team={home.team} record={record(home, 'total')} score={state === 'pre' ? undefined : home.score} side={comp.neutralSite ? 'Neutral site' : 'Home'} />
        </div>
      </BlurFade>

      {state !== 'pre' && (
        <BlurFade delay={0.04}>
          <section className="flex flex-col gap-6">
            <PillHeading pill={state === 'in' ? 'Live' : 'Final'} title="Game Center" subtitle={state === 'in' ? 'Updates every 20 seconds.' : undefined} />
            <GameCenter
              summary={s as unknown as LiveSummary}
              gameId={String(id)}
              live={state === 'in'}
              home={{ id: String(home.team.id), abbr: home.team.abbreviation, name: home.team.displayName, color: colorForAbbr(home.team.abbreviation), score: Number(home.score ?? 0), linescores: (home.linescores ?? []).map(l => l.displayValue ?? '') }}
              away={{ id: String(away.team.id), abbr: away.team.abbreviation, name: away.team.displayName, color: colorForAbbr(away.team.abbreviation), score: Number(away.score ?? 0), linescores: (away.linescores ?? []).map(l => l.displayValue ?? '') }}
            />
          </section>
        </BlurFade>
      )}

      <BlurFade delay={0.06}>
        <section className="flex flex-col gap-8">
          <PillHeading pill="LeHoopIQ Line" title={`Our line vs ${provider}`} subtitle={state === 'pre' ? diffText ?? undefined : 'Our line is only made before tip-off.'} />
          {p && (
            <WinMeter
              homeChance={p.homeWinChance}
              vegasChance={vegasChance}
              home={{ abbr: home.team.abbreviation, color: colorForAbbr(home.team.abbreviation) }}
              away={{ abbr: away.team.abbreviation, color: colorForAbbr(away.team.abbreviation) }}
            />
          )}
          {line || p ? (
            <Card className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted text-xs text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-4 py-3 text-left font-medium sm:px-6"> </th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">LeHoopIQ</th>
                    <th scope="col" className="px-4 py-3 text-right font-medium sm:pr-6">{provider}</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  <tr>
                    <th scope="row" className="px-4 py-4 text-left font-medium sm:px-6">Spread</th>
                    <td className="px-4 py-4 text-right font-display text-lg font-semibold tabular-nums text-brand-text">{p ? spreadText(p.margin, home.team, away.team) : '—'}</td>
                    <td className="px-4 py-4 text-right font-display text-lg font-semibold tabular-nums sm:pr-6">{line?.details ?? '—'}</td>
                  </tr>
                  <tr>
                    <th scope="row" className="px-4 py-4 text-left font-medium sm:px-6">Total points</th>
                    <td className="px-4 py-4 text-right font-display text-lg font-semibold tabular-nums text-brand-text">{p ? toHalf(p.total) : '—'}</td>
                    <td className="px-4 py-4 text-right font-display text-lg font-semibold tabular-nums sm:pr-6">{line?.overUnder ?? '—'}</td>
                  </tr>
                  <tr>
                    <th scope="row" className="px-4 py-4 text-left font-medium sm:px-6">{home.team.shortDisplayName ?? home.team.abbreviation} win chance</th>
                    <td className="px-4 py-4 text-right font-display text-lg font-semibold tabular-nums text-brand-text">{p ? pct(p.homeWinChance) : '—'}</td>
                    <td className="px-4 py-4 text-right font-display text-lg font-semibold tabular-nums sm:pr-6">{pct(vegasChance)}</td>
                  </tr>
                  {p && (
                    <tr>
                      <th scope="row" className="px-4 py-4 text-left font-medium sm:px-6">Projected score</th>
                      <td colSpan={2} className="px-4 py-4 text-right tabular-nums sm:pr-6">
                        {away.team.abbreviation} {Math.round(p.awayPoints)}, {home.team.abbreviation} {Math.round(p.homePoints)}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </Card>
          ) : (
            <Empty>No line is posted for this game yet.</Empty>
          )}
          {p && (
            <ShareButton
              label="Share our line"
              filename={`lehoopiq-line-${fileSafe(away.team.abbreviation)}-at-${fileSafe(home.team.abbreviation)}.png`}
              title={`${away.team.abbreviation} @ ${home.team.abbreviation} · LeHoopIQ line`}
              build={() => gameImage({
                when,
                neutral: Boolean(comp.neutralSite),
                provider,
                away: { abbr: away.team.abbreviation, name: away.team.displayName, record: record(away, 'total'), logo: away.team.logo ?? away.team.logos?.[0]?.href },
                home: { abbr: home.team.abbreviation, name: home.team.displayName, record: record(home, 'total'), logo: home.team.logo ?? home.team.logos?.[0]?.href },
                rows: [
                  { label: 'Spread', ours: spreadText(p.margin, home.team, away.team), theirs: line?.details ?? '—' },
                  { label: 'Total points', ours: String(toHalf(p.total)), theirs: line?.overUnder !== undefined ? String(line.overUnder) : '—' },
                  { label: `${home.team.abbreviation} win chance`, ours: pct(p.homeWinChance), theirs: pct(vegasChance) },
                ],
                takeaway: diffText,
                notes: [
                  `Projected score: ${away.team.abbreviation} ${Math.round(p.awayPoints)}, ${home.team.abbreviation} ${Math.round(p.homePoints)}`,
                  `Season ratings: ${away.team.abbreviation} ${sign(Math.round(p.awayRating * 10) / 10)}, ${home.team.abbreviation} ${sign(Math.round(p.homeRating * 10) / 10)} per game`,
                  comp.neutralSite ? 'Neutral site: no home court edge' : `Home court: ${home.team.abbreviation} ${sign(p.homeCourt)}`,
                  ...[home, away].flatMap(c => (data.lineups[String(c.team.id)] ?? []).filter(pl => pl.out).slice(0, 2)
                    .map(pl => `${pl.name} out: ${c.team.abbreviation} ${sign(Math.round(pl.effect * 10) / 10)}`)),
                  ...[home, away].filter(c => data.backToBack[String(c.team.id)]).map(c => `${nick(c)} on the second night of a back-to-back`),
                ],
              })}
            />
          )}
          <p className="text-xs leading-relaxed text-muted-foreground">
            {provider} lines and moneyline from ESPN. Their win chance is worked out from the moneylines with the sportsbook's cut removed.
            {espnChance !== null && ` ESPN's own matchup predictor gives ${home.team.shortDisplayName ?? home.team.abbreviation} ${pct(espnChance)}.`}
          </p>
        </section>
      </BlurFade>

      {p && (
        <BlurFade delay={0.1}>
          <Section title="How we built our line" note="A simple, open model. Every number below comes from this season's results.">
            <Waterfall
              homeAbbr={home.team.abbreviation}
              awayAbbr={away.team.abbreviation}
              vegasMargin={vegasMargin}
              provider={provider}
              homeColor={colorForAbbr(home.team.abbreviation)}
              awayColor={colorForAbbr(away.team.abbreviation)}
              steps={[
                { label: `${away.team.abbreviation} rating`, value: -p.awayRating, note: `${sign(Math.round(p.awayRating * 10) / 10)} per game` },
                { label: `${home.team.abbreviation} rating`, value: p.homeRating, note: `${sign(Math.round(p.homeRating * 10) / 10)} per game` },
                { label: 'Home court', value: p.homeCourt, note: comp.neutralSite ? 'Neutral site' : undefined },
                { label: 'Injuries & returns', value: p.lineup, note: [home, away].flatMap(c => (data.lineups[String(c.team.id)] ?? []).filter(pl => pl.out).slice(0, 1).map(pl => `${pl.name.split(' ').slice(-1)[0]} out`)).join(', ') || undefined },
                { label: 'Rest', value: p.rest, note: [home, away].filter(c => data.backToBack[String(c.team.id)]).map(c => `${c.team.abbreviation} back-to-back`).join(', ') || undefined },
              ]}
            />
            <dl className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1 rounded-xl border bg-card p-4">
                <dt className="text-xs text-muted-foreground">Projected total</dt>
                <dd className="font-display text-2xl font-semibold tabular-nums">{Math.round(p.total * 10) / 10}</dd>
                <dd className="text-xs text-muted-foreground">League average {p.leagueAverage.toFixed(1)} per team</dd>
              </div>
              <div className="flex flex-col gap-1 rounded-xl border bg-card p-4">
                <dt className="text-xs text-muted-foreground">Projected score</dt>
                <dd className="font-display text-2xl font-semibold tabular-nums">{Math.round(p.awayPoints)}–{Math.round(p.homePoints)}</dd>
                <dd className="text-xs text-muted-foreground">{away.team.abbreviation}–{home.team.abbreviation}</dd>
              </div>
            </dl>
            <p className="text-xs leading-relaxed text-muted-foreground">{lineupNote} {restNote}</p>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Injuries use ESPN's report: players listed Out or suspended. Questionable players are counted as playing, and late scratches won't show until ESPN lists them.
              A player's value is how far their Game Score per game is above {(MODEL.settings as { replacement?: number }).replacement ?? 0}, so only stars and key starters move the line.
            </p>
          </Section>
        </BlurFade>
      )}

      <BlurFade delay={0.12}>
        <Section title="Our track record" note={`Tested on ${t.games} games from ${formatDate(t.from)} to ${formatDate(t.to)}, using only games played before each one.`}>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {[
              ['Average miss on the final margin', `${t.marginMissOurs}`, `${t.provider} ${t.marginMissVegas}`],
              ['Average miss on total points', `${t.totalMissOurs}`, `${t.provider} ${t.totalMissVegas}`],
              ['Picked the winner', pct(t.winnerOurs), `${t.provider} ${pct(t.winnerVegas)}`],
            ].map(([label, ours, theirs]) => (
              <div key={label} className="flex flex-col gap-1 rounded-xl border bg-card p-5">
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="font-display text-2xl font-semibold tabular-nums">{ours}</dd>
                <dd className="text-xs text-muted-foreground">{theirs}</dd>
              </div>
            ))}
          </dl>
          {'withoutUpgrades' in t && (
            <p className="text-xs leading-relaxed text-muted-foreground">
              Adding injuries and rest cut our average miss from {(t as { withoutUpgrades: { marginMissOurs: number } }).withoutUpgrades.marginMissOurs} to {t.marginMissOurs} points on these games.
              In this test a player counted as out if they didn't play, so the live injury report, which can miss late scratches, may do a little worse.
            </p>
          )}
          <p className="rounded-xl bg-muted p-5 text-sm leading-relaxed">
            When our line and {t.provider}'s were 3+ points apart, our side covered {t.disagree3.ourSideCovered} of {t.disagree3.games} times
            ({pct(t.disagree3.ourSideCovered / Math.max(1, t.disagree3.games))}). Bettors need about 52.4% just to break even after the sportsbook's cut,
            so this isn't a betting edge. Treat our line as a second opinion, not a pick.
          </p>
        </Section>
      </BlurFade>

      <BlurFade delay={0.13}>
        <Section title="Our live record" note="Every LeHoopIQ line this season, saved before tip-off and graded after the final buzzer.">
          <LiveRecord />
        </Section>
      </BlurFade>

      {COMPARE.length > 0 && (
        <BlurFade delay={0.14}>
          <Section title="Team comparison" note="Season per-game averages">
            <Card className="flex flex-col gap-5 p-5 sm:p-8">
              <div className="grid grid-cols-[1fr_auto_1fr] text-xs font-medium text-muted-foreground">
                <span>{away.team.abbreviation}</span><span /><span className="text-right">{home.team.abbreviation}</span>
              </div>
              {COMPARE.map(c => {
                const a = parseFloat(as.get(c.key)!), h = parseFloat(hs.get(c.key)!);
                const max = Math.max(a, h, 0.001);
                const aBetter = c.higher ? a > h : a < h, hBetter = c.higher ? h > a : h < a;
                return (
                  <div key={c.key} className="flex flex-col gap-2">
                    <div className="grid grid-cols-[1fr_auto_1fr] items-baseline">
                      <span className={`font-display font-semibold tabular-nums ${aBetter ? 'text-brand-text' : 'text-muted-foreground'}`}>{as.get(c.key)}</span>
                      <span className="text-xs text-muted-foreground">{c.label}</span>
                      <span className={`text-right font-display font-semibold tabular-nums ${hBetter ? 'text-brand-text' : 'text-muted-foreground'}`}>{hs.get(c.key)}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      <Bar percent={(a / max) * 100} strong={aBetter} reverse />
                      <Bar percent={(h / max) * 100} strong={hBetter} />
                    </div>
                  </div>
                );
              })}
              <div className="grid grid-cols-[1fr_auto_1fr] gap-2 border-t pt-5 text-sm">
                <span>{as.get('Last Ten Games') ?? '—'} · {as.get('streak') ?? '—'}</span>
                <span className="text-xs text-muted-foreground">Last 10 · Streak</span>
                <span className="text-right">{hs.get('Last Ten Games') ?? '—'} · {hs.get('streak') ?? '—'}</span>
              </div>
            </Card>
          </Section>
        </BlurFade>
      )}

      <BlurFade delay={0.16}>
        <Section title="Injury report">
          <div className="grid gap-3 sm:grid-cols-2">
            {[away, home].map(side => {
              const list = s.injuries?.find(x => String(x.team.id) === String(side.team.id))?.injuries ?? [];
              return (
                <Card key={side.team.id} className="flex flex-col gap-4 p-5">
                  <h3 className="font-semibold">{side.team.displayName}</h3>
                  {list.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No injuries reported.</p>
                  ) : (
                    <ul className="flex flex-col gap-3">
                      {list.map(i => (
                        <li key={i.athlete.id} className="flex items-start justify-between gap-3 text-sm">
                          <span className="flex flex-col">
                            <Link to={`/players/${i.athlete.id}`} className="font-medium hover:underline">{i.athlete.displayName}</Link>
                            <span className="text-xs text-muted-foreground">{[i.details?.type, i.details?.detail].filter(Boolean).join(', ')}</span>
                          </span>
                          <span className={`shrink-0 rounded-md border px-2 py-0.5 text-xs font-medium ${/out|suspension/i.test(i.status) ? 'text-danger' : 'text-gold'}`}>{i.status}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>
              );
            })}
          </div>
        </Section>
      </BlurFade>

      {s.leaders?.length ? (
        <BlurFade delay={0.18}>
          <Section title="Team leaders" note="Season per-game leaders">
            <div className="grid gap-3 sm:grid-cols-2">
              {[away, home].map(side => {
                const cats = s.leaders?.find(x => String(x.team.id) === String(side.team.id))?.leaders ?? [];
                return (
                  <Card key={side.team.id} className="flex flex-col gap-4 p-5">
                    <h3 className="font-semibold">{side.team.displayName}</h3>
                    <ul className="flex flex-col gap-3">
                      {cats.map(c => {
                        const top = c.leaders[0];
                        if (!top?.athlete) return null;
                        return (
                          <li key={c.displayName}>
                            <Link to={`/players/${top.athlete.id}`} className="flex items-center gap-3 text-sm">
                              <Photo sources={[top.athlete.headshot?.href, `https://a.espncdn.com/i/headshots/nba/players/full/${top.athlete.id}.png`]} alt="" className="size-10 rounded-full" />
                              <span className="flex min-w-0 flex-1 flex-col">
                                <span className="truncate font-medium hover:underline">{top.athlete.displayName}</span>
                                <span className="text-xs text-muted-foreground">{c.displayName}</span>
                              </span>
                              <span className="font-display text-lg font-semibold tabular-nums">{top.displayValue}</span>
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  </Card>
                );
              })}
            </div>
          </Section>
        </BlurFade>
      ) : null}

      <BlurFade delay={0.2}>
        <Section title="Last five games">
          <div className="grid gap-3 sm:grid-cols-2">
            {[away, home].map(side => {
              const games = s.lastFiveGames?.find(x => String(x.team.id) === String(side.team.id))?.events ?? [];
              return (
                <Card key={side.team.id} className="flex flex-col gap-4 p-5">
                  <h3 className="font-semibold">{side.team.displayName}</h3>
                  {games.length === 0 ? <p className="text-sm text-muted-foreground">No recent games.</p> : (
                    <ul className="flex flex-col gap-2 text-sm">
                      {[...games].reverse().map(g => (
                        <li key={g.id}>
                          <Link to={`/games/${g.id}`} className="flex items-center justify-between gap-3 rounded-lg px-2 py-1.5 transition-colors hover:bg-muted">
                            <span className="text-muted-foreground">{new Date(g.gameDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>
                            <span className="flex-1">{g.atVs} {g.opponent.abbreviation}</span>
                            <span className={`font-semibold ${g.gameResult === 'W' ? 'text-brand-text' : 'text-danger'}`}>{g.gameResult}</span>
                            <span className="w-16 text-right tabular-nums">{g.score}</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>
              );
            })}
          </div>
        </Section>
      </BlurFade>

      {s.seasonseries?.[0]?.events?.length ? (
        <BlurFade delay={0.22}>
          <Section title="Season series" note={s.seasonseries[0].summary || undefined}>
            <Card className="divide-y">
              {s.seasonseries[0].events.map(e => {
                const h = e.competitors.find(c => c.homeAway === 'home'), a = e.competitors.find(c => c.homeAway === 'away');
                return (
                  <Link key={e.id} to={`/games/${e.id}`} className="flex items-center justify-between gap-3 px-5 py-3 text-sm transition-colors hover:bg-muted">
                    <span className="text-muted-foreground">{new Date(e.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>
                    <span className="flex-1 text-center">{a?.team.abbreviation} @ {h?.team.abbreviation}</span>
                    <span className="tabular-nums">{e.statusType?.completed ? `${a?.score}-${h?.score}` : 'Upcoming'}</span>
                  </Link>
                );
              })}
            </Card>
          </Section>
        </BlurFade>
      ) : null}

      <p className="rounded-xl border p-5 text-center text-xs leading-relaxed text-muted-foreground">
        For information and entertainment only. This isn't betting advice. If you bet, you must be of legal age where you live.
        If gambling is causing problems for you or someone you know, call or text 1-800-GAMBLER.
      </p>
    </div>
  );
}
