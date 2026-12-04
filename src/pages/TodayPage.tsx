import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, Crosshair, Dices, GitCompare, LineChart, Play, Trophy } from 'lucide-react';
import { TEAM_TOOLS } from '../tools';
import { TonightCard, type OurLine, type TonightGame } from '../home/TonightCard';
import { useSaved } from '../saved';
import { InstallHint } from '../home/InstallHint';
import { logoUrl } from '../team/color';
import FlickeringGrid from '../components/FlickeringGrid';
import LeaderBoard from '../components/LeaderBoard';
import { TikTokFeed } from '../components/TikTokFeed';
import { LiveRecord } from '../components/LiveRecord';
import { TIKTOK_URL } from './VideosPage';
import { BlurFade, Card, Empty, Loading, Photo, PillHeading } from '../components/kit';
import { getCurrentSeasonLabel } from '../season';
import { fetchStandings, type StandingsRow } from '../parseStandings';

const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba';

interface Game    { id: string; home: { name: string; logo: string }; away: { name: string; logo: string }; homeScore: number; awayScore: number; status: string; period: number; clock: string; line: string | null; total: number | null; }
interface TopScorer { id: string; name: string; team: string; points: number; headshot: string; }

const DELAY = 0.04;

/** A calendar day in New York (where the NBA keeps its schedule), offset from today. */
function nyDay(offset: number) {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
  const d = new Date(`${today}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d;
}
const DAYS = [-3, -2, -1, 0, 1, 2, 3, 4, 5, 6];
const dayLabel = (offset: number) => offset === 0 ? 'Tonight' : offset === -1 ? 'Yesterday' : offset === 1 ? 'Tomorrow'
  : nyDay(offset).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });

/** An ESPN scoreboard event as a matchup card. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function toTonight(e: any): TonightGame {
  const comp = e.competitions?.[0];
  const side = (c: any) => ({
    abbr: c?.team?.abbreviation ?? '', name: c?.team?.shortDisplayName ?? '',
    record: c?.records?.find((r: any) => r.type === 'total' || r.name === 'overall')?.summary ?? null,
    score: Number(c?.score ?? 0),
  });
  const st = comp?.status?.type;
  return {
    id: e.id,
    state: st?.state === 'in' ? 'in' : st?.state === 'post' ? 'post' : 'pre',
    detail: st?.state === 'pre'
      ? new Date(e.date).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })
      : st?.shortDetail ?? '',
    tv: comp?.broadcasts?.flatMap((b: any) => b.names ?? [])[0] ?? null,
    neutral: Boolean(comp?.neutralSite),
    away: side(comp?.competitors?.find((c: any) => c.homeAway === 'away')),
    home: side(comp?.competitors?.find((c: any) => c.homeAway === 'home')),
    vegas: { details: comp?.odds?.[0]?.details ?? null, total: comp?.odds?.[0]?.overUnder ?? null },
  };
}



function StandingsSnapshot({ rows, conf }: { rows: StandingsRow[]; conf: StandingsRow['conf'] }) {
  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-sm font-semibold text-muted-foreground">{conf}ern Conference</h3>
      <Card className="overflow-hidden">
        <ol className="divide-y">
          {rows.filter(r => r.conf === conf).slice(0, 6).map(row => (
            <li key={row.abbr}>
              <Link
                to={`/teams/${row.abbr.toLowerCase()}`}
                className="flex items-center gap-3 px-4 py-3 text-sm transition-colors hover:bg-muted"
              >
                <span className="w-4 text-right tabular-nums text-muted-foreground">{row.rank}</span>
                <img src={row.logo} alt="" className="size-6 shrink-0 object-contain" />
                <span className="flex-1 truncate font-medium">{row.shortName}</span>
                <span className="tabular-nums text-muted-foreground">{row.wins}-{row.losses}</span>
              </Link>
            </li>
          ))}
        </ol>
      </Card>
    </div>
  );
}

export default function TodayPage() {
  const [standings,    setStandings]    = useState<StandingsRow[]>([]);
  const [games,        setGames]        = useState<Game[]>([]);
  const [tonight,      setTonight]      = useState<TonightGame[]>([]);
  const [lines,        setLines]        = useState<Record<string, OurLine>>({});
  const [day, setDay] = useState(0);
  const [other, setOther] = useState<{ day: number; games: TonightGame[] | null } | null>(null);
  useEffect(() => {
    if (day === 0) return;
    let current = true;
    const ymd = nyDay(day).toISOString().slice(0, 10).replace(/-/g, '');
    fetch(`${ESPN}/scoreboard?dates=${ymd}`, { signal: AbortSignal.timeout(12000) })
      .then(r => r.json())
      .then(d => { if (current) setOther({ day, games: (d.events ?? []).map(toTonight) }); })
      .catch(() => { if (current) setOther({ day, games: [] }); });
    return () => { current = false; };
  }, [day]);
  const favorites = useSaved().teams;
  const isFav = (g: TonightGame) => favorites.includes(g.home.abbr.toLowerCase()) || favorites.includes(g.away.abbr.toLowerCase());
  const dayGames = day === 0 ? tonight : other?.day === day ? other.games : null;
  const orderedTonight = [...(dayGames ?? [])].sort((a, b) => Number(isFav(b)) - Number(isFav(a)));
  const [topScorers,   setTopScorers]   = useState<TopScorer[]>([]);
  const [lastNightDate, setLastNightDate] = useState('');
  const [news,         setNews]         = useState<{ headline: string; time: string; tag: string; link: string }[]>([]);
  const [loading,      setLoading]      = useState(true);
  const [lastUpdated,  setLastUpdated]  = useState('');

  const fetchAll = useCallback(async () => {
    try {
      const [scoreRes, newsRes] = await Promise.all([
        fetch(`${ESPN}/scoreboard`),
        fetch(`${ESPN}/news?limit=12`),
      ]);
      const scoreData = await scoreRes.json();
      const events = scoreData.events || [];
      setGames(events.map((e: any) => {
        const comp   = e.competitions?.[0];
        const home   = comp?.competitors?.find((c: any) => c.homeAway === 'home');
        const away   = comp?.competitors?.find((c: any) => c.homeAway === 'away');
        const status = comp?.status;
        const isPre  = status?.type?.state === 'pre';
        return {
          id: e.id,
          home: { name: home?.team?.shortDisplayName || '', logo: home?.team?.logo || '' },
          away: { name: away?.team?.shortDisplayName || '', logo: away?.team?.logo || '' },
          homeScore: parseInt(home?.score || '0'),
          awayScore: parseInt(away?.score || '0'),
          status: isPre
            ? new Date(e.date).toLocaleString('en-US', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })
            : status?.type?.shortDetail || '',
          period: status?.period || 0,
          clock:  status?.displayClock || '',
          line:   comp?.odds?.[0]?.details ?? null,
          total:  comp?.odds?.[0]?.overUnder ?? null,
        };
      }));

      setTonight(events.map(toTonight));
      // Our lines for games that haven't started (computed and cached on the server).
      fetch('/api/lines', { signal: AbortSignal.timeout(20000) })
        .then(r => (r.ok ? r.json() : null))
        .then(d => { if (d?.games) setLines(d.games); })
        .catch(() => {});

      // Extract top scorers from final games
      const scorers: TopScorer[] = [];
      let finalGameDate = '';
      for (const ev of events) {
        const comp = ev.competitions?.[0];
        const statusDetail = comp?.status?.type?.shortDetail || '';
        if (!statusDetail.toLowerCase().includes('final')) continue;
        if (!finalGameDate && ev.date) {
          finalGameDate = new Date(ev.date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
        }
        for (const competitor of (comp?.competitors || [])) {
          const leaders = competitor?.leaders || [];
          const pointsLeader = leaders.find((l: any) => l.name === 'points' || l.displayName === 'Points');
          if (pointsLeader) {
            const athlete = pointsLeader.leaders?.[0]?.athlete;
            const value = parseFloat(pointsLeader.leaders?.[0]?.displayValue || pointsLeader.leaders?.[0]?.value || '0');
            if (athlete && value > 0) {
              scorers.push({
                id: String(athlete.id ?? ''),
                name: athlete.displayName || '',
                team: competitor?.team?.abbreviation || competitor?.team?.shortDisplayName || '',
                points: value,
                headshot: (typeof athlete.headshot === 'string' ? athlete.headshot : athlete.headshot?.href) || (athlete.id ? `https://a.espncdn.com/i/headshots/nba/players/full/${athlete.id}.png` : ''),
              });
            }
          }
        }
      }
      // Nothing final yet today: use yesterday's games.
      if (!scorers.length) {
        const y = new Date(Date.now() - 864e5).toLocaleDateString('en-CA', { timeZone: 'America/New_York' }).replace(/-/g, '');
        const prev = await fetch(`${ESPN}/scoreboard?dates=${y}`).then(r => r.json()).catch(() => null);
        for (const ev of prev?.events ?? []) {
          const comp = ev.competitions?.[0];
          if (!comp?.status?.type?.completed) continue;
          if (!finalGameDate) finalGameDate = new Date(ev.date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
          for (const competitor of comp.competitors ?? []) {
            const pl = (competitor.leaders ?? []).find((l: any) => l.name === 'points');
            const top = pl?.leaders?.[0];
            if (top?.athlete && Number(top.value ?? top.displayValue) > 0) {
              scorers.push({ id: String(top.athlete.id ?? ''), name: top.athlete.displayName ?? '', team: competitor.team?.abbreviation ?? '', points: Number(top.value ?? top.displayValue), headshot: (typeof top.athlete.headshot === 'string' ? top.athlete.headshot : top.athlete.headshot?.href) || `https://a.espncdn.com/i/headshots/nba/players/full/${top.athlete.id}.png` });
            }
          }
        }
      }
      scorers.sort((a, b) => b.points - a.points);
      setTopScorers(scorers.slice(0, 5));
      setLastNightDate(finalGameDate);
      const newsData = await newsRes.json();
      // Filter: keep only articles where every league-type category is NBA or Fantasy
      const nbaArticles = (newsData.articles || []).filter((a: any) => {
        const cats = a.categories || [];
        const leagueCats = cats.filter((c: any) => c.type === 'league');
        if (leagueCats.length === 0) return true; // no league tag = keep
        return leagueCats.every((c: any) => c.description === 'NBA' || c.description === 'Fantasy');
      });
      setNews(nbaArticles.slice(0, 8).map((a: any) => ({
        headline: a.headline || '',
        time:     a.published ? new Date(a.published).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '',
        tag:      a.categories?.[0]?.description || 'NBA',
        link:     a.links?.web?.href || '#',
      })));
    } catch (e) { console.error('ESPN fetch failed', e); }

    try {
      const parsed = await fetchStandings();
      if (parsed.length > 0) setStandings(parsed);
    } catch (e) { console.error('Standings fetch failed', e); }

    setLastUpdated(new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit' }));
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchAll();
    const interval = setInterval(fetchAll, 60000);
    return () => clearInterval(interval);
  }, [fetchAll]);

  return (
    <div className="flex flex-col gap-16">
      <section className="flex flex-col justify-between gap-6 sm:flex-row">
        <div className="order-2 flex flex-col gap-3 sm:order-1">
          <BlurFade>
            <h1 className="text-5xl font-bold lg:text-[64px] lg:leading-none">LeHoopIQ</h1>
          </BlurFade>
          <BlurFade delay={DELAY}>
            <p className="max-w-md text-muted-foreground md:text-lg lg:text-xl">
              Live scores, our own game lines, lineup and 3‑man unit analysis, shot charts, and every box score of the season.
            </p>
          </BlurFade>
          <BlurFade delay={DELAY * 2} className="mt-3 flex flex-wrap gap-3">
            <Link to="/teams" className="rounded-full bg-brand px-4 py-1.5 text-sm font-medium text-white shadow-sm transition-colors hover:bg-brand-hover">
              Analyze a team
            </Link>
            <Link to="/standings" className="rounded-full border px-4 py-1.5 text-sm font-medium transition-colors hover:bg-muted">
              Standings
            </Link>
            <Link to="/league" className="rounded-full border px-4 py-1.5 text-sm font-medium transition-colors hover:bg-muted">
              League
            </Link>
          </BlurFade>
        </div>
        <BlurFade delay={DELAY} className="order-1 shrink-0 sm:order-2">
          <img src="/logo.png" alt="" className="size-24 rounded-full border object-cover shadow-lg ring-4 ring-muted md:size-32" />
        </BlurFade>
      </section>

      <InstallHint />

      <BlurFade delay={DELAY * 3}>
        <section className="flex flex-col gap-5" aria-labelledby="tonight-title">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div className="flex flex-col gap-1">
              <span className="text-xs font-semibold uppercase tracking-widest text-brand-text">{nyDay(day).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' })}</span>
              <h2 id="tonight-title" className="text-3xl font-bold sm:text-4xl">{dayLabel(day)}</h2>
            </div>
            {dayGames && dayGames.length > 0 && <span className="text-sm text-muted-foreground">{dayGames.length} {dayGames.length === 1 ? 'game' : 'games'}{day === 0 ? ' · our line vs Vegas on each' : ''}</span>}
          </div>
          <nav aria-label="Choose a day" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {DAYS.map(offset => {
              const d = nyDay(offset);
              const on = offset === day;
              return (
                <button key={offset} type="button" aria-pressed={on} onClick={() => setDay(offset)}
                  className={`flex w-14 shrink-0 flex-col items-center rounded-2xl border py-2 transition-colors ${on ? 'border-transparent bg-foreground text-background' : 'bg-card hover:bg-muted'}`}>
                  <span className={`text-[10px] font-semibold uppercase tracking-wide ${on ? '' : 'text-muted-foreground'}`}>{offset === 0 ? 'Today' : d.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' })}</span>
                  <span className="font-display text-lg font-bold tabular-nums leading-tight">{d.getUTCDate()}</span>
                </button>
              );
            })}
          </nav>
          {favorites.length > 0 && (
            <nav aria-label="Your teams" className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Your teams</span>
              {favorites.map(code => (
                <Link key={code} to={`/teams/${code}`} className="inline-flex items-center gap-1.5 rounded-full border bg-card py-1 pl-1 pr-3 text-sm font-medium transition-colors hover:bg-muted">
                  <img src={logoUrl(code)} alt="" className="size-6 object-contain" />
                  {code.toUpperCase()}
                </Link>
              ))}
            </nav>
          )}
          {loading || dayGames === null ? <Loading label="Loading games..." /> : dayGames.length === 0 ? (
            <Empty>No games {day === 0 ? 'today' : 'this day'}.</Empty>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {orderedTonight.map(g => <TonightCard key={g.id} game={g} line={lines[g.id]} favorite={isFav(g)} />)}
            </div>
          )}
          <LiveRecord compact />
        </section>
      </BlurFade>

      {topScorers.length > 0 && (
        <BlurFade delay={DELAY * 3.2}>
          <section className="flex flex-col gap-5">
            <div className="flex items-baseline justify-between gap-4">
              <h2 className="text-xl font-bold">Last night's best</h2>
              <span className="text-xs text-muted-foreground">{lastNightDate}</span>
            </div>
            <ol className="-mx-1 flex snap-x gap-3 overflow-x-auto px-1 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {topScorers.map((scorer, i) => (
                <li key={`${scorer.name}-${i}`} className="relative w-40 shrink-0 snap-start overflow-hidden rounded-2xl border bg-card text-center transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg sm:w-44">
                  <Link to={scorer.id ? `/players/${scorer.id}` : '#'} className="flex flex-col items-center gap-2 px-3 pb-4 pt-5">
                  {i === 0 && <span className="absolute left-2 top-2 rounded-full bg-brand px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">Top</span>}
                  <Photo sources={[scorer.headshot]} alt="" className="size-20 rounded-full bg-muted object-cover ring-4 ring-muted" />
                  <span className="w-full truncate text-sm font-semibold">{scorer.name}</span>
                  <span className="text-xs text-muted-foreground">{scorer.team}</span>
                  <span className="font-display text-3xl font-bold tabular-nums leading-none">{scorer.points}<span className="ml-1 text-xs font-medium text-muted-foreground">PTS</span></span>
                  </Link>
                </li>
              ))}
            </ol>
          </section>
        </BlurFade>
      )}

      <BlurFade delay={DELAY * 3.3}>
        <section className="flex flex-col gap-8" aria-labelledby="explore-title">
          <PillHeading pill="Analysis" title="Go deeper than the box score" subtitle="Every team, every game this season. Pick a tool to jump in." />
          <h2 id="explore-title" className="sr-only">Explore the data</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[
              { to: '/guess', title: 'Whose Shots?', text: 'The daily puzzle: name the NBA player from his shot chart in six guesses.', icon: Crosshair },
              { to: '/standings?view=odds', title: 'Playoff odds', text: 'Every team\'s chance to make the playoffs and win the title, from 20,000 simulated seasons.', icon: Dices },
              { to: '/league', title: 'League rankings', text: 'Every team on one offense vs defense chart, the best lineups in the NBA and player impact rankings.', icon: Trophy },
              ...TEAM_TOOLS.map(t => ({ to: `/teams?tool=${t.tab}`, title: t.title, text: t.text, icon: t.icon })),
              { to: '/compare', title: 'Compare players', text: 'Any two players side by side, with zone-by-zone shooting and both shot charts.', icon: GitCompare },
              ...(games[0] ? [{ to: `/games/${games[0].id}`, title: 'Our game lines', text: 'Our own spread and total for every game next to Vegas, with a live record.', icon: LineChart }] : []),
            ].map(({ to, title, text, icon: Icon }) => (
              <Link key={title} to={to} className="group flex flex-col gap-3 rounded-xl border bg-card p-5 transition-all duration-200 hover:ring-2 hover:ring-border">
                <span className="flex size-10 items-center justify-center rounded-full bg-muted">
                  <Icon className="size-5 text-brand-text" aria-hidden="true" />
                </span>
                <span className="font-display text-lg font-semibold">{title}</span>
                <span className="text-sm text-muted-foreground">{text}</span>
                <span className="mt-auto inline-flex items-center gap-1 text-sm font-medium text-brand-text">
                  Try it <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                </span>
              </Link>
            ))}
          </div>
        </section>
      </BlurFade>



      <BlurFade delay={DELAY * 5}>
        <section className="flex flex-col gap-6">
          <div className="flex items-baseline justify-between gap-4">
            <h2 className="text-xl font-bold">Standings</h2>
            <Link to="/standings" className="flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground">
              Full standings <ArrowUpRight className="size-4" aria-hidden="true" />
            </Link>
          </div>
          {loading ? <Loading label="Loading standings..." /> : standings.length === 0 ? (
            <Empty>Standings couldn't be loaded. Please try again soon.</Empty>
          ) : (
            <div className="grid gap-6 sm:grid-cols-2">
              <StandingsSnapshot rows={standings} conf="East" />
              <StandingsSnapshot rows={standings} conf="West" />
            </div>
          )}
        </section>
      </BlurFade>

      <BlurFade delay={DELAY * 6}>
        <section className="flex flex-col gap-8">
          <PillHeading pill="League Leaders" title="Who's on top" subtitle={`Top five per game, ${getCurrentSeasonLabel()} season`} />
          <LeaderBoard limit={5} />
        </section>
      </BlurFade>

      <BlurFade delay={DELAY * 3.5}>
        <section className="relative mt-4 rounded-xl border px-4 py-12 sm:px-6">
          <span className="absolute -top-4 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-xl border bg-brand px-4 py-1 text-sm font-medium text-white">
            Daily Videos
          </span>
          <div className="absolute inset-x-0 top-0 h-1/2 overflow-hidden rounded-xl">
            <FlickeringGrid />
          </div>
          <div className="relative flex flex-col items-center gap-5 text-center">
            <h2 className="text-3xl font-bold sm:text-4xl">Watch us on TikTok</h2>
            <p className="max-w-md text-balance text-muted-foreground">
              New NBA videos every day from LeHoopIQ.
            </p>
            <TikTokFeed username="lehoopiq" ready={!loading} />
            <a
              href={TIKTOK_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-full bg-brand px-4 py-1.5 text-sm font-medium text-white shadow-sm transition-colors hover:bg-brand-hover"
            >
              <Play className="size-3.5" aria-hidden="true" />
              Watch @lehoopiq
              <span className="sr-only">(opens TikTok in a new tab)</span>
            </a>
            <Link to="/videos" className="text-sm font-medium text-muted-foreground underline underline-offset-4 hover:text-foreground">
              Open the Videos page
            </Link>
          </div>
        </section>
      </BlurFade>

      <BlurFade delay={DELAY * 7}>
        <section className="flex flex-col gap-6">
          <h2 className="text-xl font-bold">NBA News</h2>
          {loading ? <Loading label="Loading news..." /> : news.length === 0 ? (
            <Empty>No news to show right now.</Empty>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2">
              {news.map((item, i) => (
                <li key={`${item.link}-${i}`}>
                  <a
                    href={item.link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex h-full flex-col justify-between gap-4 rounded-xl border bg-card p-5 transition-all duration-200 hover:ring-2 hover:ring-border"
                  >
                    <span className="flex items-start justify-between gap-3">
                      <span className="font-medium leading-snug">{item.headline}</span>
                      <ArrowUpRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    </span>
                    <span className="text-xs text-muted-foreground">{item.time}</span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>
      </BlurFade>

      <BlurFade delay={DELAY * 8}>
        <section className="relative mt-4 rounded-xl border px-6 py-12">
          <span className="absolute -top-4 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-xl border bg-brand px-4 py-1 text-sm font-medium text-white">
            Just for fun
          </span>
          <div className="absolute inset-x-0 top-0 h-1/2 overflow-hidden rounded-xl">
            <FlickeringGrid />
          </div>
          <div className="relative flex flex-col items-center gap-5 text-center">
            <h2 className="text-3xl font-bold sm:text-4xl">The Shameless Meter</h2>
            <p className="max-w-md text-balance text-muted-foreground">
              A tribute to the players who have turned foul baiting into an art form.
            </p>
            <Link to="/shameless-meter" className="rounded-full bg-brand px-4 py-1.5 text-sm font-medium text-white shadow-sm transition-colors hover:bg-brand-hover">
              See the rankings
            </Link>
          </div>
        </section>
      </BlurFade>

      <footer className="text-center text-xs text-muted-foreground">
        Data from ESPN.{lastUpdated ? ` Last checked ${lastUpdated}.` : ''}{' '}
        <a href={TIKTOK_URL} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4 hover:text-foreground">
          @lehoopiq on TikTok
        </a>
      </footer>
    </div>
  );
}
