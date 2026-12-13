import { useEffect, useState } from 'react';
import { isNewPersonAnswer, message, rankNameMatches, type Beneficiary, type DueItem, type DueTodayResponse, type NewbornsResponse, LANG_NAMES, LANGS } from '@asha/shared';
import { Btn, Mic, Top } from '../components/ui';
import { useVoice } from '../lib/voice';
import { NewBaby } from './NewBaby';
import { api } from '../lib/api';
import { ui } from '../lib/i18n';
import { cacheGet, cachePut } from '../lib/store/idb';
import { pendingSummary } from '../lib/store/outbox';
import { onSyncChange, wasSubmitted } from '../lib/sync';
import { useApp } from '../state';

/** Full-screen picker with big tap cards for newborns, plus "New baby"; she can also say a baby's name or "new". */
function BabyPicker({ babies, loading, onPick, onNew, onBack }: { babies: Beneficiary[]; loading: boolean; onPick(b: Beneficiary): void; onNew(): void; onBack(): void }) {
  const { lang, online } = useApp();
  const voice = useVoice();
  const [heard, setHeard] = useState('');

  useEffect(() => {
    if (loading) return;
    // No babies on her list: nothing to choose, go straight to registering one.
    if (babies.length === 0) return onNew();
    let live = true;
    (async () => {
      await voice.say(message(lang, 'chooseBabyOrNew'));
      if (!live || !online) return;
      const r = await voice.listen({ maxMs: 8000 });
      if (!live || r.error === 'aborted') return;
      setHeard(r.transcript);
      if (isNewPersonAnswer(r.transcript)) return onNew();
      const said = rankNameMatches(r.transcript, babies, 1)[0];
      if (said && said.score >= 0.5) onPick(babies.find((b) => b.id === said.id)!);
    })();
    return () => {
      live = false;
      voice.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading]);

  const leave = (fn: () => void) => () => {
    voice.cancel();
    fn();
  };

  return (
    <main className="screen">
      <Top title={ui(lang, 'chooseBaby')} right={<button onClick={leave(onBack)}>{ui(lang, 'back').text}</button>} />
      <div className="stack">
        {loading && babies.length === 0 && <p className="gloss">…</p>}
        {babies.map((b) => (
          <button key={b.id} className="due-item" onClick={leave(() => onPick(b))} data-testid={`pick-${b.id}`}>
            <span>
              <span className="btn-label">{b.name}</span>
              <span className="gloss">{b.householdNo}</span>
            </span>
          </button>
        ))}
        <button className="due-item" onClick={leave(onNew)} data-testid="pick-new">
          <span>
            <span className="btn-label">{message(lang, 'newBaby').text}</span>
            <span className="gloss">{message(lang, 'newBaby').gloss}</span>
          </span>
        </button>
        {(voice.interim || heard) && <div className="gloss">{ui(lang, 'heard').text}: {voice.interim || heard}</div>}
      </div>
    </main>
  );
}

export function Home({ flash, onLogout, onKnown }: { flash?: 'submitted' | 'savedOffline'; onLogout(): void; onKnown(items: DueItem[]): void }) {
  const { lang, setLang, rate, setRate, go, online, known } = useApp();
  const [items, setItems] = useState<DueItem[] | null>(null);
  const [pending, setPending] = useState<Set<string>>(new Set());
  const [tick, setTick] = useState(0);
  const [showBabyPicker, setShowBabyPicker] = useState(false);
  const [showNewBaby, setShowNewBaby] = useState(false);
  const [fetchedBabies, setFetchedBabies] = useState<Beneficiary[] | null>(null);

  useEffect(() => onSyncChange(() => setTick((t) => t + 1)), []);
  useEffect(() => {
    if (!showBabyPicker) return;
    let live = true;
    (async () => {
      try {
        const r = await api<NewbornsResponse>('/beneficiaries/newborns');
        await cachePut('newborns', r);
        if (live) setFetchedBabies(r.beneficiaries);
      } catch {
        const cached = await cacheGet<NewbornsResponse>('newborns');
        if (live) setFetchedBabies(cached?.beneficiaries ?? []);
      }
    })();
    return () => {
      live = false;
    };
  }, [showBabyPicker, online]);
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

  // Newborns from /beneficiaries/newborns, due-today list, and any known beneficiaries within 42 days
  const newbornBeneficiaries: Beneficiary[] = (() => {
    const seen = new Set<string>();
    const result: Beneficiary[] = [];
    for (const b of fetchedBabies ?? []) {
      if (!seen.has(b.id)) {
        seen.add(b.id);
        result.push(b);
      }
    }
    for (const i of items ?? []) {
      if (i.kind === 'newborn' && !seen.has(i.beneficiary.id)) {
        seen.add(i.beneficiary.id);
        result.push(i.beneficiary);
      }
    }
    const today = new Date();
    for (const b of known) {
      if (seen.has(b.id)) continue;
      const dob = new Date(b.dob);
      const ageDays = Math.floor((today.getTime() - dob.getTime()) / 86_400_000);
      if (ageDays >= 0 && ageDays <= 42) {
        seen.add(b.id);
        result.push(b);
      }
    }
    return result;
  })();

  if (showNewBaby) {
    return <NewBaby onDone={(b) => go({ name: 'newbornNote', beneficiary: b })} onBack={() => { setShowNewBaby(false); setShowBabyPicker(false); }} />;
  }
  if (showBabyPicker) {
    return <BabyPicker babies={newbornBeneficiaries} loading={fetchedBabies === null} onPick={(b) => go({ name: 'newbornNote', beneficiary: b })} onNew={() => setShowNewBaby(true)} onBack={() => setShowBabyPicker(false)} />;
  }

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
        <Btn s={ui(lang, 'newborn')} onClick={() => setShowBabyPicker(true)} testId="tile-newborn" />
      </div>
      <Btn s={ui(lang, 'anmAlerts')} onClick={() => go({ name: 'alerts' })} testId="tile-alerts" />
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
                  {i.beneficiary.householdNo && `${i.beneficiary.householdNo} · `}{i.kind === 'newborn' ? `${ui(lang, 'newborn').gloss}, ${ui(lang, 'visitDay').gloss} ${i.visitDay}` : ui(lang, 'cbac').gloss}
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
