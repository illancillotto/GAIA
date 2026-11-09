import Link from "next/link";
import type { Dispatch, SetStateAction } from "react";
import { getWhiteCompanyPopupFields, selectDeliveryPointMeterBadge } from "./overlay-popup-presentation";
import type { DeliveryPointPopupData, GisOverlayFeatureClick } from "@/types/gis";

function formatDateTime(value: string | null | undefined): string {
  if (!value) return "-";
  return new Date(value).toLocaleString("it-IT", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

type GisWhiteCompanyPopupProps = {
  popupWhiteCompanyProps: Record<string, unknown> | null;
  setPopupWhiteCompanyFeature: Dispatch<SetStateAction<GisOverlayFeatureClick | null>>;
};

/** Detail popup of a WhiteCompany report selected on the map. */
export function GisWhiteCompanyPopup({
  popupWhiteCompanyProps,
  setPopupWhiteCompanyFeature,
}: GisWhiteCompanyPopupProps) {
  const fields = getWhiteCompanyPopupFields(popupWhiteCompanyProps);
  return (
    <div className="pointer-events-none absolute inset-x-3 bottom-3 z-30 sm:inset-x-auto sm:bottom-4 sm:right-4 sm:top-20 sm:w-[380px]">
      <div
        className="pointer-events-auto rounded-2xl border border-white/70 bg-white/[0.92] p-4 shadow-2xl ring-1 ring-black/5 backdrop-blur-xl"
        onClick={(event) => event.stopPropagation()}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="h-3 w-3 rounded-full bg-rose-600 shadow-sm ring-2 ring-white" />
              <p className="truncate text-sm font-bold text-slate-900">
                {fields.number ?? "Segnalazione White"}
              </p>
              <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
                {fields.status}
              </span>
            </div>
            <h3 className="mt-2 line-clamp-2 text-base font-semibold text-slate-950">{fields.title}</h3>
            <p className="mt-1 text-xs text-slate-500">
              {formatDateTime(fields.createdAt)} · {fields.tipologia}
            </p>
          </div>
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              setPopupWhiteCompanyFeature(null);
            }}
            className="rounded-full border border-slate-200 bg-white/80 p-1.5 text-slate-500 shadow-sm transition hover:bg-white hover:text-slate-700"
            aria-label="Chiudi dettaglio segnalazione WhiteCompany"
          >
            <span className="material-symbols-outlined text-[16px]">close</span>
          </button>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-xl bg-white/80 px-3 py-2 shadow-sm ring-1 ring-slate-200/60">
            <div className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">Operatore</div>
            <div className="mt-1 font-semibold text-slate-800">{fields.operatore}</div>
          </div>
          <div className="rounded-xl bg-white/80 px-3 py-2 shadow-sm ring-1 ring-slate-200/60">
            <div className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">Area</div>
            <div className="mt-1 font-semibold text-slate-800">{fields.area ?? "-"}</div>
          </div>
        </div>

        {fields.description ? (
          <div className="mt-3 rounded-2xl border border-rose-100 bg-rose-50/70 px-3 py-3">
            <div className="text-[10px] font-semibold uppercase tracking-widest text-rose-700">Descrizione</div>
            <p className="mt-1 line-clamp-4 text-xs leading-5 text-slate-700">{fields.description}</p>
          </div>
        ) : null}

        {fields.assigned ? (
          <div className="mt-3 rounded-2xl border border-slate-200 bg-white/80 px-3 py-2 text-xs text-slate-600">
            <span className="font-semibold text-slate-900">Responsabili:</span> {fields.assigned}
          </div>
        ) : null}

        {fields.reportId ? (
          <Link
            href={`/operazioni/segnalazioni/${fields.reportId}`}
            target="_blank"
            rel="noreferrer"
            className="mt-3 inline-flex w-full items-center justify-center rounded-xl bg-slate-950 px-3 py-2 text-xs font-semibold text-white transition hover:bg-slate-800"
          >
            Apri dettaglio segnalazione
          </Link>
        ) : null}
      </div>
    </div>
  );
}

