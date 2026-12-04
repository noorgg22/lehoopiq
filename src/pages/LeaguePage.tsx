import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import LeaderBoard from '../components/LeaderBoard';
import { BlurFade, Empty, Loading, PageHeader, Photo, Tabs } from '../components/kit';
import { getCurrentSeasonLabel } from '../season';
import { headshotUrl, logoUrl } from '../team/color';
import { DivergingBar, FaceStack, GOOD, BAD } from '../team/visuals';

type View = 'teams' | 'lineups' | 'impact' | 'leaders';
const TABS: { value: View; label: string }[] = [
  { value: 'teams', label: 'Team ratings' },
  { value: 'lineups', label: 'Best lineups' },
  { value: 'impact', label: 'Player impact' },
  { value: 'leaders', label: 'Stat leaders' },
];

const one = (x: number) => x.toFixed(1);
/** +1.2 / −1.2 / 0.0, with values that round to zero shown without a sign. */
const signed = (x: number | null) => {
  if (x === null) return '—';
  const r = Math.round(x * 10) / 10;
  return `${r > 0 ? '+' : r < 0 ? '−' : ''}${Math.abs(r).toFixed(1)}`;
};
const lastName = (name: string) => {
  const parts = name.split(' ');
  return parts.length > 1 && /^(jr\.?|sr\.?|ii|iii|iv)$/i.test(parts.at(-1)!) ? parts.at(-2)! : parts.at(-1)!;
};

/** Fetch JSON for a URL, keyed so a new URL shows loading again. */
function useApi<T>(url: string) {
  const [state, setState] = useState<{ url: string; data: T | null; failed: boolean } | null>(null);
  useEffect(() => {
    let current = true;
    fetch(url, { signal: AbortSignal.timeout(15000) })
      .then(r => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then(data => { if (current) setState({ url, data, failed: false }); })
      .catch(() => { if (current) setState({ url, data: null, failed: true }); });
    return () => { current = false; };
  }, [url]);
  const mine = state?.url === url ? state : null;
  return { data: mine?.data ?? null, failed: mine?.failed ?? false, loading: !mine };
}

function Segmented<T extends string | number>({ label, value, options, onChange }: {
  label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void;
}) {
  return (
    <div className="flex w-fit flex-wrap rounded-full border bg-card p-1 text-sm" role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={String(v)} type="button" aria-pressed={value === v} onClick={() => onChange(v)}
          className={`rounded-full px-3 py-1 font-medium transition-colors ${value === v ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground'}`}>
          {text}
        </button>
      ))}
    </div>
  );
}

/* ---------- Team ratings ---------- */

interface TeamRating { id: string; abbr: string; name: string; games: number; off: number; def: number; net: number; pace: number }

function TeamScatter({ teams }: { teams: TeamRating[] }) {
  const [hover, setHover] = useState<string | null>(null);
  const offs = teams.map(t => t.off), defs = teams.map(t => t.def);
  const pad = 1.5;
  const x0 = Math.min(...offs) - pad, x1 = Math.max(...offs) + pad;
  const y0 = Math.min(...defs) - pad, y1 = Math.max(...defs) + pad;
  const W = 100, H = 72;
  const x = (v: number) => ((v - x0) / (x1 - x0)) * W;
  const y = (v: number) => ((v - y0) / (y1 - y0)) * H; // lower (better) defense sits higher up
  const avgO = offs.reduce((a, b) => a + b, 0) / offs.length, avgD = defs.reduce((a, b) => a + b, 0) / defs.length;
  const t = teams.find(t => t.abbr === hover);
  return (
    <div className="flex flex-col gap-3 rounded-2xl border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-semibold">Offense vs defense</h3>
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {t ? <><span className="font-semibold text-foreground">{t.name}</span> · Off {one(t.off)} · Def {one(t.def)} · Net {signed(t.net)}</> : 'Points per 100 possessions. Up and right is better.'}
        </p>
      </div>
      <div className="relative w-full" style={{ aspectRatio: `${W} / ${H}` }}>
        <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 size-full overflow-visible" role="img" aria-label="Team offensive and defensive ratings; the ranked list below has the numbers.">
          <line x1={x(avgO)} x2={x(avgO)} y1={0} y2={H} stroke="currentColor" strokeOpacity={0.2} strokeDasharray="1 1.5" strokeWidth={0.25} />
          <line x1={0} x2={W} y1={y(avgD)} y2={y(avgD)} stroke="currentColor" strokeOpacity={0.2} strokeDasharray="1 1.5" strokeWidth={0.25} />
          {[['Good offense, good defense', W - 1, 2.5, 'end'], ['Good defense', 1, 2.5, 'start'], ['Good offense', W - 1, H - 1.5, 'end'], ['Struggling', 1, H - 1.5, 'start']].map(([label, lx, ly, anchor]) => (
            <text key={label as string} x={lx as number} y={ly as number} textAnchor={anchor as 'start' | 'end'} fontSize={2.2} fill="currentColor" fillOpacity={0.45} fontWeight={600}>{label}</text>
          ))}
        </svg>
        {teams.map(team => (
          <Link
            key={team.id}
            to={`/teams/${team.abbr.toLowerCase()}`}
            onMouseEnter={() => setHover(team.abbr)}
            onMouseLeave={() => setHover(null)}
            onFocus={() => setHover(team.abbr)}
            aria-label={`${team.name}: offense ${one(team.off)}, defense ${one(team.def)}`}
            className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full transition-transform hover:z-10 hover:scale-125"
            style={{ left: `${x(team.off)}%`, top: `${(y(team.def) / H) * 100}%` }}
          >
            <img src={logoUrl(team.abbr)} alt="" className="size-7 object-contain drop-shadow sm:size-10" />
          </Link>
        ))}
      </div>
      <div className="flex justify-between text-[11px] text-muted-foreground">
        <span>← weaker offense</span><span>↑ better defense</span><span>stronger offense →</span>
      </div>
    </div>
  );
}

