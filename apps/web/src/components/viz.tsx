import { CBAC_REFER_THRESHOLD, message, type Lang } from '@asha/shared';
import { ui } from '../lib/i18n';

const SCALE_MAX = 10;

/**
 * CBAC Part A score on a 0–10+ scale. Referral is `total > CBAC_REFER_THRESHOLD` (5+);
 * the refer state comes from the computed score, never from this drawing.
 */
export function RiskGauge({ lang, total, refer }: { lang: Lang; total: number; refer: boolean }) {
  const status = refer ? message(lang, 'refer') : ui(lang, 'noReferral');
  // One cell per point, 1..10+; the marker sits after the last non-referral point.
  const cells = Array.from({ length: SCALE_MAX }, (_, i) => i + 1);
  const markerAt = (CBAC_REFER_THRESHOLD / SCALE_MAX) * 100;
  return (
    <div className="gauge" data-testid="risk-gauge" data-refer={refer}>
      <div
        className="gauge-track"
        role="meter"
        aria-valuemin={0}
        aria-valuemax={SCALE_MAX}
        aria-valuenow={Math.min(total, SCALE_MAX)}
        aria-valuetext={`${total}: ${status.gloss}`}
        aria-label="CBAC score"
      >
        {cells.map((i) => (
          <span key={i} className={`gauge-cell${i <= total ? ' on' : ''}${i > CBAC_REFER_THRESHOLD ? ' high' : ''}`} />
        ))}
        <span className="gauge-marker" style={{ left: `${markerAt}%` }} aria-hidden="true" />
      </div>
      <div className="gauge-scale" aria-hidden="true">
        <span>0</span>
        <span style={{ left: `${markerAt}%` }}>{CBAC_REFER_THRESHOLD + 1}+</span>
        <span>{SCALE_MAX}+</span>
      </div>
      {/* "Refer" is already the red alert card above the gauge; only the reassuring state is spelled out here. */}
      {!refer && (
        <div className="gauge-status">
          {status.text}
          <span className="gloss">{status.gloss}</span>
        </div>
      )}
    </div>
  );
}

const WEIGHTS = [0.45, 0.7, 0.9, 1, 0.9, 0.7, 0.45];

/** Seven bars driven by the live microphone level (0–1) while she speaks; flat and quiet otherwise. */
export function Waveform({ level, active }: { level: number; active: boolean }) {
  return (
    <div className={`wave${active ? ' active' : ''}`} aria-hidden="true" data-testid="waveform">
      {WEIGHTS.map((w, i) => (
        <span key={i} style={{ transform: `scaleY(${active ? 0.2 + Math.min(1, level) * w * 0.8 : 0.12})` }} />
      ))}
    </div>
  );
}
