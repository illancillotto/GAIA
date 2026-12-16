import { ElaborazioneNoticeCard } from "@/components/elaborazioni/module-chrome";
import { SISTER_REQUESTS_SUSPENDED } from "@/lib/sister-service";

export function SisterSuspendedNotice() {
  if (!SISTER_REQUESTS_SUSPENDED) return null;
  return (
    <ElaborazioneNoticeCard
      title="Servizio sospeso"
      description="Le visure automatiche sono ferme perché il portale SISTER ha cambiato il modo di accedere. Per ora non si possono inviare nuove richieste. Le visure già scaricate si possono consultare come sempre."
      tone="warning"
    />
  );
}

/** Riga breve accanto a un pulsante di richiesta spento. */
export function SisterSuspendedHint() {
  if (!SISTER_REQUESTS_SUSPENDED) return null;
  return (
    <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900">
      Servizio sospeso: per ora non si possono chiedere nuove visure.
    </p>
  );
}
