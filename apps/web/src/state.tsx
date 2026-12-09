import { createContext, useContext } from 'react';
import type { Beneficiary, ExtractCbacResponse, ExtractNewbornResponse, Lang, MeResponse, VisitDay } from '@asha/shared';

export type Screen =
  | { name: 'login' }
  | { name: 'home'; flash?: 'submitted' | 'savedOffline' }
  | { name: 'cbacSpeak'; beneficiary?: Beneficiary; autoStart: boolean }
  | { name: 'cbacConfirm'; beneficiary?: Beneficiary; ext: ExtractCbacResponse; transcript: string; audio: Blob | null; offline: boolean; tapOnly: boolean }
  | { name: 'newbornNote'; beneficiary: Beneficiary }
  | { name: 'newbornConfirm'; beneficiary: Beneficiary; visitDay: VisitDay; ext: ExtractNewbornResponse; transcript: string; audio: Blob | null; offline: boolean }
  | { name: 'alerts' };

export type Theme = 'light' | 'dark';

export interface AppCtx {
  lang: Lang;
  setLang(l: Lang): void;
  rate: number;
  setRate(r: number): void;
  theme: Theme;
  toggleTheme(): void;
  me: MeResponse | null;
  online: boolean;
  go(s: Screen): void;
  /** Beneficiaries known on the phone (from the cached due list) for offline name matching. */
  known: Beneficiary[];
}

export const Ctx = createContext<AppCtx>(null as unknown as AppCtx);
export const useApp = () => useContext(Ctx);
