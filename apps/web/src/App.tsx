import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Beneficiary, DueItem, Lang, MeResponse } from '@asha/shared';
import { api, setUnauthorizedHandler } from './lib/api';
import { logout, restoreSession } from './lib/auth';
import { cacheGet, cachePut } from './lib/store/idb';
import { startSyncTriggers } from './lib/sync';
import { Showcase } from './components/Showcase';
import { Ctx, type Screen, type Theme } from './state';
import { AlertsView } from './screens/AlertsView';
import { CbacConfirm } from './screens/CbacConfirm';
import { CbacSpeak } from './screens/CbacSpeak';
import { Home } from './screens/Home';
import { Login } from './screens/Login';
import { NewbornConfirm } from './screens/NewbornConfirm';
import { NewbornNote } from './screens/NewbornNote';

const read = <T,>(k: string, d: T): T => {
  try {
    const v = localStorage.getItem(k);
    return v === null ? d : (JSON.parse(v) as T);
  } catch {
    return d;
  }
};

export function App() {
  const [screen, setScreen] = useState<Screen | null>(null);
  const [lang, setLangState] = useState<Lang>(() => read<Lang>('asha.lang', 'mr'));
  const [rate, setRateState] = useState<number>(() => read('asha.rate', 1));
  const [theme, setThemeState] = useState<Theme>(() => read<Theme>('asha.theme', 'light'));
  const [me, setMe] = useState<MeResponse | null>(null);
  const [online, setOnline] = useState(navigator.onLine);
  const [known, setKnown] = useState<Beneficiary[]>([]);

  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    localStorage.setItem('asha.lang', JSON.stringify(l));
    document.documentElement.lang = l;
  }, []);
  const setRate = useCallback((r: number) => {
    setRateState(r);
    localStorage.setItem('asha.rate', JSON.stringify(r));
  }, []);
  const toggleTheme = useCallback(() => {
    setThemeState((t) => {
      const next: Theme = t === 'dark' ? 'light' : 'dark';
      localStorage.setItem('asha.theme', JSON.stringify(next));
      return next;
    });
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#090D16' : '#4F46E5');
  }, [theme]);

  const afterLogin = useCallback(async () => {
    setScreen({ name: 'home' });
    try {
      const m = await api<MeResponse>('/me');
      setMe(m);
      await cachePut('me', m);
    } catch {
      setMe(await cacheGet<MeResponse>('me'));
    }
    startSyncTriggers();
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => setScreen({ name: 'login' }));
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    void restoreSession().then((ok) => (ok ? afterLogin() : setScreen({ name: 'login' })));
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, [afterLogin]);

  const onKnown = useCallback((items: DueItem[]) => setKnown(items.map((i) => i.beneficiary)), []);
  const ctx = useMemo(() => ({ lang, setLang, rate, setRate, theme, toggleTheme, me, online, go: setScreen, known }), [lang, setLang, rate, setRate, theme, toggleTheme, me, online, known]);

  let body = null;
  if (screen?.name === 'login') body = <Login onLoggedIn={() => void afterLogin()} />;
  else if (screen?.name === 'home') body = <Home flash={screen.flash} onKnown={onKnown} onLogout={() => void logout().then(() => setScreen({ name: 'login' }))} />;
  else if (screen?.name === 'cbacSpeak') body = <CbacSpeak key={Math.random()} beneficiary={screen.beneficiary} autoStart={screen.autoStart} />;
  else if (screen?.name === 'cbacConfirm') body = <CbacConfirm {...screen} />;
  else if (screen?.name === 'newbornNote') body = <NewbornNote key={Math.random()} beneficiary={screen.beneficiary} />;
  else if (screen?.name === 'newbornConfirm') body = <NewbornConfirm {...screen} />;
  else if (screen?.name === 'alerts') body = <AlertsView />;
  return (
    <Ctx.Provider value={ctx}>
      <Showcase />
      <div className="app">{body}</div>
    </Ctx.Provider>
  );
}
