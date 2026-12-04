import { Link } from 'react-router-dom';
import { useEffect, useRef, useState } from 'react';
import { Play, X } from 'lucide-react';
import { Bar, BlurFade, Card, PageHeader, Photo, Tabs } from './components/kit';
import { fetchLeague } from './espn';

const TIERS = [
  { id: 'tier1', label: 'Certified Shameless', color: 'var(--heat)', description: 'No remorse. No conscience. Just buckets... at the free throw line.' },
  { id: 'tier2', label: 'Habitual Offenders', color: 'var(--gold)', description: 'They know what they\'re doing. The refs know. Everyone knows.' },
  { id: 'tier3', label: 'Suspicious Activity', color: 'var(--gold)', description: 'Plausible deniability. But we see you.' },
  { id: 'tier4', label: 'Sneaky Foul Baiters', color: 'var(--chalk-2)', description: 'Occasional offenders. Still not innocent.' },
];

const OFFENSIVE: {
  name: string; tier: string; espnId: string;
  shamelessScore: number; signature: string; videoFile: string | null;
}[] = [
  { name: 'Joel Embiid', tier: 'tier1', espnId: '3059318', shamelessScore: 1000, signature: 'THE BIG PATHETIC DISGRACEFUL FLAILER', videoFile: null },
  { name: 'Shai Gilgeous-Alexander', tier: 'tier1', espnId: '4278073', shamelessScore: 100, signature: 'The slow gather, the hop, shoulder bumb, the arm grab', videoFile: 'sga.mp4'
 },
   { name: 'James Harden', tier: 'tier2', espnId: '3992',  shamelessScore: 95, signature: 'MASTER BAITER', videoFile: null },
  { name: 'Jalen Brunson', tier: 'tier2', espnId: '3934672', shamelessScore: 93, signature: 'THE BOBBER', videoFile: null },
  { name: 'Trae Young', tier: 'tier2', espnId: '4277905', shamelessScore: 91, signature: 'Backing into defenders on pull-ups', videoFile: null },
  { name: 'Luka Dončić', tier: 'tier2', espnId: '3945274', shamelessScore: 88, signature: 'The hop-step arm hook', videoFile: null },
  { name: 'Giannis Antetokounmpo', tier: 'tier2', espnId: '3032977', shamelessScore: 85, signature: 'Lowering the shoulder and barreling in', videoFile: null },
  { name: 'Jaylen Brown', tier: 'tier2', espnId: '3917376', shamelessScore: 72, signature: 'The jump-into-the-defender three', videoFile: null },
  { name: 'Donovan Mitchell', tier: 'tier3', espnId: '3908809', shamelessScore: 70, signature: 'Leaning into bodies on pull-ups', videoFile: null },
  { name: 'LeBron James', tier: 'tier3', espnId: '1966',    shamelessScore: 65, signature: 'The power dribble into the chest', videoFile: null },
];

const DEFENSIVE: {
  name: string; tier: string; espnId: string;
  shamelessScore: number; signature: string; videoFile: string | null;
}[] = [
  { name: 'Marcus Smart', tier: 'tier1', espnId: '2990992', shamelessScore: 99, signature: 'Falls down if someone breathes near him', videoFile: null },
  { name: 'Draymond Green', tier: 'tier2', espnId: '6589', shamelessScore: 88, signature: 'Takes charges that aren\'t charges', videoFile: null },
  { name: 'Kyle Lowry', tier: 'tier2', espnId: '3012', shamelessScore: 84, signature: 'The pre-emptive flop before contact', videoFile: null },
  { name: 'Alex Caruso', tier: 'tier3', espnId: '2991350', shamelessScore: 73, signature: 'The dramatic charge take on ball handlers', videoFile: null },
  { name: 'Patrick Beverley', tier: 'tier3', espnId: '3964', shamelessScore: 70, signature: 'Initiates contact then acts shocked', videoFile: null },
];

type Player = (typeof OFFENSIVE)[number];
type Side = 'offensive' | 'defensive';

const TABS: { value: Side; label: string }[] = [
  { value: 'offensive', label: 'Offensive Foul Baiters' },
  { value: 'defensive', label: 'Defensive Floppers' },
];

const headshot = (id: string) => `https://a.espncdn.com/i/headshots/nba/players/full/${id}.png`;

