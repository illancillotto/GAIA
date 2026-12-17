export type Mailbox = {
  id: string;
  name: string;
  address: string;
  kind: "pec" | "email";
  messages: number;
  last_sync_at: string | null;
  can_delete: boolean;
};

export type MailboxState = "misura" | "da_confermare" | "attiva" | "pausa" | "bloccata";

export type AdminMailbox = Mailbox & {
  imap_host: string;
  username: string;
  state: MailboxState;
  measured_messages: number | null;
  measured_bytes: number | null;
  archived_bytes: number;
  backfill_done: boolean;
  last_error: string | null;
  skipped: { folder: string; reason: string; created_at: string }[];
  skipped_total: number;
  people: number;
};

export type Person = { id: number; name: string };
export type Grant = { user_id: number; can_delete: boolean };

export type Filters = {
  q: string;
  mailbox_id: string;
  direction: "" | "in" | "out";
  from_date: string;
  to_date: string;
  sender: string;
  recipient: string;
  subject: string;
  filename: string;
  with_attachments: boolean;
  receipts: boolean;
  trash: boolean;
};

export type MessageRow = {
  id: string;
  mailbox_id: string;
  direction: "in" | "out";
  kind: string;
  receipt_type: string | null;
  subject: string;
  sender: string;
  recipients: string;
  sent_at: string;
  attachment_count: number;
  preview: { text: string; hit: boolean }[];
  found_in: string | null;
  outcome: string | null;
  purge_after: string | null;
};

export type MessageList = { items: MessageRow[]; total: number; page: number; page_size: number };

export type Attachment = { position: number; filename: string; content_type: string; size: number };

export type MessageDetail = Omit<MessageRow, "attachment_count" | "preview" | "found_in" | "outcome"> & {
  folder_label: string;
  copies: string;
  body_text: string;
  readable: boolean;
  size: number;
  sha256: string;
  archived_at: string;
  deleted_at: string | null;
  delete_reason: string | null;
  attachments: Attachment[];
  receipts: { id: string; receipt_type: string | null; subject: string; sent_at: string }[];
  original_id: string | null;
  can_delete: boolean;
};

export type HistoryEvent = { action: string; actor_name: string; detail: Record<string, unknown>; created_at: string };
