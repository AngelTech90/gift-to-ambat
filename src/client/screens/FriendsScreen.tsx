import React, { useCallback, useEffect, useState } from 'react';
import { api } from '../api.ts';
import { useIdentity } from '../live/IdentityContext.tsx';
import { useLiveEvent, useLive } from '../live/LiveProvider.tsx';
import type { FriendDTO } from '../../shared/live.ts';
import styles from './FriendsScreen.module.css';

interface FriendsScreenProps {
  onNavigate: (hash: string) => void;
}

function timeAgo(ts: number): string {
  const s = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export function FriendsScreen({ onNavigate }: FriendsScreenProps) {
  const { auth, logout } = useIdentity();
  const { status } = useLive();
  const [friends, setFriends] = useState<FriendDTO[]>([]);
  const [outgoing, setOutgoing] = useState<Array<{ id: string; to: { id: string; name: string }; createdAt: number }>>([]);
  const [addError, setAddError] = useState<string | null>(null);
  const [addName, setAddName] = useState('');
  const [busy, setBusy] = useState(false);

  // 2FA setup panel state
  const [totpEnabled, setTotpEnabled] = useState(false);
  const [totpSecret, setTotpSecret] = useState<string | null>(null);
  const [totpUrl, setTotpUrl] = useState<string | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [totpBusy, setTotpBusy] = useState(false);
  const [totpError, setTotpError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const [friendsRes, reqRes] = await Promise.all([api.listFriends(), api.listFriendRequests()]);
    if (friendsRes.ok) setFriends(friendsRes.value.friends);
    if (reqRes.ok) setOutgoing(reqRes.value.outgoing);
  }, []);

  useEffect(() => {
    void refresh();
    void api.me().then((res) => {
      if (res.ok) setTotpEnabled(res.value.totpEnabled);
    });
    const t = setInterval(() => void refresh(), 6000);
    return () => clearInterval(t);
  }, [refresh]);

  useLiveEvent((msg) => {
    if (msg.type === 'friends' || msg.type === 'presence' || msg.type === 'chat' || msg.type === 'inbox') {
      void refresh();
    }
  }, [refresh]);

  const sendRequest = async () => {
    if (busy || !addName.trim()) return;
    setBusy(true);
    setAddError(null);
    const res = await api.sendFriendRequest(addName.trim());
    setBusy(false);
    if (!res.ok) {
      setAddError(res.error.error);
      return;
    }
    setAddName('');
    if (!res.value.already) {
      setOutgoing((prev) => [
        ...prev,
        { id: res.value.requestId, to: { id: '', name: res.value.name }, createdAt: Date.now() },
      ]);
    }
    void refresh();
  };

  const unfriend = async (friendId: string) => {
    const res = await api.unfriend(friendId);
    if (res.ok) void refresh();
  };

  // ----- 2FA -----

  const startTotp = async () => {
    setTotpBusy(true);
    setTotpError(null);
    const res = await api.twofaSetup();
    setTotpBusy(false);
    if (res.ok) {
      setTotpSecret(res.value.secret);
      setTotpUrl(res.value.otpauthUrl);
    } else {
      setTotpError(res.error.error);
    }
  };

  const confirmTotp = async () => {
    if (!totpSecret) return;
    setTotpBusy(true);
    setTotpError(null);
    const res = await api.twofaEnable(totpCode.trim());
    setTotpBusy(false);
    if (res.ok) {
      setTotpEnabled(true);
      setTotpSecret(null);
      setTotpUrl(null);
      setTotpCode('');
    } else {
      setTotpError(res.error.error);
    }
  };

  const disableTotp = async () => {
    setTotpBusy(true);
    setTotpError(null);
    const res = await api.twofaDisable(totpCode.trim());
    setTotpBusy(false);
    if (res.ok) {
      setTotpEnabled(false);
      setTotpCode('');
    } else {
      setTotpError(res.error.error);
    }
  };

  return (
    <main className={styles.page}>
      <div className={styles.topBar}>
        <button type="button" className={styles.backBtn} onClick={() => onNavigate('#/')}>
          ← Back
        </button>
        <h1 className={styles.heading}>Duel a friend</h1>
        <span className={`${styles.liveDot} ${status === 'online' ? styles.liveOn : ''}`} title={`Live: ${status}`} />
      </div>

      <section className={styles.account}>
        <div className={styles.accountRow}>
          <div>
            <span className={styles.youLabel}>Signed in as</span>
            <strong className={styles.youName}>{auth?.player.name ?? '…'}</strong>
          </div>
          <button type="button" className={styles.ghostBtn} onClick={() => void logout()}>
            Log out
          </button>
        </div>
        <div className={styles.totpRow}>
          <span className={styles.youLabel}>Two-factor login</span>
          {totpEnabled ? (
            <span className={styles.totpOn}>Enabled</span>
          ) : (
            <button type="button" className={styles.ghostBtn} onClick={() => void startTotp()} disabled={totpBusy}>
              Enable 2FA
            </button>
          )}
        </div>
        {totpSecret && (
          <div className={styles.totpSetup}>
            <p className={styles.totpHint}>
              1. Add this secret to your authenticator app (Aegis, Google Authenticator, 1Password…):
            </p>
            <code className={styles.secret}>{totpSecret}</code>
            {totpUrl && (
              <a className={styles.otpauth} href={totpUrl}>
                Open in authenticator app
              </a>
            )}
            <p className={styles.totpHint}>2. Enter the 6-digit code to confirm:</p>
            <div className={styles.totpConfirm}>
              <input
                className={styles.input}
                inputMode="numeric"
                maxLength={6}
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                placeholder="123456"
              />
              <button type="button" className={styles.smallPrimary} onClick={() => void confirmTotp()} disabled={totpBusy || totpCode.trim().length < 6}>
                Confirm
              </button>
            </div>
          </div>
        )}
        {totpEnabled && (
          <div className={styles.totpSetup}>
            <p className={styles.totpHint}>Enter a current code to disable 2FA:</p>
            <div className={styles.totpConfirm}>
              <input
                className={styles.input}
                inputMode="numeric"
                maxLength={6}
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                placeholder="123456"
              />
              <button type="button" className={styles.smallPrimary} onClick={() => void disableTotp()} disabled={totpBusy || totpCode.trim().length < 6}>
                Disable
              </button>
            </div>
          </div>
        )}
        {totpError && <p className={styles.error}>{totpError}</p>}
      </section>

      <section>
        <h2 className={styles.sectionTitle}>Add a friend</h2>
        <div className={styles.addRow}>
          <input
            className={styles.input}
            value={addName}
            maxLength={24}
            onChange={(e) => setAddName(e.target.value)}
            placeholder="Friend's exact name"
            onKeyDown={(e) => {
              if (e.key === 'Enter') void sendRequest();
            }}
          />
          <button type="button" className={styles.smallPrimary} onClick={() => void sendRequest()} disabled={busy || !addName.trim()}>
            Invite
          </button>
        </div>
        {addError && <p className={styles.error}>{addError}</p>}
        {outgoing.length > 0 && (
          <ul className={styles.pendingList}>
            {outgoing.map((r) => (
              <li key={r.id} className={styles.pendingItem}>
                Waiting for <strong>{r.to.name}</strong> to accept…
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className={styles.sectionTitle}>
          Your friends {friends.length > 0 && <span className={styles.count}>({friends.length})</span>}
        </h2>
        {friends.length === 0 && <p className={styles.empty}>No friends yet — invite someone by name above.</p>}
        <ul className={styles.friendList}>
          {friends.map((f) => (
            <li key={f.id} className={styles.friendItem}>
              <button type="button" className={styles.friendBtn} onClick={() => onNavigate(`#/chat/${f.id}`)}>
                <span className={`${styles.presence} ${f.online ? styles.on : ''}`} aria-hidden="true" />
                <span className={styles.friendName}>{f.name}</span>
                {f.unread > 0 && <span className={styles.badge}>{f.unread}</span>}
              </button>
              <button type="button" className={styles.unfriendBtn} onClick={() => void unfriend(f.id)} title={`Remove ${f.name}`}>
                ×
              </button>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
