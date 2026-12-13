import { useMemo } from 'react';
import { currentVisitDay, indiaToday, VISIT_DAYS, type Beneficiary, type Lang } from '@asha/shared';
import { SpeakPanels, useSpeakFlow } from '../components/SpeakFlow';
import { Btn, Prompt, RingMic, Top } from '../components/ui';
import { extractNewborn } from '../lib/extract';
import { ui } from '../lib/i18n';
import { useApp } from '../state';
import { Waveform } from '../components/viz';

const NOTE_SECONDS = 15;

export function NewbornNote({ beneficiary }: { beneficiary: Beneficiary }) {
  const { lang, go } = useApp();
  const visitDay = useMemo(() => currentVisitDay(beneficiary.dob, indiaToday()) ?? 1, [beneficiary.dob]);
  const flow = useSpeakFlow({
    maxMs: NOTE_SECONDS * 1000,
    extract: async (transcript: string, l: Lang, audio: Blob | null) => {
      const { ext, offline } = await extractNewborn({ transcript, lang: l, beneficiary });
      go({ name: 'newbornConfirm', beneficiary, visitDay, ext, transcript, audio, offline });
      return 'done';
    },
    onTapFallback: () => flow.setPhase('typing'),
  });
  const listening = flow.phase === 'listening';

  return (
    <main className="screen">
      <Top title={ui(lang, 'newborn')} right={<button onClick={() => { flow.stop(); go({ name: 'home' }); }}>{ui(lang, 'home').text}</button>} />
      <div className="card"><span className="btn-label">{beneficiary.name}</span><span className="gloss">{beneficiary.householdNo}</span></div>
      <section aria-label={ui(lang, 'visitDay').gloss}>
        <div className="gloss" style={{ marginBottom: 6 }}>{ui(lang, 'visitDay').text} · {ui(lang, 'visitDay').gloss}</div>
        <ol className="days" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {VISIT_DAYS.map((d) => (
            <li key={d} className={`day${d === visitDay ? ' today' : ''}`} aria-current={d === visitDay ? 'date' : undefined} data-testid={`day-${d}`}>{d}</li>
          ))}
        </ol>
      </section>
      <div className="mic-wrap">
        <RingMic listening={listening} seconds={NOTE_SECONDS} level={flow.voice.level} label={ui(lang, 'tapToSpeak').gloss}
          onClick={() => (listening ? flow.stop() : void flow.start())} />
        <Waveform level={flow.voice.level} active={listening} />
        <Prompt s={listening ? ui(lang, 'listening') : flow.phase === 'extracting' ? ui(lang, 'thinking') : ui(lang, 'tapToSpeak')} />
      </div>
      <div className="card transcript" aria-live="polite" data-testid="transcript">{flow.transcript || '…'}</div>
      <SpeakPanels flow={flow} />
      {(flow.phase === 'idle' || flow.phase === 'listening') && (
        <Btn s={ui(lang, 'typeInstead')} onClick={() => { flow.stop(); flow.setPhase('typing'); }} testId="type-instead" />
      )}
    </main>
  );
}
