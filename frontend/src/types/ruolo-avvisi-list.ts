import type { RuoloTributiPaymentStatus } from "./ruolo";

export type RuoloAvvisoDigitalDeliverySummary = {
  source_notice_id: string | null;
  pec_recipient: string | null;
  delivery_status: string | null;
  delivered_at: string | null;
  accepted_at: string | null;
  receipt_documents_count: number;
};

export type RuoloAvvisoRegisteredMailSummary = {
  source_shipment_id: string | null;
  service: string | null;
  status_label: string | null;
  sent_at: string | null;
  tracking_number: string | null;
};

export type RuoloAvvisoPaymentSummary = {
  payment_status: RuoloTributiPaymentStatus;
  paid_amount: number;
  saldo_amount: number | null;
  last_payment_at: string | null;
};

export type RuoloAvvisoListItemResponse = {
  id: string;
  codice_cnc: string;
  anno_tributario: number;
  subject_id: string | null;
  codice_fiscale_raw: string | null;
  nominativo_raw: string | null;
  codice_utenza: string | null;
  importo_totale_0648: number | null;
  importo_totale_0985: number | null;
  importo_totale_0668: number | null;
  importo_totale_euro: number | null;
  display_name: string | null;
  is_linked: boolean;
  digital_delivery: RuoloAvvisoDigitalDeliverySummary | null;
  registered_mail: RuoloAvvisoRegisteredMailSummary | null;
  payment?: RuoloAvvisoPaymentSummary | null;
  created_at: string;
  updated_at: string;
};
