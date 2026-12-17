/** Amounts and surfaces arrive as decimal text and are never recomputed in the browser. */
export type RunSummary = { id: string; version: number; status: string; amount: string; allocated: string };

export type ScarichiYear = {
  year: number; closed: boolean; amount: string | null; amount_source: string | null; act_reference: string | null;
  /** notice_text goes to the Comuni; the other two to the other public bodies and to private payers. */
  notice_text: string | null; notice_text_ente: string | null; notice_text_privato: string | null; payment_text: string | null; notices_cleared: boolean; clearance_note: string | null;
  areas: number; unverified: number; surface: string; payers: number; held: number; runs: RunSummary[]; approved_run_id: string | null;
  /** "private": allocated over everyone, charged to private payers only. */
  scope: "all" | "private"; unclassified: number;
};

export type ScarichiIndex = { kind: "category" | "basin"; code: string; value: string; source: string | null; verified: boolean };

export type ScarichiPayer = {
  tax_code: string; name: string; subject_id: string | null; pec: string | null; address: string | null; city: string | null; cap: string | null; province: string | null;
  second_name?: string | null; second_address?: string | null; second_city?: string | null; second_cap?: string | null; second_province?: string | null;
  hold_reason: string | null; requested_amount: string | null; requested_reference: string | null; category: PayerCategory | null; private: boolean | null;
};

/** Decided by an operator: it chooses the notice text and, in private-only years, who pays. */
export type PayerCategory = "comune" | "ente" | "privato";

export type ImportSummary = { id: string; filename: string; sha256: string; status: string; created_at: string };

export type ScarichiYearDetail = ScarichiYear & { indexes: ScarichiIndex[]; payer_rows: ScarichiPayer[]; imports: ImportSummary[] };

export type ImportPreview = ImportSummary & {
  year: number; sheet: string; areas: number; payers: number; surface: string; suggested_amount: string | null;
  anomalies: { severity: string; code: string; message: string; row: number | null }[];
};

export type ScarichiArea = {
  id: string; tax_code: string; category: string; basin: string; name: string; surface: string; municipality: string | null;
  provenance: string; source_year: number | null; source_row: number | null; verified: boolean; excluded_reason: string | null;
};

export type RunPayer = { tax_code: string; name: string; surface: string; weighted: string; amount: string; category?: PayerCategory | null };

export type ScarichiRun = RunSummary & {
  year: number; residual: string; coefficient: string; rules_version: string; payers: RunPayer[];
  anomalies: { code: string; message: string }[];
  reconciliation: { expected_total: string; compared: number; differences: { tax_code: string; expected: string; amount: string }[] } | null;
};

export type SimulatedPayer = RunPayer & { private: boolean | null };

export type Simulation = {
  year: number; scope: "all" | "private"; amount: string; weighted_total: string; allocated: string; residual: string; coefficient: string;
  charged: string; unclassified: number; payers: SimulatedPayer[];
};

export type ComparisonRow = { tax_code: string; name: string; amount: string; previous: string; difference: string; variation: string | null; flagged: boolean };

export type MatrixCell = {
  amount: string | null; hold_reason: string | null; requested_amount: string | null; requested_reference: string | null;
  notice: { id: string; status: string; outdated: boolean } | null;
};

export type MatrixRow = { tax_code: string; name: string; subject_id: string | null; total: string; years: Record<string, MatrixCell> };

export type Matrix = { years: number[]; items: MatrixRow[] };

export type RequestedStatus = "rejected" | "conflict" | "valid" | "equal";

export type RequestedPreview = {
  sha256: string; total: string; counts: Record<RequestedStatus, number>;
  rows: { row: number; tax_code: string | null; year: number | null; amount: string | null; reference: string | null; name: string | null; status: RequestedStatus; message: string | null }[];
};

export type AttachmentKind = "detail" | "map" | "other";

export type ScarichiAttachment = {
  id: string; year: number; tax_code: string | null; kind: AttachmentKind; filename: string; source_archive: string | null; sha256: string;
  size: number; pages: number; match_method: "tax_code" | "filename" | "manual" | string | null; match_note: string | null;
  superseded_by: string | null; created_at: string;
};

