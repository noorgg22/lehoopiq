import { lazy } from 'react';

/** Pages that load their code only when visited, so the first visit is lighter. */
export const StandingsPage = lazy(() => import('./pages/StandingsPage'));
export const LeaguePage = lazy(() => import('./pages/LeaguePage'));
export const TeamsPage = lazy(() => import('./pages/TeamsPage'));
export const TeamPage = lazy(() => import('./TeamPage'));
export const PlayerProfile = lazy(() => import('./PlayerProfile'));
export const ComparePage = lazy(() => import('./pages/ComparePage'));
export const GamePage = lazy(() => import('./pages/GamePage'));
export const ShamelessMeter = lazy(() => import('./ShamelessMeter'));
export const VideosPage = lazy(() => import('./pages/VideosPage'));
export const StudioPage = lazy(() => import('./pages/StudioPage'));
export const GuessPage = lazy(() => import('./pages/GuessPage'));
