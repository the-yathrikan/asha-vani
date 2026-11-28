import { describe, expect, it } from 'vitest';
import { ExtractCbacRequestSchema, SubmitCbacRequestSchema, withEdits, emptyCbacFields, ApiErrorSchema, VisitDaySchema } from '../src';

describe('schemas', () => {
  it('defaults mode and trims transcripts', () => {
    expect(ExtractCbacRequestSchema.parse({ transcript: '  hi ', lang: 'mr' })).toEqual({ transcript: 'hi', lang: 'mr', mode: 'initial' });
    expect(ExtractCbacRequestSchema.safeParse({ transcript: '   ', lang: 'mr' }).success).toBe(false);
    expect(ExtractCbacRequestSchema.safeParse({ transcript: 'x', lang: 'ta' }).success).toBe(false);
  });
  it('validates a stored CBAC submission', () => {
    const ok = SubmitCbacRequestSchema.safeParse({
      beneficiaryId: '7c1d2c64-9a53-4d6e-9a59-6d6b7a5d4b01', lang: 'mr', fields: withEdits(emptyCbacFields()), transcript: '',
      audioPath: null, clientScore: 0, capturedAt: '2026-11-28T10:00:00+05:30', offline: true,
    });
    expect(ok.success).toBe(true);
    expect(ApiErrorSchema.parse({ code: 'X', message: 'm' })).toEqual({ code: 'X', message: 'm' });
    expect(VisitDaySchema.safeParse(5).success).toBe(false);
  });
});
