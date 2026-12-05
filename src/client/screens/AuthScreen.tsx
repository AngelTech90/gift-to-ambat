import React, { useState } from 'react';
import { useIdentity } from '../live/IdentityContext.tsx';
import styles from './AuthScreen.module.css';

/** Login / register gate shown until a session exists on this device. */
export function AuthScreen({ onBack }: { onBack?: () => void }) {
  const { login, register } = useIdentity();
  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [needsTotp, setNeedsTotp] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    if (tab === 'register') {
      const res = await register(name.trim(), password);
      if (!res.ok) setError(res.error.error);
      setBusy(false);
      return;
    }
    const res = await login(name.trim(), password, needsTotp ? totpCode.trim() : undefined);
    if (!res.ok) {
      if (res.error.code === 'totp_required') {
        setNeedsTotp(true);
        setError(res.error.error);
      } else {
        setError(res.error.error);
      }
    }
    setBusy(false);
  };

  const switchTab = (next: 'login' | 'register') => {
    setTab(next);
    setError(null);
    setNeedsTotp(false);
    setTotpCode('');
  };

  return (
    <main className={styles.page}>
      <div className={styles.card}>
        <h1 className={styles.title}>Nintendo Chess</h1>
        <p className={styles.subtitle}>Duel your friends online</p>
        {onBack && (
          <button type="button" className={styles.tab} onClick={onBack} style={{ marginBottom: '0.75rem', alignSelf: 'flex-start' }}>
            ← Back
          </button>
        )}

        <div className={styles.tabs} role="tablist" aria-label="Sign in or create account">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'login'}
            className={tab === 'login' ? styles.tabActive : styles.tab}
            onClick={() => switchTab('login')}
          >
            Sign in
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'register'}
            className={tab === 'register' ? styles.tabActive : styles.tab}
            onClick={() => switchTab('register')}
          >
            Create account
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <label className={styles.label} htmlFor="auth-name">
            Player name
          </label>
          <input
            id="auth-name"
            className={styles.input}
            value={name}
            maxLength={24}
            autoComplete="username"
            onChange={(e) => setName(e.target.value)}
            placeholder={tab === 'register' ? 'Your unique name' : 'Your name'}
          />
          {tab === 'register' && (
            <p className={styles.hint}>Names are unique — once taken, a name can never be reused.</p>
          )}

          <label className={styles.label} htmlFor="auth-password">
            Password
          </label>
          <input
            id="auth-password"
            className={styles.input}
            type="password"
            value={password}
            autoComplete={tab === 'register' ? 'new-password' : 'current-password'}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={tab === 'register' ? 'At least 4 characters' : 'Your password'}
          />

          {tab === 'login' && needsTotp && (
            <>
              <label className={styles.label} htmlFor="auth-totp">
                2FA code
              </label>
              <input
                id="auth-totp"
                className={styles.input}
                inputMode="numeric"
                maxLength={6}
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                placeholder="6-digit code"
              />
            </>
          )}

          {error && (
            <p className={styles.error} role="alert">
              {error}
            </p>
          )}

          <button type="submit" className={styles.submit} disabled={busy || !name.trim() || !password}>
            {busy ? '…' : tab === 'register' ? 'Create account' : 'Sign in'}
          </button>
        </form>
      </div>
    </main>
  );
}
