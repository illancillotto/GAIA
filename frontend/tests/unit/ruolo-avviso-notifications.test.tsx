import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { AvvisoNotificationsSection } from "@/components/ruolo/avviso-notifications-section";
import { AvvisoPaymentBadge, AvvisoTotalCell } from "@/components/ruolo/avviso-payment-badge";
import type { RuoloTributiAvvisoDetailResponse, RuoloTributiRegisteredMailResponse } from "@/types/ruolo";

const getTributiAvviso = vi.fn();

vi.mock("@/lib/ruolo-api", () => ({
  getTributiAvviso: (...args: unknown[]) => getTributiAvviso(...args),
}));

function buildMail(overrides: Partial<RuoloTributiRegisteredMailResponse> = {}): RuoloTributiRegisteredMailResponse {
  return {
    id: "mail-1",
    import_job_id: null,
    avviso_id: "avviso-1",
    avviso_ids: ["avviso-1"],
    subject_id: null,
    source_system: "posta_online",
    source_shipment_id: "SHP-77",
    recipient_index: 0,
    shipment_name: "Solleciti 2025",
    service: "Raccomandata A/R",
    status_label: "Consegnata",
    sent_at: "2026-10-30T09:15:00Z",
    recipient_name: "ROSSI MARIO",
    recipient_address: "VIA ROMA 1",
    recipient_city: "ORISTANO",
    recipient_province: "OR",
    recipient_zipcode: "09170",
    tracking_number: "RR123456789IT",
    price_amount: 6.35,
    annualita_json: null,
    match_status: "matched",
    match_score: null,
    match_reason: null,
    anomaly_key: null,
    recovery_status: "pending",
    recovered_payment_id: null,
    raw_payload_json: null,
    created_at: "2026-10-30T09:15:00Z",
    updated_at: "2026-10-30T09:15:00Z",
    ...overrides,
  };
}

function buildDetail(overrides: Partial<RuoloTributiAvvisoDetailResponse> = {}): RuoloTributiAvvisoDetailResponse {
  return {
    id: "avviso-1",
    payment_status: "partial",
    paid_amount: 50,
    saldo_amount: 134.81,
    last_payment_at: null,
    mailing_delivery: {
      source_notice_id: "020217801062586",
      pec_recipient: "protocollo@pec.abbanoa.it",
      delivery_status: "Nessuna ricevuta rilevata",
      delivered_at: "2026-05-07T10:07:00Z",
      accepted_at: "2026-05-07T10:05:00Z",
      receipt_groups: ["ACCETTAZIONE", "CONSEGNA"],
      receipt_documents_count: 2,
    },
    registered_mails: [buildMail()],
    ...overrides,
  } as RuoloTributiAvvisoDetailResponse;
}

