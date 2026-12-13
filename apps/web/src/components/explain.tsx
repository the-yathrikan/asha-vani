import { LOW_FIELD_CONFIDENCE } from '@asha/shared';

/** Small outline button, top-right: shows or hides how each value was decided. */
export function ExplainToggle({ on, onToggle }: { on: boolean; onToggle(): void }) {
  return (
    <button type="button" className="explain-toggle" aria-pressed={on} onClick={onToggle} data-testid="explain-toggle">
      Explain
    </button>
  );
}

/** heard / confidence / rule under one field; confidence under 0.75 is amber (the app re-asks those). */
export function ExplainLines({ heard, confidence, rule, testId }: { heard: string | null; confidence: number | null; rule: string; testId?: string }) {
  const low = confidence !== null && confidence < LOW_FIELD_CONFIDENCE;
  return (
    <div className="explain" data-testid={testId}>
      <div>heard: {heard ? `“${heard}”` : '—'}</div>
      <div>
        confidence: <span className={low ? 'explain-low' : undefined} data-low={low || undefined}>{confidence === null ? '—' : confidence.toFixed(2)}</span>
      </div>
      <div>rule: {rule}</div>
    </div>
  );
}
