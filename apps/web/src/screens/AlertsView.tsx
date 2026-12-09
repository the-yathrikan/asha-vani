import { useCallback, useEffect, useState } from 'react';
import { DANGER_LABELS, type AlertItem, type AlertsResponse } from '@asha/shared';
import { Top } from '../components/ui';
import { api } from '../lib/api';
import { ui } from '../lib/i18n';
import { useApp } from '../state';

export function AlertsView() {
  const { lang, go } = useApp();
  const [alerts, setAlerts] = useState<AlertItem[] | null>(null);
  const [err, setErr] = useState(false);

  const load = useCallback(async () => {
    setErr(false);
    try {
      const r = await api<AlertsResponse>('/alerts');
      setAlerts(r.alerts);
    } catch {
      setErr(true);
      setAlerts([]);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <main className="screen">
      <Top title={ui(lang, 'anmAlerts')} right={<button onClick={() => go({ name: 'home' })}>{ui(lang, 'home').text}</button>} />
      <div className="stack">
        {alerts === null && <p className="gloss">…</p>}
        {err && <p className="card danger">{ui(lang, 'error').text}</p>}
        {alerts?.length === 0 && !err && <p className="card">{ui(lang, 'noAlerts').text} <span className="gloss">{ui(lang, 'noAlerts').gloss}</span></p>}
        {alerts?.map((a) => (
          <article key={a.id} className="card danger stack" data-testid={`alert-${a.id}`}>
            <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <span>
                <span className="btn-label">{a.beneficiaryName}</span>
                {a.householdNo && <span className="gloss">{a.householdNo}</span>}
              </span>
              <span className={`badge${a.status === 'sent' || a.status === 'delivered' ? ' ok' : ''}`}>{a.status}</span>
            </div>
            <ul className="chips" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
              {a.dangerSigns.map((s) => (
                <li key={s} className="chip on">
                  {DANGER_LABELS[s][lang]} <span className="gloss" style={{ color: 'inherit', opacity: 0.75 }}>{DANGER_LABELS[s].en}</span>
                </li>
              ))}
            </ul>
            <p style={{ margin: 0, fontSize: 15 }}>{a.smsText}</p>
            <div className="gloss">
              → {a.toPhone} · {new Date(a.createdAt).toLocaleString()}
            </div>
            {a.audioUrl && <audio controls src={a.audioUrl} style={{ width: '100%' }} />}
          </article>
        ))}
      </div>
    </main>
  );
}
