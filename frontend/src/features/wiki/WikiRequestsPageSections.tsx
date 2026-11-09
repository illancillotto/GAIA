"use client";

import { MetricCard } from "@/components/ui/metric-card";
import type { WikiRequest } from "@/types/api";

import { WikiRequestDetailPanel } from "./WikiRequestDetailPanel";
import { WikiRequestsList } from "./WikiRequestsList";
import { WikiRequestsPageHeading } from "./WikiRequestsPageHeading";
import type { WikiRequestCanonicalActions, WikiRequestDuplicateActions, WikiRequestExportActions, WikiRequestSaveActions } from "./wiki-requests-page-actions";
import {
  deliveryStatusOptions,
  priorityBadgeClasses,
  priorityLabel,
  priorityOptions,
  requestTypeLabel,
  severityBadgeClasses,
  severityLabel,
  severityOptions,
  statusBadgeClasses,
  statusLabel,
  statusOptions,
  wikiRequestFormatters,
} from "./wiki-requests-format";
import type { WikiRequestsPageState } from "./useWikiRequestsPageState";

function HeroCounterCard({ label, value, hint }: { label: string; value: number | string; hint: string }) {
  return (
    <div className="rounded-[24px] border border-white/80 bg-white/80 px-4 py-3 shadow-sm">
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#87948c]">{label}</p>
      <p className="mt-2 text-2xl font-semibold text-[#1d2f24]">{value}</p>
      <p className="mt-1 text-xs text-[#64756d]">{hint}</p>
    </div>
  );
}

type WikiRequestsActiveCaseProps = Pick<WikiRequestsPageState, "siblingItems" | "setSelectedId"> & {
  selectedRequest: WikiRequest;
};

function WikiRequestsActiveCase({
  selectedRequest,
  siblingItems,
  setSelectedId,
}: WikiRequestsActiveCaseProps) {
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(18rem,0.9fr)]">
      <div className="rounded-[26px] border border-white/80 bg-white/80 px-5 py-4 shadow-sm">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#87948c]">Caso attivo</p>
        <p className="mt-2 text-lg font-semibold text-[#1d2f24]">{selectedRequest.user_question}</p>
        <div className="mt-3 flex flex-wrap gap-2 text-xs">
          <span className={`rounded-full border px-2 py-1 font-medium ${statusBadgeClasses(selectedRequest.status)}`}>
            {statusLabel(selectedRequest.status)}
          </span>
          <span className={`rounded-full border px-2 py-1 font-medium ${priorityBadgeClasses(selectedRequest.priority)}`}>
            Priorita {priorityLabel(selectedRequest.priority)}
          </span>
          <span className={`rounded-full border px-2 py-1 font-medium ${severityBadgeClasses(selectedRequest.severity)}`}>
            Severita {severityLabel(selectedRequest.severity)}
          </span>
          {selectedRequest.external_ticket_key ? (
            <span className="rounded-full border border-sky-200 bg-sky-50 px-2 py-1 font-medium text-sky-800">
              {selectedRequest.external_ticket_key}
            </span>
          ) : null}
        </div>
      </div>
      <div className="rounded-[26px] border border-white/80 bg-white/80 px-5 py-4 shadow-sm">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#87948c]">Backlog vicino</p>
        {siblingItems.length > 0 ? (
          <div className="mt-3 space-y-2">
            {siblingItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelectedId(item.id)}
                className="w-full rounded-2xl border border-[#e3e8e2] bg-white px-3 py-3 text-left transition hover:border-[#bfd0c3] hover:bg-[#f7faf7]"
              >
                <p className="line-clamp-2 text-sm font-medium text-[#223d30]">{item.user_question}</p>
                <p className="mt-1 text-xs text-[#6a7871]">
                  {requestTypeLabel(item.request_type)} · {statusLabel(item.status)}
                </p>
              </button>
            ))}
          </div>
        ) : (
          <p className="mt-3 text-sm text-[#66766e]">Nessun altro caso nel filtro corrente.</p>
        )}
      </div>
    </div>
  );
}

