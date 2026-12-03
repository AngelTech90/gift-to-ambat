import React, { useCallback, useEffect, useState } from 'react';
import type { MatchId, MatchMode } from '../shared/types.ts';
import { MiniPlayer } from './player/MiniPlayer.tsx';
import { PlayerProvider } from './player/PlayerProvider.tsx';
import { PlayerSheet } from './player/PlayerSheet.tsx';
import { GameScreen } from './screens/GameScreen.tsx';
import { History } from './screens/History.tsx';
import { Lobby } from './screens/Lobby.tsx';
import { TeamSelect } from './screens/TeamSelect.tsx';
import { SettingsProvider } from './SettingsContext.tsx';

type Route =
  | { screen: 'lobby' }
  | { screen: 'teams'; mode: MatchMode }
  | { screen: 'play'; matchId: MatchId }
  | { screen: 'history' };

function parseHash(hash: string): Route {
  const clean = hash.replace(/^#/, '') || '/';
  const [pathPart, queryPart] = clean.split('?');
  if (pathPart === '/teams') {
    const params = new URLSearchParams(queryPart ?? '');
    const mode: MatchMode = params.get('mode') === 'bot' ? 'bot' : 'local';
    return { screen: 'teams', mode };
  }
  const playMatch = pathPart?.match(/^\/play\/([^/]+)$/);
  if (playMatch && playMatch[1]) {
    return { screen: 'play', matchId: playMatch[1] as MatchId };
  }
  if (pathPart === '/history') {
    return { screen: 'history' };
  }
  return { screen: 'lobby' };
}

export function App() {
  const [route, setRoute] = useState<Route>(() =>
    typeof window !== 'undefined' ? parseHash(window.location.hash) : { screen: 'lobby' },
  );

  useEffect(() => {
    const onHash = () => setRoute(parseHash(window.location.hash));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const navigate = useCallback((hash: string) => {
    window.location.hash = hash;
    setRoute(parseHash(hash));
  }, []);

  return (
    <SettingsProvider>
      <PlayerProvider>
        <div style={{ paddingBottom: 'calc(var(--mini-player-h) + env(safe-area-inset-bottom, 0px))' }}>
          {route.screen === 'lobby' && <Lobby onNavigate={navigate} />}
          {route.screen === 'teams' && <TeamSelect mode={route.mode} onNavigate={navigate} />}
          {route.screen === 'play' && <GameScreen matchId={route.matchId} onNavigate={navigate} />}
          {route.screen === 'history' && <History onNavigate={navigate} />}
        </div>
        <MiniPlayer />
        <PlayerSheet />
      </PlayerProvider>
    </SettingsProvider>
  );
}
