import type { SupabaseClient } from '@supabase/supabase-js';
import type { Beneficiary, VisitDay } from '@asha/shared';
import { nameKey } from '@asha/shared';
import type { AlertRow, AudioRow, BeneficiaryRow, CbacRow, IdempotencyReservation, Repo, UserRow, VisitRow } from './types';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;

function check<T>(r: { data: T; error: { message: string; code?: string } | null }): T {
  if (r.error) throw Object.assign(new Error(r.error.message), { code: r.error.code });
  return r.data;
}

const toBeneficiary = (r: Row): BeneficiaryRow => ({
  id: r.id, name: r.name, householdNo: r.household_no, sex: r.sex, dob: r.dob, ashaId: r.asha_id,
});

const toAlert = (r: Row): AlertRow & { createdAt: string } => ({
  id: r.id, clientId: r.client_id, ashaId: r.asha_id, beneficiaryId: r.beneficiary_id, toPhone: r.to_phone,
  dangerSigns: r.danger_signs, audioPath: r.audio_path, smsText: r.sms_text, status: r.status,
  attempts: r.attempts, providerId: r.provider_id, lastError: r.last_error, createdAt: r.created_at,
});

const toAudio = (r: Row): AudioRow => ({
  path: r.path, userId: r.user_id, kind: r.kind, contentType: r.content_type, bytes: r.bytes,
  createdAt: r.created_at, deletedAt: r.deleted_at,
});

/** Postgres via the service-role client. Tables and functions: supabase/migrations/0001_init.sql. */
export class SupabaseRepo implements Repo {
  constructor(private readonly db: SupabaseClient) {}

  async getUser(id: string): Promise<UserRow | null> {
    const users = check(await this.db.from('users').select('id, phone, name, role, lang, anm_id').eq('id', id).limit(1));
    const u = users?.[0];
    if (!u) return null;
    let anmPhone: string | null = null;
    if (u.anm_id) {
      const anm = check(await this.db.from('users').select('phone').eq('id', u.anm_id).limit(1));
      anmPhone = anm?.[0]?.phone ?? null;
    }
    return { id: u.id, phone: u.phone, name: u.name, role: u.role, lang: u.lang, anmPhone };
  }

  async getBeneficiary(id: string) {
    const rows = check(await this.db.from('beneficiaries').select('*').eq('id', id).limit(1));
    return rows?.[0] ? toBeneficiary(rows[0]) : null;
  }

  async listBeneficiaries(ashaId: string) {
    return (check(await this.db.from('beneficiaries').select('*').eq('asha_id', ashaId)) ?? []).map(toBeneficiary);
  }

  async insertBeneficiary(b: BeneficiaryRow) {
    check(await this.db.from('beneficiaries').insert({
      id: b.id, asha_id: b.ashaId, name: b.name, name_latin: nameKey(b.name), household_no: b.householdNo, sex: b.sex, dob: b.dob,
    }));
  }

  async matchBeneficiaries(ashaId: string, q: string, limit: number): Promise<(Beneficiary & { score: number })[]> {
    const rows = check(await this.db.rpc('match_beneficiaries', { p_asha: ashaId, p_q_latin: nameKey(q), p_limit: limit })) as Row[];
    return (rows ?? []).map((r) => ({ id: r.id, name: r.name, householdNo: r.household_no, sex: r.sex, dob: r.dob, score: Number(r.score) }));
  }

  async insertCbac(c: CbacRow) {
    check(await this.db.from('cbac_forms').insert({
      id: c.id, client_id: c.clientId, asha_id: c.ashaId, beneficiary_id: c.beneficiaryId, lang: c.lang, fields: c.fields,
      transcript: c.transcript, audio_path: c.audioPath, score: c.score.total, score_breakdown: c.score, refer: c.score.refer,
      client_score: c.clientScore, captured_at: c.capturedAt, form_date: c.formDate, offline: c.offline,
    }));
  }

  async insertVisit(v: VisitRow) {
    check(await this.db.from('newborn_visits').insert({
      id: v.id, client_id: v.clientId, asha_id: v.ashaId, beneficiary_id: v.beneficiaryId, visit_day: v.visitDay, lang: v.lang,
      transcript: v.transcript, note: v.note, audio_path: v.audioPath, danger_signs: v.dangerSigns,
      mentioned_checks: v.mentionedChecks, unmentioned_checks: v.unmentionedChecks, captured_at: v.capturedAt, offline: v.offline,
    }));
  }