export type UploadOutcome = { filename: string; error: string | null; id?: string; tax_code?: string | null; kind?: AttachmentKind };

export type PecStatus = "unlinked" | "same" | "different" | "only_excel" | "only_utenze" | "missing";

export type ScarichiRecipient = {
  tax_code: string; name: string; subject_id: string | null; pec: string | null; utenze_pec: string | null; utenze_email: string | null;
  pec_status: PecStatus; address: string | null; city: string | null; cap: string | null; province: string | null; postal_ready: boolean;
  /** Province of the address town from the comuni table, when missing and unambiguous. */
  suggested_province: string | null;
  attachments: Record<AttachmentKind, number>; hold_reason: string | null;
  /** Active additional PECs of the taxpayer, valid for every year. */
  extra_pecs: ExtraPec[];
  category?: PayerCategory | null;
  /** Who receives the notices instead of the taxpayer, if anyone. */
  holder?: ScarichiHolder | null;
  /** The recipient box written by the office, printed instead of the card data. */
  recipient_box?: RecipientBox | null;
};

/** The lines the office writes for the «Destinatario avviso» box of a taxpayer's notices. */
export type RecipientBox = {
  id: string; tax_code: string; text: string; reason: string; state: "active" | "revoked";
  actor_id: number; created_at: string; revoked_by: number | null; revoked_at: string | null; revoke_reason: string | null;
};

export type HolderRole = "heir" | "coobligor" | "new_holder";

/** An heir, coobligor or new holder from Utenze: the drafts of the taxpayer are addressed to them. */
export type ScarichiHolder = {
  id: string; tax_code: string; subject_id: string; role: HolderRole; reason: string; state: "active" | "revoked";
  actor_id: number; created_at: string; revoked_by: number | null; revoked_at: string | null; revoke_reason: string | null;
  name: string; recipient_tax_code: string; pec: string | null; email: string | null; address: string;
  postal_problems: string[]; reachable: boolean;
};

/** An additional PEC (e.g. a liquidator): it receives the same notice PEC as additional evidence. */
export type ExtraPec = {
  id: string; tax_code: string; address: string; label: string; reference: string; reason: string; state: "active" | "revoked";
  actor_id: number; created_at: string; revoked_by: number | null; revoked_at: string | null; revoke_reason: string | null;
};
/** A PEC in the lists: «unverified» when its state comes from a receipt whose signature is not checked. */
export type SentMessage = { id: string; state: string; unverified?: boolean; recipient?: string | null; sent_at?: string | null };
/** An active additional PEC of a notice and its latest message, if any. */
export type ExtraDispatch = { id: string; address: string; label: string; message: SentMessage | null };

export type SubjectPlan = {
  tax_code: string; name: string; action: "link" | "create_company" | "create_person" | "manual";
  surname?: string; first_name?: string; note?: string; subject_id?: string;
};

export type DeliveryMessage = {
  id: string; channel: "pec" | "email"; state: string; recipient: string | null;
  /** The state told by the receipts, even when their signature is not checked. */
  outcome: string;
  last_event: { kind: string; at: string } | null; last_receipt: { kind: string; at: string } | null;
};

export type NoticeDelivery = {
  notification_state: string | null;
  pec: { recipient: string | null; blocker: string | null };
  channels: {
    pec: DeliveryMessage[]; email: DeliveryMessage[];
    poste: { id: string; lot_id: string; status: string; tracking_number: string | null }[];
  };
};

/** The common PEC text, with placeholders; `saved` is false while it is only proposed. */
export type PecMessage = { subject: string; body: string; saved: boolean };
/** Where the sending of one final notice stands. */
export type DispatchRow = {
  notice_id: string; message: SentMessage | null; poste: string | null; blocker: string | null;
  poste_sent_at?: string | null; poste_tracking?: string | null;
  /** Additional PECs: they never change the state of the notice, which follows its main PEC. */
  extras?: ExtraDispatch[];
  /** The main PEC came back and the taxpayer now has another address: a new one can be written. */
  rewritable?: boolean;
};
export type DispatchOverview = { message_saved: boolean; items: DispatchRow[] };

