import { useEffect, useRef, useState } from 'react';
import {
  alertSmsVars, CHECK_LABELS, DANGER_LABELS, message, newbornTrace, parseConfirm, parseYesNo, readBackNewborn, renderAlertSms, smsLink,
  TRACE_RULE_LABELS, word,
  type Beneficiary, type CreateAlertResponse, type DangerSign, type ExtractNewbornResponse, type VisitDay,
} from '@asha/shared';
import { Btn, Prompt, Top } from '../components/ui';
import { ExplainLines, ExplainToggle } from '../components/explain';
import { api, OfflineError, uploadAudio } from '../lib/api';
import { isPendingBeneficiary } from '../lib/beneficiaries';
import { ui } from '../lib/i18n';
import { enqueue, pendingSummary } from '../lib/store/outbox';
import { syncNow } from '../lib/sync';
import { useVoice } from '../lib/voice';
import { useApp } from '../state';

export function NewbornConfirm(props: { beneficiary: Beneficiary; visitDay: VisitDay; ext: ExtractNewbornResponse; transcript: string; audio: Blob | null; offline: boolean }) {
  const { lang, go, me, online } = useApp();
  const voice = useVoice();
  const ids = useRef({ visit: crypto.randomUUID(), alert: crypto.randomUUID(), audio: crypto.randomUUID() }).current;
  const audioPath = useRef<string | null>(null);
  // Uncertain signs need her yes/no; matched ones are confirmed by the reviewed phrase list.
  const [answers, setAnswers] = useState<Partial<Record<DangerSign, boolean>>>({});
  const [alertState, setAlertState] = useState<'idle' | 'sending' | 'sent' | 'smsOpened' | 'failed'>('idle');
  const [busy, setBusy] = useState(false);
  const [explain, setExplain] = useState(false);
  const { ext } = props;
  const unresolved = ext.dangerSigns.filter((d) => d.needsConfirmation && answers[d.sign] === undefined);
  const activeSigns = ext.dangerSigns.filter((d) => !d.needsConfirmation || answers[d.sign] !== false).map((d) => d.sign);
  const trace = props.ext.trace ?? newbornTrace(props.ext.dangerSigns, [], 'rules');

  useEffect(() => {
    let live = true;
    (async () => {
      await voice.say(readBackNewborn(lang, ext.note, ext.dangerSigns.map((d) => d.sign), ext.unmentionedChecks));
      for (const d of ext.dangerSigns.filter((x) => x.needsConfirmation)) {
        if (!live) return;
        await voice.say(message(lang, 'confirmDanger', { sign: DANGER_LABELS[d.sign][lang] }, { sign: DANGER_LABELS[d.sign].en }));
        if (props.offline || !online) continue;
        const r = await voice.listen({ maxMs: 6000 });
        const yn = parseYesNo(r.transcript);
        if (live && yn) setAnswers((a) => ({ ...a, [d.sign]: yn === 'yes' }));
      }
      if (!live || props.offline || !online || ext.dangerSigns.some((d) => d.needsConfirmation)) return;
      const r = await voice.listen({ maxMs: 8000 });
      if (live && parseConfirm(r.transcript)) void save();
    })();
    return () => {
      live = false;
      voice.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const ensureAudio = async () => {
    if (!props.audio || audioPath.current) return audioPath.current;
    audioPath.current = await uploadAudio(props.audio, 'newborn', ids.audio);
    return audioPath.current;
  };

  const alertAnm = async () => {
    voice.cancel();
    const signs = activeSigns.length ? activeSigns : ext.dangerSigns.map((d) => d.sign);
    setAlertState('sending');
    try {
      // A new baby must reach the server first; if it cannot, alert by SMS as when offline.
      if (await isPendingBeneficiary(props.beneficiary.id)) {
        await syncNow();
        if (await isPendingBeneficiary(props.beneficiary.id)) throw new OfflineError('beneficiary not synced');
      }
      const path = await ensureAudio();
      const r = await api<CreateAlertResponse>('/alerts', {
        body: { beneficiaryId: props.beneficiary.id, visitDay: props.visitDay, dangerSigns: signs, audioPath: path },
        idempotencyKey: ids.alert,
      });
      setAlertState(r.status === 'failed' ? 'failed' : 'sent');
      if (r.status !== 'failed') await voice.say(message(lang, 'anmAlerted'));
    } catch (e) {
      if (!(e instanceof OfflineError) || !me?.anmPhone) return setAlertState('failed');
      // Offline: open the SMS app with the same message prefilled to the ANM.
      const text = renderAlertSms(alertSmsVars({ beneficiaryName: props.beneficiary.name, visitDay: props.visitDay, signs, audioUrl: null, ashaName: me.name }));
      setAlertState('smsOpened');
      window.location.href = smsLink(me.anmPhone, text);
    }
  };

  const save = async () => {
    if (unresolved.length) return;
    voice.cancel();
    setBusy(true);
    const offline = props.offline || !navigator.onLine;
    const body = {
      beneficiaryId: props.beneficiary.id, visitDay: props.visitDay, lang, transcript: props.transcript, note: ext.note,
      audioPath: audioPath.current,
      dangerSigns: ext.dangerSigns.map((d) => ({ sign: d.sign, sourceText: d.sourceText, certainty: d.certainty, confirmed: !d.needsConfirmation || answers[d.sign] === true })),
      mentionedChecks: ext.mentionedChecks, unmentionedChecks: ext.unmentionedChecks, capturedAt: new Date().toISOString(), offline,
    };
    await enqueue(ids.visit, { kind: 'visit', body, needsExtraction: offline }, audioPath.current ? null : props.audio);
    if (navigator.onLine) await syncNow();
    const flash = (await pendingSummary()).some((p) => p.id === ids.visit) ? 'savedOffline' : 'submitted';
    await voice.say(message(lang, flash));
    go({ name: 'home', flash });
  };

  return (
    <main className="screen">
      <Top title={ui(lang, 'newborn')} right={<><span className="badge">{ui(lang, 'visitDay').text} {props.visitDay}</span><ExplainToggle on={explain} onToggle={() => setExplain((x) => !x)} /></>} />
      <div className="card"><span className="btn-label">{props.beneficiary.name}</span><span className="gloss">{props.beneficiary.householdNo}</span></div>

      {ext.dangerSigns.length === 0 && <div className="card ok">{message(lang, 'noDanger').text}<span className="gloss" style={{ color: 'inherit' }}>{message(lang, 'noDanger').gloss}</span></div>}
      {ext.dangerSigns.map((d) => (
        <div key={d.sign} className="card danger" data-testid={`danger-${d.sign}`} data-certainty={d.certainty}>
          <span className="btn-label">{DANGER_LABELS[d.sign][lang]}</span>
          <span className="gloss" style={{ color: 'inherit' }}>{DANGER_LABELS[d.sign].en}</span>
          <div className="quote">“{d.sourceText}”</div>
          {explain && (() => {
            const t = trace.find((e) => e.sign === d.sign);
            const asked = d.needsConfirmation
              ? ` · re-asked: low confidence${answers[d.sign] === undefined ? '' : ` → she said ${answers[d.sign] ? 'yes' : 'no'}`}`
              : '';
            return <ExplainLines heard={d.sourceText} confidence={t?.confidence ?? null} rule={`${TRACE_RULE_LABELS[t?.rule ?? 'phrase-list']}${asked}`} testId={`explain-${d.sign}`} />;
          })()}
          {d.needsConfirmation && (
            <div className="stack" style={{ marginTop: 10 }}>
              <span>{ui(lang, 'confirmSign').text}<span className="gloss">{ui(lang, 'confirmSign').gloss}</span></span>
              <div className="row">
                <Btn s={{ text: word(lang, 'yes'), gloss: 'Yes' }} selected={answers[d.sign] === true} onClick={() => setAnswers((a) => ({ ...a, [d.sign]: true }))} testId={`confirm-${d.sign}-yes`} />
                <Btn s={{ text: word(lang, 'no'), gloss: 'No' }} selected={answers[d.sign] === false} onClick={() => setAnswers((a) => ({ ...a, [d.sign]: false }))} testId={`confirm-${d.sign}-no`} />
              </div>
            </div>
          )}
        </div>
      ))}

      {ext.unmentionedChecks.length > 0 && (
        <div className="card" data-testid="unmentioned">
          <span className="btn-label">{ui(lang, 'notChecked').text}<span className="gloss">{ui(lang, 'notChecked').gloss}</span></span>
          <ul style={{ margin: '8px 0 0', paddingLeft: 20 }}>
            {ext.unmentionedChecks.map((c) => <li key={c}>{CHECK_LABELS[c][lang]} <span className="gloss" style={{ display: 'inline' }}>{CHECK_LABELS[c].en}</span></li>)}
          </ul>
        </div>
      )}

      <div className="card"><div className="gloss">{ui(lang, 'heard').gloss}</div>{ext.note}</div>
      <Prompt s={readBackNewborn(lang, '', ext.dangerSigns.map((d) => d.sign), ext.unmentionedChecks)} />

      {alertState === 'sent' && <div className="card ok" role="status" data-testid="anm-alerted">{message(lang, 'anmAlerted').text}<span className="gloss" style={{ color: 'inherit' }}>{message(lang, 'anmAlerted').gloss}</span></div>}
      {alertState === 'smsOpened' && <div className="card" role="status">{message(lang, 'anmAlerted').text} (SMS)</div>}
      {alertState === 'failed' && <div className="card danger" role="alert">{ui(lang, 'error').text}</div>}

      <div className="spacer" />
      <div className="grid3">
        <Btn s={ui(lang, 'recordAgain')} onClick={() => { voice.cancel(); go({ name: 'newbornNote', beneficiary: props.beneficiary }); }} testId="record-again" />
        <Btn s={ui(lang, 'alertAnm')} kind="danger" onClick={() => void alertAnm()} disabled={alertState === 'sending' || alertState === 'sent'} testId="alert-anm" />
        <Btn s={ui(lang, 'correct')} onClick={() => void save()} disabled={busy || unresolved.length > 0} testId="save-visit" />
      </div>
    </main>
  );
}
