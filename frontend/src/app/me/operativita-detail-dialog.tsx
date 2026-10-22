import { MetricCard } from "@/components/ui/metric-card";
import type {
  MeOperazioniActivity,
  MeOperazioniCase,
  MeOperazioniReport,
  MeVehicleUsageSession,
} from "@/types/api";

export type OperativitaDetailState =
  | { kind: "activity"; item: MeOperazioniActivity }
  | { kind: "report"; item: MeOperazioniReport }
  | { kind: "case"; item: MeOperazioniCase }
  | { kind: "vehicle"; item: MeVehicleUsageSession };

export function formatDateTimeLabel(value: string | null): string {
  if (!value) return "n/d";
  return new Intl.DateTimeFormat("it-IT", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function ActivityDetail({ item }: { item: MeOperazioniActivity }) {
  return (
    <div className="mt-6 space-y-6">
      <div className="grid gap-3 md:grid-cols-4">
        <MetricCard label="Stato" value={item.status} sub="Workflow attività" />
        <MetricCard label="Durata" value={`${item.duration_minutes ?? 0} min`} sub="Tempo registrato" variant="success" />
        <MetricCard label="Inizio" value={formatDateTimeLabel(item.started_at)} sub="Timestamp" />
        <MetricCard label="Fine" value={formatDateTimeLabel(item.ended_at)} sub="Chiusura" />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-gray-100 bg-gray-50/80 p-4">
          <h4 className="text-sm font-semibold text-gray-900">Contesto attività</h4>
          <div className="mt-3 space-y-2 text-sm text-gray-600">
            <p>Categoria: <span className="font-semibold text-gray-900">{item.activity_category || "n/d"}</span></p>
            <p>Mezzo: <span className="font-semibold text-gray-900">{item.vehicle_name || "nessuno"}</span></p>
            <p>Targa: <span className="font-semibold text-gray-900">{item.vehicle_plate_number || "n/d"}</span></p>
            <p>Inviata il: <span className="font-semibold text-gray-900">{formatDateTimeLabel(item.submitted_at)}</span></p>
          </div>
        </section>
        <section className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
          <h4 className="text-sm font-semibold text-gray-900">Revisione</h4>
          <div className="mt-3 space-y-2 text-sm text-gray-600">
            <p>Esito: <span className="font-semibold text-gray-900">{item.review_outcome || "non disponibile"}</span></p>
            <p>Nota revisione:</p>
            <p className="rounded-xl bg-gray-50 px-3 py-2 text-xs text-gray-600">{item.review_note || "Nessuna nota di revisione."}</p>
          </div>
        </section>
      </div>
      <section className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
        <h4 className="text-sm font-semibold text-gray-900">Nota operatore</h4>
        <p className="mt-3 rounded-xl bg-gray-50 px-3 py-3 text-sm text-gray-600">
          {item.text_note || "Nessuna nota testuale registrata."}
        </p>
      </section>
    </div>
  );
}

function ReportDetail({ item }: { item: MeOperazioniReport }) {
  return (
    <div className="mt-6 space-y-6">
      <div className="grid gap-3 md:grid-cols-4">
        <MetricCard label="Numero" value={item.report_number} sub="Riferimento" />
        <MetricCard label="Stato" value={item.status} sub="Workflow segnalazione" variant="warning" />
        <MetricCard label="Creata" value={formatDateTimeLabel(item.created_at)} sub="Inserimento" />
        <MetricCard label="Aggiornata" value={formatDateTimeLabel(item.updated_at)} sub="Ultimo update" />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-gray-100 bg-gray-50/80 p-4">
          <h4 className="text-sm font-semibold text-gray-900">Classificazione</h4>
          <div className="mt-3 space-y-2 text-sm text-gray-600">
            <p>Categoria: <span className="font-semibold text-gray-900">{item.category_name || "n/d"}</span></p>
            <p>Severità: <span className="font-semibold text-gray-900">{item.severity_name || "n/d"}</span></p>
            <p>Mezzo: <span className="font-semibold text-gray-900">{item.vehicle_name || "non associato"}</span></p>
            <p>Targa: <span className="font-semibold text-gray-900">{item.vehicle_plate_number || "n/d"}</span></p>
          </div>
        </section>
        <section className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
          <h4 className="text-sm font-semibold text-gray-900">Descrizione</h4>
          <p className="mt-3 rounded-xl bg-gray-50 px-3 py-3 text-sm text-gray-600">
            {item.description || "Nessuna descrizione disponibile."}
          </p>
        </section>
      </div>
    </div>
  );
}

function CaseDetail({ item }: { item: MeOperazioniCase }) {
  return (
    <div className="mt-6 space-y-6">
      <div className="grid gap-3 md:grid-cols-4">
        <MetricCard label="Numero" value={item.case_number} sub="Riferimento pratica" />
        <MetricCard label="Stato" value={item.status} sub="Workflow pratica" variant={item.status === "closed" ? "success" : "warning"} />
        <MetricCard label="Priorità" value={item.priority_rank ?? "n/d"} sub="Rank priorità" />
        <MetricCard label="Report origine" value={item.source_report_number || "n/d"} sub="Collegamento" />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-gray-100 bg-gray-50/80 p-4">
          <h4 className="text-sm font-semibold text-gray-900">Cronologia pratica</h4>
          <div className="mt-3 space-y-2 text-sm text-gray-600">
            <p>Categoria: <span className="font-semibold text-gray-900">{item.category_name || "n/d"}</span></p>
            <p>Severità: <span className="font-semibold text-gray-900">{item.severity_name || "n/d"}</span></p>
            <p>Creata il: <span className="font-semibold text-gray-900">{formatDateTimeLabel(item.created_at)}</span></p>
            <p>Presa in carico: <span className="font-semibold text-gray-900">{formatDateTimeLabel(item.started_at)}</span></p>
            <p>Risolta il: <span className="font-semibold text-gray-900">{formatDateTimeLabel(item.resolved_at)}</span></p>
            <p>Chiusa il: <span className="font-semibold text-gray-900">{formatDateTimeLabel(item.closed_at)}</span></p>
          </div>
        </section>
        <section className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
          <h4 className="text-sm font-semibold text-gray-900">Stato di presidio</h4>
          <p className="mt-3 rounded-xl bg-gray-50 px-3 py-3 text-sm text-gray-600">
            {item.status === "closed"
              ? "La pratica risulta chiusa nel periodo selezionato."
              : "La pratica richiede ancora presidio operativo o verifica dello stato finale."}
          </p>
        </section>
      </div>
    </div>
  );
}

function VehicleDetail({ item }: { item: MeVehicleUsageSession }) {
  return (
    <div className="mt-6 space-y-6">
      <div className="grid gap-3 md:grid-cols-4">
        <MetricCard label="KM" value={item.km} sub="Percorrenza sessione" variant="success" />
        <MetricCard label="Stato" value={item.status} sub="Stato sessione" />
        <MetricCard label="Inizio" value={formatDateTimeLabel(item.started_at)} sub="Partenza" />
        <MetricCard label="Fine" value={formatDateTimeLabel(item.ended_at)} sub="Chiusura" />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-gray-100 bg-gray-50/80 p-4">
          <h4 className="text-sm font-semibold text-gray-900">Mezzo e operatore</h4>
          <div className="mt-3 space-y-2 text-sm text-gray-600">
            <p>Mezzo: <span className="font-semibold text-gray-900">{item.vehicle_name || "n/d"}</span></p>
            <p>Targa: <span className="font-semibold text-gray-900">{item.vehicle_plate_number || "n/d"}</span></p>
            <p>Operatore: <span className="font-semibold text-gray-900">{item.operator_name || "n/d"}</span></p>
            <p>Creata il: <span className="font-semibold text-gray-900">{formatDateTimeLabel(item.created_at)}</span></p>
          </div>
        </section>
        <section className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
          <h4 className="text-sm font-semibold text-gray-900">Note sessione</h4>
          <p className="mt-3 rounded-xl bg-gray-50 px-3 py-3 text-sm text-gray-600">
            {item.notes || "Nessuna nota registrata sulla sessione mezzo."}
          </p>
        </section>
      </div>
    </div>
  );
}

function operativitaDetailTitle(detail: OperativitaDetailState): string {
  if (detail.kind === "activity") return detail.item.activity_name || "Attività";
  if (detail.kind === "vehicle") return detail.item.vehicle_name || "Sessione mezzo";
  return detail.item.title;
}

export function OperativitaDetailDialog({ detail, onClose }: { detail: OperativitaDetailState; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f172aaa] p-4">
      <button aria-label="Chiudi dettaglio operatività" className="absolute inset-0" type="button" onClick={onClose} />
      <article className="relative z-10 max-h-[85vh] w-full max-w-3xl overflow-y-auto rounded-[28px] border border-gray-200 bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-gray-400">Scheda operatività</p>
            <h3 className="mt-1 text-xl font-semibold text-gray-900">
              {operativitaDetailTitle(detail)}
            </h3>
          </div>
          <button className="btn-secondary" type="button" onClick={onClose}>
            Chiudi
          </button>
        </div>

        {detail.kind === "activity" ? <ActivityDetail item={detail.item} /> : null}

        {detail.kind === "report" ? <ReportDetail item={detail.item} /> : null}

        {detail.kind === "case" ? <CaseDetail item={detail.item} /> : null}

        {detail.kind === "vehicle" ? <VehicleDetail item={detail.item} /> : null}
      </article>
    </div>
  );
}