function TeamsView() {
  const { data, failed, loading } = useApi<{ teams: TeamRating[] }>('/api/league/teams');
  if (loading) return <Loading label="Loading team ratings…" />;
  if (failed || !data) return <Empty>Team ratings couldn't be loaded. Please try again soon.</Empty>;
  const ranked = [...data.teams].sort((a, b) => b.net - a.net);
  return (
    <div className="flex flex-col gap-6">
      <TeamScatter teams={data.teams} />
      <ol className="flex flex-col gap-2">
        {ranked.map((t, i) => (
          <li key={t.id}>
            <Link to={`/teams/${t.abbr.toLowerCase()}`} className="grid grid-cols-[1.5rem_2rem_1fr_4rem] items-center gap-3 rounded-xl border bg-card px-3 py-2.5 transition-colors hover:bg-muted sm:grid-cols-[1.5rem_2rem_1fr_8rem_4rem_4rem_4rem]">
              <span className="text-right text-xs tabular-nums text-muted-foreground">{i + 1}</span>
              <img src={logoUrl(t.abbr)} alt="" className="size-8 object-contain" />
              <span className="truncate text-sm font-medium">{t.name}</span>
              <span className="hidden sm:block"><DivergingBar value={t.net} max={15} /></span>
              <span className="text-right font-display text-lg font-bold tabular-nums" style={{ color: t.net >= 0 ? GOOD : BAD }}>{signed(t.net)}</span>
              <span className="hidden text-right text-xs tabular-nums text-muted-foreground sm:block">Off {one(t.off)}</span>
              <span className="hidden text-right text-xs tabular-nums text-muted-foreground sm:block">Def {one(t.def)}</span>
            </Link>
          </li>
        ))}
      </ol>
      <p className="text-xs text-muted-foreground">Net rating = points scored minus allowed per 100 possessions, from games where our lineup rebuild matched the official box score.</p>
    </div>
  );
}

/* ---------- Lineups ---------- */

interface Unit { team: string; players: string[]; minutes: number; games: number; pm: number; off: number; def: number; net: number }

