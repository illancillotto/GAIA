export type RegisteredMailOrigin = "" | "posta_online" | "atti_2023";

export type AttiMailFile = { evidence_id: string; document_id: string; name: string };

export type AttiMail = {
  origin: "atti_2023";
  attempt_id: string;
  document_id: string;
  act_number: string;
  tax_code: string | null;
  recipient_name: string | null;
  channel: string;
  tracking_code: string | null;
  sent_at: string | null;
  distinta: string | null;
  registered_mail_id: string | null;
  notification_state: string;
  notified_on: string | null;
  act_files: AttiMailFile[];
  card_files: AttiMailFile[];
};

export type AttiMailList = { items: AttiMail[]; total: number; page: number; page_size: number };

export type AttiMailSummary = { total: number; with_card: number; notified: number };
