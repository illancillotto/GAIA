import type { RuoloTributiRegisteredMailResponse, RuoloTributiRegisteredMailSummaryResponse } from "./ruolo";

export type RegisteredMailCategory = "riordino_fondiario";

/** Assigned by the archive import; operators cannot set or remove them. */
export type RegisteredMailArchiveCategory = "atti_2023" | "archivio_cartoline";

export type RegisteredMailCategoryFilter = "" | "tributi" | RegisteredMailCategory | RegisteredMailArchiveCategory;

export type CategorizedRegisteredMail = RuoloTributiRegisteredMailResponse & {
  category?: RegisteredMailCategory | RegisteredMailArchiveCategory | null;
  category_reason?: string | null;
  category_updated_at?: string | null;
};

export type RegisteredMailSummary = RuoloTributiRegisteredMailSummaryResponse & {
  riordino: number;
  atti_2023: number;
  archivio_cartoline: number;
};

export type RegisteredMailCategoryRequest = {
  mail_ids?: string[];
  shipment_ids?: string[];
  category: RegisteredMailCategory | null;
  reason: string;
};

export type RegisteredMailCategoryResponse = {
  updated: number;
  category: RegisteredMailCategory | null;
};