describe("AvvisoNotificationsSection", () => {
  beforeEach(() => {
    getTributiAvviso.mockReset();
  });

  test("shows PEC receipts, registered mail shipment and payment status", async () => {
    getTributiAvviso.mockResolvedValue(buildDetail());
    render(<AvvisoNotificationsSection token="token" avvisoId="avviso-1" />);

    expect(screen.getByText("Caricamento PEC e raccomandate...")).toBeInTheDocument();
    expect(await screen.findByText("protocollo@pec.abbanoa.it")).toBeInTheDocument();
    expect(getTributiAvviso).toHaveBeenCalledWith("token", "avviso-1");
    expect(screen.getByText("020217801062586")).toBeInTheDocument();
    expect(screen.getByText("2 (ACCETTAZIONE, CONSEGNA)")).toBeInTheDocument();
    expect(screen.getByText("Raccomandata A/R")).toBeInTheDocument();
    expect(screen.getByText("RR123456789IT")).toBeInTheDocument();
    expect(screen.getByText("VIA ROMA 1 · 09170 ORISTANO (OR)")).toBeInTheDocument();
    expect(screen.getByText("Solleciti 2025 #SHP-77")).toBeInTheDocument();
    expect(screen.getByText("6,35 €")).toBeInTheDocument();
    expect(screen.getByText("Pagato in parte")).toBeInTheDocument();
    expect(screen.getByText("Residuo 134,81 €")).toBeInTheDocument();
  });

  test("states when PEC and registered mail are missing", async () => {
    getTributiAvviso.mockResolvedValue(
      buildDetail({
        payment_status: "paid",
        saldo_amount: 0,
        mailing_delivery: {
          source_notice_id: null,
          pec_recipient: null,
          delivery_status: null,
          delivered_at: null,
          accepted_at: null,
          receipt_groups: [],
          receipt_documents_count: 0,
        },
        registered_mails: [],
      }),
    );
    const { rerender } = render(<AvvisoNotificationsSection token="token" avvisoId="avviso-1" />);
    expect(await screen.findByText("Nessuna raccomandata collegata all'avviso.")).toBeInTheDocument();
    expect(screen.getByText("Pagato")).toBeInTheDocument();
    expect(screen.queryByText(/Residuo/)).not.toBeInTheDocument();
    expect(screen.getByText("0")).toBeInTheDocument();

    getTributiAvviso.mockResolvedValue(
      buildDetail({
        mailing_delivery: null,
        registered_mails: [
          buildMail({
            shipment_name: null,
            recipient_address: null,
            recipient_city: null,
            recipient_province: null,
            recipient_zipcode: null,
            price_amount: null,
          }),
        ],
      }),
    );
    rerender(<AvvisoNotificationsSection token="token" avvisoId="avviso-2" />);
    expect(await screen.findByText("Nessuna PEC collegata all'avviso.")).toBeInTheDocument();
    expect(screen.getByText("#SHP-77")).toBeInTheDocument();
  });

  test("reports missing access and waits for the token", async () => {
    getTributiAvviso.mockRejectedValue(new Error("403 Forbidden"));
    const { rerender, unmount } = render(<AvvisoNotificationsSection token={null} avvisoId="avviso-1" />);
    expect(getTributiAvviso).not.toHaveBeenCalled();

    rerender(<AvvisoNotificationsSection token="token" avvisoId="avviso-1" />);
    expect(
      await screen.findByText("Dati di PEC e raccomandata non disponibili per questo utente."),
    ).toBeInTheDocument();

    getTributiAvviso.mockResolvedValue(buildDetail());
    rerender(<AvvisoNotificationsSection token="token" avvisoId="avviso-3" />);
    unmount();
    await waitFor(() => expect(getTributiAvviso).toHaveBeenCalledTimes(2));
  });
});

describe("AvvisoPaymentBadge", () => {
  test("renders nothing without payment data and falls back for unknown states", () => {
    const { container, rerender } = render(<AvvisoPaymentBadge payment={null} />);
    expect(container).toBeEmptyDOMElement();

    rerender(
      <AvvisoPaymentBadge
        payment={{ payment_status: "unknown" as never, paid_amount: 0, saldo_amount: null, last_payment_at: null }}
      />,
    );
    expect(screen.getByText("Da verificare")).toBeInTheDocument();

    rerender(
      <AvvisoPaymentBadge payment={{ payment_status: "unpaid", paid_amount: 0, saldo_amount: null, last_payment_at: null }} />,
    );
    expect(screen.getByText("Non pagato")).toBeInTheDocument();
    expect(screen.queryByText(/Residuo/)).not.toBeInTheDocument();
  });
});

describe("AvvisoTotalCell", () => {
  test("shows the total with the payment badge and a dash without amount", () => {
    const { rerender } = render(
      <AvvisoTotalCell amount={184.81} payment={{ payment_status: "paid", paid_amount: 184.81, saldo_amount: 0, last_payment_at: null }} />,
    );
    expect(screen.getByText("Totale €")).toBeInTheDocument();
    expect(screen.getByText("184,81 €")).toBeInTheDocument();
    expect(screen.getByText("Pagato")).toBeInTheDocument();

    rerender(<AvvisoTotalCell amount={null} payment={undefined} />);
    expect(screen.getByText("—")).toBeInTheDocument();
    expect(screen.queryByText("Pagato")).not.toBeInTheDocument();
  });
});
