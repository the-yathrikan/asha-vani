import { useEffect } from 'react';
import { CBAC_FIELDS, FIELD_LABELS, heardFields, message, type Beneficiary, type Lang } from '@asha/shared';
import { SpeakPanels, useSpeakFlow } from '../components/SpeakFlow';
import { Btn, Mic, Prompt, Top } from '../components/ui';
import { extractCbac } from '../lib/extract';
import { ui } from '../lib/i18n';
import { useApp } from '../state';
import { Waveform } from '../components/viz';
import { assembleCbacExtraction, ruleExtractCbac } from '@asha/shared';

export function CbacSpeak({ beneficiary, autoStart }: { beneficiary?: Beneficiary; autoStart: boolean }) {
  const { lang, go } = useApp();
  const flow = useSpeakFlow({
    maxMs: 30_000,
    extract: async (transcript: string, l: Lang, audio: Blob | null) => {
      const { ext, offline } = await extractCbac({ transcript, lang: l, beneficiary });
      if (ext.language.differsFromSetting && ext.language.detected && ext.language.detected !== 'en' && !flow.askedSwitch.current) {
        return { switchTo: ext.language.detected as Lang };
      }
      go({ name: 'cbacConfirm', beneficiary, ext, transcript, audio, offline, tapOnly: false });
      return 'done';
    },
    // Two noisy tries: switch to large tap choices for every field.
    onTapFallback: (audio) => {
      const empty = assembleCbacExtraction(ruleExtractCbac('', lang), { transcript: '', lang, mode: 'initial', sex: beneficiary?.sex });
      go({ name: 'cbacConfirm', beneficiary, ext: empty, transcript: '', audio, offline: !navigator.onLine, tapOnly: true });
    },
  });

  useEffect(() => {
    if (autoStart) void flow.start();
    return () => flow.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const heard = new Set(heardFields(flow.transcript));
  if (beneficiary) heard.add('sex');
  const listening = flow.phase === 'listening';

  return (
    <main className="screen">
      <Top title={ui(lang, 'cbac')} right={<button onClick={() => { flow.stop(); go({ name: 'home' }); }}>{ui(lang, 'home').text}</button>} />
      {beneficiary && <div className="card"><span className="btn-label">{beneficiary.name}</span><span className="gloss">{beneficiary.householdNo}</span></div>}
      <div className="mic-wrap">
        <Mic listening={listening} level={flow.voice.level} label={ui(lang, 'tapToSpeak').gloss}
          onClick={() => (listening ? flow.stop() : void flow.start())} disabled={flow.phase === 'extracting'} />
        <Waveform level={flow.voice.level} active={listening} />
        <Prompt s={listening ? ui(lang, 'listening') : flow.phase === 'extracting' ? ui(lang, 'thinking') : message(lang, 'speakNow')} />
      </div>
      <div className="card transcript" aria-live="polite" data-testid="transcript">{flow.transcript || '…'}</div>
      <ul className="chips" aria-label="Fields heard" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
        {CBAC_FIELDS.map((f) => (
          <li key={f} className={`chip${heard.has(f) ? ' on' : ''}`} data-testid={`chip-${f}`} data-on={heard.has(f)}>
            {heard.has(f) ? '✓' : '○'} {FIELD_LABELS[f][lang]} <span className="gloss" style={{ fontSize: 14, color: 'inherit', opacity: .75 }}>{FIELD_LABELS[f].en}</span>
          </li>
        ))}
      </ul>
      <SpeakPanels flow={flow} />
      {(flow.phase === 'idle' || flow.phase === 'listening') && (
        <Btn s={ui(lang, 'typeInstead')} onClick={() => { flow.stop(); flow.setPhase('typing'); }} testId="type-instead" />
      )}
    </main>
  );
}
