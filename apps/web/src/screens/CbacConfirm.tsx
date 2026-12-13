import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ageInYears, answerKindFor, applyCbacAnswer, askField, hasNegation, nameAfterNew, CBAC_FIELDS, CBAC_REFER_THRESHOLD, cbacScore, cbacScoreLines, cbacTrace, confirmValuePrompt, dobFromAge, FIELD_LABELS, formatValue, indiaToday,
  isCorrectionRequest, isNewPersonAnswer, mergeCorrection, message, nextCbacQuestion, outOfRangePrompt, parseConfirm, parseNumberAnswer, parseSexAnswer,
  parseTobaccoAnswer, parseYesNo, parseYesNoAnswer, rankNameMatches, readBackCbac, SYMPTOM_LABELS, SYMPTOMS, TRACE_RULE_LABELS, valuesOf, withEdits, word,
  type Beneficiary, type CbacAnswer, type CbacDraft, type CbacField, type CbacFields, type CbacQuestion, type ExtractCbacResponse, type MatchResponse,
  type Sex, type Spoken, type Symptom,
} from '@asha/shared';
import { Btn, Mic, NumberPad, Prompt, Top } from '../components/ui';
import { api } from '../lib/api';
import { newBeneficiary, registerBeneficiary } from '../lib/beneficiaries';
import { extractCbac } from '../lib/extract';
import { ui } from '../lib/i18n';
import { enqueue } from '../lib/store/outbox';
import { syncNow } from '../lib/sync';
import { pendingSummary } from '../lib/store/outbox';
import { useVoice } from '../lib/voice';
import { useApp } from '../state';
import { RiskGauge, Waveform } from '../components/viz';
import { ExplainLines, ExplainToggle } from '../components/explain';

type Phase = 'pickName' | 'newName' | 'newSex' | 'ask' | 'symptoms' | 'readback' | 'whatToChange' | 'correcting' | 'submitting';

/** "Explain" view: the check that decided a field, and the extractor's confidence (null = her own answer, nothing extracted). */
type Why = { rule: string; confidence: number | null };
const RULE_FOR_QUESTION = { conflict: 'contradiction resolved', outOfRange: 're-asked: out of range', confirmValue: 're-asked: low confidence' } as const;
const askedRule = (via: 'voice' | 'tap') => (via === 'tap' ? 'asked: tapped' : 'asked: answered by voice');

function initialWhy(ext: ExtractCbacResponse): Partial<Record<CbacField, Why>> {
  const trace = ext.trace ?? cbacTrace(ext.fields, ext.conflicts, ext.outOfRange, 'rules');
  return Object.fromEntries(trace.map((e) => [e.field, { rule: TRACE_RULE_LABELS[e.rule], confidence: e.confidence }]));
}

function questionPrompt(lang: Parameters<typeof message>[0], q: CbacQuestion, name: string | null): Spoken {
  switch (q.kind) {
    case 'conflict':
      return message(lang, 'conflict', { a: q.options[0]!.sourceText, b: q.options[1]!.sourceText });
    case 'outOfRange':
      return outOfRangePrompt(lang, q.field, q.heardValue);
    case 'confirmValue':
      return confirmValuePrompt(lang, q.field, q.value);
    case 'missing':
      return askField(lang, q.field, name);
  }
}

