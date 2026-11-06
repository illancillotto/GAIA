import Link from "next/link";

import type { AttachmentPreviewState } from "@/components/operazioni/attachment-preview-actions";
import { OperazioniAttachmentPreviewDialog } from "@/components/operazioni/attachment-preview-dialog";
import { OperazioniGpsTrackViewerDialog } from "@/components/operazioni/gps-track-viewer-dialog";
import { OperazioniCollectionPanel, OperazioniInfoGrid } from "@/components/operazioni/collection-layout";
import { downloadAttachment } from "@/features/operazioni/api/client";

export type LinkedMeterReadingSummary = {
  id: string;
  punto_consegna: string;
  matricola: string | null;
  lettura_finale: string | null;
  data_lettura: string | null;
  photo_url: string | null;
  source: string;
  record_kind: string | null;
};

function formatActivityDateTime(value: unknown, fallback = "—"): string {
  return value ? new Date(value as string).toLocaleString("it-IT") : fallback;
}

// "ID <value>" for the linked operator, team, vehicle and reviewer, "—" when missing.
function formatActivityId(value: unknown): string {
  return value ? `ID ${String(value)}` : "—";
}

// "<value> <unit>" for the GPS distance and duration, "—" when missing.
function formatGpsMeasure(value: unknown, unit: string): string {
  return value != null ? `${String(value)} ${unit}` : "—";
}

// "<latitude>, <longitude>" for the GPS start and end, "—" unless both are present.
function formatGpsPoint(latitude: unknown, longitude: unknown): string {
  return latitude != null && longitude != null ? `${String(latitude)}, ${String(longitude)}` : "—";
}

// Boxed text note shared by the activity note and the review note.
function ActivityNoteBox({ label, text }: { label: string; text: string }) {
  return (
    <div className="mt-4 rounded-2xl border border-[#e6ebe5] bg-[#fbfcfa] p-4 text-sm text-gray-700">
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#667267]">{label}</p>
      <p className="mt-2 leading-6">{text}</p>
    </div>
  );
}

type AttivitaMetadataPanelProps = {
  activity: Record<string, unknown>;
  linkedMeterReading: LinkedMeterReadingSummary | null;
};

export function AttivitaMetadataPanel({ activity, linkedMeterReading }: AttivitaMetadataPanelProps) {
  return (
    <OperazioniCollectionPanel
      title="Metadati attivita"
      description="Tempi operativi, utente assegnato e contenuto testuale associato alla sessione."
      count={6}
    >
      <OperazioniInfoGrid
        items={[
          {
            label: "Inizio",
            value: formatActivityDateTime(activity.started_at),
          },
          {
            label: "Fine",
            value: formatActivityDateTime(activity.ended_at),
          },
          {
            label: "Operatore",
            value: formatActivityId(activity.operator_user_id),
          },
          {
            label: "Team",
            value: formatActivityId(activity.team_id),
          },
          {
            label: "Mezzo",
            value: formatActivityId(activity.vehicle_id),
          },
          {
            label: "Durata",
            value: activity.duration_minutes_calculated != null ? `${String(activity.duration_minutes_calculated)} min` : activity.duration_minutes_declared != null ? `${String(activity.duration_minutes_declared)} min dichiarati` : "—",
          },
        ]}
      />
      {activity.text_note != null ? (
        <ActivityNoteBox label="Note" text={String(activity.text_note)} />
      ) : null}
      {linkedMeterReading ? (
        <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-700">Contatore mobile collegato</p>
              <p className="mt-2 text-sm font-semibold text-slate-900">{linkedMeterReading.punto_consegna}</p>
              <p className="mt-1 text-sm text-slate-600">
                {linkedMeterReading.matricola ? `Matr. ${linkedMeterReading.matricola}` : "Matricola assente"}
                {linkedMeterReading.lettura_finale ? ` · Lettura ${linkedMeterReading.lettura_finale}` : ""}
                {linkedMeterReading.data_lettura ? ` · ${new Date(linkedMeterReading.data_lettura).toLocaleDateString("it-IT")}` : ""}
              </p>
            </div>
            <Link href="/catasto/letture-contatori" className="btn-secondary">
              Apri registro Catasto
            </Link>
          </div>
        </div>
      ) : null}
    </OperazioniCollectionPanel>
  );
}

type AttivitaTrackingPanelProps = {
  activity: Record<string, unknown>;
  gpsSummary: Record<string, unknown> | null;
  openGpsViewer: () => Promise<void>;
};