type WikiRequestsOverviewProps = Pick<WikiRequestsPageState, "summary" | "selectedRequest" | "siblingItems" | "setSelectedId"> & {
  detailMode: boolean;
  supportOnly: boolean;
};

export function WikiRequestsOverview({
  detailMode,
  supportOnly,
  summary,
  selectedRequest,
  siblingItems,
  setSelectedId,
}: WikiRequestsOverviewProps) {
  return (
    <section className="overflow-hidden rounded-[32px] border border-[#d9dfd4] bg-[radial-gradient(circle_at_top_left,_rgba(232,241,233,0.92),_rgba(255,255,255,0.98)_60%)] p-5 shadow-sm">
      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
          <WikiRequestsPageHeading detailMode={detailMode} supportOnly={supportOnly} />
          <div className="grid gap-3 sm:grid-cols-3 xl:w-[28rem]">
            <HeroCounterCard label="Da assegnare" value={summary.unassigned} hint="richieste senza owner" />
            <HeroCounterCard label="Waiting user" value={summary.waitingUser} hint="in attesa di riscontro" />
            <HeroCounterCard label="Tempo medio" value={summary.avgResolution} hint="chiusura casi risolti" />
          </div>
        </div>

        {detailMode && selectedRequest ? (
          <WikiRequestsActiveCase selectedRequest={selectedRequest} siblingItems={siblingItems} setSelectedId={setSelectedId} />
        ) : null}

        <div className="grid gap-4 md:grid-cols-3 xl:grid-cols-6">
          <MetricCard label="Totale richieste" value={summary.total.toString()} sub="storico registrato" />
          <MetricCard label="Nuove" value={summary.newCount.toString()} sub="da prendere in carico" />
          <MetricCard label="Triaged" value={summary.triaged.toString()} sub="qualificate" />
          <MetricCard label="Urgenti" value={summary.urgent.toString()} sub="da trattare subito" />
          <MetricCard label="Planned" value={summary.planned.toString()} sub="in roadmap" />
          <MetricCard label="Resolved" value={summary.resolved.toString()} sub="chiuse" />
        </div>
      </div>
    </section>
  );
}

type WikiRequestsExportBarProps = Pick<WikiRequestsPageState, "linkedTicketItems"> &
  Pick<WikiRequestExportActions, "handleExportLinkedTicketsCsv">;

export function WikiRequestsExportBar({
  linkedTicketItems,
  handleExportLinkedTicketsCsv,
}: WikiRequestsExportBarProps) {
  return (
    <section className="flex flex-wrap items-center justify-between gap-3 rounded-[28px] border border-[#d9dfd4] bg-white px-5 py-4 shadow-sm">
      <div>
        <p className="text-sm font-semibold text-gray-900">Export delivery bridge</p>
        <p className="text-xs text-gray-500">
          {linkedTicketItems.length} richieste con ticket nel filtro corrente.
        </p>
      </div>
      <button
        type="button"
        onClick={handleExportLinkedTicketsCsv}
        disabled={linkedTicketItems.length === 0}
        className="rounded-full border border-[#1D4E35] px-4 py-2 text-sm font-medium text-[#1D4E35] transition hover:bg-[#eef6ef] disabled:cursor-not-allowed disabled:opacity-50"
      >
        Esporta ticket CSV
      </button>
    </section>
  );
}

type WikiRequestsWorkspaceProps = Pick<
  WikiRequestsPageState,
  | "filteredItems"
  | "loading"
  | "selectedId"
  | "setSelectedId"
  | "selectedRequest"
  | "artifacts"
  | "artifactsLoading"
  | "screenshotPreviewUrl"
  | "downloadingArtifactId"
  | "draftExternalTicketKey"
  | "draftExternalTicketUrl"
  | "draftDeliveryStatus"
  | "draftDeliveryNotes"
  | "setDraftExternalTicketKey"
  | "setDraftExternalTicketUrl"
  | "setDraftDeliveryStatus"
  | "setDraftDeliveryNotes"
  | "family"
  | "linkedDuplicates"
  | "linkedDuplicatesLoading"
  | "duplicates"
  | "duplicatesLoading"
  | "unlinkingDuplicateId"
  | "promotingCanonicalId"
  | "markingDuplicateId"
  | "draftStatus"
  | "setDraftStatus"
  | "draftPriority"
  | "setDraftPriority"
  | "draftSeverity"
  | "setDraftSeverity"
  | "draftAssignedTo"
  | "setDraftAssignedTo"
  | "assignees"
  | "draftResolutionMessage"
  | "setDraftResolutionMessage"
  | "draftNotes"
  | "setDraftNotes"
  | "timelineLoading"
  | "timeline"
  | "error"
  | "successMessage"
  | "saving"