  async insertAlert(a: AlertRow) {
    check(await this.db.from('alerts').insert({
      id: a.id, client_id: a.clientId, asha_id: a.ashaId, beneficiary_id: a.beneficiaryId, to_phone: a.toPhone,
      danger_signs: a.dangerSigns, audio_path: a.audioPath, sms_text: a.smsText, status: a.status, attempts: a.attempts,
      provider_id: a.providerId, last_error: a.lastError,
    }));
  }

  async listAlertsForUser(userId: string) {
    const user = await this.getUser(userId);
    const q = this.db.from('alerts').select('*').order('created_at', { ascending: false }).limit(50);
    const rows = check(await (user?.role === 'anm' ? q.eq('to_phone', user.phone) : q.eq('asha_id', userId)));
    return (rows ?? []).map(toAlert);
  }

  async updateAlert(id: string, p: Partial<AlertRow>) {
    const patch: Row = { updated_at: new Date().toISOString() };
    if (p.status !== undefined) patch.status = p.status;
    if (p.attempts !== undefined) patch.attempts = p.attempts;
    if (p.providerId !== undefined) patch.provider_id = p.providerId;
    if (p.lastError !== undefined) patch.last_error = p.lastError;
    check(await this.db.from('alerts').update(patch).eq('id', id));
  }

  async getAlertByProviderId(providerId: string) {
    const rows = check(await this.db.from('alerts').select('*').eq('provider_id', providerId).limit(1));
    return rows?.[0] ? toAlert(rows[0]) : null;
  }

  async insertAudio(a: AudioRow) {
    check(await this.db.from('audio_files').insert({ path: a.path, user_id: a.userId, kind: a.kind, content_type: a.contentType, bytes: a.bytes }));
  }

  async listAudioOlderThan(cutoffIso: string, limit: number) {
    const rows = check(await this.db.from('audio_files').select('*').is('deleted_at', null).lt('created_at', cutoffIso).limit(limit));
    return (rows ?? []).map(toAudio);
  }

  async markAudioDeleted(paths: string[], atIso: string) {
    if (paths.length) check(await this.db.from('audio_files').update({ deleted_at: atIso }).in('path', paths));
  }

  async lastCbacDates(ashaId: string) {
    const rows = check(await this.db.from('cbac_forms').select('beneficiary_id, form_date').eq('asha_id', ashaId).order('form_date', { ascending: false }));
    const m = new Map<string, string>();
    for (const r of rows ?? []) if (!m.has(r.beneficiary_id)) m.set(r.beneficiary_id, r.form_date);
    return m;
  }

  async visitsDone(ashaId: string) {
    const rows = check(await this.db.from('newborn_visits').select('beneficiary_id, visit_day').eq('asha_id', ashaId));
    return (rows ?? []).map((r) => ({ beneficiaryId: r.beneficiary_id as string, visitDay: r.visit_day as VisitDay }));
  }

  async reserveIdempotency(userId: string, key: string, route: string, requestHash: string): Promise<IdempotencyReservation> {
    const ins = await this.db.from('idempotency_keys').insert({ user_id: userId, key, route, request_hash: requestHash });
    if (!ins.error) return { state: 'new' };
    if (ins.error.code !== '23505') throw new Error(ins.error.message); // unique_violation = key already used
    const rows = check(await this.db.from('idempotency_keys').select('*').eq('user_id', userId).eq('key', key).limit(1));
    const r = rows?.[0];
    if (!r || r.route !== route || r.request_hash !== requestHash) return { state: 'mismatch' };
    if (r.status_code === null) {
      // Take over a reservation left by a request that died (60 s without a response).
      const stale = new Date(Date.now() - 60_000).toISOString();
      const taken = check(await this.db.from('idempotency_keys').update({ created_at: new Date().toISOString() })
        .eq('user_id', userId).eq('key', key).is('status_code', null).lt('created_at', stale).select('key'));
      return taken && taken.length > 0 ? { state: 'new' } : { state: 'in_progress' };
    }
    return { state: 'replay', statusCode: r.status_code, body: r.response_body };
  }

  async completeIdempotency(userId: string, key: string, statusCode: number, body: unknown) {
    check(await this.db.from('idempotency_keys').update({ status_code: statusCode, response_body: body }).eq('user_id', userId).eq('key', key));
  }

  async releaseIdempotency(userId: string, key: string) {
    check(await this.db.from('idempotency_keys').delete().eq('user_id', userId).eq('key', key));
  }
}
