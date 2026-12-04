import { logoUrl } from '../team/color';

const GOOD = 'rgb(46 178 116)';
const BAD = 'rgb(239 96 86)';
const signed = (x: number) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(Math.round(x * 10) / 10)}`;

export interface Step { label: string; value: number; note?: string }

/**
 * How our line is built, as a horizontal waterfall: each step moves the home
 * team's projected margin left (toward the away team) or right (toward the
 * home team), ending at the final margin, with Vegas marked for comparison.
 */
export function Waterfall({ steps, homeAbbr, awayAbbr, vegasMargin, provider, homeColor, awayColor }: {
  steps: Step[]; homeAbbr: string; awayAbbr: string; vegasMargin: number | null; provider: string; homeColor: string; awayColor: string;
}) {
  const rows = steps.map((s, i) => {
    const from = steps.slice(0, i).reduce((t, x) => t + x.value, 0);
    return { ...s, from, to: from + s.value };
  });
  const final = steps.reduce((t, x) => t + x.value, 0);
  const ends = [0, final, ...rows.flatMap(r => [r.from, r.to]), ...(vegasMargin !== null ? [vegasMargin] : [])];
  const lim = Math.max(4, ...ends.map(Math.abs)) * 1.08;
  const x = (v: number) => ((v + lim) / (2 * lim)) * 100;
  const favorite = final >= 0 ? homeAbbr : awayAbbr;
  return (
    <div className="flex flex-col gap-3 rounded-2xl border bg-card p-4 sm:p-5">
      <div className="flex justify-between text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        <span>← {awayAbbr} favored</span>
        <span>{homeAbbr} favored →</span>
      </div>
      <ol className="flex flex-col gap-2.5">
        {rows.map(r => {
          const left = Math.min(x(r.from), x(r.to)), width = Math.max(0.8, Math.abs(x(r.to) - x(r.from)));
          return (
            <li key={r.label} className="grid grid-cols-[5.75rem_1fr_4.25rem] sm:grid-cols-[9rem_1fr_4.5rem] items-center gap-3 text-sm">
              <span className="flex flex-col leading-tight">
                <span className="text-[13px] font-medium sm:text-sm">{r.label}</span>
                {r.note && <span className="text-[11px] text-muted-foreground">{r.note}</span>}
              </span>
              <span className="relative h-6">
                <span className="absolute inset-y-0 w-px bg-border" style={{ left: `${x(0)}%` }} aria-hidden="true" />
                <span className="absolute inset-y-1 rounded-md" style={{ left: `${left}%`, width: `${width}%`, background: r.value >= 0 ? homeColor : awayColor, opacity: r.value === 0 ? 0.35 : 1 }} />
              </span>
              <span className="text-right font-semibold tabular-nums">{signed(r.value)}</span>
            </li>
          );
        })}
        <li className="grid grid-cols-[5.75rem_1fr_4.25rem] sm:grid-cols-[9rem_1fr_4.5rem] items-center gap-3 border-t pt-3 text-sm">
          <span className="font-semibold">Our line</span>
          <span className="relative h-8">
            <span className="absolute inset-y-0 w-px bg-border" style={{ left: `${x(0)}%` }} aria-hidden="true" />
            <span className="absolute inset-y-1 rounded-md" style={{ left: `${Math.min(x(0), x(final))}%`, width: `${Math.max(0.8, Math.abs(x(final) - x(0)))}%`, background: final >= 0 ? homeColor : awayColor, boxShadow: '0 0 0 2px color-mix(in oklch, var(--foreground) 22%, transparent)' }} />
            {vegasMargin !== null && (
              <span className="absolute -inset-y-1 flex flex-col items-center" style={{ left: `${x(vegasMargin)}%`, transform: 'translateX(-50%)' }} title={`${provider}: ${signed(vegasMargin)}`}>
                <span className="h-full w-0.5 rounded bg-foreground" />
              </span>
            )}
          </span>
          <span className="whitespace-nowrap text-right font-display font-bold tabular-nums">{favorite} −{Math.abs(Math.round(final * 2) / 2)}</span>
        </li>
      </ol>
      <p className="text-xs text-muted-foreground">
        Each bar moves the projected margin toward one team, in that team's color.
        {vegasMargin !== null && <> The black tick on the last row is {provider}'s line ({vegasMargin === 0 ? 'even' : `${vegasMargin > 0 ? homeAbbr : awayAbbr} −${Math.abs(vegasMargin)}`}).</>}
      </p>
    </div>
  );
}

/** Big win-chance meter in both teams' colors, with ours and Vegas's. */
export function WinMeter({ homeChance, vegasChance, home, away }: {
  homeChance: number; vegasChance: number | null;
  home: { abbr: string; color: string }; away: { abbr: string; color: string };
}) {
  const a = Math.round((1 - homeChance) * 100), h = 100 - a;
  return (
    <div className="flex flex-col gap-3 rounded-2xl border bg-card p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <span className="flex items-center gap-2">
          <img src={logoUrl(away.abbr)} alt="" className="size-9 object-contain" />
          <span className="font-display text-3xl font-bold tabular-nums">{a}%</span>
        </span>
        <span className="text-center text-xs text-muted-foreground">Our win chance</span>
        <span className="flex items-center gap-2">
          <span className="font-display text-3xl font-bold tabular-nums">{h}%</span>
          <img src={logoUrl(home.abbr)} alt="" className="size-9 object-contain" />
        </span>
      </div>
      <div className="relative">
        <div className="flex h-4 overflow-hidden rounded-full" role="img" aria-label={`Our win chance: ${away.abbr} ${a}%, ${home.abbr} ${h}%`}>
          <span style={{ width: `${a}%`, background: away.color }} />
          <span className="w-1 bg-card" />
          <span style={{ width: `${h}%`, background: home.color }} />
        </div>
        {vegasChance !== null && (
          <span className="absolute -bottom-1 -top-1 w-0.5 rounded bg-foreground" style={{ left: `${(1 - vegasChance) * 100}%` }} aria-hidden="true" />
        )}
      </div>
      {vegasChance !== null && (
        <p className="text-xs text-muted-foreground">
          The tick shows the sportsbook's odds: {away.abbr} {Math.round((1 - vegasChance) * 100)}%, {home.abbr} {Math.round(vegasChance * 100)}%.
        </p>
      )}
    </div>
  );
}

export { GOOD, BAD };
