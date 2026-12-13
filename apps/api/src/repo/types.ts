import type { AlertStatus, Beneficiary, DangerSign, Lang, NewbornCheck, Role, StoredCbacFields, CbacScore, VisitDay } from '@asha/shared';

export type { AlertStatus };

export interface UserRow {
  id: string;
  phone: string;
  name: string;
  role: Role;
  lang: Lang;
  anmPhone: string | null;
}

export interface BeneficiaryRow extends Beneficiary {
  ashaId: string;
}

export interface CbacRow {
  id: string;
  clientId: string;
  ashaId: string;
  beneficiaryId: string;
  lang: Lang;
  fields: StoredCbacFields;
  transcript: string;
  audioPath: string | null;
  score: CbacScore;
  clientScore: number;
  capturedAt: string;
  offline: boolean;
  /** India date the form was captured on (YYYY-MM-DD). */
  formDate: string;
}

export interface VisitRow {
  id: string;
  clientId: string;
  ashaId: string;
  beneficiaryId: string;
  visitDay: VisitDay;
  lang: Lang;
  transcript: string;
  note: string;
  audioPath: string | null;
  dangerSigns: { sign: DangerSign; sourceText: string; certainty: 'matched' | 'uncertain'; confirmed: boolean }[];
  mentionedChecks: NewbornCheck[];
  unmentionedChecks: NewbornCheck[];
  capturedAt: string;
  offline: boolean;
}

export interface AlertRow {
  id: string;
  clientId: string;
  ashaId: string;
  beneficiaryId: string;
  toPhone: string;
  dangerSigns: DangerSign[];
  audioPath: string | null;
  smsText: string;
  status: AlertStatus;
  attempts: number;
  providerId: string | null;
  lastError: string | null;
  createdAt?: string;
}

export interface AudioRow {
  path: string;
  userId: string;
  kind: 'cbac' | 'newborn';
  contentType: string;
  bytes: number;
  createdAt: string;
  deletedAt: string | null;
}

export type IdempotencyReservation =
  | { state: 'new' }
  | { state: 'replay'; statusCode: number; body: unknown }
  | { state: 'mismatch' }
  | { state: 'in_progress' };

export interface Repo {
  getUser(id: string): Promise<UserRow | null>;
  getBeneficiary(id: string): Promise<BeneficiaryRow | null>;
  listBeneficiaries(ashaId: string): Promise<BeneficiaryRow[]>;
  insertBeneficiary(row: BeneficiaryRow): Promise<void>;
  /** 3 closest by sound: transliterated Latin + pg_trgm similarity + Double Metaphone. */
  matchBeneficiaries(ashaId: string, q: string, limit: number): Promise<(Beneficiary & { score: number })[]>;
  insertCbac(row: CbacRow): Promise<void>;
  insertVisit(row: VisitRow): Promise<void>;
  insertAlert(row: AlertRow): Promise<void>;
  listAlertsForUser(userId: string): Promise<(AlertRow & { createdAt: string })[]>;
  updateAlert(id: string, patch: Partial<Pick<AlertRow, 'status' | 'attempts' | 'providerId' | 'lastError'>>): Promise<void>;
  getAlertByProviderId(providerId: string): Promise<AlertRow | null>;
  insertAudio(row: AudioRow): Promise<void>;
  listAudioOlderThan(cutoffIso: string, limit: number): Promise<AudioRow[]>;
  markAudioDeleted(paths: string[], atIso: string): Promise<void>;
  /** Latest CBAC form date per beneficiary of this ASHA. */
  lastCbacDates(ashaId: string): Promise<Map<string, string>>;
  visitsDone(ashaId: string): Promise<{ beneficiaryId: string; visitDay: VisitDay }[]>;

  reserveIdempotency(userId: string, key: string, route: string, requestHash: string): Promise<IdempotencyReservation>;
  completeIdempotency(userId: string, key: string, statusCode: number, body: unknown): Promise<void>;
  releaseIdempotency(userId: string, key: string): Promise<void>;
}
