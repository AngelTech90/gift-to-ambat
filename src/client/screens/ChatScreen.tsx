import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChatMessageDTO, FriendDTO } from '../../shared/live.ts';
import { api } from '../api.ts';
import { useIdentity } from '../live/IdentityContext.tsx';
import { useLive, useLiveEvent } from '../live/LiveProvider.tsx';
import styles from './ChatScreen.module.css';

interface ChatScreenProps {
  friendId: string;
  onNavigate: (hash: string) => void;
}

function timeLabel(ts: number): string {
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function timeAgo(ts: number): string {
  const s = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export function ChatScreen({ friendId, onNavigate }: ChatScreenProps) {
  const { auth } = useIdentity();
  const { status } = useLive();
  const [friend, setFriend] = useState<FriendDTO | null>(null);
  const [messages, setMessages] = useState<ChatMessageDTO[]>([]);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [challengeBusy, setChallengeBusy] = useState(false);
  const lastLoadedRef = useRef(0);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const meId = auth?.player.id ?? '';

  const refreshFriend = useCallback(async () => {
    const res = await api.listFriends();
    if (res.ok) {
      setFriend(res.value.friends.find((f) => f.id === friendId) ?? null);
    }
  }, [friendId]);

  const loadMessages = useCallback(async () => {
    const res = await api.listFriendMessages(friendId, lastLoadedRef.current);
    if (res.ok) {
      if (res.value.messages.length > 0) {
        lastLoadedRef.current = Math.max(lastLoadedRef.current, ...res.value.messages.map((m) => m.createdAt));
        setMessages((prev) => {
          const seen = new Set(prev.map((m) => m.id));
          return [...prev, ...res.value.messages.filter((m) => !seen.has(m.id))];
        });
        // Anything we just received from the friend is now read (chat is open).
        void api.markFriendRead(friendId);
        void refreshFriend();
      } else {
        // Still refresh challenge statuses so bubbles stay current.
        const all = await api.listFriendMessages(friendId, 0);
        if (all.ok) {
          lastLoadedRef.current = Math.max(lastLoadedRef.current, ...all.value.messages.map((m) => m.createdAt));
          setMessages(all.value.messages);
        }
      }
    }
  }, [friendId, refreshFriend]);

  useEffect(() => {
    void refreshFriend();
    void loadMessages();
    void api.markFriendRead(friendId);
  }, [friendId, refreshFriend, loadMessages]);

  // Live push + a light poll as fallback (covers dropped sockets).
  useLiveEvent(
    (msg) => {
      if (msg.type === 'chat' && (msg.message.senderId === friendId || msg.message.recipientId === friendId)) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === msg.message.id)) return prev;
          return [...prev, msg.message];
        });
        lastLoadedRef.current = Math.max(lastLoadedRef.current, msg.message.createdAt);
        void api.markFriendRead(friendId);
        void refreshFriend();
      }
      // Challenge status changed (accepted/declined) or the duel was created:
      // reload so the bubbles show the current state without waiting for the poll.
      if (msg.type === 'challenge' || msg.type === 'match') {
        void loadMessages();
      }
    },
    [friendId, refreshFriend, loadMessages],
  );

  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') void loadMessages();
    }, 4000);
    return () => clearInterval(t);
  }, [loadMessages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  const send = async () => {
    const body = draft.trim();
    if (!body || busy) return;
    setBusy(true);
    setError(null);
    const res = await api.sendFriendMessage(friendId, body);
    setBusy(false);
    if (res.ok) {
      setDraft('');
      setMessages((prev) => (prev.some((m) => m.id === res.value.message.id) ? prev : [...prev, res.value.message]));
    } else {
      setError(res.error.error);
    }
  };

  const sendChallenge = async () => {
    if (challengeBusy) return;
    setChallengeBusy(true);
    setError(null);
    const res = await api.createChallenge(friendId);
    setChallengeBusy(false);
    if (res.ok) {
      void loadMessages();
    } else {
      setError(res.error.error);
    }
  };

  const declineChallenge = async (challengeId: string) => {
    const res = await api.declineChallenge(challengeId);
    if (res.ok) void loadMessages();
  };

  const pendingChallenge = useMemo(
    () => messages.some((m) => m.challenge?.status === 'pending'),
    [messages],
  );

  if (!auth) return null;

  return (
    <main className={styles.page}>
      <div className={styles.topBar}>
        <button type="button" className={styles.backBtn} onClick={() => onNavigate('#/friends')}>
          ← Friends
        </button>
        <div className={styles.peer}>
          <strong>{friend?.name ?? '…'}</strong>
          <span className={styles.peerSub}>{friend ? (friend.online ? 'online' : `last seen ${timeAgo(friend.lastSeenAt)}`) : ''}</span>
        </div>
        <span className={`${styles.liveDot} ${status === 'online' ? styles.liveOn : ''}`} title={`Live: ${status}`} />
      </div>

      <div className={styles.thread}>
        {messages.length === 0 && (
          <p className={styles.empty}>Say hi — or send a duel challenge right away.</p>
        )}
        {messages.map((m) => {
          const mine = m.senderId === meId;
          if (m.challenge) {
            return (
              <div key={m.id} className={`${styles.bubbleRow} ${mine ? styles.mine : ''}`}>
                <div className={`${styles.challengeBubble} ${mine ? styles.mineBubble : ''}`}>
                  <strong>Duel challenge</strong>
                  {m.challenge.status === 'pending' && (
                    <>
                      {mine ? (
                        <span className={styles.challengeStatus}>Waiting for {friend?.name ?? 'them'}…</span>
                      ) : (
                        <div className={styles.challengeActions}>
                          <button
                            type="button"
                            className={styles.acceptBtn}
                            onClick={() => onNavigate(`#/teams?challenge=${m.challenge!.id}`)}
                          >
                            Accept · pick teams
                          </button>
                          <button type="button" className={styles.declineBtn} onClick={() => void declineChallenge(m.challenge!.id)}>
                            Decline
                          </button>
                        </div>
                      )}
                    </>
                  )}
                  {m.challenge.status === 'accepted' &&
                    (m.challenge.matchId ? (
                      <button
                        type="button"
                        className={styles.acceptBtn}
                        onClick={() => onNavigate(`#/play/${m.challenge!.matchId}`)}
                      >
                        Go to the duel →
                      </button>
                    ) : (
                      <span className={styles.challengeStatus}>
                        {mine ? 'Accepted — waiting for their teams' : 'Accepted — pick your teams'}
                      </span>
                    ))}
                  {m.challenge.status === 'declined' && <span className={styles.challengeDeclined}>Declined</span>}
                  <span className={styles.time}>{timeLabel(m.createdAt)}</span>
                </div>
              </div>
            );
          }
          return (
            <div key={m.id} className={`${styles.bubbleRow} ${mine ? styles.mine : ''}`}>
              <div className={`${styles.bubble} ${mine ? styles.mineBubble : ''}`}>
                {m.body}
                <span className={styles.time}>{timeLabel(m.createdAt)}</span>
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      {error && <p className={styles.error}>{error}</p>}

      <div className={styles.composer}>
        <button
          type="button"
          className={styles.challengeBtn}
          onClick={() => void sendChallenge()}
          disabled={challengeBusy || pendingChallenge}
          title={pendingChallenge ? 'A challenge is already pending' : 'Challenge to a duel'}
        >
          Duel
        </button>
        <input
          className={styles.input}
          value={draft}
          maxLength={1000}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void send();
            }
          }}
          placeholder="Message…"
        />
        <button type="button" className={styles.sendBtn} onClick={() => void send()} disabled={busy || !draft.trim()}>
          Send
        </button>
      </div>
    </main>
  );
}