/** Maps a spoken answer to the question's answer type; null = not understood. */
/** `asked`: the question as spoken (her language + English gloss), so "…കഴിക്കുമോ?" → "കഴിക്കും" counts as yes; `names` never count. */
function parseAnswer(q: CbacQuestion, text: string, asked = '', names: string[] = []): CbacAnswer | 'symptomsYes' | null {
  const kind = answerKindFor(q);
  if (kind === 'yesno') {
    const yn = parseYesNoAnswer(text, asked, names);
    return yn ? { kind: yn } : null;
  }
  if (kind === 'tobacco') {
    const t = parseTobaccoAnswer(text);
    return t ? { kind: 'value', value: t } : null;
  }
  if (kind === 'number') {
    const n = parseNumberAnswer(text);
    return n === null ? null : { kind: 'value', value: n };
  }
  if (kind === 'sex') {
    const s = parseSexAnswer(text);
    return s ? { kind: 'value', value: s } : null;
  }
  if (kind === 'symptoms') {
    const yn = parseYesNoAnswer(text, asked, names);
    return yn === 'no' ? { kind: 'no' } : yn === 'yes' ? 'symptomsYes' : null;
  }
  if (q.kind !== 'conflict') return null;
  // Conflict by voice: match the value she now says against the options.
  const said = q.field === 'tobacco' ? parseTobaccoAnswer(text) : q.field === 'age' || q.field === 'waistCm' ? String(parseNumberAnswer(text)) : parseYesNo(text) === 'yes' ? 'true' : parseYesNo(text) === 'no' ? 'false' : null;
  const idx = q.options.findIndex((o) => o.value === said || (said && said !== 'never' && o.value === 'current'));
  return idx >= 0 ? { kind: 'option', index: idx } : null;
}

