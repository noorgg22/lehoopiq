/**
 * "Your teams" on the home page: for each followed team, its record, last
 * result, next game and who's hurt. Everything comes from ESPN, fetched in
 * the browser like the rest of the home page.
 */

const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba';

export interface TeamGame {
  id: string;
  date: string;
  state: 'pre' | 'in' | 'post';
  detail: string;           // "Tue 7:00 PM EST", "Q3 4:12", "Final"
  home: boolean;            // our team is at home
  neutral: boolean;
  opp: { abbr: string; name: string };
  us: number | null;        // scores, once the game has started
  them: number | null;
  tv: string | null;
}

export interface Injury {
  id: string;
  name: string;
  position: string;
  status: string;           // "Out", "Day-To-Day"
  what: string;             // "Shoulder sprain"
  returnDate: string | null;
}

export interface MyTeam {
  code: string;             // ESPN code, e.g. "bos"
  id: string;
  name: string;
  abbr: string;
  record: string;
  last: TeamGame | null;
  next: TeamGame | null;
  injuries: Injury[];
}

const get = (url: string) => fetch(url, { signal: AbortSignal.timeout(12000) }).then(r => { if (!r.ok) throw new Error(String(r.status)); return r.json(); });
const score = (s: unknown) => {
  const v = typeof s === 'object' && s ? (s as { value?: number; displayValue?: string }).value ?? Number((s as { displayValue?: string }).displayValue) : Number(s);
  return Number.isFinite(v) ? Number(v) : null;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function toGame(e: any, teamId: string): TeamGame | null {
  const c = e?.competitions?.[0];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const us = c?.competitors?.find((x: any) => String(x.team?.id ?? x.id) === teamId);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const them = c?.competitors?.find((x: any) => x !== us);
  if (!us || !them) return null;
  const st = c.status?.type ?? {};
  const state = st.state === 'in' ? 'in' : st.state === 'post' ? 'post' : 'pre';
  return {
    id: String(e.id), date: e.date, state,
    detail: state === 'pre'
      ? new Date(e.date).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
      : st.shortDetail ?? '',
    home: us.homeAway === 'home', neutral: Boolean(c.neutralSite),
    opp: { abbr: them.team?.abbreviation ?? '', name: them.team?.shortDisplayName ?? them.team?.displayName ?? '' },
    us: state === 'pre' ? null : score(us.score), them: state === 'pre' ? null : score(them.score),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    tv: c.broadcasts?.map((b: any) => b.media?.shortName ?? b.names?.[0]).find(Boolean) ?? null,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let injuries: Promise<any[]> | null = null;
function leagueInjuries() {
  injuries ??= get(`${ESPN}/injuries`).then(d => d.injuries ?? []).catch(() => { injuries = null; return []; });
  return injuries;
}

export async function loadMyTeam(code: string): Promise<MyTeam> {
  const [info, schedule, hurt] = await Promise.all([
    get(`${ESPN}/teams/${code}`),
    get(`${ESPN}/teams/${code}/schedule`).catch(() => null),
    leagueInjuries(),
  ]);
  const t = info.team;
  const id = String(t.id);
  const events = schedule?.events ?? [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const finished = events.filter((e: any) => e.competitions?.[0]?.status?.type?.completed);
  const last = finished.length ? toGame(finished[finished.length - 1], id) : null;
  const next = t.nextEvent?.[0] ? toGame(t.nextEvent[0], id) : null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const list = hurt.find((g: any) => String(g.id) === id)?.injuries ?? [];
  return {
    code, id, name: t.displayName, abbr: t.abbreviation,
    record: t.record?.items?.[0]?.summary ?? '',
    last: last && last.id !== next?.id ? last : null,
    next: next && next.state !== 'post' ? next : null,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    injuries: list.map((i: any) => {
      const d = i.details ?? {};
      const what = [d.type, d.detail && d.detail !== d.type ? d.detail.toLowerCase() : null].filter(Boolean).join(' ');
      const athleteId = String(i.athlete?.links?.[0]?.href?.match(/\/id\/(\d+)/)?.[1] ?? i.athlete?.headshot?.href?.match(/full\/(\d+)\.png/)?.[1] ?? '');
      return {
        id: athleteId, name: i.athlete?.displayName ?? '', position: i.athlete?.position?.abbreviation ?? '',
        status: i.status ?? '', what, returnDate: d.returnDate ?? null,
      };
    // Out first, then day-to-day.
    }).sort((a: Injury, b: Injury) => Number(b.status === 'Out') - Number(a.status === 'Out')),
  };
}
