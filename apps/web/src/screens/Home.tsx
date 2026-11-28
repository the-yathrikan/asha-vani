import { useEffect, useState } from 'react';
import { message, type DueItem, type DueTodayResponse, LANG_NAMES, LANGS } from '@asha/shared';
import { Btn, Mic, Top } from '../components/ui';
import { api } from '../lib/api';
import { ui } from '../lib/i18n';
import { cacheGet, cachePut } from '../lib/store/idb';
import { pendingSummary } from '../lib/store/outbox';
import { onSyncChange, wasSubmitted } from '../lib/sync';
import { useApp } from '../state';

export function Home({ flash, onLogout, onKnown }: { flash?: 'submitted' | 'savedOffline'; onLogout(): void; onKnown(items: DueItem[]): void }) {
  const { lang, setLang, rate, setRate, go, online } = useApp();
  const [items, setItems] = useState<DueItem[] | null>(null);
  const [pending, setPending] = useState<Set<string>>(new Set());
  const [tick, setTick] = useState(0);

  useEffect(() => onSyncChange(() => setTick((t) => t + 1)), []);
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const r = await api<DueTodayResponse>('/due-today');
        await cachePut('due-today', r);
        if (live) setItems(r.items);
        onKnown(r.items);
      } catch {
        const cached = await cacheGet<DueTodayResponse>('due-today');
        if (live) setItems(cached?.items ?? []);
        if (cached) onKnown(cached.items);
      }
      const p = await pendingSummary();
      if (live) setPending(new Set(p.map((x) => x.beneficiaryId)));
    })();
    return () => {
      live = false;
    };
  }, [tick, online, onKnown]);

  const status = (i: DueItem) => {
    if (pending.has(i.beneficiary.id)) return { s: message(lang, 'savedOffline'), ok: false, id: 'saved' };
    if (i.status === 'submitted' || wasSubmitted(i.beneficiary.id)) return { s: message(lang, 'submitted'), ok: true, id: 'submitted' };
    return { s: ui(lang, 'due'), ok: false, id: 'due' };
  };
  const open = (i: DueItem) =>
    i.kind === 'newborn' ? go({ name: 'newbornNote', beneficiary: i.beneficiary }) : go({ name: 'cbacSpeak', beneficiary: i.beneficiary, autoStart: true });
  const babies = (items ?? []).filter((i) => i.kind === 'newborn');

  return (
    <main className="screen">
      <Top title={ui(lang, 'appName')} right={<button onClick={onLogout} style={{ fontSize: 16 }}>{ui(lang, 'logout').text}</button>} />
      {!online && <div className="banner" role="status">{ui(lang, 'offline').text} <span className="gloss">{ui(lang, 'offline').gloss}</span></div>}
      {flash && (
        <div className={`banner${flash === 'submitted' ? ' ok' : ''}`} role="status" data-testid="flash">
          {message(lang, flash).text} <span className="gloss">{message(lang, flash).gloss}</span>
        </div>
      )}
      <div className="mic-wrap">
        <Mic listening={false} level={0} label={ui(lang, 'tapToSpeak').gloss} onClick={() => go({ name: 'cbacSpeak', autoStart: true })} />
        <div style={{ textAlign: 'center' }}>{ui(lang, 'tapToSpeak').text}<span className="gloss">{ui(lang, 'tapToSpeak').gloss}</span></div>
      </div>
      <div className="row">
        <Btn s={ui(lang, 'cbac')} onClick={() => go({ name: 'cbacSpeak', autoStart: true })} testId="tile-cbac" />
        <Btn s={ui(lang, 'newborn')} onClick={() => babies[0] && go({ name: 'newbornNote', beneficiary: babies[0].beneficiary })} disabled={babies.length === 0} testId="tile-newborn" />
      </div>
      <section className="stack" aria-labelledby="due-h">
        <h2 id="due-h">{ui(lang, 'dueToday').text}<span className="gloss">{ui(lang, 'dueToday').gloss}</span></h2>
        {items === null && <p className="gloss">…</p>}
        {items?.length === 0 && <p>{ui(lang, 'nothingDue').text}</p>}
        {items?.map((i) => {
          const st = status(i);
          return (
            <button key={`${i.kind}-${i.beneficiary.id}`} className="due-item" onClick={() => open(i)} data-testid={`due-${i.beneficiary.id}`} data-status={st.id}>
              <span>
                <span className="btn-label">{i.beneficiary.name}</span>
                <span className="gloss">
                  {i.beneficiary.householdNo} · {i.kind === 'newborn' ? `${ui(lang, 'newborn').gloss}, ${ui(lang, 'visitDay').gloss} ${i.visitDay}` : ui(lang, 'cbac').gloss}
                </span>
              </span>
              <span className={`badge${st.ok ? ' ok' : ''}`}>{st.s.text}</span>
            </button>
          );
        })}
      </section>
      <section className="stack">
        <h2 style={{ fontSize: 18 }}>{ui(lang, 'speed').text}<span className="gloss">{ui(lang, 'speed').gloss}</span></h2>
        <div className="grid3">
          {([[0.8, 'slow'], [1, 'normal'], [1.2, 'fast']] as const).map(([r, k]) => (
            <Btn key={k} s={ui(lang, k)} onClick={() => setRate(r)} selected={rate === r} />
          ))}
        </div>
        <div className="grid3">
          {LANGS.map((l) => (
            <Btn key={l} s={{ text: LANG_NAMES[l][l], gloss: LANG_NAMES[l].en }} onClick={() => setLang(l)} selected={l === lang} />
          ))}
        </div>
      </section>
    </main>
  );
}