> &
  Pick<WikiRequestSaveActions, "handleSave"> &
  Pick<WikiRequestDuplicateActions, "handleMarkDuplicate" | "handleUnlinkDuplicate"> &
  Pick<WikiRequestCanonicalActions, "handleMakeCanonical"> &
  Pick<WikiRequestExportActions, "handleDownloadArtifact"> & {
    detailMode: boolean;
  };

export function WikiRequestsWorkspace(props: WikiRequestsWorkspaceProps) {
  return (
    <section className={`grid gap-6 ${props.detailMode ? "xl:grid-cols-[minmax(18rem,0.7fr)_minmax(0,1.3fr)]" : "xl:grid-cols-[minmax(0,1.05fr)_minmax(25rem,0.95fr)]"}`}>
      <WikiRequestsList
        filteredItems={props.filteredItems}
        loading={props.loading}
        selectedId={props.selectedId}
        onSelect={props.setSelectedId}
        {...wikiRequestFormatters}
      />

      <WikiRequestDetailPanel
        selectedRequest={props.selectedRequest}
        artifacts={props.artifacts}
        artifactsLoading={props.artifactsLoading}
        screenshotPreviewUrl={props.screenshotPreviewUrl}
        downloadingArtifactId={props.downloadingArtifactId}
        onDownloadArtifact={props.handleDownloadArtifact}
        draftExternalTicketKey={props.draftExternalTicketKey}
        draftExternalTicketUrl={props.draftExternalTicketUrl}
        draftDeliveryStatus={props.draftDeliveryStatus}
        draftDeliveryNotes={props.draftDeliveryNotes}
        deliveryStatusOptions={deliveryStatusOptions}
        onExternalTicketKeyChange={props.setDraftExternalTicketKey}
        onExternalTicketUrlChange={props.setDraftExternalTicketUrl}
        onDeliveryStatusChange={props.setDraftDeliveryStatus}
        onDeliveryNotesChange={props.setDraftDeliveryNotes}
        family={props.family}
        linkedDuplicates={props.linkedDuplicates}
        linkedDuplicatesLoading={props.linkedDuplicatesLoading}
        duplicates={props.duplicates}
        duplicatesLoading={props.duplicatesLoading}
        unlinkingDuplicateId={props.unlinkingDuplicateId}
        promotingCanonicalId={props.promotingCanonicalId}
        markingDuplicateId={props.markingDuplicateId}
        onUnlinkDuplicate={props.handleUnlinkDuplicate}
        onMakeCanonical={props.handleMakeCanonical}
        onMarkDuplicate={props.handleMarkDuplicate}
        draftStatus={props.draftStatus}
        onDraftStatusChange={props.setDraftStatus}
        statusOptions={statusOptions}
        draftPriority={props.draftPriority}
        onDraftPriorityChange={props.setDraftPriority}
        priorityOptions={priorityOptions}
        draftSeverity={props.draftSeverity}
        onDraftSeverityChange={props.setDraftSeverity}
        severityOptions={severityOptions}
        draftAssignedTo={props.draftAssignedTo}
        onDraftAssignedToChange={props.setDraftAssignedTo}
        assignees={props.assignees}
        draftResolutionMessage={props.draftResolutionMessage}
        onDraftResolutionMessageChange={props.setDraftResolutionMessage}
        draftNotes={props.draftNotes}
        onDraftNotesChange={props.setDraftNotes}
        timelineLoading={props.timelineLoading}
        timeline={props.timeline}
        error={props.error}
        successMessage={props.successMessage}
        saving={props.saving}
        onSave={props.handleSave}
        {...wikiRequestFormatters}
      />
    </section>
  );
}
