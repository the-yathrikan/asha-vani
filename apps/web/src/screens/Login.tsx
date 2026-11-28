import { useState } from 'react';
import { LANG_NAMES, LANGS, type Lang } from '@asha/shared';
import { Btn, Top } from '../components/ui';
import { sendOtp, verifyOtp } from '../lib/auth';
import { ui } from '../lib/i18n';
import { useApp } from '../state';

export function Login({ onLoggedIn }: { onLoggedIn(): void }) {
  const { lang, setLang } = useApp();
  const [step, setStep] = useState<'lang' | 'phone' | 'otp'>('lang');
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [error, setError] = useState<string | null>(null);
  const full = `+91${phone}`;

  const pickLang = (l: Lang) => {
    setLang(l);
    setStep('phone');
  };
  const send = async () => {
    setError(null);
    try {
      await sendOtp(full, lang);
      setStep('otp');
    } catch {
      setError(ui(lang, 'error').text);
    }
  };
  const verify = async () => {
    setError(null);
    try {
      if (await verifyOtp(full, otp, lang)) onLoggedIn();
      else setError(ui(lang, 'wrongOtp').text);
    } catch {
      setError(ui(lang, 'error').text);
    }
  };

  return (
    <main className="screen">
      <Top title={ui(lang, 'appName')} />
      {step === 'lang' && (
        <section className="stack">
          <h2>{ui(lang, 'chooseLang').text}<span className="gloss">{ui(lang, 'chooseLang').gloss}</span></h2>
          {LANGS.map((l) => (
            <Btn key={l} s={{ text: LANG_NAMES[l][l], gloss: LANG_NAMES[l].en }} onClick={() => pickLang(l)} selected={l === lang} testId={`lang-${l}`} />
          ))}
        </section>
      )}
      {step === 'phone' && (
        <section className="stack">
          <label htmlFor="phone">{ui(lang, 'mobile').text}<span className="gloss">{ui(lang, 'mobile').gloss}</span></label>
          <div className="row" style={{ alignItems: 'center' }}>
            <span style={{ flex: '0 0 auto', fontSize: 20 }}>+91</span>
            <input id="phone" type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={10} value={phone}
              onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))} data-testid="phone" />
          </div>
          <Btn s={ui(lang, 'sendOtp')} kind="primary" disabled={phone.length !== 10} onClick={send} testId="send-otp" />
        </section>
      )}
      {step === 'otp' && (
        <section className="stack">
          <label htmlFor="otp">{ui(lang, 'otp').text}<span className="gloss">{ui(lang, 'otp').gloss}</span></label>
          <input id="otp" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={otp}
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))} data-testid="otp" />
          <Btn s={ui(lang, 'login')} kind="primary" disabled={otp.length !== 6} onClick={verify} testId="verify-otp" />
          <Btn s={ui(lang, 'back')} onClick={() => setStep('phone')} />
        </section>
      )}
      {error && <p className="card danger" role="alert">{error}</p>}
    </main>
  );
}
