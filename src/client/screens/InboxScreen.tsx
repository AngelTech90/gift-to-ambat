import React, { useCallback, useEffect, useState } from 'react';
import type { NotificationDTO } from '../../shared/live.ts';
import { api } from '../api.ts';
import { useIdentity } from '../live/IdentityContext.tsx';
import { useLiveEvent } from '../live/LiveProvider.tsx';
import styles from './InboxScreen.module.css';

interface InboxScreenProps {
  onNavigate: (hash: string) => void;
}

function whenLabel(ts: number): string {
  const s = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return new Date(ts).toLocaleDateString();
}

export function InboxScreen({ onNavigate }: InboxScreenProps) {
  const { auth } = useIdentity();
  const [items, setItems] = useState<NotificationDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionError, setActionError] = useState<string | null>(null);
  const [handled, setHandled] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    const res = await api.getInbox();
    if (res.ok) {
      setItems(res.value.notifications);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
    // Opening the inbox clears the unread badge (notifications stay listed).
    void api.markInboxRead({ all: true });
  }, [load]);

  useLiveEvent(
    (msg) => {
      if (msg.type === 'inbox' || msg.type === 'friends' || msg.type === 'challenge') void load();
    },
    [load],
  );

  const acceptRequest = async (id: string, requestId: string) => {
    setActionError(null);
    const res = await api.acceptFriendRequest(requestId);
    if (res.ok) {
      setHandled((prev) => ({ ...prev, [id]: 'accepted' }));
      await api.markInboxRead({ ids: [id] });
    } else {
      setActionError(res.error.error);
      setHandled((prev) => ({ ...prev, [id]: 'unavailable' }));
    }
  };

  const declineRequest = async (id: string, requestId: string) => {
    setActionError(null);
    const res = await api.declineFriendRequest(requestId);
    if (res.ok) {
      setHandled((prev) => ({ ...prev, [id]: 'declined' }));
      await api.markInboxRead({ ids: [id] });
    } else {
      setActionError(res.error.error);
      setHandled((prev) => ({ ...prev, [id]: 'unavailable' }));
    }
  };

  const declineChallenge = async (id: string, challengeId: string) => {
    setActionError(null);
    const res = await api.declineChallenge(challengeId);
    if (res.ok) {
      setHandled((prev) => ({ ...prev, [id]: 'declined' }));
      await api.markInboxRead({ ids: [id] });
    } else {
      setActionError(res.error.error);
      setHandled((prev) => ({ ...prev, [id]: 'unavailable' }));
    }
  };

  if (!auth) return null;

  return (
    <main className={styles.page}>
      <div className={styles.topBar}>
        <button type="button" className={styles.backBtn} onClick={() => onNavigate('#/')}>
          ← Back
        </button>
        <h1 className={styles.heading}>Inbox</h1>
      </div>

      {loading && <p className={styles.empty}>Loading…</p>}
      {!loading && items.length === 0 && <p className={styles.empty}>Nothing here yet. Duel invites and friend requests land in this inbox.</p>}

      <ul className={styles.list}>
        {items.map((n) => {
          const payload = n.payload as { fromName?: string; requestId?: string; challengeId?: string };
          const state = handled[n.id];
          return (
            <li key={n.id} className={`${styles.item} ${n.readAt ? styles.read : ''}`}>
              {n.kind === 'friend_request' && (
                <div className={styles.row}>
                  <div className={styles.text}>
                    <strong>{payload.fromName ?? 'Someone'}</strong> sent a friend request
                    <span className={styles.when}>{whenLabel(n.createdAt)}</span>
                  </div>
                  {state ? (
                    <span className={styles.done}>{state === 'accepted' ? 'Friend added' : state === 'declined' ? 'Declined' : 'Handled'}</span>
                  ) : (
                    <div className={styles.actions}>
                      <button type="button" className={styles.acceptBtn} onClick={() => void acceptRequest(n.id, payload.requestId ?? '')}>
                        Accept
                      </button>
                      <button type="button" className={styles.declineBtn} onClick={() => void declineRequest(n.id, payload.requestId ?? '')}>
                        Decline
                      </button>
                    </div>
                  )}
                </div>
              )}
              {n.kind === 'duel_challenge' && (
                <div className={styles.row}>
                  <div className={styles.text}>
                    <strong>{payload.fromName ?? 'Someone'}</strong> challenged you to a duel
                    <span className={styles.when}>{whenLabel(n.createdAt)}</span>
                  </div>
                  {state ? (
                    <span className={styles.done}>{state === 'declined' ? 'Declined' : 'Handled'}</span>
                  ) : (
                    <div className={styles.actions}>
                      <button
                        type="button"
                        className={styles.acceptBtn}
                        onClick={() => onNavigate(`#/teams?challenge=${payload.challengeId ?? ''}`)}
                      >
                        Choose teams
                      </button>
                      <button type="button" className={styles.declineBtn} onClick={() => void declineChallenge(n.id, payload.challengeId ?? '')}>
                        Decline
                      </button>
                    </div>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {actionError && <p className={styles.error}>{actionError}</p>}
    </main>
  );
}