type GisDeliveryPointPopupProps = {
  popupDeliveryPoint: DeliveryPointPopupData;
  setPopupDeliveryPoint: Dispatch<SetStateAction<DeliveryPointPopupData | null>>;
};

/** Modal detail of a delivery point selected on the map. */
export function GisDeliveryPointPopup({ popupDeliveryPoint, setPopupDeliveryPoint }: GisDeliveryPointPopupProps) {
  return (
    <div
      className="absolute inset-0 z-40 flex items-center justify-center bg-slate-950/35 p-4 backdrop-blur-[2px]"
      onClick={() => setPopupDeliveryPoint(null)}
    >
      <div
        className="w-full max-w-2xl rounded-[1.75rem] border border-white/70 bg-white/95 p-5 shadow-2xl ring-1 ring-black/5"
        onClick={(event) => event.stopPropagation()}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${selectDeliveryPointMeterBadge(popupDeliveryPoint.has_meter).className}`}>
                {selectDeliveryPointMeterBadge(popupDeliveryPoint.has_meter).label}
              </span>
              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-semibold text-slate-600">
                Distretto {popupDeliveryPoint.distretto_code}
              </span>
            </div>
            <h3 className="mt-3 text-lg font-semibold text-slate-950">
              Punto di attacco {popupDeliveryPoint.punto_consegna_code}
            </h3>
            <p className="mt-1 text-sm text-slate-500">
              Dataset {popupDeliveryPoint.source_dataset} · {popupDeliveryPoint.linked_meter_readings_count} letture collegate
            </p>
          </div>
          <button
            type="button"
            onClick={() => setPopupDeliveryPoint(null)}
            className="rounded-full border border-slate-200 bg-white p-2 text-slate-500 transition hover:bg-slate-50 hover:text-slate-700"
            aria-label="Chiudi dettaglio punto di consegna"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <div className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">Identificazione</div>
            <div className="mt-3 space-y-2 text-sm text-slate-700">
              <div><span className="font-semibold text-slate-900">Codice punto:</span> {popupDeliveryPoint.punto_consegna_code}</div>
              <div><span className="font-semibold text-slate-900">Tipologia:</span> {popupDeliveryPoint.tipologia ?? "-"}</div>
              <div><span className="font-semibold text-slate-900">Tipo:</span> {popupDeliveryPoint.tipo ?? "-"}</div>
              <div><span className="font-semibold text-slate-900">Codice contatore:</span> {popupDeliveryPoint.cod_cont ?? "-"}</div>
              <div><span className="font-semibold text-slate-900">Foto:</span> {popupDeliveryPoint.photo_ref ?? "-"}</div>
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <div className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">Sorgente GIS</div>
            <div className="mt-3 space-y-2 text-sm text-slate-700">
              <div><span className="font-semibold text-slate-900">File:</span> {popupDeliveryPoint.source_file ?? "-"}</div>
              <div><span className="font-semibold text-slate-900">Aggiornato:</span> {formatDateTime(popupDeliveryPoint.source_updated_at)}</div>
              <div><span className="font-semibold text-slate-900">X:</span> {popupDeliveryPoint.source_x?.toLocaleString("it-IT") ?? "-"}</div>
              <div><span className="font-semibold text-slate-900">Y:</span> {popupDeliveryPoint.source_y?.toLocaleString("it-IT") ?? "-"}</div>
              <div><span className="font-semibold text-slate-900">Letture collegate:</span> {popupDeliveryPoint.linked_meter_readings_count.toLocaleString("it-IT")}</div>
            </div>
          </div>
        </div>

        {popupDeliveryPoint.source_payload_json ? (
          <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-4">
            <div className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">Payload sorgente</div>
            <pre className="mt-3 max-h-56 overflow-auto rounded-xl bg-slate-950 p-3 text-xs text-slate-100">
              {JSON.stringify(popupDeliveryPoint.source_payload_json, null, 2)}
            </pre>
          </div>
        ) : null}
      </div>
    </div>
  );
}
