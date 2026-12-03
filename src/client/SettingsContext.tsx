import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { DEFAULT_SETTINGS, type SettingsDTO } from '../shared/types.ts';
import { api } from './api.ts';

interface SettingsContextValue {
  settings: SettingsDTO;
  updateSettings: (patch: Partial<SettingsDTO>) => Promise<void>;
  isReducedMotion: boolean;
}

const SettingsContext = createContext<SettingsContextValue>({
  settings: DEFAULT_SETTINGS,
  updateSettings: async () => {},
  isReducedMotion: false,
});

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<SettingsDTO>(DEFAULT_SETTINGS);
  const [systemReduced, setSystemReduced] = useState(false);

  useEffect(() => {
    void api.getSettings().then((res) => {
      if (res.ok) setSettings(res.value);
    });
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
      setSystemReduced(mq.matches);
      const onChange = (e: MediaQueryListEvent) => setSystemReduced(e.matches);
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
  }, []);

  const updateSettings = useCallback(async (patch: Partial<SettingsDTO>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
    const res = await api.updateSettings(patch);
    if (res.ok) setSettings(res.value);
  }, []);

  const isReducedMotion =
    settings.reducedMotion === 'on' || (settings.reducedMotion === 'system' && systemReduced);

  return (
    <SettingsContext.Provider value={{ settings, updateSettings, isReducedMotion }}>
      <div data-reduced-motion={isReducedMotion ? 'true' : 'false'}>{children}</div>
    </SettingsContext.Provider>
  );
}

export function useSettings() {
  return useContext(SettingsContext);
}