/** One draft proposed for the selected years: only the years the payer owes. */
export type NoticePlanItem = {
  tax_code: string; name: string; category: PayerCategory | null; years: number[]; total: string;
  state: "new" | "existing" | "conflict"; reason: string | null;
};
export type NoticePlan = {
  years: number[]; layout: NoticeLayout; items: NoticePlanItem[]; skipped: { tax_code: string; name: string; reason: string }[];
};
export type NoticeLayout = "separate" | "cumulative" | "attachments";

/** One point an operator should look at before confirming or sending the notice. */
export type NoticeCheck = { code: string; level: "high" | "medium" | "info"; label: string; message: string };
export type NoticeReview = {
  category: PayerCategory | null; subject_id: string | null; pec: string | null; utenze_pec: string | null; utenze_email: string | null;
  address: string | null; checks: NoticeCheck[];
  /** Utenze PEC of the holder of a notice addressed to one. */
  recipient_pec?: string | null;
};

export type ScarichiNotice = {
  id: string; notice_number: string | null; register_document_id: string | null; tax_code: string; name: string; total: string; status: string;
  sha256: string; protocol_reference: string | null; cancel_reason: string | null; positions: { year: number; amount: string }[];
  attachments?: ScarichiAttachment[];
  /** Only in the list of the notices. */
  review?: NoticeReview;
  /** The holder printed on the notice instead of the taxpayer, if any. */
  recipient_name?: string | null; recipient_tax_code?: string | null; recipient_role?: HolderRole | null; qualification?: string | null;
  /** A recipient copy of a final original («Modifica destinatario»): same number, own recipient. */
  copy_of_id?: string | null;
  /** The original replaced by its copies: it no longer leaves on any channel. */
  replaced_at?: string | null;
  copies?: ScarichiNoticeCopy[];
};

export type ScarichiNoticeCopy = { id: string; recipient_name: string; recipient_tax_code: string; recipient_role: HolderRole; status: string };
/** The final original as «Modifica destinatario» shows it. */
export type ScarichiCopySource = {
  notice_id: string; number: string; name: string; tax_code: string; category: string | null; replaced_at: string | null;
  copies: ScarichiNoticeCopy[];
};

export type AuditRow = { id: number; action: string; entity: string; before: unknown; after: unknown; reason: string | null; actor_id: number; created_at: string };

/** A PEC account the approver may use for Scarichi messages. */
export type PecAccount = { id: string; name: string; sender: string; display_name: string; paused: boolean; max_bytes: number };
export type PecPreviewFile = { id: string | null; filename: string; sha256: string; size: number; pages: number; mime_type: string };
export type PecPackage = {
  filename: string; size: number; sha256: string;
  entries: { position: number; id: string | null; filename: string; sha256: string; size: number; mime_type: string }[];
};
/** The PEC of a notice as it would leave: the notice PDF and one ZIP with its other files. */
export type PecPreview = {
  notice: { id: string; status: string; notice_number: string | null; tax_code: string; name: string; frozen: boolean };
  account: PecAccount; official_recipient: string | null; official_recipient_issue: string | null;
  template: { id: string; version: number } | null; subject: string; body: string; packaging: string;
  primary: PecPreviewFile; files: PecPreviewFile[]; package: PecPackage | null;
  sizes: { sources: number; mime: number | null; max_bytes: number }; blocks: string[]; preview_fingerprint: string;
};
export type PecTestOptions = { enabled: boolean; reason: string | null; recipients: string[]; free_recipient?: boolean; accounts: PecAccount[] };
export type PecTestReceipt = { id: string; kind: string; created_at: string; occurred_at: string | null; reason: string | null };
/** A real test PEC, never a notification: its state comes from the worker and the receipts. */
export type PecTest = {
  id: string; notice_id: string; created_at: string; actor: string; account_id: string; recipient: string; notice_status: string;
  state: string; state_label: string; error_code: string | null; subject: string; package_sha256: string | null; mime_size: number;
  snapshot_fingerprint: string; receipts?: PecTestReceipt[];
};
