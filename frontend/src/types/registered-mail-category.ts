import type { RuoloTributiRegisteredMailResponse, RuoloTributiRegisteredMailSummaryResponse } from "./ruolo";

export type RegisteredMailCategory = "riordino_fondiario";

export type RegisteredMailCategoryFilter = "" | "tributi" | RegisteredMailCategory;

export type CategorizedRegisteredMail = RuoloTributiRegisteredMailResponse & {
  category?: RegisteredMailCategory | null;
  category_reason?: string | null;
  category_updated_at?: string | null;
};

export type RegisteredMailSummary = RuoloTributiRegisteredMailSummaryResponse & { riordino: number };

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
