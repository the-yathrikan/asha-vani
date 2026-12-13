import { useEffect, useState } from 'react';
import {
  babyName, cleanSpokenName, hasNegation, indiaToday, message, parseBabySexAnswer, parseConfirm, parseDobAnswer, parseYesNo, word,
  type Beneficiary, type Sex,
} from '@asha/shared';
import { Btn, Mic, NumberPad, Prompt, Top } from '../components/ui';
import { newBeneficiary, registerBeneficiary } from '../lib/beneficiaries';
import { ui } from '../lib/i18n';
import { useVoice } from '../lib/voice';
import { useApp } from '../state';
import { Waveform } from '../components/viz';

type Step = 'mother' | 'dob' | 'sex' | 'saving';

/** Registers a baby not on her list: mother's name, date of birth, boy or girl — by voice, with tap and typing fallbacks. */
export function NewBaby({ onDone, onBack }: { onDone(b: Beneficiary): void; onBack(): void }) {
  const { lang, online } = useApp();
  const voice = useVoice();
  const [step, setStep] = useState<Step>('mother');
  const [tries, setTries] = useState(0);
  const [mother, setMother] = useState('');
  const [dob, setDob] = useState<string | null>(null);
  const [heard, setHeard] = useState('');
  const today = indiaToday();

  const next = (s: Step) => {
    voice.cancel();
    setHeard('');
    setTries(0);
    setStep(s);
  };

  const finish = async (sex: Sex) => {
    voice.cancel();
    setStep('saving');
    const b = newBeneficiary({ name: babyName(mother), sex, dob: dob ?? today });
    await registerBeneficiary(b);
    onDone(b);
  };

  // The mother's name is read back before moving on: "correct"/"yes" keeps it, a name replaces it.
  const prompt = () =>
    step === 'mother'
      ? mother.trim() ? message(lang, 'confirmMotherName', { name: mother.trim() }) : message(lang, 'askMotherName')
      : message(lang, step === 'dob' ? 'askBabyDob' : 'askBabySex');
  const maxTries = step === 'mother' ? 3 : 2;

  // Ask each step aloud and listen; a missed answer is asked again, then it is tap/typing only.
  useEffect(() => {
    if (step === 'saving') return;
    let live = true;
    (async () => {
      await voice.say(prompt());
      if (!live || !online || tries >= maxTries) return;
      const r = await voice.listen({ maxMs: 8000 });
      if (!live || r.error === 'aborted') return;
      setHeard(r.transcript);
      if (step === 'mother') {
        const m = mother.trim();
        if (m && (parseConfirm(r.transcript) || parseYesNo(r.transcript) === 'yes')) return void next('dob');
        const name = parseYesNo(r.transcript) === null && !hasNegation(r.transcript) ? cleanSpokenName(r.transcript) : '';
        if (name) setMother(name);
      } else if (step === 'dob') {
        const d = parseDobAnswer(r.transcript, today);
        if (d) return void (setDob(d), next('sex'));
      } else {
        const sex = parseBabySexAnswer(r.transcript);
        if (sex) return void finish(sex);
      }
      setTries((t) => t + 1);
    })();
    return () => {
      live = false;
      voice.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, tries]);

  const pickDob = (d: string | null) => d && (setDob(d), next('sex'));

  return (
    <main className="screen">
      <Top title={message(lang, 'newBaby')} right={<button onClick={() => { voice.cancel(); onBack(); }}>{ui(lang, 'back').text}</button>} />
      {mother && (
        <div className="card" data-testid="new-baby-summary">
          <span className="btn-label">{babyName(mother)}</span>
          {dob && <span className="gloss">{dob}</span>}
        </div>
      )}
      {step !== 'saving' && (
        <section className="stack" data-testid={`new-baby-${step}`}>
          <Prompt s={prompt()} />
          {online && tries < maxTries && (
            <div className="mic-wrap">
              <Mic listening={voice.listening} level={voice.level} onClick={() => voice.cancel()} label={ui(lang, 'listening').gloss} />
              <Waveform level={voice.level} active={voice.listening} />
            </div>
          )}
          {(voice.interim || heard) && <div className="gloss">{ui(lang, 'heard').text}: {voice.interim || heard}</div>}

          {step === 'mother' && (
            <>
              <input
                value={mother}
                onChange={(e) => setMother(e.target.value)}
                placeholder="Hold your Wispr Flow key and speak…"
                aria-label={message(lang, 'askMotherName').gloss}
                data-testid="mother-name"
              />
              <Btn s={ui(lang, 'next')} kind="primary" disabled={!mother.trim()} onClick={() => next('dob')} testId="mother-next" />
            </>
          )}
          {step === 'dob' && (
            <>
              <div className="row">
                <Btn s={ui(lang, 'today')} onClick={() => pickDob(today)} testId="dob-today" />
                <Btn s={ui(lang, 'yesterday')} onClick={() => pickDob(parseDobAnswer('1 day', today))} testId="dob-yesterday" />
              </div>
              <div className="gloss">{ui(lang, 'daysOld').text} · {ui(lang, 'daysOld').gloss}</div>
              <NumberPad okLabel={ui(lang, 'ok')} clearLabel={ui(lang, 'clear')} onDone={(n) => pickDob(parseDobAnswer(`${n} days`, today))} />
            </>
          )}
          {step === 'sex' && (
            <div className="row">
              {(['male', 'female'] as const).map((s) => (
                <Btn key={s} s={{ text: word(lang, s === 'male' ? 'boy' : 'girl'), gloss: word('en', s === 'male' ? 'boy' : 'girl') }} onClick={() => void finish(s)} testId={`baby-${s}`} />
              ))}
            </div>
          )}
        </section>
      )}
      {step === 'saving' && <Prompt s={ui(lang, 'thinking')} />}
    </main>
  );
}
