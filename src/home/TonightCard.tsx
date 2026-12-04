import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { logoUrl } from '../team/color';
import { colorForAbbr as colorOf } from '../team/teamColors';

export interface TonightGame {
  id: string;
  state: 'pre' | 'in' | 'post';
  detail: string;          // "7:30 PM ET", "Q3 4:12", "Final"
  tv: string | null;
  neutral: boolean;
  away: { abbr: string; name: string; record: string | null; score: number };
  home: { abbr: string; name: string; record: string | null; score: number };
  vegas: { details: string | null; total: number | null };
}

/** Our line from /api/lines (see api/_model.js). */
export interface OurLine {
  margin: number; total: number; homeWinChance: number;
  vegas: { spread: number; total: number | null; details: string | null; provider: string } | null;
}

const half = (x: number) => Math.round(x * 2) / 2;
/** Betting notation: favorite with a minus, e.g. "MIA -8". */
function lineText(homeMargin: number, home: string, away: string) {
  const m = half(homeMargin);
  return m === 0 ? 'Even' : `${m > 0 ? home : away} -${Math.abs(m)}`;
}

function TeamSide({ t, align, score, showScore, leading }: {
  t: TonightGame['home']; align: 'left' | 'right'; score: number; showScore: boolean; leading: boolean;
}) {
  return (
    <div className={`flex min-w-0 flex-1 items-center gap-3 ${align === 'right' ? 'flex-row-reverse text-right' : ''}`}>
      <img src={logoUrl(t.abbr)} alt="" loading="lazy" className="size-12 shrink-0 object-contain drop-shadow sm:size-14" />
      <div className="flex min-w-0 flex-col">
        <span className="font-display text-xl font-bold leading-tight sm:text-2xl">{t.abbr}</span>
        <span className="truncate text-xs text-muted-foreground">{t.record ?? t.name}</span>
      </div>
      {showScore && (
        <span className={`font-display text-3xl font-bold tabular-nums ${align === 'right' ? 'mr-auto' : 'ml-auto'} ${leading ? '' : 'text-muted-foreground'}`}>{score}</span>
      )}
    </div>
  );
}

export function TonightCard({ game, line, favorite = false }: { game: TonightGame; line?: OurLine; favorite?: boolean }) {
  const live = game.state === 'in', final = game.state === 'post';
  const showScore = live || final;
  const awayColor = colorOf(game.away.abbr), homeColor = colorOf(game.home.abbr);
  const home = line ? line.homeWinChance : null;
  const vegasMargin = line?.vegas ? -line.vegas.spread : null;
  const gap = line && vegasMargin !== null ? half(line.margin) - vegasMargin : null;
  return (
    <Link
      to={`/games/${game.id}`}
      className="group relative flex flex-col gap-4 overflow-hidden rounded-2xl border bg-card p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg sm:p-5"
    >
      {/* Team colors bleed in from each side */}
      <span aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-[0.14]" style={{ background: `linear-gradient(90deg, ${awayColor} 0%, transparent 45%, transparent 55%, ${homeColor} 100%)` }} />
      <div className="relative flex items-center justify-between gap-2 text-xs font-medium">
        <span className={`inline-flex items-center gap-1.5 ${live ? 'text-[rgb(239_96_86)]' : 'text-muted-foreground'}`}>
          {live && <span aria-hidden="true" className="size-2 rounded-full bg-[rgb(239_96_86)]" style={{ animation: 'pulse 1.4s ease-in-out infinite' }} />}
          {live ? `Live · ${game.detail}` : game.detail}
        </span>
        <span className="flex items-center gap-1.5">
          {favorite && <span className="rounded-full bg-brand px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">★ Your team</span>}
          {game.tv && !final && <span className="rounded-full border px-2 py-0.5 text-[10px] text-muted-foreground">{game.tv}</span>}
        </span>
      </div>

      <div className="relative flex items-center gap-3">
        <TeamSide t={game.away} align="left" score={game.away.score} showScore={showScore} leading={game.away.score >= game.home.score} />
        <span className="shrink-0 text-xs font-semibold text-muted-foreground">{game.neutral ? 'vs' : '@'}</span>
        <TeamSide t={game.home} align="right" score={game.home.score} showScore={showScore} leading={game.home.score >= game.away.score} />
      </div>

      {home !== null && !showScore && (
        <div className="relative flex flex-col gap-1.5">
          <div className="flex h-2.5 overflow-hidden rounded-full" role="img" aria-label={`Our win chance: ${game.away.abbr} ${Math.round((1 - home) * 100)}%, ${game.home.abbr} ${Math.round(home * 100)}%`}>
            <span style={{ width: `${(1 - home) * 100}%`, background: awayColor }} />
            <span className="w-0.5 bg-card" />
            <span style={{ width: `${home * 100}%`, background: homeColor }} />
          </div>
          <div className="flex justify-between text-[11px] font-semibold tabular-nums">
            <span>{Math.round((1 - home) * 100)}%</span>
            <span className="font-normal text-muted-foreground">our win chance</span>
            <span>{Math.round(home * 100)}%</span>
          </div>
        </div>
      )}

      <div className="relative mt-auto flex flex-wrap items-center gap-2 border-t pt-3 text-xs">
        {line && !showScore ? (
          <>
            <span className="rounded-lg bg-muted px-2 py-1"><span className="text-muted-foreground">Our line </span><span className="font-semibold text-brand-text">{lineText(line.margin, game.home.abbr, game.away.abbr)}</span></span>
            {line.vegas?.details && <span className="rounded-lg bg-muted px-2 py-1"><span className="text-muted-foreground">Vegas </span><span className="font-semibold">{line.vegas.details}</span></span>}
            {gap !== null && Math.abs(gap) >= 2 && (
              <span className="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white" style={{ background: 'var(--brand)' }}>{Math.abs(gap)} pts off Vegas</span>
            )}
          </>
        ) : (
          <span className="text-muted-foreground">{game.vegas.details ? `${game.vegas.details}${game.vegas.total ? ` · O/U ${game.vegas.total}` : ''}` : final ? 'Final score' : 'Lines coming soon'}</span>
        )}
        <span className="ml-auto inline-flex items-center gap-0.5 font-medium text-foreground">
          {showScore ? 'Box score' : 'Analysis'} <ChevronRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
        </span>
      </div>
    </Link>
  );
}
