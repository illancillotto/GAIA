import type { Debtor, DebtorAct, DebtorDetail, DebtorNotice, DebtorPage } from "@/types/ruolo-morosi";

export function debtorFixture(overrides: Partial<Debtor> = {}): Debtor {
  return { subject_id: "subject-1", display_name: "ROSSI MARIO", tax_code: "RSSMRA70A01H501A", deceased: true, years: [2018, 2020], notices: 3,
    residual: "1030.50", installment_residual: "30.50",
    situations: { senza_atto: { notices: 1, residual: "30.50" }, notifica_da_verificare: { notices: 2, residual: "1000.00" } }, ...overrides };
}

export function debtorPageFixture(overrides: Partial<DebtorPage> = {}): DebtorPage {
  return { items: [debtorFixture()], total: 26, page: 1, page_size: 25, notices: 40, residual: "5000.00", installment_residual: "30.50",
    situations: { senza_atto: { notices: 30, residual: "4000.00" }, notifica_da_verificare: { notices: 10, residual: "1000.00" } },
    unassigned: 2, unreadable: 1, synced_at: "2026-12-01T10:00:00Z", ...overrides };
}

export function debtorNoticeFixture(overrides: Partial<DebtorNotice> = {}): DebtorNotice {
  return { id: "notice-1", number: "020180000000011", role_code: "2018", role_label: "Ruolo ordinario", status: "Non pagato", due_on: "2020-03-31",
    charged: "100.00", residual: "100.00", installments: false, last_dispatch: "ORD", synced_at: null, excluded: null,
    situation: "notifica_da_verificare", document_ids: ["doc-1"], ...overrides };
}

export function debtorActFixture(overrides: Partial<DebtorAct> = {}): DebtorAct {
  return { id: "doc-1", document_number: "2023_0001", source_system: "atti_2023", notification_state: "da_verificare", notified_on: null,
    positions: [{ tax_year: 2018, reference: "020180000000011", recovery_state: "da_verificare" }],
    recipients: [{ name: "ROSSI MARIO", tax_code: "RSSMRA70A01H501A", role: "debitore" }, { name: "ROSSI ANNA", tax_code: null, role: "avente_causa" }],
    dispatches: 2, last_sent_at: "2023-11-03T12:00:00Z", pdf_count: 1, receipt_count: 1, ...overrides };
}

export function debtorDetailFixture(overrides: Partial<DebtorDetail> = {}): DebtorDetail {
  return { subject_id: "subject-1", display_name: "ROSSI MARIO", tax_code: "RSSMRA70A01H501A", deceased: true, residual: "1030.50", installment_residual: "30.50",
    notices: [debtorNoticeFixture(), debtorNoticeFixture({ id: "notice-2", number: "025250000000030", role_code: "2525", role_label: "Avviso accorpato", due_on: null,
      status: null, last_dispatch: null, charged: null, residual: "80.00", installments: true, excluded: "ruolo_speciale", situation: "senza_atto", document_ids: [] })],
    acts: [debtorActFixture()], ...overrides };
}
