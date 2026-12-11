import type { NotificationState, RecoveryState } from "./notice-register";

export type Situation = "affidato_step" | "notificato" | "notifica_da_verificare" | "senza_atto";
export type SituationAmounts = Partial<Record<Situation, { notices: number; residual: string }>>;

export type Debtor = {
  subject_id: string; display_name: string | null; tax_code: string | null; deceased: boolean;
  years: number[]; notices: number; residual: string; installment_residual: string; situations: SituationAmounts;
};
export type DebtorPage = {
  items: Debtor[]; total: number; page: number; page_size: number; notices: number; residual: string;
  installment_residual: string; situations: SituationAmounts; unassigned: number; unreadable: number; synced_at: string | null;
};
export type DebtorNotice = {
  id: string; number: string; role_code: string; role_label: string; status: string | null; due_on: string | null;
  charged: string | null; residual: string; installments: boolean; last_dispatch: string | null; synced_at: string | null;
  excluded: "ruolo_speciale" | "non_scaduto" | "credito" | null; situation: Situation; document_ids: string[];
};
export type DebtorAct = {
  id: string; document_number: string; source_system: string; notification_state: NotificationState; notified_on: string | null;
  positions: { tax_year: number; reference: string; recovery_state: RecoveryState }[];
  recipients: { name: string | null; tax_code: string | null; role: string | null }[];
  dispatches: number; last_sent_at: string | null; pdf_count: number; receipt_count: number;
};
export type DebtorDetail = {
  subject_id: string; display_name: string | null; tax_code: string | null; deceased: boolean;
  residual: string; installment_residual: string; notices: DebtorNotice[]; acts: DebtorAct[];
};
