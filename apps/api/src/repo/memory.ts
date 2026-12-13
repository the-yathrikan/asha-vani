import { rankNameMatches } from '@asha/shared';
import type { AlertRow, AudioRow, BeneficiaryRow, CbacRow, IdempotencyReservation, Repo, UserRow, VisitRow } from './types';

interface IdemRow {
  route: string;
  requestHash: string;
  statusCode: number | null;
  body: unknown;
  createdAt: number;
}

/** A reservation with no response after this long belongs to a request that died; a retry may take it over. */
export const IDEMPOTENCY_STALE_MS = 60_000;

/** In-process store with the same constraints as the SQL schema (unique client ids, unique idempotency keys). */
export class MemoryRepo implements Repo {
  readonly users = new Map<string, UserRow>();
  readonly beneficiaries = new Map<string, BeneficiaryRow>();
  readonly cbac: CbacRow[] = [];
  readonly visits: VisitRow[] = [];
  readonly alerts: AlertRow[] = [];
  readonly audio = new Map<string, AudioRow>();
  readonly idem = new Map<string, IdemRow>();

  async getUser(id: string) {
    return this.users.get(id) ?? null;
  }
  async getBeneficiary(id: string) {
    return this.beneficiaries.get(id) ?? null;
  }
  async listBeneficiaries(ashaId: string) {
    return [...this.beneficiaries.values()].filter((b) => b.ashaId === ashaId);
  }
  async insertBeneficiary(row: BeneficiaryRow) {
    if (this.beneficiaries.has(row.id)) throw new Error('duplicate key value violates unique constraint "beneficiaries_pkey"');
    this.beneficiaries.set(row.id, row);
  }
  async matchBeneficiaries(ashaId: string, q: string, limit: number) {
    const mine = await this.listBeneficiaries(ashaId);
    return rankNameMatches(q, mine, limit).map(({ ashaId: _a, ...b }) => b);
  }
  async insertCbac(row: CbacRow) {
    if (this.cbac.some((c) => c.clientId === row.clientId)) throw new Error('duplicate key value violates unique constraint "cbac_forms_client_id_key"');
    this.cbac.push(row);
  }
  async insertVisit(row: VisitRow) {
    if (this.visits.some((c) => c.clientId === row.clientId)) throw new Error('duplicate key value violates unique constraint "newborn_visits_client_id_key"');
    this.visits.push(row);
  }
  async insertAlert(row: AlertRow) {
    this.alerts.push({ ...row, createdAt: row.createdAt ?? new Date().toISOString() });
  }
  async listAlertsForUser(userId: string) {
    const user = this.users.get(userId);
    const rows = user?.role === 'anm'
      ? this.alerts.filter((a) => a.toPhone === user.phone)
      : this.alerts.filter((a) => a.ashaId === userId);
    return [...rows]
      .reverse()
      .map((a) => ({ ...a, createdAt: a.createdAt ?? new Date().toISOString() }));
  }
  async updateAlert(id: string, patch: Partial<AlertRow>) {
    const a = this.alerts.find((x) => x.id === id);
    if (a) Object.assign(a, patch);
  }
  async getAlertByProviderId(providerId: string) {
    return this.alerts.find((a) => a.providerId === providerId) ?? null;
  }
  async insertAudio(row: AudioRow) {
    this.audio.set(row.path, row);
  }
  async listAudioOlderThan(cutoffIso: string, limit: number) {
    return [...this.audio.values()].filter((a) => !a.deletedAt && a.createdAt < cutoffIso).slice(0, limit);
  }
  async markAudioDeleted(paths: string[], atIso: string) {
    for (const p of paths) {
      const a = this.audio.get(p);
      if (a) a.deletedAt = atIso;
    }
  }
  async lastCbacDates(ashaId: string) {
    const m = new Map<string, string>();
    for (const c of this.cbac) {
      if (c.ashaId !== ashaId) continue;
      const prev = m.get(c.beneficiaryId);
      if (!prev || c.formDate > prev) m.set(c.beneficiaryId, c.formDate);
    }
    return m;
  }
  async visitsDone(ashaId: string) {
    return this.visits.filter((v) => v.ashaId === ashaId).map((v) => ({ beneficiaryId: v.beneficiaryId, visitDay: v.visitDay }));
  }
  async reserveIdempotency(userId: string, key: string, route: string, requestHash: string): Promise<IdempotencyReservation> {
    const id = `${userId}:${key}`;
    const row = this.idem.get(id);
    if (!row) {
      this.idem.set(id, { route, requestHash, statusCode: null, body: null, createdAt: Date.now() });
      return { state: 'new' };
    }
    if (row.route !== route || row.requestHash !== requestHash) return { state: 'mismatch' };
    if (row.statusCode === null) {
      if (Date.now() - row.createdAt < IDEMPOTENCY_STALE_MS) return { state: 'in_progress' };
      row.createdAt = Date.now();
      return { state: 'new' };
    }
    return { state: 'replay', statusCode: row.statusCode, body: row.body };
  }
  async completeIdempotency(userId: string, key: string, statusCode: number, body: unknown) {
    const row = this.idem.get(`${userId}:${key}`);
    if (row) Object.assign(row, { statusCode, body });
  }
  async releaseIdempotency(userId: string, key: string) {
    this.idem.delete(`${userId}:${key}`);
  }
}