function PlayerDialog({ player, onClose }: { player: Player; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const tier = TIERS.find(t => t.id === player.tier);

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={e => { if (e.target === e.currentTarget) e.currentTarget.close(); }}
      aria-labelledby="shameless-player"
      className="m-auto w-[calc(100%-2rem)] max-w-2xl rounded-xl border bg-card p-0 text-foreground backdrop:bg-black/60"
    >
      <div className="flex flex-col gap-6 p-6">
        <div className="flex items-center gap-4">
          <Photo sources={[headshot(player.espnId)]} alt="" className="size-14 rounded-full" />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h2 id="shameless-player" className="text-xl font-bold">{player.name}</h2>
            <p className="text-sm text-muted-foreground">{tier?.label}</p>
            <Link to={`/players/${player.espnId}`} className="w-fit text-sm font-medium underline underline-offset-4">View profile</Link>
          </div>
          <button
            type="button"
            onClick={() => ref.current?.close()}
            aria-label="Close"
            className="rounded-full border p-2 transition-colors hover:bg-muted"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
        {player.videoFile && (
          <video src={`/SHAMELESS VIDS/${player.videoFile}`} controls playsInline className="w-full rounded-xl bg-black" />
        )}
        <div className="flex flex-col gap-1 rounded-xl bg-muted p-5">
          <span className="text-xs text-muted-foreground">Signature move</span>
          <span className="font-medium">"{player.signature}"</span>
        </div>
      </div>
    </dialog>
  );
}

export default function ShamelessMeter() {
  const [side, setSide] = useState<Side>('offensive');
  const [selected, setSelected] = useState<Player | null>(null);
  const players = side === 'offensive' ? OFFENSIVE : DEFENSIVE;
  // Current teams from ESPN, so they don't go out of date.
  const [teams, setTeams] = useState<Record<string, string>>({});
  useEffect(() => {
    fetchLeague().then(league => setTeams(Object.fromEntries(league.map(p => [p.id, p.team])))).catch(() => {});
  }, []);

  return (
    <div className="flex flex-col gap-12">
      <PageHeader
        title="The Shameless Meter"
        subtitle="A tribute to the players who have turned foul baiting into an art form. Ranked by pure, unfiltered shamelessness."
      />

      <BlurFade delay={0.08} className="flex flex-col gap-12">
        <Tabs label="Player type" tabs={TABS} value={side} onChange={setSide} />

        {TIERS.map(tier => {
          const tierPlayers = players.filter(p => p.tier === tier.id);
          if (tierPlayers.length === 0) return null;
          return (
            <section key={tier.id} className="flex flex-col gap-5">
              <div className="flex flex-col gap-1">
                <h2 className="flex items-center gap-3 text-xl font-bold">
                  <span aria-hidden="true" className="size-2.5 rounded-full" style={{ background: tier.color }} />
                  {tier.label}
                </h2>
                <p className="text-sm text-muted-foreground">{tier.description}</p>
              </div>
              <Card className="overflow-hidden">
                <ul className="divide-y">
                  {tierPlayers.map(player => (
                    <li key={player.name}>
                      <button
                        type="button"
                        onClick={() => setSelected(player)}
                        className="flex w-full items-center gap-4 px-4 py-4 text-left transition-colors hover:bg-muted sm:px-6"
                      >
                        <Photo sources={[headshot(player.espnId)]} alt="" className="size-12 rounded-full" />
                        <span className="flex min-w-0 flex-1 flex-col gap-2">
                          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span className="font-medium">{player.name}</span>
                            {teams[player.espnId] && <span className="text-xs text-muted-foreground">{teams[player.espnId]}</span>}
                            {player.videoFile && (
                              <span className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium">
                                <Play className="size-3" aria-hidden="true" /> Watch
                              </span>
                            )}
                          </span>
                          <span className="text-sm text-muted-foreground">"{player.signature}"</span>
                          <Bar percent={player.shamelessScore} color={tier.color} />
                        </span>
                        <span className="w-14 shrink-0 text-right font-display text-xl font-semibold tabular-nums">{player.shamelessScore}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </Card>
            </section>
          );
        })}

        <div className="flex flex-col gap-3 rounded-xl border p-6 text-center text-sm text-muted-foreground">
          <p>This page is dedicated to ethical basketball. Play hard, play fair, and play like you actually want to score, not just get fouled.</p>
          <p className="text-xs">Scores are just for fun, not a stat.</p>
        </div>
      </BlurFade>

      {selected && <PlayerDialog player={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}
