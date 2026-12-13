/**
 * Desktop-only (>= 1024px) context column beside the 430px app, so a visitor on a laptop
 * knows what they are looking at and what to try. Hidden on phones; it has no app logic.
 */
const STEPS = [
  { title: 'Speak naturally', body: 'In Marathi, Hindi, Malayalam or mixed English, as she would tell a colleague.' },
  { title: 'Fields filled, risk scored', body: 'Our rules extract each field and score CBAC exactly as the official form; anything missing or unclear is asked aloud.' },
  { title: 'Read back, confirm, sync', body: 'She hears the entry, says "बरोबर" to submit. Offline, it waits encrypted on the phone and syncs later.' },
];

const TRY = [
  { label: 'CBAC screening', say: 'रमेश पाटील, वय चाळीस, बिडी पितो, रोज दारू घेतो, वडिलांना शुगर आहे, कंबर छत्तीस इंच' },
  { label: 'Newborn danger signs', say: 'बाळ दूध ओढत नाही, पाय थंड आहेत, ताप नाही' },
  { label: 'Someone new', say: 'Say a name not on the list, then "नवीन"' },
];

export function Showcase() {
  return (
    <aside className="showcase" aria-label="About ASHA Vaani">
      <div>
        <p className="show-eyebrow">Voice-first field assistant for ASHA workers</p>
        <h2 className="show-title">ASHA Vaani</h2>
        <p className="show-scripts">आशा वाणी · ആശ വാണി</p>
        <p className="show-lede">
          India's 10 lakh ASHA workers fill CBAC and newborn-visit forms by hand, after long days in the field.
          ASHA Vaani lets her <strong>speak</strong> instead: it fills the form, scores the risk, and alerts the ANM when a baby is in danger.
        </p>
      </div>

      <div className="show-grid">
        <section className="show-card">
          <h3>CBAC screening</h3>
          <p>Non-communicable disease risk for adults 30+. Scored on the official Part A scale; 5+ is referred for NCD screening.</p>
        </section>
        <section className="show-card">
          <h3>Newborn visits (HBNC)</h3>
          <p>15-second voice note on days 1–42. Danger signs found in any language, with negation ("ताप नाही" is not fever). One tap alerts the ANM.</p>
        </section>
      </div>

      <section>
        <h3 className="show-h">How it works</h3>
        <ol className="show-steps">
          {STEPS.map((s, i) => (
            <li key={s.title}>
              <span className="show-num">{i + 1}</span>
              <span><strong>{s.title}</strong><span className="gloss">{s.body}</span></span>
            </li>
          ))}
        </ol>
      </section>

      <ul className="show-facts">
        <li>Works offline · AES-GCM encrypted outbox</li>
        <li>मराठी · हिन्दी · മലയാളം + English</li>
        <li>Sound-alike name matching</li>
        <li>Rules engine, no LLM required</li>
      </ul>

      <section className="show-card show-try">
        <h3>Try saying</h3>
        {TRY.map((t) => (
          <p key={t.label}><span className="gloss">{t.label}</span>“{t.say}”</p>
        ))}
        <p className="gloss">Log in with your phone number. Need a test number? Ask the team.</p>
      </section>
    </aside>
  );
}
