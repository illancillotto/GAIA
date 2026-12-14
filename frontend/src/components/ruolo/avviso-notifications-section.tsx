"use client";

import { useEffect, useState } from "react";

import { AvvisoPaymentBadge } from "@/components/ruolo/avviso-payment-badge";
import { DocumentIcon } from "@/components/ui/icons";
import { getTributiAvviso } from "@/lib/ruolo-api";
import { formatRuoloAvvisoNotificationDate } from "@/lib/ruolo-avvisi-notifications";
import type {
  RuoloTributiAvvisoDetailResponse,
  RuoloTributiMailingDeliveryResponse,
  RuoloTributiRegisteredMailResponse,
} from "@/types/ruolo";

type LoadState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; detail: RuoloTributiAvvisoDetailResponse };

function formatEuro(value: number | null): string | null {
  if (value == null) return null;
  return new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" }).format(value);
}

function joinParts(parts: Array<string | null | undefined>): string | null {
  const values = parts.filter((part): part is string => Boolean(part && part.trim()));
  return values.length > 0 ? values.join(" ") : null;
}

function Field({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div className="rounded-2xl border border-[#edf1eb] bg-[#fbfcfa] px-4 py-3">
      <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-gray-400">{label}</p>
      <p className="mt-1 break-words text-sm text-gray-900">{value || "—"}</p>
    </div>
  );
}

function PecBlock({ delivery }: { delivery: RuoloTributiMailingDeliveryResponse | null }) {
  if (!delivery) {
    return <p className="text-sm text-gray-500">Nessuna PEC collegata all&apos;avviso.</p>;
  }
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <Field label="PEC destinatario" value={delivery.pec_recipient} />
      <Field label="Stato PEC" value={delivery.delivery_status} />
      <Field label="Avviso inCASS" value={delivery.source_notice_id} />
      <Field label="Ricevuta di accettazione" value={formatRuoloAvvisoNotificationDate(delivery.accepted_at)} />
      <Field label="Ricevuta di consegna" value={formatRuoloAvvisoNotificationDate(delivery.delivered_at)} />
      <Field
        label="Ricevute archiviate"
        value={joinParts([
          String(delivery.receipt_documents_count),
          delivery.receipt_groups.length > 0 ? `(${delivery.receipt_groups.join(", ")})` : null,
        ])}
      />
    </div>
  );
}

function RegisteredMailCard({ mail }: { mail: RuoloTributiRegisteredMailResponse }) {
  const city = joinParts([mail.recipient_zipcode, mail.recipient_city, mail.recipient_province ? `(${mail.recipient_province})` : null]);
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <Field label="Servizio" value={mail.service} />
      <Field label="Stato spedizione" value={mail.status_label} />
      <Field label="Data invio" value={formatRuoloAvvisoNotificationDate(mail.sent_at)} />
      <Field label="Codice tracciatura" value={mail.tracking_number} />
      <Field label="Destinatario" value={mail.recipient_name} />
      <Field label="Indirizzo" value={joinParts([mail.recipient_address, city ? `· ${city}` : null])} />
      <Field label="Spedizione" value={joinParts([mail.shipment_name, `#${mail.source_shipment_id}`])} />
      <Field label="Costo" value={formatEuro(mail.price_amount)} />
    </div>
  );
}

function RegisteredMailBlock({ mails }: { mails: RuoloTributiRegisteredMailResponse[] }) {
  if (mails.length === 0) {
    return <p className="text-sm text-gray-500">Nessuna raccomandata collegata all&apos;avviso.</p>;
  }
  return (
    <div className="space-y-4">
      {mails.map((mail) => (
        <RegisteredMailCard key={mail.id} mail={mail} />
      ))}
    </div>
  );
}

function SectionBody({ state }: { state: LoadState }) {
  if (state.status === "loading") {
    return <p className="text-sm text-gray-400">Caricamento PEC e raccomandate...</p>;
  }
  if (state.status === "error") {
    return <p className="text-sm text-gray-500">Dati di PEC e raccomandata non disponibili per questo utente.</p>;
  }
  const { detail } = state;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm font-semibold text-gray-900">Stato pagamento</p>
        <AvvisoPaymentBadge payment={detail} />
      </div>
      <div>
        <p className="mb-3 text-sm font-semibold text-gray-900">PEC</p>
        <PecBlock delivery={detail.mailing_delivery} />
      </div>
      <div>
        <p className="mb-3 text-sm font-semibold text-gray-900">Raccomandata</p>
        <RegisteredMailBlock mails={detail.registered_mails} />
      </div>
    </div>
  );
}

export function AvvisoNotificationsSection({ token, avvisoId }: { token: string | null; avvisoId: string }) {
  const [state, setState] = useState<LoadState>({ status: "loading" });

  useEffect(() => {
    if (!token) return;
    let active = true;
    getTributiAvviso(token, avvisoId)
      .then((detail) => active && setState({ status: "ready", detail }))
      .catch(() => active && setState({ status: "error" }));
    return () => {
      active = false;
    };
  }, [token, avvisoId]);

  return (
    <section className="rounded-[28px] border border-[#d8dfd3] bg-white shadow-panel">
      <div className="border-b border-[#edf1eb] bg-[linear-gradient(135deg,_rgba(29,78,53,0.06),_rgba(255,255,255,0.92))] px-6 py-5">
        <p className="inline-flex items-center gap-2 rounded-full bg-[#e8f2ec] px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#1D4E35]">
          <DocumentIcon className="h-3.5 w-3.5" />
          Notifica e pagamento
        </p>
        <p className="mt-3 text-lg font-semibold text-gray-900">PEC certificata e raccomandata.</p>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-gray-600">
          Ricevute PEC di accettazione e consegna e dati della spedizione della raccomandata, quando presenti.
        </p>
      </div>
      <div className="p-6">
        <SectionBody state={state} />
      </div>
    </section>
  );
}