export function CbacConfirm(props: { beneficiary?: Beneficiary; ext: ExtractCbacResponse; transcript: string; audio: Blob | null; offline: boolean; tapOnly: boolean }) {
  const { lang, go, online, known } = useApp();
  const voice = useVoice();
  const formId = useRef(crypto.randomUUID()).current;
  const [beneficiary, setBeneficiary] = useState<Beneficiary | undefined>(props.beneficiary);
  const [matches, setMatches] = useState<Beneficiary[] | null>(null);
  const [draft, setDraft] = useState<CbacDraft>(() => ({ fields: withEdits(props.ext.fields), conflicts: props.ext.conflicts, outOfRange: props.ext.outOfRange }));
  const [phase, setPhase] = useState<Phase>(props.beneficiary ? 'ask' : 'pickName');
  const [symptomPick, setSymptomPick] = useState<Symptom[]>([]);
  const [heard, setHeard] = useState('');
  const misses = useRef(new Map<string, number>());
  const transcriptRef = useRef(props.transcript);
  const offline = props.offline || !online;
  const voiceAnswers = !props.tapOnly && !offline;
  const name = beneficiary?.name.split(' ')[0] ?? props.ext.name.value;
  /** The name as extracted; for a new person it is read back and can be re-said or typed before registering. */
  const newName = props.ext.name.value?.trim() || null;
  const [personName, setPersonName] = useState(newName ?? '');
  const [nameRound, setNameRound] = useState(0);
  /** Set once she says this is someone not on her list; they are registered just before the form. */
  const isNew = useRef(false);
  const [explain, setExplain] = useState(false);
  const [why, setWhy] = useState(() => initialWhy(props.ext));
  /** Records why a field changed; confidence kept from the extraction unless given. */
  const explainAs = (field: CbacField, rule: string, confidence?: number | null) =>
    setWhy((w) => ({ ...w, [field]: { rule, confidence: confidence === undefined ? (w[field]?.confidence ?? null) : confidence } }));

  const q = phase === 'ask' ? nextCbacQuestion(draft) : null;
  const qKey = q ? `${q.kind}:${q.field}:${q.kind === 'outOfRange' ? q.heardValue : ''}` : phase;
  const score = useMemo(() => cbacScore(valuesOf(draft.fields)), [draft]);
  const now = () => new Date().toISOString();

  // --- Who is this? 3 closest households by sound, or someone new. ---
  useEffect(() => {
    if (phase !== 'pickName') return;
    const spokenName = props.ext.name.value ?? props.transcript.split(/[ ,]/)[0] ?? '';
    let live = true;
    (async () => {
      let list: Beneficiary[] = [];
      try {
        list = spokenName ? (await api<MatchResponse>(`/beneficiaries/match?q=${encodeURIComponent(spokenName)}`)).matches : [];
      } catch {
        list = rankNameMatches(spokenName || '?', known);
      }
      if (!live) return;
      // CBAC screens adults: babies and children on her list are never the person meant.
      list = list.filter((m) => ageInYears(m.dob, indiaToday()) >= 18);
      setMatches(list);
      // Nobody on her list sounds like this: no question, register them (the name is confirmed next).
      if (list.length === 0) return startNew();
      await voice.say(message(lang, 'fromListOrNew', { name: list[0]!.name }));
      if (!live || !voiceAnswers) return;
      const r = await voice.listen({ maxMs: 8000 });
      if (!live || r.error === 'aborted') return;
      setHeard(r.transcript);
      // "नवीन, राजेश काळे": the name said with "new" replaces whatever was heard first.
      if (isNewPersonAnswer(r.transcript)) return startNew(nameAfterNew(r.transcript));
      if (parseYesNo(r.transcript) === 'yes') return pick(list[0]!);
      const said = rankNameMatches(r.transcript, list, 1)[0];
      if (said && said.score >= 0.5) pick(list.find((m) => m.id === said.id)!);
    })();
    return () => {
      live = false;
      voice.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  const pick = (b: Beneficiary) => {
    voice.cancel();
    setBeneficiary(b);
    if (draft.fields.sex.value === null) explainAs('sex', 'from her list', 1);
    setDraft((d) => (d.fields.sex.value === null ? { ...d, fields: { ...d.fields, sex: { value: b.sex, sourceText: null, confidence: 1, edits: [] } } } : d));
    setPhase('ask');
  };

  // --- Someone new: confirm the name, then sex if missing; age comes from the form at submit. ---
  const startNew = (said?: string) => {
    voice.cancel();
    setHeard('');
    if (said) setPersonName(said);
    setNameRound(0);
    setPhase('newName');
  };

  const confirmName = (n: string) => {
    voice.cancel();
    setHeard('');
    setPersonName(n);
    const sex = draft.fields.sex.value;
    if (sex === null) return setPhase('newSex');
    createNew(n, sex);
  };

  // Read the name back: "correct"/"yes" keeps it, a name replaces it and is read back again.
  useEffect(() => {
    if (phase !== 'newName') return;
    let live = true;
    (async () => {
      const n = personName.trim();
      await voice.say(n ? message(lang, 'confirmNewName', { name: n }) : message(lang, 'askPersonName'));
      if (!live || !voiceAnswers || nameRound >= 3) return;
      const r = await voice.listen({ maxMs: 8000 });
      if (!live || r.error === 'aborted') return;
      setHeard(r.transcript);
      if (n && (parseConfirm(r.transcript) || parseYesNo(r.transcript) === 'yes')) return confirmName(n);
      const said = parseYesNo(r.transcript) === null && !hasNegation(r.transcript) ? nameAfterNew(r.transcript) : '';
      if (said) setPersonName(said);
      setNameRound((x) => x + 1);
    })();
    return () => {
      live = false;
      voice.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, nameRound]);

  const createNew = (n: string, sex: Sex, answered?: { via: 'voice' | 'tap'; source: string | null }) => {
    voice.cancel();
    setHeard('');
    isNew.current = true;
    setBeneficiary(newBeneficiary({ name: n, sex, dob: indiaToday() }));
    if (answered) explainAs('sex', askedRule(answered.via), null);
    if (answered) setDraft((d) => applyCbacAnswer(d, { kind: 'missing', field: 'sex' }, { kind: 'value', value: sex }, answered.via, now(), answered.source));
    setPhase('ask');
  };

  useEffect(() => {
    if (phase !== 'newSex') return;
    let live = true;
    (async () => {
      await voice.say(askField(lang, 'sex', personName.trim()));
      if (!live || !voiceAnswers) return;
      const r = await voice.listen({ maxMs: 8000 });
      if (!live || r.error === 'aborted') return;
      setHeard(r.transcript);
      const sex = parseSexAnswer(r.transcript);
      if (sex) createNew(personName.trim(), sex, { via: 'voice', source: r.transcript });
    })();
    return () => {
      live = false;
      voice.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  const answer = (question: CbacQuestion, a: CbacAnswer, via: 'voice' | 'tap', source: string | null) => {
    voice.cancel();
    setHeard('');
    if (question.kind === 'missing') explainAs(question.field, askedRule(via), null);
    else explainAs(question.field, RULE_FOR_QUESTION[question.kind]);
    setDraft((d) => applyCbacAnswer(d, question, a, via, now(), source));
  };

  // --- Ask each question aloud, one at a time; voice answer with tap fallback. ---
  useEffect(() => {
    if (phase === 'ask' && !q) {
      setPhase('readback');
      return;
    }
    if (phase !== 'ask' || !q) return;
    let live = true;
    (async () => {
      await voice.say(questionPrompt(lang, q, name));
      const tries = misses.current.get(qKey) ?? 0;
      if (!live || !voiceAnswers || tries >= 2) return;
      const r = await voice.listen({ maxMs: 8000 });
      if (!live || r.error === 'aborted') return;
      setHeard(r.transcript);
      const asked = questionPrompt(lang, q, name);
      const a = parseAnswer(q, r.transcript, `${asked.text} ${asked.gloss}`, [name ?? '', beneficiary?.name ?? '']);
      if (a === 'symptomsYes') return setPhase('symptoms');
      if (a) return answer(q, a, 'voice', r.transcript);
      misses.current.set(qKey, tries + 1);
      setDraft((d) => ({ ...d })); // ask the same question again
    })();
    return () => {
      live = false;
      voice.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qKey, phase, draft]);

  // --- Read the whole entry back; "बरोबर" submits, anything else is a correction. ---
  useEffect(() => {
    if (phase !== 'readback') return;
    let live = true;
    (async () => {
      await voice.say(readBackCbac(lang, beneficiary?.name ?? name, valuesOf(draft.fields), score));
      await voice.say(message(lang, 'sayCorrect'));
      if (!live || props.tapOnly) return;
      const r = await voice.listen({ maxMs: 10_000 });
      if (!live || r.error === 'aborted' || !r.transcript.trim()) return;
      setHeard(r.transcript);
      if (parseConfirm(r.transcript)) void submit();
      else if (isCorrectionRequest(r.transcript)) askChange('whatToChange');
      else void correct(r.transcript);
    })();
    return () => {
      live = false;
      voice.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // --- "തിരുത്തൽ" alone, the Speak correction button, or a correction that changed nothing: ask what to change. ---
  const [changeMsg, setChangeMsg] = useState<'whatToChange' | 'noChangeHeard'>('whatToChange');
  const [changeRound, setChangeRound] = useState(0);
  const askChange = (m: 'whatToChange' | 'noChangeHeard') => {
    voice.cancel();
    setChangeMsg(m);
    setChangeRound((x) => x + 1);
    setPhase('whatToChange');
  };

  useEffect(() => {
    if (phase !== 'whatToChange') return;
    let live = true;
    (async () => {
      await voice.say(message(lang, changeMsg));
      if (!live || props.tapOnly) return;
      const r = await voice.listen({ maxMs: 10_000 });
      if (!live || r.error === 'aborted' || !r.transcript.trim()) return;
      setHeard(r.transcript);
      if (parseConfirm(r.transcript)) void submit();
      else if (isCorrectionRequest(r.transcript)) askChange('whatToChange');
      else void correct(r.transcript);
    })();
    return () => {
      live = false;
      voice.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, changeRound]);

  const correct = async (text: string) => {
    setPhase('correcting');
    transcriptRef.current = `${transcriptRef.current}\n${text}`;
    const currentForm = Object.fromEntries(CBAC_FIELDS.map((f) => [f, { value: draft.fields[f].value, sourceText: draft.fields[f].sourceText, confidence: draft.fields[f].confidence }])) as CbacFields;
    try {
      // A new person is not on the server until submit, so they cannot be named in the request.
      const { ext } = await extractCbac({ transcript: text, lang, mode: 'correction', currentForm, beneficiary: isNew.current ? undefined : beneficiary });
      // Nothing in it changed the form: say so and ask again, rather than silently reading it all back.
      if (ext.changed.length === 0) return askChange('noChangeHeard');
      const onlyChanged = { ...currentForm };
      for (const f of CBAC_FIELDS) onlyChanged[f] = ext.changed.includes(f) ? (ext.fields[f] as never) : ({ value: null, sourceText: null, confidence: 0 } as never);
      for (const f of ext.changed) explainAs(f, 'corrected by voice', ext.fields[f].confidence);
      setDraft((d) => {
        const merged = mergeCorrection(d.fields, onlyChanged, now());
        return { fields: merged.fields, conflicts: [...d.conflicts, ...ext.conflicts], outOfRange: [...d.outOfRange.filter((o) => !ext.changed.includes(o.field)), ...ext.outOfRange] };
      });
    } catch {
      /* keep the form as it was */
    }
    setPhase('ask'); // asks anything the correction made uncertain, then reads back again
  };

  const submit = async () => {
    if (!beneficiary) return setPhase('pickName');
    voice.cancel();
    setPhase('submitting');
    const body = {
      beneficiaryId: beneficiary.id, lang, fields: draft.fields, transcript: transcriptRef.current, audioPath: null,
      clientScore: score.total, capturedAt: now(), offline,
    };
    // A new person goes into the outbox first (sync sends people before forms), dated from the age she confirmed.
    if (isNew.current) {
      const age = draft.fields.age.value;
      await registerBeneficiary({ ...beneficiary, dob: typeof age === 'number' ? dobFromAge(age, indiaToday()) : beneficiary.dob });
    }
    // Always goes through the encrypted outbox: the form is safe on the phone before any network call.
    await enqueue(formId, { kind: 'cbac', body, needsExtraction: offline && props.transcript.trim().length > 0, sex: beneficiary.sex }, props.audio);
    if (navigator.onLine) await syncNow();
    const stillPending = (await pendingSummary()).some((p) => p.id === formId);
    const flash = stillPending ? 'savedOffline' : 'submitted';
    await voice.say(message(lang, flash));
    go({ name: 'home', flash });
  };

  const tapAnswerUi = (question: CbacQuestion) => {
    const kind = answerKindFor(question);
    const yes = { text: word(lang, 'yes'), gloss: 'Yes' };
    const no = { text: word(lang, 'no'), gloss: 'No' };
    if (kind === 'yesno' || kind === 'symptoms')
      return (
        <div className="row">
          <Btn s={yes} kind="primary" onClick={() => (kind === 'symptoms' ? (voice.cancel(), setPhase('symptoms')) : answer(question, { kind: 'yes' }, 'tap', null))} testId="ans-yes" />
          <Btn s={no} kind="primary" onClick={() => answer(question, { kind: 'no' }, 'tap', null)} testId="ans-no" />
        </div>
      );
    if (kind === 'tobacco')
      return (
        <div className="stack">
          {(['daily', 'sometimes', 'never'] as const).map((t) => (
            <Btn key={t} s={{ text: word(lang, t), gloss: word('en', t) }} onClick={() => answer(question, { kind: 'value', value: t }, 'tap', null)} testId={`ans-${t}`} />
          ))}
        </div>
      );
    if (kind === 'sex')
      return (
        <div className="row">
          {(['male', 'female'] as const).map((s) => (
            <Btn key={s} s={{ text: word(lang, s), gloss: word('en', s) }} onClick={() => answer(question, { kind: 'value', value: s }, 'tap', null)} testId={`ans-${s}`} />
          ))}
        </div>
      );
    if (kind === 'number')
      return <NumberPad key={qKey} okLabel={ui(lang, 'ok')} clearLabel={ui(lang, 'clear')} onDone={(n) => answer(question, { kind: 'value', value: n }, 'tap', null)} />;
    if (question.kind === 'conflict')
      return (
        <div className="stack">
          {question.options.map((o, i) => (
            <Btn key={o.value} s={{ text: `“${o.sourceText}”`, gloss: o.value }} onClick={() => answer(question, { kind: 'option', index: i }, 'tap', null)} testId={`ans-opt-${i}`} />
          ))}
        </div>
      );
    return null;
  };

  return (
    <main className="screen">
      <Top title={ui(lang, 'cbac')} right={<>{beneficiary && <span className="badge">{beneficiary.name}</span>}<ExplainToggle on={explain} onToggle={() => setExplain((x) => !x)} /></>} />

      {phase === 'pickName' && (
        <section className="stack">
          <Prompt s={matches?.length
            ? message(lang, 'fromListOrNew', { name: matches[0]!.name })
            : message(lang, 'whoIsThis', { name: props.ext.name.value ?? '' }, { name: props.ext.name.value ?? '' })} />
          {matches?.map((m) => (
            <button key={m.id} className="due-item" onClick={() => pick(m)} data-testid={`match-${m.id}`}>
              <span><span className="btn-label">{m.name}</span><span className="gloss">{m.householdNo}</span></span>
            </button>
          ))}
          {!!matches?.length && (() => {
            const card = newName ? message(lang, 'newPerson', { name: newName }) : message(lang, 'newPersonNoName');
            return (
              <button className="due-item" onClick={() => startNew()} data-testid="new-person">
                <span><span className="btn-label">{card.text}</span><span className="gloss">{card.gloss}</span></span>
              </button>
            );
          })()}
          {(voice.interim || heard) && <div className="gloss">{ui(lang, 'heard').text}: {voice.interim || heard}</div>}
          <Btn s={ui(lang, 'noneOfThese')} onClick={() => go({ name: 'home' })} />
        </section>
      )}

      {phase === 'newName' && (
        <section className="stack" data-testid="new-name">
          <Prompt s={personName.trim() ? message(lang, 'confirmNewName', { name: personName.trim() }) : message(lang, 'askPersonName')} />
          {voiceAnswers && nameRound < 3 && (
            <div className="mic-wrap">
              <Mic listening={voice.listening} level={voice.level} onClick={() => voice.cancel()} label={ui(lang, 'listening').gloss} />
              <Waveform level={voice.level} active={voice.listening} />
            </div>
          )}
          {(voice.interim || heard) && <div className="gloss">{ui(lang, 'heard').text}: {voice.interim || heard}</div>}
          <input
            value={personName}
            onChange={(e) => setPersonName(e.target.value)}
            placeholder="Hold your Wispr Flow key and speak…"
            aria-label={message(lang, 'askPersonName').gloss}
            data-testid="person-name"
          />
          <Btn s={ui(lang, 'correct')} kind="primary" disabled={!personName.trim()} onClick={() => confirmName(personName.trim())} testId="person-name-ok" />
        </section>
      )}

      {phase === 'newSex' && (
        <section className="stack" data-testid="new-sex">
          <Prompt s={askField(lang, 'sex', personName.trim())} />
          {voiceAnswers && (
            <div className="mic-wrap">
              <Mic listening={voice.listening} level={voice.level} onClick={() => voice.cancel()} label={ui(lang, 'listening').gloss} />
              <Waveform level={voice.level} active={voice.listening} />
              {(voice.interim || heard) && <div className="gloss">{ui(lang, 'heard').text}: {voice.interim || heard}</div>}
            </div>
          )}
          <div className="row">
            {(['male', 'female'] as const).map((s) => (
              <Btn key={s} s={{ text: word(lang, s), gloss: word('en', s) }} onClick={() => createNew(personName.trim(), s, { via: 'tap', source: null })} testId={`ans-${s}`} />
            ))}
          </div>
        </section>
      )}

      {phase === 'ask' && q && (
        <section className="stack" data-testid={`question-${q.kind}-${q.field}`}>
          <Prompt s={questionPrompt(lang, q, name)} />
          {explain && (
            <ExplainLines heard={draft.fields[q.field].sourceText} confidence={why[q.field]?.confidence ?? null}
              rule={why[q.field]?.rule ?? 'asked: not in her speech'} testId={`explain-${q.field}`} />
          )}
          {voiceAnswers && (misses.current.get(qKey) ?? 0) < 2 && (
            <div className="mic-wrap">
              <Mic listening={voice.listening} level={voice.level} onClick={() => voice.cancel()} label={ui(lang, 'listening').gloss} />
              <Waveform level={voice.level} active={voice.listening} />
              {(voice.interim || heard) && <div className="gloss">{ui(lang, 'heard').text}: {voice.interim || heard}</div>}
            </div>
          )}
          {tapAnswerUi(q)}
        </section>
      )}

      {phase === 'symptoms' && (
        <section className="stack">
          <Prompt s={askField(lang, 'symptoms', name)} />
          {SYMPTOMS.map((s) => (
            <Btn key={s} s={{ text: SYMPTOM_LABELS[s][lang], gloss: SYMPTOM_LABELS[s].en }} selected={symptomPick.includes(s)}
              onClick={() => setSymptomPick((p) => (p.includes(s) ? p.filter((x) => x !== s) : [...p, s]))} />
          ))}
          <Btn s={ui(lang, 'done')} kind="primary" disabled={symptomPick.length === 0}
            onClick={() => { explainAs('symptoms', askedRule('tap'), null); setDraft((d) => applyCbacAnswer(d, { kind: 'missing', field: 'symptoms' }, { kind: 'value', value: symptomPick }, 'tap', now())); setPhase('ask'); }} />
        </section>
      )}

      {(phase === 'readback' || phase === 'whatToChange' || phase === 'correcting' || phase === 'submitting') && (
        <section className="stack">
          {score.refer && (
            <div className="card danger" role="alert" data-testid="refer-card">
              <span className="btn-label">{message(lang, 'refer').text}</span>
              <span className="gloss" style={{ color: 'inherit' }}>{message(lang, 'refer').gloss}</span>
            </div>
          )}
          <div className="card">
            <div className="score-row">
              <div className="score" data-testid="score">{score.total}</div>
              <RiskGauge lang={lang} total={score.total} refer={score.refer} />
            </div>
            {explain && (
              <ul className="explain explain-score" data-testid="explain-score">
                {cbacScoreLines(valuesOf(draft.fields)).map((l) => (
                  <li key={l.field}><span>{l.label}</span><span>{l.points === null ? 'not known' : `+${l.points}`}</span></li>
                ))}
                <li className="explain-total">
                  <span>Total {score.total} vs threshold {CBAC_REFER_THRESHOLD}</span>
                  <span>{score.refer ? `refer (over ${CBAC_REFER_THRESHOLD})` : 'no referral'}</span>
                </li>
              </ul>
            )}
            <dl className="fields">
              {CBAC_FIELDS.map((f) => (
                <div key={f} style={{ display: 'contents' }}>
                  <dt>{FIELD_LABELS[f][lang]}<span className="gloss">{FIELD_LABELS[f].en}</span></dt>
                  <dd>
                    <span data-testid={`val-${f}`}>{formatValue(lang, f, draft.fields[f].value)}</span>
                    {explain && (
                      <ExplainLines heard={draft.fields[f].sourceText} confidence={why[f]?.confidence ?? null}
                        rule={why[f]?.rule ?? 'asked: not in her speech'} testId={`explain-${f}`} />
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
          {phase === 'whatToChange' ? (
            <div className="stack" data-testid="what-to-change">
              <Prompt s={message(lang, changeMsg)} />
              {!props.tapOnly && (
                <div className="mic-wrap">
                  <Mic listening={voice.listening} level={voice.level} onClick={() => voice.cancel()} label={ui(lang, 'listening').gloss} />
                  <Waveform level={voice.level} active={voice.listening} />
                </div>
              )}
            </div>
          ) : (
            <Prompt s={message(lang, 'sayCorrect')} />
          )}
          {(voice.interim || heard) && <div className="gloss">{ui(lang, 'heard').text}: {voice.interim || heard}</div>}
          <div className="row">
            <Btn s={ui(lang, 'correct')} kind="primary" onClick={() => void submit()} disabled={phase !== 'readback' && phase !== 'whatToChange'} testId="submit" />
            <Btn s={ui(lang, 'speakCorrection')} disabled={phase !== 'readback' && phase !== 'whatToChange'} testId="speak-correction"
              onClick={() => askChange('whatToChange')} />
          </div>
        </section>
      )}
    </main>
  );
}
