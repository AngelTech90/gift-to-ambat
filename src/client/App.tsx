import React, { useCallback, useEffect, useState } from 'react';
import type { MatchId, MatchMode } from '../shared/types.ts';
import { MiniPlayer } from './player/MiniPlayer.tsx';
import { PlayerProvider } from './player/PlayerProvider.tsx';
import { PlayerSheet } from './player/PlayerSheet.tsx';
import { AuthScreen } from './screens/AuthScreen.tsx';
import { ChatScreen } from './screens/ChatScreen.tsx';
import { DuelsScreen } from './screens/DuelsScreen.tsx';
import { GameScreen } from './screens/GameScreen.tsx';
import { FriendsScreen } from './screens/FriendsScreen.tsx';
import { History } from './screens/History.tsx';
import { InboxScreen } from './screens/InboxScreen.tsx';
import { Lobby } from './screens/Lobby.tsx';
import { TeamSelect } from './screens/TeamSelect.tsx';
import { IdentityProvider, useIdentity } from './live/IdentityContext.tsx';
import { LiveProvider } from './live/LiveProvider.tsx';
import { SettingsProvider } from './SettingsContext.tsx';

type Route =
  | { screen: 'lobby' }
  | { screen: 'auth' }
  | { screen: 'teams'; mode: MatchMode; challengeId: string | null }
  | { screen: 'play'; matchId: MatchId }
  | { screen: 'history' }
  | { screen: 'duels' }
  | { screen: 'friends' }
  | { screen: 'chat'; friendId: string }
  | { screen: 'inbox' };

function parseHash(hash: string): Route {
  const clean = hash.replace(/^#/, '') || '/';
  const [pathPart, queryPart] = clean.split('?');
  const params = new URLSearchParams(queryPart ?? '');

  if (pathPart === '/auth') {
    return { screen: 'auth' };
  }
  if (pathPart === '/teams') {
    const challengeId = params.get('challenge');
    if (challengeId) {
      return { screen: 'teams', mode: 'online', challengeId };
    }
    const mode: MatchMode = params.get('mode') === 'bot' ? 'bot' : 'local';
    return { screen: 'teams', mode, challengeId: null };
  }
  const playMatch = pathPart?.match(/^\/play\/([^/]+)$/);
  if (playMatch && playMatch[1]) {
    return { screen: 'play', matchId: playMatch[1] as MatchId };
  }
  if (pathPart === '/history') {
    return { screen: 'history' };
  }
  if (pathPart === '/duels') {
    return { screen: 'duels' };
  }
  if (pathPart === '/friends') {
    return { screen: 'friends' };
  }
  const chat = pathPart?.match(/^\/chat\/([^/]+)$/);
  if (chat && chat[1]) {
    return { screen: 'chat', friendId: chat[1] };
  }
  if (pathPart === '/inbox') {
    return { screen: 'inbox' };
  }
  return { screen: 'lobby' };
}

function Screens({ route, navigate }: { route: Route; navigate: (hash: string) => void }) {
  return (
    <>
      {route.screen === 'lobby' && <Lobby onNavigate={navigate} />}
      {route.screen === 'auth' && <Lobby onNavigate={navigate} />}
      {route.screen === 'teams' && (
        <TeamSelect mode={route.mode} challengeId={route.challengeId} onNavigate={navigate} />
      )}
      {route.screen === 'play' && <GameScreen matchId={route.matchId} onNavigate={navigate} />}
      {route.screen === 'history' && <History onNavigate={navigate} />}
      {route.screen === 'duels' && <DuelsScreen onNavigate={navigate} />}
      {route.screen === 'friends' && <FriendsScreen onNavigate={navigate} />}
      {route.screen === 'chat' && <ChatScreen friendId={route.friendId} onNavigate={navigate} />}
      {route.screen === 'inbox' && <InboxScreen onNavigate={navigate} />}
    </>
  );
}

const AUTH_REQUIRED = new Set<Route['screen']>(['duels', 'friends', 'chat', 'inbox']);

function Gate({ route, navigate }: { route: Route; navigate: (hash: string) => void }) {
  const { auth, refreshMe } = useIdentity();

  // If the stored token was revoked server-side, the next me() probe clears it.
  useEffect(() => {
    if (auth) void refreshMe();
    // Only on mount — polling here would fight the normal 401 handling.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const needsAuth = route.screen === 'auth' || AUTH_REQUIRED.has(route.screen);
  if (!auth && needsAuth) {
    return <AuthScreen onBack={() => navigate('#/')} />;
  }
  if (auth) {
    return (
      <LiveProvider>
        <Screens route={route} navigate={navigate} />
      </LiveProvider>
    );
  }
  return <Screens route={route} navigate={navigate} />;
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
    <IdentityProvider>
      <SettingsProvider>
        <PlayerProvider>
          <div style={{ paddingBottom: 'calc(var(--mini-player-h) + env(safe-area-inset-bottom, 0px))' }}>
            <Gate route={route} navigate={navigate} />
          </div>
          <MiniPlayer />
          <PlayerSheet />
        </PlayerProvider>
      </SettingsProvider>
    </IdentityProvider>
  );
}
