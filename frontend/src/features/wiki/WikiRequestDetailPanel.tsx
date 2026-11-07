"use client";

import { EmptyState } from "@/components/ui/empty-state";
import { SearchIcon } from "@/components/ui/icons";
import { WikiRequestArtifactsPanel } from "./WikiRequestArtifactsPanel";
import { WikiRequestDeliveryPanel } from "./WikiRequestDeliveryPanel";
import {
  CandidateActionButton,
  CandidateLocationText,
  CandidateOwnerText,
  DuplicateCandidateCard,
  WikiRequestAsyncList,
  WikiRequestDetailHeader,
  WikiRequestFamilySummary,
  WikiRequestOptionSelect,
  WikiRequestOutcomeSection,
  WikiRequestTextarea,
  WikiRequestTimeline,
} from "./WikiRequestDetailSections";
import type {
  WikiRequest,
  WikiRequestArtifact,
  WikiRequestAssignee,
  WikiRequestDuplicateCandidate,
  WikiRequestEvent,
  WikiRequestFamily,
} from "@/types/api";

type DeliveryStatusValue = "discovery" | "planned" | "in_progress" | "released" | "wont_do";

export type WikiRequestDetailPanelProps = {
  selectedRequest: WikiRequest | null;
  artifacts: WikiRequestArtifact[];
  artifactsLoading: boolean;
  screenshotPreviewUrl: string | null;
  downloadingArtifactId: string | null;
  onDownloadArtifact: (artifact: WikiRequestArtifact) => Promise<void>;
  draftExternalTicketKey: string;
  draftExternalTicketUrl: string;
  draftDeliveryStatus: DeliveryStatusValue;
  draftDeliveryNotes: string;
  deliveryStatusOptions: Array<{ value: DeliveryStatusValue; label: string }>;
  onExternalTicketKeyChange: (value: string) => void;
  onExternalTicketUrlChange: (value: string) => void;
  onDeliveryStatusChange: (value: DeliveryStatusValue) => void;
  onDeliveryNotesChange: (value: string) => void;
  family: WikiRequestFamily | null;
  linkedDuplicates: WikiRequestDuplicateCandidate[];
  linkedDuplicatesLoading: boolean;
  duplicates: WikiRequestDuplicateCandidate[];
  duplicatesLoading: boolean;
  unlinkingDuplicateId: string | null;
  promotingCanonicalId: string | null;
  markingDuplicateId: string | null;
  onUnlinkDuplicate: (requestId: string) => Promise<void>;
  onMakeCanonical: (requestId: string) => Promise<void>;
  onMarkDuplicate: (requestId: string) => Promise<void>;
  draftStatus: WikiRequest["status"];
  onDraftStatusChange: (value: WikiRequest["status"]) => void;
  statusOptions: Array<{ value: string; label: string }>;
  draftPriority: WikiRequest["priority"];
  onDraftPriorityChange: (value: WikiRequest["priority"]) => void;
  priorityOptions: Array<{ value: string; label: string }>;
  draftSeverity: WikiRequest["severity"];
  onDraftSeverityChange: (value: WikiRequest["severity"]) => void;
  severityOptions: Array<{ value: string; label: string }>;
  draftAssignedTo: string;
  onDraftAssignedToChange: (value: string) => void;
  assignees: WikiRequestAssignee[];
  draftResolutionMessage: string;
  onDraftResolutionMessageChange: (value: string) => void;
  draftNotes: string;
  onDraftNotesChange: (value: string) => void;
  timelineLoading: boolean;
  timeline: WikiRequestEvent[];
  error: string | null;
  successMessage: string | null;
  saving: boolean;
  onSave: () => void;
  formatDateTime: (value: string) => string;
  statusBadgeClasses: (status: WikiRequest["status"]) => string;
  statusLabel: (status: WikiRequest["status"]) => string;
  requestTypeLabel: (requestType: WikiRequest["request_type"]) => string;
  priorityBadgeClasses: (priority: WikiRequest["priority"]) => string;
  priorityLabel: (priority: WikiRequest["priority"]) => string;
  severityBadgeClasses: (severity: WikiRequest["severity"]) => string;
  severityLabel: (severity: WikiRequest["severity"]) => string;
};

