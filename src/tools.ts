import { ClipboardList, Target, UserSearch, Users, type LucideIcon } from 'lucide-react';

/** The analysis tools on every team page, described the same way everywhere. */
export const TEAM_TOOLS: { tab: 'games' | 'players' | 'lineups' | 'shots'; title: string; short: string; text: string; icon: LucideIcon }[] = [
  { tab: 'lineups', title: 'Lineups & 3-man units', short: 'Lineups', text: 'Best and worst 5-man lineups, 3-man units and duos, or analyze any group of players.', icon: Users },
  { tab: 'players', title: 'Player deep dives', short: 'Players', text: 'On/off impact, best partners, most-used lineups and full game logs.', icon: UserSearch },
  { tab: 'games', title: 'Every box score', short: 'Box scores', text: 'Filter the season by home/away, wins, last 10 or opponent, then open any box score.', icon: ClipboardList },
  { tab: 'shots', title: 'Shot charts', short: 'Shot chart', text: 'Where a team scores, and where opponents score against it, vs the league.', icon: Target },
];