export function AttivitaTrackingPanel({ activity, gpsSummary, openGpsViewer }: AttivitaTrackingPanelProps) {
  return (
    <OperazioniCollectionPanel title="Tracking e note" description="Stadio di raccolta dati GPS, nota audio e marcatori di invio/revisione." count={gpsSummary ? 9 : 6}>
      <OperazioniInfoGrid
        items={[
          {
            label: "GPS summary",
            value: activity.gps_track_summary_id ? `ID ${String(activity.gps_track_summary_id)}` : "Non collegato",
          },
          {
            label: "Nota audio",
            value: activity.audio_note_attachment_id ? `Attachment ${String(activity.audio_note_attachment_id)}` : "Assente",
          },
          {
            label: "Ricezione server",
            value: formatActivityDateTime(activity.server_received_at),
          },
          {
            label: "Invio revisione",
            value: formatActivityDateTime(activity.submitted_at, "Non inviato"),
          },
          {
            label: "Distanza",
            value: formatGpsMeasure(gpsSummary?.total_distance_km, "km"),
          },
          {
            label: "Durata track",
            value: formatGpsMeasure(gpsSummary?.total_duration_seconds, "sec"),
          },
          {
            label: "Provider",
            value: gpsSummary?.provider_name ? String(gpsSummary.provider_name) : "—",
          },
          {
            label: "Start",
            value: formatGpsPoint(gpsSummary?.start_latitude, gpsSummary?.start_longitude),
          },
          {
            label: "End",
            value: formatGpsPoint(gpsSummary?.end_latitude, gpsSummary?.end_longitude),
          },
        ]}
      />
      {gpsSummary ? (
        <div className="mt-4 flex flex-wrap gap-3">
          <button type="button" className="btn-secondary" onClick={() => void openGpsViewer()}>
            Apri viewer GPS
          </button>
        </div>
      ) : null}
    </OperazioniCollectionPanel>
  );
}

type AttivitaReviewPanelProps = {
  activity: Record<string, unknown>;
  attachments: Record<string, unknown>[];
  openAttachmentPreview: (attachment: Record<string, unknown>) => Promise<void>;
  setError: (error: string | null) => void;
};

export function AttivitaReviewPanel({ activity, attachments, openAttachmentPreview, setError }: AttivitaReviewPanelProps) {
  return (
    <OperazioniCollectionPanel title="Esito revisione e allegati" description="Informazioni di approvazione e materiali associati all'attività." count={3 + attachments.length}>
      <OperazioniInfoGrid
        items={[
          {
            label: "Esito",
            value: activity.review_outcome ? String(activity.review_outcome) : "Non revisionata",
          },
          {
            label: "Revisionata da",
            value: formatActivityId(activity.reviewed_by_user_id),
          },
          {
            label: "Data revisione",
            value: formatActivityDateTime(activity.reviewed_at),
          },
        ]}
      />
      {activity.review_note ? (
        <ActivityNoteBox label="Nota revisione" text={String(activity.review_note)} />
      ) : null}
      {attachments.length > 0 ? (
        <div className="mt-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#667267]">Allegati</p>
          <div className="mt-3 space-y-3">
            {attachments.map((attachment) => (
              <div key={String(attachment.id)} className="rounded-[24px] border border-[#e6ebe5] bg-[linear-gradient(180deg,_#ffffff,_#fbfcfa)] px-4 py-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-gray-900">{String(attachment.original_filename ?? "Allegato")}</p>
                    <p className="mt-1 truncate text-xs leading-5 text-gray-500">
                      {String(attachment.mime_type ?? "tipo sconosciuto")}
                      {attachment.file_size_bytes != null ? ` · ${String(attachment.file_size_bytes)} bytes` : ""}
                    </p>
                  </div>
                  <span className="rounded-full bg-gray-100 px-2.5 py-1 text-xs font-semibold text-gray-600">
                    {String(attachment.attachment_type ?? "file")}
                  </span>
                </div>
                <div className="mt-4 flex flex-wrap gap-3">
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() =>
                      void openAttachmentPreview(attachment)
                    }
                  >
                    Anteprima
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() =>
                      void downloadAttachment(
                        String(attachment.id),
                        String(attachment.original_filename ?? "attachment"),
                      ).catch((e) =>
                        setError(e instanceof Error ? e.message : "Errore download allegato"),
                      )
                    }
                  >
                    Scarica
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </OperazioniCollectionPanel>
  );
}

type AttivitaDetailDialogsProps = {
  activity: Record<string, unknown>;
  previewState: AttachmentPreviewState;
  closePreview: () => void;
  gpsViewer: Record<string, unknown> | null;
  gpsViewerOpen: boolean;
  setGpsViewerOpen: (open: boolean) => void;
};

// Attachment preview and GPS track viewer dialogs at the bottom of the activity detail.
export function AttivitaDetailDialogs({ activity, previewState, closePreview, gpsViewer, gpsViewerOpen, setGpsViewerOpen }: AttivitaDetailDialogsProps) {
  return (
    <>
      <OperazioniAttachmentPreviewDialog
        open={previewState != null}
        title={previewState?.title ?? "Anteprima allegato"}
        url={previewState?.url ?? null}
        mimeType={previewState?.mimeType ?? null}
        textContent={previewState?.textContent ?? null}
        onClose={closePreview}
      />
      <OperazioniGpsTrackViewerDialog
        open={gpsViewerOpen}
        title={`Traccia attività ${String(activity.id).slice(0, 8)}…`}
        points={Array.isArray(gpsViewer?.points) ? (gpsViewer.points as { latitude: number; longitude: number; timestamp?: string | null }[]) : []}
        bounds={gpsViewer?.bounds && typeof gpsViewer.bounds === "object" ? (gpsViewer.bounds as { min_latitude: number | null; max_latitude: number | null; min_longitude: number | null; max_longitude: number | null }) : null}
        summary={gpsViewer?.summary && typeof gpsViewer.summary === "object" ? (gpsViewer.summary as Record<string, unknown>) : null}
        viewerMode={typeof gpsViewer?.viewer_mode === "string" ? gpsViewer.viewer_mode : null}
        usesRawPayload={Boolean(gpsViewer?.uses_raw_payload)}
        onClose={() => setGpsViewerOpen(false)}
      />
    </>
  );
}