function LineupsView() {
  const [size, setSize] = useState<2 | 3 | 5>(5);
  const [order, setOrder] = useState<'best' | 'worst' | 'minutes'>('best');
  const { data, failed, loading } = useApi<{ units: Unit[]; names: Record<string, string>; min: number; total: number }>(`/api/league/units?size=${size}&order=${order}`);
  const names = new Map(Object.entries(data?.names ?? {}));
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap gap-2">
        <Segmented label="Group size" value={size} options={[[5, '5-man'], [3, '3-man'], [2, 'Duos']]} onChange={setSize} />
        <Segmented label="Order" value={order} options={[['best', 'Best'], ['worst', 'Worst'], ['minutes', 'Most used']]} onChange={setOrder} />
      </div>
      {loading ? <Loading label="Loading lineups…" /> : failed || !data ? <Empty>Lineups couldn't be loaded. Please try again soon.</Empty> : (
        <>
          <p className="text-sm text-muted-foreground">{data.total} {size === 2 ? 'duos' : `${size}-man groups`} across the NBA with {data.min}+ minutes together.</p>
          <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {data.units.map((u, i) => (
              <li key={`${u.team}-${u.players.join()}`} className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
                <div className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2">
                    <span className="w-5 text-xs font-bold tabular-nums text-muted-foreground">{i + 1}</span>
                    <img src={logoUrl(u.team)} alt={u.team} className="size-7 object-contain" />
                  </span>
                  <span className="flex flex-col items-end">
                    <span className="font-display text-2xl font-bold tabular-nums leading-none" style={{ color: u.net >= 0 ? GOOD : BAD }}>{signed(u.net)}</span>
                    <span className="mt-1 text-[10px] uppercase tracking-wider text-muted-foreground">Net rating</span>
                  </span>
                </div>
                <FaceStack ids={u.players} names={names} size={size === 5 ? 34 : 40} />
                <p className="text-sm font-medium leading-snug">
                  {u.players.map((id, k) => (
                    <span key={id}>{k > 0 && ' · '}<Link to={`/players/${id}`} className="hover:underline">{lastName(names.get(id) ?? id)}</Link></span>
                  ))}
                </p>
                <DivergingBar value={u.net} />
                <p className="text-xs tabular-nums text-muted-foreground">{Math.round(u.minutes)} min · {u.games} games · {u.pm > 0 ? '+' : ''}{u.pm} · Off {one(u.off)} · Def {one(u.def)}</p>
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  );
}

/* ---------- Player impact ---------- */

interface Impact { id: string; name: string; team: string; onMinutes: number; onNet: number; offNet: number; swing: number }

function ImpactView() {
  const [order, setOrder] = useState<'best' | 'worst'>('best');
  const { data, failed, loading } = useApi<{ players: Impact[]; min: number }>(`/api/league/impact?order=${order}`);
  return (
    <div className="flex flex-col gap-5">
      <Segmented label="Order" value={order} options={[['best', 'Biggest lift'], ['worst', 'Biggest drop']]} onChange={setOrder} />
      {loading ? <Loading label="Loading player impact…" /> : failed || !data ? <Empty>Player impact couldn't be loaded. Please try again soon.</Empty> : (
        <>
          <ol className="flex flex-col gap-2">
            {data.players.map((p, i) => (
              <li key={`${p.team}-${p.id}`}>
                <Link to={`/players/${p.id}`} className="grid grid-cols-[1.5rem_3rem_1fr_4.5rem] items-center gap-3 rounded-xl border bg-card px-3 py-2.5 transition-colors hover:bg-muted sm:grid-cols-[1.5rem_3rem_1fr_10rem_4.5rem]">
                  <span className="text-right text-xs tabular-nums text-muted-foreground">{i + 1}</span>
                  <span className="relative">
                    <Photo sources={[headshotUrl(p.id)]} alt="" className="size-12 rounded-full bg-muted object-cover" />
                    <img src={logoUrl(p.team)} alt="" className="absolute -bottom-1 -right-1 size-5 rounded-full bg-card object-contain p-0.5" />
                  </span>
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-sm font-semibold">{p.name}</span>
                    <span className="text-xs tabular-nums text-muted-foreground">On {signed(p.onNet)} · Off {signed(p.offNet)} · {Math.round(p.onMinutes)} min</span>
                  </span>
                  <span className="hidden sm:block"><DivergingBar value={p.swing} max={40} /></span>
                  <span className="text-right font-display text-xl font-bold tabular-nums" style={{ color: p.swing >= 0 ? GOOD : BAD }}>{signed(p.swing)}</span>
                </Link>
              </li>
            ))}
          </ol>
          <p className="text-xs text-muted-foreground">
            Net rating swing: how much better (or worse) the team does per 100 possessions with the player on the court than off it. Players with {data.min}+ minutes on and 120+ off. On/off reflects teammates and opponents too, so read it alongside the lineup numbers.
          </p>
        </>
      )}
    </div>
  );
}

export default function LeaguePage() {
  const [params, setParams] = useSearchParams();
  const asked = params.get('tab');
  const tab: View = TABS.some(t => t.value === asked) ? (asked as View) : 'teams';
  return (
    <div className="flex flex-col gap-10">
      <PageHeader title="League" subtitle={`Team ratings, the best lineups in the NBA, player impact and stat leaders · ${getCurrentSeasonLabel()}`} />
      <div className="flex flex-col gap-8">
        <Tabs label="League section" tabs={TABS} value={tab} onChange={v => setParams(v === 'teams' ? {} : { tab: v }, { replace: true, preventScrollReset: true })} />
        <BlurFade key={tab}>
          {tab === 'teams' && <TeamsView />}
          {tab === 'lineups' && <LineupsView />}
          {tab === 'impact' && <ImpactView />}
          {tab === 'leaders' && <LeaderBoard />}
        </BlurFade>
      </div>
    </div>
  );
}