export function WikiRequestDetailPanel({
  selectedRequest,
  artifacts,
  artifactsLoading,
  screenshotPreviewUrl,
  downloadingArtifactId,
  onDownloadArtifact,
  draftExternalTicketKey,
  draftExternalTicketUrl,
  draftDeliveryStatus,
  draftDeliveryNotes,
  deliveryStatusOptions,
  onExternalTicketKeyChange,
  onExternalTicketUrlChange,
  onDeliveryStatusChange,
  onDeliveryNotesChange,
  family,
  linkedDuplicates,
  linkedDuplicatesLoading,
  duplicates,
  duplicatesLoading,
  unlinkingDuplicateId,
  promotingCanonicalId,
  markingDuplicateId,
  onUnlinkDuplicate,
  onMakeCanonical,
  onMarkDuplicate,
  draftStatus,
  onDraftStatusChange,
  statusOptions,
  draftPriority,
  onDraftPriorityChange,
  priorityOptions,
  draftSeverity,
  onDraftSeverityChange,
  severityOptions,
  draftAssignedTo,
  onDraftAssignedToChange,
  assignees,
  draftResolutionMessage,
  onDraftResolutionMessageChange,
  draftNotes,
  onDraftNotesChange,
  timelineLoading,
  timeline,
  error,
  successMessage,
  saving,
  onSave,
  formatDateTime,
  statusBadgeClasses,
  statusLabel,
  requestTypeLabel,
  priorityBadgeClasses,
  priorityLabel,
  severityBadgeClasses,
  severityLabel,
}: WikiRequestDetailPanelProps) {
  return (
    <article className="rounded-[32px] border border-[#d9dfd4] bg-white p-5 shadow-sm xl:sticky xl:top-6 xl:self-start">
      {selectedRequest ? (
        <div className="space-y-5">
          <WikiRequestDetailHeader
            selectedRequest={selectedRequest}
            formatDateTime={formatDateTime}
            statusBadgeClasses={statusBadgeClasses}
            statusLabel={statusLabel}
            requestTypeLabel={requestTypeLabel}
            priorityBadgeClasses={priorityBadgeClasses}
            priorityLabel={priorityLabel}
            severityBadgeClasses={severityBadgeClasses}
            severityLabel={severityLabel}
          />

          <WikiRequestDeliveryPanel
            externalTicketKey={selectedRequest.external_ticket_key}
            externalTicketUrl={selectedRequest.external_ticket_url}
            deliveryStatus={selectedRequest.delivery_status}
            draftExternalTicketKey={draftExternalTicketKey}
            draftExternalTicketUrl={draftExternalTicketUrl}
            draftDeliveryStatus={draftDeliveryStatus}
            draftDeliveryNotes={draftDeliveryNotes}
            deliveryStatusOptions={deliveryStatusOptions}
            onExternalTicketKeyChange={onExternalTicketKeyChange}
            onExternalTicketUrlChange={onExternalTicketUrlChange}
            onDeliveryStatusChange={onDeliveryStatusChange}
            onDeliveryNotesChange={onDeliveryNotesChange}
          />

          <WikiRequestArtifactsPanel
            artifacts={artifacts}
            artifactsLoading={artifactsLoading}
            screenshotPreviewUrl={screenshotPreviewUrl}
            downloadingArtifactId={downloadingArtifactId}
            onDownloadArtifact={onDownloadArtifact}
          />

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-gray-400">Deduplica casi simili</p>
              {selectedRequest.canonical_request_id ? (
                <span className="rounded-full border border-gray-200 bg-gray-50 px-2 py-1 text-[11px] text-gray-600">
                  Caso canonico collegato
                </span>
              ) : null}
            </div>
            {selectedRequest.canonical_request_id ? (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                <p className="font-medium">Questa richiesta e marcata come duplicata.</p>
                <p className="mt-1">
                  Caso canonico:{" "}
                  <a href={`/wiki/requests/${selectedRequest.canonical_request_id}`} className="font-medium underline underline-offset-2">
                    {selectedRequest.canonical_request_question || selectedRequest.canonical_request_id}
                  </a>
                  {selectedRequest.canonical_request_status ? ` · stato ${selectedRequest.canonical_request_status}` : ""}
                </p>
              </div>
            ) : null}
            <div className="rounded-2xl border border-gray-200 bg-[#fafaf7] p-3">
              <WikiRequestFamilySummary family={family} formatDateTime={formatDateTime} />
              <WikiRequestAsyncList
                loading={linkedDuplicatesLoading}
                loadingText="Caricamento duplicati collegati..."
                items={linkedDuplicates}
                emptyText="Nessun duplicato collegato al caso canonico."
                renderItem={(candidate) => (
                  <DuplicateCandidateCard
                    key={candidate.id}
                    candidate={candidate}
                    statusBadgeClasses={statusBadgeClasses}
                    statusLabel={statusLabel}
                    requestTypeLabel={requestTypeLabel}
                    details={
                      <p className="text-xs text-gray-500">
                        <CandidateOwnerText candidate={candidate} />
                        <CandidateLocationText candidate={candidate} />
                      </p>
                    }
                  >
                    {candidate.id !== selectedRequest.id ? (
                      <CandidateActionButton
                        onClick={() => void onUnlinkDuplicate(candidate.id)}
                        busy={unlinkingDuplicateId === candidate.id}
                        busyLabel="Sgancio..."
                        idleLabel="Sgancia"
                        className="rounded-full border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 transition hover:bg-rose-100 disabled:opacity-50"
                      />
                    ) : null}
                    <CandidateActionButton
                      onClick={() => void onMakeCanonical(candidate.id)}
                      busy={promotingCanonicalId === candidate.id}
                      busyLabel="Aggiorno..."
                      idleLabel="Rendi canonico"
                      className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800 transition hover:bg-emerald-100 disabled:opacity-50"
                    />
                  </DuplicateCandidateCard>
                )}
              />
            </div>
            <div className="rounded-2xl border border-gray-200 bg-[#fafaf7] p-3">
              <WikiRequestAsyncList
                loading={duplicatesLoading}
                loadingText="Sto cercando richieste simili..."
                items={duplicates}
                emptyText="Nessun caso simile abbastanza vicino nel backlog corrente."
                renderItem={(candidate) => (
                  <DuplicateCandidateCard
                    key={candidate.id}
                    candidate={candidate}
                    statusBadgeClasses={statusBadgeClasses}
                    statusLabel={statusLabel}
                    requestTypeLabel={requestTypeLabel}
                    badgeExtra={<span className="text-xs text-gray-400">{Math.round(candidate.similarity_score * 100)}% match</span>}
                    details={
                      <>
                        <p className="text-xs text-gray-500">
                          {candidate.match_reason}
                          <CandidateLocationText candidate={candidate} />
                        </p>
                        <p className="text-xs text-gray-400">
                          <CandidateOwnerText candidate={candidate} />
                          {` · ${formatDateTime(candidate.created_at)}`}
                        </p>
                      </>
                    }
                  >
                    <CandidateActionButton
                      onClick={() => void onMarkDuplicate(candidate.id)}
                      busy={markingDuplicateId === candidate.id}
                      busyLabel="Collegamento..."
                      idleLabel="Segna come duplicata"
                      className="rounded-full bg-[#1D4E35] px-3 py-1.5 text-xs font-medium text-white transition hover:bg-[#163d29] disabled:opacity-50"
                    />
                  </DuplicateCandidateCard>
                )}
              />
            </div>
          </div>

          <WikiRequestOutcomeSection selectedRequest={selectedRequest} formatDateTime={formatDateTime} />

          <div className="grid gap-4 md:grid-cols-2">
            <WikiRequestOptionSelect label="Stato" value={draftStatus} options={statusOptions} onChange={onDraftStatusChange} />
            <div className="space-y-2">
              <span className="text-xs font-semibold uppercase tracking-[0.18em] text-gray-400">Ultimo aggiornamento</span>
              <div className="rounded-xl border border-gray-200 bg-[#fafaf7] px-3 py-2 text-sm text-gray-700">
                {formatDateTime(selectedRequest.updated_at)}
              </div>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <WikiRequestOptionSelect label="Priorita" value={draftPriority} options={priorityOptions} onChange={onDraftPriorityChange} />
            <WikiRequestOptionSelect label="Severita" value={draftSeverity} options={severityOptions} onChange={onDraftSeverityChange} />
            <label className="space-y-2">
              <span className="text-xs font-semibold uppercase tracking-[0.18em] text-gray-400">Assegnatario</span>
              <select
                value={draftAssignedTo}
                onChange={(event) => onDraftAssignedToChange(event.target.value)}
                className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm text-gray-700 outline-none transition focus:border-[#1D4E35] focus:ring-2 focus:ring-[#1D4E35]/10"
              >
                <option value="">Non assegnata</option>
                {assignees.map((assignee) => (
                  <option key={assignee.username} value={assignee.username}>
                    {(assignee.full_name || assignee.username) + ` · ${assignee.role}`}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <WikiRequestTextarea
            label="Messaggio per l&apos;utente"
            value={draftResolutionMessage}
            onChange={onDraftResolutionMessageChange}
            rows={4}
            placeholder="Sintetizza in modo leggibile cosa e stato verificato, deciso o risolto."
          />

          <WikiRequestTextarea
            label="Note admin"
            value={draftNotes}
            onChange={onDraftNotesChange}
            rows={7}
            placeholder="Aggiungi il motivo della decisione, riferimento ticket o prossimi passi."
          />

          <WikiRequestTimeline timelineLoading={timelineLoading} timeline={timeline} formatDateTime={formatDateTime} />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1 text-xs">
              {error ? <p className="text-red-600">{error}</p> : null}
              {successMessage ? <p className="text-green-600">{successMessage}</p> : null}
            </div>
            <button
              type="button"
              onClick={onSave}
              disabled={saving}
              className="rounded-full bg-[#1D4E35] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#163d29] disabled:opacity-50"
            >
              {saving ? "Salvataggio..." : "Salva aggiornamento"}
            </button>
          </div>
        </div>
      ) : (
        <EmptyState icon={SearchIcon} title="Seleziona una richiesta" description="Apri un elemento dalla coda per aggiornare stato e note." />
      )}
    </article>
  );
}
